/**
 * 기본 붙여넣기 이미지 이름 정리 (설정 '기본 붙여넣기 이미지 이름 정리' — 기본 꺼짐).
 *
 * A4P가 직접 처리하지 않은 이미지 입력(글이 섞인 붙여넣기, 이미지+PDF 드롭, 다른 플러그인이 먼저 처리한 이벤트,
 * R2 미설정)으로 옵시디언이 만든 파일의 이름을, 아래가 모두 맞을 때만 그 노트의 규칙으로 바꾼다.
 *   1. 이벤트 — 그 노트에서 이미지 파일이 든 paste/drop이 있었다 (10초 보관)
 *   2. 새 파일 — 그 사이 생긴 이미지이고, 크기·SHA-256이 이벤트 때 받은 파일과 같다 (파일을 만든 출처 증명).
 *      같은 바이트가 진행 중인 두 이벤트에 함께 있으면 어느 노트 것인지 모호하므로 무시한다
 *   3. 새 참조 — 그 노트에 이벤트 직전에 없던 임베드가 생겼고 바로 그 파일을 가리킨다
 *   4. 공유 아님 — 메타데이터 해석(resolved)이 끝난 뒤 다른 노트가 그 파일을 참조하지 않는다
 * 외부 프로그램이 만든 지도, 동기화로 들어온 파일, 시작 때 스캔은 1·2를 만족하지 못해 대상이 아니다.
 */
import { Editor, MarkdownFileInfo, MarkdownView, Notice, TAbstractFile, TFile } from "obsidian";
import type A4pImagePlugin from "./main";
import { isImageExt } from "./filename";
import { decideImageName, matchProtected, nameKey } from "./naming";
import { sha256Hex } from "./r2/sigv4";
import { extractEmbedTargets } from "./transfer";

const EXPECT_TTL_MS = 10_000;

interface Expectation {
  id: number;
  kind: "paste" | "drop";
  notePath: string;
  at: number;
  /** 이벤트 직전 그 노트가 가리키던 파일 경로 (캐시 + 에디터 원문, 넉넉히) */
  before: Set<string>;
  /** 이벤트 때 받은 이미지 파일 — 아직 짝을 못 찾은 것 */
  files: Array<{ size: number; hash: Promise<string | null> }>;
  /** 바이트가 증명된 새 파일 */
  candidates: Set<string>;
  /** 처리를 끝낸 파일 (바꿨든 건너뛰었든) */
  handled: Set<string>;
  /** 그 노트의 메타데이터가 바뀌었고 아직 해석(resolved)을 기다린다 */
  changedPending: boolean;
  /** 이벤트 뒤 "바뀜 → 해석 끝"이 한 번 이상 지나갔다 — 늦게 생긴 후보도 바로 확인할 수 있다 */
  resolvedOnce: boolean;
}

export class NativeAttachmentWatcher {
  private expectations: Expectation[] = [];
  private ready = false;
  private seq = 0;

  constructor(private plugin: A4pImagePlugin) {}

  register(): void {
    const { app } = this.plugin;
    // 시작 때 기존 파일마다 오는 create 이벤트는 무시한다
    app.workspace.onLayoutReady(() => {
      this.ready = true;
    });
    this.plugin.registerEvent(app.vault.on("create", (f) => void this.onCreate(f)));
    this.plugin.registerEvent(
      app.metadataCache.on("changed", (file) => {
        for (const exp of this.expectations) if (exp.notePath === file.path) exp.changedPending = true;
      }),
    );
    this.plugin.registerEvent(app.metadataCache.on("resolved", () => void this.onResolved()));
    this.plugin.registerInterval(window.setInterval(() => this.prune(), 5_000));
  }

  destroy(): void {
    this.expectations = [];
  }

  private get enabled(): boolean {
    return this.ready && this.plugin.settings.naming.watchNative;
  }

  /** 기본 처리로 넘긴 이미지 입력을 알린다 (대상 노트를 모르면 아무것도 하지 않는다) */
  expect(kind: "paste" | "drop", info: MarkdownView | MarkdownFileInfo, editor: Editor, files: File[]): void {
    if (!this.enabled) return;
    const note = info.file;
    if (!note) return;
    const images = files.filter((f) => f.type.startsWith("image/"));
    if (images.length === 0) return;
    const { metadataCache } = this.plugin.app;
    const before = new Set<string>();
    for (const e of metadataCache.getFileCache(note)?.embeds ?? []) {
      const d = metadataCache.getFirstLinkpathDest(e.link, note.path);
      if (d) before.add(d.path);
    }
    for (const target of extractEmbedTargets(editor.getValue())) {
      const d = metadataCache.getFirstLinkpathDest(target, note.path);
      if (d) before.add(d.path);
    }
    this.expectations.push({
      id: ++this.seq,
      kind,
      notePath: note.path,
      at: Date.now(),
      before,
      files: images.map((f) => ({
        size: f.size,
        hash: f
          .arrayBuffer()
          .then((b) => sha256Hex(b))
          .catch(() => null),
      })),
      candidates: new Set(),
      handled: new Set(),
      changedPending: false,
      resolvedOnce: false,
    });
  }

  /** 시간이 지났거나, 받은 파일의 짝을 모두 찾고 처리까지 끝낸 기대는 정리한다 */
  private prune(): void {
    const now = Date.now();
    this.expectations = this.expectations.filter((e) => {
      if (now - e.at >= EXPECT_TTL_MS) return false;
      const finished = e.files.length === 0 && [...e.candidates].every((c) => e.handled.has(c));
      return !finished;
    });
  }

