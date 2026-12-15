/**
 * 붙여넣기·드롭 입력 판정 — 순수 모듈 (obsidian import 금지, vitest 직접 실행 대상).
 *
 * 플러그인이 직접 처리하는 것은 "이미지 파일만 있는 입력"뿐이다. 본문이 함께 있는 입력을 가로채면
 * Word·웹 페이지의 서식과 글을 잃기 때문이다. 다만 아래는 이미지 하나를 나타내는 부속 정보라 본문으로 보지 않는다.
 * - 브라우저 "이미지 복사": 그림 하나만 담은 HTML(`<img src=…>`)
 * - Finder 파일 복사·드롭: 파일 이름이나 경로만 담은 텍스트, file:// 주소 목록
 */
import { extOf } from "./filename";

const KNOWN_IMAGE_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "image/bmp": "bmp",
  "image/avif": "avif",
};

export interface TransferFile {
  name: string;
  type: string;
  size: number;
}

export interface TransferInput {
  kind: "paste" | "drop";
  files: TransferFile[];
  /** text/plain */
  plain: string;
  /** text/html */
  html: string;
  /** text/uri-list */
  uriList: string;
  /** 설정의 이미지 확장자 목록 */
  imageExtensions: string[];
}

export type TransferDecision =
  /** 플러그인이 직접 처리 — 이미지 파일만 있음 */
  | { action: "handle"; images: number }
  /** 옵시디언 기본 처리 — 이미지 파일이 들어 있지만 다른 내용이 섞임 (감시 기능의 후보) */
  | { action: "native-with-images"; images: number; reason: string }
  /** 관여하지 않음 — 이미지 파일이 없다 (글·URL 문자열·PDF만 등) */
  | { action: "ignore" };

/** 저장할 확장자 — MIME이 알려진 이미지이거나 이름의 확장자가 설정 목록에 있을 때만. 모르면 null (PNG로 둔갑시키지 않는다) */
export function imageExtFor(file: TransferFile, imageExtensions: string[]): string | null {
  const byMime = KNOWN_IMAGE_MIME[file.type.toLowerCase()];
  if (byMime) return byMime;
  const byName = extOf(file.name);
  return byName && imageExtensions.includes(byName) ? byName : null;
}

/** 그림 하나(또는 파일 수만큼)만 담은 HTML인가 — 본문 글자가 하나라도 있으면 아니다 */
export function isImageOnlyHtml(html: string, maxImages = 1): boolean {
  const body = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<meta\b[^>]*>/gi, "");
  const images = (body.match(/<img\b[^>]*>/gi) ?? []).length;
  if (images > maxImages) return false;
  const text = body
    .replace(/<[^>]+>/g, " ")
    .replace(/&(nbsp|#160|#xa0);/gi, " ")
    .replace(/&[#a-z0-9]+;/gi, "x")
    .trim();
  return text === "";
}

/** 주소만 있는 텍스트인가 (http·https·file·data·blob) */
export function isUrlOnlyText(text: string): boolean {
  const tokens = text.split(/\s+/).filter(Boolean);
  return tokens.length > 0 && tokens.every((t) => /^(https?|file|data|blob):\S+$/i.test(t));
}

/** 파일 이름·경로만 되풀이한 텍스트인가 (Finder 파일 복사) */
export function isFileNameEcho(text: string, files: TransferFile[]): boolean {
  const names = files.map((f) => f.name.normalize("NFC")).filter(Boolean);
  if (names.length === 0) return false;
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trim().normalize("NFC"))
    .filter(Boolean);
  return (
    lines.length > 0 &&
    lines.every((line) => names.some((n) => line === n || line.endsWith(`/${n}`) || line.endsWith(`\\${n}`)))
  );
}

export function classifyTransfer(input: TransferInput): TransferDecision {
  const images = input.files.filter((f) => f.type.toLowerCase().startsWith("image/"));
  if (images.length === 0) return { action: "ignore" };
  if (images.length !== input.files.length) {
    return { action: "native-with-images", images: images.length, reason: "이미지가 아닌 파일이 섞여 있습니다." };
  }
  if (images.some((f) => imageExtFor(f, input.imageExtensions) === null)) {
    return { action: "native-with-images", images: images.length, reason: "알 수 없는 이미지 형식이 있습니다." };
  }
  const plain = input.plain.trim();
  if (plain && !isUrlOnlyText(plain) && !isFileNameEcho(plain, input.files)) {
    return { action: "native-with-images", images: images.length, reason: "글이 함께 들어 있습니다." };
  }
  const html = input.html.trim();
  if (html && !isImageOnlyHtml(html, images.length)) {
    return { action: "native-with-images", images: images.length, reason: "서식 있는 본문이 함께 들어 있습니다." };
  }
  const uriList = input.uriList.trim();
  if (uriList && !uriList.split(/\r?\n/).every((l) => l.startsWith("#") || isUrlOnlyText(l))) {
    return { action: "native-with-images", images: images.length, reason: "주소 목록에 다른 내용이 있습니다." };
  }
  return { action: "handle", images: images.length };
}

/**
 * 본문에 적힌 이미지 임베드의 링크 대상 (넉넉하게 — 코드 블록 안 것도 포함).
 * 감시 기능이 "이벤트 직전에 이미 있던 임베드"를 넉넉히 잡아 자동 변경을 줄이는 데 쓴다.
 */
export function extractEmbedTargets(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(/!\[\[([^\]|#^]+)(?:[#^][^\]|]*)?(?:\|[^\]]*)?\]\]/g)) {
    out.push(m[1].trim());
  }
  for (const m of text.matchAll(/!\[[^\]]*\]\((<[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    let target = m[1];
    if (target.startsWith("<")) target = target.slice(1, -1);
    try {
      target = decodeURI(target);
    } catch {
      // 잘못된 % 인코딩은 그대로
    }
    out.push(target.trim());
  }
  return out;
}
