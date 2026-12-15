import { describe, expect, it } from "vitest";
import {
  codeRanges,
  findCollisionGroups,
  findUrlOccurrences,
  guessTarget,
  memberNames,
  planMembers,
  type MemberEvidence,
} from "../src/collision-plan";
import { contentIdOf } from "../src/manifest";
import type { ManifestEntry } from "../src/types";

const KEY = "obsidian/2026/12/강의안_1.webp";
const URL = "https://pub.example/obsidian/2026/12/%EA%B0%95%EC%9D%98%EC%95%88_1.webp";

function entry(id: string, patch: Partial<ManifestEntry> = {}): ManifestEntry {
  return {
    id,
    localPath: `att/강의안-${id}.webp`,
    r2Key: KEY,
    url: URL,
    hash: `input-${id}`,
    size: 100,
    mime: "image/webp",
    createdAt: Number(id) * 10,
    uploadedAt: Number(id) * 10 + 1,
    status: "uploaded",
    sourceNote: "강의안.md",
    origin: "paste",
    eagleId: null,
    ...patch,
  };
}

describe("겹친 주소 묶음 찾기", () => {
  it("같은 키를 서로 다른 내용 항목이 같이 쓰면 묶음, 올린 순서로", () => {
    const groups = findCollisionGroups([entry("3"), entry("1"), entry("2"), entry("9", { r2Key: "other.webp" })], contentIdOf);
    expect(groups).toHaveLength(1);
    expect(groups[0].r2Key).toBe(KEY);
    expect(groups[0].entries.map((e) => e.id)).toEqual(["1", "2", "3"]);
    expect(groups[0].urls).toEqual([URL]);
  });

  it("같은 키라도 내용이 같으면(중복 기록) 겹침이 아니다", () => {
    const same = [entry("1", { hash: "h" }), entry("2", { hash: "h" })];
    expect(findCollisionGroups(same, contentIdOf)).toEqual([]);
  });

  it("업로드되지 않은 항목은 셈에 넣지 않는다", () => {
    expect(findCollisionGroups([entry("1"), entry("2", { status: "failed" })], contentIdOf)).toEqual([]);
  });
});

describe("항목별 할 일", () => {
  const group = findCollisionGroups([entry("1"), entry("2"), entry("3"), entry("4")], contentIdOf)[0];
  const ev = (localHash: string | null, localIsOriginal = true): MemberEvidence => ({ localHash, localIsOriginal });

  it("지금 주소의 내용과 같은 원본 = 주인, 나머지 원본 그대로 = 다시 올림, 원본 없음·바뀜 = 복구 불가", () => {
    const evidence = new Map([
      ["1", ev("a")],
      ["2", ev(null, false)],
      ["3", ev("c", false)],
      ["4", ev("d")],
    ]);
    const plans = planMembers(group, evidence, "d");
    expect(plans.map((p) => p.kind)).toEqual(["reupload", "unrecoverable", "unrecoverable", "owner"]);
  });

  it("주소를 읽지 못하면 주인을 정하지 않고 원본이 있는 항목은 모두 다시 올린다", () => {
    const evidence = new Map([
      ["1", ev("a")],
      ["2", ev("b")],
      ["3", ev("c")],
      ["4", ev("d")],
    ]);
    expect(planMembers(group, evidence, null).every((p) => p.kind === "reupload")).toBe(true);
  });

  it("로컬이 업로드 뒤 바뀌었어도 지금 주소의 내용과 같으면 주인 (이미 맞는 그림이 보인다)", () => {
    const evidence = new Map([["1", ev("x", false)]]);
    expect(planMembers(group, evidence, "x")[0].kind).toBe("owner");
  });
});

describe("노트 속 주소 찾기", () => {
  it("이미지 임베드의 URL 자리와 대체 텍스트, 줄 번호", () => {
    const text = `첫 줄\n![강의안-1](${URL})\n| 표 | ![강의안-2\\|300](${URL}) |`;
    const occ = findUrlOccurrences(text, [URL]);
    expect(occ).toHaveLength(2);
    expect(occ[0]).toMatchObject({ kind: "image", alt: "강의안-1", line: 2 });
    expect(text.slice(occ[0].start, occ[0].end)).toBe(URL);
    expect(occ[1]).toMatchObject({ kind: "image", alt: "강의안-2\\|300", line: 3 });
  });

  it("<URL>·제목 붙은 형태도 이미지로, URL 구간만 잡는다", () => {
    const text = `![a](<${URL}>) ![b](${URL} "제목")`;
    const occ = findUrlOccurrences(text, [URL]);
    expect(occ.map((o) => o.kind)).toEqual(["image", "image"]);
    for (const o of occ) expect(text.slice(o.start, o.end)).toBe(URL);
  });

  it("코드 블록·인라인 코드 안은 빼고, 일반 링크·HTML은 other", () => {
    const text = ["```", `![코드](${URL})`, "```", `\`${URL}\``, `[링크](${URL})`, `<img src="${URL}">`].join("\n");
    const occ = findUrlOccurrences(text, [URL]);
    expect(occ.map((o) => [o.kind, o.line])).toEqual([
      ["other", 5],
      ["other", 6],
    ]);
  });

  it("주소 뒤에 글자가 더 이어지면 다른 주소로 본다", () => {
    expect(findUrlOccurrences(`![x](${URL}?v=2) ${URL}x`, [URL])).toEqual([]);
  });

  it("코드 구간 계산 — 닫히지 않은 펜스는 끝까지", () => {
    const text = "a\n~~~\nb\n";
    expect(codeRanges(text)).toEqual([[2, text.length]]);
  });
});

describe("대체 텍스트로 보여 줄 그림 추정", () => {
  const members = [
    { entryId: "1", names: memberNames({ localPath: "att/강의안-1.webp", name: undefined }) },
    { entryId: "2", names: memberNames({ localPath: "att/강의안-2.webp", name: "강의안_1.webp" }) },
    { entryId: "3", names: memberNames({ localPath: "att/강의안-3.webp", name: "강의안_1.webp" }) },
  ];

  it("한 항목의 이름과 같으면 그 항목 (표시 폭·NFD 무시)", () => {
    expect(guessTarget("강의안-1", members)).toBe("1");
    expect(guessTarget("강의안-1|300", members)).toBe("1");
    expect(guessTarget("강의안-1\\|300", members)).toBe("1");
    expect(guessTarget("강의안-1".normalize("NFD"), members)).toBe("1");
  });

  it("여러 항목이 같은 이름이거나 맞는 이름이 없으면 null (그대로 둠)", () => {
    expect(guessTarget("강의안_1", members)).toBeNull();
    expect(guessTarget("다른 그림", members)).toBeNull();
    expect(guessTarget("", members)).toBeNull();
    expect(guessTarget(null, members)).toBeNull();
  });
});
