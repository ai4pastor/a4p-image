/**
 * 겹친 R2 주소 복구 계획 — 순수 모듈 (obsidian import 금지, vitest 직접 실행 대상).
 *
 * 0.2.x를 Paste image rename(Handle all attachments)과 같이 쓰면 A4P가 `노트_1`로 올린 뒤 그 플러그인이
 * 로컬 이름을 `노트-1`로 바꾸고, 다음 붙여넣기에서 A4P가 비어 보이는 `노트_1`을 다시 골라 같은 R2 키에 덮어썼다.
 * 그 결과 서로 다른 그림의 항목 여럿이 한 키를 같이 쓰고, 그 주소는 마지막으로 올린 그림만 보여 준다.
 *
 * 복구 원칙
 * 1. 지금 그 주소의 내용과 로컬 원본이 같은 항목 = 주인 → 주소를 그대로 쓴다.
 * 2. 나머지 중 로컬 원본이 업로드 때 바이트 그대로인 항목 → 새 주소로 다시 올린다.
 * 3. 로컬 원본이 없거나 바뀐 항목 → 되살릴 바이트가 없으니 복구하지 않는다(알리기만).
 * 4. 노트 속 그 주소 링크는 사용자가 고른 그림의 새 주소로만 바꾼다. 기본값은 대체 텍스트로 추정하고, 모르면 그대로 둔다.
 * 5. 예전 주소의 객체는 지우지 않는다.
 */
import type { ManifestEntry } from "./types";

/** 갤러리·미리보기에서 겹친 주소 항목을 알릴 때 쓰는 문구 */
export const COLLIDED_HINT =
  "주소 겹침 — 0.2.x 때 다른 이미지와 같은 R2 주소에 올라가 다른 그림이 보일 수 있습니다. 명령 '주소가 겹친 이미지 복구'로 고치세요.";
export const COLLIDED_INSERT_REFUSED =
  "이 이미지의 주소는 0.2.x 때 다른 이미지와 겹쳐 다른 그림을 보여 줄 수 있어 넣지 않았습니다. 명령 '주소가 겹친 이미지 복구'로 먼저 고치세요.";

export interface CollisionGroup {
  r2Key: string;
  /** 대표 주소 (가장 나중에 올린 항목의 URL) */
  url: string;
  /** 같은 키의 모든 URL 표기 (공개 주소를 바꾼 적이 있으면 여럿일 수 있다) */
  urls: string[];
  /** 올린 순서 */
  entries: ManifestEntry[];
}

const uploadedOrder = (e: ManifestEntry): number => e.uploadedAt ?? e.createdAt;

/** 같은 R2 키를 서로 다른 내용의 항목이 같이 쓰는 묶음 */
export function findCollisionGroups(entries: ManifestEntry[], contentId: (e: ManifestEntry) => string): CollisionGroup[] {
  const byKey = new Map<string, ManifestEntry[]>();
  for (const e of entries) {
    if (!e.r2Key || e.status !== "uploaded") continue;
    const list = byKey.get(e.r2Key) ?? [];
    list.push(e);
    byKey.set(e.r2Key, list);
  }
  const groups: CollisionGroup[] = [];
  for (const [r2Key, list] of byKey) {
    if (list.length < 2 || new Set(list.map(contentId)).size < 2) continue;
    const sorted = [...list].sort((a, b) => uploadedOrder(a) - uploadedOrder(b) || a.createdAt - b.createdAt);
    const urls = [...new Set(sorted.map((e) => e.url).filter(Boolean))].reverse();
    groups.push({ r2Key, url: sorted[sorted.length - 1].url, urls, entries: sorted });
  }
  return groups.sort((a, b) => a.r2Key.localeCompare(b.r2Key));
}

/** 묶음 안 한 항목에 대해 확인한 사실 */
export interface MemberEvidence {
  /** 로컬 원본 바이트의 SHA-256 — 로컬 파일이 없으면 null */
  localHash: string | null;
  /** 로컬 원본이 업로드 때 바이트 그대로라고 확정할 수 있는가 */
  localIsOriginal: boolean;
}

export type MemberPlan =
  /** 지금 주소의 내용이 이 항목의 로컬 원본과 같다 — 주소 그대로 */
  | { kind: "owner"; entryId: string }
  /** 로컬 원본을 새 주소로 다시 올린다 */
  | { kind: "reupload"; entryId: string }
  /** 되살릴 바이트가 없다 */
  | { kind: "unrecoverable"; entryId: string; reason: string };

/**
 * 묶음 안 항목마다 할 일을 정한다.
 * remoteHash는 지금 그 주소에서 받은 바이트의 해시 — 받지 못했으면 null(주인을 정하지 않는다).
 * 로컬 원본이 지금 주소의 내용과 같으면 업로드 때 그대로인지와 상관없이 주인이다(이미 맞는 그림이 보이고 있다).
 */
export function planMembers(
  group: CollisionGroup,
  evidence: Map<string, MemberEvidence>,
  remoteHash: string | null,
): MemberPlan[] {
  return group.entries.map((e): MemberPlan => {
    const ev = evidence.get(e.id);
    if (remoteHash && ev?.localHash === remoteHash) return { kind: "owner", entryId: e.id };
    if (!ev || ev.localHash === null) {
      return { kind: "unrecoverable", entryId: e.id, reason: "로컬 원본이 없어 이 그림을 되살릴 수 없습니다." };
    }
    if (!ev.localIsOriginal) {
      return { kind: "unrecoverable", entryId: e.id, reason: "로컬 파일이 업로드 뒤 바뀐 것 같아 자동으로 올리지 않습니다." };
    }
    return { kind: "reupload", entryId: e.id };
  });
}

