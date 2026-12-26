import { paymentProvider, portoneClientConfig } from '@/lib/payments';
import { DIGITAL_CONSENT_VERSION } from '@/lib/payment-methods';
import { isOrderPayable, SKUS } from '@/lib/pricing';
import { logEvent, uid, withPaymentDB } from '@/lib/store';
import type { Order } from '@/lib/types';
import { addDays, isPackPassOrder, PACK_PASS_DAYS } from '@/lib/direct-purchase';
import { DOWNLOAD_PERIOD_DAYS } from '@/lib/download-policy';
import { CheckoutError } from '@/lib/checkout-error';
import { syncRefundedOrder } from '@/lib/order-refund';

// 기존 import 경로(`@/lib/checkout`) 호환을 위해 다시 내보낸다.
export { CheckoutError } from '@/lib/checkout-error';

export interface CheckoutConfirmation {
  orderId: string;
  paymentKey: string;
  amount: number;
}

export interface CheckoutResult {
  orderId: string;
  alreadyPaid: boolean;
  credits: number;
  kind: Order['kind'];
  /** 주문 금액(원) — 클라이언트 purchase 계측의 value 로 쓴다(서버 저장값만 신뢰). */
  amount: number;
  packId?: string;
}

type Reservation =
  | { error: string }
  | { paid: true; order: Order; balance: number }
  | { paid: false; order: Order };

interface TossPayment {
  paymentKey?: string;
  orderId?: string;
  totalAmount?: number;
  status?: string;
  method?: string;
}

interface PortOnePayment {
  id?: string;
  status?: string;
  amount?: { total?: number };
  currency?: string;
  storeId?: string;
  customData?: string;
  channel?: { key?: string; type?: string };
  method?: { type?: string; provider?: string };
}

