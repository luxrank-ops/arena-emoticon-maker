import { CheckoutError } from '@/lib/checkout-error';
import { isPackPassOrder } from '@/lib/direct-purchase';
import { portoneClientConfig } from '@/lib/payments';
import { logEvent, uid, withPaymentDB } from '@/lib/store';
import type { DB } from '@/lib/store';
import type { Order } from '@/lib/types';

/**
 * PG 취소(환불) 확인 → 주문 CANCELLED 전이 + 지급 권리 회수.
 *
 * 원칙
 *  · 웹훅 본문·관리자 입력은 트리거일 뿐이다. 취소 여부는 반드시 결제사 단건 조회로 확인하고,
 *    결제 ID·상점·금액·통화(v2 주문은 customData.orderId 까지)가 주문과 일치할 때만 반영한다.
 *  · 상태 전이와 권리 회수는 한 번의 withPaymentDB(CAS) 트랜잭션으로 함께 저장한다.
 *  · 이미 CANCELLED 인 주문은 멱등하게 성공으로 돌려주고 아무것도 다시 바꾸지 않는다.
 *  · 부분 취소(PARTIAL_CANCELLED)는 자동 회수하지 않고 운영 대사 대상 이벤트만 남긴다.
 *  · 자동 회수 범위를 벗어난 경우(이미 사용한 크레딧·배송된 굿즈 등)는 reviewRequired 로 표시한다.
 */

export type ProviderPaymentState = 'PAID' | 'CANCELLED' | 'PARTIAL_CANCELLED' | 'NOT_PAID' | 'UNKNOWN';

export interface ProviderPaymentSnapshot {
  state: ProviderPaymentState;
  rawStatus?: string;
  paymentId: string;
  /** 결제사 응답이 이 주문의 결제 ID·금액·상점과 일치하는지 */
  matched: boolean;
  reason?: string;
  cancelledAt?: string;
  cancellationId?: string;
}

export interface RefundRevocation {
  kind: Order['kind'];
  /** 기성 상품(ready): 상태 전이만으로 다운로드가 닫힘 */
  readyDownloadClosed?: boolean;
  /** 잠금 해제 팩(직접 결제·완성권 사용)을 다시 잠금 */
  packRelocked?: string;
  /** 유형별 완성권: unused=미사용 취소, used=사용된 완성권으로 연 팩 회수 시도 */
  passRevoked?: 'unused' | 'used';
  /** 미사용 크레딧 회수량(환불 원장에 REFUND 로 기록) */
  creditsClawedBack?: number;
  /** 이미 써서 자동 회수하지 못한 크레딧 */
  creditsUnrecovered?: number;
  planRevoked?: boolean;
  goodsCancelled?: boolean;
}

export interface RefundSyncResult {
  orderId: string;
  status: Order['status'];
  providerState: ProviderPaymentState;
  /** 이번 호출로 주문이 CANCELLED 로 바뀌었는지 */
  changed: boolean;
  alreadyCancelled: boolean;
  /** 승인 전 PENDING 주문이 PG 취소 확인으로 정리된 경우(지급 권리 없음) */
  cancelledWithoutGrant?: boolean;
  revoked?: RefundRevocation;
  /** 자동 처리하지 못해 수동 대사가 필요한 이유 코드 */
  reviewRequired?: string;
}

export type RefundSource = 'webhook' | 'admin' | 'recover';

interface PortOnePaymentResponse {
  id?: string;
  status?: string;
  storeId?: string;
  currency?: string;
  amount?: { total?: number; cancelled?: number };
  customData?: string;
  cancelledAt?: string;
  cancellations?: { id?: string; status?: string; totalAmount?: number; cancelledAt?: string }[];
}

interface TossPaymentResponse {
  paymentKey?: string;
  orderId?: string;
  totalAmount?: number;
  currency?: string;
  status?: string;
  cancels?: { cancelAmount?: number; canceledAt?: string; cancelStatus?: string }[];
}

