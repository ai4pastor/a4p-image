/**
 * 겹친 R2 주소 복구 — 검사(scan)와 실행(execute). 화면은 collision-modal.ts.
 *
 * 검사는 아무것도 바꾸지 않는다. 실행은 미리 본 사실(주소의 지금 내용·로컬 원본·노트 본문)을 다시 확인하고,
 * 같을 때만 다시 올리고 승인한 링크 자리만 바꾼다.
 */
import { TFile } from "obsidian";
import type A4pImagePlugin from "./main";
import type { ManifestEntry } from "./types";
import { contentIdOf } from "./manifest";
import { sha256Hex } from "./r2/sigv4";
import { applyToNote } from "./note-edit";
import type { PositionedReplacement } from "./convert";
import { fileNameOf } from "./uploader";
import {
  CollisionGroup,
  MemberEvidence,
  MemberPlan,
  UrlOccurrence,
  findCollisionGroups,
  findUrlOccurrences,
  guessTarget,
  memberNames,
  planMembers,
} from "./collision-plan";

export interface ScannedMember {
  entry: ManifestEntry;
  plan: MemberPlan;
  name: string;
  localHash: string | null;
  /** 미리보기 썸네일용 — 로컬 원본 바이트 */
  bytes: ArrayBuffer | null;
}

export interface ScannedLink {
  /** 선택을 기억할 열쇠 */
  id: string;
  notePath: string;
  occ: UrlOccurrence;
  /** 줄 내용 (미리보기용) */
  context: string;
  /** 기본으로 고를 항목 — null이면 그대로 둔다 */
  defaultTarget: string | null;
}

export interface ScannedGroup {
  group: CollisionGroup;
  /** 지금 그 주소에서 받은 바이트 — 못 받았으면 null */
  remoteBytes: ArrayBuffer | null;
  remoteHash: string | null;
  ownerId: string | null;
  members: ScannedMember[];
  /** 이미지 임베드로 쓴 곳 — 바꿀 수 있다 */
  links: ScannedLink[];
  /** 그 밖의 형태로 쓴 곳 — 알리기만 한다 */
  others: ScannedLink[];
}

export interface CollisionScan {
  groups: ScannedGroup[];
  /** 링크가 있는 노트의 본문 (미리 볼 때 그대로) — 실행 때 같을 때만 고친다 */
  notes: Map<string, string>;
}

export interface RepairChoices {
  /** 다시 올릴 항목 id */
  reupload: Set<string>;
  /** 링크 id → 보여 줄 항목 id (없으면 그대로) */
  targets: Map<string, string>;
}

export interface RepairReport {
  reuploaded: Array<{ name: string; url: string }>;
  failed: Array<{ name: string; error: string }>;
  linksChanged: number;
  /** 미리 본 뒤 본문이 바뀌어 고치지 않은 노트 */
  notesSkipped: string[];
  /** 주소의 내용이 미리 볼 때와 달라 손대지 않은 묶음 */
  groupsSkipped: string[];
}

async function fetchFirst(plugin: A4pImagePlugin, urls: string[]): Promise<ArrayBuffer | null> {
  for (const url of urls) {
    const got = await plugin.r2.fetchPublic(url);
    if (got) return got;
  }
  return null;
}

/** 겹친 주소 묶음과 노트 속 사용처를 찾는다 — 아무것도 바꾸지 않는다 */
export async function scanCollisions(plugin: A4pImagePlugin): Promise<CollisionScan> {
  const { manifestStore, app, uploader } = plugin;
  const groups = findCollisionGroups(manifestStore.all(), contentIdOf);
  const scanned: ScannedGroup[] = [];

  for (const group of groups) {
    const remoteBytes = await fetchFirst(plugin, group.urls);
    const remoteHash = remoteBytes ? await sha256Hex(remoteBytes) : null;
    const evidence = new Map<string, MemberEvidence>();
    const bytesOf = new Map<string, ArrayBuffer>();
    for (const entry of group.entries) {
      const file = entry.localPath ? app.vault.getAbstractFileByPath(entry.localPath) : null;
      if (!(file instanceof TFile)) {
        evidence.set(entry.id, { localHash: null, localIsOriginal: false });
        continue;
      }
      const buf = await app.vault.readBinary(file);
      const hash = await sha256Hex(buf);
      bytesOf.set(entry.id, buf);
      evidence.set(entry.id, { localHash: hash, localIsOriginal: uploader.isLocalOriginal(entry, file, hash) });
    }
    const plans = planMembers(group, evidence, remoteHash);
    const members: ScannedMember[] = group.entries.map((entry, i) => ({
      entry,
      plan: plans[i],
      name: fileNameOf(entry),
      localHash: evidence.get(entry.id)?.localHash ?? null,
      bytes: bytesOf.get(entry.id) ?? null,
    }));
    const owner = members.find((m) => m.plan.kind === "owner");
    scanned.push({ group, remoteBytes, remoteHash, ownerId: owner?.entry.id ?? null, members, links: [], others: [] });
  }

  const notes = new Map<string, string>();
  if (scanned.length === 0) return { groups: scanned, notes };

  const urlToGroup = new Map<string, ScannedGroup>();
  for (const g of scanned) for (const url of g.group.urls) urlToGroup.set(url, g);
  const allUrls = [...urlToGroup.keys()];

  for (const md of app.vault.getMarkdownFiles()) {
    const cached = await app.vault.cachedRead(md);
    if (!allUrls.some((u) => cached.includes(u))) continue;
    const text = await app.vault.read(md);
    const occs = findUrlOccurrences(text, allUrls);
    if (occs.length === 0) continue;
    notes.set(md.path, text);
    const lines = text.split("\n");
    for (const occ of occs) {
      const g = urlToGroup.get(occ.url);
      if (!g) continue;
      const candidates = g.members
        .filter((m) => m.plan.kind !== "unrecoverable")
        .map((m) => ({ entryId: m.entry.id, names: memberNames(m.entry) }));
      const guessed = occ.kind === "image" ? guessTarget(occ.alt, candidates) : null;
      const guessedPlan = g.members.find((m) => m.entry.id === guessed)?.plan.kind;
      const link: ScannedLink = {
        id: `${md.path}#${occ.start}`,
        notePath: md.path,
        occ,
        context: (lines[occ.line - 1] ?? "").trim().slice(0, 200),
        // 주인을 가리키면 이미 맞는 그림 — 그대로 둔다
        defaultTarget: guessed && guessedPlan === "reupload" ? guessed : null,
      };
      (occ.kind === "image" ? g.links : g.others).push(link);
    }
  }
  return { groups: scanned, notes };
}

