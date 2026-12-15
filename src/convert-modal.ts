/**
 * 기존 이미지 클라우드 등록 (이전 이름: 로컬 이미지 → 클라우드 변환).
 *
 * 미리보기에서 노트 수·고유 이미지 수·참조 수를 보여 주고, 승인한 범위만 실행한다.
 * - 방식 ① R2에 등록하고 노트의 로컬 링크는 그대로 (본문 변경 0)
 * - 방식 ② R2에 등록하고 선택한 노트의 링크만 공개 URL로 (정확한 임베드 위치만, 승인 때와 본문이 같을 때만)
 * 이미지 체크를 끄면 그 이미지는 등록하지 않는다(로컬 유지). 보호 대상은 기본으로 꺼 둔다.
 * 기존 파일은 다시 압축하지 않는다 (지도 PNG 원본 보존).
 */
import { App, Modal, Notice, TFile } from "obsidian";
import type A4pImagePlugin from "./main";
import type { ManifestEntry, UploadOutcome } from "./types";
import { PositionedReplacement, applyPositionedReplacements, fingerprint, formatBytes } from "./convert";
import { isImageExt } from "./filename";
import { ProtectMatch, matchProtected } from "./naming";
import { LocatedEmbed, readNoteWithEmbeds, urlReplacementFor } from "./embed-scan";
import { applyToNote } from "./note-edit";

export type RegisterMode = "keep-local" | "url";

export interface NoteSnapshot {
  note: TFile;
  content: string;
  fingerprint: string;
  /** 볼트 안 이미지를 가리키는 임베드 (위치가 본문과 맞는 것만) */
  embeds: LocatedEmbed[];
  mismatched: number;
}

export interface ImageRow {
  file: TFile;
  notes: Set<string>;
  refs: number;
  entry: ManifestEntry | null;
  label: string;
  protect: ProtectMatch | null;
  checked: boolean;
}

export interface RegisterOptions {
  scopeLabel: string;
  defaultMode: RegisterMode;
  /** URL 방식에서 노트를 모두 체크한 채로 열지 (기존 변환 명령) */
  allNotesChecked: boolean;
}

/** 노트들에서 볼트 안 이미지 임베드를 읽는다 — 이미지 임베드가 있는 노트만 본문을 읽는다 */
export async function scanNotes(plugin: A4pImagePlugin, notes: TFile[]): Promise<NoteSnapshot[]> {
  const { app, settings } = plugin;
  const out: NoteSnapshot[] = [];
  for (const note of notes) {
    const cache = app.metadataCache.getFileCache(note);
    const hasImage = (cache?.embeds ?? []).some((e) => {
      const d = app.metadataCache.getFirstLinkpathDest(e.link, note.path);
      return !!d && isImageExt(d.extension, settings.imageExtensions);
    });
    if (!hasImage) continue;
    const { content, embeds, mismatched } = await readNoteWithEmbeds(app, note);
    const images = embeds.filter((e) => !!e.target && isImageExt(e.target.extension, settings.imageExtensions));
    if (images.length === 0) continue;
    out.push({ note, content, fingerprint: fingerprint(content), embeds: images, mismatched });
  }
  return out;
}

function statusLabel(plugin: A4pImagePlugin, file: TFile, entry: ManifestEntry | null): string {
  if (!entry) return "새로 올림";
  if (plugin.manifestStore.isCollided(entry)) return "예전 주소 충돌 — 새 주소로 올림";
  if (entry.status !== "uploaded") return "실패 기록 — 다시 올림";
  if (entry.storedHash) return "등록됨 — 내용이 같으면 주소 재사용";
  const unchanged = file.stat.size === entry.size && file.stat.mtime <= (entry.uploadedAt ?? entry.createdAt) + 5000;
  return unchanged ? "등록됨 — 주소 재사용" : "등록 뒤 바뀜 — 새 버전으로 올림";
}

