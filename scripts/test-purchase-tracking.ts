// ─────────────────────────────────────────────────────────────
// GA4/PostHog purchase 계측 — orderId 기준 딱 1회 · 포트원 포함 · 실패·취소 제외
//  · 2026-12-26: PaymentSuccess.tsx 29행 `data.mode !== 'portone'` 때문에 포트원(KG이니시스) 실결제가
//    purchase 이벤트로 하나도 안 잡히던 누락을 고친다.
//  · 웹훅이 복귀보다 먼저 지급을 끝내 alreadyPaid=true 로 돌아와도 그 주문의 첫 성공 응답이면 1회 보낸다.
//  · 중복 판단은 alreadyPaid 가 아니라 주문번호(orderId) 기록 + GA4 transaction_id 로 한다.
// 실행: npx tsx scripts/test-purchase-tracking.ts
// ─────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

let passed = 0;
let failed = 0;
function check(name: string, condition: boolean, extra = '') {
  if (condition) { passed++; console.log(`  ✔ ${name}`); }
  else { failed++; console.log(`  ✘ ${name} ${extra}`); }
}

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');
const lib = await import('../src/lib/purchase-tracking');
const {
  PURCHASE_REPORTED_PREFIX,
  PURCHASE_REPORTED_TTL_MS,
  claimPurchaseReport,
  confirmPaymentAndReport,
  reportPurchaseOnce,
  resetPurchaseTrackingMemoryForTests,
} = lib;

class MemoryStorage {
  map = new Map<string, string>();
  getItem(key: string) { return this.map.has(key) ? this.map.get(key)! : null; }
  setItem(key: string, value: string) { this.map.set(key, value); }
}

class ThrowingStorage {
  getItem(): string | null { throw new Error('storage blocked'); }
  setItem() { throw new Error('storage blocked'); }
}

type Call = { url: string; init?: RequestInit };
function reply(status: number, body: unknown, calls: Call[]): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  }) as typeof fetch;
}
function networkDown(calls: Call[]): typeof fetch {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), init });
    throw new Error('network down');
  }) as typeof fetch;
}

const now = Date.parse('2026-12-26T12:00:00+09:00');
const collect = () => {
  const events: Array<{ event: string; props: Record<string, string | number | boolean> }> = [];
  const track = (event: string, props: Record<string, string | number | boolean>) => { events.push({ event, props }); };
  return { events, track };
};

console.log('\n[1] 포트원 정상 복귀 — recover 경로 · purchase 정확히 1회 · 주문번호/금액 포함');
{
  resetPurchaseTrackingMemoryForTests();
  const storage = new MemoryStorage();
  const { events, track } = collect();
  const calls: Call[] = [];
  const outcome = await confirmPaymentAndReport(
    { orderId: 'ord_portone_ok', mode: 'portone' },
    {
      fetchImpl: reply(200, { ok: true, orderId: 'ord_portone_ok', alreadyPaid: false, credits: 0, kind: 'unlock', packId: 'pack_1', amount: 5900 }, calls),
      storage, track, now,
    },
  );
  check('성공으로 처리된다', outcome.ok === true);
  check('첫 보고로 기록됨(reported=true)', outcome.ok && outcome.reported === true);
  check('purchase 이벤트 1회', events.length === 1 && events[0].event === 'purchase');
  check('금액·통화·종류·거래번호', events[0]?.props.value === 5900 && events[0]?.props.currency === 'KRW' && events[0]?.props.kind === 'unlock' && events[0]?.props.transaction_id === 'ord_portone_ok');
  check('포트원은 /api/checkout/recover 로 조회', calls.length === 1 && calls[0].url === '/api/checkout/recover' && calls[0].init?.body === JSON.stringify({ orderId: 'ord_portone_ok' }));
  check('브라우저 저장소에 주문번호 기록', storage.getItem(`${PURCHASE_REPORTED_PREFIX}ord_portone_ok`) !== null);
  check('저장 기록은 주문번호뿐(개인정보 없음)', [...storage.map.values()].every((value) => /^\d+$/.test(value)));
}

