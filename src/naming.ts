/**
 * 이미지 이름 결정 — 순수 모듈 (obsidian import 금지, vitest 직접 실행 대상).
 *
 * 붙여넣기·드롭·Eagle·기본 붙여넣기 감시·이름 정리 명령·설정 화면의 예시가 전부
 * 이 파일의 decideImageName()을 쓴다. 미리보기와 실제 저장이 다른 규칙을 쓰지 않게 하기 위해서다.
 *
 * 우선순위: 보호 대상(원본 이름·형식 유지) → 입력별 사용자 규칙 → 안전한 대체 이름(시간 기반).
 * 이미 처리된 파일·다른 노트와 공유하는 파일·출처를 모르는 파일은 호출하는 쪽에서 먼저 걸러 낸다.
 */
import { extOf, makeImageBaseName, makeNamedBaseName, randSuffix, sanitizeFilename, stemOf } from "./filename";

export type DropRule = "keep-suffix" | "keep" | "note";

/**
 * paste·drop·eagle: 플러그인이 직접 처리하는 입력
 * native-paste·native-drop: 옵시디언 기본 처리로 넘어가 만들어진 파일의 이름 정리
 * rename: '현재 노트의 이미지 이름 정리' 명령
 */
export type NameInputKind = "paste" | "drop" | "eagle" | "native-paste" | "native-drop" | "rename";

export interface NamingRuleSettings {
  /** 붙여넣기 이름 방식 — note: 템플릿(노트 제목 기반), timestamp: img-날짜-시간 */
  scheme: "note" | "timestamp";
  /** 이름 템플릿 — 지원 변수 {{fileName}} (노트 제목) */
  template: string;
  /** 번호 구분자 — A4P 기본 "_", Paste image rename 호환 "-" */
  delimiter: string;
  /** 번호를 이름 앞에 붙인다 (1_노트) */
  numberAtStart: boolean;
  /** 첫 이미지에도 번호를 붙인다 (노트_1). 끄면 첫 이미지는 번호 없이 */
  numberFirst: boolean;
  /** 드롭한 파일 이름 — note는 "붙여넣기와 같은 규칙"(시간 기반 설정이면 시간 기반) */
  dropRule: DropRule;
  /** 이 글자로 시작하는 이미지는 이름·형식을 바꾸지 않는다 (끝 공백도 글자로 본다) */
  protectPrefixes: string[];
  /** 이 폴더 안 이미지는 이름·형식을 바꾸지 않는다 (볼트 루트 기준 경로) */
  protectFolders: string[];
}

export const DEFAULT_NAMING_RULES: Omit<NamingRuleSettings, "scheme"> = {
  template: "{{fileName}}",
  delimiter: "_",
  numberAtStart: false,
  numberFirst: true,
  dropRule: "keep-suffix",
  protectPrefixes: [],
  protectFolders: [],
};

/** 번호 계산에 넣을 이미지 확장자 기본값 (설정의 imageExtensions가 없을 때) */
export const DEFAULT_IMAGE_EXTS = ["png", "jpg", "jpeg", "gif", "webp", "svg", "bmp", "avif"];

export type NameRule =
  | "note-template"
  | "timestamp"
  | "keep-original"
  | "keep-original-suffix"
  | "protected"
  | "fallback-timestamp"
  | "fallback-original";

export interface NameRequest {
  kind: NameInputKind;
  /** 원본 파일 이름 (확장자 포함) — 클립보드 기본 이름(image.png)이거나 없을 수 있다 */
  originalName?: string;
  /** 실제로 저장할 형식의 확장자 (압축 후 webp 등) */
  ext: string;
  /** 이벤트가 일어난 시점에 확정한 대상 노트 — 모르거나 모호하면 null */
  notePath: string | null;
  /** 대상 폴더에 이미 있는 모든 파일 이름 + 예약 중인 이름 (정확한 충돌 검사용) */
  taken: string[];
  /** 번호 계산에 넣을 확장자 (없으면 DEFAULT_IMAGE_EXTS) — .md·.pdf가 번호를 차지하지 않게 */
  imageExts?: string[];
  /** 대상 폴더가 보호 폴더 — 원본 이름을 그대로 지킨다 */
  keepOriginal?: boolean;
  now: Date;
  /** 임의 접미사 생성기 (테스트에서 고정값 주입) */
  rand?: () => string;
}

