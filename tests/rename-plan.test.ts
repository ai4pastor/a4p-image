import { describe, expect, it } from "vitest";
import { DEFAULT_NAMING_RULES } from "../src/naming";
import { RenameCandidate, countNameMentions, planRenames } from "../src/rename-plan";

const cand = (name: string, patch: Partial<RenameCandidate> = {}): RenameCandidate => ({
  path: `att/${name}`,
  name,
  folder: "att",
  ext: name.split(".").pop() ?? "",
  refsHere: 1,
  otherNotes: [],
  untrackedIn: [],
  canvasRefs: 0,
  protect: null,
  registered: null,
  ...patch,
});
const base = {
  notePath: "강의/강의안.md",
  rules: { scheme: "note" as const, ...DEFAULT_NAMING_RULES },
  imageExts: ["png", "jpg", "webp"],
  linksAutoUpdate: true,
  now: new Date(2026, 11, 15, 14, 30, 22),
  rand: () => "k3x9",
};

describe("planRenames — 이 노트만 쓰는 이미지만 바꾼다 (1-10)", () => {
  it("순서대로 번호를 매기고 기존 번호를 잇는다", () => {
    const rows = planRenames({
      ...base,
      candidates: [cand("Pasted image 1.png"), cand("Pasted image 2.png")],
      folderNames: new Map([["att", ["Pasted image 1.png", "Pasted image 2.png", "강의안_1.png"]]]),
    });
    expect(rows.map((r) => r.to)).toEqual(["강의안_2.png", "강의안_3.png"]);
    expect(rows.every((r) => r.selectable)).toBe(true);
  });

  it("공유·보호·캔버스·링크 아닌 언급·이미 맞는 이름은 제외하고 사유를 단다", () => {
    const rows = planRenames({
      ...base,
      candidates: [
        cand("공유.png", { otherNotes: ["다른.md"] }),
        cand("성경지도_예루살렘.png", { protect: { reason: "prefix", match: "성경지도_" } }),
        cand("캔버스.png", { canvasRefs: 1 }),
        cand("html.png", { untrackedIn: ["강의/강의안.md"] }),
        cand("강의안_4.png"),
      ],
      folderNames: new Map([["att", []]]),
    });
    expect(rows.map((r) => r.selectable)).toEqual([false, false, false, false, false]);
    expect(rows[0].reason).toContain("다른 노트");
    expect(rows[1].reason).toContain("보호");
    expect(rows[2].reason).toContain("캔버스");
    expect(rows[3].reason).toContain("HTML");
    expect(rows[4].reason).toContain("이미 규칙");
  });

  it("링크 자동 업데이트가 꺼져 있으면 모두 보류", () => {
    const rows = planRenames({ ...base, linksAutoUpdate: false, candidates: [cand("a.png")], folderNames: new Map() });
    expect(rows[0].selectable).toBe(false);
    expect(rows[0].reason).toContain("자동 업데이트");
  });

  it("등록된 백업은 바꿀 수 있지만 공개 주소는 그대로라고 알린다", () => {
    const rows = planRenames({ ...base, candidates: [cand("a.png", { registered: "uploaded" })], folderNames: new Map([["att", ["a.png"]]]) });
    expect(rows[0].to).toBe("강의안_1.png");
    expect(rows[0].note).toContain("공개 주소");
  });

  it("시간 기반 설정이면 시간 기반 이름으로 (미리보기 때 정한 이름 그대로 실행)", () => {
    const rows = planRenames({
      ...base,
      rules: { ...base.rules, scheme: "timestamp" },
      candidates: [cand("Pasted image 1.png"), cand("img-20260101-000000-abcd.png")],
      folderNames: new Map([["att", []]]),
    });
    expect(rows[0].to).toBe("img-20261215-143022-k3x9.png");
    expect(rows[1].selectable).toBe(false);
  });
});

describe("countNameMentions — 링크 아닌 언급 찾기", () => {
  it("그대로·URL 인코딩·%20 형태를 센다", () => {
    const name = "성경 지도.png";
    const text = `![[${name}|740]]\n<img src="${encodeURI(name)}">\n![](성경%20지도.png)`;
    expect(countNameMentions(text, name)).toBe(3);
  });
  it("자모 분리형으로 적힌 이름도", () => {
    expect(countNameMentions("![[설교.png]]".normalize("NFD"), "설교.png")).toBe(1);
  });
});