/** 기본 선택 — 다시 올릴 수 있는 항목은 모두, 링크는 추정한 대상만 */
export function defaultChoices(scan: CollisionScan): RepairChoices {
  const reupload = new Set<string>();
  const targets = new Map<string, string>();
  for (const g of scan.groups) {
    for (const m of g.members) if (m.plan.kind === "reupload") reupload.add(m.entry.id);
    for (const l of g.links) if (l.defaultTarget) targets.set(l.id, l.defaultTarget);
  }
  return { reupload, targets };
}

/** 승인한 내용만 실행한다 — 미리 본 사실이 그대로일 때만 */
export async function executeCollisionRepair(
  plugin: A4pImagePlugin,
  scan: CollisionScan,
  choices: RepairChoices,
): Promise<RepairReport> {
  const { manifestStore, app, uploader } = plugin;
  const report: RepairReport = { reuploaded: [], failed: [], linksChanged: 0, notesSkipped: [], groupsSkipped: [] };
  const newUrl = new Map<string, string>();

  for (const g of scan.groups) {
    // 1) 주소의 지금 내용이 미리 볼 때와 같은가
    const nowRemote = await fetchFirst(plugin, g.group.urls);
    const nowHash = nowRemote ? await sha256Hex(nowRemote) : null;
    if (nowHash !== g.remoteHash) {
      report.groupsSkipped.push(g.group.r2Key);
      continue;
    }
    // 2) 승인한 항목을 새 주소로
    for (const m of g.members) {
      if (m.plan.kind !== "reupload" || !choices.reupload.has(m.entry.id)) continue;
      const current = manifestStore.get(m.entry.id);
      if (!current || current.r2Key !== g.group.r2Key) {
        report.failed.push({ name: m.name, error: "미리 본 뒤 기록이 바뀌어 건너뜁니다." });
        continue;
      }
      const file = current.localPath ? app.vault.getAbstractFileByPath(current.localPath) : null;
      if (!(file instanceof TFile)) {
        report.failed.push({ name: m.name, error: "로컬 원본을 찾지 못했습니다." });
        continue;
      }
      const buf = await app.vault.readBinary(file);
      if ((await sha256Hex(buf)) !== m.localHash) {
        report.failed.push({ name: m.name, error: "미리 본 뒤 로컬 원본이 바뀌어 건너뜁니다." });
        continue;
      }
      const res = await uploader.reuploadToNewKey(current, buf);
      if (res.ok) {
        newUrl.set(m.entry.id, res.url);
        report.reuploaded.push({ name: m.name, url: res.url });
      } else {
        report.failed.push({ name: m.name, error: res.error });
      }
    }
    // 3) 주인 — 저장 바이트가 확인됐으니 기록해 둔다 (같은 내용 판정이 정확해진다)
    if (g.ownerId && g.remoteHash) {
      const owner = manifestStore.get(g.ownerId);
      if (owner && owner.r2Key === g.group.r2Key && owner.storedHash !== g.remoteHash) {
        manifestStore.update(owner.id, { storedHash: g.remoteHash });
      }
    }
  }

  // 4) 노트 링크 — 노트마다 한 번에, 본문이 미리 볼 때와 같을 때만
  const byNote = new Map<string, PositionedReplacement[]>();
  for (const g of scan.groups) {
    for (const link of g.links) {
      const target = choices.targets.get(link.id);
      const url = target ? newUrl.get(target) : undefined;
      if (!url) continue;
      const list = byNote.get(link.notePath) ?? [];
      list.push({ start: link.occ.start, end: link.occ.end, original: link.occ.url, replacement: url });
      byNote.set(link.notePath, list);
    }
  }
  for (const [path, replacements] of byNote) {
    const note = app.vault.getAbstractFileByPath(path);
    const expected = scan.notes.get(path);
    if (!(note instanceof TFile) || expected === undefined) {
      report.notesSkipped.push(path);
      continue;
    }
    const res = await applyToNote(app, note, expected, replacements);
    if (res.status === "applied") report.linksChanged += res.count;
    else report.notesSkipped.push(path);
  }

  await manifestStore.flush();
  plugin.refreshGalleryViews?.();
  return report;
}
