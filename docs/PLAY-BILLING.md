# 구글 플레이 인앱결제 (Play Billing) — 연동 구조와 남은 단계

> 2026-11-15 기준. 앱은 **무료 다운로드 + 인앱결제(구독·크레딧)** 모델입니다.
> 이 문서는 "이미 코드에 들어간 것"과 "Console·기기에서만 할 수 있는 것"을 구분합니다.

## 1. 왜 이 모델인가

- 구글은 TWA(PWA 래핑) 앱에 대해 **다운로드에 돈을 받지 말고** 기능·콘텐츠를 인앱결제·구독으로 팔라고 안내합니다(Chrome for Developers, *Use Play Billing in your Trusted Web Activity*).
- 웹(emotihak.com)은 같은 서비스가 무료로 열려 있어 유료 다운로드는 차별화가 되지 않고, 결제정책 위반 소지도 있었습니다.
- 그래서 앱 안에서 판매하는 디지털 재화는 전부 Play Billing 으로 보내고, 웹의 토스 결제는 앱 밖 결제로 유지합니다.

## 2. 코드에 들어간 것

| 위치 | 역할 |
|---|---|
| `src/lib/play-products.ts` | 상품 ID 상수(구독 1종·크레딧 1종). 서버·클라이언트 공용, 환경변수 미사용 |
| `src/lib/play-billing.ts` | 브라우저 측 골격: `getDigitalGoodsService('https://play.google.com/billing')` → `getDetails` → `PaymentRequest` → 구매 토큰을 서버로 전송. **화면에서 자격을 열지 않는다** |
| `src/components/payments/PlayBillingButton.tsx` | 구매 버튼 + '이전 구매 복원'. 상품이 콘솔에 없으면 "준비 중"으로 비활성 |
| `src/components/payments/PlayBillingPanel.tsx` | 요금제 화면(`/pricing`)용 묶음 — **TWA 안에서 `PLAY_BILLING_ENABLED=1` 일 때만** 기존 Play 2종(`emotihak_plus_monthly` 구독 · `emotihak_credits_20` 단품) 버튼과 '이전 구매 복원' 버튼을 보여준다. 플래그가 0 이거나 일반 웹이면 아무것도 그리지 않는다(BuyNowButton 의 기존 "준비 중" 안내 유지, 웹 KG이니시스 결제 흐름 무변경) |
| `src/app/api/play/purchases/verify/route.ts` | `POST` 구매 토큰 서버 검증·acknowledge·자격 기록(로그인 필수, 상품 허용 목록 검사), `GET` 내 자격 목록(토큰 미노출) |
| `src/lib/play-purchases.ts` | Play Developer API 호출, 자격 판정, 환불 회수, 재검증 |
| `src/app/api/cron/play-entitlements/route.ts` | 활성 구매 재검증 크론(환불·만료 회수). `CRON_SECRET` 보호 |
| `src/lib/session.ts` | 요청마다 `playVerified` 계산 → `canUseAiGeneration`·플랜 게이트의 단일 근거 |
| `twa/twa-manifest.json` | `features.playBilling.enabled = true`, `alphaDependencies.enabled = true` |
| `twa/app/src/main/AndroidManifest.xml` | `com.android.vending.BILLING` 권한 |

### 자격 판정 규칙

1. 구매 토큰을 구글에 조회한다 (`purchases.products.get` / `purchases.subscriptionsv2.get`).
2. 활성 상태(단품: `purchaseState=0`, 구독: `ACTIVE`·`IN_GRACE_PERIOD`, `CANCELED` 는 `expiryTime` 이 미래인 동안만)면 서버가 `:acknowledge` 를 호출한다 — 3일 내 미확인 시 구글 자동 환불. 즉시 확인이 실패하면 기록은 남기고 재검증 크론이 다시 acknowledge 하며, 24시간 넘게 미확인인 건은 `unacknowledged` 로 집계하고 경보 로그를 남긴다.
3. `play_purchases` 에 `userId` 기준으로 기록한다. **자격은 계정에 귀속**되고 기기·UA 와 무관하다.
4. 요청마다 `status=ACTIVE` 이고 만료 전인 기록이 있을 때만 유료 기능(크레딧 무차감·워터마크 제거·전체 스타일·24컷·AI 생성)이 열린다.
5. 환불·취소·만료는 재검증 크론이 `REVOKED` 로 바꿔 자격을 회수한다. `ON_HOLD`·`PAUSED`·`PENDING`·`EXPIRED`·`PENDING_PURCHASE_CANCELED` 는 자격이 없다.
6. 플레이 앱(TWA) 안에서는 웹(KG이니시스) 결제 버튼(`BuyNowButton`·`CheckoutButton`·`PayPanel`)을 숨기고, 주문 생성·결제 준비 API 도 TWA 신호가 있으면 409(`IAP_POLICY_RESTRICTED`)로 막는다. Play 결제 버튼(`PlayBillingPanel`)도 같은 TWA 판별을 쓴다.

