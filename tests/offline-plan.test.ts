import { describe, expect, it } from "vitest";
import { SLOW_LOAD_MS, buildLocalLookup, canonicalUrl, isLocalResourceSrc, isSvgUrl, judgeImg } from "../src/offline-plan";
import { publicUrlFor } from "../src/filename";

const entry = (over: Partial<Parameters<typeof buildLocalLookup>[0][number]> = {}) => ({
  url: "https://img.example.com/obsidian/2026/12/a-abcd1234.webp",
  localPath: "첨부/a.webp",
  hash: "h1",
  createdAt: 1,
  ...over,
});

describe("canonicalUrl", () => {
  it("퍼센트 인코딩된 한글 주소와 글자 그대로의 주소를 같게 본다", () => {
    const encoded = publicUrlFor("https://img.example.com/", "obsidian/2026/12/설교 노트_1-abcd1234.webp");
    expect(encoded).toContain("%20");
    expect(canonicalUrl(encoded)).toBe("https://img.example.com/obsidian/2026/12/설교 노트_1-abcd1234.webp");
    expect(canonicalUrl("https://img.example.com/obsidian/2026/12/설교 노트_1-abcd1234.webp")).toBe(canonicalUrl(encoded));
  });

  it("한글 NFD·NFC를 같게 본다", () => {
    const nfc = "https://img.example.com/강의.png";
    expect(canonicalUrl(nfc.normalize("NFD"))).toBe(canonicalUrl(nfc));
  });

  it("쿼리·해시·호스트 대소문자는 무시한다", () => {
    expect(canonicalUrl("https://IMG.example.com/a.png?v=3#x")).toBe("https://img.example.com/a.png");
  });

  it("http(s)가 아니거나 주소가 아니면 null", () => {
    expect(canonicalUrl("app://abc/Users/x/a.png")).toBeNull();
    expect(canonicalUrl("capacitor://localhost/a.png")).toBeNull();
    expect(canonicalUrl("첨부/a.png")).toBeNull();
    expect(canonicalUrl("")).toBeNull();
    expect(canonicalUrl(null)).toBeNull();
  });

  it("깨진 퍼센트 인코딩도 던지지 않는다", () => {
    expect(canonicalUrl("https://img.example.com/a%ZZ.png")).toBe("https://img.example.com/a%ZZ.png");
  });
});

describe("buildLocalLookup", () => {
  it("주소로 볼트 사본 경로를 찾는다", () => {
    const map = buildLocalLookup([entry()]);
    expect(map.get(canonicalUrl(entry().url)!)).toEqual(["첨부/a.webp"]);
  });

  it("사본이 없는 기록뿐이면 빈 배열", () => {
    const map = buildLocalLookup([entry({ localPath: null })]);
    expect(map.get(canonicalUrl(entry().url)!)).toEqual([]);
  });

  it("같은 주소를 서로 다른 내용이 같이 쓰면 고르지 않는다 (겹친 주소)", () => {
    const map = buildLocalLookup([entry({ hash: "h1" }), entry({ hash: "h2", localPath: "첨부/b.webp" })]);
    expect(map.get(canonicalUrl(entry().url)!)).toBeNull();
  });

  it("저장 바이트 해시가 있으면 그것으로 같은 내용인지 본다", () => {
    const same = buildLocalLookup([
      entry({ hash: "in1", storedHash: "s", createdAt: 1 }),
      entry({ hash: "in2", storedHash: "s", localPath: "첨부/새.webp", createdAt: 5 }),
    ]);
    expect(same.get(canonicalUrl(entry().url)!)).toEqual(["첨부/새.webp", "첨부/a.webp"]);
  });

  it("같은 내용의 기록이 여럿이면 최신 기록의 사본을 먼저, 같은 경로는 한 번만", () => {
    const map = buildLocalLookup([
      entry({ createdAt: 1 }),
      entry({ createdAt: 9, localPath: "다른 폴더/a.webp" }),
      entry({ createdAt: 5 }),
    ]);
    expect(map.get(canonicalUrl(entry().url)!)).toEqual(["다른 폴더/a.webp", "첨부/a.webp"]);
  });

  it("주소가 없는 기록은 건너뛴다", () => {
    expect(buildLocalLookup([entry({ url: "" })]).size).toBe(0);
  });
});

describe("judgeImg", () => {
  const base = { complete: false, naturalWidth: 0, pendingForMs: 0, isSvg: false, lazy: false };

  it("잘 뜬 그림은 그대로 둔다", () => {
    expect(judgeImg({ ...base, complete: true, naturalWidth: 640 })).toBe("ok");
  });

  it("불러오기가 끝났는데 그림이 없으면 바꾼다", () => {
    expect(judgeImg({ ...base, complete: true })).toBe("swap");
  });

  it("크기 없는 SVG는 깨진 것으로 보지 않는다", () => {
    expect(judgeImg({ ...base, complete: true, isSvg: true })).toBe("ok");
  });

  it("불러오는 중이면 제한 시간까지 기다리고, 넘으면 바꾼다", () => {
    expect(judgeImg({ ...base, pendingForMs: SLOW_LOAD_MS - 1 })).toBe("wait");
    expect(judgeImg({ ...base, pendingForMs: SLOW_LOAD_MS })).toBe("swap");
  });

  it("일부러 늦게 불러오는 그림은 오래 걸려도 바꾸지 않는다", () => {
    expect(judgeImg({ ...base, lazy: true, pendingForMs: SLOW_LOAD_MS * 10 })).toBe("ok");
  });
});

describe("isSvgUrl", () => {
  it("경로가 .svg로 끝나는지만 본다", () => {
    expect(isSvgUrl("https://img.example.com/a.SVG?x=1")).toBe(true);
    expect(isSvgUrl("https://img.example.com/a.svg.png")).toBe(false);
  });
});

describe("isLocalResourceSrc", () => {
  it("볼트 파일 주소는 볼트 쪽으로 본다 (데스크톱·모바일)", () => {
    expect(isLocalResourceSrc("app://abc123/Users/x/vault/a.png?1700")).toBe(true);
    expect(isLocalResourceSrc("capacitor://localhost/_capacitor_file_/a.png")).toBe(true);
    expect(isLocalResourceSrc("http://localhost/_capacitor_file_/a.png")).toBe(true);
    expect(isLocalResourceSrc("https://localhost:8080/a.png")).toBe(true);
  });

  it("공개 주소는 아니다", () => {
    expect(isLocalResourceSrc("https://img.example.com/a.png")).toBe(false);
    expect(isLocalResourceSrc("http://127.0.0.1:48732/ok.png")).toBe(false);
    expect(isLocalResourceSrc("https://localhost.example.com/a.png")).toBe(false);
  });

  it("src가 없으면 아니다", () => {
    expect(isLocalResourceSrc(null)).toBe(false);
    expect(isLocalResourceSrc("")).toBe(false);
  });
});
