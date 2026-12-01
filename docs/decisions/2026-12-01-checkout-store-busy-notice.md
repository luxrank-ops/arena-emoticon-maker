# 검토 기록 — 결제 저장소 미준비 시 /checkout 안내 화면 (2026-12-01)

- 배경: 운영(`store.backend=kv`, Cloudflare KV 단독)에서는 `hasAtomicPaymentStore()=false` 이므로 `withPaymentDB()` 가 `StoreBusyError` 로 요청을 거절한다(성공 응답 뒤 데이터 유실·중복 지급 방지). `/checkout/[orderId]` 는 이 예외를 잡지 않아 Next 기본 500(전역 에러 바운더리 `🫠 잠깐 문제가 생겼어요`)을 반환했다. 비로그인·존재하지 않는 주문번호(`/checkout/test-preview` 등)로 접근해도 동일했다.
- 조치 1(`src/lib/store.ts`): `isStoreBusyError(error)` 추가 — `instanceof` 가 번들 경계에서 깨져도 `code === 'STORE_BUSY'` 로 판별.
- 조치 2(`src/app/checkout/[orderId]/page.tsx`): 주문·팩 읽기(결제 원장)를 `try/catch` 로 감싸 `STORE_BUSY` 면 `CheckoutUnavailable` 을 렌더한다. 그 밖의 예외는 그대로 던져 Sentry·로그에서 사라지지 않게 한다.
- 조치 3(`src/components/payments/CheckoutUnavailable.tsx`): "결제 준비 중" 안내 — 다시 시도(같은 주문 URL)·요금제·홈 링크, 주문번호, 고객문의 `support@emotihak.com`·운영시간.
- 조치 4(`src/app/checkout/error.tsx`): `/checkout` 세그먼트 안전망. 예상 밖 렌더 오류도 같은 안내를 보여 주고 `Sentry.captureException` 은 유지한다(조용한 실패 없음).
- 상태 코드: 페이지는 **HTTP 200** 으로 "결제 준비 중"을 정상 렌더한다(PG 심사·사용자 UX). 저장소 상태는 계속 관측 가능하다 — `/api/health`(`store.mode·backend`)와 `/api/checkout/status`(503 `STORE_BUSY`), `/api/checkout`·`prepare`(503 `PAYMENT_UNAVAILABLE`).
- 문구 원칙: 저장소를 읽지 못한 상태이므로 "결제가 이뤄지지 않았다"고 단정하지 않는다. 결제를 시작하지 않은 경우에만 청구 없음을 안내하고, 이미 결제한 경우는 고객센터·카드사 앱 확인으로 안내한다.
- 검증: `npm run typecheck`·`npm run lint`(오류 0, 기존 경고 6)·`npm test`(신규 `test-checkout-unavailable` 16체크 포함 전부 통과)·`npm run build` 확인. 로컬 dev 에서 `STORE_BACKEND=kv`+연결 불가 KV 로 500 조건을 재현해 200·"결제 준비 중" 렌더 확인, 정상 저장소(`STORE_BACKEND=file`)에서는 기존 "주문을 확인하고 있어요" 폴링 화면 유지 확인. 실서버 회귀는 `npm run test:checkout:cold`(`scripts/test-checkout-cold-store.mjs`, 빌드 산출물 + `next start`, 저장소 미준비 상태에서 200·안내·503 `STORE_BUSY` 유지)로 확인했다.
- 남은 게이트(이번 미포함): 실제 결제를 열려면 원자적 결제 저장소(Firestore 또는 Redis REST CAS)를 구성하고 `STORE_BACKEND` 를 명시해야 한다. 이 변경은 그 전까지의 안내만 고친다.
