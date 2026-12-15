# a4p-image 이어가기 문서

> ▶▶ 2026-12-15 다음 세션 시작점 — Paste image rename 통합 0.3.0 (개발 볼트 점검·README까지 끝, 실볼트 이관은 사용자 결정 대기)
>
> ① **목표(사용자 원문)**: "Paste image rename 기능을 A4P Image에 통합하여 하나의 플러그인으로 관리할 수 있도록 구현해. 기존 기능과 설정을 보존하고 개발 볼트에서 충분히 검증한 후 실볼트 적용 전 결과를 보고해." + "개발 노트가 완성되면 오른쪽에 코덱스를 열어서 검토를 한 번 받고 개발에 들어가"
>
> ② **끝낸 일**: 개발 노트 [PASTE_RENAME_DEV_NOTE.md](PASTE_RENAME_DEV_NOTE.md)(8절 = Codex 검토 반영 결정, 1~7절보다 우선) · Codex 검토 원문 [PASTE_RENAME_REVIEW_CODEX.md](PASTE_RENAME_REVIEW_CODEX.md) · 0.3.0 구현·빌드(`main.js`, 다시 빌드해도 해시 동일) · vitest 14파일 189개·타입 검사 통과(T01~T28 중 T09·T12·T13·T19 말고는 자동 테스트에도 있음) · 시험 볼트 `dev-test-vault/`(git 제외, 가짜 R2)에서 실제 Obsidian 검증: T01·T02·T03·T04·T05·T06·T09·T10·T12·T13·T14·T19·T25·이름 정리 창·복구 창·설정 화면·갤러리·재시작 · **개발 볼트 점검(12-15 15시, 붙여넣기 없이)**: 0.2.0→0.3.0 재로드, 오류 0·콘솔 경고 0, 저장된 설정 9개 값 그대로(namingScheme `note`), 이름 설정은 0.2.0과 같은 기본값, 명령 11개(0.2.0 ID 8개 모두 유지 + 3개), 설정 화면 7개 절·28개 항목, 갤러리 5카드·썸네일 5개·충돌 경고 0, `data.json`·`index.json` 해시·수정 시각 그대로 · **실볼트 읽기 전용 모의 점검**(0.3.0 코드로 읽기만, 쓰기 함수 막음, 전후 해시 동일): 설정 9개 값 그대로, `index.json` 61개 정상 로드, 충돌 항목은 알려진 5장 한 묶음뿐 · README 0.3.0 개정(바뀐 점·바뀐 기존 동작 13행·이름 규칙·보호·입력별 처리·등록·이름 정리·복구·전환 안내) · 개발 볼트 시험 폴더를 볼트 `.trash/_a4p-image-test/`로 옮김.
>
> ③ **정한 것**: 새 R2 키 `이름-암호난수8자` + 조건부 PUT(`If-None-Match: *`, Cloudflare 문서 원문 확인) · 로컬 저장 실패 시 업로드 중단 + 실패 보관함(메모리) · 링크 변경은 `pendingLinks`(노트 생성 시각·임베드 원문·등록은 본문 지문) · 위치 기반 치환(표 안 `\|`, `![이름|740](url)`) · 보호 대상은 원본 형식·볼트에만 · 감시(watchNative)·R2 없이 처리(handleWithoutR2)는 기본 꺼짐 · 기능 시험은 운영 자격증명 없는 시험 볼트에서(개발 볼트 `data.json`에 운영 R2 자격증명이 있음) · 개발 볼트 화면 캡처는 창이 터미널 뒤에 가려져 옛 화면만 나와서 DOM 점검으로 대신함(사용자 화면을 덮지 않으려고 창을 앞으로 올리지 않음). 보류: Codex 2-8(같은 내용 다른 경로 aliases).
>
> ④ **지금 어디까지**: 최종 보고와 결정 질문(실볼트 이관 / 키 충돌 복구 / Paste image rename 끄는 시점 / 커밋·시험 볼트)까지. **커밋 안 함.**
>
> ⑤ **다음 할 일**(결정에 따라): **이관** = ⓐ 실볼트 `.obsidian/plugins/a4p-image/` 통째 백업(`Claude_결과물/` 아래 날짜 폴더로 복사) → ⓑ `main.js`·`manifest.json`·`styles.css`만 복사(`data.json`·`index.json` 건드리지 않음, 심볼릭 금지) → ⓒ `obsidian vault=csh_remote plugin:reload id=a4p-image` → `dev:errors` → 설정·명령·갤러리(충돌 5장 경고) 확인 → ⓓ 승인 시 시험 노트에 이미지 1장 붙여넣기로 실제 R2 조건부 PUT 확인(연결 테스트 단추는 조건부 PUT을 거치지 않음). 되돌리기 = 백업의 0.2.0 세 파일을 다시 복사. **충돌 복구** = 로컬 `-1.webp`를 새 키로 올리고 노트의 그 URL 1개를 바꾸는 미리보기·승인 명령. **커밋** = 개인정보 점검 후 `ai4pastor/a4p-image`, 릴리스 0.3.0은 이관 확인 뒤.
>
> ⑥ **주의**: 실볼트 배포·실제 R2 업로드·기존 첨부 변경 금지(승인 전). **실볼트 피해 1건**: `261201_심화과정 1주차 Aside 강의안_(이름)` 이미지 5장이 R2 키 `…_(이름)_1.webp` 하나를 공유(0.2.0이 `_1`로 올림 → Paste image rename이 로컬을 `-1`로 바꿈 → 다음 붙여넣기가 또 `_1`을 골라 덮어씀) — 노트의 URL 1개(대체 텍스트 `…-1`)가 5번째 이미지를 보여 줄 가능성, 로컬 백업 `-1~-5.webp`는 온전(크기가 서로 다름), 복구는 별도 승인. 실볼트 Paste image rename은 `handleAllAttachments`·`autoRename` 켜짐, 구분자 `-`. `obsidian://open?path=`는 미등록 볼트를 못 열고 Obsidian을 멈추게 함 → `require('electron').ipcRenderer.sendSync('vault-open', 경로, false)`. 시험 창이 가려지면 모달이 숨은 Settings 창에 열림 → `window.activeWindow=window; window.activeDocument=document`. CLI 명령이 새로 들어오면 열린 설정 창이 닫힘 → 열기·확인·캡처를 eval 하나 안에서. 갤러리 뷰 종류 이름은 `a4p-image-gallery-view`. 셸 명령 글자에 `rm` 낱말(변수명 포함)을 쓰면 삭제 가드 훅이 막음.

