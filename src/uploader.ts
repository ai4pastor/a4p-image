import { Notice, TFile, TFolder, normalizePath } from "obsidian";
import type A4pImagePlugin from "./main";
import type { EntryOrigin, ManifestEntry, PendingLinkJob, UploadOutcome } from "./types";
import { extForMime, extOf, makeR2Key, mimeForExt, sanitizeFilename, secureRandomId, stemOf } from "./filename";
import { NameDecision, NamingRuleSettings, ProtectMatch, decideImageName, nameKey, protectionForIncoming } from "./naming";
import { sha256Hex } from "./r2/sigv4";
import { compressImage } from "./compress";
import { R2KeyExistsError } from "./r2/client";
import { contentIdOf } from "./manifest";
import { readNoteWithEmbeds, urlReplacementFor } from "./embed-scan";
import { applyToNote } from "./note-edit";
import { fingerprint } from "./convert";

export interface ProcessInput {
  /** 원본 파일 이름 (확장자 포함) — 클립보드 기본 이름(image.png)일 수 있다 */
  name?: string;
  mime: string;
  /** 이벤트 시점에 확정한 대상 노트 경로 (첨부 위치·이름·링크 작업의 기준) */
  sourceNotePath: string | null;
  origin: "paste" | "drop" | "eagle";
  /** R2 없이 볼트에만 저장 (R2 미설정 처리·복구 창의 '볼트에만 저장') — 로컬 백업 설정과 무관하게 반드시 저장 */
  localOnly?: boolean;
}

export interface LinkRunReport {
  /** 바꾼 임베드 수 */
  applied: number;
  /** 조건이 맞지 않아 버린 작업 (사람이 읽는 설명) */
  dropped: string[];
  /** 지금은 못 바꿔 남겨 둔 작업 (저장 안 된 편집 등) */
  deferred: string[];
}

export interface RetryReport {
  retried: number;
  succeeded: number;
  failed: string[];
  links: LinkRunReport;
  /** 0.2.x 항목이라 링크 변경 범위를 모르는 노트 — 변환 명령으로 미리 보고 바꾸도록 안내 */
  legacyNotes: string[];
}

function errText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/** 표시용 파일 이름 — 로컬 백업 → 기록한 이름 → R2 키 끝 순 */
export function fileNameOf(entry: ManifestEntry): string {
  if (entry.localPath) {
    const i = entry.localPath.lastIndexOf("/");
    return i >= 0 ? entry.localPath.slice(i + 1) : entry.localPath;
  }
  if (entry.name) return entry.name;
  const i = entry.r2Key.lastIndexOf("/");
  return i >= 0 ? entry.r2Key.slice(i + 1) : entry.r2Key;
}

/**
 * 단일 업로드 파이프라인: 정책 판정(보호·로컬 전용) → 압축 → 이름 결정·예약 → 로컬 저장 → 매니페스트 기록 → R2 조건부 업로드.
 * 붙여넣기·드롭·Eagle·기존 이미지 등록·재시도·복구가 전부 이 클래스를 지난다.
 */
export class Uploader {
  /** 업로드 성공 직후 호출되는 훅 (Eagle 등록 등 부가 기능 — 실패해도 결과에 영향 없음) */
  onUploaded: ((entry: ManifestEntry) => void | Promise<void>) | null = null;

  /** 같은 바이트·같은 정책의 동시 요청은 한 번만 처리한다 (각 노트의 표식은 호출한 쪽이 따로 바꾼다) */
  private inflight = new Map<string, Promise<UploadOutcome>>();
  /** 지금 PUT 중인 R2 키 */
  private inflightKeys = new Set<string>();
  /** 플러그인이 직접 만든 파일 — 기본 붙여넣기 감시가 다시 이름을 바꾸지 않게 */
  private selfCreated = new Map<string, number>();

  constructor(private plugin: A4pImagePlugin) {}

  namingRules(): NamingRuleSettings {
    const { naming, namingScheme } = this.plugin.settings;
    return {
      scheme: namingScheme,
      template: naming.template,
      delimiter: naming.delimiter,
      numberAtStart: naming.numberAtStart,
      numberFirst: naming.numberFirst,
      dropRule: naming.dropRule,
      protectPrefixes: naming.protectPrefixes,
      protectFolders: naming.protectFolders,
    };
  }