console.log('\n[2] 중복 재방문 — 새로고침·새 탭(메모리 초기화 후 저장소만 남음)이어도 추가 전송 0');
{
  const storage = new MemoryStorage();
  const { events, track } = collect();
  const calls: Call[] = [];
  resetPurchaseTrackingMemoryForTests();
  const first = await confirmPaymentAndReport(
    { orderId: 'ord_dup', mode: 'portone' },
    { fetchImpl: reply(200, { ok: true, orderId: 'ord_dup', alreadyPaid: false, credits: 0, kind: 'unlock', packId: 'pack_2', amount: 5900 }, calls), storage, track, now },
  );
  check('첫 복귀는 1회 보고', first.ok && first.reported === true && events.length === 1);

  // 같은 탭에서 다시 확인(모듈 메모리 유지)
  const again = await confirmPaymentAndReport(
    { orderId: 'ord_dup', mode: 'portone' },
    { fetchImpl: reply(200, { ok: true, orderId: 'ord_dup', alreadyPaid: true, credits: 0, kind: 'unlock', packId: 'pack_2', amount: 5900 }, calls), storage, track, now },
  );
  check('같은 탭 재확인은 중복 0', again.ok && again.reported === false && events.length === 1);

  // 새로고침·새 탭처럼 탭 메모리가 비어도 localStorage 기록이 막는다
  resetPurchaseTrackingMemoryForTests();
  const revisit = await confirmPaymentAndReport(
    { orderId: 'ord_dup', mode: 'portone' },
    { fetchImpl: reply(200, { ok: true, orderId: 'ord_dup', alreadyPaid: true, credits: 0, kind: 'unlock', packId: 'pack_2', amount: 5900 }, calls), storage, track, now },
  );
  check('새 탭 재방문도 중복 0', revisit.ok && revisit.reported === false && events.length === 1);
}

console.log('\n[3] 웹훅 선도착(alreadyPaid=true 첫 응답) — 예전 가드에서 누락되던 주문도 1회 보고');
{
  resetPurchaseTrackingMemoryForTests();
  const storage = new MemoryStorage();
  const { events, track } = collect();
  const calls: Call[] = [];
  const outcome = await confirmPaymentAndReport(
    { orderId: 'ord_webhook_first', mode: 'portone' },
    { fetchImpl: reply(200, { ok: true, orderId: 'ord_webhook_first', alreadyPaid: true, credits: 0, kind: 'unlock', packId: 'pack_3', amount: 6900 }, calls), storage, track, now },
  );
  check('alreadyPaid=true 여도 첫 성공 응답이면 reported=true', outcome.ok && outcome.reported === true && events.length === 1);
  check('금액은 서버 주문 금액(요청 값 아님)', events[0]?.props.value === 6900 && events[0]?.props.transaction_id === 'ord_webhook_first');
  const second = reportPurchaseOnce({ orderId: 'ord_webhook_first', amount: 6900, kind: 'unlock', alreadyPaid: true }, { storage, track, now });
  check('같은 주문 두 번째는 false', second === false && events.length === 1);
}

console.log('\n[4] 실패·취소 — 이벤트 0 · 기록도 남기지 않는다(뒤에 정상 확인되면 그때 1회)');
{
  resetPurchaseTrackingMemoryForTests();
  const storage = new MemoryStorage();
  const { events, track } = collect();

  const cancelCalls: Call[] = [];
  const cancelled = await confirmPaymentAndReport(
    { orderId: 'ord_cancel', mode: 'portone' },
    { fetchImpl: reply(409, { ok: false, error: { code: 'ORDER_CANCELLED', message: '결제가 취소(환불)된 주문이에요.' } }, cancelCalls), storage, track, now },
  );
  check('취소 응답은 실패로 처리', cancelled.ok === false && cancelled.code === 'ORDER_CANCELLED');
  check('취소 시 purchase 0회', events.length === 0);
  check('취소 주문은 1회 기록을 남기지 않는다', storage.getItem(`${PURCHASE_REPORTED_PREFIX}ord_cancel`) === null);

  const failCalls: Call[] = [];
  const failedConfirm = await confirmPaymentAndReport(
    { orderId: 'ord_fail', mode: 'portone' },
    { fetchImpl: reply(503, { ok: false, error: { code: 'PAYMENT_RETRY', message: '결제 승인 결과를 확인하지 못했어요.' } }, failCalls), storage, track, now },
  );
  check('승인 확인 실패(503)는 실패로 처리', failedConfirm.ok === false && events.length === 0);

  const netCalls: Call[] = [];
  const netFail = await confirmPaymentAndReport(
    { orderId: 'ord_net', mode: 'portone' },
    { fetchImpl: networkDown(netCalls), storage, track, now },
  );
  check('네트워크 오류도 실패로 처리 · 이벤트 0', netFail.ok === false && events.length === 0);

  // 실패·취소 뒤 같은 주문을 다시 확인해 성공하면 그때 딱 1회
  const retryCalls: Call[] = [];
  const recovered = await confirmPaymentAndReport(
    { orderId: 'ord_cancel', mode: 'portone' },
    { fetchImpl: reply(200, { ok: true, orderId: 'ord_cancel', alreadyPaid: false, credits: 0, kind: 'unlock', packId: 'pack_4', amount: 5900 }, retryCalls), storage, track, now },
  );
  check('실패 뒤 정상 확인 시 그때 1회 보고', recovered.ok && recovered.reported === true && events.length === 1);
}

