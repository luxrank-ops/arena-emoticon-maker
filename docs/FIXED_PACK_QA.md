# 지정 12컷 판매 전환 · 로컬 검증 기록

기준: 2026-11-27. 브랜치 `arena/f01208b1-arena-emoticon-maker`, 최초 기준 커밋 `868fcf62e2337ea536ad9f8429a217d42d65418b`, 최신 main `8fe08a5` 통합 후 전체 재검증 결과. **테스트 통과는 운영 승인·실결제·배포를 뜻하지 않는다.**

## 실행 결과

| 검사 | 결과/범위 |
|---|---|
| `npm run typecheck` | 통과, TypeScript 오류 0 |
| `npm run lint` | 통과, 오류 0 / 기존 경고 6 (관리자 img 1, 사진 도구 hooks 2, 업로드 hooks 3) |
| `npm test` | 전체 등록 회귀 검사 통과. 무료 체험 수량/예산·Play·팩/프리셋·초대·편집 및 아래 commerce 검사 포함 |
| `npm run test:checkout` | 실제 route/library + 격리 파일 저장소, 모의 결제/AI **106 checks** |
| `npm run test:checkout:suspended` | 새 주문/준비 차단·이전 승인 복구, **3 checks** |
| `npm run test:payments` | 설정/비밀값 미노출/대사 검사 + 실제 store.ts의 모의 CAS/장애 **12 checks** |
| `npm run test:commerce:browser` | Chromium 실제 UI **27 checks**, 미처리 클라이언트 오류 0 |
| `npm run test:quotes` | 기존 잔액 대사 구매·중복·차감·무료/기존 보유 접근 및 CF-only 무료/풀액세스 조회 통과 |
| `npm run test:play` / `test:play:static` | Play/신고/삭제 라이브러리 42개, 정적 20개 통과. 실제 마켓/기기 구매 검증 아님 |
| `npm run test:text-effects` / `test:i18n` / `test:failsafe` | 텍스트·국문/영문·공유/차단·소유권 회귀 통과 |
| `npm run smoke` | 프로덕션 Next 서버 + 빈 로컬 Redis 스텁의 과거 잔액 fixture, **62 passed / 0 failed** |
| `npm run build` | Next.js 프로덕션 빌드 통과 |
| `npm run build:vinext` | Cloudflare/vinext 번들 빌드 통과. 호스팅 배포 성공을 뜻하지 않음 |
| `vinext-cloudflare deploy --dry-run` / `cf deploy --prebuilt --dry-run --no-provision` | 설정·production Worker 패키지 검사 통과, 업로드/배포 없음. 프리뷰 모드 Vite 컴파일도 통과 |
| `git diff --check` | 공백/패치 형식 검사 통과 |

최초 구현 검증 로그는 `tmp/fixed-pack-*.log`, 최신 main 통합 검증 로그는 `tmp/pr162-integration-*.log`, 브라우저 상세는 `tmp/fixed-pack-browser/result.json`에 남긴다. 임시 설치·로그·모의 저장소·빌드는 Git에서 제외한다. 재심사 준비용 로컬 UI 캡처는 `docs/pg-review/assets/`에 있고 가이드의 관련 캡처도 갱신했다. 실제 제출 증빙으로는 승인된 심사 환경에서 다시 확인해야 한다.

별도 사용자용 미리보기는 위 QA 러너와 다른 **격리 파일 저장소 + `DEMO_MODE=1` + mock provider + `PAYMENT_CHECKOUT_DISABLED=1`** 구성이다. 실제 결제/외부 AI 호출은 꺼 두었고 홈·가격·가이드·이전 정책의 HTTP 200 및 주문 API의 `503 CHECKOUT_SUSPENDED`를 확인했다. 미리보기를 운영 배포 또는 실제 승인 테스트로 해석하지 않는다. QA 서버/스텁은 검사 후 중지한다.