  /** 플러그인이 1분 안에 직접 만든 파일인가 */
  isSelfCreated(path: string): boolean {
    const at = this.selfCreated.get(path);
    if (at === undefined) return false;
    if (Date.now() - at > 60_000) {
      this.selfCreated.delete(path);
      return false;
    }
    return true;
  }

  // ─── 새 바이너리 (붙여넣기·드롭·Eagle·복구) ──────────────────────────────────────────

  async process(buf: ArrayBuffer, input: ProcessInput): Promise<UploadOutcome> {
    const hash = await sha256Hex(buf);
    // 보호 폴더 판정에 저장될 폴더가 필요하므로 압축 전에 정한다
    const folder = await this.attachmentFolderFor(input.sourceNotePath);
    const protect = protectionForIncoming(input.name, folder, this.plugin.settings.naming);
    // 보호 대상은 붙여넣어도 볼트에만 저장한다 (공개는 '이미지 클라우드 등록'으로 따로)
    const localOnly = !!input.localOnly || !!protect;
    const key = localOnly ? `${hash}|local|${protect ? "p" : "n"}|${nameKey(folder)}` : `${hash}|cloud`;

    const running = this.inflight.get(key);
    if (running) {
      const shared = await running;
      return shared.status === "uploaded" ? { ...shared, reused: true, notices: [] } : { ...shared, notices: [] };
    }
    const job = this.processInner(buf, hash, input, folder, protect, localOnly);
    this.inflight.set(key, job);
    try {
      return await job;
    } finally {
      this.inflight.delete(key);
    }
  }

  private async processInner(
    buf: ArrayBuffer,
    hash: string,
    input: ProcessInput,
    folder: string,
    protect: ProtectMatch | null,
    localOnly: boolean,
  ): Promise<UploadOutcome> {
    const { manifestStore, settings } = this.plugin;
    const notices: string[] = [];

    // 1) 이미 올린 같은 이미지 — 충돌 항목은 재사용하지 않는다
    if (!localOnly) {
      const reused = await this.reuseExisting(hash, notices);
      if (reused) return reused;
    }

    // 2) 압축·재인코딩 (EXIF 제거 포함) — 보호 대상은 원본 형식 유지
    let workBuf = buf;
    let workMime = input.mime;
    if (!protect && settings.compress.enabled) {
      const compressed = await compressImage(buf, workMime, settings.compress);
      if (compressed) {
        workBuf = compressed.buf;
        workMime = compressed.mime;
      }
    }
    const ext = extForMime(workMime) ?? (input.name ? extOf(input.name) : "");
    if (!ext) {
      return this.failLocal("이미지 형식을 알 수 없어 저장하지 않았습니다.", notices);
    }
    const storedHash = workBuf === buf ? hash : await sha256Hex(workBuf);

    // 3) 이름 결정·예약 → 로컬 저장. 그 사이 같은 이름이 생기면 한 번 더 결정한다
    const mustSaveLocal = localOnly || settings.localBackup;
    let localPath: string | null = null;
    let finalName = "";
    for (let attempt = 0; attempt < 2 && !finalName; attempt++) {
      const decision = this.decideName(folder, input, ext, !!protect, !mustSaveLocal);
      const release = this.plugin.reservations.tryReserve(folder, decision.name);
      if (!release) continue;
      try {
        if (decision.conflict && input.name) {
          const existing = await this.sameFileInFolder(folder, input.name, ext, workBuf);
          if (existing) {
            return {
              status: "local",
              localPath: existing.path,
              stem: stemOf(existing.name),
              notices: [
                ...notices,
                `볼트에 같은 이름·같은 내용의 ${existing.name}이(가) 있어 새로 만들지 않고 그 파일을 연결했습니다. 클라우드 공개는 '이미지 클라우드 등록'으로 할 수 있습니다.`,
              ],
            };
          }
        }
        if (mustSaveLocal) {
          try {
            localPath = await this.saveToVault(folder, decision.name, workBuf);
          } catch (e) {
            const raced = this.plugin.app.vault.getAbstractFileByPath(this.joinPath(folder, decision.name));
            if (attempt === 0 && raced) continue; // 그 사이 같은 이름이 생김 → 다시 결정
            return this.failLocal(`로컬 저장 실패: ${errText(e)}`, notices);
          }
        }
        finalName = decision.name;
        if (decision.reason) notices.push(decision.reason);
      } finally {
        release();
      }
    }
    if (!finalName) return this.failLocal("이름을 정하지 못했습니다(같은 이름 처리가 겹침). 다시 시도하세요.", notices);

    if (localOnly) {
      if (protect) notices.push("보호 대상이라 클라우드에 올리지 않고 볼트에만 저장했습니다.");
      return { status: "local", localPath: localPath as string, stem: stemOf(finalName), notices };
    }

    // 4) 매니페스트 기록(로컬 파일이 있을 때만, PUT 전에 저장) → R2 조건부 업로드
    const now = new Date();
    const entry: ManifestEntry = {
      id: manifestStore.newEntryId(stemOf(finalName)),
      localPath,
      r2Key: this.uniqueKey(now, finalName),
      url: "",
      hash,
      storedHash,
      size: workBuf.byteLength,
      mime: workMime || mimeForExt(ext),
      createdAt: now.getTime(),
      uploadedAt: null,
      status: "pending",
      sourceNote: input.sourceNotePath,
      origin: input.origin,
      eagleId: null,
      name: finalName,
    };
    entry.url = this.plugin.r2.publicUrl(entry.r2Key);
    if (localPath) {
      manifestStore.add(entry);
      if (!(await manifestStore.flush())) console.warn("[a4p-image] index.json 저장에 실패했지만 업로드는 계속합니다.");
    }
    const outcome = await this.uploadEntry(entry, workBuf, !localPath);
    return { ...outcome, notices: [...notices, ...outcome.notices] } as UploadOutcome;
  }

