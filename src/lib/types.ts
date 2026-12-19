// ─────────────────────────────────────────────────────────────
// 이모티학 · 공용 도메인 타입 (서버/클라이언트 공유)
// ─────────────────────────────────────────────────────────────

import type { Locale } from '@/lib/i18n/locale';
import type { TextLayer } from '@/lib/studio/layers';
import type { CharacterDesignSheet } from '@/lib/ai/character-sheet';
import type { PackFormatId } from '@/lib/pack-formats';

export type Plan = 'FREE' | 'PLUS' | 'STUDIO';

export type Tone =
  | '2d-cute'
  | 'caricature'
  | 'photo-sticker'
  | 'doodle'
  | 'office-meme'
  | 'clay-3d'
  | 'pixel-art'
  | '3d-cartoon'
  | 'sketch'
  | 'mono'
  | 'watercolor';

export type Emotion =
  | 'joy'
  | 'laugh'
  | 'love'
  | 'sad'
  | 'angry'
  | 'sulk'
  | 'tired'
  | 'surprised'
  | 'smug'
  | 'cry'
  | 'king'
  | 'blank';

export type PropKey =
  | 'none'
  | 'coffee'
  | 'laptop'
  | 'phone'
  | 'tissue'
  | 'cake'
  | 'crown'
  | 'heart'
  | 'sweat';

export type BackgroundKey =
  | 'transparent'
  | 'cream'
  | 'mint'
  | 'sky'
  | 'pink'
  | 'lemon'
  | 'dark';

export interface Palette {
  skin: string;
  skinShade: string;
  hair: string;
  shirt: string;
  accent: string;
}

export type EyeShape = 'almond' | 'round' | 'narrow';
export type Jawline = 'square' | 'round' | 'pointed';

export interface FaceSignature {
  /** 머리 크기 배율 (캐리커처일수록 큼) */
  headScale: number;
  /** 얼굴 가로/세로 비율 */
  faceWidth: number;
  /** 눈 사이 간격 배율 */
  eyeSpacing: number;
  /** 눈 크기 배율 */
  eyeSize: number;
  /** 눈 모양 */
  eyeShape: EyeShape;
  /** 눈썹 두께 */
  browWeight: number;
  /** 입 폭 */
  mouthWidth: number;
  /** 입술 두께 배율 */
  lipThickness: number;
  /** 콧구멍 크기 배율 */
  noseSize: number;
  /** 헤어 스타일 0~4 */
  hairStyle: number;
  /** 볼 터치 강도 0~1 */
  cheek: number;
  /** 턱선 형태 */
  jawline: Jawline;
  /** 안경 여부 */
  glasses: boolean;
}

export interface StickerSpec {
  /** AI 생성 이미지 URL (있으면 절차적 SVG 대신 이 이미지를 그린다) */
  imageUrl?: string;
  seed: number;
  tone: Tone;
  palette: Palette;
  signature: FaceSignature;
  emotion: Emotion;
  /** 감정 강도 0~100 */
  intensity: number;
  prop: PropKey;
  background: BackgroundKey;
  line: string;
  linePosition: 'top' | 'bottom';
  /** 앱이 합성하는 한글 대사·이펙트 레이어 (AI 이미지 위에 얹는다) */
  textLayers?: TextLayer[];
}

// ── 데이터 모델 ───────────────────────────────────────────────

export interface User {
  id: string;
  name: string;
  plan: Plan;
  credits: number;
  role: 'user' | 'admin';
  /** 월간 이용권 만료 시각. 없으면 무기한(레거시·관리자). */
  planExpiresAt?: string;
  /** 친구 초대 코드 (서버가 처음 필요할 때 발급) */
  referralCode?: string;
  /** TWA 환경 신호. 구매 증명이 아니며 크레딧 무차감과 일일 AI 공정 이용이 적용된다 */
  play?: boolean;
  createdAt: string;
  lastGrantAt: string;
}

