/**
 * 메모리 볼트·메타데이터 캐시·에디터·작업 공간·R2 — 업로더와 삽입 흐름을 실제 옵시디언 없이 돌리는 시험 장치.
 * 실제 서버·디스크에 닿지 않는다.
 */
import { MarkdownView, TAbstractFile, TFile, TFolder, normalizePath } from "obsidian";
import { ManifestIO, ManifestStore } from "../../src/manifest";
import { NameReservations, nameKey } from "../../src/naming";
import { RecoveryStore } from "../../src/recovery";
import { Uploader } from "../../src/uploader";
import { Inserter } from "../../src/insert-batch";
import { A4pImageSettings, DEFAULT_SETTINGS } from "../../src/settings";
import { PutOptions, R2KeyExistsError } from "../../src/r2/client";
import type A4pImagePlugin from "../../src/main";

type Listener = (...args: unknown[]) => void;

export function bytes(seed: string, size = 64): ArrayBuffer {
  const out = new Uint8Array(size);
  out.set([0x89, 0x50, 0x4e, 0x47]);
  const enc = new TextEncoder().encode(seed);
  for (let i = 4; i < size; i++) out[i] = enc[(i - 4) % enc.length] ^ (i & 0xff);
  return out.buffer;
}

export function memoryIO(initial: string | null = null): ManifestIO & { content: string | null; writes: number } {
  const io = {
    content: initial,
    writes: 0,
    read: async () => io.content,
    write: async (c: string) => {
      io.writes++;
      io.content = c;
    },
    backup: async () => "index.corrupt-test.json",
  };
  return io;
}

// ─── 볼트 ──────────────────────────────────────────

interface Rec {
  file: TFile;
  data: ArrayBuffer | string;
}

function splitPath(path: string): { dir: string; name: string } {
  const i = path.lastIndexOf("/");
  return i >= 0 ? { dir: path.slice(0, i), name: path.slice(i + 1) } : { dir: "", name: path };
}

export class FakeVault {
  root: TFolder;
  private recs = new Map<string, Rec>();
  private folders = new Map<string, TFolder>();
  private listeners: Record<string, Listener[]> = {};
  config: Record<string, unknown> = { alwaysUpdateLinks: true };
  /** 다음 createBinary를 실패시킨다 (로컬 쓰기 실패 시험) */
  createFailure: Error | null = null;
  configDir = ".obsidian";
  private clock = 1_000_000;

  constructor() {
    this.root = new TFolder();
    this.root.path = "";
    this.root.name = "";
    this.folders.set("", this.root);
  }

  tick(): number {
    this.clock += 10;
    return this.clock;
  }

  on(name: string, cb: Listener): object {
    (this.listeners[name] ??= []).push(cb);
    return {};
  }

  private emit(name: string, ...args: unknown[]): void {
    for (const cb of this.listeners[name] ?? []) cb(...args);
  }

  getConfig(key: string): unknown {
    return this.config[key];
  }

  getRoot(): TFolder {
    return this.root;
  }

  getAbstractFileByPath(path: string): TAbstractFile | null {
    const p = normalizePath(path);
    return this.recs.get(p)?.file ?? this.folders.get(p) ?? null;
  }

  getMarkdownFiles(): TFile[] {
    return [...this.recs.values()].map((r) => r.file).filter((f) => f.extension === "md");
  }

  getFiles(): TFile[] {
    return [...this.recs.values()].map((r) => r.file);
  }

  ensureFolder(path: string): TFolder {
    const p = normalizePath(path);
    const existing = this.folders.get(p);
    if (existing) return existing;
    const { dir, name } = splitPath(p);
    const parent = this.ensureFolder(dir);
    const folder = new TFolder();
    folder.path = p;
    folder.name = name;
    folder.parent = parent;
    parent.children.push(folder);
    this.folders.set(p, folder);
    return folder;
  }

  async createFolder(path: string): Promise<void> {
    this.ensureFolder(path);
  }