  private async onCreate(f: TAbstractFile): Promise<void> {
    if (!this.enabled || !(f instanceof TFile)) return;
    const { settings, manifestStore, uploader, app } = this.plugin;
    if (!isImageExt(f.extension, settings.imageExtensions)) return;
    if (uploader.isSelfCreated(f.path)) return; // A4P가 직접 만든 파일
    if (manifestStore.byLocalPath(f.path)) return; // 이미 등록된 백업
    if (matchProtected(f.path, settings.naming)) return; // 보호 대상
    this.prune();
    if (Date.now() - f.stat.ctime > EXPECT_TTL_MS) return; // 새로 만든 파일이 아님
    const sizeHits = this.expectations.filter((e) => e.files.some((x) => x.size === f.stat.size));
    if (sizeHits.length === 0) return;
    const hash = await sha256Hex(await app.vault.readBinary(f));
    const matches: Array<{ exp: Expectation; file: Expectation["files"][number] }> = [];
    for (const exp of sizeHits) {
      for (const x of exp.files) {
        if (x.size === f.stat.size && (await x.hash) === hash) {
          matches.push({ exp, file: x });
          break;
        }
      }
    }
    if (matches.length !== 1) return; // 짝이 없거나, 같은 바이트가 두 이벤트에 있어 모호
    const { exp, file } = matches[0];
    exp.files.splice(exp.files.indexOf(file), 1);
    exp.candidates.add(f.path);
    // 노트 저장·해석이 해시 계산보다 먼저 끝났으면 지금 확인한다
    if (exp.resolvedOnce) await this.tryConfirm(exp);
  }

  private async onResolved(): Promise<void> {
    if (!this.enabled) return;
    for (const exp of [...this.expectations]) {
      if (!exp.changedPending) continue;
      exp.changedPending = false;
      exp.resolvedOnce = true;
      if (exp.candidates.size > 0) await this.tryConfirm(exp);
    }
  }

  private async tryConfirm(exp: Expectation): Promise<void> {
    const { app } = this.plugin;
    const note = app.vault.getAbstractFileByPath(exp.notePath);
    if (!(note instanceof TFile)) return;
    const embeds = app.metadataCache.getFileCache(note)?.embeds ?? [];
    for (const path of exp.candidates) {
      if (exp.handled.has(path)) continue;
      if (exp.before.has(path)) {
        exp.handled.add(path);
        continue;
      }
      const referenced = embeds.some((e) => app.metadataCache.getFirstLinkpathDest(e.link, note.path)?.path === path);
      if (!referenced) continue; // 아직 링크가 캐시에 없음 — 다음 resolved 때
      exp.handled.add(path);
      const shared = Object.entries(app.metadataCache.resolvedLinks).some(([md, links]) => md !== note.path && !!links[path]);
      if (shared) continue;
      await this.renameCandidate(exp, note, path);
    }
  }

  private async renameCandidate(exp: Expectation, note: TFile, path: string): Promise<void> {
    const { app, uploader, reservations, settings } = this.plugin;
    const alwaysUpdate = (app.vault as unknown as { getConfig?: (k: string) => unknown }).getConfig?.("alwaysUpdateLinks");
    if (alwaysUpdate !== true) return; // 링크 자동 갱신이 꺼져 있으면 바꾸지 않는다
    const file = app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return;
    const rules = uploader.namingRules();
    if (exp.kind === "paste" && rules.scheme !== "note") return; // 시간 기반 설정이면 옵시디언 이름 그대로
    if (exp.kind === "drop" && rules.dropRule !== "note") return; // 드롭은 '붙여넣기와 같은 규칙'일 때만
    const folder = file.parent?.path === "/" ? "" : file.parent?.path ?? "";
    const taken = [...uploader.folderFileNames(folder).filter((n) => n !== file.name), ...reservations.namesIn(folder)];
    const decision = decideImageName(
      {
        kind: exp.kind === "paste" ? "native-paste" : "native-drop",
        originalName: file.name,
        ext: file.extension,
        notePath: note.path,
        taken,
        imageExts: settings.imageExtensions,
        now: new Date(),
      },
      rules,
    );
    if (decision.rule !== "note-template" || nameKey(decision.name) === nameKey(file.name)) return;
    const release = reservations.tryReserve(folder, decision.name);
    if (!release) return;
    const oldName = file.name;
    try {
      const newPath = uploader.joinPath(folder, decision.name);
      await app.fileManager.renameFile(file, newPath);
      new Notice(`이미지 이름 정리: ${oldName} → ${decision.name}`);
      window.setTimeout(() => {
        const ok = (app.metadataCache.getFileCache(note)?.embeds ?? []).some(
          (e) => app.metadataCache.getFirstLinkpathDest(e.link, note.path)?.path === newPath,
        );
        if (!ok) new Notice(`이름을 바꾼 뒤 ${note.basename}의 링크가 새 이름을 가리키는지 확인하지 못했습니다. 노트를 확인하세요.`, 10000);
      }, 2_000);
    } catch (e) {
      console.error("[a4p-image] 기본 붙여넣기 이미지 이름 정리 실패", e);
    } finally {
      release();
    }
  }
}