  private failLocal(error: string, notices: string[]): UploadOutcome {
    return { status: "failed", stage: "local", localPath: null, entryId: null, error, notices };
  }

  private decideName(folder: string, input: ProcessInput, ext: string, keepOriginal: boolean, cloudOnly: boolean): NameDecision {
    const taken = [...this.folderFileNames(folder), ...this.plugin.reservations.namesIn(folder)];
    // 로컬 백업을 끄면 폴더에 파일이 생기지 않으므로 매니페스트의 이름으로 번호를 이어 간다
    if (cloudOnly) {
      for (const e of this.plugin.manifestStore.all()) if (!e.localPath && e.name) taken.push(e.name);
    }
    return decideImageName(
      {
        kind: input.origin,
        originalName: input.name,
        ext,
        notePath: input.sourceNotePath,
        taken,
        imageExts: this.plugin.settings.imageExtensions,
        keepOriginal,
        now: new Date(),
      },
      this.namingRules(),
    );
  }

  /** 같은 해시의 기존 항목 재사용 — 업로드됨이면 URL, 대기·실패이고 로컬 파일이 그대로면 그 파일로 다시 업로드 */
  private async reuseExisting(hash: string, notices: string[]): Promise<UploadOutcome | null> {
    const { manifestStore, app } = this.plugin;
    const candidate = manifestStore.byHash(hash) ?? manifestStore.byStoredHash(hash);
    if (!candidate) return null;
    if (manifestStore.isCollided(candidate)) {
      notices.push("이 이미지의 예전 주소는 다른 이미지와 겹쳐 다른 그림을 보여 줄 수 있어 새 주소로 다시 올렸습니다.");
      return null;
    }
    if (candidate.status === "uploaded") {
      return {
        status: "uploaded",
        url: candidate.url,
        stem: stemOf(fileNameOf(candidate)),
        entryId: candidate.id,
        reused: true,
        localPath: candidate.localPath,
        notices,
      };
    }
    if (!candidate.localPath) return null;
    const file = app.vault.getAbstractFileByPath(candidate.localPath);
    if (!(file instanceof TFile)) return null;
    const bytes = await app.vault.readBinary(file);
    const unchanged = candidate.storedHash
      ? (await sha256Hex(bytes)) === candidate.storedHash
      : bytes.byteLength === candidate.size;
    if (!unchanged) return null; // 사용자가 고친 파일 — 새 항목으로
    const outcome = await this.uploadEntry(candidate, bytes, false);
    if (outcome.status === "uploaded") {
      void this.runPendingLinksWithNotice(outcome.entryId);
      return { ...outcome, reused: true, notices };
    }
    return { ...outcome, notices } as UploadOutcome;
  }

