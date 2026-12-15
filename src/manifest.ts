/**
 * 업로드 인덱스(매니페스트) 저장소. data.json(설정)과 분리된 index.json에 기록한다.
 * obsidian 의존 없이 IO 인터페이스만 받아 vitest로 직접 테스트 가능.
 * vault rename/delete 이벤트는 main.ts가 handleRename/handleDelete로 연결한다.
 *
 * 저장 안전 원칙 (0.3.0):
 * - "파일 없음"과 "읽기 실패"를 구분한다. 읽기 실패면 이번 세션 동안 쓰지 않는다 — 읽지 못한 기존 기록을 덮어쓰지 않기 위해.
 * - 손상된 JSON은 원문을 다른 이름으로 먼저 보관한 뒤에만 새로 시작한다. 보관에 실패하면 쓰지 않는다.
 * - 쓰기는 한 줄로 세운다 — 늦게 시작한 저장이 먼저 끝나 옛 상태가 남는 일을 막는다.
 */
import type { ManifestData, ManifestEntry, PendingLinkJob } from "./types";
import { secureRandomId } from "./filename";

export interface ManifestIO {
  /** 파일이 없으면 null. 읽기 오류는 throw해야 한다 ("없음"과 "읽기 실패" 구분) */
  read(): Promise<string | null>;
  write(content: string): Promise<void>;
  /** 손상된 원문을 다른 이름으로 보관하고 그 경로를 돌려준다. 실패하면 throw */
  backup?(content: string): Promise<string>;
}

export type ManifestLoadState =
  | { kind: "ok" }
  | { kind: "missing" }
  /** 손상된 index.json — 원문을 backupPath에 보관하고 빈 매니페스트로 시작 */
  | { kind: "recovered"; backupPath: string; error: string }
  /** 읽기 실패 또는 손상 원문 보관 실패 — 이번 세션은 저장하지 않는다 */
  | { kind: "read-only"; error: string };

const SAVE_DEBOUNCE_MS = 500;

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

function addTo(index: Map<string, Set<string>>, key: string, id: string): void {
  let set = index.get(key);
  if (!set) {
    set = new Set();
    index.set(key, set);
  }
  set.add(id);
}

function removeFrom(index: Map<string, Set<string>>, key: string, id: string): void {
  const set = index.get(key);
  if (!set) return;
  set.delete(id);
  if (set.size === 0) index.delete(key);
}

/** 실제 내용 식별자 — 저장 바이트 해시가 있으면 그것, 없으면(0.2.x) 입력 해시 */
export function contentIdOf(entry: Pick<ManifestEntry, "hash" | "storedHash">): string {
  return entry.storedHash ?? entry.hash;
}

export class ManifestStore {
  private data: ManifestData = { version: 1, entries: {} };
  private hashIndex = new Map<string, Set<string>>();
  private storedHashIndex = new Map<string, Set<string>>();
  private r2KeyIndex = new Map<string, Set<string>>();
  private localPathIndex = new Map<string, string>();
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private dirty = false;
  private writeChain: Promise<boolean> = Promise.resolve(true);
  private writesBlocked = false;
  loadState: ManifestLoadState = { kind: "missing" };

  constructor(private io: ManifestIO) {}

  async load(): Promise<ManifestLoadState> {
    let raw: string | null;
    try {
      raw = await this.io.read();
    } catch (e) {
      this.writesBlocked = true;
      this.loadState = { kind: "read-only", error: errorText(e) };
      this.rebuildIndexes();
      return this.loadState;
    }

    if (raw === null) {
      this.loadState = { kind: "missing" };
      this.rebuildIndexes();
      return this.loadState;
    }

    try {
      const parsed = JSON.parse(raw) as Partial<ManifestData> | null;
      if (!parsed || typeof parsed !== "object" || !parsed.entries || typeof parsed.entries !== "object") {
        throw new Error("entries 항목이 없습니다");
      }
      const entries: Record<string, ManifestEntry> = {};
      for (const [key, value] of Object.entries(parsed.entries as Record<string, ManifestEntry>)) {
        if (!value || typeof value !== "object") continue;
        entries[key] = { ...value, id: typeof value.id === "string" && value.id ? value.id : key };
      }
      this.data = { version: 1, entries };
      this.loadState = { kind: "ok" };
    } catch (e) {
      try {
        if (!this.io.backup) throw new Error("보관 기능이 없습니다");
        const backupPath = await this.io.backup(raw);
        this.data = { version: 1, entries: {} };
        this.loadState = { kind: "recovered", backupPath, error: errorText(e) };
      } catch (be) {
        this.writesBlocked = true;
        this.loadState = { kind: "read-only", error: `${errorText(e)} (원문 보관 실패: ${errorText(be)})` };
      }
    }
    this.rebuildIndexes();
    return this.loadState;
  }

