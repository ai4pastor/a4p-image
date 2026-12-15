/**
 * 테스트용 obsidian 모의 모듈 (vitest.config.ts의 별칭으로만 쓰인다).
 * 업로더·삽입 흐름이 실행 중에 쓰는 것만 최소로 흉내 낸다. 실제 네트워크·파일 접근은 없다.
 */

export const notices: string[] = [];

export class Notice {
  message: string;
  constructor(message: unknown, _timeout?: number) {
    this.message = typeof message === "string" ? message : "[fragment]";
    notices.push(this.message);
  }
  setMessage(message: string): this {
    this.message = message;
    return this;
  }
  hide(): void {}
}

export class TAbstractFile {
  path = "";
  name = "";
  parent: TFolder | null = null;
}

export class TFile extends TAbstractFile {
  basename = "";
  extension = "";
  stat = { ctime: 0, mtime: 0, size: 0 };
}

export class TFolder extends TAbstractFile {
  children: TAbstractFile[] = [];
  isRoot(): boolean {
    return this.path === "" || this.path === "/";
  }
}

export class MarkdownView {
  file: TFile | null = null;
  editor: unknown = null;
}

export class Modal {
  app: unknown;
  contentEl: unknown = null;
  constructor(app: unknown) {
    this.app = app;
  }
  open(): void {}
  close(): void {}
}

export class Setting {
  constructor(_el: unknown) {}
}

export class PluginSettingTab {
  constructor(_app: unknown, _plugin: unknown) {}
}

export class AbstractInputSuggest<T> {
  constructor(_app: unknown, _el: unknown) {}
  close(): void {}
  protected _t?: T;
}

export class Plugin {}

export class FileSystemAdapter {}

export const Platform = { isDesktopApp: true, isMobile: false };

export function normalizePath(path: string): string {
  return path
    .replace(/\\/g, "/")
    .replace(/\/+/g, "/")
    .replace(/^\/+|\/+$/g, "")
    .normalize("NFC");
}

export async function requestUrl(): Promise<never> {
  throw new Error("테스트에서는 네트워크를 쓰지 않습니다 (requestUrl 호출됨)");
}

export function getAllTags(): string[] {
  return [];
}