export interface FaceProfile {
  id: string;
  userId: string;
  palette: Palette;
  signature: FaceSignature;
  metrics: {
    coverage: number;
    centering: number;
    brightness: number;
    sharpness: number;
    faceDetected: boolean;
  };
  /** 원본 사진은 저장하지 않음 (온디바이스 분석 결과만) */
  consent: { at: string; version: string; ip: string; overseas: boolean };
  createdAt: string;
  purgedAt: string;
  /** 얼굴 임베딩 벡터 (Identity Lock 용, FaceNet/ArcFace 512차원) */
  embedding?: number[];
  /** 임베딩 모델 버전 (추적 가능성) */
  embeddingModel?: string;
}

/** 생성 요청 시 사용자 얼굴 조건부 주입 정보 */
export interface FaceCondition {
  faceId: string;
  embedding: number[];
  signature: FaceSignature;
  palette: Palette;
}

export interface SheetVariant {
  key: string;
  seed: number;
  signature: FaceSignature;
  label: string;
  /** AI 생성 이미지 ID */
  imageId?: string;
}

export type CompositionMode = 'face' | 'full';
export type SubjectKind = 'person' | 'pet';

export interface CharacterSheet {
  subjectKind?: SubjectKind;
  mode?: CompositionMode;
  /** 선택한 표현 형태(팩 테마). 없으면 기존 감정 위주 구성 */
  format?: PackFormatId;
  /** 'layer' 면 AI 는 글자 없이 그리고 앱이 한글을 합성한다 */
  textMode?: 'baked' | 'layer';
  id: string;
  userId: string;
  faceId: string;
  tone: Tone;
  variants: SheetVariant[];
  chosenKey: string | null;
  createdAt: string;
}

export interface Frame {
  id: string;
  packId: string;
  index: number;
  emotion: Emotion;
  intensity: number;
  templateId: string;
  label: string;
  line: string;
  prop: PropKey;
  background: BackgroundKey;
  seed: number;
  readyAt: number;
  usageCount: number;
  /** 선택한 코믹 프리셋 (기존 컷에는 없을 수 있음) */
  comicExpressionId?: string;
  /** 선택한 표정·포즈 프리셋 150종의 id (표정·포즈·이펙트·대사가 생성 프롬프트에 반영된다) */
  presetId?: number;
  /** 마지막으로 생성한 이미지에 적용한 AI 악세사리 */
  accessoryIds?: string[];
  /** AI 생성 이미지 ID (`/api/images/<id>`) */
  imageId?: string;
  /** 지정 팩 구매에 포함된 고화질 결과가 성공적으로 제공된 시각 */
  finalizedAt?: string;
  finalRenderAttempts?: number;
  finalRenderLease?: { id: string; expiresAt: number };
  /** 앱이 합성하는 글자·이펙트 레이어 (PNG/GIF/APNG/ZIP 에 모두 반영) */
  textLayers?: TextLayer[];
  /** 2단 합체 콤보에서 위/아래 조각 */
  comboRole?: 'top' | 'bottom';
  /** 짝이 되는 컷의 id (콤보) */
  comboPairId?: string;
  /** 운영 검토 후 숨긴 콘텐츠 — 다시 생성하거나 이미지를 제공하지 않는다 */
  hiddenAt?: string;
  /** main의 이전 고화질 완료 필드. finalizedAt과 동등한 완료 표식으로 읽고 신규 성공 시 함께 기록한다. */
  hiResAt?: string;
}

export interface FrameView extends Frame {
  spec: StickerSpec;
  ready: boolean;
}

