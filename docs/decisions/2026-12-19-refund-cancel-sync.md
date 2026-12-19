# 2026-12-19 — PG 취소(환불) 웹훅 · 관리자 동기화 · 권리 회수

- **문제:** 포트원 콘솔에서 ₩3,900 실결제를 전액 취소해도 앱 주문이 `PAID`로 남고 `/shop/original`·`/billing` 다운로드가 계속 열려 있었다(취소 웹훅·`PAID→CANCELLED` 전이·권리 회수 경로 없음).
- **결정:** ① `POST /api/webhooks/portone`(PortOne V2 `Transaction.Cancelled`/`PartialCancelled`)을 추가하고 **본문은 트리거로만** 사용해 포트원 결제 단건 조회(결제 ID·상점·금액·통화·v2 `customData.orderId`)로 확인된 전액 취소만 반영한다. ② 운영자용 `POST /api/admin/payments/sync`·`/admin` 동기화 버튼, 기존 `POST /api/admin/payments/cancel`의 `PAID` 분기(같은 동기화), `recover`/`confirm`의 `ORDER_CANCELLED` 처리. ③ 전이와 권리 회수(ready 다운로드 닫힘, 팩 재잠금, 미사용 완성권 무효화, 미사용 크레딧 `REFUND` 원장 회수, 레거시 플랜 해제, 굿즈 상태)를 `withPaymentDB` CAS 한 번으로 저장하고 멱등 처리. ④ 부분 취소·금액 불일치·이미 사용한 크레딧·배송된 굿즈는 자동 회수하지 않고 `refund_review_required` 이벤트로 대사 대상 표시.
- **원가:** 0원(외부 API 조회·DB 전이만, AI 호출 없음). 웹훅 1건당 포트원 GET 1회.
- **트레이드오프:** PG에서 취소 요청 자체를 앱이 대행하지 않는다(운영자가 콘솔에서 취소 → 웹훅/동기화). 부분 환불·구독 일할 계산은 자동화하지 않는다. 이미 다운로드한 파일·완성된 이미지 바이트는 삭제하지 않고 접근만 닫는다.
- **검증:** `scripts/test-refund-sync.cjs` 50 checks, 기존 `test:checkout` 147, `test:payments`, `test:quotes`, `test:play` 42, `npm test`, `lint`, `typecheck`, `build`.