  private add(path: string, data: ArrayBuffer | string): TFile {
    const p = normalizePath(path);
    const { dir, name } = splitPath(p);
    const parent = this.ensureFolder(dir);
    const file = new TFile();
    file.path = p;
    file.name = name;
    const dot = name.lastIndexOf(".");
    file.basename = dot > 0 ? name.slice(0, dot) : name;
    file.extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
    file.parent = parent;
    const t = this.tick();
    file.stat = { ctime: t, mtime: t, size: typeof data === "string" ? new TextEncoder().encode(data).length : data.byteLength };
    parent.children.push(file);
    this.recs.set(p, { file, data });
    this.emit("create", file);
    return file;
  }

  private takenCaseInsensitive(path: string): boolean {
    const p = normalizePath(path);
    const { dir, name } = splitPath(p);
    return [...this.recs.keys()].some((k) => {
      const s = splitPath(k);
      return s.dir === dir && nameKey(s.name) === nameKey(name);
    });
  }

  async createBinary(path: string, buf: ArrayBuffer): Promise<TFile> {
    if (this.createFailure) {
      const e = this.createFailure;
      this.createFailure = null;
      throw e;
    }
    if (this.takenCaseInsensitive(path)) throw new Error("File already exists.");
    return this.add(path, buf.slice(0));
  }

  async create(path: string, text: string): Promise<TFile> {
    if (this.takenCaseInsensitive(path)) throw new Error("File already exists.");
    return this.add(path, text);
  }

  /** 외부 프로그램이 볼트에 파일을 쓴 것처럼 (create 이벤트만, 플러그인 경로를 거치지 않음) */
  externalWrite(path: string, data: ArrayBuffer | string): TFile {
    return this.add(path, data);
  }

  async readBinary(file: TFile): Promise<ArrayBuffer> {
    const rec = this.recs.get(file.path);
    if (!rec) throw new Error(`없는 파일: ${file.path}`);
    return typeof rec.data === "string" ? (new TextEncoder().encode(rec.data).buffer as ArrayBuffer) : rec.data.slice(0);
  }

  async read(file: TFile): Promise<string> {
    const rec = this.recs.get(file.path);
    if (!rec) throw new Error(`없는 파일: ${file.path}`);
    return typeof rec.data === "string" ? rec.data : new TextDecoder().decode(rec.data);
  }

  async cachedRead(file: TFile): Promise<string> {
    return this.read(file);
  }

  async modify(file: TFile, text: string): Promise<void> {
    const rec = this.recs.get(file.path);
    if (!rec) throw new Error(`없는 파일: ${file.path}`);
    rec.data = text;
    file.stat = { ...file.stat, mtime: this.tick(), size: new TextEncoder().encode(text).length };
    this.emit("modify", file);
  }

  /** 바이너리 내용 교체 (같은 경로의 다른 이미지) */
  replaceBinary(path: string, buf: ArrayBuffer): void {
    const rec = this.recs.get(normalizePath(path));
    if (!rec) throw new Error(`없는 파일: ${path}`);
    rec.data = buf.slice(0);
    rec.file.stat = { ...rec.file.stat, mtime: this.tick(), size: buf.byteLength };
  }

  async process(file: TFile, fn: (data: string) => string): Promise<string> {
    const current = await this.read(file);
    const next = fn(current);
    if (next !== current) await this.modify(file, next);
    return next;
  }

  async rename(file: TFile, newPath: string): Promise<void> {
    const oldPath = file.path;
    const rec = this.recs.get(oldPath);
    if (!rec) throw new Error(`없는 파일: ${oldPath}`);
    if (this.takenCaseInsensitive(newPath)) throw new Error("Destination file already exists!");
    const oldParent = file.parent as TFolder;
    oldParent.children = oldParent.children.filter((c) => c !== file);
    this.recs.delete(oldPath);
    const p = normalizePath(newPath);
    const { dir, name } = splitPath(p);
    const parent = this.ensureFolder(dir);
    file.path = p;
    file.name = name;
    const dot = name.lastIndexOf(".");
    file.basename = dot > 0 ? name.slice(0, dot) : name;
    file.extension = dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
    file.parent = parent;
    parent.children.push(file);
    this.recs.set(p, rec);
    this.emit("rename", file, oldPath);
  }