  /** 원본 이름 유지 입력: 대상 폴더에 같은 이름·같은 바이트 파일이 있으면 그 파일 */
  private async sameFileInFolder(folder: string, originalName: string, ext: string, bytes: ArrayBuffer): Promise<TFile | null> {
    const wanted = nameKey(`${sanitizeFilename(stemOf(originalName))}.${ext}`);
    const dir = folder ? this.plugin.app.vault.getAbstractFileByPath(normalizePath(folder)) : this.plugin.app.vault.getRoot();
    if (!(dir instanceof TFolder)) return null;
    const match = dir.children.find((c): c is TFile => c instanceof TFile && nameKey(c.name) === wanted);
    if (!match || match.stat.size !== bytes.byteLength) return null;
    const [a, b] = await Promise.all([sha256Hex(await this.plugin.app.vault.readBinary(match)), sha256Hex(bytes)]);
    return a === b ? match : null;
  }

  // ─── 볼트에 이미 있는 이미지 (등록·변환) ──────────────────────────────────────────

  /** 0.2.x 항목 중 저장 바이트가 이 파일과 같다고 확정할 수 있는 것 */
  private storedMatch(hash: string, size: number): ManifestEntry | null {
    const { manifestStore } = this.plugin;
    const exact = manifestStore.byStoredHash(hash);
    if (exact) return exact;
    // 변환 항목은 hash가 곧 저장 바이트, 붙여넣기 항목은 크기까지 같을 때만(압축되지 않음)
    return manifestStore.entriesByHash(hash).find((e) => !e.storedHash && (e.origin === "convert" || e.size === size)) ?? null;
  }

  /** 0.2.x 압축 백업이 업로드 뒤 고쳐지지 않았는가 (같은 크기 + 수정 시각이 업로드 시각 이전) */
  private legacyUnchanged(entry: ManifestEntry, file: TFile): boolean {
    return file.stat.size === entry.size && file.stat.mtime <= (entry.uploadedAt ?? entry.createdAt) + 5000;
  }

  /** 기존 파일은 다시 압축하지 않고 원본 바이트 그대로 올린다 (지도 PNG 보존) */
  async processExisting(file: TFile, origin: EntryOrigin = "convert"): Promise<UploadOutcome> {
    const { manifestStore, app } = this.plugin;
    const notices: string[] = [];
    let buf: ArrayBuffer;
    try {
      buf = await app.vault.readBinary(file);
    } catch (e) {
      return this.failLocal(`파일을 읽지 못했습니다: ${errText(e)}`, notices);
    }
    const h = await sha256Hex(buf);

    const same = this.storedMatch(h, buf.byteLength);
    if (same && same.status === "uploaded") {
      if (!manifestStore.isCollided(same)) {
        return { status: "uploaded", url: same.url, stem: stemOf(file.name), entryId: same.id, reused: true, localPath: same.localPath, notices };
      }
      notices.push(`${file.name}의 예전 주소는 다른 이미지와 겹쳐 있어 새 주소로 올립니다.`);
    }

    const registered = manifestStore.byLocalPath(file.path);
    if (registered) {
      if (registered.status === "uploaded") {
        const legacyUnchanged = !registered.storedHash && this.legacyUnchanged(registered, file);
        const sameBytes = registered.storedHash ? registered.storedHash === h : legacyUnchanged;
        if (sameBytes && !manifestStore.isCollided(registered)) {
          if (!registered.storedHash) manifestStore.update(registered.id, { storedHash: h });
          return { status: "uploaded", url: registered.url, stem: stemOf(file.name), entryId: registered.id, reused: true, localPath: registered.localPath, notices };
        }
        if (!sameBytes) {
          // 같은 경로인데 내용이 바뀜 — 새 버전. 옛 항목의 로컬 백업 표기만 지운다 (옛 객체·URL은 보존)
          manifestStore.update(registered.id, { localPath: null });
          notices.push(`${file.name}의 내용이 예전 등록 때와 달라 새 버전으로 올립니다. 이전 주소는 그대로 남습니다.`);
        }
        // 바이트는 같은데 예전 주소가 겹친 항목이면 옛 기록은 복구용으로 그대로 두고 새 항목을 만든다
      } else {
        if (contentIdOf(registered) !== h) {
          manifestStore.update(registered.id, { hash: h, storedHash: h, size: buf.byteLength });
        }
        const o = await this.uploadEntry(registered, buf, false);
        return { ...o, notices: [...notices, ...o.notices] } as UploadOutcome;
      }
    }

    const now = new Date();
    const entry: ManifestEntry = {
      id: manifestStore.newEntryId(file.basename),
      localPath: file.path,
      r2Key: this.uniqueKey(now, file.name),
      url: "",
      hash: h,
      storedHash: h,
      size: buf.byteLength,
      mime: mimeForExt(file.extension),
      createdAt: now.getTime(),
      uploadedAt: null,
      status: "pending",
      sourceNote: null,
      origin,
      eagleId: null,
      name: file.name,
    };
    entry.url = this.plugin.r2.publicUrl(entry.r2Key);
    manifestStore.add(entry);
    await manifestStore.flush();
    const o = await this.uploadEntry(entry, buf, false);
    return { ...o, notices: [...notices, ...o.notices] } as UploadOutcome;
  }