> 아래 기록은 7월의 갤러리 작업 당시 상태다.

> 마지막 갱신: 2026-07-11 (세션 클리어 직전)

## 프로젝트 개요

옵시디언에 붙여넣은 이미지를 Cloudflare R2에 자동 업로드하고 노트에 공개 URL을 삽입하는 플러그인. share-note 웹 공유 시 이미지가 보이지 않는 문제 해결이 목적. 상세 아키텍처는 `CLAUDE.md`, 사용법·설정은 `README.md` 참고.

## 완료된 것 (기능 개발 완료 상태)

- 붙여넣기/드롭 → 압축(WebP·EXIF 제거, 기본 켬) → 노트 제목 기반 이름(`제목_1.webp`) → 로컬 백업 + R2 업로드 → URL 삽입. dedup(해시), 오프라인 폴백 + 재시도 커맨드
- R2는 SigV4 직접 서명 (`src/r2/`), 매니페스트 `index.json`이 로컬↔클라우드 매핑 관리
- 일괄 변환(dry-run 승인, `|300` 크기 보존), 이미지 주소 일괄 변경(도메인 전환), 미사용 리포트 + 승인 후 `.trash/` 이동
- 갤러리(`src/gallery-view.ts`): 검색·상태/날짜 필터·실사용처 기준 노트별 그룹·용량 통계, 카드 클릭 → 미리보기 모달(`src/preview-modal.ts`)
- 사이드 패널 삽입은 `src/insert.ts`의 lastMarkdownView 추적 사용 (readwise-search 패턴)
- vitest 53개 통과, dev vault(`~/obsidian_dev_vault`, 심볼릭 링크)에서 실동작 검증 완료
- R2 설정: 버킷 `obsidian-images`, 공개 URL `https://pub-f0b9258e10f0450eac718eeb63717c2e.r2.dev` (dev vault data.json에 입력됨)

## 다음 작업 (이번 세션에서 이어서)

**갤러리·미리보기 모달 디자인 고급화.** 사용자 피드백: "너무 촌스럽다, 고급적이지 않다" — readwise 스타일을 흉내냈지만 부족. 다음 방향 검토:
- 타이포그래피·여백·계층 정돈, 과한 테두리 줄이고 여백 중심의 미니멀 카드
- 썸네일 비율·hover 마이크로 인터랙션 세련되게, 모달 레이아웃(이미지/메타 배치) 재구성
- 사용자의 다른 플러그인(`a4p-readwise-search/styles.css`, `a4p-sermon-desk`)의 디자인 토큰 재검토 후 더 정제된 시안 제시 → **변경 전 시안/방향 승인받기**
- 대상 파일: `styles.css`, `src/gallery-view.ts`, `src/preview-modal.ts`

## 그 외 남은 절차 (개발 아님)

1. **실볼트 이관** (사용자 승인 후): `main.js`+`manifest.json`+`styles.css`를 `~/obsidian_remote/csh_remote/.obsidian/plugins/a4p-image/`에 **복사** (심볼릭 금지) → 설정 입력 → 미사용 리포트로 현황 파악 → 노트 1개 변환 시험 → share-note 확인 → 볼트 전체 변환
2. **Eagle 검증**: 사용자가 Eagle 설치 후 함께 테스트 (코드는 완성)
3. 모바일 실기기 확인
4. OCR 기능은 **하지 않기로 결정됨** (2026-07-11)

## 빌드·테스트

```bash
npm run build   # tsc + esbuild production
npm test        # vitest 53개
```
빌드 후 dev vault에서 플러그인 토글로 리로드.
