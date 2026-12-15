/**
 * Paste image rename(obsidian-paste-image-rename) 설정 호환 — 순수 모듈 (obsidian import 금지).
 * 그 플러그인의 data.json을 읽어 A4P 이름 규칙으로 옮길 수 있는지 판단하고 두 규칙의 예시를 만든다.
 * 다른 플러그인의 설정을 고치거나 끄지 않는다 — 읽기만 한다.
 */
import { cleanDelimiter, DEFAULT_NAMING_RULES, NamingRuleSettings, validateTemplate } from "./naming";

export const PIR_PLUGIN_ID = "obsidian-paste-image-rename";

export interface PirSettings {
  imageNamePattern: string;
  dupNumberAtStart: boolean;
  dupNumberDelimiter: string;
  dupNumberAlways: boolean;
  autoRename: boolean;
  handleAllAttachments: boolean;
  excludeExtensionPattern: string;
  disableRenameNotice: boolean;
}

/** Paste image rename 1.6.1의 기본값 */
export const PIR_DEFAULTS: PirSettings = {
  imageNamePattern: "{{fileName}}",
  dupNumberAtStart: false,
  dupNumberDelimiter: "-",
  dupNumberAlways: false,
  autoRename: false,
  handleAllAttachments: false,
  excludeExtensionPattern: "",
  disableRenameNotice: false,
};

/** data.json을 읽어 필드마다 타입을 확인한다 — 타입이 맞지 않는 값은 그 플러그인의 기본값으로 본다 */
export function parsePirSettings(raw: string | null): PirSettings | null {
  if (!raw) return null;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  const d = data as Record<string, unknown>;
  const str = (k: keyof PirSettings): string => (typeof d[k] === "string" ? (d[k] as string) : (PIR_DEFAULTS[k] as string));
  const bool = (k: keyof PirSettings): boolean => (typeof d[k] === "boolean" ? (d[k] as boolean) : (PIR_DEFAULTS[k] as boolean));
  return {
    imageNamePattern: str("imageNamePattern"),
    dupNumberAtStart: bool("dupNumberAtStart"),
    dupNumberDelimiter: str("dupNumberDelimiter"),
    dupNumberAlways: bool("dupNumberAlways"),
    autoRename: bool("autoRename"),
    handleAllAttachments: bool("handleAllAttachments"),
    excludeExtensionPattern: str("excludeExtensionPattern"),
    disableRenameNotice: bool("disableRenameNotice"),
  };
}

export interface PirImport {
  /** A4P 설정에 그대로 옮길 값 */
  patch: Pick<NamingRuleSettings, "template" | "delimiter" | "numberAtStart" | "numberFirst">;
  /** 옮길 수 없어 A4P 기본값을 쓴 항목 (사람이 읽는 설명) */
  unsupported: string[];
}

/** Paste image rename 규칙 → A4P 이름 규칙 (지원하지 않는 템플릿 변수는 기본 {{fileName}}으로) */
export function importPirRules(pir: PirSettings): PirImport {
  const unsupported: string[] = [];
  const check = validateTemplate(pir.imageNamePattern);
  let template = pir.imageNamePattern.trim();
  if (!check.ok) {
    unsupported.push(`이름 템플릿 "${pir.imageNamePattern}" — ${check.error ?? "지원하지 않음"} 대신 {{fileName}}을 씁니다.`);
    template = DEFAULT_NAMING_RULES.template;
  }
  let delimiter = cleanDelimiter(pir.dupNumberDelimiter);
  if (delimiter !== pir.dupNumberDelimiter) {
    unsupported.push(`번호 구분자 "${pir.dupNumberDelimiter}"에 파일 이름에 쓸 수 없는 글자가 있어 "${delimiter || "-"}"로 바꿉니다.`);
    if (!delimiter) delimiter = "-";
  }
  return {
    patch: {
      template,
      delimiter,
      numberAtStart: pir.dupNumberAtStart,
      numberFirst: pir.dupNumberAlways,
    },
    unsupported,
  };
}

/** Paste image rename이 같은 노트에서 만들 이름 예시 (그 플러그인의 deduplicateNewName 규칙 재현) */
export function pirExamples(pir: PirSettings, noteTitle: string, ext = "png"): string[] {
  const stem = pir.imageNamePattern.includes("{{fileName}}")
    ? pir.imageNamePattern.split("{{fileName}}").join(noteTitle)
    : pir.imageNamePattern;
  const d = pir.dupNumberDelimiter;
  const numbered = (n: number) => (pir.dupNumberAtStart ? `${n}${d}${stem}.${ext}` : `${stem}${d}${n}.${ext}`);
  if (pir.dupNumberAlways) return [numbered(1), numbered(2)];
  return [`${stem}.${ext}`, numbered(1)];
}

/**
 * 함께 켜 두었을 때의 위험 — 그 플러그인의 실제 처리 조건에 맞춰 알린다.
 * Paste image rename은 생성 1초 안의 파일 중 `Pasted image `로 시작하는 파일만 바꾸고,
 * 그 밖의 파일(A4P가 저장한 이미지, 외부 프로그램이 만든 지도 등)은 Handle all attachments가 켜졌을 때만 바꾼다.
 */
export function pirRiskNotes(pir: PirSettings, enabled: boolean): string[] {
  if (!enabled) return [];
  const notes: string[] = [];
  if (pir.handleAllAttachments) {
    notes.push(
      "Paste image rename의 'Handle all attachments'가 켜져 있습니다. 다른 프로그램이 첨부 폴더에 만든 파일(성경 지도 등)도 그 순간 열려 있는 노트 이름으로 바뀔 수 있습니다.",
    );
    if (pir.autoRename) {
      notes.push(
        "A4P가 저장한 이미지도 Paste image rename이 한 번 더 바꿉니다(예: 노트_1 → 노트-1). 0.2.0에서는 이 때문에 R2 주소가 겹쳐 앞 이미지를 덮어쓴 일이 있었습니다(0.3.0은 주소마다 식별자를 붙여 막음).",
      );
    }
  } else if (pir.autoRename) {
    notes.push(
      "옵시디언 기본 붙여넣기로 들어온 'Pasted image …' 파일은 Paste image rename도 바꿉니다. A4P의 '기본 붙여넣기 이미지 이름 정리'를 켜면 두 플러그인이 같은 파일을 두고 겨룰 수 있으니 하나만 켜세요.",
    );
  }
  return notes;
}