// ─── 노트 속 링크 찾기 ──────────────────────────────────────────

export interface UrlOccurrence {
  /** URL 글자의 시작·끝 (본문 오프셋) — 이 구간만 바꾼다 */
  start: number;
  end: number;
  url: string;
  /** image: `![대체 텍스트](URL)` 이미지 임베드, other: 그 밖의 형태(일반 링크·HTML·맨 주소) */
  kind: "image" | "other";
  /** 이미지 임베드의 대체 텍스트 (`![여기|300](…)`의 `여기|300`) */
  alt: string | null;
  /** 1부터 세는 줄 번호 */
  line: number;
}

/** 코드 블록(``` ~~~)과 인라인 코드(`…`) 구간 — 이 안의 주소는 예시일 수 있어 건드리지 않는다 */
export function codeRanges(text: string): Array<[number, number]> {
  const ranges: Array<[number, number]> = [];
  const fence = /^( {0,3})(`{3,}|~{3,})[^\n]*$/gm;
  let open: { start: number; marker: string } | null = null;
  for (const m of text.matchAll(fence)) {
    const at = m.index ?? 0;
    const marker = m[2];
    if (!open) {
      open = { start: at, marker };
    } else if (marker[0] === open.marker[0] && marker.length >= open.marker.length && m[0].trim() === marker) {
      ranges.push([open.start, at + m[0].length]);
      open = null;
    }
  }
  if (open) ranges.push([open.start, text.length]);
  const inFence = (i: number) => ranges.some(([a, b]) => i >= a && i < b);
  for (const m of text.matchAll(/``[^\n]+?``|`[^`\n]+`/g)) {
    const at = m.index ?? 0;
    if (!inFence(at)) ranges.push([at, at + m[0].length]);
  }
  return ranges;
}

const lineAt = (text: string, offset: number): number => {
  let line = 1;
  for (let i = 0; i < offset; i++) if (text.charCodeAt(i) === 10) line++;
  return line;
};

/** URL 뒤에 주소 글자가 이어지면 다른 주소다 (…_1.webp 와 …_1.webp?x 구분) */
const URL_CHAR = /[A-Za-z0-9%._~\-/?#=&+]/;

/**
 * 본문에서 주어진 URL들이 나오는 자리. 코드 안은 뺀다.
 * 이미지 임베드는 `![대체](URL)`·`![대체](<URL>)`·`![대체](URL "제목")` 형태를 알아본다.
 */
export function findUrlOccurrences(text: string, urls: string[]): UrlOccurrence[] {
  const code = codeRanges(text);
  const inCode = (i: number) => code.some(([a, b]) => i >= a && i < b);
  const wanted = new Set(urls.filter(Boolean));
  const out: UrlOccurrence[] = [];
  const taken = new Set<number>();

  const image = /!\[([^\]\n]*)\]\(\s*(<)?([^)\s>]+)>?(?:\s+"[^"\n]*")?\s*\)/g;
  for (const m of text.matchAll(image)) {
    const target = m[3];
    if (!wanted.has(target)) continue;
    const at = m.index ?? 0;
    if (inCode(at)) continue;
    const start = at + m[0].indexOf(target, 2 + m[1].length);
    taken.add(start);
    out.push({ start, end: start + target.length, url: target, kind: "image", alt: m[1], line: lineAt(text, start) });
  }

  for (const url of wanted) {
    let from = 0;
    for (;;) {
      const start = text.indexOf(url, from);
      if (start < 0) break;
      from = start + url.length;
      if (taken.has(start) || inCode(start)) continue;
      const next = text.charAt(start + url.length);
      if (next && URL_CHAR.test(next)) continue;
      out.push({ start, end: start + url.length, url, kind: "other", alt: null, line: lineAt(text, start) });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

// ─── 링크마다 보여 줄 그림 추정 ──────────────────────────────────────────

const normalizeName = (s: string): string => s.normalize("NFC").trim().toLowerCase();

/** 파일 이름에서 확장자를 뗀 것 */
const stem = (name: string): string => {
  const base = name.split("/").pop() ?? name;
  const dot = base.lastIndexOf(".");
  return dot > 0 ? base.slice(0, dot) : base;
};

/** 대체 텍스트와 견줄 항목의 이름들 — 로컬 파일 이름, 기록한 표시 이름 */
export function memberNames(entry: Pick<ManifestEntry, "localPath" | "name">): string[] {
  const names = new Set<string>();
  if (entry.localPath) names.add(stem(entry.localPath));
  if (entry.name) names.add(stem(entry.name));
  return [...names].filter(Boolean);
}

/**
 * 대체 텍스트(`이름|300`이면 `이름`)가 정확히 한 항목의 이름과 같으면 그 항목.
 * 여럿이거나 없으면 null — 그 링크는 기본으로 그대로 둔다.
 */
export function guessTarget(alt: string | null, members: Array<{ entryId: string; names: string[] }>): string | null {
  if (!alt) return null;
  const pipe = alt.lastIndexOf("|");
  // 표 안에서는 `이름\|300`으로 쓴다 — 구분자 앞의 \도 뗀다
  const head = pipe >= 0 && /^\s*\d+(x\d+)?\s*$/.test(alt.slice(pipe + 1)) ? alt.slice(0, pipe).replace(/\\$/, "") : alt;
  const key = normalizeName(head);
  if (!key) return null;
  const hits = members.filter((m) => m.names.some((n) => normalizeName(n) === key));
  return hits.length === 1 ? hits[0].entryId : null;
}
