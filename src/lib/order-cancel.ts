import { CheckoutError } from '@/lib/checkout';
import { portoneClientConfig } from '@/lib/payments';
import { logEvent, withPaymentDB } from '@/lib/store';
import type { Order } from '@/lib/types';

/** 미결제(PENDING) 주문이 새 주문 생성을 막는 최대 기간. 경과 후에는 미결제 확인 시 자동 만료한다. */
export const PENDING_ORDER_TTL_MS = 24 * 60 * 60 * 1000;

export type OrderCancelReason = 'admin' | 'expired';

export interface OrderCancelResult {
  orderId: string;
  status: 'CANCELLED';
  alreadyCancelled: boolean;
  reason: OrderCancelReason;
}

/** 생성 후 24시간이 지난 PENDING 주문인지. createdAt 파싱 불가면 만료로 보지 않는다(안전 우선). */
export function isPendingOrderExpired(order: Pick<Order, 'status' | 'createdAt'>, now = Date.now()): boolean {
  if (order.status !== 'PENDING') return false;
  const created = Date.parse(order.createdAt);
  return Number.isFinite(created) && now - created >= PENDING_ORDER_TTL_MS;
}

type PaymentLookup = 'PAID' | 'NOT_PAID' | 'UNKNOWN';

/**
 * 결제사에서 실제 승인 여부를 단건 조회한다.
 *  · PAID: 승인됨 — 취소 금지, 복구(recover) 대상
 *  · NOT_PAID: 결제 기록 없음(404) 또는 승인 전 상태(READY 등) — 취소 가능
 *  · UNKNOWN: 조회 실패·설정 없음 — 취소 금지(재시도)
 * 결제키가 없는 주문은 결제 준비(prepare)가 끝나지 않은 상태라 승인될 수 없다.
 */
async function lookupPayment(order: Order): Promise<PaymentLookup> {
  if (!order.paymentKey) return 'NOT_PAID';
  if (order.provider === 'portone') {
    const config = portoneClientConfig();
    if (!config) return 'UNKNOWN';
    let response: Response;
    try {
      response = await fetch(`https://api.portone.io/payments/${encodeURIComponent(order.paymentKey)}?storeId=${encodeURIComponent(config.storeId)}`, {
        headers: { Authorization: `PortOne ${process.env.PORTONE_API_SECRET}` },
        signal: AbortSignal.timeout(15_000),
        cache: 'no-store',
      });
    } catch { return 'UNKNOWN'; }
    if (response.status === 404) return 'NOT_PAID';
    if (!response.ok) return 'UNKNOWN';
    const data = await response.json().catch(() => null) as { status?: string } | null;
    if (!data?.status) return 'UNKNOWN';
    return data.status === 'PAID' ? 'PAID' : 'NOT_PAID';
  }
  if (order.provider === 'toss') {
    if (!process.env.TOSS_SECRET_KEY) return 'UNKNOWN';
    let response: Response;
    try {
      response = await fetch(`https://api.tosspayments.com/v1/payments/${encodeURIComponent(order.paymentKey)}`, {
        headers: { Authorization: `Basic ${Buffer.from(`${process.env.TOSS_SECRET_KEY}:`).toString('base64')}` },
        signal: AbortSignal.timeout(15_000),
        cache: 'no-store',
      });
    } catch { return 'UNKNOWN'; }
    if (response.status === 404) return 'NOT_PAID';
    if (!response.ok) return 'UNKNOWN';
    const data = await response.json().catch(() => null) as { status?: string } | null;
    if (!data?.status) return 'UNKNOWN';
    return data.status === 'DONE' ? 'PAID' : 'NOT_PAID';
  }
  if (order.provider === 'mock' && process.env.NODE_ENV !== 'production') return 'NOT_PAID';
  return 'UNKNOWN';
}

/**
 * PENDING 주문을 안전하게 취소한다. 결제사 단건 조회로 미승인을 확인한 뒤에만
 * PENDING→CANCELLED 로 전이하고 감사 이벤트(order_cancelled)를 남긴다.
 * 이미 취소된 주문은 멱등하게 성공으로 본다. PAID 주문은 취소하지 않는다.
 */