### TWA 판별 (OR 신호 · `src/lib/twa.ts`)

Chrome 의 TWA 는 기본 UA 에 `TWA/` 토큰을 넣지 않는다(Chrome 이 UA 를 제어하므로 앱이 붙일 수 없다). 그래서 판별은 환경 신호의 OR 이며, 미들웨어(`src/middleware.ts`)가 `reqIsTWA(req)` 로 정규화해 `x-emotihak-play: 1` 요청 헤더와 `emotime_play=1` 응답 쿠키를 세팅한다. 라우트 핸들러(`/api/checkout`·`/api/checkout/prepare`)는 `reqIsTWA(req)` 로 같은 OR 신호를 직접 검사한다.

| 신호 | 위치 | 비고 |
|---|---|---|
| UA `TWA/` 토큰 | `uaIsTWA(ua)` | 구형·커스텀 WebView 호환(Chrome TWA 기본 UA 에는 없음) |
| referrer `android-app://com.emotihak.app` | `referrerIsTWA()` — 클라이언트 `document.referrer`, 서버 `Referer` 헤더 | 앱 실행 첫 진입 신호 |
| 시작 URL `?src=play` | `searchIsTWA()` — `URLSearchParams` | 진입 링크·다음 TWA 빌드의 `startUrl` 용 |
| `emotime_play=1` 쿠키 · sessionStorage | `cookieFlagIsTWA()` | 판별 성공 시 저장(`Path=/; SameSite=Lax; Secure` on HTTPS, 세션 쿠키) → SSR/API 도 즉시 인식 |
| `x-emotihak-play: 1` 요청 헤더 | `reqIsTWA(req)` | 미들웨어가 위 신호를 정규화해 전달 |
| `navigator.getInstalledRelatedApps()` 보조 | `confirmTWAFromRelatedApps()` / `detectTWA()` | `display-mode: standalone` 이면서 설치 앱이 `com.emotihak.app` 일 때만(일반 Chrome 탭·홈 화면 PWA 오탐 방지). `display-mode: standalone` 단독은 판별에 쓰지 않는다 |

이 신호들은 "앱 안에서 실행 중"이라는 UI·차단 힌트일 뿐이며, 위조해도 유료 기능이 열리지 않는다(자격은 서버가 구매 토큰을 검증한 `playVerified` 로만 판정, P0-2 회귀는 `npm run test:play:billing` 과 `npm run test:twa` 가 막는다).

## 3. 환경변수 / Secret

| 이름 | 필수 | 설명 |
|---|---|---|
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | 검증 시 필수 | Play Console > 설정 > API 액세스에서 초대한 서비스 계정 JSON 전체. 없으면 검증 엔드포인트가 503(fail-closed) |
| `PLAY_PACKAGE_NAME` | 아니오 | 기본 `com.emotihak.app` |
| `PLAY_PRODUCT_IDS` | 아니오 | 콘솔 상품 ID 를 쉼표로. 비우면 코드 기본값 2종 |
| `PLAY_BILLING_ENABLED` | 아니오 | `1` 일 때만 요금제 화면에 플레이 결제 버튼 노출(기본 0) |
| `PLAY_VERIFY_WITH_FIREBASE_SA` | 아니오 | Firebase 서비스 계정에 Play 권한을 준 경우 `1` — 2026-12-31 부터 `cloudflare.config.ts` 에 `"1"` 로 고정. Play Console 에 초대한 `emotihak-firestore@gen-lang-client-0593440339.iam.gserviceaccount.com` 에 재무 데이터 보기·주문 및 구독 관리 권한을 부여해 기존 `FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY` 로 검증한다(`GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` 이 있으면 그쪽이 우선). `PLAY_BILLING_ENABLED` 는 `"0"` 유지 |
| `PLAY_DAILY_GENERATION_LIMIT` | 아니오 | 구매자 1인당 KST 일일 AI 생성 시도 상한(기본 96) |

## 4. Console·기기에서 해야 하는 것 (코드 밖)