  /** 이번 세션에 index.json을 쓸 수 있는가 */
  get writable(): boolean {
    return !this.writesBlocked;
  }

  private rebuildIndexes(): void {
    this.hashIndex.clear();
    this.storedHashIndex.clear();
    this.r2KeyIndex.clear();
    this.localPathIndex.clear();
    for (const entry of Object.values(this.data.entries)) this.indexEntry(entry);
  }

  private indexEntry(entry: ManifestEntry): void {
    if (entry.hash) addTo(this.hashIndex, entry.hash, entry.id);
    if (entry.storedHash) addTo(this.storedHashIndex, entry.storedHash, entry.id);
    if (entry.r2Key) addTo(this.r2KeyIndex, entry.r2Key, entry.id);
    if (entry.localPath) this.localPathIndex.set(entry.localPath, entry.id);
  }

  private unindexEntry(entry: ManifestEntry): void {
    if (entry.hash) removeFrom(this.hashIndex, entry.hash, entry.id);
    if (entry.storedHash) removeFrom(this.storedHashIndex, entry.storedHash, entry.id);
    if (entry.r2Key) removeFrom(this.r2KeyIndex, entry.r2Key, entry.id);
    if (entry.localPath && this.localPathIndex.get(entry.localPath) === entry.id) {
      this.localPathIndex.delete(entry.localPath);
    }
  }

  all(): ManifestEntry[] {
    return Object.values(this.data.entries);
  }

  get(id: string): ManifestEntry | null {
    return this.data.entries[id] ?? null;
  }

  has(id: string): boolean {
    return id in this.data.entries;
  }

  /** 겹치지 않는 새 항목 ID — 읽기 쉬운 앞부분 + 암호 난수 10자 */
  newEntryId(stem: string): string {
    const head = stem.replace(/[^\p{L}\p{N}_-]+/gu, "-").slice(0, 40) || "img";
    for (;;) {
      const id = `${head}-${secureRandomId(10)}`;
      if (!this.has(id)) return id;
    }
  }

  private pickBest(ids: Set<string> | undefined): ManifestEntry | null {
    if (!ids || ids.size === 0) return null;
    const list = [...ids].map((id) => this.data.entries[id]).filter((e): e is ManifestEntry => !!e);
    const rank = (e: ManifestEntry) => (e.status === "uploaded" ? 2 : 0) + (this.isCollided(e) ? 0 : 1);
    list.sort((a, b) => rank(b) - rank(a) || b.createdAt - a.createdAt);
    return list[0] ?? null;
  }

  /** 입력 해시로 조회 — 같은 해시의 항목이 여럿이면 업로드됨·충돌 없음·최신 순으로 대표를 고른다 */
  byHash(hash: string): ManifestEntry | null {
    return this.pickBest(this.hashIndex.get(hash));
  }

  /** 같은 입력 해시의 항목 전부 */
  entriesByHash(hash: string): ManifestEntry[] {
    return [...(this.hashIndex.get(hash) ?? [])]
      .map((id) => this.data.entries[id])
      .filter((e): e is ManifestEntry => !!e);
  }

  /** 실제 저장 바이트 해시로 조회 (0.3.0+ 항목만 기록돼 있음) */
  byStoredHash(hash: string): ManifestEntry | null {
    return this.pickBest(this.storedHashIndex.get(hash));
  }

  /** 같은 R2 키를 쓰는 항목 전부 */
  byR2Key(key: string): ManifestEntry[] {
    return [...(this.r2KeyIndex.get(key) ?? [])]
      .map((id) => this.data.entries[id])
      .filter((e): e is ManifestEntry => !!e);
  }

  /**
   * 같은 R2 키를 다른 내용의 항목이 같이 쓰는가 — 0.2.x에서 다른 플러그인과 이중 처리로 생긴 덮어쓰기 흔적.
   * 이런 항목의 URL은 다른 그림을 보여 줄 수 있으므로 자동 재사용하지 않는다 (복구는 별도 승인).
   */
  isCollided(entry: ManifestEntry): boolean {
    return this.byR2Key(entry.r2Key).some((o) => o.id !== entry.id && contentIdOf(o) !== contentIdOf(entry));
  }

  byLocalPath(path: string): ManifestEntry | null {
    const id = this.localPathIndex.get(path);
    return id ? this.data.entries[id] ?? null : null;
  }

  byUrl(url: string): ManifestEntry | null {
    for (const entry of Object.values(this.data.entries)) {
      if (entry.url === url) return entry;
    }
    return null;
  }

  /** 새 항목 추가 — 같은 ID가 이미 있으면 거부한다 (기존 항목을 덮어쓰지 않는다) */
  add(entry: ManifestEntry): void {
    if (this.has(entry.id)) throw new Error(`매니페스트 항목 ID가 겹칩니다: ${entry.id}`);
    this.data.entries[entry.id] = entry;
    this.indexEntry(entry);
    this.scheduleSave();
  }

