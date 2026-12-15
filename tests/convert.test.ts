import { describe, expect, it } from "vitest";
import {
  applyPositionedReplacements,
  applyReplacements,
  buildConvertPlan,
  fingerprint,
  formatBytes,
  markdownImageText,
  markdownImageTitle,
  summarizeByImage,
} from "../src/convert";

describe("buildConvertPlan", () => {
  it("노트별 그룹핑과 이미지 중복 제거", () => {
    const plan = buildConvertPlan([
      { notePath: "a.md", original: "![[img1.png]]", imagePath: "attach/img1.png" },
      { notePath: "a.md", original: "![[img2.png]]", imagePath: "attach/img2.png" },
      { notePath: "b.md", original: "![[img1.png]]", imagePath: "attach/img1.png" },
    ]);
    expect(plan.byNote.size).toBe(2);
    expect(plan.byNote.get("a.md")).toHaveLength(2);
    expect(plan.imagePaths.sort()).toEqual(["attach/img1.png", "attach/img2.png"]);
    expect(plan.totalEmbeds).toBe(3);
  });
});

describe("applyReplacements", () => {
  it("여러 임베드 치환 + 개수 집계", () => {
    const content = "앞 ![[img1.png]] 중간 ![[img2.png]] 끝";
    const result = applyReplacements(content, [
      { original: "![[img1.png]]", replacement: "![img1](https://x/img1.png)" },
      { original: "![[img2.png]]", replacement: "![img2](https://x/img2.png)" },
    ]);
    expect(result.content).toBe("앞 ![img1](https://x/img1.png) 중간 ![img2](https://x/img2.png) 끝");
    expect(result.count).toBe(2);
  });

  it("같은 임베드가 여러 번 등장해도 전부 치환", () => {
    const content = "![[a.png]] 본문 ![[a.png]]";
    const result = applyReplacements(content, [{ original: "![[a.png]]", replacement: "X" }]);
    expect(result.content).toBe("X 본문 X");
    expect(result.count).toBe(2);
  });

  it("마크다운 스타일 임베드 원문도 문자열 그대로 치환", () => {
    const content = "본문 ![alt](attach/some%20image.png) 끝";
    const result = applyReplacements(content, [
      { original: "![alt](attach/some%20image.png)", replacement: "![alt](https://x/y.png)" },
    ]);
    expect(result.content).toBe("본문 ![alt](https://x/y.png) 끝");
  });

  it("없는 original·동일 치환은 건너뜀", () => {
    const result = applyReplacements("본문", [
      { original: "![[none.png]]", replacement: "X" },
      { original: "본", replacement: "본" },
    ]);
    expect(result.content).toBe("본문");
    expect(result.count).toBe(0);
  });
});

describe("applyPositionedReplacements — 정확한 위치만", () => {
  const text = "앞 ![[a.png]]\n```\n![[a.png]]\n```\n끝 ![[a.png|300]]";
  const first = text.indexOf("![[a.png]]");
  const last = text.lastIndexOf("![[a.png|300]]");

  it("코드 블록 안 같은 문자열은 그대로 두고 지정한 위치만 바꾼다", () => {
    const r = applyPositionedReplacements(text, [
      { start: first, end: first + 10, original: "![[a.png]]", replacement: "X" },
      { start: last, end: last + 14, original: "![[a.png|300]]", replacement: "Y" },
    ]);
    expect(r.content).toBe("앞 X\n```\n![[a.png]]\n```\n끝 Y");
    expect(r.count).toBe(2);
    expect(r.skipped).toHaveLength(0);
  });

  it("위치의 원문이 다르면(노트가 바뀜) 건드리지 않고 skipped로", () => {
    const r = applyPositionedReplacements(text, [{ start: first + 1, end: first + 11, original: "![[a.png]]", replacement: "X" }]);
    expect(r.content).toBe(text);
    expect(r.skipped).toHaveLength(1);
  });

  it("겹치는 범위는 하나만", () => {
    const r = applyPositionedReplacements("abcdef", [
      { start: 1, end: 4, original: "bcd", replacement: "X" },
      { start: 2, end: 5, original: "cde", replacement: "Y" },
    ]);
    expect(r.count).toBe(1);
    expect(r.skipped).toHaveLength(1);
  });
});

describe("fingerprint · summarizeByImage", () => {
  it("본문이 한 글자만 달라도 지문이 다르다", () => {
    expect(fingerprint("![[a.png]]")).toBe(fingerprint("![[a.png]]"));
    expect(fingerprint("![[a.png]]")).not.toBe(fingerprint("    ![[a.png]]"));
    expect(fingerprint("a")).not.toBe(fingerprint("b"));
  });

  it("이미지별 노트 수·참조 수", () => {
    const s = summarizeByImage([
      { notePath: "a.md", original: "x", imagePath: "m.png" },
      { notePath: "b.md", original: "x", imagePath: "m.png" },
      { notePath: "b.md", original: "y", imagePath: "m.png" },
    ]);
    expect(s.get("m.png")?.notes.size).toBe(2);
    expect(s.get("m.png")?.refs).toBe(3);
  });
});

describe("markdownImageText / formatBytes", () => {
  it("stem을 alt로 사용", () => {
    expect(markdownImageText("img-20260710.png", "https://x/a.png")).toBe("![img-20260710](https://x/a.png)");
  });

  it("표시 폭은 이름과 함께 보존 — ![[img|300]] → ![img|300](url) (0.3.0, 0.2.x는 ![300](url))", () => {
    expect(markdownImageText("img.png", "https://x/a.png", "300")).toBe("![img|300](https://x/a.png)");
    expect(markdownImageText("지도.png", "https://x/a.png", "740x400")).toBe("![지도|740x400](https://x/a.png)");
  });

  it("캡션·캡션+폭 보존, 대괄호 이스케이프", () => {
    expect(markdownImageText("img.png", "u", "예루살렘 지도")).toBe("![예루살렘 지도](u)");
    expect(markdownImageText("img.png", "u", "캡션|300")).toBe("![캡션|300](u)");
    expect(markdownImageText("img [1].png", "u")).toBe("![img \\[1\\]](u)");
  });

  it("표 안에서는 세로줄을 \\|로", () => {
    expect(markdownImageText("지도.png", "u", "740", { inTable: true })).toBe("![지도\\|740](u)");
    expect(markdownImageText("지도.png", "u", "캡션\\|300", { inTable: true })).toBe("![캡션\\|300](u)");
  });

  it("Markdown 이미지 제목 보존", () => {
    expect(markdownImageTitle('![a](b.png "제목")')).toBe("제목");
    expect(markdownImageTitle("![a](b.png)")).toBeUndefined();
    expect(markdownImageText("b.png", "u", "a", { title: "제목" })).toBe('![a](u "제목")');
  });

  it("바이트 표기", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(2048)).toBe("2.0 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
  });
});