1. Play Console > **수익 창출 > 인앱 상품**: `emotihak_credits_20` 등록(소비성).
2. **구독**: `emotihak_plus_monthly` 등록(월간, 무료 체험 여부 결정).
3. **설정 > API 액세스**: 서비스 계정을 만들고 Play Console 권한 부여 → JSON 키를 Worker Secret 으로 등록.
4. `cd twa && bubblewrap update && bubblewrap build --aab` — 매니페스트의 `playBilling`·`alphaDependencies` 가 반영된다.
   (Bubblewrap 경고대로 **생성된 Android 프로젝트를 직접 오래 편집하지 말 것.** `update` 는 수동 추가 파일을 덮어쓴다.)
5. AAB 업로드 → **앱 무결성 > 앱 서명 인증서 SHA-256** 을 `node scripts/update-assetlinks.mjs "…"` 로 추가·배포.
6. 내부 테스트 트랙에서 설치 → 주소창 없는 전체화면인지, 결제 시트가 뜨는지 실기기 확인.
7. 확인 후 `PLAY_BILLING_ENABLED=1` 로 바꿔 결제 버튼을 노출.
8. 재검증 크론 스케줄 — `worker/index.ts` `scheduled()` 의 job 목록(`purge`, `order-expiry`, `play-entitlements`)에 등록됨. 매일 03:00 KST(`0 18 * * *`) `GET /api/cron/play-entitlements` 를 호출한다(서비스 계정 시크릿이 없으면 `configured:false` 로 no-op).

## 5. 아직 없는 것 (출시 전 판단 필요)

- Console 상품 등록 전이므로 **실제 결제 성립은 아직 불가**하다. 이 상태에서 `PLAY_BILLING_ENABLED=0` 이면 결제 버튼도 뜨지 않는다.
- **운영 Worker 에 `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` 시크릿은 없다** — 대신 2026-12-31 부터 `PLAY_VERIFY_WITH_FIREBASE_SA="1"` 로 Firebase 서비스 계정(`FIREBASE_CLIENT_EMAIL`/`FIREBASE_PRIVATE_KEY`, Play Console 에 초대·권한 부여 완료)을 구매 검증 계정으로 쓴다. `PLAY_BILLING_ENABLED="0"` 이라 화면의 구매 버튼은 아직 뜨지 않고, 실제 결제 성립은 Console 상품 등록·테스트 결제 후 `1` 전환 때 가능하다(권한 전파에 시간이 걸리면 검증 호출이 일시적으로 401/403 일 수 있다).
- **Play 2종 UI 연결은 요금제 화면(`/pricing`)의 `PlayBillingPanel` 에만 있다** — 앱(TWA) 안에서 `PLAY_BILLING_ENABLED=1` 이면 그 화면의 `BuyNowButton`(웹 결제)은 안내 대신 숨겨지고 패널의 `emotihak_plus_monthly`(월 구독)·`emotihak_credits_20`(20 이용권) 버튼과 '이전 구매 복원' 버튼이 뜬다. `PLAY_BILLING_ENABLED=0`(기본)이면 패널은 아무것도 그리지 않고 기존 "준비 중" 안내만 보인다. 팩 잠금 해제(`CheckoutButton`)·`/shop/original` 의 TWA 안내는 그대로다 — Play 상품과 팩 완성권 SKU 가 달라 연결하지 않았다.
- 실시간 개발자 알림(RTDN) 수신 엔드포인트가 없다 — 현재는 매일 1회 크론 재검증만 한다. RTDN 을 쓰려면 Pub/Sub push 를 받는 라우트가 필요하다.
- 구매 자격은 확인됐지만, 웹·앱 사이 크레딧 원장 연동(인앱 크레딧 지급)은 상품 정책 확정 후 연결해야 한다.
  현재 인앱결제는 "플레이 구매자 자격"만 만들고, 웹 크레딧 잔액을 직접 늘리지 않는다.
- 구독 해지·플랜 변경 UI 는 없다(플레이 스토어 구독 관리로 이동).
- 12명×14일 비공개 테스트는 별도 일정이다.

## 6. 검증

```bash
npm run test:play:billing      # 검증·acknowledge·환불 회수·TWA 신호 회귀 방지 (구글 API 스텁)
npm run test:twa               # TWA OR 신호(UA·referrer·?src=play·쿠키·일반 Chrome=false) 회귀
npm run test:play:static       # TWA 매니페스트·assetlinks
npm run test:launch            # 요금제·문구·CTA 정적 점검
DATA_DIR=/tmp/emotime-play STORE_BACKEND=file npm run test:play
```

테스트는 로컬 HTTP 스텁을 쓰므로 실제 구글 결제·실기기 동작을 증명하지 않는다.
