import { describe, expect, it, vi } from "vitest";

// 압축 흉내 — PNG/JPEG면 앞에 "WEBP" 표지를 붙여 webp로 (원본과 저장 바이트의 해시가 달라지는 상황 재현)
vi.mock("../src/compress", () => ({
  compressImage: async (buf: ArrayBuffer, mime: string) => {
    if (!/png|jpe?g/.test(mime)) return null;
    const head = new TextEncoder().encode("WEBP");
    const out = new Uint8Array(head.length + buf.byteLength);
    out.set(head);
    out.set(new Uint8Array(buf), head.length);
    return { buf: out.buffer, mime: "image/webp" };
  },
  isCompressible: () => true,
  clampQuality: (q: number) => q,
}));

import { bytes, makeEnv } from "./helpers/fake-app";
import { sha256Hex } from "../src/r2/sigv4";
import type { ManifestEntry } from "../src/types";

const PNG = "image/png";

function legacyEntry(patch: Partial<ManifestEntry>): ManifestEntry {
  return {
    id: "legacy-1",
    localPath: "attachments/legacy.png",
    r2Key: "obsidian/2026/07/legacy.png",
    url: "https://mock-r2.invalid/obsidian/2026/07/legacy.png",
    hash: "h",
    size: 64,
    mime: PNG,
    createdAt: 1,
    uploadedAt: 2,
    status: "uploaded",
    sourceNote: null,
    origin: "paste",
    eagleId: null,
    ...patch,
  };
}

describe("붙여넣기 업로드 (T01, T06, T07)", () => {
  it("노트 제목 이름으로 로컬 저장 → 조건부 PUT, 새 키에 식별자", async () => {
    const env = await makeEnv();
    await env.vault.create("설교/강해.md", "본문");
    const o = await env.plugin.uploader.process(bytes("a"), { name: "image.png", mime: PNG, sourceNotePath: "설교/강해.md", origin: "paste" });
    expect(o.status).toBe("uploaded");
    if (o.status !== "uploaded") return;
    expect(o.localPath).toBe("attachments/강해_1.png");
    expect(env.r2.puts).toHaveLength(1);
    expect(env.r2.puts[0].ifNoneMatch).toBe(true);
    expect(env.r2.puts[0].key).toMatch(/^obsidian\/\d{4}\/\d{2}\/강해_1-[a-z0-9]{8}\.png$/);
    const entry = env.plugin.manifestStore.get(o.entryId) as ManifestEntry;
    expect(entry.name).toBe("강해_1.png");
    expect(entry.storedHash).toBe(await sha256Hex(bytes("a")));
    expect(o.stem).toBe("강해_1");
  });

  it("같은 제목 노트가 다른 폴더에 있어도 R2 객체를 덮어쓰지 않는다 (T07)", async () => {
    const env = await makeEnv({ attachmentFolder: "./att" });
    await env.vault.create("a/강의.md", "");
    await env.vault.create("b/강의.md", "");
    const a = await env.plugin.uploader.process(bytes("A"), { mime: PNG, sourceNotePath: "a/강의.md", origin: "paste" });
    const b = await env.plugin.uploader.process(bytes("B"), { mime: PNG, sourceNotePath: "b/강의.md", origin: "paste" });
    expect(a.status === "uploaded" && a.localPath).toBe("a/att/강의_1.png");
    expect(b.status === "uploaded" && b.localPath).toBe("b/att/강의_1.png");
    expect(new Set(env.r2.puts.map((p) => p.key)).size).toBe(2);
    expect(env.r2.objects.size).toBe(2);
  });

  it("로컬 백업을 꺼도 키가 겹치지 않고 이름 번호를 이어 간다 (T07)", async () => {
    const env = await makeEnv({ settings: (s) => (s.localBackup = false) });
    await env.vault.create("강의.md", "");
    const a = await env.plugin.uploader.process(bytes("A"), { mime: PNG, sourceNotePath: "강의.md", origin: "paste" });
    const b = await env.plugin.uploader.process(bytes("B"), { mime: PNG, sourceNotePath: "강의.md", origin: "paste" });
    expect(a.status).toBe("uploaded");
    expect(b.status).toBe("uploaded");
    const names = env.plugin.manifestStore.all().map((e) => e.name).sort();
    expect(names).toEqual(["강의_1.png", "강의_2.png"]);
    expect(env.r2.objects.size).toBe(2);
    expect(env.vault.filesIn("attachments")).toEqual([]);
  });

  it("같은 이미지를 두 노트에 동시에 — 업로드 1번, 두 노트 모두 같은 URL (T06)", async () => {
    const env = await makeEnv();
    await env.vault.create("A.md", "");
    await env.vault.create("B.md", "");
    const [a, b] = await Promise.all([
      env.plugin.uploader.process(bytes("same"), { mime: PNG, sourceNotePath: "A.md", origin: "paste" }),
      env.plugin.uploader.process(bytes("same"), { mime: PNG, sourceNotePath: "B.md", origin: "paste" }),
    ]);
    expect(env.r2.puts).toHaveLength(1);
    expect(a.status === "uploaded" && b.status === "uploaded" && a.url === b.url).toBe(true);
    expect([a, b].filter((o) => o.status === "uploaded" && o.reused)).toHaveLength(1);
  });

  it("이미 올린 같은 이미지는 기존 URL 재사용", async () => {
    const env = await makeEnv();
    await env.vault.create("A.md", "");
    const first = await env.plugin.uploader.process(bytes("x"), { mime: PNG, sourceNotePath: "A.md", origin: "paste" });
    const again = await env.plugin.uploader.process(bytes("x"), { mime: PNG, sourceNotePath: "A.md", origin: "paste" });
    expect(again.status === "uploaded" && again.reused && first.status === "uploaded" && again.url === first.url).toBe(true);
    expect(env.r2.puts).toHaveLength(1);
  });
});