  // ─── R2 업로드 ──────────────────────────────────────────

  /** 새 키 — `{접두사}/{연}/{월}/{이름}-{암호 난수 8자}.{확장자}`, 매니페스트·진행 중 키와 겹치지 않게 */
  private uniqueKey(date: Date, fileName: string): string {
    const prefix = this.plugin.settings.r2.keyPrefix;
    for (let i = 0; i < 8; i++) {
      const key = makeR2Key(prefix, date, fileName, secureRandomId(8));
      if (this.plugin.manifestStore.byR2Key(key).length === 0 && !this.inflightKeys.has(key)) return key;
    }
    return makeR2Key(prefix, date, fileName, secureRandomId(16));
  }

  /** 아직 공개되지 않은(노트에 URL이 없는) 항목에 새 키를 준다 */
  private rekey(entry: ManifestEntry, transient: boolean): void {
    const r2Key = this.uniqueKey(new Date(entry.createdAt), fileNameOf(entry));
    const url = this.plugin.r2.publicUrl(r2Key);
    if (transient) {
      entry.r2Key = r2Key;
      entry.url = url;
    } else {
      this.plugin.manifestStore.update(entry.id, { r2Key, url });
      Object.assign(entry, this.plugin.manifestStore.get(entry.id) ?? {});
    }
  }

  /**
   * 조건부 PUT(If-None-Match: *) — 그 키에 이미 객체가 있으면 쓰지 않는다.
   * 412면 공개 URL의 바이트를 확인해 같으면(이전 전송의 응답 유실) 성공, 다르면 새 키로 한 번 더.
   * transient: 매니페스트에 아직 없는 항목(로컬 백업 끔) — 성공하면 그때 기록하고, 실패하면 남기지 않는다.
   */
  private async uploadEntry(entry: ManifestEntry, buf: ArrayBuffer, transient: boolean): Promise<UploadOutcome> {
    const { manifestStore, r2 } = this.plugin;
    const bytesHash = await sha256Hex(buf);
    const clash = manifestStore.byR2Key(entry.r2Key).some((o) => o.id !== entry.id && contentIdOf(o) !== bytesHash);
    if (clash) this.rekey(entry, transient);

    for (let attempt = 0; attempt < 2; attempt++) {
      const key = entry.r2Key;
      this.inflightKeys.add(key);
      try {
        await r2.putObject(key, buf, entry.mime, { ifNoneMatch: true });
        return await this.markUploaded(entry, bytesHash, transient);
      } catch (e) {
        if (e instanceof R2KeyExistsError) {
          const remote = await r2.fetchPublic(entry.url);
          if (remote && (await sha256Hex(remote)) === bytesHash) return await this.markUploaded(entry, bytesHash, transient);
          if (attempt === 0) {
            this.rekey(entry, transient);
            continue;
          }
        }
        return this.markFailed(entry, e, transient);
      } finally {
        this.inflightKeys.delete(key);
      }
    }
    return this.markFailed(entry, new Error("업로드를 마치지 못했습니다."), transient);
  }

