/** 순수 모듈 — obsidian import 금지 (vitest 직접 실행 대상) */
import { awsUriEncode } from "./r2/sigv4";

const MIME_TO_EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "image/avif": "avif",
};

const EXT_TO_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  svg: "image/svg+xml",
  bmp: "image/bmp",
  avif: "image/avif",
};

export function extForMime(mime: string): string | null {
  return MIME_TO_EXT[mime.toLowerCase()] ?? null;
}

export function mimeForExt(ext: string): string {
  return EXT_TO_MIME[ext.toLowerCase()] ?? "application/octet-stream";
}

export function isImageExt(ext: string, allowed: string[]): boolean {
  return allowed.includes(ext.toLowerCase());
}

/** 파일 이름 본체(확장자 제외)의 최대 길이 — 글자 수와 UTF-8 바이트 수 중 먼저 닿는 쪽 */
const MAX_STEM_CHARS = 120;
/** macOS·Windows 파일 이름 한도(255바이트)에 번호·확장자 자리를 남긴 값 — 한글 1자 = 3바이트 */
const MAX_STEM_BYTES = 180;

/** 코드 포인트 단위로 자른다 — 이모지(서로게이트 쌍)를 반으로 쪼개지 않는다 */
function truncateName(text: string): string {
  const encoder = new TextEncoder();
  let out = "";
  let bytes = 0;
  let chars = 0;
  for (const ch of text) {
    const size = encoder.encode(ch).length;
    if (chars + 1 > MAX_STEM_CHARS || bytes + size > MAX_STEM_BYTES) break;
    out += ch;
    bytes += size;
    chars++;
  }
  return out;
}

/**
 * 파일 이름으로 쓸 수 없는 글자와 위키링크 예약 문자(# ^ [ ] |)를 `-`로 바꾸고,
 * 한글 자모 분리형(NFD)을 완성형(NFC)으로 맞춘 뒤 길이를 제한한다.
 */
export function sanitizeFilename(name: string): string {
  const cleaned = name
    .normalize("NFC")
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, "")
    .replace(/[\\/:*?"<>|#^[\]]+/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "");
  return truncateName(cleaned).replace(/[\s.]+$/, "");
}

export function stemOf(filename: string): string {
  const i = filename.lastIndexOf(".");
  return i > 0 ? filename.slice(0, i) : filename;
}

export function extOf(filename: string): string {
  const i = filename.lastIndexOf(".");
  return i >= 0 ? filename.slice(i + 1).toLowerCase() : "";
}

const ID_CHARS = "abcdefghijklmnopqrstuvwxyz0123456789";

/**
 * 암호 난수 기반 소문자·숫자 문자열 — 공개 URL에 들어가 추측하기 어려워야 하므로 Math.random을 쓰지 않는다.
 * (Web Crypto는 데스크톱·모바일 옵시디언과 Node 20+에 모두 있다)
 */
export function secureRandomId(len: number): string {
  const bytes = new Uint8Array(len);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c?.getRandomValues) {
    c.getRandomValues(bytes);
  } else {
    for (let i = 0; i < len; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = "";
  // 252 = 36 * 7 — 그 이상은 버려 치우침 없이 고른다
  let i = 0;
  while (out.length < len) {
    if (i >= bytes.length) {
      if (c?.getRandomValues) c.getRandomValues(bytes);
      else for (let j = 0; j < len; j++) bytes[j] = Math.floor(Math.random() * 256);
      i = 0;
    }
    const b = bytes[i++];
    if (b < 252) out += ID_CHARS[b % 36];
  }
  return out;
}

export function randSuffix(len = 4): string {
  return secureRandomId(len);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

/** `img-YYYYMMDD-HHmmss-rand4` — 붙여넣기 이미지 기본 이름 */
export function makeImageBaseName(date: Date, rand: string): string {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  const hh = pad2(date.getHours());
  const mm = pad2(date.getMinutes());
  const ss = pad2(date.getSeconds());
  return `img-${y}${m}${d}-${hh}${mm}${ss}-${rand}`;
}

/** drop/convert처럼 원본 이름이 있을 때 — stem 보존 + 충돌 방지 접미 */
export function makeNamedBaseName(originalName: string, rand: string): string {
  const stem = sanitizeFilename(stemOf(originalName));
  return stem ? `${stem}-${rand}` : `img-${rand}`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * 노트 제목 기반 이름: `{제목}_{n}.{ext}` — n은 기존 파일들의 최대 번호 +1.
 * existingNames에는 대상 폴더의 파일명(경로 제외)들을 넘긴다.
 */
export function nextNoteImageName(noteTitle: string, existingNames: string[], ext: string): string {
  const title = sanitizeFilename(noteTitle) || "img";
  const re = new RegExp(`^${escapeRegExp(title)}_(\\d+)\\.`);
  let max = 0;
  for (const name of existingNames) {
    const m = name.match(re);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${title}_${max + 1}.${ext}`;
}

/**
 * R2 키: `{prefix}/{YYYY}/{MM}/{filename}` — prefix 비면 날짜부터.
 * uid를 주면 `{stem}-{uid}.{ext}`로 붙인다 (0.3.0부터 새 키는 항상 uid 포함).
 * 로컬 폴더 번호만으로는 키가 유일하지 않기 때문이다 — 폴더가 다른 같은 제목 노트, 로컬 백업 끔,
 * 다른 플러그인이 로컬 이름을 바꾼 경우 같은 키에 다른 이미지가 올라가 앞의 이미지를 덮어썼다.
 */
export function makeR2Key(prefix: string, date: Date, filename: string, uid: string | null): string {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const cleanPrefix = prefix.replace(/^\/+|\/+$/g, "");
  let name = filename;
  if (uid) {
    const dot = filename.lastIndexOf(".");
    name = dot > 0 ? `${filename.slice(0, dot)}-${uid}${filename.slice(dot)}` : `${filename}-${uid}`;
  }
  const parts = cleanPrefix ? [cleanPrefix, String(y), m, name] : [String(y), m, name];
  return parts.join("/");
}

/**
 * 공개 URL: base 끝 슬래시 정규화 + 키 인코딩.
 * 괄호·공백까지 인코딩해야 마크다운 `![alt](url)` 문법이 깨지지 않는다 (AWS 규칙과 동일).
 */
export function publicUrlFor(publicBaseUrl: string, key: string): string {
  const base = publicBaseUrl.replace(/\/+$/g, "");
  return `${base}/${awsUriEncode(key, false)}`;
}