export interface Pack {
  /** Copy/preset language captured at creation; legacy packs default to Korean. */
  locale?: Locale;
  subjectKind?: SubjectKind;
  mode?: CompositionMode;
  id: string;
  userId: string;
  sheetId: string;
  /** 팩 생성 시 확정한 시안 이미지 (같은 시트에서 다른 팩을 만들어도 변경되지 않음) */
  characterReferenceImageId?: string;
  /** 표현 형태(팩 테마) — 없으면 기존 감정 위주 구성 */
  format?: PackFormatId;
  /** 선택한 표준 큐레이션 팩의 버전 가능한 카탈로그 ID */
  curationPackageId?: string;
  /** 'layer' 면 AI 는 글자 없이 그리고 앱이 한글 레이어를 합성한다 */
  textMode?: 'baked' | 'layer';
  /** 생성할 때 고른 대사 글자체 — 컷 기본값이며 컷마다 편집기에서 바꿀 수 있다 */
  textStyle?: 'round' | 'brush' | 'meme' | 'myeongjo';
  /** 전 컷에 강제하는 고정 캐릭터 디자인 시트 */
  designSheet?: CharacterDesignSheet;
  tone: Tone;
  title: string;
  size: number;
  status: 'GENERATING' | 'READY' | 'FAILED';
  creditsSpent: number;
  createdAt: string;
  frames: Frame[];
  /** 'ai' 면 컷 이미지(imageId)가 있어야 완성. 없으면 레거시 SVG 재조합 팩 */
  renderer?: 'ai';
  /**
   * 무료 미리보기 팩 (2026-11-27 원가 절감 개편).
   *  · 팩 구성은 12컷 그대로이고, 무료로는 앞 `sampleCuts`(신규 팩은 4컷)만 Flash 로 그려 워터마크로 보여 준다.
   *  · sampleCuts가 없는 기존 팩은 종전의 cuts(12컷) 미리보기로 유지한다.
   *  · 나머지 컷은 이미지 없이 잠금 상태로 두고, 단건 완성권(₩5,900~₩7,900) 결제로 unlockedAt 이 채워지면
   *    이어서 12컷 전체를 고화질로 그려 준다.
   */
  preview?: { watermark: string; cuts: number; sampleCuts?: number; model?: 'flash' };
  /** 단건 잠금 해제 결제 완료 시각 (있으면 내보내기·무워터마크가 열린다) */
  unlockedAt?: string;
  /** 잠금 해제에 쓴 SKU (영수증·고객지원 추적용) */
  unlockSku?: string;
  /** 잠금 해제 뒤 고화질(Pro 모델)로 다시 그린 시각 */
  hiResAt?: string;
  /** 유료 팩 완성을 위한 사진 재확인 일일 예산(원본 사진·연락처는 저장하지 않는다) */
  fulfillmentPreparations?: { day: string; count: number };
  /**
   * 비식별 렌더 스냅샷 (팔레트 + 얼굴 시그니처 + 화풍).
   * 얼굴 프로필은 24시간 뒤 파기되므로, 팩이 그 뒤에도 계속 렌더되려면
   * "이미 만들어진 팩을 다시 그리는 데 필요한 최소값"을 팩에 고정해 둔다.
   * (원본 사진·랜드마크는 포함하지 않는다)
   */
  identity?: IdentitySnapshot;
}

export interface PackShareLink {
  /** SHA-256 only; the raw bearer token is returned once and never persisted. */
  tokenHash: string;
  packId: string;
  frameId: string;
  userId: string;
  createdAt: string;
  expiresAt: string;
  revokedAt?: string;
}

export interface IdentitySnapshot {
  palette: Palette;
  signature: FaceSignature;
  tone: Tone;
}

export interface CreditEntry {
  id: string;
  userId: string;
  delta: number;
  reason:
    | 'SIGNUP_BONUS'
    | 'SUBSCRIPTION_GRANT'
    | 'GENERATION'
    | 'REFUND'
    | 'PURCHASE'
    | 'ADMIN_GIFT'
    /** 기존에 기록된 친구 초대 보상 — 신규 적립 종료 */
    | 'REFERRAL';
  /** 초대 보상 상세 (초대한 사람에게만) */
  memo?: string;
  refType?: string;
  refId?: string;
  balanceAfter: number;
  createdAt: string;
}

export interface QuotePurchase {
  id: string;
  userId: string;
  packId: string;
  creditsSpent: number;
  createdAt: string;
}