console.log('\n[5] 토스 경로 회귀 — confirm 경로 · 서버 금액으로 1회 보고');
{
  resetPurchaseTrackingMemoryForTests();
  const storage = new MemoryStorage();
  const { events, track } = collect();
  const calls: Call[] = [];
  const outcome = await confirmPaymentAndReport(
    { orderId: 'ord_toss_ok', mode: 'toss', paymentKey: 'pk_test', amount: 7900 },
    { fetchImpl: reply(200, { ok: true, orderId: 'ord_toss_ok', alreadyPaid: false, credits: 0, kind: 'unlock', packId: 'pack_5', amount: 7900 }, calls), storage, track, now },
  );
  check('토스는 /api/checkout/confirm 으로 요청', calls[0]?.url === '/api/checkout/confirm' && JSON.parse(String(calls[0]?.init?.body)).paymentKey === 'pk_test');
  check('토스도 purchase 1회 · 금액·거래번호', outcome.ok && outcome.reported === true && events.length === 1 && events[0].props.value === 7900 && events[0].props.transaction_id === 'ord_toss_ok');
}

console.log('\n[6] 저장소를 못 쓰는 브라우저 — 이 탭 메모리 가드로 중복 0');
{
  resetPurchaseTrackingMemoryForTests();
  const storage = new ThrowingStorage();
  const { events, track } = collect();
  const first = reportPurchaseOnce({ orderId: 'ord_nostore', amount: 5900, kind: 'unlock' }, { storage, track, now });
  const second = reportPurchaseOnce({ orderId: 'ord_nostore', amount: 5900, kind: 'unlock' }, { storage, track, now });
  check('저장소 실패해도 첫 보고는 1회', first === true && second === false && events.length === 1);
}

console.log('\n[7] TTL — 30일 지난 저장 기록은 보고 대상 (그 안은 중복 차단)');
{
  resetPurchaseTrackingMemoryForTests();
  const storage = new MemoryStorage();
  storage.setItem(`${PURCHASE_REPORTED_PREFIX}ord_ttl`, String(now - PURCHASE_REPORTED_TTL_MS + 1000));
  check('TTL 안이면 중복으로 막힘', claimPurchaseReport('ord_ttl', storage, now) === false);
  resetPurchaseTrackingMemoryForTests();
  storage.setItem(`${PURCHASE_REPORTED_PREFIX}ord_ttl2`, String(now - PURCHASE_REPORTED_TTL_MS - 1000));
  check('TTL 지나면 다시 보고 가능', claimPurchaseReport('ord_ttl2', storage, now) === true);
  check('빈 주문번호는 보고하지 않는다', claimPurchaseReport('   ', storage, now) === false);
}

console.log('\n[7b] 계측(track)이 예외를 던져도 결제 확인 성공은 유지된다');
{
  resetPurchaseTrackingMemoryForTests();
  const storage = new MemoryStorage();
  const calls: Call[] = [];
  const outcome = await confirmPaymentAndReport(
    { orderId: 'ord_track_throw', mode: 'portone' },
    {
      fetchImpl: reply(200, { ok: true, orderId: 'ord_track_throw', alreadyPaid: false, credits: 0, kind: 'unlock', packId: 'pack_6', amount: 5900 }, calls),
      storage,
      track: () => { throw new Error('analytics exploded'); },
      now,
    },
  );
  check('track 예외에도 outcome.ok === true', outcome.ok === true);
  check('성공 결과(kind·packId·amount)를 그대로 돌려준다', outcome.ok && outcome.result.kind === 'unlock' && outcome.result.packId === 'pack_6' && outcome.result.amount === 5900);
}

console.log('\n[8] 화면 배선 — PaymentSuccess 가 포트원 경로를 더 이상 제외하지 않는다');
{
  const src = read('src/components/payments/PaymentSuccess.tsx');
  check("mode !== 'portone' 조건 제거됨", !src.includes("mode !== 'portone'"));
  check('confirmPaymentAndReport 를 쓴다', src.includes('confirmPaymentAndReport(data') && src.includes('browserPurchaseStorage()'));
  check('화면에서 purchase 를 직접 보내지 않는다(1회 가드는 lib 담당)', !src.includes("track('purchase'"));
  check('취소(code) 파라미터는 승인 확인 없이 오류 화면', src.includes("params.get('code')") && src.includes('결제가 취소되었거나'));
}

console.log(`\n결과: ${passed} passed / ${failed} failed`);
assert.ok(failed === 0, 'purchase tracking tests failed');
process.exit(failed ? 1 : 0);