export interface NameDecision {
  /** 최종 파일 이름 (확장자 포함) */
  name: string;
  rule: NameRule;
  /** 사람이 읽는 설명 — 대체 이름을 쓴 까닭, 원본 이름을 지킨 까닭 */
  reason?: string;
  /** 같은 이름의 다른 파일이 있어 번호를 붙였다 (원본 이름 유지 입력) */
  conflict?: boolean;
}

// ─── 문자열 정규화 ──────────────────────────────────────────

export function nfc(text: string): string {
  return text.normalize("NFC");
}

/** 충돌 비교용 키 — 완성형 + 소문자 (macOS·Windows 파일 시스템은 대소문자를 가리지 않는다) */
export function nameKey(text: string): string {
  return nfc(text).toLowerCase();
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 구분자로 쓸 수 있는 값으로 정리 — 금지 문자를 빼고 코드 포인트 3개까지 (이모지를 반으로 자르지 않는다) */
export function cleanDelimiter(delimiter: string): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = nfc(delimiter).replace(/[\\/:*?"<>|#^[\]\u0000-\u001f\u007f]/g, "");
  return Array.from(cleaned).slice(0, 3).join("");
}

// ─── 템플릿 ──────────────────────────────────────────

const SUPPORTED_VARS = new Set(["fileName"]);

export interface TemplateCheck {
  ok: boolean;
  error?: string;
}

/** 지원하지 않는 변수·경로 문자가 있으면 실행하지 않고 설정 화면에 안내한다 */
export function validateTemplate(template: unknown): TemplateCheck {
  if (typeof template !== "string") return { ok: false, error: "템플릿이 글자가 아닙니다." };
  const t = template.trim();
  if (!t) return { ok: false, error: "템플릿이 비어 있습니다." };
  if (/[\\/]/.test(t)) return { ok: false, error: "템플릿에는 폴더 구분자(/ \\)를 쓸 수 없습니다." };
  const unsupported: string[] = [];
  for (const m of t.matchAll(/\{\{([^}]*)\}\}/g)) {
    if (!SUPPORTED_VARS.has(m[1].trim())) unsupported.push(`{{${m[1]}}}`);
  }
  if (unsupported.length > 0) {
    return {
      ok: false,
      error: `아직 지원하지 않는 변수입니다: ${unsupported.join(", ")} — 지금은 {{fileName}}(노트 제목)만 쓸 수 있습니다.`,
    };
  }
  const stray = t.replace(/\{\{[^}]*\}\}/g, "");
  if (stray.includes("{{") || stray.includes("}}")) {
    return { ok: false, error: "중괄호 짝이 맞지 않습니다. 변수는 {{fileName}}처럼 씁니다." };
  }
  return { ok: true };
}

/** 노트 제목에 `$&`·`$$`가 있어도 그대로 들어가도록 함수형 치환을 쓴다 */
export function renderTemplate(template: string, vars: { fileName: string }): string {
  return template.replace(/\{\{\s*fileName\s*\}\}/g, () => vars.fileName);
}

/** 노트 경로 → 제목 (확장자 .md 제외) */
export function noteTitleOf(notePath: string): string {
  const name = notePath.split("/").pop() ?? notePath;
  return name.replace(/\.md$/i, "");
}

/** 템플릿이 잘못 저장돼 있으면 기본값으로 — 지원하지 않는 템플릿을 그대로 실행하지 않는다 */
export function effectiveTemplate(settings: Pick<NamingRuleSettings, "template">): string {
  return validateTemplate(settings.template).ok ? settings.template.trim() : DEFAULT_NAMING_RULES.template;
}

