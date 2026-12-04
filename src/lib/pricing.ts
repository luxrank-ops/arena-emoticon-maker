// ─────────────────────────────────────────────────────────────
// 가격·플랜·SKU 정의 (서버/클라이언트 공용, 단일 소스)
//  · 2026-11-23 개편: 구독 중심 → '12컷 풀팩 워터마크 미리보기 + 단건 잠금 해제'.
//  · 2026-11-27 KG이니시스 재심사: 특정 12컷 팩 단건 완성 상품 3종만 신규 판매.
//    결제 대가로 크레딧·충전 잔액·기간제 플랜을 지급하지 않는다.
//    과거 SKU·등급은 기존 구매 이행/승인 복구에만 사용한다.
//  · 2026-12-04 KG 담당자 "사이트 내 상품 구매 가능하도록" 요청: 바로구매 2종 경로 추가.
//    (1) 기성 상품 '이모티학 오리지널 12컷 이모티콘 팩'(ready-pack-original, 3,900원) — 미리 만든 12컷 PNG·ZIP.
//    (2) 유형별 12컷 완성권(같은 3개 SKU, 팩 ID 없이 주문) — 그 유형 팩 1개에만 1회 적용, 1년 내 사용.
//    둘 다 금액 잔액·포인트·크레딧·구독이 아니며, 서버 고정가로만 주문한다.
//  · 서버 주문 금액은 언제나 이 표(SKUS[].price)로만 산정한다 (클라이언트 금액 불신).
// ─────────────────────────────────────────────────────────────

import type { Plan } from '@/lib/types';
import { DOWNLOAD_PERIOD_LABEL } from '@/lib/download-policy';

export interface PlanDef {
  plan: Plan;
  name: string;
  price: number;
  credits: number;
  styles: number;
  tagline: string;
  features: string[];
  highlight?: boolean;
  watermark: boolean;
  acr: boolean; // 상업적 이용 라이선스
  goodsDiscount: number;
}

export const PLANS: Record<Plan, PlanDef> = {
  FREE: {
    plan: 'FREE',
    name: 'Free',
    price: 0,
    credits: 0,
    // 실제 허용 스타일 수는 src/lib/packs.ts 의 FREE_TONES 와 반드시 같아야 한다 (테스트로 검증).
    styles: 7,
    tagline: '무료 4컷 미리보기 → 12컷 완성',
    features: [
      '무료 4컷 저해상도·워터마크 미리보기',
      '스타일 7종',
      '충전 잔액 없이 선택한 팩만 1회 결제',
      '마음에 들면 단건 완성권 ₩5,900',
    ],
    watermark: true,
    acr: false,
    goodsDiscount: 0,
  },
  // 레거시 등급 — 신규 판매하지 않는다. 기존 계정·플레이 상품 호환을 위해서만 남긴다.
  PLUS: {
    plan: 'PLUS',
    name: 'Plus (레거시)',
    price: 9900,
    credits: 36,
    styles: 11,
    tagline: '기존 구독 계정용',
    features: ['월 36크레딧', '스타일 11종 전체', '워터마크 없이 저장'],
    watermark: false,
    acr: false,
    goodsDiscount: 0,
  },
  STUDIO: {
    plan: 'STUDIO',
    name: 'Creator Pro (기존 구매)',
    price: 19900,
    credits: 80,
    styles: 11,
    tagline: '신규 판매 종료 · 기존 구매 이행 전용',
    features: [
      '월 80크레딧 (24컷 모션 3개 + 8컷)',
      '스타일 11종 전체 · 24·32컷 팩',
      '상업적 이용 라이선스',
      '카카오·라인 심사 시트 (컨셉·제목·해시태그) 자동 생성',
      '멈춘 32컷·움직이는 24컷 규격 ZIP 자동 압축·검증',
    ],
    highlight: true,
    watermark: false,
    acr: true,
    goodsDiscount: 0,
  },
};

/** 신규 판매 계약 — 금액·대상·산출물이 정해진 12컷 상품만 노출한다. */
export interface PriceTier {
  id: 'single' | 'pet' | 'duo';
  /** 바로구매 시 주문하는 SKU (팩 ID 없이 주문하면 그 유형 1팩 완성권) */
  sku: PackUnlockSku;
  name: string;
  priceLabel: string;
  /**
   * 가격 뒤에 붙는 단위 라벨. 선행 슬래시('/팩'·'/월')를 쓰지 않는다 —
   * Googlebot 이 본문 문자열 "/팩"을 상대 경로 URL 로 읽어 https://emotihak.com/팩 을 크롤·404 로 잡았다(2026-11-30 서치콘솔).
   */
  unit: string;
  tagline: string;
  points: string[];
  href: string;
  highlight?: boolean;
}

