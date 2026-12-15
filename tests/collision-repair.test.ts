import { describe, expect, it } from "vitest";
import { bytes, makeEnv, type TestEnv } from "./helpers/fake-app";
import { defaultChoices, executeCollisionRepair, scanCollisions } from "../src/collision-repair";
import { sha256Hex } from "../src/r2/sigv4";
import type { ManifestEntry } from "../src/types";

/**
 * 0.2.x + Paste image rename 피해 재현: 서로 다른 그림 A·B·C가 R2 키 하나(`강의안_1.webp`)를 같이 쓰고,
 * 그 주소에는 마지막에 올린 C가 들어 있다. 로컬 원본은 이름이 `강의안-1~3`으로 바뀌어 남아 있다.
 */
const KEY = "obsidian/2026/12/강의안_1.webp";
const LATE = 9_000_000_000; // 업로드 시각 — 가짜 볼트 파일 수정 시각보다 뒤 (원본 그대로 판정)

async function setup(): Promise<{ env: TestEnv; url: string; ids: string[] }> {
  const urlOf = (key: string) => `https://mock-r2.invalid/${key.split("/").map(encodeURIComponent).join("/")}`;
  const url = urlOf(KEY);
  const ids = ["e-a", "e-b", "e-c"];
  const entries: Record<string, ManifestEntry> = {};
  ids.forEach((id, i) => {
    entries[id] = {
      id,
      localPath: `att/강의안-${i + 1}.webp`,
      r2Key: KEY,
      url,
      hash: `input-${i}`, // 0.2.x 붙여넣기 — 압축 전 입력 해시라 로컬 바이트와 다르다
      size: 64,
      mime: "image/webp",
      createdAt: LATE + i * 10,
      uploadedAt: LATE + i * 10 + 1,
      status: "uploaded",
      sourceNote: "강의안.md",
      origin: "paste",
      eagleId: null,
    };
  });
  const env = await makeEnv({ manifest: JSON.stringify({ version: 1, entries }) });
  for (const [i, seed] of ["a", "b", "c"].entries()) await env.vault.createBinary(`att/강의안-${i + 1}.webp`, bytes(seed));
  env.r2.objects.set(KEY, bytes("c")); // 마지막 업로드가 덮어씀
  await env.vault.create(
    "강의안.md",
    ["# 강의안", `![강의안-1](${url})`, "", "```", `![코드 예시](${url})`, "```", `![강의안_1|300](${url})`, ""].join("\n"),
  );
  await env.vault.create("다른.md", `![강의안-3](${url})\n`);
  return { env, url, ids };
}

