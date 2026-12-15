import { describe, expect, it } from "vitest";
import { bytes, makeEnv, FakeView } from "./helpers/fake-app";
import type { InsertItem } from "../src/insert-batch";
import { replaceMarker } from "../src/note-edit";
import type { Editor, TFile } from "obsidian";

const PNG = "image/png";

function items(...seeds: string[]): InsertItem[] {
  return seeds.map((seed) => ({
    displayName: `${seed}.png`,
    origin: "paste" as const,
    load: async () => ({ buf: bytes(seed), name: "image.png", mime: PNG }),
  }));
}

function ctx(view: FakeView, sourceNote: TFile | null, localOnly = false) {
  return {
    editor: view.editor as unknown as Editor,
    sourceNote,
    editorShowsNote: () => (view.file?.path ?? null) === (sourceNote?.path ?? null),
    localOnly,
  };
}

const IMG = /!\[[^\]]+\]\(https:\/\/mock-r2\.invalid\/[^)]+\)/g;

describe("여러 장 붙여넣기 (T02)", () => {
  it("세 장을 넣고 곧바로 다른 노트로 옮겨도 원래 노트에 원래 순서로, 옮긴 노트는 그대로", async () => {
    const env = await makeEnv();
    const A = await env.vault.create("A.md", "앞\n");
    await env.vault.create("B.md", "B 본문");
    const view = env.workspace.open("A.md");
    const run = env.plugin.inserter.run(ctx(view, A), items("one", "two", "three"));
    // 표식은 첫 업로드를 기다리기 전에 이미 들어가 있다
    expect(view.editor.getValue().match(/a4pimg:\/\//g)).toHaveLength(3);
    await env.workspace.navigate(view, "B.md");
    await run;
    const a = env.vault.text("A.md");
    const urls = a.match(IMG) ?? [];
    expect(urls).toHaveLength(3);
    expect(urls.map((u) => u.match(/!\[(.+?)\]/)?.[1])).toEqual(["A_1", "A_2", "A_3"]);
    expect(a).not.toContain("a4pimg://");
    expect(env.vault.text("B.md")).toBe("B 본문");
    expect(view.editor.getValue()).toBe("B 본문");
  });
});

describe("업로드 중 사용자 동작 (T03, T17, T18)", () => {
  it("커서를 옮기고 앞에 글을 써도 표식 자리만 바뀐다", async () => {
    const env = await makeEnv();
    const A = await env.vault.create("A.md", "");
    const view = env.workspace.open("A.md");
    const run = env.plugin.inserter.run(ctx(view, A), items("x"));
    view.editor.select(0, 0);
    view.editor.replaceSelection("새 글 ");
    await run;
    expect(view.editor.getValue()).toMatch(/^새 글 !\[A_1\]\(https:\/\/mock-r2\.invalid\/.+\)$/);
  });

  it("저장된 표식을 에디터에서만 지우면(저장 전) 디스크에서 되살리지 않는다 (T17)", async () => {
    const env = await makeEnv();
    const A = await env.vault.create("A.md", "");
    const view = env.workspace.open("A.md");
    const run = env.plugin.inserter.run(ctx(view, A), items("one", "two"));
    await env.workspace.save(view); // 표식이 든 본문이 디스크에 저장됨
    const v = view.editor.getValue();
    const firstMarker = v.split("\n")[0];
    view.editor.setValue(v.replace(firstMarker, "")); // 첫 표식만 지움 (저장 안 함)
    await run;
    expect(env.vault.text("A.md")).toContain(firstMarker); // 디스크는 건드리지 않음
    expect((view.editor.getValue().match(IMG) ?? []).length).toBe(1);
    expect(view.editor.getValue()).not.toContain("a4pimg://");
  });

  it("업로드 중 노트를 닫으면 저장된 파일에서 표식 하나만 바꾼다", async () => {
    const env = await makeEnv();
    const A = await env.vault.create("A.md", "");
    const view = env.workspace.open("A.md");
    const run = env.plugin.inserter.run(ctx(view, A), items("x"));
    await env.workspace.close(view);
    await run;
    expect(env.vault.text("A.md")).toMatch(/^!\[A_1\]\(https:\/\/mock-r2\.invalid\/.+\)$/);
  });

  it("사용자가 표식을 복제하면 어느 쪽인지 모호해 바꾸지 않는다 (T18)", async () => {
    const env = await makeEnv();
    const A = await env.vault.create("A.md", "");
    const view = env.workspace.open("A.md");
    const run = env.plugin.inserter.run(ctx(view, A), items("x"));
    const marker = view.editor.getValue();
    view.editor.setValue(`${marker}\n${marker}`);
    await run;
    expect(view.editor.getValue()).toBe(`${marker}\n${marker}`);
    expect(env.plugin.manifestStore.all()).toHaveLength(1); // 이미지는 저장·업로드됨 (갤러리에 있음)
  });

  it("분할 창(같은 노트 두 창)에서도 한 번만 바뀐다 (T18)", async () => {
    const env = await makeEnv();
    const A = await env.vault.create("A.md", "");
    const left = env.workspace.open("A.md");
    const run = env.plugin.inserter.run(ctx(left, A), items("x"));
    const right = env.workspace.open("A.md");
    right.editor.setValue(left.editor.getValue()); // 옵시디언처럼 두 창 본문이 같음
    await run;
    const all = left.editor.getValue() + right.editor.getValue();
    expect((all.match(IMG) ?? []).length).toBe(1);
  });
});

describe("실패와 복구 (T05, T27)", () => {
  it("업로드 실패 → 로컬 링크를 넣고, 재시도가 성공하면 그 노트의 그 링크만 URL로", async () => {
    const env = await makeEnv();
    const A = await env.vault.create("A.md", "");
    await env.vault.create("Other.md", "![[A_1.png]]"); // 다른 노트가 나중에 같은 로컬 파일을 써도
    const view = env.workspace.open("A.md");
    env.r2.failNext = 1;
    await env.plugin.inserter.run(ctx(view, A), items("x"));
    expect(view.editor.getValue()).toBe("![[A_1.png]]");
    await env.workspace.save(view);
    const r = await env.plugin.uploader.retryPending();
    expect(r.links.applied).toBe(1);
    expect(view.editor.getValue()).toMatch(/^!\[A_1\]\(https:\/\/mock-r2\.invalid\/.+\)$/);
    expect(env.vault.text("Other.md")).toBe("![[A_1.png]]"); // 승인 범위 밖은 그대로
  });

  it("로컬·클라우드 모두 실패 → 바이트를 보관하고 위치 표시, 선택 글은 되살린다. 클립보드가 바뀌어도 복구 가능 (T27)", async () => {
    const env = await makeEnv();
    const A = await env.vault.create("A.md", "고를 글");
    const view = env.workspace.open("A.md");
    view.editor.select(0, 5); // "고를 글" 선택 후 붙여넣기
    env.vault.createFailure = new Error("디스크 꽉 참");
    await env.plugin.inserter.run(ctx(view, A), items("shot"));
    const rec = env.plugin.recovery.list();
    expect(rec).toHaveLength(1);
    expect(view.editor.getValue()).toBe(`고를 글${rec[0].marker}`);
    // 복구 창의 '다시 시도'와 같은 처리
    const o = await env.plugin.uploader.process(rec[0].buf, { name: rec[0].name, mime: rec[0].mime, sourceNotePath: rec[0].notePath, origin: "paste" });
    const text = await env.plugin.inserter.textForOutcome(o, rec[0].notePath);
    const res = await replaceMarker(env.plugin.app, rec[0].notePath, rec[0].marker as string, text);
    expect(res).toBe("editor");
    expect(view.editor.getValue()).toMatch(/^고를 글!\[A_1\]\(https:\/\/mock-r2\.invalid\/.+\)$/);
  });

  it("R2 미설정 + 직접 처리 → 로컬 링크 (사용자 링크 형식)", async () => {
    const env = await makeEnv();
    const A = await env.vault.create("A.md", "");
    const view = env.workspace.open("A.md");
    await env.plugin.inserter.run(ctx(view, A, true), items("x"));
    expect(view.editor.getValue()).toBe("![[A_1.png]]");
    expect(env.r2.puts).toHaveLength(0);
  });
});