/** 고유 이미지별 행 — 노트 수·참조 수·등록 상태·보호 여부 (보호 대상은 기본 체크 해제 = 로컬 유지) */
export function buildImageRows(plugin: A4pImagePlugin, snapshots: NoteSnapshot[]): ImageRow[] {
  const byPath = new Map<string, ImageRow>();
  for (const snap of snapshots) {
    for (const e of snap.embeds) {
      const file = e.target as TFile;
      let row = byPath.get(file.path);
      if (!row) {
        const entry = plugin.manifestStore.byLocalPath(file.path);
        const protect = matchProtected(file.path, plugin.settings.naming);
        row = { file, notes: new Set(), refs: 0, entry, label: statusLabel(plugin, file, entry), protect, checked: !protect };
        byPath.set(file.path, row);
      }
      row.notes.add(snap.note.path);
      row.refs++;
    }
  }
  return [...byPath.values()];
}

export async function openRegisterModal(plugin: A4pImagePlugin, notes: TFile[], opts: RegisterOptions): Promise<void> {
  if (!plugin.r2.isConfigured()) {
    new Notice("R2 설정이 완료되지 않았습니다. 설정에서 R2 정보를 먼저 입력하세요.");
    return;
  }
  const notice = new Notice("노트의 이미지를 살피는 중…", 0);
  let snapshots: NoteSnapshot[];
  try {
    snapshots = await scanNotes(plugin, notes);
  } finally {
    notice.hide();
  }
  if (snapshots.length === 0) {
    new Notice(`${opts.scopeLabel}에 등록할 볼트 이미지가 없습니다.`);
    return;
  }
  new RegisterModal(plugin.app, plugin, snapshots, opts).open();
}

class RegisterModal extends Modal {
  private mode: RegisterMode;
  private rows: ImageRow[] = [];
  private checkedNotes = new Set<string>();

  constructor(
    app: App,
    private plugin: A4pImagePlugin,
    private snapshots: NoteSnapshot[],
    private opts: RegisterOptions,
  ) {
    super(app);
    this.mode = opts.defaultMode;
    this.rows = buildImageRows(plugin, snapshots);
    if (opts.allNotesChecked) for (const s of snapshots) this.checkedNotes.add(s.note.path);
  }

  onOpen(): void {
    this.render();
  }

  private render(): void {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.addClass("a4p-image-register");
    const totalRefs = this.rows.reduce((s, r) => s + r.refs, 0);
    const registered = this.rows.filter((r) => r.entry?.status === "uploaded").length;
    const totalSize = this.rows.reduce((s, r) => s + r.file.stat.size, 0);

    contentEl.createEl("h3", { text: `이미지 클라우드 등록 (${this.opts.scopeLabel})` });
    contentEl.createEl("p", {
      text:
        `노트 ${this.snapshots.length}개 · 고유 이미지 ${this.rows.length}개 · 참조 ${totalRefs}개 (${formatBytes(totalSize)})` +
        (registered > 0 ? ` · 그중 ${registered}개는 이미 등록됨` : ""),
    });
    const mismatched = this.snapshots.reduce((s, n) => s + n.mismatched, 0);
    if (mismatched > 0) {
      contentEl.createEl("p", {
        cls: "a4p-image-settings-status-line",
        text: `노트 캐시가 본문과 달라 임베드 ${mismatched}개는 목록에서 뺐습니다. 잠시 뒤 다시 열면 들어올 수 있습니다.`,
      });
    }

    // 방식
    const modeBox = contentEl.createDiv({ cls: "a4p-image-register-modes" });
    const addMode = (value: RegisterMode, title: string, desc: string) => {
      const label = modeBox.createEl("label", { cls: "a4p-image-register-mode" });
      const radio = label.createEl("input", { attr: { type: "radio", name: "a4p-register-mode" } });
      radio.checked = this.mode === value;
      radio.addEventListener("change", () => {
        this.mode = value;
        this.render();
      });
      const text = label.createDiv();
      text.createDiv({ cls: "a4p-image-register-mode-title", text: title });
      text.createDiv({ cls: "a4p-image-settings-status-line", text: desc });
    };
    addMode("keep-local", "R2에 등록하고 노트 링크는 그대로", "노트 본문은 바꾸지 않습니다. 갤러리·사용처·미사용 판정에는 등록된 이미지로 잡힙니다.");
    addMode("url", "R2에 등록하고 선택한 노트의 링크를 공개 URL로", "아래에서 체크한 노트의 임베드만 바꿉니다. 표시 폭(|740)·캡션은 그대로 둡니다.");

    // 이미지
    contentEl.createEl("h4", { text: "이미지 (체크를 끄면 등록하지 않고 로컬에만 둠)" });
    const list = contentEl.createDiv({ cls: "a4p-image-plan-list" });
    for (const row of this.rows) {
      const item = list.createEl("label", { cls: "a4p-image-plan-item a4p-image-register-row" });
      const box = item.createEl("input", { attr: { type: "checkbox" } });
      box.checked = row.checked;
      box.addEventListener("change", () => {
        row.checked = box.checked;
        this.renderRun();
      });
      const info = item.createDiv({ cls: "a4p-image-register-info" });
      info.createDiv({ text: row.file.path });
      const meta = [`노트 ${row.notes.size}개 · 참조 ${row.refs}개`, formatBytes(row.file.stat.size), row.label];
      if (row.protect) meta.push(`보호 대상(${row.protect.reason === "prefix" ? "이름" : "폴더"}: ${row.protect.match}) — 기본 로컬 유지`);
      info.createDiv({ cls: "dedup", text: meta.join(" · ") });
    }

    // 노트 (URL 방식에서만)
    if (this.mode === "url") {
      contentEl.createEl("h4", { text: "링크를 공개 URL로 바꿀 노트" });
      const notes = contentEl.createDiv({ cls: "a4p-image-plan-list" });
      for (const snap of this.snapshots) {
        const item = notes.createEl("label", { cls: "a4p-image-plan-item a4p-image-register-row" });
        const box = item.createEl("input", { attr: { type: "checkbox" } });
        box.checked = this.checkedNotes.has(snap.note.path);
        box.addEventListener("change", () => {
          if (box.checked) this.checkedNotes.add(snap.note.path);
          else this.checkedNotes.delete(snap.note.path);
          this.renderRun();
        });
        const info = item.createDiv({ cls: "a4p-image-register-info" });
        info.createDiv({ text: snap.note.path });
        info.createDiv({ cls: "dedup", text: `이미지 임베드 ${snap.embeds.length}개` });
      }
    }

    contentEl.createEl("p", {
      cls: "a4p-image-settings-status-line",
      text: "원본 로컬 파일은 지우거나 옮기지 않습니다. 기존 파일은 압축하지 않고 원본 그대로 올립니다.",
    });
    contentEl.createDiv({ cls: "a4p-image-modal-buttons a4p-image-register-buttons" });
    this.renderRun();
  }