/** 이 노트에 붙일 이미지 이름 본체 — 정리 후 비면 "" (0.2.0처럼 `---`같은 제목도 그대로 쓴다) */
export function noteStemFor(notePath: string, settings: Pick<NamingRuleSettings, "template">): string {
  return sanitizeFilename(renderTemplate(effectiveTemplate(settings), { fileName: noteTitleOf(notePath) }));
}

// ─── 보호 대상 ──────────────────────────────────────────

export interface ProtectMatch {
  reason: "prefix" | "folder";
  /** 일치한 접두어 또는 폴더 */
  match: string;
}

function normalizeFolder(folder: string): string {
  return nameKey(folder.trim().replace(/^\/+|\/+$/g, ""));
}

/** 이름 접두어 보호 — 앞부분이 같으면 보호한다 (대소문자·자모 분리형 무시, 끝 공백은 글자로 본다) */
export function matchProtectedName(fileName: string, prefixes: string[]): ProtectMatch | null {
  const key = nameKey(fileName);
  for (const prefix of prefixes) {
    if (!prefix || !prefix.trim()) continue;
    if (key.startsWith(nameKey(prefix))) return { reason: "prefix", match: prefix };
  }
  return null;
}

/** 폴더 보호 — 그 폴더이거나 그 아래 */
export function matchProtectedFolder(folder: string, folders: string[]): ProtectMatch | null {
  const key = normalizeFolder(folder);
  for (const raw of folders) {
    const f = normalizeFolder(raw);
    if (f && (key === f || key.startsWith(`${f}/`))) return { reason: "folder", match: raw.trim() };
  }
  return null;
}

/** 경로 보호 — 이름 접두어가 맞거나 그 파일의 폴더가 보호 폴더 */
export function matchProtected(
  path: string,
  settings: Pick<NamingRuleSettings, "protectPrefixes" | "protectFolders">,
): ProtectMatch | null {
  const slash = path.lastIndexOf("/");
  const name = slash >= 0 ? path.slice(slash + 1) : path;
  const folder = slash >= 0 ? path.slice(0, slash) : "";
  return matchProtectedName(name, settings.protectPrefixes) ?? matchProtectedFolder(folder, settings.protectFolders);
}

/**
 * 새로 들어오는 입력의 보호 판정 — 원본 이름의 접두어 또는 저장될 폴더.
 * 압축 전에 판정해 압축·이름·업로드를 함께 결정한다 (보호 대상은 원본 형식 유지·로컬 저장만).
 */
export function protectionForIncoming(
  originalName: string | undefined,
  targetFolder: string,
  settings: Pick<NamingRuleSettings, "protectPrefixes" | "protectFolders">,
): ProtectMatch | null {
  return (
    (originalName ? matchProtectedName(originalName, settings.protectPrefixes) : null) ??
    matchProtectedFolder(targetFolder, settings.protectFolders)
  );
}

// ─── 번호 ──────────────────────────────────────────

/**
 * name이 stem의 번호 붙은 이름이면 번호, 번호 없는 원래 이름이면 0, 아니면 null.
 * 0.2.0과 같이 번호 뒤 첫 점까지만 본다 — `기록_1.원본.png`도 1번으로 센다.
 * 안전 정수 범위를 넘는 번호는 무시한다 (번호 탐색이 끝나지 않는 것을 막는다).
 */
export function numberOf(
  name: string,
  stem: string,
  settings: Pick<NamingRuleSettings, "delimiter" | "numberAtStart">,
): number | null {
  const n = nameKey(name);
  const s = nameKey(stem);
  if (n === s || n.startsWith(`${s}.`)) return 0;
  const d = escapeRegExp(nameKey(cleanDelimiter(settings.delimiter)));
  const re = settings.numberAtStart
    ? new RegExp(`^(\\d+)${d}${escapeRegExp(s)}(?:\\.|$)`)
    : new RegExp(`^${escapeRegExp(s)}${d}(\\d+)(?:\\.|$)`);
  const m = n.match(re);
  if (!m) return null;
  const num = Number(m[1]);
  return Number.isSafeInteger(num) && num < 1e9 ? num : null;
}