describe("겹친 주소 복구 (0.3.1)", () => {
  it("검사: 주인(C)·다시 올릴 항목(A·B)·링크 기본값 — 아무것도 바꾸지 않는다", async () => {
    const { env } = await setup();
    const before = env.vault.text("강의안.md");
    const scan = await scanCollisions(env.plugin);
    expect(scan.groups).toHaveLength(1);
    const g = scan.groups[0];
    expect(g.ownerId).toBe("e-c");
    expect(g.members.map((m) => m.plan.kind)).toEqual(["reupload", "reupload", "owner"]);
    // 코드 블록 안은 빼고 이미지 링크 3곳
    expect(g.links.map((l) => [l.notePath, l.occ.line, l.defaultTarget])).toEqual([
      ["강의안.md", 2, "e-a"], // 대체 텍스트 강의안-1 → A
      ["강의안.md", 7, null], // 강의안_1 은 어느 로컬 이름과도 같지 않음 → 그대로
      ["다른.md", 1, null], // 강의안-3 = 주인 → 이미 맞는 그림, 그대로
    ]);
    expect(env.r2.puts).toHaveLength(0);
    expect(env.vault.text("강의안.md")).toBe(before);
  });

  it("실행: A·B만 새 주소로(조건부 PUT), C는 주소 그대로, 고른 링크 자리만 바뀐다", async () => {
    const { env, url } = await setup();
    const scan = await scanCollisions(env.plugin);
    const choices = defaultChoices(scan);
    const second = scan.groups[0].links[1];
    choices.targets.set(second.id, "e-b"); // 사용자가 두 번째 링크는 B로 고름
    const report = await executeCollisionRepair(env.plugin, scan, choices);

    expect(report.reuploaded).toHaveLength(2);
    expect(report.failed).toEqual([]);
    expect(report.linksChanged).toBe(2);
    expect(env.r2.puts.every((p) => p.ifNoneMatch)).toBe(true);
    expect(env.r2.puts.map((p) => p.key)).toEqual([
      expect.stringMatching(/^obsidian\/\d{4}\/\d{2}\/강의안-1-[a-z0-9]{8}\.webp$/),
      expect.stringMatching(/^obsidian\/\d{4}\/\d{2}\/강의안-2-[a-z0-9]{8}\.webp$/),
    ]);
    // 예전 객체는 C 그대로 (지우지도 덮어쓰지도 않음)
    expect(await sha256Hex(env.r2.objects.get(KEY)!)).toBe(await sha256Hex(bytes("c")));

    const ms = env.plugin.manifestStore;
    const a = ms.get("e-a")!;
    const b = ms.get("e-b")!;
    const c = ms.get("e-c")!;
    expect(a.r2Key).not.toBe(KEY);
    expect(a.formerR2Keys).toEqual([KEY]);
    expect(a.storedHash).toBe(await sha256Hex(bytes("a")));
    expect(a.repairedAt).toBeTypeOf("number");
    expect(c.r2Key).toBe(KEY);
    expect(c.storedHash).toBe(await sha256Hex(bytes("c")));
    for (const e of [a, b, c]) expect(ms.isCollided(e)).toBe(false);

    const text = env.vault.text("강의안.md").split("\n");
    expect(text[1]).toBe(`![강의안-1](${a.url})`);
    expect(text[4]).toBe(`![코드 예시](${url})`); // 코드 블록은 그대로
    expect(text[6]).toBe(`![강의안_1|300](${b.url})`); // 표시 폭은 그대로
    expect(env.vault.text("다른.md")).toBe(`![강의안-3](${url})\n`);

    // 다시 검사하면 겹친 묶음이 없다
    expect((await scanCollisions(env.plugin)).groups).toHaveLength(0);
  });

  it("미리 본 뒤 노트 본문이 바뀌면 그 노트는 건드리지 않는다 (업로드는 진행)", async () => {
    const { env } = await setup();
    const scan = await scanCollisions(env.plugin);
    await env.vault.modify(env.vault.file("강의안.md"), env.vault.text("강의안.md") + "\n추가한 줄");
    const before = env.vault.text("강의안.md");
    const report = await executeCollisionRepair(env.plugin, scan, defaultChoices(scan));
    expect(report.notesSkipped).toEqual(["강의안.md"]);
    expect(report.linksChanged).toBe(0);
    expect(env.vault.text("강의안.md")).toBe(before);
    expect(report.reuploaded).toHaveLength(2);
  });

  it("미리 본 뒤 주소의 그림이 바뀌면 그 묶음은 아무것도 하지 않는다", async () => {
    const { env } = await setup();
    const scan = await scanCollisions(env.plugin);
    env.r2.objects.set(KEY, bytes("z"));
    const report = await executeCollisionRepair(env.plugin, scan, defaultChoices(scan));
    expect(report.groupsSkipped).toEqual([KEY]);
    expect(env.r2.puts).toHaveLength(0);
    expect(env.plugin.manifestStore.get("e-a")!.r2Key).toBe(KEY);
  });

  it("업로드가 실패한 항목은 주소를 바꾸지 않고, 그 그림을 고른 링크도 그대로 둔다", async () => {
    const { env, url } = await setup();
    const scan = await scanCollisions(env.plugin);
    env.r2.failNext = 1; // A의 PUT 실패
    const report = await executeCollisionRepair(env.plugin, scan, defaultChoices(scan));
    expect(report.failed.map((f) => f.name)).toEqual(["강의안-1.webp"]);
    expect(env.plugin.manifestStore.get("e-a")!.r2Key).toBe(KEY);
    expect(env.plugin.manifestStore.get("e-a")!.formerR2Keys).toBeUndefined();
    expect(env.vault.text("강의안.md").split("\n")[1]).toBe(`![강의안-1](${url})`);
    expect(report.reuploaded.map((r) => r.name)).toEqual(["강의안-2.webp"]);
  });

  it("로컬 원본이 업로드 뒤 바뀐 항목은 복구 불가로 두고 올리지 않는다", async () => {
    const { env } = await setup();
    env.vault.replaceBinary("att/강의안-2.webp", bytes("b2", 80));
    const scan = await scanCollisions(env.plugin);
    const kinds = scan.groups[0].members.map((m) => m.plan.kind);
    expect(kinds).toEqual(["reupload", "unrecoverable", "owner"]);
    const report = await executeCollisionRepair(env.plugin, scan, defaultChoices(scan));
    expect(report.reuploaded.map((r) => r.name)).toEqual(["강의안-1.webp"]);
    // B는 여전히 C와 주소가 겹친다 — 경고는 남는다
    expect(env.plugin.manifestStore.isCollided(env.plugin.manifestStore.get("e-b")!)).toBe(true);
  });
});
