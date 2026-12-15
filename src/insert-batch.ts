/**
 * 표식을 먼저 넣고 결과로 바꾸는 삽입 흐름 — 붙여넣기·드롭·Eagle이 같이 쓴다.
 *
 * 1. 첫 업로드를 기다리기 전에 파일마다 고유 표식을 순서대로 한꺼번에 넣는다 (노트를 바꿔도 원래 노트·원래 순서).
 * 2. 한 장씩 처리하고 그 장의 표식만 바꾼다 (note-edit.replaceMarker 규칙: 열린 에디터 우선, 지워진 표식은 다시 넣지 않음).
 * 3. 볼트에 사본 없이 실패하면 바이트를 실패 보관함에 두고 표식 자리에 위치 표시 주석을 남긴다.
 */
import { Editor, Notice, TFile } from "obsidian";
import type A4pImagePlugin from "./main";
import type { UploadOutcome } from "./types";
import { secureRandomId } from "./filename";
import { MarkerResult, replaceMarker } from "./note-edit";
import { sha256Hex } from "./r2/sigv4";
import { RecoveryModal } from "./recovery";

export interface InsertItem {
  displayName: string;
  origin: "paste" | "drop" | "eagle";
  /** 바이트 읽기 — 표식을 넣은 뒤에 부른다 */
  load: () => Promise<{ buf: ArrayBuffer; name?: string; mime: string }>;
  /** 업로드 성공 뒤 추가 기록 (Eagle 항목 ID 등) */
  afterUpload?: (outcome: Extract<UploadOutcome, { status: "uploaded" }>) => void;
}

export interface InsertContext {
  editor: Editor;
  /** 이벤트 시점에 확정한 노트 — 이후 활성 파일로 바꾸지 않는다 */
  sourceNote: TFile | null;
  /** 이 에디터가 지금도 sourceNote를 보여 주는가 (info.file로 확인) */
  editorShowsNote: () => boolean;
  /** R2 없이 볼트에만 저장 */
  localOnly: boolean;
}

type PlaceholderState = "pending" | "replacing" | "done" | "cancelled";

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function escapeAlt(text: string): string {
  return text.replace(/([[\]])/g, "\\$1");
}