/** 이 이름이 번호 계산 대상(이미지)인가 */
function isNumberingCandidate(name: string, imageExts: string[]): boolean {
  return imageExts.includes(extOf(name));
}

/**
 * 번호 붙은 다음 이름 — 대상 폴더 이미지와 예약 중인 이름의 최대 번호 + 1 (확장자가 달라도 같은 번호로 센다).
 * numberFirst=false면 첫 이미지는 번호 없이 `stem.ext`. 정확한 충돌은 모든 파일(taken)과 비교한다.
 */
export function nextNumberedName(
  stem: string,
  ext: string,
  taken: string[],
  settings: Pick<NamingRuleSettings, "delimiter" | "numberAtStart" | "numberFirst">,
  imageExts: string[] = DEFAULT_IMAGE_EXTS,
): string {
  const delimiter = cleanDelimiter(settings.delimiter);
  let max = 0;
  let baseTaken = false;
  for (const name of taken) {
    if (!isNumberingCandidate(name, imageExts)) continue;
    const n = numberOf(name, stem, settings);
    if (n === null) continue;
    if (n === 0) baseTaken = true;
    else max = Math.max(max, n);
  }
  const takenKeys = new Set(taken.map(nameKey));
  const plain = `${stem}.${ext}`;
  if (!settings.numberFirst && !baseTaken && max === 0 && !takenKeys.has(nameKey(plain))) return plain;
  for (let n = max + 1; n < max + 10000; n++) {
    const candidate = settings.numberAtStart ? `${n}${delimiter}${stem}.${ext}` : `${stem}${delimiter}${n}.${ext}`;
    if (!takenKeys.has(nameKey(candidate))) return candidate;
  }
  // 만 번을 찾아도 빈 번호가 없으면(비정상) 임의 접미사로
  return `${stem}${delimiter}${randSuffix(6)}.${ext}`;
}

/** 원본 이름 유지 — 같은 이름이 있으면 번호를 붙이고 충돌로 알린다 */
function keepOriginal(
  stem: string,
  ext: string,
  taken: string[],
  delimiter: string,
  imageExts: string[],
): { name: string; conflict: boolean } {
  const plain = `${stem}.${ext}`;
  const takenKeys = new Set(taken.map(nameKey));
  if (!takenKeys.has(nameKey(plain))) return { name: plain, conflict: false };
  return {
    name: nextNumberedName(stem, ext, taken, { delimiter, numberAtStart: false, numberFirst: false }, imageExts),
    conflict: true,
  };
}

/** 시간 기반 이름 모양인가 — `img-YYYYMMDD-HHmmss-xxxx` */
export function isTimestampName(fileName: string): boolean {
  return /^img-\d{8}-\d{6}-[a-z0-9]{4,}$/i.test(stemOf(fileName));
}

/**
 * 이미 이 노트의 붙여넣기 규칙에 맞는 이름인가 (이름 정리 명령에서 '이미 규칙에 맞음'으로 제외).
 * 시간 기반 설정이면 시간 기반 이름을 맞는 것으로 본다.
 */
export function matchesPasteRule(fileName: string, notePath: string, settings: NamingRuleSettings): boolean {
  if (settings.scheme === "timestamp") return isTimestampName(fileName);
  const stem = noteStemFor(notePath, settings);
  if (!stem) return false;
  const n = numberOf(fileName, stem, settings);
  if (n === null) return false;
  return n > 0 || !settings.numberFirst;
}

// ─── 결정 ──────────────────────────────────────────

