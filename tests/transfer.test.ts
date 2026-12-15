import { describe, expect, it } from "vitest";
import { TransferInput, classifyTransfer, extractEmbedTargets, imageExtFor, isImageOnlyHtml } from "../src/transfer";

const EXTS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];
const png = (name = "image.png") => ({ name, type: "image/png", size: 100 });
const input = (patch: Partial<TransferInput>): TransferInput => ({
  kind: "paste",
  files: [],
  plain: "",
  html: "",
  uriList: "",
  imageExtensions: EXTS,
  ...patch,
});

describe("classifyTransfer — 직접 처리할 입력 (T01, T04, T14, 1-13)", () => {
  it("스크린샷: 이미지 파일만 → 직접 처리", () => {
    expect(classifyTransfer(input({ files: [png()] }))).toEqual({ action: "handle", images: 1 });
  });

  it("브라우저 '이미지 복사': 그림 하나만 담은 HTML → 직접 처리", () => {
    const html = '<meta charset="utf-8"><img src="https://example.com/a.png" alt="">';
    expect(classifyTransfer(input({ files: [png()], html })).action).toBe("handle");
  });

  it("Finder 파일 복사: 파일 이름만 담은 텍스트 → 직접 처리", () => {
    expect(classifyTransfer(input({ files: [png("사진.png")], plain: "사진.png" })).action).toBe("handle");
    expect(classifyTransfer(input({ kind: "drop", files: [png("사진.png")], plain: "/Users/a/사진.png", uriList: "file:///Users/a/%EC%82%AC%EC%A7%84.png" })).action).toBe("handle");
  });

  it("Word·웹 페이지처럼 본문 HTML이 섞이면 기본 처리 (텍스트 유실 방지)", () => {
    const html = "<p>오늘 설교 요약</p><img src='x.png'>";
    expect(classifyTransfer(input({ files: [png()], html }))).toMatchObject({ action: "native-with-images" });
  });

  it("일반 텍스트가 섞이면 기본 처리 — 드롭도 같은 판정", () => {
    expect(classifyTransfer(input({ files: [png()], plain: "본문 글" })).action).toBe("native-with-images");
    expect(classifyTransfer(input({ kind: "drop", files: [png()], plain: "본문 글" })).action).toBe("native-with-images");
  });

  it("이미지 + PDF → 기본 처리 (PDF를 건드리지 않음)", () => {
    const r = classifyTransfer(input({ kind: "drop", files: [png(), { name: "주보.pdf", type: "application/pdf", size: 9 }] }));
    expect(r).toMatchObject({ action: "native-with-images", images: 1 });
  });

  it("URL 문자열만 → 관여 안 함 (임의로 내려받지 않음)", () => {
    expect(classifyTransfer(input({ plain: "https://example.com/a.png" }))).toEqual({ action: "ignore" });
  });

  it("알 수 없는 이미지 형식은 PNG로 둔갑시키지 않고 기본 처리", () => {
    const heicNoName = { name: "", type: "image/heic", size: 9 };
    expect(classifyTransfer(input({ files: [heicNoName] })).action).toBe("native-with-images");
    expect(imageExtFor({ name: "a.webp", type: "", size: 1 }, EXTS)).toBe("webp");
    expect(imageExtFor({ name: "a.heic", type: "image/heic", size: 1 }, EXTS)).toBeNull();
  });
});

describe("isImageOnlyHtml", () => {
  it("주석·meta·스타일은 본문이 아니다", () => {
    expect(isImageOnlyHtml("<!--StartFragment--><img src=a><!--EndFragment-->")).toBe(true);
    expect(isImageOnlyHtml("<style>p{}</style><img src=a>")).toBe(true);
  });
  it("글자가 하나라도 있거나 그림이 파일 수보다 많으면 아니다", () => {
    expect(isImageOnlyHtml("<img src=a> 설명")).toBe(false);
    expect(isImageOnlyHtml("<img src=a><img src=b>", 1)).toBe(false);
    expect(isImageOnlyHtml("<img src=a><img src=b>", 2)).toBe(true);
  });
});

describe("extractEmbedTargets — 감시용 넉넉한 목록", () => {
  it("위키링크·Markdown 임베드 대상", () => {
    expect(extractEmbedTargets("![[a.png|300]] ![b](<c d.png>) ![x](e%20f.png) [[note]]")).toEqual(["a.png", "c d.png", "e f.png"]);
  });
});
