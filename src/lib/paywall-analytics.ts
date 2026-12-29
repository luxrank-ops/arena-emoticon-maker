// ─────────────────────────────────────────────────────────────
// 팩 잠금 화면(paywall) 전환 계측 — 키링 1125 초안 · 뮤즈1 퍼널 정의
//  ㉠ free4_complete : 무료 4컷 미리보기가 다 그려진 순간 1회
//  ㉡ paywall_view   : 잠금 블록(#unlock)이 화면에 렌더될 때 1회 (sku)
//  ㉢ paywall_click  : 잠금 블록의 결제 버튼 → 기존 checkout_click 에 surface:'pack_paywall' 을 실는다
//  · 새 GA4 이벤트 이름을 만들지 않고 analytics.ts 의 기존 track()·checkout_click 네이밍을 재사용한다.
//  · 1회 가드는 ref(같은 마운트) + sessionStorage(새로고침·리마운트 후에도 유지, 팩 id·sku 키).
//    같은 이벤트에는 같은 탭 세션·같은 팩이면 동일한 event_id 를 실어 GA4 중복 집계도 막는다.
// ─────────────────────────────────────────────────────────────

import { attemptIdOnce, hasTrackedOnce, markTrackedOnce, type OnceStorage } from './analytics-once';

/** 잠금 블록(#unlock)에서 누른 결제 클릭을 가리키는 surface 값 */
export const PAYWALL_SURFACE = 'pack_paywall';

export type PaywallEventName = 'free4_complete' | 'paywall_view';
export type Free4CompleteProps = { cuts: number; sku: string; event_id?: string };
export type PaywallViewProps = { sku: string; event_id?: string };
export type CheckoutClickProps = { sku: string; pack: '1' | '0'; surface?: string };

/** 무료 미리보기가 다 그려졌고 아직 보내지 않았을 때만 free4_complete 를 보낸다(1회 가드). */
export function shouldTrackFree4Complete(input: {
  previewLocked: boolean;
  previewReady: number;
  previewTotal: number;
  alreadyTracked: boolean;
}): boolean {
  if (input.alreadyTracked) return false;
  if (!input.previewLocked) return false;
  if (input.previewTotal <= 0) return false;
  return input.previewReady >= input.previewTotal;
}

/** 잠금 블록이 렌더되면 1회 paywall_view. 이미 보냈거나 잠금이 풀렸으면 보내지 않는다. */
export function shouldTrackPaywallView(input: { locked: boolean; alreadyTracked: boolean }): boolean {
  return input.locked && !input.alreadyTracked;
}

function paywallEventParts(packId: string, sku: string): string[] {
  return [String(packId || 'unknown'), String(sku || 'unknown')];
}

/**
 * 같은 탭 세션에서 이미 보낸 이벤트인지 — 새로고침·리마운트 후에도 true.
 * 팩 id·sku 가 다르면 다른 키라 false(새 팩은 정상 발화).
 */
export function hasPaywallEventTracked(
  event: PaywallEventName,
  packId: string,
  sku: string,
  storage?: OnceStorage | null,
): boolean {
  return hasTrackedOnce(event, paywallEventParts(packId, sku), storage);
}

export function markPaywallEventTracked(
  event: PaywallEventName,
  packId: string,
  sku: string,
  storage?: OnceStorage | null,
): void {
  markTrackedOnce(event, paywallEventParts(packId, sku), storage);
}

/** GA4 중복 방지 속성 event_id — 같은 탭 세션·같은 팩이면 새로고침해도 같은 값. */
export function paywallEventId(
  event: PaywallEventName,
  packId: string,
  sku: string,
  storage?: OnceStorage | null,
): string {
  const [id, skuPart] = paywallEventParts(packId, sku);
  return `${event}:${id}:${skuPart}:${attemptIdOnce('paywall', [id, skuPart], storage)}`;
}

export function free4CompleteEventProps(cuts: number, sku: string, eventId?: string): Free4CompleteProps {
  return eventId ? { cuts, sku, event_id: eventId } : { cuts, sku };
}

export function paywallViewEventProps(sku: string, eventId?: string): PaywallViewProps {
  return eventId ? { sku, event_id: eventId } : { sku };
}

/**
 * 결제 버튼 공통 checkout_click 속성.
 *  · surface 를 넘긴 곳(잠금 블록)만 surface 가 붙는다 — 기존 checkout_click 속성은 그대로.
 */
export function checkoutClickProps(sku: string, packId?: string, surface?: string): CheckoutClickProps {
  const base: CheckoutClickProps = { sku, pack: packId ? '1' : '0' };
  return surface ? { ...base, surface } : base;
}