빌드에는 기존 middleware 명명 폐기 예정 경고, vinext 플러그인의 sourcemap/정적 분류 경고가 남는다. 이 검증은 기존 npm 의존성 취약점의 해소나 실제 Workers 호스팅 배포 성공을 증명하지 않는다. 통합 커밋 6052123의 GitHub Actions 세 워크플로와 Next 호스팅 프리뷰는 성공했지만 Workers 브랜치 프리뷰는 실패했다. 최근 이전 8개 병합 PR에서도 같은 실패 패턴이 있고 main 빌드는 성공했다. GitHub에는 원인 로그가 없어 운영자 확인이 필요하며 [통합 ADR](decisions/2026-11-27-pr162-main-integration.md)에 상세를 남겼다.

## 1. 실제 라우트 회귀 검사 범위

`scripts/test-fixed-pack-commerce.cjs`는 세션/외부 fetch/AI만 격리하고 실제 주문·준비·승인·복구·렌더·원장 함수를 실행한다. 외부 요청은 예상한 가짜 PortOne/Toss 응답 이외에는 실패시킨다. 실제 결제 Secret/구매 계정을 사용하지 않는다.

- 신규 충전·Pro·기타/잘못된 SKU·팩 없음·타인·컷 수/미리보기 불일치·미완성·저렴한 SKU 오용 차단
- 클라이언트 가격 무시·PENDING 재사용·TWA 생성/준비 런타임 거부·origin 검증
- 기본 미선택 동의의 서버 강제, 버전·팩/12컷/금액 snapshot, 고정 ASCII 결제 ID·수단 결합
- 승인 전/잘못된 금액·통화·상점·채널·customData·수단·주문/키 대체 거부, 동시 확인 1회 이행
- allowlist CARD/NAVERPAY/TOSSPAY·오타/미승인 차단, 과거 승인 크레딧 복구·멱등성·Toss 조회 전용
- 새 결제 중단 중 기존 승인 복구·관리자 권한/origin·사용자 소유권
- 신규 4컷 샘플 완료 후 나머지 8컷 없이도 특정 12컷 주문 가능, 네 번째 샘플 미완성/잘못된 샘플 수/중복 컷 index 거부. sampleCuts 없는 이전 팩은 12컷 샘플 모두 필요
- 결제 전 5번째 컷 force 직접 호출 거부, 결제 후 보이지 않던 12번째 컷도 별도 무료 예산 없이 완성. main의 기존 frames.hiResAt도 중복 AI 없이 재사용
- 무료 예산이 닫혀도 구매한 팩 최초 완성, force+finalize 우회 거부, 컷별 lease·캐시·3회 상한·전체 12컷 완료
- 예약 저장 실패 전 AI 호출 없음, 결과 저장 실패 시 거짓 성공 없음, lease 해제/만료 후 재개
- 구매한 FREE 사용자의 워터마크 제거, 잔액으로 만든 팩 재구매 요구 없음, 기존 잔액 차감/실패 복구·0잔액 거부. 잔액 팩 최초 생성도 strict 예약·동시 생성 1회이며 다시 그리기 결과 저장 실패는 이전 이미지/잔액을 보존한다.
- 기존 유료 플랜의 11개 스타일/기능은 유지하되 일반 AI 무제한 자격으로 승격하지 않음. 유효 플랜으로 새 잔액 팩 생성/최초 완성 시 팩별 권리를 보존해 플랜 만료만으로 재잠금/워터마크가 되돌아오지 않음
- 2인 사진 요구, 기존 잔액의 팩 생성·차감/팩 기록 원자성, 한도 있는 준비만 허용
- 완성된 팩만으로 사진 AI 분석을 무한 제공하지 않음, 타인 팩으로 준비 자격 차용 금지, 팩별 별도 준비 한도
- 신규 게스트 0 크레딧·기존 FREE 잔액 보존, CF KV 단독 결제 차단·운영 이미지 영속성 필요

## 2. 저장소 검사 범위