  /** 노트·파일 지우기 (delete 이벤트) */
  remove(path: string): void {
    const rec = this.recs.get(normalizePath(path));
    if (!rec) return;
    const parent = rec.file.parent as TFolder;
    parent.children = parent.children.filter((c) => c !== rec.file);
    this.recs.delete(rec.file.path);
    this.emit("delete", rec.file);
  }

  async trash(file: TFile): Promise<void> {
    this.remove(file.path);
  }

  text(path: string): string {
    const rec = this.recs.get(normalizePath(path));
    if (!rec) throw new Error(`없는 파일: ${path}`);
    return typeof rec.data === "string" ? rec.data : new TextDecoder().decode(rec.data);
  }

  has(path: string): boolean {
    return this.recs.has(normalizePath(path));
  }

  file(path: string): TFile {
    const rec = this.recs.get(normalizePath(path));
    if (!rec) throw new Error(`없는 파일: ${path}`);
    return rec.file;
  }

  filesIn(folder: string): string[] {
    const f = this.folders.get(normalizePath(folder));
    return f ? f.children.filter((c): c is TFile => c instanceof TFile).map((c) => c.name) : [];
  }
}

// ─── 메타데이터 캐시 (코드 블록 제외, 위치·표 구역 포함) ──────────────────────────────────────────

interface Loc {
  line: number;
  col: number;
  offset: number;
}
interface Ref {
  link: string;
  original: string;
  displayText?: string;
  position: { start: Loc; end: Loc };
}

function locAt(text: string, offset: number): Loc {
  const before = text.slice(0, offset);
  const lines = before.split("\n");
  return { line: lines.length - 1, col: lines[lines.length - 1].length, offset };
}

function codeRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const lines = text.split("\n");
  let offset = 0;
  let fenceStart = -1;
  let prevBlank = true;
  for (const line of lines) {
    const start = offset;
    const end = offset + line.length;
    if (fenceStart >= 0) {
      if (/^\s*(```|~~~)/.test(line)) {
        ranges.push([fenceStart, end]);
        fenceStart = -1;
      }
    } else if (/^\s*(```|~~~)/.test(line)) {
      fenceStart = start;
    } else if (prevBlank && /^( {4}|\t)/.test(line)) {
      ranges.push([start, end]); // 들여쓰기 코드 블록
    }
    prevBlank = line.trim() === "";
    offset = end + 1;
  }
  if (fenceStart >= 0) ranges.push([fenceStart, text.length]);
  return ranges;
}

