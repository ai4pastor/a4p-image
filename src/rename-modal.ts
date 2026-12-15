/**
 * '현재 노트의 이미지 이름 정리' — 미리보기·선택·승인 후에만 이름을 바꾼다.
 * 감시 설정이나 다른 플러그인과 무관하게 쓸 수 있다. 볼트 전체 소급 처리는 하지 않는다.
 */
import { App, Modal, Notice, TFile } from "obsidian";
import type A4pImagePlugin from "./main";
import { isImageExt } from "./filename";
import { matchProtected, nameKey } from "./naming";
import { RenameCandidate, RenameRow, countNameMentions, planRenames } from "./rename-plan";
import { collectCanvasTargets, isReportNote } from "./commands";
import { sha256Hex } from "./r2/sigv4";

function linksAutoUpdate(app: App): boolean {
  return (app.vault as unknown as { getConfig?: (k: string) => unknown }).getConfig?.("alwaysUpdateLinks") === true;
}

/** 노트 안에서 이 파일을 가리키는 링크·임베드 수 (위치 단위) */
function trackedRefs(app: App, note: TFile, targetPath: string): number {
  const cache = app.metadataCache.getFileCache(note);
  let n = 0;
  for (const ref of [...(cache?.embeds ?? []), ...(cache?.links ?? [])]) {
    if (app.metadataCache.getFirstLinkpathDest(ref.link, note.path)?.path === targetPath) n++;
  }
  return n;
}

async function collectCandidates(plugin: A4pImagePlugin, note: TFile): Promise<RenameCandidate[]> {
  const { app, settings, manifestStore } = plugin;
  const cache = app.metadataCache.getFileCache(note);
  const ordered: TFile[] = [];
  for (const e of cache?.embeds ?? []) {
    const d = app.metadataCache.getFirstLinkpathDest(e.link, note.path);
    if (d instanceof TFile && isImageExt(d.extension, settings.imageExtensions) && !ordered.includes(d)) ordered.push(d);
  }
  if (ordered.length === 0) return [];

  // 다른 노트의 링크 (리포트 노트 제외)
  const otherNotes = new Map<string, string[]>();
  for (const [md, links] of Object.entries(app.metadataCache.resolvedLinks)) {
    if (md === note.path || isReportNote(app, md)) continue;
    for (const f of ordered) {
      if (links[f.path]) otherNotes.set(f.path, [...(otherNotes.get(f.path) ?? []), md]);
    }
  }

  // 링크가 아닌 언급 — 볼트 전체 원문에서 이름이 나오는 횟수가 그 노트의 링크 수보다 많으면 보류
  const untracked = new Map<string, string[]>();
  const mdFiles = app.vault.getMarkdownFiles();
  const notice = new Notice(`본문에 이름이 적힌 곳을 살피는 중… 0/${mdFiles.length}`, 0);
  try {
    let i = 0;
    for (const md of mdFiles) {
      i++;
      if (i % 500 === 0) notice.setMessage(`본문에 이름이 적힌 곳을 살피는 중… ${i}/${mdFiles.length}`);
      if (isReportNote(app, md.path)) continue;
      const content = await app.vault.cachedRead(md);
      for (const f of ordered) {
        if (!content.includes(f.basename) && !content.includes(encodeURI(f.basename))) continue;
        const mentions = countNameMentions(content, f.name);
        if (mentions > trackedRefs(app, md, f.path)) untracked.set(f.path, [...(untracked.get(f.path) ?? []), md.path]);
      }
    }
  } finally {
    notice.hide();
  }

  const canvas = await collectCanvasTargets(app);
  return ordered.map((f) => {
    const entry = manifestStore.byLocalPath(f.path);
    return {
      path: f.path,
      name: f.name,
      folder: f.parent && f.parent.path !== "/" ? f.parent.path : "",
      ext: f.extension,
      refsHere: trackedRefs(app, note, f.path),
      otherNotes: otherNotes.get(f.path) ?? [],
      untrackedIn: untracked.get(f.path) ?? [],
      canvasRefs: canvas.has(f.path) ? 1 : 0,
      protect: matchProtected(f.path, settings.naming),
      registered: entry ? entry.status : null,
    };
  });
}

export async function openRenameModal(plugin: A4pImagePlugin, note: TFile): Promise<void> {
  const candidates = await collectCandidates(plugin, note);
  if (candidates.length === 0) {
    new Notice(`${note.basename}에 볼트 이미지 임베드가 없습니다.`);
    return;
  }
  const folderNames = new Map<string, string[]>();
  for (const c of candidates) if (!folderNames.has(c.folder)) folderNames.set(c.folder, plugin.uploader.folderFileNames(c.folder));
  const rows = planRenames({
    notePath: note.path,
    candidates,
    folderNames,
    rules: plugin.uploader.namingRules(),
    imageExts: plugin.settings.imageExtensions,
    linksAutoUpdate: linksAutoUpdate(plugin.app),
    now: new Date(),
  });
  // 실행 직전 재검증용 — 미리보기 때의 내용 해시
  const hashes = new Map<string, string>();
  for (const r of rows) {
    if (!r.selectable) continue;
    const f = plugin.app.vault.getAbstractFileByPath(r.path);
    if (f instanceof TFile) hashes.set(r.path, await sha256Hex(await plugin.app.vault.readBinary(f)));
  }
  new RenameModal(plugin.app, plugin, note, rows, hashes).open();
}