function isoOrUndefined(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : undefined;
}

async function lookupPortone(order: Order): Promise<ProviderPaymentSnapshot> {
  const paymentId = order.paymentKey ?? '';
  const config = portoneClientConfig();
  const apiSecret = process.env.PORTONE_API_SECRET || '';
  if (!config || !apiSecret) return { state: 'UNKNOWN', paymentId, matched: false, reason: 'PORTONE_NOT_CONFIGURED' };
  let response: Response;
  try {
    response = await fetch(`https://api.portone.io/payments/${encodeURIComponent(paymentId)}?storeId=${encodeURIComponent(config.storeId)}`, {
      headers: { Authorization: `PortOne ${apiSecret}` },
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
  } catch {
    return { state: 'UNKNOWN', paymentId, matched: false, reason: 'LOOKUP_FAILED' };
  }
  if (response.status === 404) return { state: 'NOT_PAID', paymentId, matched: false, reason: 'PAYMENT_NOT_FOUND' };
  if (!response.ok) return { state: 'UNKNOWN', paymentId, matched: false, reason: `LOOKUP_HTTP_${response.status}` };
  const data = await response.json().catch(() => null) as PortOnePaymentResponse | null;
  if (!data || typeof data.status !== 'string') return { state: 'UNKNOWN', paymentId, matched: false, reason: 'LOOKUP_INVALID' };

  const state: ProviderPaymentState = data.status === 'PAID' ? 'PAID'
    : data.status === 'CANCELLED' ? 'CANCELLED'
      : data.status === 'PARTIAL_CANCELLED' ? 'PARTIAL_CANCELLED'
        : 'NOT_PAID';

  let mismatch: string | undefined;
  if (data.id !== paymentId) mismatch = 'PAYMENT_ID_MISMATCH';
  else if (data.storeId && data.storeId !== config.storeId) mismatch = 'STORE_MISMATCH';
  else if (data.currency && data.currency !== 'KRW') mismatch = 'CURRENCY_MISMATCH';
  else if (typeof data.amount?.total !== 'number' || data.amount.total !== order.amount) mismatch = 'AMOUNT_MISMATCH';
  if (!mismatch && order.checkoutVersion === 2) {
    let metadata: { orderId?: string } | null = null;
    try { metadata = JSON.parse(data.customData ?? 'null'); } catch { metadata = null; }
    if (metadata?.orderId !== order.id) mismatch = 'ORDER_METADATA_MISMATCH';
  }

  const succeeded = (data.cancellations ?? [])
    .filter((entry) => entry.status === 'SUCCEEDED')
    .slice()
    .sort((a, b) => String(b.cancelledAt ?? '').localeCompare(String(a.cancelledAt ?? '')))[0];

  return {
    state,
    rawStatus: data.status,
    paymentId,
    matched: !mismatch,
    ...(mismatch ? { reason: mismatch } : {}),
    cancelledAt: isoOrUndefined(succeeded?.cancelledAt ?? data.cancelledAt),
    cancellationId: succeeded?.id,
  };
}

async function lookupToss(order: Order): Promise<ProviderPaymentSnapshot> {
  const paymentId = order.paymentKey ?? '';
  const secret = process.env.TOSS_SECRET_KEY || '';
  if (!secret) return { state: 'UNKNOWN', paymentId, matched: false, reason: 'TOSS_NOT_CONFIGURED' };
  let response: Response;
  try {
    response = await fetch(`https://api.tosspayments.com/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Basic ${Buffer.from(`${secret}:`).toString('base64')}` },
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    });
  } catch {
    return { state: 'UNKNOWN', paymentId, matched: false, reason: 'LOOKUP_FAILED' };
  }
  if (response.status === 404) return { state: 'NOT_PAID', paymentId, matched: false, reason: 'PAYMENT_NOT_FOUND' };
  if (!response.ok) return { state: 'UNKNOWN', paymentId, matched: false, reason: `LOOKUP_HTTP_${response.status}` };
  const data = await response.json().catch(() => null) as TossPaymentResponse | null;
  if (!data || typeof data.status !== 'string') return { state: 'UNKNOWN', paymentId, matched: false, reason: 'LOOKUP_INVALID' };

  const state: ProviderPaymentState = data.status === 'DONE' ? 'PAID'
    : data.status === 'CANCELED' ? 'CANCELLED'
      : data.status === 'PARTIAL_CANCELED' ? 'PARTIAL_CANCELLED'
        : 'NOT_PAID';

  let mismatch: string | undefined;
  if (data.paymentKey !== paymentId) mismatch = 'PAYMENT_ID_MISMATCH';
  else if (data.orderId !== order.id) mismatch = 'ORDER_MISMATCH';
  else if (data.totalAmount !== order.amount) mismatch = 'AMOUNT_MISMATCH';
  else if (data.currency && data.currency !== 'KRW') mismatch = 'CURRENCY_MISMATCH';

  return {
    state,
    rawStatus: data.status,
    paymentId,
    matched: !mismatch,
    ...(mismatch ? { reason: mismatch } : {}),
    cancelledAt: isoOrUndefined(data.cancels?.[0]?.canceledAt),
  };
}

