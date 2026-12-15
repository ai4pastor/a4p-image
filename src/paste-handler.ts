import { Editor, MarkdownFileInfo, MarkdownView, Notice } from "obsidian";
import type A4pImagePlugin from "./main";
import { classifyTransfer } from "./transfer";
import type { InsertItem } from "./insert-batch";

/**
 * 붙여넣기·드롭 연결 — 동기 판정 → preventDefault → 비동기 처리.
 * 이미지 파일만 있는 입력만 직접 처리하고, 본문이 섞이거나 다른 플러그인이 먼저 처리한 입력은 기본 동작에 맡긴다.
 * 기본 동작으로 넘긴 이미지 입력은 '기본 붙여넣기 이미지 이름 정리'(켰을 때만)의 후보로 알린다.
 */
export function registerPasteHandlers(plugin: A4pImagePlugin): void {
  let warnedNotConfigured = false;

  const handle = (
    evt: ClipboardEvent | DragEvent,
    kind: "paste" | "drop",
    data: DataTransfer | null,
    editor: Editor,
    info: MarkdownView | MarkdownFileInfo,
  ): void => {
    if (!data) return;
    const files = Array.from(data.files);

    if (evt.defaultPrevented) {
      // 다른 플러그인이 먼저 처리했다 — 직접 처리하지 않는다
      if (files.some((f) => f.type.startsWith("image/"))) plugin.watcher.expect(kind, info, editor, files);
      return;
    }

    const decision = classifyTransfer({
      kind,
      files: files.map((f) => ({ name: f.name, type: f.type, size: f.size })),
      plain: data.getData("text/plain") ?? "",
      html: data.getData("text/html") ?? "",
      uriList: data.getData("text/uri-list") ?? "",
      imageExtensions: plugin.settings.imageExtensions,
    });
    if (decision.action === "ignore") return;
    if (decision.action === "native-with-images") {
      plugin.watcher.expect(kind, info, editor, files);
      return;
    }

    const r2Ok = plugin.r2.isConfigured();
    if (!r2Ok && !plugin.settings.naming.handleWithoutR2) {
      if (!warnedNotConfigured) {
        warnedNotConfigured = true;
        new Notice(
          "A4P Image: R2 설정이 없어 기본 붙여넣기로 처리합니다. 설정에서 R2 정보를 입력하거나 'R2 없이도 붙여넣기 처리'를 켜세요.",
        );
      }
      plugin.watcher.expect(kind, info, editor, files);
      return;
    }

    evt.preventDefault();
    if (kind === "drop") moveCursorToDrop(editor, evt as DragEvent);

    // 대상 노트는 이벤트 시점에 한 번만 확정한다 — 처리 중 활성 파일이 바뀌어도 그 노트로 넣지 않는다
    const sourceNote = info.file ?? null;
    const items: InsertItem[] = files.map((f) => ({
      displayName: f.name || "이미지",
      origin: kind,
      load: async () => ({ buf: await f.arrayBuffer(), name: f.name || undefined, mime: f.type }),
    }));
    void plugin.inserter.run(
      {
        editor,
        sourceNote,
        editorShowsNote: () => (info.file?.path ?? null) === (sourceNote?.path ?? null),
        localOnly: !r2Ok,
      },
      items,
    );
  };

  plugin.registerEvent(
    plugin.app.workspace.on("editor-paste", (evt, editor, info) => handle(evt, "paste", evt.clipboardData, editor, info)),
  );
  plugin.registerEvent(
    plugin.app.workspace.on("editor-drop", (evt, editor, info) => handle(evt, "drop", evt.dataTransfer, editor, info)),
  );
}

/** 드롭한 좌표로 커서를 옮긴다 (옵시디언 기본 드롭과 같은 위치) — CodeMirror가 없으면 그대로 */
function moveCursorToDrop(editor: Editor, evt: DragEvent): void {
  const cm = (editor as unknown as { cm?: { posAtCoords?: (c: { x: number; y: number }) => number | null } }).cm;
  const offset = cm?.posAtCoords?.({ x: evt.clientX, y: evt.clientY });
  if (typeof offset === "number") editor.setCursor(editor.offsetToPos(offset));
}
