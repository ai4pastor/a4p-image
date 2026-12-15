/**
 * 노트 본문 고치기 공통 도우미 — 표식 치환·링크 변경이 모두 여기를 지난다.
 *
 * 원칙
 * - 노트가 열려 있으면 에디터로 고친다 (실행 취소 가능, 저장 안 된 편집과 디스크 쓰기가 부딪히지 않는다).
 * - 열린 에디터에 찾는 글이 없으면 사용자가 지운 것으로 보고 디스크를 건드리지 않는다.
 * - 위치 치환은 승인·계산할 때의 본문과 지금 본문이 같을 때만 한다.
 */
import { App, Editor, EditorChange, MarkdownView, TFile } from "obsidian";
import { PositionedReplacement, applyPositionedReplacements } from "./convert";

/** 에디터가 화면 문서에 붙어 있는가 — 닫힌 캔버스 카드·떠 있는 창의 낡은 에디터를 거른다 */
export function isEditorAttached(editor: Editor): boolean {
  const cm = (editor as unknown as { cm?: { dom?: HTMLElement } }).cm;
  return cm?.dom ? cm.dom.isConnected : true;
}

/** 이 노트를 보여 주는 열린 에디터들 (분할 창·떠 있는 창 포함, 지연 로드된 탭 제외) */
export function openEditorsFor(app: App, notePath: string, extra?: Editor | null): Editor[] {
  const editors: Editor[] = [];
  app.workspace.iterateAllLeaves((leaf) => {
    const view = leaf.view;
    if (view instanceof MarkdownView && view.file?.path === notePath && isEditorAttached(view.editor)) {
      if (!editors.includes(view.editor)) editors.push(view.editor);
    }
  });
  if (extra && !editors.includes(extra) && isEditorAttached(extra)) editors.push(extra);
  return editors;
}

/** 에디터 → 그 에디터를 가진 마크다운 뷰의 노트 (없으면 null) */
export function noteOfEditor(app: App, editor: Editor): TFile | null {
  let found: TFile | null = null;
  app.workspace.iterateAllLeaves((leaf) => {
    if (!found && leaf.view instanceof MarkdownView && leaf.view.editor === editor) found = leaf.view.file;
  });
  return found;
}

export function countOccurrences(text: string, needle: string): number {
  if (!needle) return 0;
  let n = 0;
  let i = text.indexOf(needle);
  while (i >= 0) {
    n++;
    i = text.indexOf(needle, i + needle.length);
  }
  return n;
}

export type MarkerResult = "editor" | "file" | "missing" | "ambiguous" | "no-note";

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * 노트 안의 표식(유일한 글자열) 하나를 바꾼다.
 * - 열린 에디터가 있으면 거기서만: 0개 → missing(사용자가 지움, 디스크 금지), 여러 개·창마다 다름 → ambiguous.
 * - 닫혀 있으면 저장이 반영되도록 잠깐 기다렸다가 디스크에서 정확히 1개일 때만.
 * extraEditor: 호출하는 쪽이 "지금도 이 노트를 보여 준다"고 확인한 에디터 (캔버스 카드 편집기 등 탭이 아닌 에디터)
 */
export async function replaceMarker(
  app: App,
  notePath: string | null,
  marker: string,
  replacement: string,
  extraEditor?: Editor | null,
): Promise<MarkerResult> {
  if (!notePath) {
    if (extraEditor && isEditorAttached(extraEditor)) {
      const text = extraEditor.getValue();
      const n = countOccurrences(text, marker);
      if (n === 1) {
        const i = text.indexOf(marker);
        extraEditor.replaceRange(replacement, extraEditor.offsetToPos(i), extraEditor.offsetToPos(i + marker.length));
        return "editor";
      }
      return n > 1 ? "ambiguous" : "missing";
    }
    return "no-note";
  }

  const note = app.vault.getAbstractFileByPath(notePath);
  const editors = openEditorsFor(app, notePath, extraEditor);

  if (editors.length > 0) {
    const counts = editors.map((e) => countOccurrences(e.getValue(), marker));
    if (counts.every((c) => c === 0)) return "missing";
    if (counts.some((c) => c > 1) || new Set(counts).size > 1) return "ambiguous";
    const editor = editors[0];
    const text = editor.getValue();
    const i = text.indexOf(marker);
    editor.replaceRange(replacement, editor.offsetToPos(i), editor.offsetToPos(i + marker.length));
    return "editor";
  }

  if (!(note instanceof TFile)) return "no-note";
  let content = await app.vault.read(note);
  if (countOccurrences(content, marker) === 0) {
    await sleep(1500); // 방금 닫은 노트의 저장이 디스크에 닿기를 기다린다
    if (openEditorsFor(app, notePath).length > 0) return replaceMarker(app, notePath, marker, replacement, null);
    content = await app.vault.read(note);
  }
  const n = countOccurrences(content, marker);
  if (n === 0) return "missing";
  if (n > 1) return "ambiguous";
  let done = false;
  await app.vault.process(note, (current) => {
    if (countOccurrences(current, marker) !== 1) return current;
    done = true;
    return current.replace(marker, () => replacement);
  });
  return done ? "file" : "missing";
}

export type NoteEditResult =
  | { status: "applied"; count: number; skipped: number }
  /** 본문이 계산할 때와 달라 아무것도 바꾸지 않음 (저장 안 된 편집 포함) */
  | { status: "changed" }
  | { status: "missing" };

/**
 * expected(위치를 계산한 본문)와 지금 본문이 같을 때만 위치 치환을 적용한다.
 * 열려 있으면 에디터 트랜잭션 한 번으로(실행 취소 한 번에 되돌림), 닫혀 있으면 vault.process 안에서 다시 확인한다.
 */
export async function applyToNote(
  app: App,
  note: TFile,
  expected: string,
  replacements: PositionedReplacement[],
): Promise<NoteEditResult> {
  if (replacements.length === 0) return { status: "applied", count: 0, skipped: 0 };
  const editors = openEditorsFor(app, note.path);
  if (editors.length > 0) {
    const editor = editors[0];
    if (editors.some((e) => e.getValue() !== expected)) return { status: "changed" };
    const result = applyPositionedReplacements(expected, replacements);
    const applied = replacements.filter((r) => !result.skipped.includes(r) && r.original !== r.replacement);
    const changes: EditorChange[] = applied.map((r) => ({
      from: editor.offsetToPos(r.start),
      to: editor.offsetToPos(r.end),
      text: r.replacement,
    }));
    if (changes.length > 0) editor.transaction({ changes });
    return { status: "applied", count: result.count, skipped: result.skipped.length };
  }

  let outcome: NoteEditResult = { status: "changed" };
  await app.vault.process(note, (content) => {
    if (content !== expected) return content;
    const result = applyPositionedReplacements(content, replacements);
    outcome = { status: "applied", count: result.count, skipped: result.skipped.length };
    return result.content;
  });
  return outcome;
}