/** 결제사 단건 조회로 이 주문의 실제 상태를 확인한다. */
export async function lookupProviderPayment(order: Order): Promise<ProviderPaymentSnapshot> {
  if (!order.paymentKey) return { state: 'UNKNOWN', paymentId: '', matched: false, reason: 'NO_PAYMENT_KEY' };
  if (order.provider === 'portone') return lookupPortone(order);
  if (order.provider === 'toss') return lookupToss(order);
  return { state: 'UNKNOWN', paymentId: order.paymentKey, matched: false, reason: 'UNSUPPORTED_PROVIDER' };
}

/**
 * PAID 주문에 지급된 권리를 회수하거나 상태를 반영한다. 호출자가 상태를 CANCELLED 로 바꾸기 전에
 * 같은 트랜잭션 안에서 실행한다. 반환값은 감사 이벤트·보고용 요약이다.
 */
function revokeOrderEntitlements(db: DB, order: Order, nowIso: string): { revoked: RefundRevocation; reviewRequired?: string } {
  const revoked: RefundRevocation = { kind: order.kind };
  let reviewRequired: string | undefined;
  const userId = order.userId;
  const account = db.users.find((user) => user.id === userId) ?? null;

  const relockPack = (packId: string | undefined): { relocked?: string; unresolved?: boolean } => {
    if (!packId) return {};
    const pack = db.packs.find((item) => item.id === packId && item.userId === userId);
    if (!pack || !pack.unlockedAt) return {};
    // 같은 팩을 여는 다른 유료 주문이 남아 있으면 그 권리로 유지한다.
    const anotherPaidUnlock = db.orders.some((other) => other.id !== order.id && other.userId === userId && other.kind === 'unlock' && other.packId === packId && other.status === 'PAID');
    if (anotherPaidUnlock) return {};
    // 다른 SKU 권리로 열린 팩이면 자동으로 잠그지 않고 대사 대상으로 남긴다.
    if (pack.unlockSku && pack.unlockSku !== order.sku) return { unresolved: true };
    delete pack.unlockedAt;
    delete pack.unlockSku;
    return { relocked: pack.id };
  };

  if (order.kind === 'ready') {
    // status 가 CANCELLED 로 바뀌면 readyDownloadActive/findActiveReadyOrder 가 즉시 닫는다.
    revoked.readyDownloadClosed = true;
  } else if (order.kind === 'unlock') {
    if (isPackPassOrder(order)) {
      if (order.passPackId) {
        revoked.passRevoked = 'used';
        const result = relockPack(order.passPackId);
        if (result.relocked) revoked.packRelocked = result.relocked;
        else if (result.unresolved) reviewRequired ??= 'PASS_PACK_NOT_RELOCKED';
      } else {
        revoked.passRevoked = 'unused';
      }
    } else {
      const result = relockPack(order.packId);
      if (result.relocked) revoked.packRelocked = result.relocked;
      else if (result.unresolved) reviewRequired ??= 'PACK_NOT_RELOCKED';
    }
  } else if (order.kind === 'goods') {
    const goods = order as Order & { goodsStatus?: string };
    if (goods.goodsStatus === 'SHIPPED' || goods.goodsStatus === 'DELIVERED') reviewRequired ??= 'GOODS_ALREADY_SHIPPED';
    else if (goods.goodsStatus && goods.goodsStatus !== 'CANCELLED') {
      goods.goodsStatus = 'CANCELLED';
      revoked.goodsCancelled = true;
    }
  }

  if (order.kind === 'subscription' && account) {
    const plan = order.plan ?? 'STUDIO';
    const orderAt = Date.parse(order.paidAt ?? order.createdAt) || 0;
    const newerPaidSubscription = db.orders.some((other) => other.id !== order.id && other.userId === userId && other.kind === 'subscription' && other.status === 'PAID'
      && (Date.parse(other.paidAt ?? other.createdAt) || 0) > orderAt);
    if (account.plan === plan) {
      if (newerPaidSubscription) reviewRequired ??= 'PLAN_FROM_NEWER_ORDER';
      else {
        account.plan = 'FREE';
        delete account.planExpiresAt;
        revoked.planRevoked = true;
      }
    }
  }

  if (order.kind === 'credits' || order.kind === 'subscription') {
    const grants = db.credits.filter((entry) => entry.userId === userId && entry.refType === 'order' && entry.refId === order.id && entry.delta > 0
      && (entry.reason === 'PURCHASE' || entry.reason === 'SUBSCRIPTION_GRANT'));
    const granted = grants.reduce((sum, entry) => sum + entry.delta, 0) || Math.max(0, order.credits);
    if (granted > 0 && account) {
      const alreadyReversed = db.credits.some((entry) => entry.userId === userId && entry.reason === 'REFUND' && entry.refType === 'order' && entry.refId === order.id);
      if (alreadyReversed) {
        reviewRequired ??= 'CREDITS_ALREADY_REVERSED';
      } else {
        // 미사용 잔액 범위에서만 회수한다. 이미 써 버린 부분은 음수 잔액을 만들지 않고 대사 대상으로 남긴다.
        const clawback = Math.min(Math.max(0, account.credits), granted);
        if (clawback > 0) {
          account.credits -= clawback;
          db.credits.push({
            id: uid('cr'), userId, delta: -clawback, reason: 'REFUND', refType: 'order', refId: order.id,
            memo: `환불 동기화 회수 (${order.id})`, balanceAfter: account.credits, createdAt: nowIso,
          });
        }
        revoked.creditsClawedBack = clawback;
        revoked.creditsUnrecovered = granted - clawback;
        if (granted - clawback > 0) reviewRequired ??= 'CREDITS_ALREADY_USED';
      }
    }
  }

  return { revoked, ...(reviewRequired ? { reviewRequired } : {}) };
}

