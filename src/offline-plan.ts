/**
 * 볼트 사본으로 보여 주기(0.4.0)의 순수 판단 — obsidian import 금지 (vitest가 모킹 없이 실행).
 *
 * 노트에는 공개 주소만 둔다. 클라우드 그림이 안 뜰 때 화면에서만 볼트 사본으로 바꿔 보여 주고,
 * 어떤 그림을 바꿀지·어느 사본을 쓸지는 여기서 정한다. 틀린 그림을 보여 주느니 깨진 그림을 둔다 —
 * 같은 주소를 서로 다른 내용의 기록이 같이 쓰면(겹친 주소) 고르지 않는다.
 */
import type { ManifestEntry } from "./types";

/** 이 시간 넘게 불러오는 중이면 볼트 사본으로 바꾼다 (연결은 됐지만 막힌 와이파이 대비) */
export const SLOW_LOAD_MS = 5000;

/**
 * 비교용 주소 — 프로토콜 + 호스트(소문자) + 디코드한 경로(NFC). 쿼리·해시는 버린다.
 * 노트의 주소는 퍼센트 인코딩돼 있고 한글은 NFC·NFD가 섞일 수 있어, 글자 그대로 비교하면 놓친다.
 * http(s) 주소가 아니면 null.
 */
export function canonicalUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  let path = u.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    // 깨진 퍼센트 인코딩 — 디코드하지 않은 경로로 비교한다
  }
  return `${u.protocol}//${u.host.toLowerCase()}${path.normalize("NFC")}`;
}

type LookupEntry = Pick<ManifestEntry, "url" | "localPath" | "hash" | "createdAt"> & { storedHash?: string };

/**
 * 공개 주소 → 볼트 사본 경로 후보 (최신 기록 먼저).
 * 값이 null이면 그 주소는 서로 다른 내용의 기록이 같이 쓰는 겹친 주소라 사본을 고르지 않는다.
 * 사본이 없는 기록뿐인 주소는 빈 배열.
 */
export function buildLocalLookup(entries: LookupEntry[]): Map<string, string[] | null> {
  const groups = new Map<string, LookupEntry[]>();
  for (const entry of entries) {
    const key = canonicalUrl(entry.url);
    if (!key) continue;
    const list = groups.get(key);
    if (list) list.push(entry);
    else groups.set(key, [entry]);
  }
  const out = new Map<string, string[] | null>();
  for (const [key, list] of groups) {
    const contents = new Set(list.map((e) => e.storedHash ?? e.hash));
    if (contents.size > 1) {
      out.set(key, null);
      continue;
    }
    const paths: string[] = [];
    for (const e of [...list].sort((a, b) => b.createdAt - a.createdAt)) {
      if (e.localPath && !paths.includes(e.localPath)) paths.push(e.localPath);
    }
    out.set(key, paths);
  }
  return out;
}

export interface ImgSnapshot {
  /** 브라우저가 불러오기를 끝냈는가 (성공·실패 모두 true) */
  complete: boolean;
  naturalWidth: number;
  /** 불러오는 중인 것을 처음 본 뒤 지난 시간 */
  pendingForMs: number;
  /** 고유 크기가 없는 SVG는 정상이어도 naturalWidth가 0일 수 있다 */
  isSvg: boolean;
  /** 화면에 들어올 때까지 일부러 안 불러오는 그림 */
  lazy: boolean;
}

/** ok: 그대로 둔다 / wait: 더 기다린다 / swap: 볼트 사본으로 바꾼다 */
export type ImgVerdict = "ok" | "wait" | "swap";

/** 주기 점검에서 그림 하나를 어떻게 할지 — 실패 이벤트를 놓쳤거나(플러그인이 켜지기 전) 오래 걸리는 그림을 잡는다 */
export function judgeImg(s: ImgSnapshot, slowMs: number = SLOW_LOAD_MS): ImgVerdict {
  if (s.complete) {
    if (s.naturalWidth > 0 || s.isSvg) return "ok";
    return "swap";
  }
  if (s.lazy) return "ok";
  return s.pendingForMs >= slowMs ? "swap" : "wait";
}

/**
 * 볼트 안 파일을 가리키는 src인가 — 데스크톱은 app://, 모바일은 capacitor:// 또는 http://localhost.
 * 공개 주소(http·https, localhost 제외)가 아니면 볼트 쪽으로 본다.
 */
export function isLocalResourceSrc(src: string | null | undefined): boolean {
  if (!src) return false;
  if (/^https?:\/\/localhost(?=[:/]|$)/i.test(src.trim())) return true;
  return canonicalUrl(src) === null;
}

/** 주소의 경로가 .svg로 끝나는가 */
export function isSvgUrl(url: string): boolean {
  const key = canonicalUrl(url);
  return !!key && /\.svg$/i.test(key);
}
