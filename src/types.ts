export type EntryStatus = "uploaded" | "pending" | "failed";
export type EntryOrigin = "paste" | "drop" | "convert" | "eagle";

/**
 * 아직 실행하지 못한 링크 변경 작업 — 업로드가 끝나면 이 노트의 이 임베드만 공개 URL로 바꾼다.
 * 같은 이미지라는 사실만으로 다른 노트의 변경 권한을 공유하지 않기 위해 노트·임베드 단위로 남긴다.
 * 실행했거나 조건이 맞지 않아 버린 작업은 지운다.
 */
export interface PendingLinkJob {
  /** 링크를 바꿀 노트 */
  notePath: string;
  /** 작업을 만들 때 노트의 생성 시각 — 지우고 같은 경로로 새로 만든 노트를 구분한다 */
  noteCtime: number;
  /** 바꿀 임베드 원문 (작업을 만들 때 노트에 있던 그대로) */
  embeds: string[];
  /** paste-fallback: 업로드 실패로 플러그인이 넣은 로컬 링크 / register: 사용자가 승인한 변환 */
  kind: "paste-fallback" | "register";
  /** register 작업이면 승인 때 노트 본문의 지문 — 본문이 바뀌었으면 자동으로 바꾸지 않고 다시 미리 본다 */
  noteFingerprint?: string;
  createdAt: number;
}

export interface ManifestEntry {
  id: string;
  /** 볼트 상대 경로의 로컬 백업 파일 — 삭제·미백업이면 null */
  localPath: string | null;
  r2Key: string;
  url: string;
  /** 내용 SHA-256 hex — 동일 이미지 재업로드 방지 키 (붙여넣기는 압축 전 입력 기준) */
  hash: string;
  size: number;
  mime: string;
  createdAt: number;
  uploadedAt: number | null;
  status: EntryStatus;
  /** 최초 삽입 노트 경로 — 재시도 치환·갤러리 이동용 */
  sourceNote: string | null;
  origin: EntryOrigin;
  eagleId: string | null;
  /**
   * (0.3.0+, 선택) 실제로 저장·업로드한 바이트의 SHA-256. 압축하면 hash와 다르다.
   * 압축된 로컬 백업을 다시 등록할 때 중복 업로드를 막는 데 쓴다. hash의 의미는 바꾸지 않는다.
   */
  storedHash?: string;
  /** (0.3.0+, 선택) 업로드가 끝나면 실행할 링크 변경 작업. 없으면 재시도 때 링크를 바꾸지 않는다 */
  pendingLinks?: PendingLinkJob[];
  /**
   * (0.3.0+, 선택) 사람에게 보여 줄 파일 이름 — R2 키에는 충돌 방지 식별자가 붙으므로
   * 로컬 백업이 없을 때 갤러리·대체 텍스트가 식별자까지 보이지 않게 따로 둔다.
   */
  name?: string;
  /**
   * (0.3.1+, 선택) 겹친 주소 복구로 떠나온 예전 R2 키들 — 기록용. 예전 객체는 지우지 않는다
   * (다른 항목이 아직 그 주소의 주인이거나, 공유한 웹 페이지가 그 주소를 쓸 수 있다).
   */
  formerR2Keys?: string[];
  /** (0.3.1+, 선택) 겹친 주소 복구로 새 주소에 다시 올린 시각 */
  repairedAt?: number;
}

export interface ManifestData {
  version: 1;
  entries: Record<string, ManifestEntry>;
}

export interface R2Config {
  accountId: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  publicBaseUrl: string;
  keyPrefix: string;
}

/**
 * 업로드 파이프라인 결과.
 * uploaded: 공개 URL 사용
 * local: 볼트에만 저장 — R2 미설정 처리, 보호 대상, 볼트에 이미 있는 같은 파일 연결
 * failed: stage=local이면 로컬 저장 실패로 업로드도 하지 않음.
 *         stage=upload면 업로드 실패 — 로컬 백업을 켰을 때만 localPath가 있다 (백업 끔이면 null)
 */
export type UploadOutcome =
  | {
      status: "uploaded";
      url: string;
      stem: string;
      entryId: string;
      reused: boolean;
      localPath: string | null;
      notices: string[];
    }
  | { status: "local"; localPath: string; stem: string; notices: string[] }
  | {
      status: "failed";
      stage: "local" | "upload";
      localPath: string | null;
      entryId: string | null;
      error: string;
      notices: string[];
    };
