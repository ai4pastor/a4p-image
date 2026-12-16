# a4p-image 이어가기 문서

> ▶▶ 2026-12-16 다음 세션 시작점 — 0.3.1 실볼트 적용·피해 복구·R2 온보딩까지 끝 (남은 것: 며칠 사용 뒤 릴리스)
>
> ① **목표(사용자 원문)**: "Paste image rename 기능을 A4P Image에 통합하여 하나의 플러그인으로 관리할 수 있도록 구현해. 기존 기능과 설정을 보존하고 개발 볼트에서 충분히 검증한 후 실볼트 적용 전 결과를 보고해." + "claudflare에서 발급받아야 하는 것들이 복잡하게 느껴지는데 쉽게 정리해서 알려줄 수 없나? readme파일로나" + "프롬프트로 만들어서 그걸 aside브라우져에게 주면 작업을 할 수 있는 형태로 온보딩 파일을 생성해서 넣어두자"
>
> ② **끝낸 일**: 0.3.0 커밋 `f8e71b3` · 0.3.1(겹친 주소 복구 명령·갤러리 겹침 경고) `c7a4c1a` · R2 온보딩 `ac02fb5` — 모두 푸시. **실볼트 = 0.3.1**(이관 전 백업 `Claude_결과물/261215_실볼트 a4p-image 0.2.0 백업/`, git 제외·설정 비밀값 포함). 실제 R2 조건부 PUT 확인(시험 객체, 삭제함) · 실볼트 Paste image rename 끔 · 0.3.0 첫 실제 업로드 정상 · Aside 강의안 키 충돌 피해 복구(-1~-4 새 주소, 노트 489번째 줄 링크 1곳) · [R2_ONBOARDING.md](R2_ONBOARDING.md)(Aside에 붙여 넣는 설정 프롬프트·직접 하기·막힐 때·비용) + README R2 절 5칸 표. Cloudflare 월 $5 = Images & Stream 번들(옛 홈페이지 Stream) → **해지, 2027-01-14 만료**(사용자 승인, Aside로 실행·확인).
>
> ③ **정한 것**: 새 R2 키 식별자 8자 + `If-None-Match: *` · 겹침 복구 = 지금 주소 바이트와 같은 원본은 주소 유지, 나머지는 원본 그대로일 때만 새 키(성공 시에만 항목 변경), 링크는 대체 텍스트로 기본값·고른 자리만 · 온보딩 프롬프트는 결제·로그인에서 멈추고 Secret은 대화에 옮기지 않음(결과 화면에서 직접 복사) · 릴리스(BRAT)는 며칠 사용 뒤(사용자 결정). 제안만 하고 안 고른 것: 온보딩 프롬프트를 Aside로 실화면 시험 · 설정 화면 「Aside용 프롬프트 복사」 단추. 보류: Codex 2-8(aliases).
>
> ④ **지금 어디까지**: 진행 중인 일 없음. 커밋·푸시 끝, 작업 트리 깨끗. 릴리스 안 냄(0.3.0·0.3.1). 홈페이지 레포 RESUME 맨 위에 「Stream 해지 → 롤백 불가」 알림 한 줄을 넣었다(그 파일은 다른 세션 미커밋 중이라 커밋은 홈페이지 갈래 몫).
>
> ⑤ **다음 할 일**: 사용자가 며칠 써 본 뒤 문제 없으면 릴리스 — `gh release create 0.3.1 main.js manifest.json styles.css --repo ai4pastor/a4p-image --title 0.3.1 --notes "Paste image rename 통합·겹친 주소 복구"`(먼저 `git status`·빌드 해시 = 실볼트 설치본 확인). 원하면: 온보딩 프롬프트 Aside 시험(읽기만) · 설정 복사 단추(0.3.2) · 미사용 리포트로 정리 후보 확인(정리는 승인 뒤). 2027-01-14 뒤 Cloudflare 결제에 $5가 없는지 확인. 미검증: Eagle·모바일.
>
> ⑥ **주의**: 실볼트 변경·실제 R2 업로드·Cloudflare 해지/삭제는 승인 뒤에만(결제 화면은 Aside 읽기만). Cloudflare **R2·Teams Free·도메인은 해지 대상 아님**(A4P Image·대시보드 Access·주소). 개발 볼트 `data.json` = 운영 자격증명 → 붙여넣기 시험은 `dev-test-vault/`에서만. 실볼트 CLI는 `obsidian vault=csh_remote …`, eval 실행기는 볼트 이름을 확인하고 멈추게. CLI 명령이 새로 들어오면 열린 모달이 닫힘 → 열기·확인·실행을 eval 하나 안에서. 숨은 탭 뷰는 `leaf.loadIfDeferred()`. 가려진 창은 `capturePage`가 옛 화면. 0.3.x가 바꾼 `index.json`을 0.2.0이 읽는지는 미시험(되돌리기 전 시험 볼트에서). 셸 명령에 `rm` 낱말 금지(삭제 가드).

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