export const PRICE_TIERS: PriceTier[] = [
  {
    id: 'single', sku: 'pack-unlock-single', name: '일반 12컷 완성팩', priceLabel: '5,900원', unit: '팩당 · 1회',
    tagline: '미리 확인한 내 팩 하나를 완성',
    points: ['지정한 일반 이모티콘 12컷', '고화질 완성 · 워터마크 제거', '투명 PNG · ZIP 저장', '크레딧 지급·자동 갱신 없음'],
    href: '/studio/upload', highlight: true,
  },
  {
    id: 'pet', sku: 'pack-unlock-pet', name: '반려동물 12컷 완성팩', priceLabel: '6,900원', unit: '팩당 · 1회',
    tagline: '우리 애 사진으로 만든 집사 밈 팩',
    points: ['지정한 반려동물 이모티콘 12컷', '고화질 완성 · 워터마크 제거', '투명 PNG · ZIP 저장', '다른 팩으로 전용되지 않는 단건 상품'],
    href: '/studio/upload?subject=pet&format=pet-meme',
  },
  {
    id: 'duo', sku: 'pack-unlock-duo', name: '2인 케미 12컷 완성팩', priceLabel: '7,900원', unit: '팩당 · 1회',
    tagline: '사진 두 장으로 만든 우리의 케미',
    points: ['지정한 2인 케미 이모티콘 12컷', '고화질 완성 · 워터마크 제거', '투명 PNG · ZIP 저장', '구독·충전·후불 결제 없음'],
    href: '/studio/upload?format=duo-chemi',
  },
];

// ─────────────────────────────────────────────────────────────
// 요금제·스토어 표기에서 실제와 다르게 읽히지 않도록 함께 노출하는 안내
//  · 심사·환불 리스크를 줄이기 위해 요금제 화면과 스토어 문구가 같은 문장을 쓴다.
//  · 새 기능을 실제로 배포한 뒤에만 이 목록에서 해당 줄을 지운다.
// ─────────────────────────────────────────────────────────────
export const PLAN_DISCLOSURES = [
  '무료 미리보기는 계정당 최초 1회, 앞 4컷을 워터마크로 보여 줍니다. 결제 후 나머지 8컷과 앞 4컷 고화질 완성으로 지정한 12컷을 제공합니다. 실사 스티커는 무료 AI 미리보기에서 제외되며, 사진을 그대로 오려 만드는 도구는 별도로 무료 제공됩니다.',
  '완성팩은 미리 확인한 특정 팩 1개(12컷)에만 적용됩니다. 결제 승인 후 고화질 완성·워터마크 제거·투명 PNG와 ZIP 저장이 열립니다. 원본 사진을 다시 올려야 할 수 있습니다.',
  '요금제 카드에서 바로구매하면 그 유형(일반·반려동물·2인 케미) 12컷 팩 1개를 완성하는 1회용 완성권이 계정에 기록됩니다. 결제일로부터 1년 안에 같은 유형의 미리보기 팩 1개에 적용하며, 금액 잔액·포인트가 아니고 다른 유형·다른 팩·현금으로 바꾸거나 양도할 수 없습니다. 적용 전(미사용) 완성권은 청약철회·환불할 수 있습니다.',
  `이모티학 오리지널 12컷 이모티콘 팩(3,900원)은 미리 만들어 둔 캐릭터 12컷(투명 PNG·ZIP)을 결제 승인 즉시 내려받는 기성 디지털 상품입니다. 사진 업로드·AI 생성이 필요 없고, 다운로드 가능 기간은 ${DOWNLOAD_PERIOD_LABEL}입니다.`,
  `다운로드 가능 기간: ${DOWNLOAD_PERIOD_LABEL}입니다. 기간 내에는 내 팩에서 횟수 제한 없이 다시 저장(PNG·ZIP)할 수 있으며, 이 기간이 결제 후 다운로드 가능한 최대 기간입니다.`,
  '크레딧 충전팩·크레딧 포함 월 이용권은 신규 판매하지 않습니다. 금액 잔액·포인트·크레딧을 지급하지 않으며, 정기결제·자동 갱신도 없습니다. 바로구매 완성권은 구매한 유형의 12컷 팩 1개에만 1회 쓰이는 상품 그 자체이고, 여러 상품에 나눠 쓰는 잔액이 아닙니다.',
  '간편결제는 PG·간편결제사 계약 심사 및 상점 설정이 완료된 수단에 한해 결제 화면에 표시합니다. 상품 구조 변경만으로 간편결제가 자동 승인되지는 않습니다.',
  '카카오 이모티콘 스튜디오 제안 규격은 멈춘 PNG 32컷 · 움직이는 GIF·APNG 24컷, 360×360·개당 150KB 등이며 생성형 AI 제안은 카카오 정책상 제한됩니다. 출품을 대행하거나 보장하지 않고 사진처럼 보내는 이미지 저장을 제공합니다.',
  '매일 아침 푸시 알림은 준비 중입니다. Daily Face Brief는 접속해서 보는 화면으로 제공됩니다.',
  '굿즈 주문·배송은 준비 중입니다. 기존 구매 내역과 이미 받은 권리는 보존하며 고객센터에서 확인할 수 있습니다.',
];