async function markReviewRequired(orderId: string, input: { reason: string; providerState: ProviderPaymentState; source: RefundSource; actorId: string }): Promise<void> {
  await withPaymentDB((db) => {
    const order = db.orders.find((item) => item.id === orderId);
    if (!order) return;
    logEvent(db, order.userId, 'refund_review_required', {
      orderId: order.id, sku: order.sku, amount: order.amount,
      providerState: input.providerState, reason: input.reason, source: input.source, actorId: input.actorId,
    });
  });
}

/**
 * 결제사에서 취소된 주문을 CANCELLED 로 동기화하고 지급 권리를 회수한다.
 *  · orderId 또는 paymentKey 로 주문을 찾는다.
 *  · 결제사가 아직 PAID 면 상태를 바꾸지 않고 providerState:'PAID' 로 반환한다(호출자가 409 등으로 안내).
 *  · 조회 실패·불확실은 PAYMENT_RETRY(503) 로 던져 재시도를 유도한다.
 */
export async function syncRefundedOrder(input: {
  orderId?: string;
  paymentKey?: string;
  actorId: string;
  source: RefundSource;
  now?: number;
}): Promise<RefundSyncResult> {
  if (!input.orderId && !input.paymentKey) throw new CheckoutError('ORDER_NOT_FOUND', '주문을 찾을 수 없습니다', 404);
  const snapshot = await withPaymentDB((db) => {
    const order = input.orderId
      ? db.orders.find((item) => item.id === input.orderId)
      : db.orders.find((item) => item.paymentKey === input.paymentKey);
    return order ? { ...order } : null;
  });
  if (!snapshot) throw new CheckoutError('ORDER_NOT_FOUND', '주문을 찾을 수 없습니다', 404);
  if (snapshot.status === 'CANCELLED') {
    return { orderId: snapshot.id, status: 'CANCELLED', providerState: 'CANCELLED', changed: false, alreadyCancelled: true };
  }
  if (snapshot.status !== 'PAID' && snapshot.status !== 'PENDING') {
    return { orderId: snapshot.id, status: snapshot.status, providerState: 'NOT_PAID', changed: false, alreadyCancelled: false, reviewRequired: 'ORDER_NOT_REFUNDABLE' };
  }
  if (!snapshot.paymentKey) {
    return { orderId: snapshot.id, status: snapshot.status, providerState: 'UNKNOWN', changed: false, alreadyCancelled: false, reviewRequired: 'PAYMENT_KEY_MISSING' };
  }

  const lookup = await lookupProviderPayment(snapshot);
  if (lookup.state === 'UNKNOWN') {
    throw new CheckoutError('PAYMENT_RETRY', '결제사 취소 상태를 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.', 503);
  }
  if (lookup.state !== 'CANCELLED' && lookup.state !== 'PARTIAL_CANCELLED') {
    return { orderId: snapshot.id, status: snapshot.status, providerState: lookup.state, changed: false, alreadyCancelled: false };
  }
  if (!lookup.matched) {
    const reason = lookup.reason ?? 'PAYMENT_MISMATCH';
    await markReviewRequired(snapshot.id, { reason, providerState: lookup.state, source: input.source, actorId: input.actorId });
    return { orderId: snapshot.id, status: snapshot.status, providerState: lookup.state, changed: false, alreadyCancelled: false, reviewRequired: reason };
  }
  if (lookup.state === 'PARTIAL_CANCELLED') {
    await markReviewRequired(snapshot.id, { reason: 'PARTIAL_CANCELLED', providerState: lookup.state, source: input.source, actorId: input.actorId });
    return { orderId: snapshot.id, status: snapshot.status, providerState: lookup.state, changed: false, alreadyCancelled: false, reviewRequired: 'PARTIAL_CANCELLED' };
  }

  const nowIso = new Date(input.now ?? Date.now()).toISOString();
  const cancelledAt = lookup.cancelledAt ?? nowIso;
  const applied = await withPaymentDB((db): RefundSyncResult | 'CONFLICT' | null => {
    const order = db.orders.find((item) => item.id === snapshot.id);
    if (!order) return null;
    if (order.status === 'CANCELLED') {
      return { orderId: order.id, status: 'CANCELLED', providerState: 'CANCELLED', changed: false, alreadyCancelled: true };
    }
    if (order.paymentKey !== snapshot.paymentKey || (order.status !== 'PAID' && order.status !== 'PENDING')) return 'CONFLICT';
    if (order.status === 'PENDING') {
      // 승인 전 주문에는 지급된 권리가 없다. PG 취소를 확인했으므로 CANCELLED 로 정리해 같은 상품의 재주문을 막지 않는다.
      order.status = 'CANCELLED';
      order.cancelledAt = cancelledAt;
      order.cancelReason = 'pg_cancelled';
      order.refundedAt = nowIso;
      order.refundSource = input.source;
      logEvent(db, order.userId, 'order_cancelled', {
        orderId: order.id, sku: order.sku, amount: order.amount,
        reason: 'pg_cancelled', actorId: input.actorId, source: input.source,
      });
      return { orderId: order.id, status: 'CANCELLED', providerState: 'CANCELLED', changed: true, alreadyCancelled: false, cancelledWithoutGrant: true };
    }

    const { revoked, reviewRequired } = revokeOrderEntitlements(db, order, nowIso);
    order.status = 'CANCELLED';
    order.cancelledAt = cancelledAt;
    order.cancelReason = 'pg_cancelled';
    order.refundedAt = nowIso;
    order.refundSource = input.source;
    // 감사 이벤트 meta 는 원시값만 허용하므로 회수 요약은 필드별로 펼쳐 기록한다.
    const revokedMeta: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(revoked)) {
      if (value !== undefined) revokedMeta[`revoked_${key}`] = value as string | number | boolean;
    }
    logEvent(db, order.userId, 'order_refunded', {
      orderId: order.id, sku: order.sku, amount: order.amount, kind: order.kind,
      source: input.source, actorId: input.actorId,
      cancellationId: lookup.cancellationId ?? '',
      providerCancelledAt: cancelledAt,
      ...revokedMeta,
      ...(reviewRequired ? { reviewRequired } : {}),
    });
    if (reviewRequired) {
      logEvent(db, order.userId, 'refund_review_required', {
        orderId: order.id, sku: order.sku, reason: reviewRequired, source: input.source, actorId: input.actorId,
      });
    }
    return {
      orderId: order.id, status: 'CANCELLED', providerState: 'CANCELLED', changed: true, alreadyCancelled: false,
      revoked, ...(reviewRequired ? { reviewRequired } : {}),
    };
  });
  if (applied === 'CONFLICT' || !applied) {
    throw new CheckoutError('PAYMENT_REVIEW', '주문 상태가 바뀌어 취소를 반영하지 않았습니다. 상태를 다시 확인해 주세요.', 409);
  }
  return applied;
}