  update(id: string, patch: Partial<ManifestEntry>): void {
    const entry = this.data.entries[id];
    if (!entry) return;
    this.unindexEntry(entry);
    Object.assign(entry, patch);
    entry.id = id;
    this.indexEntry(entry);
    this.scheduleSave();
  }

  /** 엔트리 완전 제거 — 삭제 흐름(R2 삭제 + 로컬 휴지통 이동) 완료 후, 또는 업로드한 적 없고 파일도 없는 실패 기록에만 */
  remove(id: string): void {
    const entry = this.data.entries[id];
    if (!entry) return;
    this.unindexEntry(entry);
    delete this.data.entries[id];
    this.scheduleSave();
  }

  // ─── 미완료 링크 작업 ──────────────────────────────────────────

  /** 작업 추가 — 같은 노트·같은 종류의 작업은 새 승인으로 바꾼다 (다른 노트의 작업과 합치지 않는다) */
  addPendingLinks(id: string, jobs: PendingLinkJob[]): void {
    const entry = this.data.entries[id];
    if (!entry || jobs.length === 0) return;
    const keep = (entry.pendingLinks ?? []).filter(
      (old) => !jobs.some((j) => j.notePath === old.notePath && j.kind === old.kind),
    );
    this.update(id, { pendingLinks: [...keep, ...jobs] });
  }

  /** 실행했거나 버린 작업 지우기 */
  removePendingLinks(id: string, predicate: (job: PendingLinkJob) => boolean): void {
    const entry = this.data.entries[id];
    if (!entry?.pendingLinks) return;
    const rest = entry.pendingLinks.filter((j) => !predicate(j));
    this.update(id, { pendingLinks: rest.length > 0 ? rest : undefined });
  }

  // ─── 볼트 이벤트 ──────────────────────────────────────────

  /**
   * vault rename 이벤트 → 로컬 백업 경로 추적 (paste-image-rename 등 외부 rename 방어).
   * 노트(.md) 이름이 바뀌면 최초 삽입 노트·미완료 링크 작업의 노트 경로도 따라 바꾼다.
   */
  handleRename(oldPath: string, newPath: string): void {
    const entry = this.byLocalPath(oldPath);
    if (entry) this.update(entry.id, { localPath: newPath });
    if (/\.md$/i.test(oldPath)) this.renameNoteReferences(oldPath, newPath);
  }

  private renameNoteReferences(oldPath: string, newPath: string): void {
    for (const e of Object.values(this.data.entries)) {
      const patch: Partial<ManifestEntry> = {};
      if (e.sourceNote === oldPath) patch.sourceNote = newPath;
      if (e.pendingLinks?.some((j) => j.notePath === oldPath)) {
        patch.pendingLinks = e.pendingLinks.map((j) => (j.notePath === oldPath ? { ...j, notePath: newPath } : j));
      }
      if (Object.keys(patch).length > 0) this.update(e.id, patch);
    }
  }

  /**
   * vault delete 이벤트 → 로컬 백업 소실 표기 (entry 자체는 보존 — 클라우드에 남아 있음).
   * 노트가 지워지면 그 노트를 대상으로 한 미완료 링크 작업을 버린다 — 같은 경로로 새로 만든 노트가 권한을 물려받지 않게.
   */
  handleDelete(path: string): void {
    const entry = this.byLocalPath(path);
    if (entry) this.update(entry.id, { localPath: null });
    if (/\.md$/i.test(path)) {
      for (const e of Object.values(this.data.entries)) {
        if (e.pendingLinks?.some((j) => j.notePath === path)) {
          this.removePendingLinks(e.id, (j) => j.notePath === path);
        }
      }
    }
  }

  // ─── 저장 ──────────────────────────────────────────

  private scheduleSave(): void {
    this.dirty = true;
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      void this.flush();
    }, SAVE_DEBOUNCE_MS);
  }

  /** 지금까지의 변경을 순서대로 저장한다. 저장했거나 바뀐 게 없으면 true, 실패·저장 금지면 false */
  flush(): Promise<boolean> {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.writeChain = this.writeChain.then(
      () => this.writeNow(),
      () => this.writeNow(),
    );
    return this.writeChain;
  }

  private async writeNow(): Promise<boolean> {
    if (this.writesBlocked) return false;
    if (!this.dirty) return true;
    this.dirty = false;
    const snapshot = JSON.stringify(this.data, null, 2);
    try {
      await this.io.write(snapshot);
      return true;
    } catch {
      this.dirty = true; // 다음 변경·flush 때 다시 시도
      return false;
    }
  }
}
