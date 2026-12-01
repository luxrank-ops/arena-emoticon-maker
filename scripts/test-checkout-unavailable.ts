// ─────────────────────────────────────────────────────────────
// 결제 저장소 미준비(STORE_BUSY) 회귀 테스트 — 500 대신 "결제 준비 중" 안내 (외부 호출 없음)
//  · /checkout/[orderId] 는 결제 원장(withPaymentDB)을 읽는다. 저장소가 준비되지 않았을 때
//    (예: CAS 없는 Cloudflare KV 단독, 원격 장애·경합 소진) 예외를 그대로 두면 Next 기본 500 이 뜬다.
//  · 여기서는 (1) STORE_BUSY 판별 (2) 안내 화면의 문구·링크·문의처를 검증한다.
//  · 서버 렌더 결과(HTTP 200)는 .github/workflows/smoke.yml 의 "cold payment store" 단계가 확인한다.
// 실행: npm run test:checkout-unavailable
// ─────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'emotihak-checkout-unavailable-'));
process.env.STORE_BACKEND = 'file';

let passed = 0;
function check(name: string, condition: boolean) {
  assert.ok(condition, name);
  console.log(`  ✔ ${name}`);
  passed++;
}

const { isStoreBusyError, StoreBusyError } = await import('../src/lib/store');
const { CheckoutUnavailable } = await import('../src/components/payments/CheckoutUnavailable');
const { BUSINESS } = await import('../src/lib/business');

console.log('[1] STORE_BUSY 판별');
check('StoreBusyError 인스턴스', isStoreBusyError(new StoreBusyError()));
check('code 만 있는 오류(번들 경계가 다른 경우)', isStoreBusyError({ code: 'STORE_BUSY' }));
check('일반 오류는 아니다', !isStoreBusyError(new Error('boom')));
check('null/문자열은 아니다', !isStoreBusyError(null) && !isStoreBusyError('STORE_BUSY'));
check('다른 코드는 아니다', !isStoreBusyError({ code: 'NOT_FOUND' }));

console.log('[2] 안내 화면(서버 렌더)');
const html = renderToStaticMarkup(createElement(CheckoutUnavailable, { orderId: 'order_test_123' }));
check('제목 "결제 준비 중"', html.includes('결제 준비 중'));
check('500 화면 문구가 없다', !html.includes('잠깐 문제가 생겼어요'));
check('헤딩이 h1 이다', html.includes('<h1'));
check('요금제 링크', html.includes('href="/pricing"'));
check('홈 링크', html.includes('href="/"'));
check('다시 시도는 같은 주문으로 돌아간다', html.includes('href="/checkout/order_test_123"'));
check('주문번호 노출', html.includes('order_test_123'));
check(`고객문의 메일(${BUSINESS.email})`, html.includes(`mailto:${BUSINESS.email}`));
check('결제를 시작하지 않은 경우의 청구 없음 안내', html.includes('청구는 이뤄지지 않습니다'));

const htmlNoOrder = renderToStaticMarkup(createElement(CheckoutUnavailable, {}));
check('주문번호가 없으면 요금제로 보낸다', htmlNoOrder.includes('class="btn-primary') && htmlNoOrder.includes('href="/pricing"'));
check('주문번호 없이도 문의처는 보인다', htmlNoOrder.includes(BUSINESS.email));

console.log(`\n✅ ${passed} checks passed`);