  private renderRun(): void {
    const buttons = this.contentEl.querySelector(".a4p-image-register-buttons") as HTMLElement | null;
    if (!buttons) return;
    buttons.empty();
    const images = this.rows.filter((r) => r.checked).length;
    const notes = this.mode === "url" ? this.snapshots.filter((s) => this.checkedNotes.has(s.note.path)).length : 0;
    buttons.createEl("button", { text: "취소" }).addEventListener("click", () => this.close());
    const label =
      this.mode === "url" ? `등록하고 링크 변경 (이미지 ${images}개 · 노트 ${notes}개)` : `등록 실행 (이미지 ${images}개 · 노트 변경 없음)`;
    const run = buttons.createEl("button", { text: label, cls: "mod-cta" });
    run.disabled = images === 0;
    run.addEventListener("click", () => {
      this.close();
      void executeRegister(this.plugin, this.snapshots, this.rows.filter((r) => r.checked), this.mode, this.checkedNotes);
    });
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export interface RegisterResult {
  uploaded: number;
  reused: number;
  failures: string[];
  changedNotes: number;
  replaced: number;
  skippedNotes: string[];
  deferredLinks: number;
}

export async function executeRegister(
  plugin: A4pImagePlugin,
  snapshots: NoteSnapshot[],
  rows: ImageRow[],
  mode: RegisterMode,
  checkedNotes: Set<string>,
): Promise<RegisterResult> {
  const { app } = plugin;
  const results = new Map<string, UploadOutcome>();
  const failures: string[] = [];
  const notices = new Set<string>();
  const notice = new Notice(`등록 중… 0/${rows.length}`, 0);
  let done = 0;
  let uploaded = 0;
  let reused = 0;

  try {
    // 이미지별로 실패를 따로 모은다 — 한 장이 실패해도 나머지는 끝까지
    await mapPool(rows, 3, async (row) => {
      let outcome: UploadOutcome;
      try {
        outcome = await plugin.uploader.processExisting(row.file);
      } catch (e) {
        outcome = {
          status: "failed",
          stage: "local",
          localPath: null,
          entryId: null,
          error: e instanceof Error ? e.message : String(e),
          notices: [],
        };
      }
      results.set(row.file.path, outcome);
      for (const n of outcome.notices) notices.add(n);
      if (outcome.status === "uploaded") {
        if (outcome.reused) reused++;
        else uploaded++;
      } else if (outcome.status === "failed") {
        failures.push(`${row.file.path}: ${outcome.error}`);
      }
      done++;
      notice.setMessage(`등록 중… ${done}/${rows.length}`);
    });

    let changedNotes = 0;
    let replaced = 0;
    const skippedNotes: string[] = [];
    let deferredLinks = 0;
    if (mode === "url") {
      const approved = new Set(rows.map((r) => r.file.path));
      for (const snap of snapshots) {
        if (!checkedNotes.has(snap.note.path)) continue;
        try {
          const now = await readNoteWithEmbeds(app, snap.note);
          if (fingerprint(now.content) !== snap.fingerprint) {
            skippedNotes.push(`${snap.note.path}: 미리 본 뒤 노트가 바뀌어 건너뜀 — 다시 열어 확인하세요`);
            continue;
          }
          const reps: PositionedReplacement[] = [];
          const pending = new Map<string, string[]>();
          for (const e of snap.embeds) {
            const target = e.target as TFile;
            if (!approved.has(target.path)) continue;
            const o = results.get(target.path);
            if (o?.status === "uploaded") reps.push(urlReplacementFor(e, target, target.name, o.url));
            else if (o?.status === "failed" && o.entryId) {
              const list = pending.get(o.entryId) ?? [];
              list.push(e.original);
              pending.set(o.entryId, list);
            }
          }
          const res = await applyToNote(app, snap.note, now.content, reps);
          if (res.status !== "applied") {
            skippedNotes.push(`${snap.note.path}: 저장되지 않은 편집이 있어 건너뜀`);
            continue;
          }
          if (res.count > 0) {
            changedNotes++;
            replaced += res.count;
          }
          // 업로드에 실패한 이미지는 재시도 때 바꿀 수 있게 — 바꾼 뒤의 본문 기준으로 승인을 남긴다
          const after = applyPositionedReplacements(now.content, reps).content;
          for (const [entryId, embeds] of pending) {
            plugin.uploader.recordRegisterLinks(entryId, snap.note, embeds, after);
            deferredLinks += embeds.length;
          }
        } catch (e) {
          skippedNotes.push(`${snap.note.path}: ${e instanceof Error ? e.message : String(e)}`);
        }
      }
    }

    notice.hide();
    let summary = `등록 완료 — 새로 올림 ${uploaded}개, 주소 재사용 ${reused}개`;
    if (failures.length > 0) summary += `, 실패 ${failures.length}개`;
    summary += mode === "url" ? ` · 노트 ${changedNotes}개에서 임베드 ${replaced}개 변경` : " · 노트 변경 없음";
    if (skippedNotes.length > 0) summary += ` · 건너뛴 노트 ${skippedNotes.length}개`;
    new Notice(summary, 10000);
    for (const n of notices) new Notice(n, 8000);
    if (deferredLinks > 0) {
      new Notice(`업로드에 실패한 이미지의 링크 ${deferredLinks}개는 '실패한 업로드 재시도'가 성공하면 바꿉니다 (그 사이 노트가 바뀌면 다시 미리 봅니다).`, 10000);
    }
    if (failures.length > 0 || skippedNotes.length > 0) {
      console.warn("[a4p-image] 등록 결과:\n" + [...failures, ...skippedNotes].join("\n"));
      new Notice("실패·건너뜀 목록은 개발자 콘솔에 기록했습니다.", 8000);
    }
    return { uploaded, reused, failures, changedNotes, replaced, skippedNotes, deferredLinks };
  } catch (e) {
    notice.hide();
    new Notice(`등록 중단: ${e instanceof Error ? e.message : String(e)}`, 8000);
    return { uploaded, reused, failures: [...failures, String(e)], changedNotes: 0, replaced: 0, skippedNotes: [], deferredLinks: 0 };
  }
}

async function mapPool<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let index = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (index < items.length) {
      const i = index++;
      await fn(items[i]);
    }
  });
  await Promise.all(workers);
}
