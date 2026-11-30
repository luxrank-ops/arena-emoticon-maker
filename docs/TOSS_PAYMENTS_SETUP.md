# 결제 설정 문서 위치 안내 · 과거 Toss 어댑터

> 2026-11-27: 이 파일의 과거 **일회성 크레딧 상품 신규 판매** 안내는 더 이상 적용하지 않는다. 현재 계약 경로는 **PortOne V2 → KG이니시스**, 신규 상품은 특정 12컷 완성팩 3종이다. KG 상점 재승인을 받지 않았다고 Toss로 자동 전환하지 않는다.

## 현재 따라야 할 문서

- [결제 운영·설정·저장소 이관·대사](PAYMENT_OPERATIONS.md)
- [KG 재심사 설명·증빙·담당자 전달안](PG_REVIEW_FIXED_PACK.md)
- [컴플라이언스·미완료 출시 게이트](COMPLIANCE.md)
- [설계 결정](decisions/2026-11-27-fixed-pack-pg-review.md)

설정 템플릿은 `.env.example`, 안전한 설정 검사는 `npm run preflight:payments`다. Secret은 배포 플랫폼에서만 관리하며 Git/채팅에 넣지 않는다.

## 유지하는 과거 코드

- Toss SDK v2/승인 어댑터 및 키 형식 검사는 이전 설치·주문 이행 호환성을 위해 남겨 둔다. `PAYMENT_PROVIDER=toss`를 실제 사용하는 별도 설치에서만 해당 상점 계약과 키를 확인한다.
- 크레딧·Pro·기타 판매 종료 상품은 새 주문/준비 API에서 차단된다. 이전에 승인된 Toss 주문은 GET 결제 조회로 DONE/금액/키/주문번호/수단을 확인해 복구하며, **신규 충전 승인 POST를 하지 않는다.**
- 기존 `scripts/toss-test-stub.cjs`는 과거 개발 보조 도구다. 어떤 배포에도 `CHECKOUT_TEST_STUB`, 가짜 키, `RATE_LIMIT_DISABLED=1` 또는 NODE_OPTIONS 스텁을 적용하지 않는다.
- 현재 `test:checkout`과 `test:checkout:suspended`는 외부 서버 없이 격리한 실제 라우트/라이브러리 테스트를 실행한다. 별도 dev 서버 재시작이나 토스 스텁 설치가 필요 없다.

실결제, 운영 데이터 이관, 담당자 연락·재심사, 간편결제 활성화는 이 코드 변경에서 수행하지 않았다.