export async function cancelPendingOrder(input: {
  orderId: string;
  actorId: string;
  reason: OrderCancelReason;
  now?: number;
}): Promise<OrderCancelResult> {
  const snapshot = await withPaymentDB((db) => {
    const order = db.orders.find((item) => item.id === input.orderId);
    return order ? { ...order } : null;
  });
  if (!snapshot) throw new CheckoutError('ORDER_NOT_FOUND', '주문을 찾을 수 없습니다', 404);
  if (snapshot.status === 'CANCELLED') {
    return { orderId: snapshot.id, status: 'CANCELLED', alreadyCancelled: true, reason: input.reason };
  }
  if (snapshot.status === 'PAID') {
    throw new CheckoutError('ORDER_ALREADY_PAID', '이미 승인된 주문은 취소할 수 없습니다. 결제 복구·환불 절차를 이용해 주세요.');
  }
  if (snapshot.status !== 'PENDING') {
    throw new CheckoutError('ORDER_UNAVAILABLE', '취소할 수 없는 주문 상태입니다.');
  }
  if (input.reason === 'expired' && !isPendingOrderExpired(snapshot, input.now)) {
    throw new CheckoutError('ORDER_NOT_EXPIRED', '아직 만료 기간(24시간)이 지나지 않은 주문입니다.');
  }

  const lookup = await lookupPayment(snapshot);
  if (lookup === 'PAID') {
    throw new CheckoutError('ORDER_ALREADY_PAID', '결제사에서 승인된 결제가 확인되어 취소하지 않았습니다. 결제 복구를 이용해 주세요.');
  }
  if (lookup === 'UNKNOWN') {
    throw new CheckoutError('PAYMENT_RETRY', '결제 승인 여부를 확인하지 못해 취소하지 않았습니다. 잠시 후 다시 시도해 주세요.', 503);
  }

  const cancelledAt = new Date(input.now ?? Date.now()).toISOString();
  const result = await withPaymentDB((db): OrderCancelResult | 'PAID' | null => {
    const order = db.orders.find((item) => item.id === input.orderId);
    if (!order) return null;
    if (order.status === 'CANCELLED') return { orderId: order.id, status: 'CANCELLED', alreadyCancelled: true, reason: input.reason };
    if (order.status === 'PAID') return 'PAID';
    // 조회 이후 결제 준비가 다시 시작돼 결제키가 바뀌었다면 취소하지 않는다.
    if (order.status !== 'PENDING' || order.paymentKey !== snapshot.paymentKey) return null;
    order.status = 'CANCELLED';
    order.cancelledAt = cancelledAt;
    order.cancelReason = input.reason;
    logEvent(db, order.userId, 'order_cancelled', {
      orderId: order.id, sku: order.sku, amount: order.amount,
      reason: input.reason, actorId: input.actorId,
    });
    return { orderId: order.id, status: 'CANCELLED', alreadyCancelled: false, reason: input.reason };
  });
  if (result === 'PAID') {
    throw new CheckoutError('ORDER_ALREADY_PAID', '이미 승인된 주문은 취소할 수 없습니다. 결제 복구·환불 절차를 이용해 주세요.');
  }
  if (!result) {
    throw new CheckoutError('PAYMENT_REVIEW', '주문 상태가 바뀌어 취소하지 않았습니다. 상태를 다시 확인해 주세요.');
  }
  return result;
}

/**
 * 24시간 지난 PENDING 주문을 미결제 확인 후 자동 만료한다.
 * 승인됐거나 조회가 불확실한 주문은 건드리지 않는다. 한 번에 limit 건까지만 처리한다.
 */
export async function expireStalePendingOrders(input: {
  userId?: string;
  limit?: number;
  now?: number;
} = {}): Promise<{ scanned: number; expired: string[]; skipped: string[] }> {
  const now = input.now ?? Date.now();
  const limit = Math.max(1, Math.min(input.limit ?? 20, 100));
  const candidates = await withPaymentDB((db) => db.orders
    .filter((order) => (!input.userId || order.userId === input.userId) && isPendingOrderExpired(order, now))
    .slice(0, limit)
    .map((order) => order.id));
  const expired: string[] = [];
  const skipped: string[] = [];
  for (const orderId of candidates) {
    try {
      const result = await cancelPendingOrder({ orderId, actorId: 'system:order-expiry', reason: 'expired', now });
      if (!result.alreadyCancelled) expired.push(orderId);
    } catch {
      skipped.push(orderId);
    }
  }
  return { scanned: candidates.length, expired, skipped };
}