describe("실패 처리 (T05, T21)", () => {
  it("로컬 쓰기 실패 → 업로드하지 않고 기록도 남기지 않는다 (로컬 우선)", async () => {
    const env = await makeEnv();
    await env.vault.create("A.md", "");
    env.vault.createFailure = new Error("EACCES");
    const o = await env.plugin.uploader.process(bytes("x"), { mime: PNG, sourceNotePath: "A.md", origin: "paste" });
    expect(o.status === "failed" && o.stage).toBe("local");
    expect(env.r2.puts).toHaveLength(0);
    expect(env.plugin.manifestStore.all()).toHaveLength(0);
  });

  it("오프라인 → 로컬 파일은 남고 실패 기록, 재시도하면 올라간다", async () => {
    const env = await makeEnv();
    await env.vault.create("A.md", "");
    env.r2.failNext = 1;
    const o = await env.plugin.uploader.process(bytes("x"), { mime: PNG, sourceNotePath: "A.md", origin: "paste" });
    expect(o.status === "failed" && o.stage === "upload" && o.localPath).toBe("attachments/A_1.png");
    const r = await env.plugin.uploader.retryPending();
    expect(r.succeeded).toBe(1);
    expect(env.plugin.manifestStore.all()[0].status).toBe("uploaded");
  });

  it("같은 이미지를 실패 뒤 다시 붙여넣으면 새 사본 없이 그 파일로 다시 올린다", async () => {
    const env = await makeEnv();
    await env.vault.create("A.md", "");
    env.r2.failNext = 1;
    await env.plugin.uploader.process(bytes("x"), { mime: PNG, sourceNotePath: "A.md", origin: "paste" });
    const again = await env.plugin.uploader.process(bytes("x"), { mime: PNG, sourceNotePath: "A.md", origin: "paste" });
    expect(again.status).toBe("uploaded");
    expect(env.vault.filesIn("attachments")).toEqual(["A_1.png"]);
    expect(env.plugin.manifestStore.all()).toHaveLength(1);
  });

  it("R2 미설정 처리(localOnly) → 볼트에만, 매니페스트·네트워크 없음", async () => {
    const env = await makeEnv();
    await env.vault.create("A.md", "");
    const o = await env.plugin.uploader.process(bytes("x"), { mime: PNG, sourceNotePath: "A.md", origin: "paste", localOnly: true });
    expect(o.status === "local" && o.localPath).toBe("attachments/A_1.png");
    expect(env.r2.puts).toHaveLength(0);
    expect(env.plugin.manifestStore.all()).toHaveLength(0);
  });

  it("localOnly는 로컬 백업을 꺼도 반드시 저장한다", async () => {
    const env = await makeEnv({ settings: (s) => (s.localBackup = false) });
    await env.vault.create("A.md", "");
    const o = await env.plugin.uploader.process(bytes("x"), { mime: PNG, sourceNotePath: "A.md", origin: "paste", localOnly: true });
    expect(o.status).toBe("local");
    expect(env.vault.has("attachments/A_1.png")).toBe(true);
  });

  it("백업 끔 + 업로드 실패 → 유실 작업(빈 실패 기록)을 남기지 않는다", async () => {
    const env = await makeEnv({ settings: (s) => (s.localBackup = false) });
    await env.vault.create("A.md", "");
    env.r2.failNext = 1;
    const o = await env.plugin.uploader.process(bytes("x"), { mime: PNG, sourceNotePath: "A.md", origin: "paste" });
    expect(o.status === "failed" && o.localPath === null && o.entryId === null).toBe(true);
    expect(env.plugin.manifestStore.all()).toHaveLength(0);
  });

  it("PUT은 됐는데 응답을 잃음 → 재시도는 412 뒤 같은 바이트를 확인해 성공 처리, 중복 객체 없음 (T21)", async () => {
    const env = await makeEnv();
    await env.vault.create("A.md", "");
    env.r2.loseResponseNext = true;
    const o = await env.plugin.uploader.process(bytes("x"), { mime: PNG, sourceNotePath: "A.md", origin: "paste" });
    expect(o.status).toBe("failed");
    const r = await env.plugin.uploader.retryPending();
    expect(r.succeeded).toBe(1);
    expect(env.r2.objects.size).toBe(1);
    expect(env.r2.puts).toHaveLength(1);
  });
});