/** 관리자 동기화 API가 실패 응답으로 바꿔야 하는 결과면 코드·메시지를 돌려준다. */
export function refundSyncFailure(result: RefundSyncResult): { code: string; message: string } | null {
  if (result.providerState === 'PAID') {
    return { code: 'ORDER_ALREADY_PAID', message: '결제사에서는 아직 취소되지 않았습니다. 포트원·PG에서 취소를 완료한 뒤 다시 동기화해 주세요.' };
  }
  if (result.providerState === 'PARTIAL_CANCELLED') {
    return { code: 'REFUND_PARTIAL_REVIEW', message: '부분 취소는 자동으로 권한을 회수하지 않습니다. 제공 범위를 확인해 수동 대사하세요.' };
  }
  if (result.reviewRequired === 'PAYMENT_KEY_MISSING') {
    return { code: 'PAYMENT_REVIEW', message: '결제 식별자가 없는 주문은 결제사 취소 여부를 확인할 수 없습니다. 수동 대사하세요.' };
  }
  if (result.reviewRequired === 'ORDER_NOT_REFUNDABLE') {
    return { code: 'ORDER_UNAVAILABLE', message: '취소할 수 없는 주문 상태입니다.' };
  }
  if (result.reviewRequired) {
    return { code: 'PAYMENT_REVIEW', message: '결제사 취소와 주문 정보를 대조하지 못해 자동 반영하지 않았습니다. 수동 대사하세요.' };
  }
  if (result.providerState === 'NOT_PAID' && result.status === 'PAID') {
    return { code: 'PAYMENT_REVIEW', message: '결제사에서 취소된 결제 기록을 확인하지 못했습니다. 수동 대사하세요.' };
  }
  return null;
}