function timestampName(req: NameRequest, rand: () => string): string {
  const takenKeys = new Set(req.taken.map(nameKey));
  for (let i = 0; i < 20; i++) {
    const name = `${makeImageBaseName(req.now, rand())}.${req.ext}`;
    if (!takenKeys.has(nameKey(name))) return name;
  }
  return `${makeImageBaseName(req.now, rand() + rand())}.${req.ext}`;
}

/** 원본 이름 + 임의 4자 — makeNamedBaseName이 확장자를 떼므로 원본 전체 이름을 넘긴다 */
function suffixName(req: NameRequest, rand: () => string): string {
  const original = req.originalName ?? "";
  const takenKeys = new Set(req.taken.map(nameKey));
  for (let i = 0; i < 20; i++) {
    const name = `${makeNamedBaseName(original, rand())}.${req.ext}`;
    if (!takenKeys.has(nameKey(name))) return name;
  }
  return `${makeNamedBaseName(original, rand() + rand())}.${req.ext}`;
}

/** 붙여넣기 규칙 — 시간 기반 설정이면 시간 기반, 아니면 노트 제목 템플릿 + 번호 */
function pasteRuleName(req: NameRequest, settings: NamingRuleSettings, rand: () => string): NameDecision {
  if (settings.scheme === "timestamp") {
    return { name: timestampName(req, rand), rule: "timestamp" };
  }
  if (!req.notePath) {
    return {
      name: timestampName(req, rand),
      rule: "fallback-timestamp",
      reason: "이미지를 넣은 노트를 확정할 수 없어 시간 기반 이름을 썼습니다.",
    };
  }
  const stem = noteStemFor(req.notePath, settings);
  if (!stem) {
    return {
      name: timestampName(req, rand),
      rule: "fallback-timestamp",
      reason: "노트 제목으로 이름을 만들 수 없어 시간 기반 이름을 썼습니다.",
    };
  }
  return {
    name: nextNumberedName(stem, req.ext, req.taken, settings, req.imageExts ?? DEFAULT_IMAGE_EXTS),
    rule: "note-template",
  };
}

/** 입력 종류·설정·대상 폴더 상황으로 최종 파일 이름을 정한다 */
export function decideImageName(req: NameRequest, settings: NamingRuleSettings): NameDecision {
  const rand = req.rand ?? (() => randSuffix());
  const delimiter = cleanDelimiter(settings.delimiter);
  const imageExts = req.imageExts ?? DEFAULT_IMAGE_EXTS;
  const originalStem = req.originalName ? sanitizeFilename(stemOf(req.originalName)) : "";

  // 1) 보호 대상 — 원본 이름의 접두어가 맞거나 보호 폴더로 들어가는 입력. 이름을 지키고 같은 이름이 있을 때만 번호
  const prefixHit = req.originalName ? matchProtectedName(req.originalName, settings.protectPrefixes) : null;
  if ((prefixHit || req.keepOriginal) && originalStem) {
    const kept = keepOriginal(originalStem, req.ext, req.taken, delimiter, imageExts);
    return {
      name: kept.name,
      rule: "protected",
      reason: kept.conflict
        ? `보호 대상입니다. 같은 이름의 다른 파일이 있어 ${kept.name}(으)로 저장했습니다.`
        : "보호 대상이라 원본 이름과 형식을 그대로 지켰습니다.",
      conflict: kept.conflict,
    };
  }

  // 2) Eagle — 원본 이름 + 임의 4자 (기존 동작, 붙여넣기 규칙을 겹쳐 적용하지 않는다)
  if (req.kind === "eagle") {
    return { name: suffixName(req, rand), rule: "keep-original-suffix" };
  }

  // 3) 드롭 — 드롭 전용 규칙
  if (req.kind === "drop" || req.kind === "native-drop") {
    if (settings.dropRule === "note" && req.notePath) return pasteRuleName(req, settings, rand);
    if (settings.dropRule === "keep" || settings.dropRule === "note") {
      if (!originalStem) {
        return {
          name: timestampName(req, rand),
          rule: "fallback-timestamp",
          reason: "원본 파일 이름이 없어 시간 기반 이름을 썼습니다.",
        };
      }
      const kept = keepOriginal(originalStem, req.ext, req.taken, delimiter, imageExts);
      return {
        name: kept.name,
        rule: settings.dropRule === "keep" ? "keep-original" : "fallback-original",
        reason: kept.conflict
          ? `같은 이름의 다른 파일이 있어 ${kept.name}(으)로 저장했습니다.`
          : settings.dropRule === "note"
            ? "이미지를 넣은 노트를 확정할 수 없어 원본 이름을 지켰습니다."
            : undefined,
        conflict: kept.conflict,
      };
    }
    return { name: suffixName(req, rand), rule: "keep-original-suffix" };
  }

  // 4) 붙여넣기·기본 붙여넣기 감시·이름 정리
  return pasteRuleName(req, settings, rand);
}