describe("R2 덮어쓰기 방어 (T20, T26)", () => {
  it("매니페스트에 없는 기존 객체가 그 키에 있으면 412 → 새 키로, 기존 객체 바이트 그대로 (T20)", async () => {
    const env = await makeEnv({
      manifest: JSON.stringify({ version: 1, entries: { "legacy-1": legacyEntry({ status: "failed", uploadedAt: null }) } }),
    });
    env.vault.externalWrite("attachments/legacy.png", bytes("mine"));
    const other = bytes("someone-else");
    env.r2.objects.set("obsidian/2026/07/legacy.png", other);
    const r = await env.plugin.uploader.retryPending();
    expect(r.succeeded).toBe(1);
    expect(await sha256Hex(env.r2.objects.get("obsidian/2026/07/legacy.png") as ArrayBuffer)).toBe(await sha256Hex(other));
    const entry = env.plugin.manifestStore.get("legacy-1") as ManifestEntry;
    expect(entry.r2Key).not.toBe("obsidian/2026/07/legacy.png");
    expect(await sha256Hex(env.r2.objects.get(entry.r2Key) as ArrayBuffer)).toBe(await sha256Hex(bytes("mine")));
  });

  it("0.2.x 충돌 항목(같은 키·다른 내용)은 같은 이미지를 붙여넣어도 그 URL을 재사용하지 않는다 (T26)", async () => {
    const ha = await sha256Hex(bytes("a"));
    const hb = await sha256Hex(bytes("b"));
    const key = "obsidian/2026/12/강의안_1.webp";
    const url = `https://mock-r2.invalid/${key}`;
    const env = await makeEnv({
      manifest: JSON.stringify({
        version: 1,
        entries: {
          c1: legacyEntry({ id: "c1", hash: ha, r2Key: key, url, localPath: "attachments/강의안-1.webp" }),
          c2: legacyEntry({ id: "c2", hash: hb, r2Key: key, url, localPath: "attachments/강의안-2.webp" }),
        },
      }),
    });
    await env.vault.create("강의안.md", "");
    const o = await env.plugin.uploader.process(bytes("a"), { mime: PNG, sourceNotePath: "강의안.md", origin: "paste" });
    expect(o.status).toBe("uploaded");
    if (o.status !== "uploaded") return;
    expect(o.url).not.toBe(url);
    expect(o.reused).toBe(false);
    expect(o.notices.join(" ")).toContain("겹쳐");
    expect(env.plugin.manifestStore.get("c1")?.r2Key).toBe(key); // 옛 기록은 복구용으로 보존
  });
});

