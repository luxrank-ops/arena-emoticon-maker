// ─────────────────────────────────────────────────────────────
// 무료 미리보기(일반 방문자) — 원가 방어형 4컷 워터마크 맛보기 (2026-11-27 원가 절감 개편)
//  · 배경: 유료 등급 정비 기간에 GENERATION_ADMIN_ONLY=1 이라 일반 방문자는 AI 이모티콘을
//    한 장도 만들어 볼 수 없었다. 체험 없이 결제를 기대할 수 없으니 '맛보기'만 연다.
//  · 원가: 컷·시안 1장 = Gemini 이미지 1회 호출(약 $0.03~0.04, 실사 스티커는 상위 모델).
//    방문자 1명이 시안 1장 + 미리보기 4컷을 만들면 원가가 실제로 나가므로, 단순 개방은 불가하다.
//    무료로 그리는 컷을 12 → 4로 줄여 체험 1회 원가를 1/3로 낮췄다(잠금 해제 후 나머지 8컷 생성).
//  · 그래서 상한을 코드가 아니라 '저장소 카운터'로 강제한다(쿠키 삭제·새 탭으로 우회 불가):
//      계정(게스트 세션 포함) 생애 미리보기 1팩(pack:life — 날짜로 초기화되지 않는다) /
//      IP(해시) 하루 상한 / 전체 하루·월 상한.
//    카운터는 DB에 남는다. 다중 인스턴스의 정확한 상한에는 Firestore/Redis CAS가 필요하다(CF KV 단독은 비원자적).
//  · 이 모듈은 서버 전용이다(노드 crypto·저장소 사용). UI 는 타입만 가져다 쓴다.
// ─────────────────────────────────────────────────────────────
import { createHash } from 'node:crypto';
import { trialFreeEnabled } from '@/lib/admin-access';
import { uid, withDB } from '@/lib/store';
import { kstDateKey } from '@/lib/time';
import { PREVIEW_FREE_CUTS, TRIAL_MESSAGES } from '@/lib/trial-policy';
import type { Order, TrialUsage } from '@/lib/types';
import { paidPassCount } from '@/lib/direct-purchase';

export { TRIAL_CUT_EMOTIONS, TRIAL_MESSAGES, TRIAL_VARIANT_KEYS, trialToneAllowed } from '@/lib/trial-policy';

export interface TrialLimits {
  /** 사용자 1명이 하루에 쓸 수 있는 AI 이미지 수 (시안 1 + 미리보기 4컷 + 재시도 여유) */
  imagesPerUserDay: number;
  /** IP 1곳이 하루에 쓸 수 있는 AI 이미지 수 */
  imagesPerIpDay: number;
  /** 전체 방문자 하루 AI 이미지 수 — 원가 상한의 핵심 */
  imagesPerDay: number;
  /** 전체 방문자 한 달 AI 이미지 수 — 월 예산 방어 */
  imagesPerMonth: number;
  /** 사용자 1명이 하루에 만들 수 있는 '미리보기 컷' 수 (시안 제외, 한 팩 = 무료 4컷) */
  cutsPerUserDay: number;
  /** 계정 1개가 평생 만들 수 있는 '무료 미리보기 팩' 수 — 기본 1 (계정당 최초 1회) */
  previewPacksPerUser: number;
  /** IP 1곳이 하루에 만들 수 있는 미리보기 팩 수 (계정 기준 생애 1회의 보조 방어) */
  previewPacksPerIpDay: number;
  /** 사용자 1명 하루 사진 특징 재확인(AI 비전) 횟수 */
  prepsPerUserDay: number;
  /** IP 1곳 하루 사진 특징 재확인 횟수 */
  prepsPerIpDay: number;
  /** 전체 방문자 하루 사진 특징 재확인 횟수 — 게스트 세션·IP 회전으로도 넘을 수 없는 전역 원가 상한 */
  prepsPerDay: number;
  /** 전체 방문자 한 달 사진 특징 재확인 횟수 */
  prepsPerMonth: number;
  /** 체험 밖(관리자·플레이 구매·완성권 이행) 요청의 하루 사진 재확인 횟수 — 무료 트래픽과 분리한 예산 */
  prepsPaidPerDay: number;
  /** 체험 밖 요청의 한 달 사진 재확인 횟수 */
  prepsPaidPerMonth: number;
}