  private async markUploaded(entry: ManifestEntry, bytesHash: string, transient: boolean): Promise<UploadOutcome> {
    const { manifestStore } = this.plugin;
    const patch: Partial<ManifestEntry> = { status: "uploaded", uploadedAt: Date.now(), storedHash: bytesHash };
    if (transient) {
      Object.assign(entry, patch);
      manifestStore.add(entry);
    } else {
      manifestStore.update(entry.id, patch);
    }
    const current = manifestStore.get(entry.id) ?? entry;
    if (this.onUploaded) {
      try {
        await this.onUploaded(current);
      } catch (e) {
        console.error("[a4p-image] onUploaded 훅 실패", e);
      }
    }
    return {
      status: "uploaded",
      url: current.url,
      stem: stemOf(fileNameOf(current)),
      entryId: current.id,
      reused: false,
      localPath: current.localPath,
      notices: [],
    };
  }

  // ─── 겹친 주소 복구 (0.3.1) ──────────────────────────────────────────

  /**
   * 로컬 파일이 이 항목으로 올린 바이트 그대로인가.
   * 0.3.0+ 항목은 저장 바이트 해시로, 0.2.x 변환 항목은 hash(= 저장 바이트)로,
   * 0.2.x 붙여넣기 항목은 압축하지 않았으면 hash, 압축했으면 크기·수정 시각으로 판정한다.
   */
  isLocalOriginal(entry: ManifestEntry, file: TFile, bytesHash: string): boolean {
    if (entry.storedHash) return entry.storedHash === bytesHash;
    if (entry.origin === "convert") return entry.hash === bytesHash;
    return entry.hash === bytesHash || this.legacyUnchanged(entry, file);
  }

  /**
   * 겹친 주소의 항목을 로컬 원본 바이트로 새 주소에 다시 올린다.
   * 새 키는 조건부 PUT으로 올리고, 성공했을 때만 항목의 주소를 바꾼다(실패하면 항목은 그대로 — 고장 난 주소를 남기지 않는다).
   * 예전 키는 formerR2Keys에 기록만 하고 서버 객체는 지우지 않는다.
   */
  async reuploadToNewKey(
    entry: ManifestEntry,
    buf: ArrayBuffer,
  ): Promise<{ ok: true; url: string; r2Key: string } | { ok: false; error: string }> {
    const { manifestStore, r2 } = this.plugin;
    const bytesHash = await sha256Hex(buf);
    for (let attempt = 0; attempt < 2; attempt++) {
      const key = this.uniqueKey(new Date(entry.createdAt), fileNameOf(entry));
      const url = r2.publicUrl(key);
      this.inflightKeys.add(key);
      try {
        await r2.putObject(key, buf, entry.mime, { ifNoneMatch: true });
      } catch (e) {
        if (!(e instanceof R2KeyExistsError)) return { ok: false, error: errText(e) };
        const remote = await r2.fetchPublic(url);
        const sameBytes = !!remote && (await sha256Hex(remote)) === bytesHash;
        if (!sameBytes) {
          if (attempt === 0) continue;
          return { ok: false, error: "새 주소가 계속 겹쳐 올리지 못했습니다." };
        }
      } finally {
        this.inflightKeys.delete(key);
      }
      const current = manifestStore.get(entry.id) ?? entry;
      manifestStore.update(entry.id, {
        r2Key: key,
        url,
        storedHash: bytesHash,
        formerR2Keys: [...(current.formerR2Keys ?? []), current.r2Key],
        repairedAt: Date.now(),
      });
      return { ok: true, url, r2Key: key };
    }
    return { ok: false, error: "업로드를 마치지 못했습니다." };
  }

  private markFailed(entry: ManifestEntry, e: unknown, transient: boolean): UploadOutcome {
    if (!transient) this.plugin.manifestStore.update(entry.id, { status: "failed" });
    return {
      status: "failed",
      stage: "upload",
      localPath: transient ? null : entry.localPath,
      entryId: transient ? null : entry.id,
      error: errText(e),
      notices: [],
    };
  }

  // ─── 미완료 링크 작업 ──────────────────────────────────────────

