// ─────────────────────────────────────────────────────────────
// 결제 완료(purchase) 계측 — 주문(orderId) 기준 딱 1회만 보낸다.
//  · 포트원(KG이니시스) 복귀는 /api/checkout/recover, 토스는 /api/checkout/confirm 결과를 쓴다.
//  · 예전 구현은 `data.mode !== 'portone'` 로 포트원을 아예 빼고, `!json.alreadyPaid` 로 중복을 막았다.
//    → 포트원 실결제가 GA4/PostHog 에 하나도 안 잡혔고,
//      웹훅이 복귀보다 먼저 지급을 끝내 alreadyPaid=true 로 돌아오는 주문도 누락됐다.
//  · 이제는 성공 응답(포트원·토스 공통)이면 alreadyPaid 와 무관하게 orderId 로 1회만 기록한다.
//    중복 방지는 브라우저 저장소(localStorage, 주문번호만·30일 TTL) + 이 탭 메모리(저장소를 못 쓸 때 대비).
//  · 실패·취소 응답은 기록하지 않는다(같은 주문을 나중에 다시 확인해 성공하면 그때 1회 기록).
// ─────────────────────────────────────────────────────────────

export const PURCHASE_REPORTED_PREFIX = 'emotime:purchase-reported:';
/** 같은 주문의 중복 보고를 막는 기간 — 결제 복구·재방문은 이 기간 안에 일어난다. */
export const PURCHASE_REPORTED_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface PurchaseStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export type PurchasePayload =
  | { orderId: string; mode: 'portone' }
  | { orderId: string; mode?: 'toss'; paymentKey: string; amount: number };

export interface PurchaseResult {
  orderId: string;
  amount?: number;
  kind?: string;
  packId?: string;
  credits?: number;
  alreadyPaid?: boolean;
}

export type TrackFn = (event: string, props: Record<string, string | number | boolean>) => void;

/** 같은 탭에서 storage 를 못 쓰는 경우에도 중복 전송을 막기 위한 메모리 기록(모듈 수명 동안 유지) */
const reportedInMemory = new Set<string>();

/** 테스트 전용 — 실제 앱 경로에서는 호출하지 않는다. */
export function resetPurchaseTrackingMemoryForTests() {
  reportedInMemory.clear();
}

/** 브라우저 localStorage 를 안전하게 꺼낸다(시크릿 모드·저장소 차단이면 null). */
export function browserPurchaseStorage(): PurchaseStorage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function readReportedAt(key: string, storage: PurchaseStorage | null): number | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const at = Number(raw);
    return Number.isFinite(at) ? at : Number.POSITIVE_INFINITY;
  } catch {
    return null;
  }
}

/**
 * 이 주문의 purchase 이벤트를 지금 보내야 하는가?
 *  · 처음이면 기록하고 true, 이미 기록됐으면 false.
 *  · TTL 이 지난 기록은 새 주문 보고로 간주한다(같은 주문번호가 재사용되지 않으므로 사실상 정리용).
 */
export function claimPurchaseReport(orderId: string, storage: PurchaseStorage | null, now = Date.now()): boolean {
  const id = orderId.trim();
  if (!id) return false;
  if (reportedInMemory.has(id)) return false;

  const key = `${PURCHASE_REPORTED_PREFIX}${id}`;
  const reportedAt = readReportedAt(key, storage);
  if (reportedAt !== null && (reportedAt === Number.POSITIVE_INFINITY || now - reportedAt < PURCHASE_REPORTED_TTL_MS)) return false;

  reportedInMemory.add(id);
  if (storage) {
    try {
      storage.setItem(key, String(now));
    } catch {
      /* 저장소를 못 써도 이 탭 메모리 기록이 남는다 */
    }
  }
  return true;
}

/** GA4/PostHog purchase 에 넘길 값 — 주문번호는 transaction_id 로도 보낸다. */
export function purchaseEventProps(result: PurchaseResult): Record<string, string | number | boolean> {
  const props: Record<string, string | number | boolean> = {
    currency: 'KRW',
    kind: String(result.kind ?? ''),
    transaction_id: result.orderId,
  };
  if (typeof result.amount === 'number' && Number.isFinite(result.amount)) props.value = result.amount;
  return props;
}

/** 성공 결과를 받아 주문당 1회만 purchase 이벤트를 보낸다. alreadyPaid 는 중복 판단에 쓰지 않는다. */
export function reportPurchaseOnce(
  result: PurchaseResult,
  deps: { storage?: PurchaseStorage | null; track?: TrackFn; now?: number } = {},
): boolean {
  if (!result?.orderId) return false;
  if (!claimPurchaseReport(result.orderId, deps.storage ?? null, deps.now ?? Date.now())) return false;
  try {
    deps.track?.('purchase', purchaseEventProps(result));
  } catch {
    /* 계측 실패가 결제 성공 표시를 막지 않는다 */
  }
  return true;
}

export type CheckoutOutcome =
  | { ok: true; result: PurchaseResult; reported: boolean }
  | { ok: false; error: string; code?: string };

/**
 * 결제 승인 결과를 확인하고, 성공한 주문만 purchase 를 1회 기록한다.
 *  · 실패·취소(응답 !ok · 네트워크 오류 · 취소 코드)는 아무것도 기록하지 않는다.
 */
export async function confirmPaymentAndReport(
  data: PurchasePayload,
  deps: {
    fetchImpl?: typeof fetch;
    storage?: PurchaseStorage | null;
    track?: TrackFn;
    now?: number;
  } = {},
): Promise<CheckoutOutcome> {
  const f = deps.fetchImpl ?? fetch;
  try {
    // 포트원 모바일 복귀 값의 금액/성공 여부는 신뢰하지 않는다. 서버가 보관한 결제 식별자로 재조회한다.
    const res = await f(data.mode === 'portone' ? '/api/checkout/recover' : '/api/checkout/confirm', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data.mode === 'portone' ? { orderId: data.orderId } : data),
    });
    const json = (await res.json().catch(() => null)) as
      | (Partial<PurchaseResult> & { error?: { code?: string; message?: string } })
      | null;
    if (!res.ok) {
      return { ok: false, error: json?.error?.message || '결제를 확인하지 못했어요.', code: json?.error?.code };
    }
    if (!json || typeof json.orderId !== 'string' || !json.orderId) {
      return { ok: false, error: '결제를 확인하지 못했어요.' };
    }
    const result: PurchaseResult = {
      orderId: json.orderId,
      ...(typeof json.amount === 'number' ? { amount: json.amount } : {}),
      ...(typeof json.kind === 'string' ? { kind: json.kind } : {}),
      ...(typeof json.packId === 'string' ? { packId: json.packId } : {}),
      ...(typeof json.credits === 'number' ? { credits: json.credits } : {}),
      ...(typeof json.alreadyPaid === 'boolean' ? { alreadyPaid: json.alreadyPaid } : {}),
    };
    let reported = false;
    try {
      reported = reportPurchaseOnce(result, { storage: deps.storage ?? null, track: deps.track, now: deps.now });
    } catch {
      reported = false;
    }
    return { ok: true, result, reported };
  } catch (e) {
    return { ok: false, error: (e as Error)?.message || '결제를 확인하지 못했어요.' };
  }
}
