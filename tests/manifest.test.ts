import { describe, expect, it } from "vitest";
import { ManifestIO, ManifestStore } from "../src/manifest";
import type { ManifestEntry } from "../src/types";

function memoryIO(initial: string | null = null): ManifestIO & { content: string | null } {
  const io = {
    content: initial,
    read: async () => io.content,
    write: async (c: string) => {
      io.content = c;
    },
  };
  return io;
}

function makeEntry(overrides: Partial<ManifestEntry> = {}): ManifestEntry {
  return {
    id: "img-20260710-143022-a1b2",
    localPath: "900. Settings/905. Attached file/img-20260710-143022-a1b2.png",
    r2Key: "obsidian/2026/07/img-20260710-143022-a1b2.png",
    url: "https://pub-x.r2.dev/obsidian/2026/07/img-20260710-143022-a1b2.png",
    hash: "abc123",
    size: 1000,
    mime: "image/png",
    createdAt: 1770000000000,
    uploadedAt: 1770000000001,
    status: "uploaded",
    sourceNote: "300. Sermons/test.md",
    origin: "paste",
    eagleId: null,
    ...overrides,
  };
}

describe("ManifestStore", () => {
  it("add 후 hash·localPath 인덱스로 조회", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    const entry = makeEntry();
    store.add(entry);
    expect(store.byHash("abc123")?.id).toBe(entry.id);
    expect(store.byLocalPath(entry.localPath!)?.id).toBe(entry.id);
    expect(store.get(entry.id)?.url).toBe(entry.url);
  });

  it("flush → 새 스토어 load로 왕복 유지", async () => {
    const io = memoryIO();
    const store = new ManifestStore(io);
    await store.load();
    store.add(makeEntry());
    await store.flush();
    expect(io.content).toContain("img-20260710-143022-a1b2");

    const store2 = new ManifestStore(io);
    await store2.load();
    expect(store2.all()).toHaveLength(1);
    expect(store2.byHash("abc123")).not.toBeNull();
  });

  it("handleRename — 로컬 경로 변경 추적 (paste-image-rename 방어)", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    const entry = makeEntry();
    store.add(entry);

    const oldPath = entry.localPath!;
    store.handleRename(oldPath, "attach/renamed.png");
    expect(store.byLocalPath(oldPath)).toBeNull();
    expect(store.byLocalPath("attach/renamed.png")?.id).toBe(entry.id);
    expect(store.get(entry.id)?.localPath).toBe("attach/renamed.png");
  });

  it("handleDelete — entry는 보존, localPath만 null", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    const entry = makeEntry();
    store.add(entry);

    store.handleDelete(entry.localPath!);
    expect(store.get(entry.id)).not.toBeNull();
    expect(store.get(entry.id)?.localPath).toBeNull();
    expect(store.byLocalPath(entry.localPath!)).toBeNull();
  });

  it("무관한 rename/delete는 무시", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    store.add(makeEntry());
    store.handleRename("other/file.png", "other/new.png");
    store.handleDelete("other/file.png");
    expect(store.all()).toHaveLength(1);
    expect(store.all()[0].localPath).toBe(makeEntry().localPath);
  });

  it("update — 상태 전환과 인덱스 갱신", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    const entry = makeEntry({ status: "pending", uploadedAt: null });
    store.add(entry);
    store.update(entry.id, { status: "uploaded", uploadedAt: 123 });
    expect(store.get(entry.id)?.status).toBe("uploaded");
    expect(store.get(entry.id)?.uploadedAt).toBe(123);
  });

  it("remove — 엔트리와 인덱스를 함께 제거", async () => {
    const io = memoryIO();
    const store = new ManifestStore(io);
    await store.load();
    const entry = makeEntry();
    store.add(entry);

    store.remove(entry.id);
    expect(store.get(entry.id)).toBeNull();
    expect(store.byHash(entry.hash)).toBeNull();
    expect(store.byLocalPath(entry.localPath!)).toBeNull();
    expect(store.all()).toHaveLength(0);

    await store.flush();
    expect(io.content).not.toContain(entry.id);
  });

  it("remove — 없는 id는 no-op", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    store.add(makeEntry());
    store.remove("img-does-not-exist");
    expect(store.all()).toHaveLength(1);
  });

  it("손상된 JSON — 원문을 먼저 보관한 뒤 빈 매니페스트로 시작 (0.2.x는 바로 덮어씀)", async () => {
    const io = memoryIO("{invalid json");
    const backups: string[] = [];
    const store = new ManifestStore({ ...io, backup: async (c) => (backups.push(c), "index.corrupt-x.json") });
    const state = await store.load();
    expect(state.kind).toBe("recovered");
    expect(backups).toEqual(["{invalid json"]);
    expect(store.all()).toHaveLength(0);
    expect(store.writable).toBe(true);
  });

  it("손상된 JSON인데 원문 보관에 실패하면 이번 세션은 저장하지 않는다 (T24)", async () => {
    const io = memoryIO("{invalid json");
    const store = new ManifestStore({
      read: io.read,
      write: io.write,
      backup: async () => {
        throw new Error("디스크 꽉 참");
      },
    });
    const state = await store.load();
    expect(state.kind).toBe("read-only");
    store.add(makeEntry());
    expect(await store.flush()).toBe(false);
    expect(io.content).toBe("{invalid json");
  });

  it("읽기 실패(파일은 있는데 못 읽음)면 저장 금지 — 읽지 못한 기록을 덮어쓰지 않는다 (T24)", async () => {
    let writes = 0;
    const store = new ManifestStore({
      read: async () => {
        throw new Error("EACCES");
      },
      write: async () => {
        writes++;
      },
    });
    expect((await store.load()).kind).toBe("read-only");
    store.add(makeEntry());
    expect(await store.flush()).toBe(false);
    expect(writes).toBe(0);
  });

  it("파일 없음은 정상 시작", async () => {
    const store = new ManifestStore(memoryIO(null));
    expect((await store.load()).kind).toBe("missing");
    expect(store.writable).toBe(true);
  });

  it("0.2.x(v1) 항목 — 새 선택 필드 없이 읽고 저장해도 기존 필드 보존", async () => {
    const legacy = makeEntry();
    const io = memoryIO(JSON.stringify({ version: 1, entries: { [legacy.id]: legacy } }));
    const store = new ManifestStore(io);
    expect((await store.load()).kind).toBe("ok");
    store.update(legacy.id, { uploadedAt: 5 });
    await store.flush();
    const saved = JSON.parse(io.content ?? "{}");
    expect(saved.version).toBe(1);
    expect(saved.entries[legacy.id].url).toBe(legacy.url);
    expect(saved.entries[legacy.id].storedHash).toBeUndefined();
  });

  it("쓰기는 순서대로 — 늦게 끝나는 앞 저장이 뒤 저장을 덮지 않는다 (T24)", async () => {
    const written: string[] = [];
    let release: () => void = () => undefined;
    let first = true;
    const store = new ManifestStore({
      read: async () => null,
      write: async (c) => {
        if (first) {
          first = false;
          await new Promise<void>((r) => (release = r));
        }
        written.push(c);
      },
    });
    await store.load();
    store.add(makeEntry({ id: "a", hash: "h1", localPath: "x/a.png" }));
    const p1 = store.flush();
    store.update("a", { status: "failed" });
    const p2 = store.flush();
    await new Promise((r) => setTimeout(r, 0)); // 첫 쓰기가 시작돼 멈춰 있을 때
    expect(written).toHaveLength(0);
    release();
    await Promise.all([p1, p2]);
    expect(written.length).toBeGreaterThanOrEqual(1);
    expect(JSON.parse(written[written.length - 1]).entries.a.status).toBe("failed");
  });

  it("같은 ID 추가는 거부 — 기존 항목을 덮어쓰지 않는다", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    store.add(makeEntry());
    expect(() => store.add(makeEntry({ hash: "other" }))).toThrow();
    expect(store.byHash("abc123")).not.toBeNull();
  });

  it("같은 해시 여러 항목 — 하나를 지워도 다른 항목을 찾고, 대표는 업로드됨·최신", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    store.add(makeEntry({ id: "old", localPath: "a/old.png", createdAt: 1, status: "failed", uploadedAt: null }));
    store.add(makeEntry({ id: "new", localPath: "a/new.png", createdAt: 2 }));
    expect(store.byHash("abc123")?.id).toBe("new");
    store.remove("new");
    expect(store.byHash("abc123")?.id).toBe("old");
    expect(store.entriesByHash("abc123")).toHaveLength(1);
  });

  it("isCollided — 같은 R2 키를 다른 내용 항목이 쓰면 충돌 (0.2.x 이중 처리 피해)", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    store.add(makeEntry({ id: "c1", hash: "h1", localPath: "a/x-1.webp", r2Key: "obsidian/2026/12/x_1.webp" }));
    store.add(makeEntry({ id: "c2", hash: "h2", localPath: "a/x-2.webp", r2Key: "obsidian/2026/12/x_1.webp" }));
    store.add(makeEntry({ id: "ok", hash: "h3", localPath: "a/y.webp", r2Key: "obsidian/2026/12/y.webp" }));
    expect(store.isCollided(store.get("c1")!)).toBe(true);
    expect(store.isCollided(store.get("c2")!)).toBe(true);
    expect(store.isCollided(store.get("ok")!)).toBe(false);
    expect(store.byR2Key("obsidian/2026/12/x_1.webp")).toHaveLength(2);
  });

  it("새 항목 ID는 겹치지 않는 긴 난수", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    const ids = new Set(Array.from({ length: 100 }, () => store.newEntryId("설교 노트_1")));
    expect(ids.size).toBe(100);
    for (const id of ids) expect(id).toMatch(/^설교-노트_1-[a-z0-9]{10}$/);
  });
});