function envInt(name: string, fallback: number, min: number, max: number): number {
  const raw = String((globalThis as { CLOUDFLARE_ENV?: Record<string, string> }).CLOUDFLARE_ENV?.[name] ?? process.env[name] ?? '').trim();
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

/**
 * 무료 체험 상한 (기본값).
 *  · 미리보기는 저비용 Flash 모델(장당 약 $0.02)로 그린다 — 무료 4컷 ≈ $0.08 (잠금 해제 후 8컷 추가).
 *  · 하루 전체 45장 ≈ $0.9(≈1,300원), 한 달 900장 ≈ $18(≈2.6만원).
 *  · 월 5만원 예산 알림 안에서 안전하도록 하루·월 상한을 함께 둔다.
 *  · 2026-11-27 사용자 지시: 미리보기 팩은 '하루 1팩'이 아니라 **계정당 최초 1팩(평생 1회)**.
 *    같은 계정은 날이 바뀌어도 다시 만들 수 없고(생애 키), IP·전체 상한만 보조 방어로 남긴다.
 */
export function trialLimits(): TrialLimits {
  return {
    imagesPerUserDay: envInt('TRIAL_IMAGES_PER_USER_DAY', 18, 1, 40),
    imagesPerIpDay: envInt('TRIAL_IMAGES_PER_IP_DAY', 24, 1, 60),
    imagesPerDay: envInt('TRIAL_IMAGES_PER_DAY', 45, 1, 240),
    imagesPerMonth: envInt('TRIAL_IMAGES_PER_MONTH', 900, 1, 6000),
    cutsPerUserDay: envInt('TRIAL_CUTS_PER_USER_DAY', PREVIEW_FREE_CUTS, 1, 24),
    previewPacksPerUser: envInt('TRIAL_PREVIEW_PACKS_PER_USER', 1, 1, 3),
    previewPacksPerIpDay: envInt('TRIAL_PREVIEW_PACKS_PER_IP_DAY', 2, 1, 4),
    prepsPerUserDay: envInt('TRIAL_PREPS_PER_USER_DAY', 4, 1, 20),
    prepsPerIpDay: envInt('TRIAL_PREPS_PER_IP_DAY', 8, 1, 40),
    // 12/24~25 gemini 3.8 flash 텍스트 토큰 폭증(일 4,900만 토큰) 대응 — 사진 재확인은 요청당 Gemini 호출 2회(+재시도)라
    // 사용자·IP 상한만으로는 세션·IP 회전에 뚫린다. 전역 하루·월 상한을 둠으로 최대 원가를 묶는다.
    prepsPerDay: envInt('TRIAL_PREPS_PER_DAY', 300, 1, 2000),
    // 월 9,300 = 하루 300 × 31일 — 하루 상한을 다 쓴 날이 있어도 그 달 남은 기간이 통째로 막히지 않게 정합(부이 1148).
    prepsPerMonth: envInt('TRIAL_PREPS_PER_MONTH', 9300, 1, 30000),
    // 유료 이행·관리자 작업은 무료 체험과 다른 예산(prep:paid)을 쓴다 — 무료 트래픽이 상한을 써도
    // 결제 고객의 사진 재확인을 막지 않기 위해서다.
    prepsPaidPerDay: envInt('TRIAL_PREPS_PAID_PER_DAY', 600, 1, 5000),
    prepsPaidPerMonth: envInt('TRIAL_PREPS_PAID_PER_MONTH', 6000, 1, 60000),
  };
}

export type TrialLimitScope = 'user' | 'ip' | 'daily' | 'monthly' | 'prep' | 'pack';

export class TrialLimitError extends Error {
  code = 'TRIAL_LIMIT';
  status = 429;
  constructor(public scope: TrialLimitScope) {
    super(scope === 'user' ? TRIAL_MESSAGES.limitUser
      : scope === 'ip' ? TRIAL_MESSAGES.limitIp
        : scope === 'prep' ? TRIAL_MESSAGES.limitPrep
          : scope === 'pack' ? TRIAL_MESSAGES.packBlocked
            : scope === 'daily' ? TRIAL_MESSAGES.limitDaily
              : TRIAL_MESSAGES.limitMonthly);
    this.name = 'TrialLimitError';
  }
}

export interface TrialStatus {
  enabled: boolean;
  limits: TrialLimits;
  /** 오늘 만든 체험 컷 수 / 남은 수 */
  cutsUsedToday: number;
  cutsLeftToday: number;
  /** 오늘 남은 AI 이미지 수(시안 포함, 사용자·IP·전체 중 가장 빡빡한 기준) */
  imagesLeftToday: number;
  /** 이번 달 남은 전체 이미지 수 */
  imagesLeftThisMonth: number;
  /** 남은 무료 미리보기 팩 수 — 계정당 최초 1팩(생애 기준). 이미 쓰면 0 이고 내일도 0 이다. */
  previewPacksLeft: number;
}

interface TrialSubject {
  userId: string;
  /** IP 원문은 저장하지 않는다 — 해시 앞 16자만 카운터 키로 쓴다 */
  ipHash: string;
}

const dayKey = () => kstDateKey();
const monthOf = (day: string) => day.slice(0, 7);
/**
 * 계정당 생애 미리보기 팩 버켓 — 날짜가 붙지 않는다.
 *  · '하루 1팩'이 아니라 '계정당 최초 1팩'이라 날이 바뀌어도 초기화되지 않는다.
 *  · 정리(prune) 단계에서도 ':life:' 가 들어간 버켓은 버리지 않는다.
 */
const lifePackBucket = (userId: string) => `pack:life:${userId}`;

function bucketCount(rows: TrialUsage[], bucket: string): number {
  return rows.find((row) => row.bucket === bucket)?.count ?? 0;
}

/**
 * 요청자의 IP 해시. Cloudflare 는 `cf-connecting-ip`, 프록시 뒤에서는 `x-forwarded-for` 첫 값.
 *  · 원문 IP 는 남기지 않는다(개인정보 최소 수집). 같은 IP 판정에만 쓴다.
 */
export function trialIpHashFrom(get: (name: string) => string | null | undefined): string {
  const raw = get('cf-connecting-ip')
    ?? get('x-real-ip')
    ?? get('x-forwarded-for')?.split(',')[0]
    ?? 'unknown';
  return createHash('sha256').update(`trial:${raw.trim()}`).digest('hex').slice(0, 16);
}

export function trialIpHash(req: Request): string {
  return trialIpHashFrom((name) => req.headers.get(name));
}

function statusFrom(rows: TrialUsage[], subject: TrialSubject, limits: TrialLimits): TrialStatus {
  const day = dayKey();
  const month = monthOf(day);
  const cutsUsedToday = bucketCount(rows, `cut:user:${subject.userId}:${day}`);
  const userImagesLeft = limits.imagesPerUserDay - bucketCount(rows, `img:user:${subject.userId}:${day}`);
  const ipImagesLeft = limits.imagesPerIpDay - bucketCount(rows, `img:ip:${subject.ipHash}:${day}`);
  const dailyLeft = limits.imagesPerDay - bucketCount(rows, `img:all:${day}`);
  return {
    enabled: trialFreeEnabled(),
    limits,
    cutsUsedToday,
    cutsLeftToday: Math.max(0, Math.min(limits.cutsPerUserDay - cutsUsedToday, userImagesLeft, ipImagesLeft, dailyLeft)),
    imagesLeftToday: Math.max(0, Math.min(userImagesLeft, ipImagesLeft, dailyLeft)),
    imagesLeftThisMonth: Math.max(0, limits.imagesPerMonth - bucketCount(rows, `img:all:${month}`)),
    previewPacksLeft: Math.max(0, Math.min(
      limits.previewPacksPerUser - bucketCount(rows, lifePackBucket(subject.userId)),
      limits.previewPacksPerIpDay - bucketCount(rows, `pack:ip:${subject.ipHash}:${day}`),
      Math.floor((limits.imagesPerDay - bucketCount(rows, `img:all:${day}`)) / PREVIEW_FREE_CUTS),
    )),
  };
}

/** 전체(모든 방문자) 사용량 — 운영 점검·상한 조정·테스트용 */
export async function trialGlobalUsage(): Promise<{ day: number; month: number }> {
  const day = dayKey();
  return withDB((db) => {
    const rows = Array.isArray(db.trialUsage) ? db.trialUsage : [];
    return { day: bucketCount(rows, `img:all:${day}`), month: bucketCount(rows, `img:all:${monthOf(day)}`) };
  });
}

/**
 * 바로구매로 산 유형별 완성권은 그 유형 미리보기 팩을 새로 만들어야 쓸 수 있다.
 * 그래서 결제 승인된 완성권 1개마다 '계정당 생애 미리보기 팩' 한도를 1 늘린다(IP·이미지 상한은 그대로).
 */
function limitsWithPasses(limits: TrialLimits, orders: Order[] | undefined, userId: string): TrialLimits {
  const bonus = paidPassCount(orders, userId);
  return bonus > 0 ? { ...limits, previewPacksPerUser: limits.previewPacksPerUser + bonus } : limits;
}

/** 읽기 전용 상태 (화면 표시·테스트용). 카운터를 만들지 않는다. */
export async function trialStatusFor(subject: TrialSubject): Promise<TrialStatus> {
  return withDB((db) => {
    const limits = limitsWithPasses(trialLimits(), db.orders, subject.userId);
    const rows = Array.isArray(db.trialUsage) ? db.trialUsage : [];
    return statusFrom(rows, subject, limits);
  });
}

/**
 * 실제 AI 호출 직전에만 1회 소비한다 (실패한 호출도 원가 방어를 위해 시도로 센다).
 *  · kind='image': 시안·체험 컷 공통 이미지 카운터(사용자·IP·전체·월)
 *  · kind='cut'  : 체험 컷 카운터(사용자 하루 4컷 = 무료 미리보기 한 팩)를 함께 센다
 *  · 상한을 넘으면 아무것도 쓰지 않고 TrialLimitError 를 던진다 (업무 오류는 폴백 없이 전파).
 */
export async function consumeTrialImage(
  subject: TrialSubject,
  kind: 'image' | 'cut' = 'image',
): Promise<TrialStatus> {
  const limits = trialLimits();
  const day = dayKey();
  const month = monthOf(day);
  const allCounters: Counter[] = [
    { bucket: `cut:user:${subject.userId}:${day}`, limit: limits.cutsPerUserDay, scope: 'user' },
    { bucket: `img:user:${subject.userId}:${day}`, limit: limits.imagesPerUserDay, scope: 'user' },
    { bucket: `img:ip:${subject.ipHash}:${day}`, limit: limits.imagesPerIpDay, scope: 'ip' },
    { bucket: `img:all:${day}`, limit: limits.imagesPerDay, scope: 'daily' },
    { bucket: `img:all:${month}`, limit: limits.imagesPerMonth, scope: 'monthly' },
  ];
  // 시안(image)은 '체험 컷' 카운터를 쓰지 않는다 — 일일 체험 컷 제한은 cut 요청에만 적용된다.
  const counters = kind === 'cut' ? allCounters : allCounters.filter((counter) => !counter.bucket.startsWith('cut:'));

  return withDB((db) => {
    applyCounters(db, counters, day, month);
    return statusFrom(db.trialUsage, subject, limits);
  });
}

/**
 * 무료 미리보기 팩 1개를 연다 (팩은 12컷 구성, 무료로 그리는 건 앞 4컷).
 *  · 계정당 최초 1팩(생애 키)이라 날이 바뀌어도 다시 열리지 않는다. IP 하루 상한과 이미지 상한은 보조 방어다.
 *  · 실제 컷 이미지는 이어지는 /api/render 가 'cut' 카운터로 한 장씩 소비한다.
 */
export async function consumeTrialPreviewPack(subject: TrialSubject): Promise<TrialStatus> {
  const day = dayKey();
  const month = monthOf(day);
  return withDB((db) => {
    const limits = limitsWithPasses(trialLimits(), db.orders, subject.userId);
    const counters: Counter[] = [
      { bucket: lifePackBucket(subject.userId), limit: limits.previewPacksPerUser, scope: 'pack' },
      { bucket: `pack:ip:${subject.ipHash}:${day}`, limit: limits.previewPacksPerIpDay, scope: 'ip' },
    ];
    const rows = Array.isArray(db.trialUsage) ? db.trialUsage : [];
    const imagesLeft = Math.min(
      limits.imagesPerUserDay - bucketCount(rows, `img:user:${subject.userId}:${day}`),
      limits.imagesPerIpDay - bucketCount(rows, `img:ip:${subject.ipHash}:${day}`),
      limits.imagesPerDay - bucketCount(rows, `img:all:${day}`),
      limits.imagesPerMonth - bucketCount(rows, `img:all:${month}`),
    );
    if (imagesLeft < PREVIEW_FREE_CUTS) throw new TrialLimitError('daily');
    applyCounters(db, counters, day, month);
    return statusFrom(db.trialUsage, subject, limits);
  });
}

/** 읽기 전용 — 이 계정이 무료 미리보기 팩을 만들 수 있는지 (화면 버튼 상태) */
export async function trialPreviewPackAllowed(subject: TrialSubject): Promise<boolean> {
  const status = await trialStatusFor(subject);
  return status.enabled && status.previewPacksLeft > 0 && status.imagesLeftToday >= PREVIEW_FREE_CUTS;
}

function prepGlobalCounters(limits: TrialLimits, day: string, month: string, paid = false): Counter[] {
  const prefix = paid ? 'prep:paid' : 'prep:all';
  return [
    { bucket: `${prefix}:${day}`, limit: paid ? limits.prepsPaidPerDay : limits.prepsPerDay, scope: 'prep' },
    { bucket: `${prefix}:${month}`, limit: paid ? limits.prepsPaidPerMonth : limits.prepsPerMonth, scope: 'prep' },
  ];
}

/**
 * 사진 특징 재확인(AI 비전 1회)은 이미지 1장보다 싸지만, 반복 호출로 원가를 만들 수 있다.
 *  · 체험 사용자에게만 사용자·IP 하루 상한을 둔다 (일반 사용자는 기존 속도 제한만).
 *  · 체험 요청은 전역 하루·월 상한(prep:all)을 함께 소비한다.
 */
export async function consumeTrialPrep(subject: TrialSubject): Promise<void> {
  const limits = trialLimits();
  const day = dayKey();
  const month = monthOf(day);
  const counters: Counter[] = [
    { bucket: `prep:user:${subject.userId}:${day}`, limit: limits.prepsPerUserDay, scope: 'prep' },
    { bucket: `prep:ip:${subject.ipHash}:${day}`, limit: limits.prepsPerIpDay, scope: 'prep' },
    ...prepGlobalCounters(limits, day, month, false),
  ];
  await withDB((db) => { applyCounters(db, counters, day, month); });
}

/**
 * 체험 밖 요청(관리자·플레이 구매·완성권 이행)의 전역 사진 재확인 예산만 소비한다.
 *  · 무료 체험 예산(prep:all)과 분리된 prep:paid 카운터를 써서, 무료 트래픽이 상한을 소진해도
 *    결제 고객의 사진 재확인은 막히지 않는다.
 *  · 체험 요청은 consumeTrialPrep 이 prep:all 까지 같이 소비하므로 여기서 또 세지 않는다.
 */
export async function consumeGlobalPrepBudget(): Promise<void> {
  const limits = trialLimits();
  const day = dayKey();
  const month = monthOf(day);
  const counters = prepGlobalCounters(limits, day, month, true);
  await withDB((db) => { applyCounters(db, counters, day, month); });
}

interface Counter {
  bucket: string;
  limit: number;
  scope: TrialLimitScope;
}

/** 상한을 먼저 모두 확인한 뒤에만 증가시킨다 (하나라도 넘으면 아무것도 쓰지 않는다). */
function applyCounters(db: { trialUsage: TrialUsage[] }, counters: Counter[], day: string, month: string): void {
  // 창이 지난 카운터는 버린다. 단 '계정당 생애'(pack:life:...) 버켓은 날짜가 없어 영구 보존한다.
  const keep = (bucket: string) => bucket.startsWith('pack:life:') || bucket.endsWith(day) || bucket.endsWith(month);
  // 창이 지난 카운터는 버린다 (저장소가 무한히 커지지 않게)
  db.trialUsage = (Array.isArray(db.trialUsage) ? db.trialUsage : []).filter((row) => keep(row.bucket));
  for (const counter of counters) {
    if (bucketCount(db.trialUsage, counter.bucket) + 1 > counter.limit) throw new TrialLimitError(counter.scope);
  }
  for (const counter of counters) {
    const row = db.trialUsage.find((item) => item.bucket === counter.bucket);
    if (row) {
      row.count += 1;
      row.updatedAt = new Date().toISOString();
    } else {
      db.trialUsage.push({ id: uid('trial'), bucket: counter.bucket, count: 1, updatedAt: new Date().toISOString() });
    }
  }
}