`scripts/test-payment-storage.cjs`는 store.ts의 실제 Redis EVAL 요청/재시도 루프를 메모리 응답으로 검증한다. Firestore 경로는 어댑터 응답을 모의 처리하며 실제 Google 연결/인증을 검증하지 않는다.

- CF 바인딩보다 명시한 Redis/Firestore 우선
- CAS 충돌 후 최신 데이터 재실행 및 EMPTY 기본 배열이 실패한 시도로 오염되지 않음
- 업무 오류/읽기 장애/손상 데이터/재시도 소진 시 로컬 지급 폴백·거짓 성공 없음
- 장애 후 원격 상태 기준 재개, CF KV 자동 선택/운영 파일 결제 차단

**실제 운영 CAS 저장소 상태·백업·이관·데이터 정합성/건강 검사는 아니다.** 일반 CF 샤드 저장 경로는 여전히 비원자적이다. 해당 경로에서 결제/유료 이행/기존 잔액 차감을 차단하므로, 운영자는 [이관 계획](PAYMENT_OPERATIONS.md#3-저장소-이관--최우선-차단-요인)을 완료해야 한다.

## 3. 브라우저 검사 범위

- 실제 Next 개발 서버, 별도 로컬 Redis REST 스텁, 1440px 데스크톱 및 390px 모바일 뷰포트
- 신규 4컷 샘플 중 3컷 상태 구매 불가 → 네 번째 샘플 생성 후 **새로고침 없이 지정 12컷 구매 가능**. 잠긴 나머지 8컷은 결제 전 요청하지 않음
- StrictMode 미리보기 중복 요청 방지, 체크 미선택/결제 버튼 잠금, 미승인 두 수단 disabled
- 실제 설치 SDK 래퍼로 전달되는 CARD/DIGITAL/서버 ID/customData/연락처/redirect/모바일 카드 전용 옵션
- 승인·AI를 모의 처리한 후 부분 실패가 표시되고 ZIP이 잠김 → 실패 컷 하나만 재시도 → 새로고침 후 중복 생성 없음 → ZIP 다운로드
- 모바일 승인 재조회 실패/쿼리 제거 후 새로고침으로 저장된 주문 ID만 사용해 복구
- TWA 직접 API 거부, 13개 공개/정책 페이지 200·신규 충전/Pro 버튼 없음·main landmark 1개
- main의 frames.hiResAt만 있는 완료 팩도 새로고침 후 12/12 완료·추가 AI 요청 없음
- 모바일 결과/가격 페이지 가로 넘침 없음, 미처리 클라이언트 런타임 오류 없음
- 기존 잔액보다 큰 사이즈 제작 버튼 비활성 → 12컷 선택 → preview 아닌 잔액 제작 payload 확인 → 이중 구매 없는 ZIP UI. 이 단계의 /api/packs 응답은 모의이며 실제 차감은 Node route 검사에서 검증한다.
- 2인 팩에서 첫 사진만 있으면 생성 없음 → 두 원본 재업로드 → 서버 준비 만료 응답에서 두 토큰 모두 갱신 → 미완료 컷 하나만 완성 → 새로고침 후 두 번째 사진 상태와 완료 컷 재사용

**모의 범위:** window.PortOne 승인, /api/checkout/recover 응답, /api/render 및 테스트 이미지. 외부 CDN/PG 인증/실제 AI/카카오톡/실물 휴대폰/배포 환경을 검증하지 않는다. 라우트의 실제 검증/이행 로직은 별도 Node 회귀에서 검사한다.

### 브라우저 재현 (개발 머신의 별도 로컬 데이터만)

브라우저 보조 패키지는 앱 의존성이 아니다. Linux 샌드박스 재현 예:

```sh
npm install --prefix tmp/browser --no-save --no-package-lock playwright-core @sparticuz/chromium pretendard
node --input-type=module -e "import {inflate} from './tmp/browser/node_modules/@sparticuz/chromium/build/lambdafs.js'; await inflate('./tmp/browser/node_modules/@sparticuz/chromium/bin/al2023.tar.br')"
# 첫 터미널: 영구 데이터 없는 스텁
node scripts/kv-stub.mjs 4588
```

두 번째 터미널에서 아래 **가짜 값만** 사용해 앱을 켠다. 실제 GEMINI/PortOne/운영 DB 키를 로드하지 않는다.

```sh
PAYMENT_PROVIDER=portone \
PORTONE_STORE_ID=store-local-preview PORTONE_CHANNEL_KEY=channel-key-local-preview \
PORTONE_API_SECRET=local-preview-not-a-payment-secret PORTONE_APPROVED_EASY_PAY_PROVIDERS= \
STORE_BACKEND=kv KV_REST_API_URL=http://127.0.0.1:4588 KV_REST_API_TOKEN=local-stub \
FIREBASE_PROJECT_ID= FIREBASE_CLIENT_EMAIL= FIREBASE_PRIVATE_KEY= GEMINI_API_KEY= \
DEMO_MODE=0 RATE_LIMIT_DISABLED=1 PAYMENT_CHECKOUT_DISABLED=0 \
GENERATION_ADMIN_ONLY=1 TRIAL_FREE_ENABLED=1 npm run dev
```

세 번째 터미널에서 `LD_LIBRARY_PATH=/tmp/al2023/lib npm run test:commerce:browser`를 실행한다. 이 스크립트는 로컬 스텁의 `emotime:store`를 테스트 데이터로 교체하고 문서용 캡처 파일을 갱신한다. production host로 실행하지 못하도록 제한돼 있으나 **로컬 포트가 실제 DB로 프록시되지 않는지 사람이 확인해야 한다.**

## 4. CI 스모크의 격리 fixture

신규 가입 보너스를 되살려 테스트를 통과시키지 않는다. `.github/workflows/smoke.yml`은 앱 시작 **전에** 새 로컬 Redis 스텁을 켜고 `scripts/seed-smoke-fixture.mjs`로 과거 잔액 12개를 가진 합성 게스트 `smoke_ci_legacy`만 준비한다. 이 스크립트는 loopback HTTP만 허용하며 기존 데이터가 있으면 덮어쓰기를 거부한다. 원격 URL 거부와 두 번째 seed 거부도 로컬에서 확인했다. 실제 운영 계정이나 앱의 새 지급 경로가 아니다.

로컬 재현은 새 터미널에서 아래 순서로 진행한다. 실제 키/DB 환경을 불러오지 않고 workflow의 가짜 값만 쓴다.

```sh
# 터미널 1: 새 스텁 (같은 포트의 기존 테스트 스텁은 먼저 중지)
node scripts/kv-stub.mjs 4588
# 터미널 2: 앱이 읽기 전에 단 한 번 seed
SMOKE_SESSION_ID=smoke_ci_legacy node scripts/seed-smoke-fixture.mjs
DEMO_MODE=1 NEXT_TELEMETRY_DISABLED=1 npm run build
DEMO_MODE=1 STORE_BACKEND=kv KV_REST_API_URL=http://127.0.0.1:4588 \
KV_REST_API_TOKEN=local-smoke-stub PAYMENT_PROVIDER=mock \
ADMIN_PASSCODE=emotime-demo CRON_SECRET=ci-cron-secret npm run start
# 터미널 3
BASE_URL=http://localhost:3000 SMOKE_SESSION_ID=smoke_ci_legacy \
ADMIN_PASSCODE=emotime-demo npm run smoke
```

이 smoke는 기존 잔액의 생성/차감·편집·추천·파기/소유권/권한, 새 충전 거부 및 production mock 결제 fail-closed를 검증한다. 신규 지정 팩의 실제 결제 검증/멱등성은 `test:checkout`이 모의 provider로 검증한다. Smoke는 실결제나 실제 원격 Redis 내구성 검사가 아니다.

## 발견·수정한 문제와 실패 기록

1. 기존 tests가 신규 가입 12/초대 +3/Pro 신규 판매를 전제로 해서 첫 typecheck·회귀가 실패했다. 과거 권리와 신규 판매를 구분해 갱신했다.
2. CF KV 샤드 경로가 `_strict`를 무시하고 오류를 삼키는 것을 확인했다. 운영 결제·유료 이행을 차단하고 명시한 CAS 백엔드 우선/데이터 이관 게이트를 추가했다. 백업·이관은 실행하지 않았다.
3. 서버 checkoutReady가 최초 미완성 상태에 고정돼 클라이언트 생성 완료 후에도 구매 버튼이 닫혔다. 상점 준비와 클라이언트 완료 상태를 분리하고 브라우저로 회귀 확인했다.
4. FREE 사용자의 구매 팩에도 일반 플랜 워터마크가 OR로 남았다. 팩별 구매 상태를 기준으로 고쳐 검증했다.
5. 컷 완료가 아니라 전 팩 완료를 기록하도록 고쳤고 예약/실패 저장/lease 만료/재개·완성 결과 재사용을 검증했다.
6. 저장소 EMPTY 배열의 얕은 복사가 CAS 실패 시 다음 시도를 오염시킬 수 있었다. 새 기본값은 structuredClone으로 격리하고 충돌 회귀를 추가했다.
7. 첫 브라우저 러너는 about:blank에서 자체 sessionStorage 주입 오류가 났고 public scan은 기존 중복 main landmark를 발견했고 새 잔액 테스트의 버튼 공백 가정도 실제 accessible name과 달랐다. 주입을 http(s)에만 적용하고 페이지 중복 main을 제거하며 locator 공백 처리를 고친 뒤 **오류 0으로 재실행**했다.
8. Next와 vinext가 같은 `.next/types/routes.d.ts`에 서로 다른 생성 타입을 써서 두 빌드 후 typecheck가 한 번 실패했다. `npx next typegen`으로 Next 타입을 다시 생성해 해결했고 `npm run typecheck`가 이 단계를 먼저 수행하도록 자동화했다. 두 빌드 산출물을 공유하면서 동시에 타입 검사를 돌리지 않는다.
9. CF-only 결제 차단이 무료/풀액세스 대사 조회까지 막는 것을 감사에서 발견했다. 차감 없는 조회만 일반 경로로 분리하고 CF 모의 바인딩 회귀를 추가했다.
10. 두 번째 사진의 준비 토큰이 세션 변경 후에도 캐시에서 재사용되던 경로를 수정했다. 두 사진의 토큰을 모두 갱신해 한 번 재시도하고 완료 컷은 재생성하지 않는 브라우저 회귀로 확인했다.
11. 초기 TypeScript 로더의 상대 `.ts` 해결 누락 및 TWA 테스트의 소스 문자열 대체 판정을 제거했다. 실제 런타임 거부로만 검증한다.

## 정책/아카이브·원가

- 이전 약관/환불 v1.1은 기준 커밋의 TSX를 React 정적 렌더링해 `public/policies/`의 HTML/TXT로 보존했다. 당시 운영 환경의 동적 연락처는 검증하지 못해 저장소 기본 연락처를 사용했다. 신규 정책 시행/공지·법무 검토는 미완료다.
- 주문/결제수단 선택 자체는 추가 AI 호출 0. 최신 main의 계정당 최초 1회·무료 4컷 예산을 유지했다. 최초 고화질은 최대 12컷 × 3시도(최악 36회), 사진 준비는 팩별 하루 12회이고 재시도도 원가가 생길 수 있다. Flash 약 $0.02/장·시안 1장+무료 4컷 약 $0.10는 내부 추정일 뿐 실제 API 청구/환율/Pro 모델 가격이 아니다.
- 실제 PG 승인/취소·영수증·도메인 설정·재심사·운영 이관·배포·자동 환불/웹훅·법률 적합성은 미검증/미완료다. 운영 체크리스트는 [COMPLIANCE.md](COMPLIANCE.md), 담당자 전달안은 [PG_REVIEW_FIXED_PACK.md](PG_REVIEW_FIXED_PACK.md)를 따른다.