export interface Order {
  id: string;
  userId: string;
  /** unlock = 지정 팩 완성(packId 있음) 또는 유형별 1팩 완성권(packId 없음), ready = 기성 상품 즉시 다운로드,
   *  subscription/credits/goods = 기존 주문 이행·복구 전용 */
  kind: 'subscription' | 'credits' | 'goods' | 'unlock' | 'ready';
  sku: string;
  title: string;
  amount: number;
  credits: number;
  plan: Plan | null;
  status: 'PENDING' | 'PAID' | 'FAILED' | 'CANCELLED';
  provider: string;
  createdAt: string;
  paidAt?: string;
  /** 미결제 확인 후 관리자 취소·24시간 만료, 또는 PG 취소(환불) 확인으로 취소된 시각과 사유 */
  cancelledAt?: string;
  cancelReason?: 'admin' | 'expired' | 'pg_cancelled';
  /** 결제사 취소(환불)를 확인해 CANCELLED 로 동기화한 시각·경로(취소 웹훅·관리자 동기화·주문 복구) */
  refundedAt?: string;
  refundSource?: 'webhook' | 'admin' | 'recover';
  consentAt?: string;
  paymentKey?: string;
  /** 2 = 크레딧 없는 지정 팩 단건 판매. 과거 승인 복구는 기존 스냅샷을 사용한다. */
  checkoutVersion?: 2;
  paymentMethod?: 'CARD' | 'KAKAOPAY' | 'NAVERPAY' | 'TOSSPAY';
  consentVersion?: string;
  /** 결제 당시 특정 상품·제공량·약관의 스냅샷(구매자 연락처는 포함하지 않음) */
  consentSnapshot?: { sku: string; packId?: string; product?: 'pack' | 'pass' | 'ready'; cuts: number; amount: number; termsVersion: string; refundVersion: string };
  /** 회원 정보와 생성물은 삭제하고 법정 결제 기록만 남긴 시각 */
  accountDeletedAt?: string;
  /** 잠금 해제 주문이 가리키는 팩 */
  packId?: string;
  /** 유형별 완성권(packId 없는 unlock 주문): 사용 기한(결제일 + 1년) */
  passExpiresAt?: string;
  /** 유형별 완성권을 적용한 팩과 시각 — 적용 후에는 다시 쓸 수 없다 */
  passPackId?: string;
  passUsedAt?: string;
  /** 기성 상품(ready): 다운로드 보장 기한(결제일 + 1년) */
  downloadExpiresAt?: string;
  /** 기성 상품: 첫 다운로드 시각(청약철회 시 제공 개시 여부 확인용) */
  firstDownloadAt?: string;
}

/** 친구 초대 추적 — 신규 보상 0, 기존 기록의 보상 약속만 1회 이행 */
export interface Referral {
  id: string;
  inviterId: string;
  inviteeId: string;
  code: string;
  /** 지급한 보너스 컷(=크레딧) 수 */
  rewardCuts: number;
  status: 'PENDING' | 'REWARDED' | 'SKIPPED';
  reason?: string;
  createdAt: string;
  rewardedAt?: string;
}

/**
 * 사전예약(웨이트리스트) — 런칭 알림 발송용.
 *  · 이메일 원문 저장 (알림 발송 목적, accounts 와 동일한 취급).
 *  · utm 은 유입 채널 추적용 스냅샷, refCode 는 초대 코드가 있으면 기록.
 */
export interface WaitlistEntry {
  id: string;
  email: string;
  /** 소문자 정규화 이메일의 해시 — 중복 판정 키 (원문 대소문자 변형 방어) */
  emailHash: string;
  userId?: string;
  locale?: Locale;
  utm?: { source?: string; medium?: string; campaign?: string; content?: string };
  refCode?: string;
  /** 알림 발송 완료 시각 (발송 시스템 연동 시 기록) */
  notifiedAt?: string;
  createdAt: string;
}

export interface GoodsOrder extends Order {
  frameId: string;
  frameThumb: string;
  /** 계정 삭제 시 제거. 법정 보존이 필요한 주문은 배송·연락처 없이 금액 기록만 남긴다. */
  shipping?: { name: string; phone: string; address: string; memo?: string };
  goodsStatus: 'PENDING_PAYMENT' | 'AWAITING_FULFILLMENT' | 'PRODUCING' | 'SHIPPED' | 'DELIVERED' | 'CANCELLED';
  productImageId?: string;
  trackingCompany?: string;
  trackingNumber?: string;
}

