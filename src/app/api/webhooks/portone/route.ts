import { NextResponse } from 'next/server';
import { CheckoutError } from '@/lib/checkout-error';
import { portoneClientConfig } from '@/lib/payments';
import { syncRefundedOrder } from '@/lib/order-refund';
import { verifyPortoneWebhookSignature } from '@/lib/portone-webhook';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_WEBHOOK_BYTES = 64 * 1024;
const CANCELLATION_EVENTS = new Set(['Transaction.Cancelled', 'Transaction.PartialCancelled']);

function json(body: unknown, status = 200) {
  return NextResponse.json(body, { status });
}

/**
 * POST /api/webhooks/portone — PortOne V2 결제 취소(환불) 웹훅.
 *
 *  · 웹훅 본문은 트리거일 뿐이다. 취소 여부·금액·상점은 PortOne 결제 단건 조회로만 확인한다.
 *  · Transaction.Cancelled: PAID 주문을 CANCELLED 로 전이하고 지급 권리를 회수한다(멱등).
 *  · Transaction.PartialCancelled: 자동 회수하지 않고 운영 대사 이벤트만 남긴다.
 *  · PORTONE_WEBHOOK_SECRET 이 설정돼 있으면 Standard Webhooks 서명을 먼저 검증한다.
 *  · 2xx 를 돌려주면 PortOne 은 재전송을 멈춘다. 조회 실패(503)·저장소 경합만 재시도를 유도한다.
 */
export async function POST(req: Request) {
  const rawBody = await req.text().catch(() => null);
  if (rawBody === null) return json({ ok: false, error: { code: 'INVALID_BODY' } }, 400);
  if (Buffer.byteLength(rawBody, 'utf8') > MAX_WEBHOOK_BYTES) return json({ ok: false, error: { code: 'BODY_TOO_LARGE' } }, 413);

  const secret = process.env.PORTONE_WEBHOOK_SECRET || '';
  if (secret) {
    const verified = verifyPortoneWebhookSignature({
      secret,
      rawBody,
      webhookId: req.headers.get('webhook-id'),
      webhookTimestamp: req.headers.get('webhook-timestamp'),
      webhookSignature: req.headers.get('webhook-signature'),
    });
    if (!verified.valid) return json({ ok: false, error: { code: 'INVALID_SIGNATURE', reason: verified.reason } }, 401);
  }

  let event: { type?: unknown; data?: { paymentId?: unknown; storeId?: unknown } };
  try {
    event = JSON.parse(rawBody);
  } catch {
    return json({ ok: false, error: { code: 'INVALID_JSON' } }, 400);
  }
  const type = typeof event?.type === 'string' ? event.type : '';
  if (!CANCELLATION_EVENTS.has(type)) {
    // 알 수 없는 이벤트 타입은 오류 없이 무시한다(PortOne V2 웹훅 권장).
    return json({ ok: true, received: true, ignored: true, reason: type ? 'UNHANDLED_TYPE' : 'MISSING_TYPE' });
  }
  const paymentId = typeof event?.data?.paymentId === 'string' ? event.data.paymentId : '';
  const storeId = typeof event?.data?.storeId === 'string' ? event.data.storeId : '';
  const config = portoneClientConfig();
  if (config && storeId && storeId !== config.storeId) {
    return json({ ok: true, received: true, ignored: true, reason: 'STORE_MISMATCH' });
  }
  if (!paymentId) return json({ ok: true, received: true, ignored: true, reason: 'MISSING_PAYMENT_ID' });

  try {
    const result = await syncRefundedOrder({ paymentKey: paymentId, actorId: 'system:portone-webhook', source: 'webhook' });
    return json({ ok: true, received: true, event: type, ...result });
  } catch (error) {
    if (error instanceof CheckoutError) {
      if (error.code === 'ORDER_NOT_FOUND') return json({ ok: true, received: true, ignored: true, reason: 'ORDER_NOT_FOUND' });
      if (error.status >= 500) return json({ ok: false, error: { code: error.code, message: error.message } }, error.status);
      // 상태를 바꾸지 않는 예외는 재전송해도 결과가 같으므로 2xx 로 끝낸다.
      return json({ ok: true, received: true, ignored: true, reason: error.code });
    }
    if ((error as { code?: string })?.code === 'STORE_BUSY') return json({ ok: false, error: { code: 'STORE_BUSY' } }, 503);
    return json({ ok: false, error: { code: 'WEBHOOK_PROCESSING_FAILED' } }, 500);
  }
}