describe("보호 대상 (T22, 1-9)", () => {
  it("일반 입력은 압축·업로드, 보호 PNG는 원본 그대로 볼트에만 — 동시에 처리해도 (T22)", async () => {
    const env = await makeEnv({
      settings: (s) => {
        s.compress.enabled = true;
        s.naming.protectPrefixes = ["성경지도_"];
      },
    });
    await env.vault.create("강의안.md", "");
    const map = bytes("map");
    const [p, n] = await Promise.all([
      env.plugin.uploader.process(map, { name: "성경지도_예루살렘.png", mime: PNG, sourceNotePath: "강의안.md", origin: "paste" }),
      env.plugin.uploader.process(bytes("shot"), { name: "image.png", mime: PNG, sourceNotePath: "강의안.md", origin: "paste" }),
    ]);
    expect(p.status === "local" && p.localPath).toBe("attachments/성경지도_예루살렘.png");
    expect(await sha256Hex(await env.vault.readBinary(env.vault.file("attachments/성경지도_예루살렘.png")))).toBe(await sha256Hex(map));
    expect(n.status === "uploaded" && n.localPath).toBe("attachments/강의안_1.webp");
    expect(env.r2.puts).toHaveLength(1);
  });

  it("보호 폴더로 들어가는 드롭은 이름·형식 그대로, 업로드 안 함", async () => {
    const env = await makeEnv({
      settings: (s) => {
        s.compress.enabled = true;
        s.naming.protectFolders = ["attachments"];
      },
    });
    await env.vault.create("강의안.md", "");
    const o = await env.plugin.uploader.process(bytes("m"), { name: "예루살렘.png", mime: PNG, sourceNotePath: "강의안.md", origin: "drop" });
    expect(o.status === "local" && o.localPath).toBe("attachments/예루살렘.png");
    expect(env.r2.puts).toHaveLength(0);
  });

  it("같은 이름·같은 바이트 파일이 이미 있으면 새로 만들지 않고 그 파일에 연결, 다르면 번호 + 충돌 안내", async () => {
    const env = await makeEnv({ settings: (s) => (s.naming.protectPrefixes = ["성경지도_"]) });
    await env.vault.create("강의안.md", "");
    env.vault.externalWrite("attachments/성경지도_예루살렘.png", bytes("map"));
    const same = await env.plugin.uploader.process(bytes("map"), { name: "성경지도_예루살렘.png", mime: PNG, sourceNotePath: "강의안.md", origin: "drop" });
    expect(same.status === "local" && same.localPath).toBe("attachments/성경지도_예루살렘.png");
    expect(env.vault.filesIn("attachments")).toEqual(["성경지도_예루살렘.png"]);
    const diff = await env.plugin.uploader.process(bytes("other"), { name: "성경지도_예루살렘.png", mime: PNG, sourceNotePath: "강의안.md", origin: "drop" });
    expect(diff.status === "local" && diff.localPath).toBe("attachments/성경지도_예루살렘_1.png");
    expect(diff.notices.join(" ")).toContain("같은 이름의 다른 파일");
  });
});

describe("기존 파일 등록 (T11, T23, 1-5)", () => {
  it("기존 PNG는 압축하지 않고 원본 바이트 그대로 올린다", async () => {
    const env = await makeEnv({ settings: (s) => (s.compress.enabled = true) });
    const file = env.vault.externalWrite("maps/지도.png", bytes("map"));
    const o = await env.plugin.uploader.processExisting(file);
    expect(o.status).toBe("uploaded");
    const put = env.r2.objects.get(env.r2.puts[0].key) as ArrayBuffer;
    expect(await sha256Hex(put)).toBe(await sha256Hex(bytes("map")));
  });

  it("압축해 올린 백업을 다시 등록하면 중복 업로드 없이 주소 재사용 (T11)", async () => {
    const env = await makeEnv({ settings: (s) => (s.compress.enabled = true) });
    await env.vault.create("A.md", "");
    const first = await env.plugin.uploader.process(bytes("p"), { mime: PNG, sourceNotePath: "A.md", origin: "paste" });
    expect(first.status === "uploaded" && first.localPath).toBe("attachments/A_1.webp");
    const again = await env.plugin.uploader.processExisting(env.vault.file("attachments/A_1.webp"));
    expect(again.status === "uploaded" && again.reused).toBe(true);
    expect(env.r2.puts).toHaveLength(1);
  });

  it("일반 붙여넣기로 압축된 지도와 같은 원본 PNG를 등록하면 압축본 URL을 주지 않고 원본을 올린다 (1-5)", async () => {
    const env = await makeEnv({ settings: (s) => (s.compress.enabled = true) });
    await env.vault.create("A.md", "");
    const pasted = await env.plugin.uploader.process(bytes("map"), { name: "지도.png", mime: PNG, sourceNotePath: "A.md", origin: "paste" });
    const original = env.vault.externalWrite("maps/지도 원본.png", bytes("map"));
    const reg = await env.plugin.uploader.processExisting(original);
    expect(reg.status === "uploaded" && pasted.status === "uploaded" && reg.url !== pasted.url).toBe(true);
    expect(env.r2.puts).toHaveLength(2);
  });

  it("0.2.x 압축 백업 — 업로드 뒤 고쳐지지 않았으면 재사용하고 저장 해시를 채운다", async () => {
    const env = await makeEnv();
    const file = env.vault.externalWrite("attachments/legacy.webp", bytes("c"));
    await env.plugin.manifestStore.load();
    env.plugin.manifestStore.add(
      legacyEntry({ id: "L", localPath: "attachments/legacy.webp", size: file.stat.size, uploadedAt: file.stat.mtime + 100, createdAt: file.stat.mtime }),
    );
    const o = await env.plugin.uploader.processExisting(file);
    expect(o.status === "uploaded" && o.reused && o.entryId).toBe("L");
    expect(env.plugin.manifestStore.get("L")?.storedHash).toBe(await sha256Hex(bytes("c")));
    expect(env.r2.puts).toHaveLength(0);
  });

  it("같은 크기의 다른 이미지로 바뀐 0.2.x 백업은 옛 URL을 쓰지 않고 새 버전으로 (T23)", async () => {
    const env = await makeEnv();
    const file = env.vault.externalWrite("attachments/legacy.webp", bytes("c"));
    env.plugin.manifestStore.add(
      legacyEntry({ id: "L", localPath: "attachments/legacy.webp", size: file.stat.size, uploadedAt: file.stat.mtime + 1, createdAt: file.stat.mtime }),
    );
    for (let i = 0; i < 1000; i++) env.vault.tick(); // 시간이 흐른 뒤
    env.vault.replaceBinary("attachments/legacy.webp", bytes("d")); // 같은 크기, 다른 내용
    const o = await env.plugin.uploader.processExisting(env.vault.file("attachments/legacy.webp"));
    expect(o.status === "uploaded" && !o.reused).toBe(true);
    expect(env.plugin.manifestStore.get("L")?.localPath).toBeNull();
    expect(env.r2.puts).toHaveLength(1);
  });
});