/** 표식에 넣을 이름 — 링크 문법을 깨는 글자와 줄바꿈을 뺀다 */
function placeholderName(name: string): string {
  return name.replace(/[[\]()\r\n]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "이미지";
}

export class Inserter {
  constructor(private plugin: A4pImagePlugin) {}

  /** 로컬 파일 임베드 — 사용자의 링크 형식 설정(위키링크·최단 경로 등)을 따른다 */
  localEmbed(path: string, notePath: string | null): string {
    const file = this.plugin.app.vault.getAbstractFileByPath(path);
    if (file instanceof TFile) return `!${this.plugin.app.fileManager.generateMarkdownLink(file, notePath ?? "")}`;
    return `![[${path}]]`;
  }

  /** 업로드 결과 → 노트에 넣을 글 ("" = 넣을 것 없음) */
  async textForOutcome(outcome: UploadOutcome, notePath: string | null): Promise<string> {
    if (outcome.status === "uploaded") return `![${escapeAlt(outcome.stem)}](${outcome.url})`;
    if (outcome.status === "local") return this.localEmbed(outcome.localPath, notePath);
    if (outcome.localPath && this.plugin.settings.fallbackToLocalEmbed) return this.localEmbed(outcome.localPath, notePath);
    return "";
  }

  async run(ctx: InsertContext, items: InsertItem[]): Promise<void> {
    if (items.length === 0) return;
    const batch = secureRandomId(8);
    const selectionText = ctx.editor.getSelection();
    const jobs = items.map((item, i) => ({
      item,
      marker: `![업로드 중 ${placeholderName(item.displayName)}…](a4pimg://${batch}-${i})`,
      state: "pending" as PlaceholderState,
    }));
    // 첫 업로드를 기다리기 전에 모든 표식을 순서대로 넣는다 — 처리 중 노트를 바꿔도 원래 노트·원래 순서
    ctx.editor.replaceSelection(jobs.map((j) => j.marker).join("\n"));
    const notePath = ctx.sourceNote?.path ?? null;

    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      let outcome: UploadOutcome;
      let loaded: { buf: ArrayBuffer; name?: string; mime: string } | null = null;
      try {
        loaded = await job.item.load();
        outcome = await this.plugin.uploader.process(loaded.buf, {
          name: loaded.name,
          mime: loaded.mime,
          sourceNotePath: notePath,
          origin: job.item.origin,
          localOnly: ctx.localOnly,
        });
      } catch (e) {
        outcome = { status: "failed", stage: "local", localPath: null, entryId: null, error: errText(e), notices: [] };
      }

      let text = await this.textForOutcome(outcome, notePath);
      let recoveryId: string | null = null;
      if (outcome.status === "failed" && !outcome.localPath && loaded) {
        // 볼트에 사본이 없다 — 바이트를 보관하고 위치 표시를 남긴다
        const rec = this.plugin.recovery.add({
          name: loaded.name || job.item.displayName,
          mime: loaded.mime,
          buf: loaded.buf,
          hash: await sha256Hex(loaded.buf),
          notePath,
          origin: job.item.origin,
          error: outcome.error,
        });
        recoveryId = rec.id;
        text = rec.marker ?? "";
        // 선택한 글을 표식으로 바꿨는데 이미지를 못 넣었으면 그 글을 되살린다
        if (i === 0 && selectionText) text = selectionText + text;
      }

      job.state = "replacing";
      const extra = ctx.editorShowsNote() ? ctx.editor : null;
      let res: MarkerResult;
      try {
        res = await replaceMarker(this.plugin.app, notePath, job.marker, text, extra);
      } catch (e) {
        console.error("[a4p-image] 표식 치환 실패", e);
        res = "missing";
      }
      job.state = res === "editor" || res === "file" ? "done" : "cancelled";

      if (job.state === "done") {
        if (outcome.status === "failed" && outcome.localPath && outcome.entryId && text && notePath) {
          this.plugin.uploader.recordFallbackLink(outcome.entryId, notePath, text);
        }
      } else if (recoveryId) {
        this.plugin.recovery.clearMarker(recoveryId);
      }
      if (outcome.status === "uploaded") job.item.afterUpload?.(outcome);
      this.report(outcome, res, job.item.displayName);
    }
  }

  private report(outcome: UploadOutcome, res: MarkerResult, displayName: string): void {
    for (const msg of outcome.notices) new Notice(msg, 8000);
    if (outcome.status === "uploaded" && outcome.reused && outcome.notices.length === 0) {
      new Notice("이미 올린 이미지 — 기존 URL을 썼습니다.");
    }
    if (outcome.status === "failed") {
      if (outcome.localPath) {
        new Notice(
          this.plugin.settings.fallbackToLocalEmbed
            ? `업로드 실패 — 로컬 링크로 넣었습니다. 나중에 '실패한 업로드 재시도'를 실행하세요.\n(${outcome.error})`
            : `업로드 실패 — 볼트에 저장된 파일은 갤러리에 있습니다. '실패한 업로드 재시도'로 다시 올릴 수 있습니다.\n(${outcome.error})`,
          10000,
        );
      } else {
        this.recoveryNotice(`${displayName}을(를) 저장하지 못했습니다.\n(${outcome.error})`);
      }
    }
    if (res === "missing" || res === "ambiguous" || res === "no-note") {
      const why =
        res === "missing"
          ? "삽입 위치 표식이 지워져"
          : res === "ambiguous"
            ? "삽입 위치 표식이 여러 개라"
            : "대상 노트를 찾지 못해";
      const where =
        outcome.status === "failed" && !outcome.localPath
          ? " 이미지는 '실패한 붙여넣기 이미지 복구'에 있습니다."
          : outcome.status === "failed" || outcome.status === "local" || outcome.status === "uploaded"
            ? " 이미지는 볼트·갤러리에 있습니다."
            : "";
      new Notice(`${why} 노트에 넣지 않았습니다.${where}`, 10000);
    }
  }

  private recoveryNotice(message: string): void {
    const frag = document.createDocumentFragment();
    frag.createDiv({ text: message });
    frag.createDiv({ text: "노트의 위치 표시 주석 자리에서 다시 시도할 수 있습니다." });
    const btn = frag.createEl("button", { text: "복구 창 열기" });
    btn.addEventListener("click", () => new RecoveryModal(this.plugin.app, this.plugin).open());
    new Notice(frag, 0);
  }
}
