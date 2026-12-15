# Cloudflare R2 연결하기 — 처음 한 번

A4P Image가 이미지를 올려 둘 곳(Cloudflare R2)을 만드는 안내입니다. **한 번만** 하면 됩니다. 두 가지 방법이 있습니다.

- **방법 1 — Aside에게 맡기기 (추천)**: 아래 프롬프트를 Aside 브라우저 채팅에 붙여 넣으면 Aside가 Cloudflare 화면을 대신 눌러 줍니다. 결제·로그인처럼 사람이 할 일만 직접 합니다.
- **방법 2 — 직접 하기**: 10~15분. 화면 이름을 따라 누르면 됩니다.

## 한눈에 보기

```mermaid
flowchart LR
    A["① R2 켜기<br/>처음 한 번 · 무료로 시작"] --> B["② 버킷 만들기<br/>= 이미지 창고"]
    B --> C["③ 공개 주소 켜기<br/>= 창고의 인터넷 주소"]
    C --> D["④ API 열쇠 만들기<br/>= 창고 열쇠 2개"]
    D --> E["⑤ 옵시디언 설정<br/>5칸에 붙여넣기"]
    E --> F["연결 테스트 ✅"]
```

## 받아야 할 것은 5개뿐

옵시디언 → **설정 → A4P Image → Cloudflare R2**에 넣을 값입니다.

| 설정 칸 | 쉬운 뜻 | 어디서 나오나 |
| --- | --- | --- |
| 버킷 이름 | 이미지 창고 이름 | 내가 정한다 (예: `obsidian-images`) |
| 공개 base URL | 창고의 인터넷 주소 | 버킷 → Settings → Public Development URL (`https://pub-….r2.dev`) |
| Account ID | 내 Cloudflare 계정 번호 | R2 개요 화면의 S3 주소 `https://(이 부분).r2.cloudflarestorage.com` |
| Access Key ID | 열쇠 ① | API 토큰을 만들면 나온다 |
| Secret Access Key | 열쇠 ② — **딱 한 번만 보인다** | API 토큰을 만들면 나온다 |

「키 접두사」 칸은 기본값 `obsidian` 그대로 둡니다.