/** 포트원 V2 결제 단건 조회로 승인 상태와 금액을 검증한다. */
async function verifyPortonePayment(input: CheckoutConfirmation, order: Order) {
  const config = portoneClientConfig();
  if (!config) throw retryError();
  let response: Response;
  try {
    response = await fetch(`https://api.portone.io/payments/${encodeURIComponent(input.paymentKey)}?storeId=${encodeURIComponent(config.storeId)}`, {
      headers: { Authorization: `PortOne ${process.env.PORTONE_API_SECRET}` },
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
  } catch {
    throw retryError();
  }
  if (!response.ok) throw retryError();

  const data = await response.json().catch(() => null) as PortOnePayment | null;
  if (data && data.status === 'CANCELLED' && data.id === input.paymentKey && (!data.storeId || data.storeId === config.storeId)) {
    // PG에서 이미 취소된 주문 — 상태를 '승인 대기'로 남겨 두지 않고 호출자가 취소 동기화·권리 회수를 하도록 알린다.
    throw new CheckoutError('ORDER_CANCELLED', '결제가 취소(환불)된 주문이에요. 구매 내역에서 상태를 확인해 주세요.');
  }
  if (!data || data.status !== 'PAID' || data.amount?.total !== input.amount || data.id !== input.paymentKey || data.currency !== 'KRW' || data.storeId !== config.storeId) {
    throw new CheckoutError('PAYMENT_REVIEW', '결제 상태를 자동 확인할 수 없어요. 고객센터에 주문번호를 알려 주세요.');
  }
  if (order.checkoutVersion === 2) {
    let metadata: { orderId?: string } | null = null;
    try { metadata = JSON.parse(data.customData ?? 'null'); } catch { /* malformed metadata is never trusted */ }
    const methodMatches = order.paymentMethod === 'CARD'
      ? data.method?.type === 'PaymentMethodCard'
      : data.method?.type === 'PaymentMethodEasyPay' && data.method.provider === order.paymentMethod;
    if (metadata?.orderId !== order.id || data.channel?.key !== config.channelKey || !methodMatches || (process.env.NODE_ENV === 'production' && data.channel?.type !== 'LIVE')) {
      throw new CheckoutError('PAYMENT_REVIEW', '상점·주문·결제수단 확인이 필요합니다. 고객센터에 주문번호를 알려 주세요.');
    }
  } else if (data.method?.type !== 'PaymentMethodCard') {
    // 이전 카드 전용 주문은 승인된 카드 결제만 복구한다.
    throw new CheckoutError('PAYMENT_REVIEW', '기존 주문의 결제수단 확인이 필요합니다. 고객센터에 문의해 주세요.');
  }
}

function retryError() {
  return new CheckoutError('PAYMENT_RETRY', '결제 승인 결과를 확인하지 못했어요. 다시 확인하거나 고객센터에 문의해 주세요.', 503);
}

async function verifyTossPayment(input: CheckoutConfirmation, order: Order) {
  let response: Response;
  if (!isOrderPayable(order)) {
    // 판매 종료 상품의 복구는 조회만 한다. 승인 API로 새로운 충전 결제를 만들지 않는다.
    try {
      response = await fetch(`https://api.tosspayments.com/v1/payments/${encodeURIComponent(input.paymentKey)}`, {
        headers: { Authorization: `Basic ${Buffer.from(`${process.env.TOSS_SECRET_KEY}:`).toString('base64')}` },
        signal: AbortSignal.timeout(15_000), cache: 'no-store',
      });
    } catch { throw retryError(); }
  } else {
  try {
    response = await fetch('https://api.tosspayments.com/v1/payments/confirm', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${process.env.TOSS_SECRET_KEY}:`).toString('base64')}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': input.orderId,
      },
      body: JSON.stringify({ paymentKey: input.paymentKey, orderId: input.orderId, amount: input.amount }),
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
  } catch {
    throw retryError();
  }

  }
  // 승인 응답을 놓쳤거나 멱등 응답이 만료된 경우 결제키 조회로 복구한다.
  if (!response.ok) {
    try {
      response = await fetch(`https://api.tosspayments.com/v1/payments/${encodeURIComponent(input.paymentKey)}`, {
        headers: { Authorization: `Basic ${Buffer.from(`${process.env.TOSS_SECRET_KEY}:`).toString('base64')}` },
        signal: AbortSignal.timeout(15_000),
        cache: 'no-store',
      });
    } catch {
      throw retryError();
    }
  }
  if (!response.ok) throw retryError();

  const data = await response.json().catch(() => null) as TossPayment | null;
  if (data && data.status === 'CANCELED' && data.paymentKey === input.paymentKey && data.orderId === input.orderId) {
    throw new CheckoutError('ORDER_CANCELLED', '결제가 취소(환불)된 주문이에요. 구매 내역에서 상태를 확인해 주세요.');
  }
  if (!data || data.paymentKey !== input.paymentKey || data.orderId !== input.orderId || data.totalAmount !== input.amount || data.status !== 'DONE' || !['카드', '간편결제'].includes(data.method ?? '')) {
    throw new CheckoutError('PAYMENT_REVIEW', '결제 상태를 자동 확인할 수 없어요. 고객센터에 주문번호를 알려 주세요.');
  }
}

/** 주문 소유자와 금액을 검증하고, 승인된 결제만 한 번 지급한다. */
export async function confirmCheckout(userId: string, input: CheckoutConfirmation): Promise<CheckoutResult> {
  const provider = paymentProvider();
  // 검증된 주문과 결제키를 먼저 저장해 타임아웃 후에도 같은 키로 복구한다.
  const reserved = await withPaymentDB((db): Reservation => {
    const order = db.orders.find((item) => item.id === input.orderId && item.userId === userId);
    if (!order || order.provider !== provider) return { error: 'ORDER_NOT_FOUND' };
    // 팩 잠금 해제 주문은 대상 팩이 아직 내 것이고 잠겨 있을 때만 유효하다.
    // 유형별 완성권(packId 없는 unlock)은 대상 팩이 아직 없으므로 팩 확인을 건너뛴다.
    if (order.kind === 'unlock' && order.packId) {
      const pack = db.packs.find((item) => item.id === order.packId && item.userId === userId);
      if (!pack) return { error: 'ORDER_NOT_FOUND' };
      if (pack.unlockedAt && order.status !== 'PAID') return { error: 'ORDER_UNAVAILABLE' };
    }
    if (order.checkoutVersion === 2 && (!isOrderPayable(order) || order.consentVersion !== DIGITAL_CONSENT_VERSION || order.consentSnapshot?.packId !== order.packId || order.consentSnapshot?.amount !== order.amount || order.consentSnapshot?.cuts !== 12)) return { error: 'CONSENT_REQUIRED' };
    if (provider === 'portone' && !order.paymentKey && order.checkoutVersion !== 2) {
      const legacyStem = order.id.replace(/[^a-zA-Z0-9]/g, '').replace(/^ord/, '').slice(0, 10);
      if (!input.paymentKey.startsWith(`${legacyStem}-`)) return { error: 'KEY_MISMATCH' };
    }
    if (order.amount !== input.amount) return { error: 'AMOUNT_MISMATCH' };
    if (!order.consentAt) return { error: 'CONSENT_REQUIRED' };
    if (order.checkoutVersion === 2 && provider === 'portone' && !order.paymentKey) return { error: 'CONSENT_REQUIRED' };
    if (order.paymentKey && order.paymentKey !== input.paymentKey) return { error: 'KEY_MISMATCH' };
    if (order.status === 'PAID') return { paid: true, order, balance: db.users.find((user) => user.id === userId)?.credits ?? 0 };
    if (order.status !== 'PENDING') return { error: 'ORDER_UNAVAILABLE' };
    if (!db.users.some((user) => user.id === userId)) return { error: 'ORDER_NOT_FOUND' };
    if (db.orders.some((other) => other.id !== order.id && other.provider === provider && other.paymentKey === input.paymentKey && other.status === 'PAID')) return { error: 'KEY_MISMATCH' };
    order.paymentKey = input.paymentKey;
    return { paid: false, order };
  });

  if ('error' in reserved) {
    const messages: Record<string, string> = {
      ORDER_NOT_FOUND: '주문 또는 결제 정보를 확인해 주세요.',
      AMOUNT_MISMATCH: '주문 또는 결제 정보를 확인해 주세요.',
      CONSENT_REQUIRED: '주문 또는 결제 정보를 확인해 주세요.',
      KEY_MISMATCH: '주문 또는 결제 정보를 확인해 주세요.',
      ORDER_UNAVAILABLE: '주문 또는 결제 정보를 확인해 주세요.',
    };
    throw new CheckoutError(reserved.error, messages[reserved.error] ?? '주문 또는 결제 정보를 확인해 주세요.', reserved.error === 'ORDER_NOT_FOUND' ? 404 : 409);
  }
  if (reserved.paid) return { orderId: reserved.order.id, alreadyPaid: true, credits: reserved.balance, kind: reserved.order.kind, amount: reserved.order.amount, ...(reserved.order.packId ? { packId: reserved.order.packId } : {}) };

  if (provider === 'toss') {
    await verifyTossPayment(input, reserved.order);
  } else if (provider === 'portone') {
    await verifyPortonePayment(input, reserved.order);
  } else if (provider !== 'mock' || process.env.NODE_ENV === 'production' || !input.paymentKey.startsWith('mock_')) {
    throw new CheckoutError('PAYMENT_UNAVAILABLE', '결제 연동이 준비되지 않아 지금은 구매할 수 없어요', 503);
  }

  // 승인 후 주문 상태, 크레딧 원장과 잔액을 한 번의 CAS 트랜잭션에 반영한다.
  const settled = await withPaymentDB((db): { alreadyPaid: boolean; balance: number } | null => {
    const order = db.orders.find((item) => item.id === input.orderId && item.userId === userId);
    const account = db.users.find((user) => user.id === userId);
    if (!order || !account || order.paymentKey !== input.paymentKey || order.provider !== provider || order.amount !== input.amount) return null;
    if (order.status === 'PAID') return { alreadyPaid: true, balance: account.credits };
    if (order.status !== 'PENDING') return null;
    if (db.orders.some((other) => other.id !== order.id && other.provider === provider && other.paymentKey === input.paymentKey && other.status === 'PAID')) return null;
    const nowIso = new Date().toISOString();
    if (isPackPassOrder(order)) {
      // 유형별 완성권: 금액·크레딧을 쌓지 않고, 그 유형 팩 1개에 쓸 1회 권리만 주문에 기록한다.
      order.status = 'PAID';
      order.paidAt = nowIso;
      order.passExpiresAt = addDays(nowIso, PACK_PASS_DAYS);
      logEvent(db, userId, 'pack_pass_paid', { orderId: order.id, sku: order.sku, amount: order.amount });
      return { alreadyPaid: false, balance: account.credits };
    }
    if (order.kind === 'ready') {
      // 기성 상품: 결제 승인 즉시 다운로드 권한(결제일 + 1년)을 연다.
      order.status = 'PAID';
      order.paidAt = nowIso;
      order.downloadExpiresAt = addDays(nowIso, DOWNLOAD_PERIOD_DAYS);
      logEvent(db, userId, 'ready_product_paid', { orderId: order.id, sku: order.sku, amount: order.amount });
      return { alreadyPaid: false, balance: account.credits };
    }
    if (order.kind === 'unlock') {
      const pack = db.packs.find((item) => item.id === order.packId && item.userId === userId);
      if (!pack) return null;
      if (!pack.unlockedAt) {
        pack.unlockedAt = nowIso;
        pack.unlockSku = order.sku;
      }
      order.status = 'PAID';
      order.paidAt = nowIso;
      logEvent(db, userId, 'pack_unlocked', { packId: pack.id, sku: order.sku, amount: order.amount });
      return { alreadyPaid: false, balance: account.credits };
    }
    if (order.kind === 'subscription') {
      account.plan = order.plan ?? 'STUDIO';
      const days = SKUS[order.sku]?.days ?? 30;
      account.planExpiresAt = new Date(Date.now() + days * 86400_000).toISOString();
      if (order.credits > 0) {
        account.credits += order.credits;
        db.credits.push({ id: uid('cr'), userId, delta: order.credits, reason: 'SUBSCRIPTION_GRANT', refType: 'order', refId: order.id, balanceAfter: account.credits, createdAt: nowIso });
      }
      order.status = 'PAID';
      order.paidAt = nowIso;
      logEvent(db, userId, 'order_paid', { orderId: order.id, amount: order.amount, provider, plan: account.plan });
      return { alreadyPaid: false, balance: account.credits };
    }
    if (order.kind === 'goods') {
      if (!('goodsStatus' in order) || order.goodsStatus !== 'PENDING_PAYMENT' || !order.productImageId) return null;
      order.status = 'PAID';
      order.paidAt = new Date().toISOString();
      order.goodsStatus = 'AWAITING_FULFILLMENT';
      logEvent(db, userId, 'order_paid', { orderId: order.id, amount: order.amount, provider });
      return { alreadyPaid: false, balance: account.credits };
    }
    if (db.credits.some((entry) => entry.userId === userId && entry.reason === 'PURCHASE' && entry.refType === 'order' && entry.refId === order.id)) return null;
    account.credits += order.credits;
    const now = new Date().toISOString();
    db.credits.push({ id: uid('cr'), userId, delta: order.credits, reason: 'PURCHASE', refType: 'order', refId: order.id, balanceAfter: account.credits, createdAt: now });
    order.status = 'PAID';
    order.paidAt = now;
    logEvent(db, userId, 'order_paid', { orderId: order.id, amount: order.amount, provider });
    return { alreadyPaid: false, balance: account.credits };
  });
  if (!settled) throw new CheckoutError('PAYMENT_REVIEW', '결제 확인이 필요합니다. 고객센터에 문의해 주세요.');
  return { orderId: input.orderId, alreadyPaid: settled.alreadyPaid, credits: settled.balance, kind: reserved.order.kind, amount: reserved.order.amount, ...(reserved.order.packId ? { packId: reserved.order.packId } : {}) };
}

/** 저장된 결제키만 사용하므로 닫힌 결제창의 주문도 소유자가 안전하게 복구할 수 있다. */
export async function recoverCheckout(userId: string, orderId: string): Promise<CheckoutResult> {
  const snapshot = await withPaymentDB((db) => {
    const order = db.orders.find((item) => item.id === orderId && item.userId === userId);
    if (!order) return null;
    return {
      paymentKey: order.paymentKey,
      amount: order.amount,
      status: order.status,
      kind: order.kind,
      packId: order.packId,
      balance: db.users.find((user) => user.id === userId)?.credits ?? 0,
    };
  });
  if (!snapshot) throw new CheckoutError('ORDER_NOT_FOUND', '주문을 찾을 수 없습니다', 404);
  if (snapshot.status === 'PAID') {
    // PG에서 이미 취소됐는데 앱만 PAID 로 남은 주문은 복구 시 취소를 동기화하고 권리를 회수한다.
    const synced = await syncRefundedOrder({ orderId, actorId: `recover:${userId}`, source: 'recover' }).catch(() => null);
    if (synced?.changed || synced?.alreadyCancelled) {
      throw new CheckoutError('ORDER_CANCELLED', '결제가 취소(환불)되어 구매 권리가 회수된 주문이에요.', 409);
    }
    return { orderId, alreadyPaid: true, credits: snapshot.balance, kind: snapshot.kind, amount: snapshot.amount, ...(snapshot.packId ? { packId: snapshot.packId } : {}) };
  }
  if (snapshot.status !== 'PENDING') {
    throw new CheckoutError('ORDER_UNAVAILABLE', '복구할 수 없는 주문 상태입니다. 고객센터에 문의해 주세요.');
  }
  if (!snapshot.paymentKey) throw new CheckoutError('PAYMENT_NOT_STARTED', '저장된 결제 승인 정보가 없습니다. 주문 페이지에서 결제를 먼저 진행해 주세요.');
  try {
    return await confirmCheckout(userId, { orderId, paymentKey: snapshot.paymentKey, amount: snapshot.amount });
  } catch (error) {
    if (error instanceof CheckoutError && error.code === 'ORDER_CANCELLED') {
      // 승인 대기 주문이 PG에서 이미 취소됐다면 CANCELLED 로 정리한다(지급 권리 없음, 멱등).
      await syncRefundedOrder({ orderId, actorId: `recover:${userId}`, source: 'recover' }).catch(() => null);
    }
    throw error;
  }
}