export type SkuKind = 'subscription' | 'credits' | 'goods' | 'unlock' | 'ready';

export interface Sku {
  sku: string;
  kind: SkuKind;
  title: string;
  price: number;
  credits: number;
  plan: Plan | null;
  desc: string;
  /** 요금제 화면 노출 여부 (레거시 SKU 는 숨긴다) */
  visible?: boolean;
  /** 단건 잠금 해제 대상 표기 */
  unlockFor?: 'pack' | 'duo' | 'pet';
  /** 월 이용권 일수 */
  days?: number;
}

/** 단건 팩 완성권 — 무료 미리보기 팩을 잠금 해제한다. */
export const PACK_UNLOCK_SKUS = ['pack-unlock-single', 'pack-unlock-duo', 'pack-unlock-pet'] as const;
export type PackUnlockSku = (typeof PACK_UNLOCK_SKUS)[number];

/** 기성 디지털 상품(미리 만든 결과물을 즉시 다운로드). 팩 ID·사진·AI 생성이 필요 없다. */
export const READY_PRODUCT_SKUS = ['ready-pack-original'] as const;
export type ReadyProductSku = (typeof READY_PRODUCT_SKUS)[number];

export function isReadyProductSku(sku: string): sku is ReadyProductSku {
  return (READY_PRODUCT_SKUS as readonly string[]).includes(sku);
}

export const SKUS: Record<string, Sku> = {
  'ready-pack-original': {
    sku: 'ready-pack-original',
    kind: 'ready',
    title: '이모티학 오리지널 12컷 이모티콘 팩',
    price: 3900,
    credits: 0,
    plan: null,
    desc: '미리 만든 오리지널 캐릭터 12컷 · 투명 PNG 12개 + ZIP 즉시 다운로드',
    visible: true,
  },
  'pack-unlock-single': {
    sku: 'pack-unlock-single',
    kind: 'unlock',
    title: '일반 12컷 완성팩',
    price: 5900,
    credits: 0,
    plan: null,
    desc: '12컷 잠금 해제 · 고화질·투명 PNG·무워터마크·ZIP',
    visible: true,
    unlockFor: 'pack',
  },
  'pack-unlock-duo': {
    sku: 'pack-unlock-duo',
    kind: 'unlock',
    title: '2인 케미 12컷 완성팩',
    price: 7900,
    credits: 0,
    plan: null,
    desc: '커플·친구 12컷 잠금 해제 · 고화질·투명 PNG·ZIP',
    visible: true,
    unlockFor: 'duo',
  },
  'pack-unlock-pet': {
    sku: 'pack-unlock-pet',
    kind: 'unlock',
    title: '반려동물 12컷 완성팩',
    price: 6900,
    credits: 0,
    plan: null,
    desc: '반려동물 12컷 잠금 해제 · 고화질·투명 PNG·ZIP',
    visible: true,
    unlockFor: 'pet',
  },
  'plan-creator-monthly': {
    sku: 'plan-creator-monthly',
    kind: 'subscription',
    title: 'Creator Pro 1개월 이용권',
    price: 19900,
    credits: 80,
    plan: 'STUDIO',
    desc: '월 80크레딧 · 24컷 모션 · 상업 라이선스 · 심사 시트',
    visible: false,
    days: 30,
  },
  'credits-theme-9900': {
    sku: 'credits-theme-9900',
    kind: 'credits',
    title: '시즌 크레딧 30팩',
    price: 9900,
    credits: 30,
    plan: null,
    desc: '무기한 30크레딧 (30컷) · 시즌 테마',
    visible: false,
  },
  'credits-theme-14900': {
    sku: 'credits-theme-14900',
    kind: 'credits',
    title: '테마 크레딧 48팩',
    price: 14900,
    credits: 48,
    plan: null,
    desc: '무기한 48크레딧 (48컷) · 12컷 팩 4개',
    visible: false,
  },
  'credits-theme-22000': {
    sku: 'credits-theme-22000',
    kind: 'credits',
    title: '시즌·테마 크레딧 80팩',
    price: 22000,
    credits: 80,
    plan: null,
    desc: '무기한 80크레딧 (80컷) · 32컷 팩 2개 + 16컷',
    visible: false,
  },
  // 레거시 크레딧 — 기존 주문 복구·플레이 상품 호환용
  'credits-20': {
    sku: 'credits-20',
    kind: 'credits',
    title: '크레딧 20팩',
    price: 4900,
    credits: 20,
    plan: null,
    desc: '무기한 20크레딧 (20컷)',
    visible: false,
  },
  'credits-60': {
    sku: 'credits-60',
    kind: 'credits',
    title: '크레딧 60팩',
    price: 12900,
    credits: 60,
    plan: null,
    desc: '무기한 60크레딧 (60컷)',
    visible: false,
  },
};

