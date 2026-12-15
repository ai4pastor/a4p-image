import { describe, expect, it } from "vitest";
import { bytes, makeEnv } from "./helpers/fake-app";
import { buildImageRows, executeRegister, scanNotes } from "../src/convert-modal";
import { fingerprint } from "../src/convert";
import type { TFile } from "obsidian";

/** 제안서 7절의 성경 지도 회귀 사례 — 지도 3개, 노트 11개 (4 + 2 + 5) */
async function bibleMaps() {
  const env = await makeEnv({ settings: (s) => (s.naming.protectPrefixes = []) });
  env.vault.externalWrite("연구/지도/성경지도 예루살렘과 주변 성읍.png", bytes("jerusalem", 300));
  env.vault.externalWrite("연구/지도/성경지도_나사렛에서 가버나움으로.png", bytes("nazareth", 300));
  env.vault.externalWrite("연구/지도/성경지도_블레셋의 다섯 성읍.png", bytes("philistia", 300));
  const groups: Array<[string, string[]]> = [
    ["성경지도 예루살렘과 주변 성읍.png", ["예루살렘", "여리고", "베들레헴", "헤브론"]],
    ["성경지도_나사렛에서 가버나움으로.png", ["나사렛", "가버나움"]],
    ["성경지도_블레셋의 다섯 성읍.png", ["가드", "아스돗", "에그론", "가사", "아스글론"]],
  ];
  const notes: TFile[] = [];
  for (const [map, places] of groups) {
    for (const place of places) {
      notes.push(await env.vault.create(`지리/${place}.md`, `# ${place}\n\n![[${map}|740]]\n\n설명\n`));
    }
  }
  return { env, notes };
}

async function hashes(env: Awaited<ReturnType<typeof makeEnv>>, notes: TFile[]) {
  return notes.map((n) => fingerprint(env.vault.text(n.path)));
}

describe("성경 지도 회귀 (T10)", () => {
  it("노트 11개 → 고유 이미지 3개·참조 11개, 링크 유지 등록은 업로드 3·본문 변경 0, 다시 해도 업로드 0", async () => {
    const { env, notes } = await bibleMaps();
    const snaps = await scanNotes(env.plugin, notes);
    const rows = buildImageRows(env.plugin, snaps);
    expect(snaps).toHaveLength(11);
    expect(rows).toHaveLength(3);
    expect(rows.reduce((s, r) => s + r.refs, 0)).toBe(11);

    const before = await hashes(env, notes);
    const r1 = await executeRegister(env.plugin, snaps, rows, "keep-local", new Set());
    expect(r1.uploaded).toBe(3);
    expect(env.r2.puts).toHaveLength(3);
    expect(await hashes(env, notes)).toEqual(before);

    const snaps2 = await scanNotes(env.plugin, notes);
    const r2 = await executeRegister(env.plugin, snaps2, buildImageRows(env.plugin, snaps2), "keep-local", new Set());
    expect(r2.uploaded).toBe(0);
    expect(r2.reused).toBe(3);
    expect(env.r2.puts).toHaveLength(3);
  });

  it("한 노트만 URL로 바꾸면 나머지 10개 노트의 본문은 그대로, 표시 폭 |740 보존", async () => {
    const { env, notes } = await bibleMaps();
    const snaps = await scanNotes(env.plugin, notes);
    const before = await hashes(env, notes);
    const target = notes[0]; // 예루살렘
    await executeRegister(env.plugin, snaps, buildImageRows(env.plugin, snaps), "url", new Set([target.path]));
    const after = await hashes(env, notes);
    expect(after.filter((h, i) => h !== before[i])).toHaveLength(1);
    expect(env.vault.text(target.path)).toMatch(/!\[성경지도 예루살렘과 주변 성읍\|740\]\(https:\/\/mock-r2\.invalid\/[^)]+\)/);
  });

  it("보호 이름이면 등록 창에서 기본으로 꺼져 있다 (로컬 유지)", async () => {
    const { env, notes } = await bibleMaps();
    env.plugin.settings.naming.protectPrefixes = ["성경지도 ", "성경지도_"];
    const rows = buildImageRows(env.plugin, await scanNotes(env.plugin, notes));
    expect(rows.every((r) => !r.checked && r.protect)).toBe(true);
  });

  it("로컬 유지 A + URL 승인 B + 업로드 실패 → 재시도 뒤에도 A는 그대로 (T15)", async () => {
    const { env, notes } = await bibleMaps();
    const [a, b] = [notes[0], notes[1]]; // 같은 지도를 쓰는 두 노트
    const snaps = await scanNotes(env.plugin, [a, b]);
    env.r2.failNext = 1;
    const r = await executeRegister(env.plugin, snaps, buildImageRows(env.plugin, snaps), "url", new Set([b.path]));
    expect(r.failures).toHaveLength(1);
    expect(r.deferredLinks).toBe(1);
    const beforeA = env.vault.text(a.path);
    const retry = await env.plugin.uploader.retryPending();
    expect(retry.links.applied).toBe(1);
    expect(env.vault.text(a.path)).toBe(beforeA);
    expect(env.vault.text(b.path)).toContain("](https://mock-r2.invalid/");
  });
});

