/**
 * 폴더 경로 자동완성 — a4p-sermon-desk/src/folder-suggest.ts에서 이식 (a4p 플러그인 공통 표준).
 * 빈 칸을 클릭(focus)만 해도 전체 폴더 목록이 보이게 input 이벤트를 한 번 흘려준다.
 */
import { AbstractInputSuggest, App, TFile, TFolder, normalizePath } from "obsidian";

export class FolderSuggest extends AbstractInputSuggest<TFolder> {
  constructor(
    app: App,
    private inputEl: HTMLInputElement,
    private onSelectFolder?: (folder: TFolder) => void,
  ) {
    super(app, inputEl);
    inputEl.addEventListener("focus", () => {
      inputEl.dispatchEvent(new Event("input"));
    });
  }

  getSuggestions(query: string): TFolder[] {
    const folders: TFolder[] = [];
    const lowerQuery = query.toLowerCase();
    const traverse = (folder: TFolder) => {
      for (const child of folder.children) {
        if (child instanceof TFolder) {
          folders.push(child);
          traverse(child);
        }
      }
    };
    traverse(this.app.vault.getRoot());
    const filtered = lowerQuery ? folders.filter((f) => f.path.toLowerCase().includes(lowerQuery)) : folders;
    filtered.sort((a, b) => a.path.localeCompare(b.path));
    return filtered.slice(0, 100);
  }

  renderSuggestion(folder: TFolder, el: HTMLElement): void {
    el.setText(folder.path + "/");
  }

  selectSuggestion(folder: TFolder): void {
    this.inputEl.value = folder.path;
    this.inputEl.dispatchEvent(new Event("input", { bubbles: true }));
    this.close();
    this.onSelectFolder?.(folder);
  }
}

/** 검증 버튼 — 폴더가 있는지, 안에 이미지가 몇 개인지 */
export function describeFolder(app: App, raw: string, imageExtensions: string[]): { ok: boolean; text: string } {
  const path = normalizePath(raw.trim().replace(/\/+$/g, ""));
  if (!raw.trim()) return { ok: false, text: "폴더를 입력하세요." };
  const folder = app.vault.getAbstractFileByPath(path);
  if (!(folder instanceof TFolder)) return { ok: false, text: `❌ 폴더가 없습니다: ${path}` };
  let images = 0;
  let notes = 0;
  const walk = (f: TFolder) => {
    for (const c of f.children) {
      if (c instanceof TFolder) walk(c);
      else if (c instanceof TFile) {
        if (imageExtensions.includes(c.extension.toLowerCase())) images++;
        else if (c.extension === "md") notes++;
      }
    }
  };
  walk(folder);
  return { ok: true, text: `✅ 폴더 있음 — 이미지 ${images}개, 노트 ${notes}개 (하위 폴더 포함)` };
}
