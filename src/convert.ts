/** 순수 모듈 — obsidian import 금지 (vitest 직접 실행 대상) */
import { stemOf } from "./filename";

export interface EmbedRef {
  notePath: string;
  /** 노트 원문에 등장하는 임베드 텍스트 그대로 (예: `![[img.png|300]]`) */
  original: string;
  /** 임베드가 가리키는 볼트 상대 이미지 경로 */
  imagePath: string;
  /** `![[img.png|300]]`의 "300" 같은 표시 텍스트(크기·캡션) — 변환 후에도 보존 */
  alt?: string;
  /** 노트 본문에서 이 임베드의 시작·끝 오프셋 (metadataCache 위치) — 그 자리만 바꾼다 */
  start?: number;
  end?: number;
}

export interface ConvertPlan {
  /** 노트 경로 → 그 노트의 변환 대상 목록 */
  byNote: Map<string, EmbedRef[]>;
  /** 대상 이미지 경로(중복 제거) */
  imagePaths: string[];
  totalEmbeds: number;
}

export function buildConvertPlan(refs: EmbedRef[]): ConvertPlan {
  const byNote = new Map<string, EmbedRef[]>();
  const imageSet = new Set<string>();
  for (const ref of refs) {
    const list = byNote.get(ref.notePath) ?? [];
    list.push(ref);
    byNote.set(ref.notePath, list);
    imageSet.add(ref.imagePath);
  }
  return { byNote, imagePaths: [...imageSet], totalEmbeds: refs.length };
}

/** 이미지별로 몇 개 노트·몇 개 참조에서 쓰이는가 (선택한 노트 안에서) */
export function summarizeByImage(refs: EmbedRef[]): Map<string, { notes: Set<string>; refs: number }> {
  const out = new Map<string, { notes: Set<string>; refs: number }>();
  for (const ref of refs) {
    const cur = out.get(ref.imagePath) ?? { notes: new Set<string>(), refs: 0 };
    cur.notes.add(ref.notePath);
    cur.refs++;
    out.set(ref.imagePath, cur);
  }
  return out;
}

/** 표시 폭 표기인가 — `300`, `300x200` */
export function isSizeSpec(text: string): boolean {
  return /^\d+(x\d+)?$/.test(text.trim());
}

function escapeAlt(text: string): string {
  return text.replace(/([[\]])/g, "\\$1");
}

export interface ImageTextOptions {
  /** 표 안의 임베드 — 세로줄을 `\|`로 써야 표 칸이 깨지지 않는다 */
  inTable?: boolean;
  /** Markdown 이미지의 제목 `![a](b "제목")` — 변환 후에도 보존 */
  title?: string;
}

/**
 * 로컬 임베드를 공개 URL 이미지 문법으로 바꾼 텍스트.
 * `![[img.png]]` → `![img](url)` · `![[img.png|300]]` → `![img|300](url)` (표시 폭 보존)
 * `![[img.png|캡션]]` → `![캡션](url)` · `![[img.png|캡션|300]]` → `![캡션|300](url)`
 * 표 안이면 세로줄을 `\|`로 쓴다.
 */
export function markdownImageText(filename: string, url: string, alt?: string, opts: ImageTextOptions = {}): string {
  const bar = opts.inTable ? "\\|" : "|";
  const stem = stemOf(filename);
  const parts = (alt ?? "")
    .split(/\\?\|/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
  let altText: string;
  if (parts.length === 0) {
    altText = escapeAlt(stem);
  } else if (parts.length === 1 && isSizeSpec(parts[0])) {
    altText = `${escapeAlt(stem)}${bar}${parts[0]}`;
  } else {
    altText = parts.map(escapeAlt).join(bar);
  }
  const title = opts.title ? ` "${opts.title.replace(/"/g, '\\"')}"` : "";
  return `![${altText}](${url}${title})`;
}

/** `![alt](경로 "제목")` 원문에서 제목만 꺼낸다 — 없으면 undefined */
export function markdownImageTitle(original: string): string | undefined {
  const m = original.match(/^!\[[^\]]*\]\((?:<[^>]*>|[^\s)]+)\s+(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|\(([^)]*)\))\s*\)$/);
  if (!m) return undefined;
  return (m[1] ?? m[2] ?? m[3])?.replace(/\\(["'])/g, "$1");
}

/**
 * 노트 본문 지문 (동기 계산 — vault.process 콜백 안에서도 쓴다).
 * 승인할 때와 실행할 때 본문이 같은지 확인하는 용도다. 암호 해시가 아니다.
 */
export function fingerprint(text: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}-${text.length.toString(36)}`;
}

export interface PositionedReplacement {
  start: number;
  end: number;
  /** 그 자리에 있어야 하는 원문 — 다르면(노트가 바뀜) 건드리지 않는다 */
  original: string;
  replacement: string;
}

/**
 * 정확한 위치만 치환한다. 같은 문자열이 코드 블록·설명·접힌 기록에 있어도 건드리지 않는다.
 * 위치의 원문이 예상과 다르거나 앞의 치환과 겹치면 건너뛰고 skipped로 돌려준다.
 */
export function applyPositionedReplacements(
  content: string,
  replacements: PositionedReplacement[],
): { content: string; count: number; skipped: PositionedReplacement[] } {
  const sorted = [...replacements].sort((a, b) => b.start - a.start);
  const skipped: PositionedReplacement[] = [];
  let next = content;
  let count = 0;
  let lowestStart = Number.POSITIVE_INFINITY;
  for (const r of sorted) {
    const valid =
      r.start >= 0 &&
      r.end > r.start &&
      r.end <= next.length &&
      r.end <= lowestStart &&
      next.slice(r.start, r.end) === r.original;
    if (!valid || r.original === r.replacement) {
      if (r.original !== r.replacement) skipped.push(r);
      continue;
    }
    next = next.slice(0, r.start) + r.replacement + next.slice(r.end);
    lowestStart = r.start;
    count++;
  }
  return { content: next, count, skipped };
}

/**
 * (이전 방식) 문자열 전체 치환 — 같은 문자열이 코드 블록에 있어도 바꾸므로 0.3.0부터 노트 변환에는 쓰지 않는다.
 * 위치 정보가 없는 오래된 호출을 위해 남겨 둔다.
 */
export function applyReplacements(
  content: string,
  replacements: Array<{ original: string; replacement: string }>,
): { content: string; count: number } {
  let next = content;
  let count = 0;
  for (const { original, replacement } of replacements) {
    if (!original || original === replacement) continue;
    if (next.includes(original)) {
      const parts = next.split(original);
      count += parts.length - 1;
      next = parts.join(replacement);
    }
  }
  return { content: next, count };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