describe("정확한 위치만 바꾼다 (T25)", () => {
  it("표 안 폭·캡션·코드 블록 — 승인한 임베드만, 표 안은 \\|", async () => {
    const env = await makeEnv();
    env.vault.externalWrite("img/지도.png", bytes("m"));
    const body = [
      "| 지도 | 설명 |",
      "| --- | --- |",
      "| ![[지도.png\\|300]] | 예루살렘 |",
      "",
      "![[지도.png|예루살렘 지도]]",
      "",
      "```",
      "![[지도.png]]",
      "```",
    ].join("\n");
    const note = await env.vault.create("표.md", body);
    const snaps = await scanNotes(env.plugin, [note]);
    expect(snaps[0].embeds).toHaveLength(2); // 코드 블록 안은 임베드가 아님
    await executeRegister(env.plugin, snaps, buildImageRows(env.plugin, snaps), "url", new Set([note.path]));
    const out = env.vault.text("표.md").split("\n");
    expect(out[2]).toMatch(/^\| !\[지도\\\|300\]\(https:\/\/mock-r2\.invalid\/[^)]+\) \| 예루살렘 \|$/);
    expect(out[4]).toMatch(/^!\[예루살렘 지도\]\(https:\/\/mock-r2\.invalid\/[^)]+\)$/);
    expect(out[7]).toBe("![[지도.png]]");
  });

  it("미리 본 뒤 노트가 바뀌면 그 노트는 건너뛴다 (오래된 캐시·들여쓰기 코드 블록)", async () => {
    const env = await makeEnv();
    env.vault.externalWrite("img/지도.png", bytes("m"));
    const note = await env.vault.create("n.md", "![[지도.png]]");
    const snaps = await scanNotes(env.plugin, [note]);
    await env.vault.modify(note, "    ![[지도.png]]");
    const r = await executeRegister(env.plugin, snaps, buildImageRows(env.plugin, snaps), "url", new Set([note.path]));
    expect(r.skippedNotes).toHaveLength(1);
    expect(env.vault.text("n.md")).toBe("    ![[지도.png]]");
  });

  it("열린 노트에 저장 안 된 편집이 있으면 건드리지 않는다", async () => {
    const env = await makeEnv();
    env.vault.externalWrite("img/지도.png", bytes("m"));
    const note = await env.vault.create("n.md", "![[지도.png]]");
    const view = env.workspace.open("n.md");
    view.editor.setValue("![[지도.png]] 저장 안 한 글");
    const snaps = await scanNotes(env.plugin, [note]);
    const r = await executeRegister(env.plugin, snaps, buildImageRows(env.plugin, snaps), "url", new Set([note.path]));
    expect(r.skippedNotes).toHaveLength(1);
    expect(view.editor.getValue()).toBe("![[지도.png]] 저장 안 한 글");
  });

  it("열린 노트가 디스크와 같으면 에디터로 한 번에 바꾼다", async () => {
    const env = await makeEnv();
    env.vault.externalWrite("img/지도.png", bytes("m"));
    const note = await env.vault.create("n.md", "가 ![[지도.png]] 나");
    const view = env.workspace.open("n.md");
    const snaps = await scanNotes(env.plugin, [note]);
    await executeRegister(env.plugin, snaps, buildImageRows(env.plugin, snaps), "url", new Set([note.path]));
    expect(view.editor.getValue()).toMatch(/^가 !\[지도\]\(https:\/\/mock-r2\.invalid\/[^)]+\) 나$/);
  });
});