class RenameModal extends Modal {
  private selected = new Set<string>();

  constructor(
    app: App,
    private plugin: A4pImagePlugin,
    private note: TFile,
    private rows: RenameRow[],
    private hashes: Map<string, string>,
  ) {
    super(app);
    for (const r of rows) if (r.selectable) this.selected.add(r.path);
  }

  onOpen(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("a4p-image-rename");
    contentEl.createEl("h3", { text: `이미지 이름 정리 — ${this.note.basename}` });
    const can = this.rows.filter((r) => r.selectable).length;
    contentEl.createEl("p", {
      text: `이미지 ${this.rows.length}개 중 ${can}개를 바꿀 수 있습니다. 체크한 것만 바꾸고, 링크는 옵시디언이 따라 고칩니다.`,
    });
    const list = contentEl.createDiv({ cls: "a4p-image-plan-list" });
    for (const row of this.rows) {
      const item = list.createEl("label", { cls: "a4p-image-plan-item a4p-image-register-row" });
      const box = item.createEl("input", { attr: { type: "checkbox" } });
      box.checked = this.selected.has(row.path);
      box.disabled = !row.selectable;
      box.addEventListener("change", () => {
        if (box.checked) this.selected.add(row.path);
        else this.selected.delete(row.path);
        this.renderButtons();
      });
      const info = item.createDiv({ cls: "a4p-image-register-info" });
      info.createDiv({ text: row.to ? `${row.from} → ${row.to}` : row.from });
      const meta = [`이 노트의 참조 ${row.refsHere}개`];
      if (row.reason) meta.push(row.reason);
      if (row.note) meta.push(row.note);
      info.createDiv({ cls: "dedup", text: meta.join(" · ") });
    }
    contentEl.createDiv({ cls: "a4p-image-modal-buttons a4p-image-rename-buttons" });
    this.renderButtons();
  }

  private renderButtons(): void {
    const box = this.contentEl.querySelector(".a4p-image-rename-buttons") as HTMLElement | null;
    if (!box) return;
    box.empty();
    box.createEl("button", { text: "취소" }).addEventListener("click", () => this.close());
    const run = box.createEl("button", { text: `이름 바꾸기 (${this.selected.size}개)`, cls: "mod-cta" });
    run.disabled = this.selected.size === 0;
    run.addEventListener("click", () => {
      this.close();
      void this.execute();
    });
  }

  private async execute(): Promise<void> {
    const { app, uploader, reservations } = this.plugin;
    const targets = this.rows.filter((r) => r.selectable && r.to && this.selected.has(r.path));
    const done: Array<{ row: RenameRow; newPath: string }> = [];
    const skipped: string[] = [];
    for (const row of targets) {
      const file = app.vault.getAbstractFileByPath(row.path);
      if (!(file instanceof TFile)) {
        skipped.push(`${row.from}: 파일이 없어졌습니다.`);
        continue;
      }
      // 실행 직전 재검증 — 내용·사용처·이름 자리가 미리보기 때와 같을 때만
      const hash = await sha256Hex(await app.vault.readBinary(file));
      if (hash !== this.hashes.get(row.path)) {
        skipped.push(`${row.from}: 미리보기 뒤 내용이 바뀌어 건너뜀`);
        continue;
      }
      const shared = Object.entries(app.metadataCache.resolvedLinks).some(
        ([md, links]) => md !== this.note.path && !!links[row.path] && !isReportNote(app, md),
      );
      if (shared) {
        skipped.push(`${row.from}: 미리보기 뒤 다른 노트가 쓰기 시작해 건너뜀`);
        continue;
      }
      const to = row.to as string;
      const takenNow = uploader.folderFileNames(row.folder).some((n) => nameKey(n) === nameKey(to));
      const release = takenNow ? null : reservations.tryReserve(row.folder, to);
      if (!release) {
        skipped.push(`${row.from}: ${to} 자리가 그 사이 찼습니다 — 다시 실행하세요`);
        continue;
      }
      try {
        const newPath = uploader.joinPath(row.folder, to);
        await app.fileManager.renameFile(file, newPath);
        done.push({ row, newPath });
      } catch (e) {
        skipped.push(`${row.from}: ${e instanceof Error ? e.message : String(e)}`);
      } finally {
        release();
      }
    }

    // 바꾼 뒤 이 노트의 링크가 새 경로를 가리키는지 확인 (캐시 갱신을 잠시 기다린다)
    await new Promise((r) => window.setTimeout(r, 1500));
    const unverified = done.filter(({ row, newPath }) => trackedRefs(app, this.note, newPath) < row.refsHere);
    let msg = `이미지 이름 ${done.length}개를 바꿨습니다.`;
    if (skipped.length > 0) msg += ` 건너뜀 ${skipped.length}개.`;
    if (unverified.length > 0) msg += ` 링크 확인이 안 된 ${unverified.length}개는 노트를 직접 확인하세요.`;
    new Notice(msg, 10000);
    if (skipped.length > 0 || unverified.length > 0) {
      console.warn(
        "[a4p-image] 이름 정리 결과:\n" +
          [...skipped, ...unverified.map((u) => `${u.newPath}: 링크 확인 안 됨`)].join("\n"),
      );
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}
