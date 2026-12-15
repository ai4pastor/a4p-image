/**
 * '현재 노트의 이미지 이름 정리' 계획 — 순수 모듈 (obsidian import 금지, vitest 직접 실행 대상).
 *
 * 바꿀 수 있는 것은 "이 노트만 쓰는 이미지"뿐이다. 다른 노트·캔버스가 쓰거나, 링크가 아닌 방식(HTML <img>,
 * 코드 블록 등)으로 이름이 적혀 있어 이름을 바꾸면 깨질 수 있는 파일은 제외한다.
 * 미리보기 때 정한 이름(시간·난수 포함)을 실행 때 그대로 쓴다.
 */
import { stemOf } from "./filename";
import { NameReservations, NamingRuleSettings, ProtectMatch, decideImageName, matchesPasteRule, nameKey } from "./naming";

export interface RenameCandidate {
  path: string;
  name: string;
  folder: string;
  ext: string;
  /** 이 노트 안에서 이 파일을 가리키는 링크·임베드 수 */
  refsHere: number;
  /** 이 파일을 링크로 가리키는 다른 노트 (리포트 노트 제외) */
  otherNotes: string[];
  /** 원문 언급 수가 링크 수보다 많은 노트 — HTML·코드 블록 등 추적되지 않는 참조 */
  untrackedIn: string[];
  /** 캔버스에서 쓰는 횟수 */
  canvasRefs: number;
  protect: ProtectMatch | null;
  registered: "uploaded" | "pending" | "failed" | null;
}

export interface RenameRow {
  path: string;
  from: string;
  folder: string;
  /** 바꿀 이름 — 바꿀 수 없으면 null */
  to: string | null;
  selectable: boolean;
  /** 제외 사유 */
  reason?: string;
  /** 참고 (등록됨 등) */
  note?: string;
  refsHere: number;
}

export interface RenamePlanInput {
  notePath: string;
  /** 노트 안 등장 순서 */
  candidates: RenameCandidate[];
  /** 폴더 → 지금 있는 파일 이름 */
  folderNames: Map<string, string[]>;
  rules: NamingRuleSettings;
  imageExts: string[];
  /** 옵시디언 '내부 링크 자동 업데이트' */
  linksAutoUpdate: boolean;
  now: Date;
  rand?: () => string;
}

/** 원문에서 이 파일 이름이 몇 번 나오는가 — 그대로·URL 인코딩·공백 %20 형태를 함께 센다 (겹치지 않게) */
export function countNameMentions(content: string, name: string): number {
  const forms = new Set<string>([name, name.normalize("NFC"), name.normalize("NFD")]);
  for (const f of [...forms]) {
    try {
      forms.add(encodeURI(f));
    } catch {
      // 잘못된 대리 문자 — 건너뜀
    }
    forms.add(f.replace(/ /g, "%20"));
  }
  let total = 0;
  for (const form of forms) {
    if (!form) continue;
    let i = content.indexOf(form);
    while (i >= 0) {
      total++;
      i = content.indexOf(form, i + form.length);
    }
  }
  return total;
}

export function planRenames(input: RenamePlanInput): RenameRow[] {
  const { notePath, rules, imageExts, now } = input;
  const reservations = new NameReservations();
  const rows: RenameRow[] = [];
  for (const c of input.candidates) {
    const base = { path: c.path, from: c.name, folder: c.folder, refsHere: c.refsHere };
    const exclude = (reason: string): RenameRow => ({ ...base, to: null, selectable: false, reason });
    if (!input.linksAutoUpdate) {
      rows.push(exclude("옵시디언 '내부 링크 자동 업데이트'가 꺼져 있어 바꾸지 않습니다."));
      continue;
    }
    if (c.protect) {
      rows.push(exclude(`보호 대상(${c.protect.reason === "prefix" ? "이름" : "폴더"}: ${c.protect.match})`));
      continue;
    }
    if (c.otherNotes.length > 0) {
      rows.push(exclude(`다른 노트 ${c.otherNotes.length}개도 쓰는 이미지라 이 노트 기준으로 바꾸지 않습니다.`));
      continue;
    }
    if (c.canvasRefs > 0) {
      rows.push(exclude("캔버스에서도 쓰는 이미지입니다."));
      continue;
    }
    if (c.untrackedIn.length > 0) {
      rows.push(exclude("링크가 아닌 방식(HTML·코드 등)으로도 이름이 적혀 있어 바꾸면 깨질 수 있습니다."));
      continue;
    }
    if (matchesPasteRule(c.name, notePath, rules)) {
      rows.push(exclude("이미 규칙에 맞는 이름입니다."));
      continue;
    }
    const existing = (input.folderNames.get(c.folder) ?? []).filter((n) => n !== c.name);
    const taken = [...existing, ...reservations.namesIn(c.folder)];
    const decision = decideImageName(
      { kind: "rename", originalName: c.name, ext: c.ext, notePath, taken, imageExts, now, rand: input.rand },
      rules,
    );
    if (decision.rule !== "note-template" && decision.rule !== "timestamp") {
      rows.push(exclude(decision.reason ?? "이 노트의 규칙으로 이름을 만들 수 없습니다."));
      continue;
    }
    if (nameKey(decision.name) === nameKey(c.name)) {
      rows.push(exclude("이미 규칙에 맞는 이름입니다."));
      continue;
    }
    reservations.tryReserve(c.folder, decision.name);
    rows.push({
      ...base,
      to: decision.name,
      selectable: true,
      note: c.registered === "uploaded" ? "클라우드 등록됨 — 공개 주소는 바뀌지 않습니다." : undefined,
    });
  }
  return rows;
}

/** 표시용 — 확장자 없는 이름 */
export function displayStem(name: string): string {
  return stemOf(name);
}