describe("미완료 링크 작업 (T15, T16, 1-1, 1-2)", () => {
  async function failedMap(env: Awaited<ReturnType<typeof makeEnv>>) {
    const map = env.vault.externalWrite("maps/map.png", bytes("map"));
    env.r2.failNext = 1;
    const o = await env.plugin.uploader.processExisting(map);
    expect(o.status).toBe("failed");
    return o.status === "failed" ? (o.entryId as string) : "";
  }

  it("A는 로컬 유지, B만 URL 승인 → 업로드 실패 뒤 재시도해도 A 본문은 그대로 (T15)", async () => {
    const env = await makeEnv();
    const A = await env.vault.create("A.md", "지도 ![[map.png|740]]");
    const B = await env.vault.create("B.md", "지도 ![[map.png]] 끝");
    const id = await failedMap(env);
    env.plugin.uploader.recordRegisterLinks(id, B, ["![[map.png]]"], env.vault.text("B.md"));
    const beforeA = env.vault.text("A.md");
    const r = await env.plugin.uploader.retryPending();
    expect(r.succeeded).toBe(1);
    expect(r.links.applied).toBe(1);
    expect(env.vault.text("A.md")).toBe(beforeA);
    expect(env.vault.text("B.md")).toMatch(/^지도 !\[map\]\(https:\/\/mock-r2\.invalid\/.+\) 끝$/);
    expect(A).toBeDefined();
  });

  it("승인한 노트를 지우고 같은 경로로 새로 만들면 새 노트는 바꾸지 않는다 (T16)", async () => {
    const env = await makeEnv();
    const C = await env.vault.create("C.md", "![[map.png]]");
    const id = await failedMap(env);
    env.plugin.uploader.recordRegisterLinks(id, C, ["![[map.png]]"], env.vault.text("C.md"));
    env.vault.remove("C.md");
    await env.vault.create("C.md", "![[map.png]]");
    const r = await env.plugin.uploader.retryPending();
    expect(r.succeeded).toBe(1);
    expect(env.vault.text("C.md")).toBe("![[map.png]]");
  });

  it("같은 경로·같은 생성 시각이어도 승인 뒤 본문이 바뀌면 바꾸지 않고 알린다", async () => {
    const env = await makeEnv();
    const D = await env.vault.create("D.md", "![[map.png]]");
    const id = await failedMap(env);
    env.plugin.uploader.recordRegisterLinks(id, D, ["![[map.png]]"], env.vault.text("D.md"));
    await env.vault.modify(D, "    ![[map.png]]"); // 들여쓰기 코드 블록이 됨
    const r = await env.plugin.uploader.retryPending();
    expect(r.links.applied).toBe(0);
    expect(r.links.dropped.join(" ")).toContain("바뀌어");
    expect(env.vault.text("D.md")).toBe("    ![[map.png]]");
  });
});