  /** 업로드 실패로 노트에 로컬 링크를 넣었을 때 — 나중에 업로드되면 이 노트의 이 임베드만 URL로 바꾼다 */
  recordFallbackLink(entryId: string, notePath: string, embedText: string): void {
    const note = this.plugin.app.vault.getAbstractFileByPath(notePath);
    if (!(note instanceof TFile)) return;
    const entry = this.plugin.manifestStore.get(entryId);
    const prev = entry?.pendingLinks?.find(
      (j) => j.notePath === notePath && j.kind === "paste-fallback" && j.noteCtime === note.stat.ctime,
    );
    const embeds = [...new Set([...(prev?.embeds ?? []), embedText])];
    this.plugin.manifestStore.addPendingLinks(entryId, [
      { notePath, noteCtime: note.stat.ctime, embeds, kind: "paste-fallback", createdAt: Date.now() },
    ]);
  }

  /** 등록 창에서 승인했지만 업로드가 실패한 노트 — 승인 때 본문 지문까지 남긴다 */
  recordRegisterLinks(entryId: string, note: TFile, embeds: string[], content: string): void {
    this.plugin.manifestStore.addPendingLinks(entryId, [
      {
        notePath: note.path,
        noteCtime: note.stat.ctime,
        embeds: [...new Set(embeds)],
        kind: "register",
        noteFingerprint: fingerprint(content),
        createdAt: Date.now(),
      },
    ]);
  }

  /**
   * 업로드된 항목의 미완료 링크 작업 실행. 노트 생성 시각·임베드 원문·대상 경로가 그대로일 때만,
   * 등록 작업은 승인 때 본문과 같을 때만 바꾼다. 조건이 깨진 작업은 버리고 알린다.
   */
  async runPendingLinks(entryId: string): Promise<LinkRunReport> {
    const { manifestStore, app } = this.plugin;
    const report: LinkRunReport = { applied: 0, dropped: [], deferred: [] };
    const entry = manifestStore.get(entryId);
    if (!entry || entry.status !== "uploaded" || !entry.pendingLinks?.length) return report;

    const same = (a: PendingLinkJob) => (b: PendingLinkJob) =>
      a.notePath === b.notePath && a.kind === b.kind && a.createdAt === b.createdAt;

    for (const job of [...entry.pendingLinks]) {
      const drop = (why: string) => {
        manifestStore.removePendingLinks(entryId, same(job));
        report.dropped.push(`${job.notePath}: ${why}`);
      };
      const note = app.vault.getAbstractFileByPath(job.notePath);
      if (!(note instanceof TFile)) {
        drop("노트가 없습니다.");
        continue;
      }
      if (note.stat.ctime !== job.noteCtime) {
        drop("같은 경로에 새로 만든 노트라 바꾸지 않았습니다.");
        continue;
      }
      const current = manifestStore.get(entryId);
      if (!current?.localPath) {
        drop("로컬 파일이 없어 바꿀 임베드를 찾을 수 없습니다.");
        continue;
      }
      const { content, embeds } = await readNoteWithEmbeds(app, note);
      if (job.kind === "register" && job.noteFingerprint && fingerprint(content) !== job.noteFingerprint) {
        drop("승인한 뒤 노트가 바뀌어 바꾸지 않았습니다 — '이미지 클라우드 등록'에서 다시 미리 보세요.");
        continue;
      }
      const targets = embeds.filter((e) => e.target?.path === current.localPath && job.embeds.includes(e.original));
      if (targets.length === 0) {
        drop("바꿀 임베드가 없습니다(지웠거나 고쳤음).");
        continue;
      }
      const name = fileNameOf(current);
      const reps = targets.map((e) => urlReplacementFor(e, e.target as TFile, name, current.url));
      const res = await applyToNote(app, note, content, reps);
      if (res.status === "applied") {
        report.applied += res.count;
        manifestStore.removePendingLinks(entryId, same(job));
      } else {
        report.deferred.push(`${job.notePath}: 노트에 저장되지 않은 편집이 있어 다음 재시도 때 바꿉니다.`);
      }
    }
    return report;
  }

  private async runPendingLinksWithNotice(entryId: string): Promise<void> {
    const r = await this.runPendingLinks(entryId);
    if (r.applied > 0) new Notice(`업로드가 끝나 로컬 링크 ${r.applied}개를 공개 URL로 바꿨습니다.`);
    if (r.dropped.length > 0) console.info("[a4p-image] 링크 작업을 건너뜀:\n" + r.dropped.join("\n"));
  }

