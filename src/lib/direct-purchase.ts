// ─────────────────────────────────────────────────────────────
// 바로구매 상품 (2026-12-04 · KG이니시스 "사이트 내 상품 구매 가능하도록" 요청)
//  1) 유형별 12컷 완성권 — 요금제 카드에서 팩 ID 없이 산 pack-unlock-* 주문.
//     · 결제 승인 = 그 유형 팩 1개 완성 권리 1회. 주문(Order) 자체가 권리 기록이다.
//     · 결제일로부터 1년 안에 같은 유형의 미리보기 팩 1개에만 적용한다.
//     · 금액 잔액·포인트·크레딧이 아니다. 다른 유형·다른 팩·현금으로 바꾸거나 양도할 수 없다.
//     · 적용 전(미사용)이면 청약철회·환불 대상이다.
//  2) 기성 상품 — 이모티학 오리지널 12컷 이모티콘 팩(ready-pack-original).
//     · 미리 만든 실사 사진 스티커 12컷(/samples/quote-photo/*.webp + 캘리그라피 대사)을
//       결제 승인 즉시 투명 PNG·ZIP으로 내려받는다.
//     · 다운로드 보장 기간은 download-policy(결제일로부터 1년)를 그대로 쓴다.
// ─────────────────────────────────────────────────────────────
import type { Emotion, Order, StickerSpec } from '@/lib/types';
import { DEFAULT_PALETTE, DEFAULT_SIGNATURE } from '@/lib/art/sticker';
import { SAMPLE_CUTS } from '@/lib/quote-samples';
import { layerFromLine, type TextLayer } from '@/lib/studio/layers';
import { DOWNLOAD_PERIOD_DAYS } from '@/lib/download-policy';
import { isPackUnlockSku, SKUS } from '@/lib/pricing';

/** 완성권 사용 기한 (일) — 다운로드 보장 기간과 같은 1년 */
export const PACK_PASS_DAYS = 365;
const DAY_MS = 86_400_000;

export function addDays(iso: string, days: number): string {
  return new Date(Date.parse(iso) + days * DAY_MS).toISOString();
}

/** packId 없이 주문된 지정 팩 완성 SKU = 유형별 완성권 */
export function isPackPassOrder(order: Pick<Order, 'kind' | 'sku' | 'packId'>): boolean {
  return order.kind === 'unlock' && !order.packId && isPackUnlockSku(order.sku);
}

export type PassState = 'pending' | 'unused' | 'used' | 'expired';

export function passState(order: Order, now = Date.now()): PassState {
  if (order.status !== 'PAID') return 'pending';
  if (order.passPackId) return 'used';
  if (!order.passExpiresAt || Date.parse(order.passExpiresAt) <= now) return 'expired';
  return 'unused';
}

/** 이 계정이 지금 쓸 수 있는 같은 SKU 완성권 중 기한이 가장 먼저 끝나는 것 */
export function findUsablePass(orders: Order[], userId: string, sku: string, now = Date.now()): Order | null {
  return orders
    .filter((order) => order.userId === userId && order.sku === sku && isPackPassOrder(order) && passState(order, now) === 'unused')
    .sort((a, b) => Date.parse(a.passExpiresAt!) - Date.parse(b.passExpiresAt!))[0] ?? null;
}

/**
 * 결제 승인된 완성권 수 — 무료 미리보기 '계정당 최초 1회' 한도에 이만큼 더한다.
 * 완성권을 산 사람이 그 유형 미리보기 팩을 새로 만들 수 있어야 권리를 쓸 수 있기 때문이다.
 */
export function paidPassCount(orders: Order[] | undefined, userId: string): number {
  return (orders ?? []).filter((order) => order.userId === userId && order.status === 'PAID' && isPackPassOrder(order)).length;
}

// ── 기성 상품: 이모티학 오리지널 12컷 이모티콘 팩 ─────────────────────

export const READY_PACK = {
  sku: 'ready-pack-original',
  slug: 'original',
  href: '/shop/original',
  cuts: 12,
  sizePx: 360,
  get title() { return SKUS['ready-pack-original'].title; },
  get price() { return SKUS['ready-pack-original'].price; },
} as const;

const READY_CUTS: { emotion: Emotion; line: string }[] = [
  { emotion: 'joy', line: '안녕!' },
  { emotion: 'laugh', line: 'ㅋㅋㅋㅋ' },
  { emotion: 'love', line: '고마워!' },
  { emotion: 'king', line: '킹받네' },
  { emotion: 'tired', line: '퇴근하고 싶다' },
  { emotion: 'sulk', line: '흥칫뿡' },
  { emotion: 'sad', line: '시무룩' },
  { emotion: 'smug', line: 'ㅇㅋ 접수' },
  { emotion: 'surprised', line: '헉!' },
  { emotion: 'angry', line: '부글부글' },
  { emotion: 'cry', line: '엉엉' },
  { emotion: 'blank', line: '...' },
];

/** 판매하는 12컷의 고정 사양(실사 사진 컷 + 캘리그라피 대사). 결정적(deterministic)이라 언제 내려받아도 같은 이미지가 나온다. */
export function readyPackSpecs(): StickerSpec[] {
  return READY_CUTS.map((cut, i) => {
    const size = Math.min(0.16, 0.78 / Math.max(cut.line.length, 1));
    const layer = layerFromLine(cut.line, { size, y: 0.85, decor: 'off' });
    const textLayers: TextLayer[] = layer ? [layer] : [];
    return {
      seed: 7_301 + i * 13,
      tone: 'photo-sticker',
      palette: DEFAULT_PALETTE,
      signature: DEFAULT_SIGNATURE,
      emotion: cut.emotion,
      intensity: 80,
      prop: 'none',
      background: 'transparent',
      line: cut.line,
      linePosition: 'bottom',
      imageUrl: SAMPLE_CUTS[cut.emotion],
      textLayers,
    };
  });
}

/** 기성 상품 주문의 다운로드가 보장 기간 안인지 */
export function readyDownloadActive(order: Order, now = Date.now()): boolean {
  if (order.kind !== 'ready' || order.status !== 'PAID') return false;
  const until = order.downloadExpiresAt ?? (order.paidAt ? addDays(order.paidAt, DOWNLOAD_PERIOD_DAYS) : null);
  return !!until && Date.parse(until) > now;
}

export function findActiveReadyOrder(orders: Order[], userId: string, sku: string = READY_PACK.sku, now = Date.now()): Order | null {
  return orders
    .filter((order) => order.userId === userId && order.sku === sku && readyDownloadActive(order, now))
    .sort((a, b) => Date.parse(b.paidAt ?? b.createdAt) - Date.parse(a.paidAt ?? a.createdAt))[0] ?? null;
}