**비용**: R2는 무료 한도로 시작할 수 있습니다. 매달 저장 10GB, 쓰기(Class A) 100만 회, 읽기(Class B) 1,000만 회까지 무료이고, 이미지를 보여 주는 전송료는 받지 않습니다. 무료 한도는 저장 등급 **Standard**에만 적용되니, 버킷을 만들 때 Infrequent Access를 고르지 마세요. ([Cloudflare 요금 문서](https://developers.cloudflare.com/r2/pricing/))

## 방법 1 — Aside에게 맡기기

1. Aside 브라우저에서 [dash.cloudflare.com](https://dash.cloudflare.com)에 로그인합니다. 계정이 없으면 먼저 가입합니다.
2. Aside 채팅에 아래 프롬프트를 **통째로** 붙여 넣습니다.
3. Aside가 멈추고 부르면 그 화면에서 직접 처리하고 「했어」라고 답합니다. 멈추는 곳은 R2 구독·결제 화면, 로그인·본인 확인, 이름 확인입니다.
4. 마지막 화면에서 Aside가 정리해 준 값 4개와, 화면에 보이는 **Secret Access Key**를 옵시디언 설정에 붙여 넣고 **연결 테스트**를 누릅니다.

> Secret Access Key는 비밀번호와 같아서, Aside 대화 기록에 남기지 않고 화면에서 직접 복사하도록 했습니다.

```text
Cloudflare R2를 옵시디언 플러그인 A4P Image용으로 설정해 줘.
이 일은 내 Cloudflare 계정에 "버킷 1개 + 공개 주소 1개 + API 토큰 1개"를 새로 만드는 것이 전부야.

[반드시 지킬 것]
- 결제 정보(카드·PayPal) 입력, 요금제 구매·변경, 약관 동의, 로그인·본인 확인(2단계 인증·로봇 확인) 화면이 나오면 그 자리에서 멈추고 나를 불러. 대신 입력하거나 동의하지 마. 내가 "했어"라고 하면 이어서 해.
- 이미 있는 버킷·토큰·도메인·설정은 지우거나 바꾸지 마. 새로 만드는 것만 해.
- API 토큰 권한은 "Object Read & Write" 하나만, 적용 범위는 이번 버킷 하나만. Admin 권한은 고르지 마.
- Secret Access Key는 대화에 옮겨 적지 말고, 메모·문서·다른 사이트에도 저장하지 마. 토큰 결과 화면은 내가 "복사했어"라고 할 때까지 닫거나 다른 페이지로 옮기지 마. 그 화면을 벗어나면 Secret을 다시 볼 수 없어.
- 화면 이름이 아래와 조금 달라도 같은 뜻의 메뉴를 찾아서 진행해. 확신이 없으면 멈추고 물어봐.

[순서]
1. https://dash.cloudflare.com 에서 Storage & databases > R2 > Overview(R2 object storage)로 가.
   - R2를 처음 쓰는 계정이라 R2 구독(subscription)·checkout 화면이 나오면 멈추고 나를 불러. 구독은 내가 직접 한다.
2. 버킷 목록을 봐.
   - obsidian-images 라는 버킷이 이미 있으면 새로 만들지 말고 그걸 쓸지 나에게 물어봐.
   - 없으면 Create bucket을 눌러 만들어. 이름은 obsidian-images. 그 이름을 쓸 수 없으면 obsidian-images-2처럼 소문자·숫자·하이픈만으로 3~63자 이름을 정해(하이픈으로 시작하거나 끝나면 안 됨). 위치(location)는 기본값 그대로, 기본 저장 등급(default storage class)은 Standard. Infrequent Access는 무료 한도가 없으니 고르지 마.
3. 그 버킷 → Settings → Public Development URL에서 Enable을 누르고, 확인 칸에 allow 를 입력한 뒤 Allow를 눌러.
   - "Public URL Access"가 Allowed로 바뀌면 표시된 공개 주소(https://pub-….r2.dev)를 기록해.
4. R2 Overview로 돌아가 S3 API 주소 https://<계정ID>.r2.cloudflarestorage.com 을 찾아 <계정ID> 부분을 Account ID로 기록해. 화면에 Account ID가 따로 보이면 같은 값인지 확인해.
5. 같은 화면의 API Tokens 옆 Manage(또는 Manage R2 API Tokens)를 눌러 Create Account API token으로 토큰을 만들어. Account API token을 만들 수 없으면 Create User API token으로 해.
   - 토큰 이름: a4p-image-obsidian
   - Permissions: Object Read & Write
   - 버킷 범위: Apply to specific buckets only → 2번의 버킷 하나만
   - 만료 기간 등 나머지는 기본값 그대로
   - 만들기 버튼(Create Account API token 또는 Create API Token)을 눌러.
6. 결과 화면에서 멈춰. Access Key ID를 기록하고, 화면 아래 S3 주소의 계정ID가 4번 값과 같은지 확인해. 이 화면은 닫지 마.
7. 아래 형식으로 정리해서 보여 주고, "Secret Access Key는 지금 이 화면에서 직접 복사해 옵시디언에 붙여 넣으세요. 복사했으면 '복사했어'라고 알려 주세요"라고 말해. 내가 "복사했어"라고 하면 끝내.

A4P Image R2 설정값
- 버킷 이름: …
- 공개 base URL: https://pub-….r2.dev
- Account ID: …
- Access Key ID: …
- Secret Access Key: (결과 화면에서 직접 복사 — 한 번만 보임)
- 키 접두사: obsidian (그대로 두기)
넣을 곳: 옵시디언 → 설정 → A4P Image → Cloudflare R2 → 다 넣은 뒤 '연결 테스트'
```

Claude Code에서 쓰는 사람은 `aside --effort high "…"`로 같은 프롬프트를 맡길 수 있습니다. 다만 결제·로그인 화면에서 멈추므로, 보이는 Aside 창에서 같이 보는 것이 편합니다.

## 방법 2 — 직접 하기

화면 이름은 Cloudflare 공식 문서를 따랐습니다(2026-12 확인). 바뀌어 있으면 같은 뜻의 메뉴를 찾으면 됩니다.

1. **R2 켜기** — [dash.cloudflare.com](https://dash.cloudflare.com) → **Storage & databases → R2 → Overview**. 처음이면 R2 구독(checkout) 절차가 나옵니다. 무료 한도로 시작할 수 있습니다. 결제 정보를 물으면 직접 입력합니다.
2. **버킷 만들기** — **Create bucket** → 이름 입력(예: `obsidian-images` — 소문자·숫자·하이픈, 3~63자) → 위치는 기본값, 기본 저장 등급은 **Standard** → **Create bucket**.
3. **공개 주소 켜기** — 만든 버킷 → **Settings** → **Public Development URL**의 **Enable** → 확인 칸에 `allow` 입력 → **Allow**. **Public URL Access**가 **Allowed**로 바뀌면, 보이는 `https://pub-….r2.dev` 주소를 복사해 둡니다.
4. **Account ID 확인** — R2 **Overview**의 S3 API 주소 `https://(이 부분).r2.cloudflarestorage.com`에서 「이 부분」이 Account ID입니다.
5. **API 열쇠 만들기** — Overview의 **API Tokens** 옆 **Manage** → **Create Account API token** → 권한 **Object Read & Write** → **Apply to specific buckets only**에서 2번 버킷만 → 만들기.
6. **열쇠 복사** — 결과 화면의 **Access Key ID**와 **Secret Access Key**를 바로 옵시디언 설정에 붙여 넣습니다. **Secret은 이 화면을 벗어나면 다시 볼 수 없습니다.**

## 옵시디언에 넣기

1. 옵시디언 → **설정 → 커뮤니티 플러그인 → A4P Image**(톱니) → **Cloudflare R2**.
2. 5칸을 붙여 넣습니다. 앞뒤 공백이 들어가지 않게 주의합니다.
3. **연결 테스트**를 누릅니다. 테스트용 작은 파일을 올렸다가 바로 지우는 검사입니다. `✅ 연결 성공`이 나오면 끝입니다.
4. 노트에 이미지를 하나 붙여 넣어 보고, 노트에 `![이름](https://pub-….r2.dev/…)` 링크가 들어가 그림이 보이는지 확인합니다.

## 막힐 때

| 증상 | 확인할 것 |
| --- | --- |
| `❌ 설정 누락: …` | 그 칸이 비어 있습니다. |
| `HTTP 401`·`HTTP 403` (열쇠·서명 관련 문구) | Access Key ID·Secret Access Key를 공백 없이 다시 붙여 넣습니다. 토큰 권한이 Object Read & Write이고 이 버킷이 범위에 들어 있는지 봅니다. |
| `HTTP 404` (버킷을 찾을 수 없음) | 버킷 이름 오타, 또는 다른 계정의 버킷입니다. |
| 주소를 찾을 수 없음·네트워크 오류 | Account ID를 확인합니다. 플러그인은 `(Account ID).r2.cloudflarestorage.com`으로 접속합니다. |
| 연결 테스트는 되는데 노트의 그림이 안 보임 | 공개 base URL 오타, 또는 버킷 Settings의 Public URL Access가 Allowed가 아닙니다. 이미 넣은 링크의 앞부분은 명령 「이미지 주소 일괄 변경」으로 고칠 수 있습니다. |
| Secret을 못 적고 화면을 닫음 | 다시 볼 수 없습니다. API 토큰을 새로 만들고, 쓰지 않는 예전 토큰은 Cloudflare에서 직접 정리합니다. |
| 그림이 가끔 늦게 뜨거나 `429` | `r2.dev` 주소는 시험용이라 속도 제한이 있습니다. 많이 쓰면 버킷에 내 도메인(Custom domain)을 연결하는 것이 좋습니다. ([Cloudflare 문서](https://developers.cloudflare.com/r2/buckets/public-buckets/)) |

## 안전하게 쓰기

- **Secret Access Key는 비밀번호입니다.** 카톡·메일·노트에 붙여 두지 말고 옵시디언 설정에만 넣습니다.
- 열쇠는 **Object Read & Write + 이 버킷만**으로 만듭니다. 더 넓은 권한은 필요 없습니다.
- 열쇠는 볼트의 `.obsidian/plugins/a4p-image/data.json`에 저장됩니다. 볼트를 공개 저장소(GitHub 등)에 올리지 마세요.
- 올린 이미지는 주소를 아는 누구나 볼 수 있습니다. 민감한 이미지는 붙여넣기 전에 한 번 더 확인하세요.

참고한 공식 문서: [R2 시작하기](https://developers.cloudflare.com/r2/get-started/) · [S3로 시작하기(버킷·API 토큰)](https://developers.cloudflare.com/r2/get-started/s3/) · [API 토큰](https://developers.cloudflare.com/r2/api/tokens/) · [공개 버킷](https://developers.cloudflare.com/r2/buckets/public-buckets/) · [버킷 만들기(이름 규칙)](https://developers.cloudflare.com/r2/buckets/create-buckets/) · [요금](https://developers.cloudflare.com/r2/pricing/)