// ─── 이름 예약 (동시 처리 중 같은 이름을 두 번 고르지 않게) ──────────────────────────────────────────

/**
 * 진행 중인 저장의 이름을 폴더별로 잡아 둔다. 업로더·감시·이름 정리 명령이 하나를 같이 쓴다.
 * 이미 잡힌 이름은 거절하고, 잡은 작업만 풀 수 있다 (소유 토큰).
 */
export class NameReservations {
  private byFolder = new Map<string, Map<string, { display: string; token: symbol }>>();

  private folderKey(folder: string): string {
    return normalizeFolder(folder);
  }

  /** 예약에 성공하면 풀어 주는 함수, 이미 예약돼 있으면 null */
  tryReserve(folder: string, name: string): (() => void) | null {
    const fk = this.folderKey(folder);
    const nk = nameKey(name);
    let names = this.byFolder.get(fk);
    if (names?.has(nk)) return null;
    if (!names) {
      names = new Map();
      this.byFolder.set(fk, names);
    }
    const token = Symbol(nk);
    names.set(nk, { display: name, token });
    let released = false;
    return () => {
      if (released) return;
      released = true;
      const current = this.byFolder.get(fk);
      const slot = current?.get(nk);
      if (!current || !slot || slot.token !== token) return;
      current.delete(nk);
      if (current.size === 0) this.byFolder.delete(fk);
    };
  }

  namesIn(folder: string): string[] {
    return [...(this.byFolder.get(this.folderKey(folder))?.values() ?? [])].map((v) => v.display);
  }

  get size(): number {
    let n = 0;
    for (const names of this.byFolder.values()) n += names.size;
    return n;
  }
}

// ─── 설정 화면 예시 (실제 결정 함수로 계산) ──────────────────────────────────────────

export interface RuleExamples {
  paste: string[];
  drop: string;
  protectedName?: string;
}

export function describeRule(settings: NamingRuleSettings, sampleNotePath = "설교 노트.md"): RuleExamples {
  const now = new Date(2026, 11, 15, 14, 30, 22);
  const fixedRand = () => "k3x9";
  const taken: string[] = [];
  const paste: string[] = [];
  for (let i = 0; i < 2; i++) {
    const d = decideImageName(
      { kind: "paste", originalName: "image.png", ext: "webp", notePath: sampleNotePath, taken, now, rand: fixedRand },
      settings,
    );
    paste.push(d.name);
    taken.push(d.name);
  }
  const drop = decideImageName(
    { kind: "drop", originalName: "사진.jpg", ext: "webp", notePath: sampleNotePath, taken: [], now, rand: fixedRand },
    settings,
  ).name;
  const firstPrefix = settings.protectPrefixes.find((p) => p.trim());
  const protectedName = firstPrefix
    ? decideImageName(
        { kind: "paste", originalName: `${firstPrefix}예루살렘.png`, ext: "png", notePath: sampleNotePath, taken: [], now, rand: fixedRand },
        settings,
      ).name
    : undefined;
  return { paste, drop, protectedName };
}
