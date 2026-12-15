import { describe, expect, it } from "vitest";
import {
  DEFAULT_NAMING_RULES,
  NameReservations,
  NamingRuleSettings,
  cleanDelimiter,
  decideImageName,
  describeRule,
  matchProtected,
  matchProtectedName,
  matchesPasteRule,
  nextNumberedName,
  numberOf,
  protectionForIncoming,
  renderTemplate,
  validateTemplate,
} from "../src/naming";

const rules = (patch: Partial<NamingRuleSettings> = {}): NamingRuleSettings => ({
  scheme: "note",
  ...DEFAULT_NAMING_RULES,
  ...patch,
});
const now = new Date(2026, 11, 15, 14, 30, 22);
const fixed = () => "k3x9";
const paste = (notePath: string | null, taken: string[], patch: Partial<NamingRuleSettings> = {}, originalName = "image.png", ext = "webp") =>
  decideImageName({ kind: "paste", originalName, ext, notePath, taken, now, rand: fixed }, rules(patch));

describe("붙여넣기 이름 — 0.2.0 기본값 그대로 (T01)", () => {
  it("스크린샷과 원본 이름 있는 파일 모두 노트 제목 규칙", () => {
    expect(paste("설교/요한복음 강해.md", []).name).toBe("요한복음 강해_1.webp");
    expect(paste("설교/요한복음 강해.md", [], {}, "사진 원본.jpg", "jpg").name).toBe("요한복음 강해_1.jpg");
  });

  it("기존 파일·확장자가 달라도 최대 번호 + 1", () => {
    expect(paste("a/옵시디언.md", ["옵시디언_1.png", "옵시디언_3.jpg", "다른노트_9.png", "옵시디언_노트.png"]).name).toBe("옵시디언_4.webp");
  });

  it("0.2.0처럼 번호 뒤 첫 점까지만 본다 — 기록_1.원본.png도 1번", () => {
    expect(paste("기록.md", ["기록_1.원본.png"]).name).toBe("기록_2.webp");
  });

  it(".md·.pdf는 번호를 차지하지 않는다 (루트 첨부)", () => {
    expect(paste("노트.md", ["노트.md", "노트_7.pdf"]).name).toBe("노트_1.webp");
    expect(paste("노트.md", ["노트.md"], { numberFirst: false }).name).toBe("노트.webp");
  });

  it("대상 노트를 모르면 시간 기반 + 이유", () => {
    const d = paste(null, []);
    expect(d.name).toBe("img-20261215-143022-k3x9.webp");
    expect(d.rule).toBe("fallback-timestamp");
    expect(d.reason).toContain("노트를 확정할 수 없어");
  });

  it("타임스탬프 방식", () => {
    expect(paste("a.md", [], { scheme: "timestamp" }).name).toBe("img-20261215-143022-k3x9.webp");
  });
});

describe("Paste image rename 호환 규칙", () => {
  it("구분자 - , 첫 파일부터 번호 → 노트-1, 노트-2", () => {
    const taken: string[] = [];
    const a = paste("강의안.md", taken, { delimiter: "-" }).name;
    taken.push(a);
    const b = paste("강의안.md", taken, { delimiter: "-" }).name;
    expect([a, b]).toEqual(["강의안-1.webp", "강의안-2.webp"]);
  });

  it("앞 번호", () => {
    expect(paste("강의안.md", ["1_강의안.png"], { numberAtStart: true }).name).toBe("2_강의안.webp");
  });

  it("첫 이미지 번호 없음 → 노트.webp, 노트_1.webp", () => {
    expect(paste("노트.md", [], { numberFirst: false }).name).toBe("노트.webp");
    expect(paste("노트.md", ["노트.webp"], { numberFirst: false }).name).toBe("노트_1.webp");
  });

  it("템플릿 — 노트 제목의 $& $$도 그대로 (2-1)", () => {
    expect(renderTemplate("{{fileName}} 그림", { fileName: "$& 노트" })).toBe("$& 노트 그림");
    expect(paste("$$.md", []).name).toBe("$$_1.webp");
    expect(paste("$&.md", []).name).toBe("$&_1.webp");
  });

  it("템플릿 검증 — 지원하지 않는 변수·경로 문자는 거부", () => {
    expect(validateTemplate("{{fileName}}").ok).toBe(true);
    expect(validateTemplate("그림 {{fileName}}").ok).toBe(true);
    expect(validateTemplate("{{imageNameKey}}").ok).toBe(false);
    expect(validateTemplate("{{DATE:YYYY}}-{{fileName}}").error).toContain("{{DATE:YYYY}}");
    expect(validateTemplate("a/{{fileName}}").ok).toBe(false);
    expect(validateTemplate("{{fileName").ok).toBe(false);
    expect(validateTemplate(null).ok).toBe(false);
  });

  it("잘못 저장된 템플릿은 실행하지 않고 기본값으로", () => {
    expect(paste("노트.md", [], { template: "{{imageNameKey}}" }).name).toBe("노트_1.webp");
  });
});