export type ContentReportReason = 'SEXUAL' | 'HATE_HARASSMENT' | 'VIOLENCE' | 'MINOR_SAFETY' | 'PRIVACY' | 'DECEPTIVE' | 'OTHER';
export interface ContentReport {
  id: string;
  userId: string;
  packId: string;
  frameId: string;
  reason: ContentReportReason;
  details?: string;
  status: 'OPEN' | 'REVIEWED' | 'DISMISSED' | 'ACTIONED';
  createdAt: string;
  reviewedAt?: string;
  resolutionNote?: string;
}

export interface ImageDeletionJob {
  id: string;
  userId: string;
  imageIds: string[];
  reason: 'ACCOUNT_DELETION' | 'MODERATION';
  createdAt: string;
}

/** 유료 앱의 일일 AI 원가 상한. 크레딧 무차감과는 별개의 공정 이용 기준이다. */
export interface PlayUsage {
  id: string;
  userId: string;
  date: string;
  count: number;
  updatedAt: string;
}

/**
 * 무료 체험(일반 방문자) 이미지 생성 사용량.
 *  · 일반 방문자에게 1~2컷 맛보기를 열면 컷 1장마다 실제 원가가 나간다.
 *  · 그래서 사용자·IP·전체·월 상한을 저장소(Cloudflare KV 스냅샷)에 남겨 강제한다.
 *  · bucket 문자열이 창(일/월)까지 포함한다 — 예: `img:user:guest_ab12:2026-11-18`.
 */
export interface TrialUsage {
  id: string;
  /** `img:<scope>:<subject>:<period>` 또는 `cut:user:<id>:<period>` */
  bucket: string;
  count: number;
  updatedAt: string;
}

/**
 * 구글 플레이 인앱결제 구매 기록 (서버 검증 결과만 저장).
 *  · 자격은 계정(userId)에 귀속한다 — 기기·UA 신호가 아니다.
 *  · status 가 ACTIVE 이고 만료되지 않은 기록만 유료 자격으로 인정한다.
 *  · 환불·취소는 status 를 REVOKED 로 바꿔 자격을 회수한다 (기록 자체는 법정 보존).
 */
export interface PlayPurchase {
  id: string;
  userId: string;
  packageName: string;
  productId: string;
  /** 서버 검증·재검증에 쓰는 구매 토큰. 화면·로그에 노출하지 않는다. */
  purchaseToken: string;
  kind: 'INAPP' | 'SUBS';
  status: 'ACTIVE' | 'REVOKED';
  /** Play 응답의 purchaseState(0 구매완료 / 1 취소 / 2 보류) 또는 구독 상태 문자열 */
  purchaseState: string;
  orderId?: string;
  acknowledged: boolean;
  /** 구독인 경우 만료 시각(ISO). 단품은 null */
  expiresAt?: string | null;
  verifiedAt: string;
  revokedAt?: string | null;
  revokeReason?: string | null;
}

export interface BriefItem {
  frameId: string;
  templateId: string;
  label: string;
  reason: string;
}

export interface DailyBrief {
  id: string;
  userId: string;
  date: string;
  headline: string;
  items: BriefItem[];
  createdAt: string;
  openedAt: string | null;
}

export interface UsageEvent {
  id: string;
  userId: string;
  type:
    | 'pack_created'
    | 'frame_composed'
    | 'reply_used'
    | 'brief_opened'
    | 'face_analyzed'
    | 'face_embed'
    | 'face_purged'
    | 'generate'
    | 'export'
    | 'order_paid'
    | 'order_cancelled'
    | 'order_refunded'
    | 'refund_review_required'
    | 'pack_unlocked'
    | 'pack_pass_paid'
    | 'pack_pass_applied'
    | 'ready_product_paid'
    | 'referral_rewarded'
    | 'quote_pack_purchased'
    | 'content_reported'
    | 'content_moderated'
    | 'account_deleted'
    | 'error';
  meta: Record<string, string | number | boolean>;
  createdAt: string;
}