export function parseMarkdown(text: string): {
  embeds: Ref[];
  links: Ref[];
  sections: Array<{ type: string; position: { start: Loc; end: Loc } }>;
} {
  const code = codeRanges(text);
  const inCode = (i: number) => code.some(([a, b]) => i >= a && i <= b);
  const embeds: Ref[] = [];
  const links: Ref[] = [];
  for (const m of text.matchAll(/(!?)\[\[([^\]]+?)\]\]/g)) {
    const start = m.index ?? 0;
    if (inCode(start)) continue;
    const parts = m[2].split(/\\?\|/);
    const target = parts[0].split("#")[0].trim();
    const ref: Ref = {
      link: target,
      original: m[0],
      displayText: parts.length > 1 ? parts.slice(1).join("|") : parts[0],
      position: { start: locAt(text, start), end: locAt(text, start + m[0].length) },
    };
    (m[1] ? embeds : links).push(ref);
  }
  for (const m of text.matchAll(/!\[([^\]]*)\]\((<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const start = m.index ?? 0;
    if (inCode(start)) continue;
    let target = m[2];
    if (target.startsWith("<")) target = target.slice(1, -1);
    if (/^(https?|data|a4pimg):/i.test(target)) continue; // 외부 주소는 임베드가 아님
    try {
      target = decodeURI(target);
    } catch {
      // 그대로
    }
    embeds.push({
      link: target,
      original: m[0],
      displayText: m[1],
      position: { start: locAt(text, start), end: locAt(text, start + m[0].length) },
    });
  }
  embeds.sort((a, b) => a.position.start.offset - b.position.start.offset);
  const sections: Array<{ type: string; position: { start: Loc; end: Loc } }> = [];
  const lines = text.split("\n");
  let offset = 0;
  let tableStart = -1;
  let tableEnd = -1;
  for (const line of lines) {
    const isRow = line.trim().startsWith("|");
    if (isRow && tableStart < 0) tableStart = offset;
    if (isRow) tableEnd = offset + line.length;
    if (!isRow && tableStart >= 0) {
      sections.push({ type: "table", position: { start: locAt(text, tableStart), end: locAt(text, tableEnd) } });
      tableStart = -1;
    }
    offset += line.length + 1;
  }
  if (tableStart >= 0) sections.push({ type: "table", position: { start: locAt(text, tableStart), end: locAt(text, tableEnd) } });
  return { embeds, links, sections };
}

export class FakeMetadataCache {
  constructor(private vault: FakeVault) {}

  on(): object {
    return {};
  }

  getFileCache(file: TFile): ReturnType<typeof parseMarkdown> | null {
    if (!this.vault.has(file.path)) return null;
    return parseMarkdown(this.vault.text(file.path));
  }

  getFirstLinkpathDest(link: string, sourcePath: string): TFile | null {
    const l = normalizePath(link);
    const direct = this.vault.getAbstractFileByPath(l) ?? this.vault.getAbstractFileByPath(`${l}.md`);
    if (direct instanceof TFile) return direct;
    const srcDir = sourcePath.includes("/") ? sourcePath.slice(0, sourcePath.lastIndexOf("/")) : "";
    const rel = this.vault.getAbstractFileByPath(normalizePath(`${srcDir}/${l}`));
    if (rel instanceof TFile) return rel;
    const name = l.split("/").pop() ?? l;
    const all = this.vault.getFiles().sort((a, b) => a.path.localeCompare(b.path));
    return all.find((f) => f.name === name || (f.extension === "md" && f.basename === name)) ?? null;
  }

  get resolvedLinks(): Record<string, Record<string, number>> {
    const out: Record<string, Record<string, number>> = {};
    for (const md of this.vault.getMarkdownFiles()) {
      const cache = this.getFileCache(md);
      const counts: Record<string, number> = {};
      for (const ref of [...(cache?.embeds ?? []), ...(cache?.links ?? [])]) {
        const dest = this.getFirstLinkpathDest(ref.link, md.path);
        if (dest) counts[dest.path] = (counts[dest.path] ?? 0) + 1;
      }
      out[md.path] = counts;
    }
    return out;
  }
}

// ─── 에디터·작업 공간 ──────────────────────────────────────────

export class FakeEditor {
  value: string;
  selFrom: number;
  selTo: number;
  cm = { dom: { isConnected: true } };

  constructor(value = "") {
    this.value = value;
    this.selFrom = this.selTo = value.length;
  }

  getValue(): string {
    return this.value;
  }
  setValue(v: string): void {
    this.value = v;
    this.selFrom = this.selTo = Math.min(this.selTo, v.length);
  }
  getSelection(): string {
    return this.value.slice(this.selFrom, this.selTo);
  }
  select(from: number, to: number): void {
    this.selFrom = from;
    this.selTo = to;
  }
  replaceSelection(text: string): void {
    this.value = this.value.slice(0, this.selFrom) + text + this.value.slice(this.selTo);
    this.selFrom = this.selTo = this.selFrom + text.length;
  }
  offsetToPos(offset: number): { line: number; ch: number } {
    const lines = this.value.slice(0, offset).split("\n");
    return { line: lines.length - 1, ch: lines[lines.length - 1].length };
  }
  posToOffset(pos: { line: number; ch: number }): number {
    const lines = this.value.split("\n");
    let off = 0;
    for (let i = 0; i < pos.line; i++) off += lines[i].length + 1;
    return off + pos.ch;
  }
  replaceRange(text: string, from: { line: number; ch: number }, to?: { line: number; ch: number }): void {
    const a = this.posToOffset(from);
    const b = to ? this.posToOffset(to) : a;
    this.value = this.value.slice(0, a) + text + this.value.slice(b);
    const delta = text.length - (b - a);
    const move = (c: number) => (c >= b ? c + delta : c > a ? a + text.length : c);
    this.selFrom = move(this.selFrom);
    this.selTo = move(this.selTo);
  }
  transaction(tx: { changes?: Array<{ from: { line: number; ch: number }; to?: { line: number; ch: number }; text: string }> }): void {
    const changes = (tx.changes ?? [])
      .map((c) => ({ a: this.posToOffset(c.from), b: c.to ? this.posToOffset(c.to) : this.posToOffset(c.from), text: c.text }))
      .sort((x, y) => y.a - x.a);
    for (const c of changes) {
      this.value = this.value.slice(0, c.a) + c.text + this.value.slice(c.b);
    }
  }
  getCursor(): { line: number; ch: number } {
    return this.offsetToPos(this.selTo);
  }
  setCursor(pos: { line: number; ch: number }): void {
    this.selFrom = this.selTo = this.posToOffset(pos);
  }
}

/** 모의 MarkdownView 인스턴스 (note-edit의 instanceof 판정을 그대로 통과) */
export interface FakeView {
  file: TFile | null;
  editor: FakeEditor;
}

export class FakeWorkspace {
  views: FakeView[] = [];
  constructor(private vault: FakeVault) {}

  iterateAllLeaves(cb: (leaf: { view: unknown }) => void): void {
    for (const view of this.views) cb({ view });
  }

  getLeavesOfType(type: string): Array<{ view: unknown }> {
    return type === "markdown" ? this.views.map((view) => ({ view })) : [];
  }

  /** 노트를 새 탭으로 연다 (디스크 내용을 에디터로 읽음) */
  open(path: string): FakeView {
    const View = MarkdownView as unknown as new () => FakeView;
    const view = new View();
    view.file = this.vault.file(path);
    view.editor = new FakeEditor(this.vault.text(path));
    this.views.push(view);
    return view;
  }

  /** 에디터 내용을 디스크에 저장 (옵시디언 자동 저장) */
  async save(view: FakeView): Promise<void> {
    if (view.file) await this.vault.modify(view.file, view.editor.getValue());
  }

  /** 같은 탭에서 다른 노트로 이동 — 저장한 뒤 같은 에디터에 새 노트를 읽는다 (옵시디언과 같음) */
  async navigate(view: FakeView, path: string): Promise<void> {
    await this.save(view);
    view.file = this.vault.file(path);
    view.editor.setValue(this.vault.text(path));
  }

  /** 탭 닫기 — 저장하고 에디터를 화면에서 뗀다 */
  async close(view: FakeView, save = true): Promise<void> {
    if (save) await this.save(view);
    view.editor.cm.dom.isConnected = false;
    this.views = this.views.filter((v) => v !== view);
  }
}

export class FakeFileManager {
  constructor(
    private vault: FakeVault,
    public attachmentFolder = "attachments",
  ) {}

  async getAvailablePathForAttachment(filename: string, sourcePath = ""): Promise<string> {
    let folder = this.attachmentFolder;
    if (folder.startsWith("./")) {
      const dir = sourcePath.includes("/") ? sourcePath.slice(0, sourcePath.lastIndexOf("/")) : "";
      folder = normalizePath(`${dir}/${folder.slice(2)}`);
    }
    this.vault.ensureFolder(folder);
    const dot = filename.lastIndexOf(".");
    const stem = dot > 0 ? filename.slice(0, dot) : filename;
    const ext = dot > 0 ? filename.slice(dot) : "";
    let path = normalizePath(folder ? `${folder}/${filename}` : filename);
    for (let i = 1; this.vault.getAbstractFileByPath(path); i++) path = normalizePath(`${folder}/${stem} ${i}${ext}`);
    return path;
  }

  generateMarkdownLink(file: TFile): string {
    return `[[${file.name}]]`;
  }

  async renameFile(file: TFile, newPath: string): Promise<void> {
    const oldName = file.name;
    await this.vault.rename(file, newPath);
    if (this.vault.getConfig("alwaysUpdateLinks") !== true) return;
    for (const md of this.vault.getMarkdownFiles()) {
      const text = this.vault.text(md.path);
      const next = text.split(`[[${oldName}`).join(`[[${file.name}`);
      if (next !== text) await this.vault.modify(md, next);
    }
  }
}

// ─── R2 ──────────────────────────────────────────

export class FakeR2 {
  configured = true;
  objects = new Map<string, ArrayBuffer>();
  puts: Array<{ key: string; size: number; ifNoneMatch: boolean }> = [];
  /** 다음 n번 PUT을 네트워크 오류로 실패 */
  failNext = 0;
  /** 다음 PUT은 저장은 되지만 응답을 잃는다 (T21) */
  loseResponseNext = false;

  isConfigured(): boolean {
    return this.configured;
  }

  publicUrl(key: string): string {
    return `https://mock-r2.invalid/${key.split("/").map(encodeURIComponent).join("/")}`;
  }

  private keyOf(url: string): string {
    return url
      .replace("https://mock-r2.invalid/", "")
      .split("/")
      .map(decodeURIComponent)
      .join("/");
  }

  async putObject(key: string, body: ArrayBuffer, _type: string, opts: PutOptions = {}): Promise<void> {
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error("네트워크 오류(모의)");
    }
    if (opts.ifNoneMatch && this.objects.has(key)) throw new R2KeyExistsError(key);
    this.objects.set(key, body.slice(0));
    this.puts.push({ key, size: body.byteLength, ifNoneMatch: !!opts.ifNoneMatch });
    if (this.loseResponseNext) {
      this.loseResponseNext = false;
      throw new Error("응답 유실(모의)");
    }
  }

  async deleteObject(key: string): Promise<void> {
    this.objects.delete(key);
  }

  async fetchPublic(url: string): Promise<ArrayBuffer | null> {
    const obj = this.objects.get(this.keyOf(url));
    return obj ? obj.slice(0) : null;
  }
}