describe("이름 정규화·경계 (T08, T28)", () => {
  it("자모 분리형·대소문자 차이도 같은 이름으로 보고 번호를 잇는다", () => {
    expect(paste("설교.md", ["설교_1.webp".normalize("NFD"), "설교_2.WEBP"]).name).toBe("설교_3.webp");
  });

  it("괄호·점·대괄호·이모지 제목", () => {
    expect(paste("칭의 (2).md", ["칭의 (2)_1.png"]).name).toBe("칭의 (2)_2.webp");
    expect(paste("v1.2 notes.md", []).name).toBe("v1.2 notes_1.webp");
    expect(paste("[[강의]] #3.md", []).name).toBe("-강의- -3_1.webp");
    expect(paste("기도 🙏.md", []).name).toBe("기도 🙏_1.webp");
  });

  it("제목 '---'도 0.2.0처럼 그대로 쓴다 (빈 이름만 대체)", () => {
    expect(paste("---.md", []).name).toBe("---_1.webp");
    expect(paste("???.md", []).name).toBe("-_1.webp");
  });

  it("구분자 — 이모지를 반으로 자르지 않고 금지 문자는 뺀다", () => {
    expect(cleanDelimiter("😃😃")).toBe("😃😃");
    expect(cleanDelimiter("😃😃😃😃")).toBe("😃😃😃");
    expect(cleanDelimiter("/|_")).toBe("_");
  });

  it("엄청 큰 번호 파일이 있어도 끝없이 돌지 않는다", () => {
    expect(numberOf("설교_9007199254740992.webp", "설교", rules())).toBeNull();
    expect(paste("설교.md", ["설교_9007199254740992.webp"]).name).toBe("설교_1.webp");
  });

  it("이름 예약에 있는 번호도 건너뛴다", () => {
    expect(nextNumberedName("노트", "webp", ["노트_1.webp", "노트_2.webp"], rules())).toBe("노트_3.webp");
  });
});

describe("보호 대상 (1-9, 2-2)", () => {
  const protect = { protectPrefixes: ["성경지도 ", "성경계보_"], protectFolders: ["연구/지도"] };

  it("접두어 끝 공백도 글자로 본다 — '성경지도 '는 '성경지도자'를 보호하지 않는다", () => {
    expect(matchProtectedName("성경지도 예루살렘.png", protect.protectPrefixes)).not.toBeNull();
    expect(matchProtectedName("성경지도자.png", protect.protectPrefixes)).toBeNull();
    expect(matchProtectedName("성경계보_아브라함.png".normalize("NFD"), protect.protectPrefixes)).not.toBeNull();
  });

  it("보호 폴더와 그 아래", () => {
    expect(matchProtected("연구/지도/예루살렘.png", protect)?.reason).toBe("folder");
    expect(matchProtected("연구/지도/하위/a.png", protect)?.reason).toBe("folder");
    expect(matchProtected("연구/지도2/a.png", protect)).toBeNull();
  });

  it("들어오는 입력 — 원본 이름 접두어 또는 저장될 폴더", () => {
    expect(protectionForIncoming("성경지도 가나안.png", "첨부", protect)?.reason).toBe("prefix");
    expect(protectionForIncoming("image.png", "연구/지도", protect)?.reason).toBe("folder");
    expect(protectionForIncoming("image.png", "첨부", protect)).toBeNull();
  });

  it("보호 이름 붙여넣기 — 원본 이름 그대로, 같은 이름이 있으면 번호와 충돌 표시", () => {
    const d = paste("강의안.md", [], protect, "성경지도 예루살렘.png", "png");
    expect(d.name).toBe("성경지도 예루살렘.png");
    expect(d.rule).toBe("protected");
    const c = paste("강의안.md", ["성경지도 예루살렘.png"], protect, "성경지도 예루살렘.png", "png");
    expect(c.name).toBe("성경지도 예루살렘_1.png");
    expect(c.conflict).toBe(true);
  });

  it("보호 폴더로 들어가는 입력은 keepOriginal로 이름을 지킨다", () => {
    const d = decideImageName(
      { kind: "drop", originalName: "예루살렘.png", ext: "png", notePath: "a.md", taken: [], now, rand: fixed, keepOriginal: true },
      rules({ dropRule: "note" }),
    );
    expect(d.name).toBe("예루살렘.png");
    expect(d.rule).toBe("protected");
  });
});

