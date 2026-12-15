import { describe, expect, it } from "vitest";
import { importPirRules, parsePirSettings, pirExamples, pirRiskNotes } from "../src/pir-compat";

// 실볼트 설치본의 설정과 같은 모양
const REAL = JSON.stringify({
  imageNamePattern: "{{fileName}}",
  dupNumberAtStart: false,
  dupNumberDelimiter: "-",
  dupNumberAlways: true,
  autoRename: true,
  handleAllAttachments: true,
  excludeExtensionPattern: "mp3|wav|m4a|ogg|pdf|docx|doc|pptx|ppt|hwp|base|canvas|json",
  disableRenameNotice: false,
});

describe("Paste image rename 설정 읽기", () => {
  it("실사용 설정 → 노트-1, 노트-2 예시와 A4P 가져오기 값", () => {
    const pir = parsePirSettings(REAL)!;
    expect(pirExamples(pir, "설교 노트")).toEqual(["설교 노트-1.png", "설교 노트-2.png"]);
    expect(importPirRules(pir)).toEqual({
      patch: { template: "{{fileName}}", delimiter: "-", numberAtStart: false, numberFirst: true },
      unsupported: [],
    });
  });

  it("타입이 틀린 값은 기본값으로 — null 템플릿에도 예외 없이 (2-6)", () => {
    const pir = parsePirSettings('{"imageNamePattern":null,"dupNumberAlways":"yes"}')!;
    expect(pir.imageNamePattern).toBe("{{fileName}}");
    expect(pir.dupNumberAlways).toBe(false);
    expect(() => importPirRules(pir)).not.toThrow();
    expect(parsePirSettings("[1,2]")).toBeNull();
    expect(parsePirSettings("{bad")).toBeNull();
  });

  it("지원하지 않는 템플릿 변수는 알리고 {{fileName}}으로", () => {
    const pir = parsePirSettings(JSON.stringify({ imageNamePattern: "{{imageNameKey}}-{{DATE:YYYYMMDD}}" }))!;
    const r = importPirRules(pir);
    expect(r.patch.template).toBe("{{fileName}}");
    expect(r.unsupported[0]).toContain("{{imageNameKey}}");
  });
});

describe("함께 켜 두었을 때 경고 — 실제 처리 조건대로 (2-6)", () => {
  it("꺼져 있으면 경고 없음", () => {
    expect(pirRiskNotes(parsePirSettings(REAL)!, false)).toEqual([]);
  });

  it("handleAllAttachments 켬 → 외부 파일 위험 + A4P 이미지 이중 처리", () => {
    const notes = pirRiskNotes(parsePirSettings(REAL)!, true);
    expect(notes.join(" ")).toContain("Handle all attachments");
    expect(notes.join(" ")).toContain("한 번 더 바꿉니다");
  });

  it("handleAllAttachments 끔 → A4P가 저장한 이미지는 건드리지 않는다고 본다 (Pasted image만)", () => {
    const pir = parsePirSettings(JSON.stringify({ autoRename: true, handleAllAttachments: false }))!;
    const notes = pirRiskNotes(pir, true);
    expect(notes).toHaveLength(1);
    expect(notes[0]).toContain("Pasted image");
  });
});