  /** pending/failed 항목 재업로드 + 각 항목의 승인된 링크 작업만 실행 */
  async retryPending(): Promise<RetryReport> {
    const { manifestStore, app } = this.plugin;
    const targets = manifestStore.all().filter((e) => e.status !== "uploaded");
    const report: RetryReport = {
      retried: targets.length,
      succeeded: 0,
      failed: [],
      links: { applied: 0, dropped: [], deferred: [] },
      legacyNotes: [],
    };
    if (targets.length === 0) return report;

    const notice = new Notice(`업로드 재시도 중… 0/${targets.length}`, 0);
    try {
      let done = 0;
      for (const entry of targets) {
        done++;
        notice.setMessage(`업로드 재시도 중… ${done}/${targets.length}`);
        const label = fileNameOf(entry);
        if (manifestStore.isCollided(entry)) {
          report.failed.push(`${label}: 다른 이미지와 주소가 겹친 항목이라 다시 올리지 않았습니다(복구 필요).`);
          continue;
        }
        if (!entry.localPath) {
          report.failed.push(`${label}: 로컬 파일이 없어 재시도할 수 없습니다.`);
          continue;
        }
        const file = app.vault.getAbstractFileByPath(entry.localPath);
        if (!(file instanceof TFile)) {
          report.failed.push(`${label}: 로컬 파일(${entry.localPath})을 찾을 수 없습니다.`);
          continue;
        }
        const buf = await app.vault.readBinary(file);
        if (entry.storedHash && (await sha256Hex(buf)) !== entry.storedHash) {
          report.failed.push(`${label}: 파일 내용이 바뀌어 다시 올리지 않았습니다 — '이미지 클라우드 등록'으로 새로 등록하세요.`);
          continue;
        }
        const legacy = !entry.name && !entry.storedHash && !entry.pendingLinks;
        const outcome = await this.uploadEntry(entry, buf, false);
        if (outcome.status !== "uploaded") {
          report.failed.push(`${label}: ${outcome.status === "failed" ? outcome.error : "알 수 없는 결과"}`);
          continue;
        }
        report.succeeded++;
        const links = await this.runPendingLinks(entry.id);
        report.links.applied += links.applied;
        report.links.dropped.push(...links.dropped);
        report.links.deferred.push(...links.deferred);
        if (legacy) {
          for (const [mdPath, linksTo] of Object.entries(app.metadataCache.resolvedLinks)) {
            if (linksTo[entry.localPath] && !report.legacyNotes.includes(mdPath)) report.legacyNotes.push(mdPath);
          }
        }
      }
    } finally {
      notice.hide();
    }
    return report;
  }

  // ─── 볼트 경로 ──────────────────────────────────────────

  joinPath(folder: string, name: string): string {
    return normalizePath(folder ? `${folder}/${name}` : name);
  }

  /** 대상 폴더에 지금 있는 파일 이름들 */
  folderFileNames(folder: string): string[] {
    const { vault } = this.plugin.app;
    const dir = folder ? vault.getAbstractFileByPath(normalizePath(folder)) : vault.getRoot();
    if (!(dir instanceof TFolder)) return [];
    return dir.children.filter((c): c is TFile => c instanceof TFile).map((c) => c.name);
  }

  /** 이미지가 저장될 첨부 폴더 경로 — 오버라이드 설정 우선, 없으면 볼트 첨부 설정 */
  async attachmentFolderFor(sourceNotePath: string | null): Promise<string> {
    const override = this.plugin.settings.attachmentSubfolder;
    if (override) return normalizePath(override);
    const probe = await this.plugin.app.fileManager.getAvailablePathForAttachment("a4p-probe.png", sourceNotePath ?? "");
    const i = probe.lastIndexOf("/");
    return i >= 0 ? probe.slice(0, i) : "";
  }

  private async saveToVault(folder: string, name: string, buf: ArrayBuffer): Promise<string> {
    const { vault } = this.plugin.app;
    const path = this.joinPath(folder, name);
    if (folder && !vault.getAbstractFileByPath(normalizePath(folder))) await vault.createFolder(normalizePath(folder));
    if (vault.getAbstractFileByPath(path)) throw new Error(`같은 이름의 파일이 이미 있습니다: ${path}`);
    this.selfCreated.set(path, Date.now());
    await vault.createBinary(path, buf);
    return path;
  }
}