describe("드롭·Eagle (T04)", () => {
  const drop = (patch: Partial<NamingRuleSettings>, originalName: string, taken: string[] = [], notePath: string | null = "강의.md") =>
    decideImageName({ kind: "drop", originalName, ext: "webp", notePath, taken, now, rand: fixed }, rules(patch));

  it("기본은 0.2.0처럼 원본 이름 + 임의 4자", () => {
    expect(drop({}, "사진.jpg").name).toBe("사진-k3x9.webp");
    expect(drop({}, "v1.2 notes.png").name).toBe("v1.2 notes-k3x9.webp");
  });

  it("원본 이름 그대로 — 같은 이름이 있으면 번호 + 충돌", () => {
    expect(drop({ dropRule: "keep" }, "사진.jpg").name).toBe("사진.webp");
    const d = drop({ dropRule: "keep" }, "사진.jpg", ["사진.webp"]);
    expect(d.name).toBe("사진_1.webp");
    expect(d.conflict).toBe(true);
  });

  it("붙여넣기와 같은 규칙 — 노트를 모르면 원본 이름, 시간 기반 설정이면 시간 기반 (2-5)", () => {
    expect(drop({ dropRule: "note" }, "사진.jpg").name).toBe("강의_1.webp");
    expect(drop({ dropRule: "note" }, "사진.jpg", [], null).name).toBe("사진.webp");
    expect(drop({ dropRule: "note", scheme: "timestamp" }, "사진.jpg").name).toBe("img-20261215-143022-k3x9.webp");
  });

  it("Eagle은 붙여넣기 규칙을 겹쳐 적용하지 않는다", () => {
    const d = decideImageName({ kind: "eagle", originalName: "참고 그림.png", ext: "png", notePath: "a.md", taken: [], now, rand: fixed }, rules());
    expect(d.name).toBe("참고 그림-k3x9.png");
  });
});

describe("이미 규칙에 맞는 이름 판정 (2-5)", () => {
  it("노트 제목 규칙", () => {
    expect(matchesPasteRule("강의안_3.png", "a/강의안.md", rules())).toBe(true);
    expect(matchesPasteRule("Pasted image 20261215.png", "a/강의안.md", rules())).toBe(false);
    expect(matchesPasteRule("강의안.png", "a/강의안.md", rules())).toBe(false);
    expect(matchesPasteRule("강의안.png", "a/강의안.md", rules({ numberFirst: false }))).toBe(true);
  });

  it("시간 기반 설정이면 시간 기반 이름이 맞는 이름", () => {
    expect(matchesPasteRule("img-20261215-143022-k3x9.png", "a.md", rules({ scheme: "timestamp" }))).toBe(true);
    expect(matchesPasteRule("강의안_3.png", "강의안.md", rules({ scheme: "timestamp" }))).toBe(false);
  });
});

describe("NameReservations (1-14)", () => {
  it("이미 잡힌 이름(대소문자·NFD 차이 포함)은 거절하고, 잡은 작업만 푼다", () => {
    const r = new NameReservations();
    const releaseA = r.tryReserve("/", "가.png");
    expect(releaseA).not.toBeNull();
    expect(r.tryReserve("", "가.PNG".normalize("NFD"))).toBeNull();
    releaseA?.();
    releaseA?.();
    expect(r.namesIn("")).toEqual([]);
    const releaseB = r.tryReserve("", "가.png");
    expect(releaseB).not.toBeNull();
    releaseA?.(); // 이미 푼 토큰 — B의 예약을 지우지 않는다
    expect(r.namesIn("/")).toEqual(["가.png"]);
  });

  it("폴더마다 따로", () => {
    const r = new NameReservations();
    expect(r.tryReserve("a", "x.png")).not.toBeNull();
    expect(r.tryReserve("b", "x.png")).not.toBeNull();
    expect(r.size).toBe(2);
  });
});

describe("설정 화면 예시 = 실제 결정 함수", () => {
  it("기본·호환 규칙 예시", () => {
    expect(describeRule(rules()).paste).toEqual(["설교 노트_1.webp", "설교 노트_2.webp"]);
    expect(describeRule(rules({ delimiter: "-" })).paste).toEqual(["설교 노트-1.webp", "설교 노트-2.webp"]);
    expect(describeRule(rules({ protectPrefixes: ["성경지도_"] })).protectedName).toBe("성경지도_예루살렘.png");
  });
});
