/**
 * 노트의 임베드를 metadataCache 위치와 함께 읽는다 — 등록·재시도 링크 변경·이름 정리가 같이 쓴다.
 * 위치(offset)는 metadataCache가 본 본문 기준이므로, 고칠 때는 note-edit의 applyToNote로
 * "위치를 계산한 본문과 지금 본문이 같은지"를 꼭 확인한다.
 */
import { App, CachedMetadata, TFile } from "obsidian";
import { PositionedReplacement, markdownImageText, markdownImageTitle } from "./convert";

export interface LocatedEmbed {
  original: string;
  link: string;
  displayText?: string;
  start: number;
  end: number;
  /** 링크가 가리키는 파일 (해석 실패면 null) */
  target: TFile | null;
  /** 표 안의 임베드 — 바꿀 때 세로줄을 `\|`로 */
  inTable: boolean;
}

export function locateEmbeds(app: App, note: TFile, cache: CachedMetadata | null): LocatedEmbed[] {
  const embeds = cache?.embeds ?? [];
  const tables = (cache?.sections ?? []).filter((s) => s.type === "table");
  return embeds.map((e) => {
    const start = e.position.start.offset;
    const end = e.position.end.offset;
    const dest = app.metadataCache.getFirstLinkpathDest(e.link, note.path);
    return {
      original: e.original,
      link: e.link,
      displayText: e.displayText,
      start,
      end,
      target: dest instanceof TFile ? dest : null,
      inTable: tables.some((t) => t.position.start.offset <= start && end <= t.position.end.offset),
    };
  });
}

/** `![[img|300]]`의 "300"처럼 링크 자체와 다른 표시 텍스트만 — 없으면 undefined */
export function altOf(embed: LocatedEmbed, target: TFile): string | undefined {
  const d = embed.displayText;
  if (!d) return undefined;
  if (d === embed.link || d === target.name || d === target.basename || d === target.path) return undefined;
  return d;
}

/** 이 임베드를 공개 URL 이미지로 바꾸는 위치 치환 */
export function urlReplacementFor(embed: LocatedEmbed, target: TFile, fileName: string, url: string): PositionedReplacement {
  return {
    start: embed.start,
    end: embed.end,
    original: embed.original,
    replacement: markdownImageText(fileName, url, altOf(embed, target), {
      inTable: embed.inTable,
      title: markdownImageTitle(embed.original),
    }),
  };
}

/**
 * 노트의 지금 본문(디스크)과 그 본문 기준의 임베드 위치를 함께 읽는다.
 * 캐시가 본문과 어긋나면(위치의 원문이 다르면) 그 임베드는 빼고 mismatched로 센다.
 */
export async function readNoteWithEmbeds(
  app: App,
  note: TFile,
): Promise<{ content: string; embeds: LocatedEmbed[]; mismatched: number }> {
  const content = await app.vault.read(note);
  const all = locateEmbeds(app, note, app.metadataCache.getFileCache(note));
  const embeds = all.filter((e) => content.slice(e.start, e.end) === e.original);
  return { content, embeds, mismatched: all.length - embeds.length };
}