// ─── 플러그인 묶음 ──────────────────────────────────────────

export interface TestEnv {
  plugin: A4pImagePlugin;
  vault: FakeVault;
  cache: FakeMetadataCache;
  files: FakeFileManager;
  workspace: FakeWorkspace;
  r2: FakeR2;
  io: ReturnType<typeof memoryIO>;
}

export async function makeEnv(
  opts: { attachmentFolder?: string; settings?: (s: A4pImageSettings) => void; manifest?: string } = {},
): Promise<TestEnv> {
  const vault = new FakeVault();
  const cache = new FakeMetadataCache(vault);
  const files = new FakeFileManager(vault, opts.attachmentFolder ?? "attachments");
  const workspace = new FakeWorkspace(vault);
  const settings: A4pImageSettings = structuredClone(DEFAULT_SETTINGS);
  settings.compress.enabled = false;
  settings.r2 = { ...settings.r2, accountId: "test", accessKeyId: "test", secretAccessKey: "test", bucket: "test", publicBaseUrl: "https://mock-r2.invalid" };
  opts.settings?.(settings);
  const io = memoryIO(opts.manifest ?? null);
  const r2 = new FakeR2();
  const plugin = {
    app: { vault, metadataCache: cache, fileManager: files, workspace },
    settings,
    manifestStore: new ManifestStore(io),
    r2,
    reservations: new NameReservations(),
    recovery: new RecoveryStore(),
    watcher: { expect: () => undefined },
  } as unknown as A4pImagePlugin;
  plugin.uploader = new Uploader(plugin);
  plugin.inserter = new Inserter(plugin);
  // 볼트 이벤트 → 매니페스트 (main.ts와 같은 연결)
  vault.on("rename", (f, old) => {
    if (f instanceof TFile) plugin.manifestStore.handleRename(old as string, f.path);
  });
  vault.on("delete", (f) => {
    if (f instanceof TFile) plugin.manifestStore.handleDelete(f.path);
  });
  await plugin.manifestStore.load();
  return { plugin, vault, cache, files, workspace, r2, io };
}