describe("미완료 링크 작업", () => {
  const job = (notePath: string, kind: "paste-fallback" | "register" = "register") => ({
    notePath,
    noteCtime: 1,
    embeds: ["![[a.png]]"],
    kind,
    createdAt: 1,
  });

  it("같은 노트·종류는 새 승인으로 바꾸고 다른 노트 작업과 합치지 않는다 (1-1)", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    store.add(makeEntry({ id: "e" }));
    store.addPendingLinks("e", [job("A.md")]);
    store.addPendingLinks("e", [job("B.md")]);
    store.addPendingLinks("e", [{ ...job("B.md"), embeds: ["![[a.png|300]]"] }]);
    const links = store.get("e")!.pendingLinks!;
    expect(links.map((j) => j.notePath).sort()).toEqual(["A.md", "B.md"]);
    expect(links.find((j) => j.notePath === "B.md")!.embeds).toEqual(["![[a.png|300]]"]);
  });

  it("노트가 지워지면 그 노트의 작업을 버린다 — 같은 경로의 새 노트가 물려받지 않게 (1-2, T16)", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    store.add(makeEntry({ id: "e" }));
    store.addPendingLinks("e", [job("강의안.md"), job("다른.md")]);
    store.handleDelete("강의안.md");
    expect(store.get("e")!.pendingLinks!.map((j) => j.notePath)).toEqual(["다른.md"]);
  });

  it("노트 이름이 바뀌면 최초 삽입 노트·작업 경로도 따라 바꾼다", async () => {
    const store = new ManifestStore(memoryIO());
    await store.load();
    store.add(makeEntry({ id: "e", sourceNote: "old.md" }));
    store.addPendingLinks("e", [job("old.md")]);
    store.handleRename("old.md", "folder/new.md");
    expect(store.get("e")!.sourceNote).toBe("folder/new.md");
    expect(store.get("e")!.pendingLinks![0].notePath).toBe("folder/new.md");
  });
});