/** 판매 허용 목록. visible만 바꾸거나 숨은 레거시 SKU를 직접 요청해도 충전 상품은 열리지 않는다. */
export function isPurchasableSku(sku: string): boolean {
  const item = SKUS[sku];
  if (!item || item.visible !== true || item.credits !== 0 || item.plan !== null) return false;
  if ((PACK_UNLOCK_SKUS as readonly string[]).includes(sku)) return item.kind === 'unlock';
  if (isReadyProductSku(sku)) return item.kind === 'ready';
  return false;
}

/** 지정 팩 완성 SKU(일반·반려동물·2인)만 — 팩 화면 결제와 유형별 완성권에 쓴다. */
export function isPackUnlockSku(sku: string): sku is PackUnlockSku {
  return (PACK_UNLOCK_SKUS as readonly string[]).includes(sku);
}

/**
 * 새 결제창을 열 수 있는 주문인지 확인한다. 기존 승인 확인·복구에는 적용하지 않는다.
 *  · unlock + packId  : 지정한 팩 1개 완성 (기존 경로)
 *  · unlock, packId 없음: 그 유형 12컷 팩 1개 완성권 (바로구매)
 *  · ready, packId 없음 : 기성 상품 즉시 다운로드 (바로구매)
 */
export function isOrderPayable(order: { sku: string; kind: string; credits: number; plan: Plan | null; amount: number; packId?: string }): boolean {
  if (!isPurchasableSku(order.sku) || order.credits !== 0 || order.plan !== null || order.amount !== SKUS[order.sku].price) return false;
  if (order.kind === 'unlock') return isPackUnlockSku(order.sku);
  if (order.kind === 'ready') return isReadyProductSku(order.sku) && !order.packId;
  return false;
}

/** 신규 판매 SKU 전체(지정 팩 완성 3종 + 기성 상품). 크레딧·플랜 SKU는 절대 포함되지 않는다. */
export function visibleSkus(kind?: SkuKind): Sku[] {
  return Object.values(SKUS).filter((item) => isPurchasableSku(item.sku) && (!kind || item.kind === kind));
}

/** 팩 구성에 맞는 잠금 해제 SKU — 2인 케미 7,900 · 반려동물 6,900 · 그 외 5,900 */
export function unlockSkuForPack(format?: string | null, subjectKind?: string | null): PackUnlockSku {
  if (format === 'duo' || format === 'duo-chemi') return 'pack-unlock-duo';
  if (subjectKind === 'pet' || format === 'pet-meme') return 'pack-unlock-pet';
  return 'pack-unlock-single';
}

export function unlockPriceOf(sku: string): number {
  return SKUS[sku]?.price ?? SKUS['pack-unlock-single'].price;
}

export interface GoodsDef {
  sku: string;
  name: string;
  price: number;
  desc: string;
  emoji: string;
  colors: string;
}

export const GOODS: GoodsDef[] = [
  { sku: 'goods-acrylic', name: '아크릴 스탠드', price: 14900, desc: '15cm · 투명 아크릴 · 1컷', emoji: '🖼️', colors: 'from-sky/30 to-cream' },
  { sku: 'goods-photocard', name: '포토카드 5장', price: 12900, desc: '55×85mm · 5컷 세트', emoji: '💌', colors: 'from-pink/60 to-cream' },
  { sku: 'goods-mug', name: '머그컵', price: 18900, desc: '350ml · 승화 인쇄 · 1컷', emoji: '☕', colors: 'from-lemon/50 to-cream' },
  { sku: 'goods-sticker', name: '미니 스티커팩', price: 6900, desc: '12컷 · 방수 · 다꾸용', emoji: '✨', colors: 'from-mint/40 to-cream' },
];

/** 잠금 해제 직후 굿즈 번들 할인 (아크릴 키링·방수 스티커 3번들) */
export const GOODS_BUNDLE_DISCOUNT = 20;

export const CREDITS_PER_FRAME = 1;
export const PACK_SIZES = [12, 24, 32] as const;

export function packCost(size: number) {
  return size * CREDITS_PER_FRAME;
}

export function won(n: number) {
  return n.toLocaleString('en-US');
}

export function useCredits(plan: Plan, size: number) {
  const def = PLANS[plan];
  const cost = packCost(size);
  return { cost, affordable: def.credits >= 0 && cost > 0 };
}
