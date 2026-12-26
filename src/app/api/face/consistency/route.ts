import { createHash, randomBytes } from 'node:crypto';
import { aiAccess, bypassesRateLimit, effectivePlan, isUnlimited, AI_ADMIN_ONLY_MESSAGE } from '@/lib/admin-access';
import { consumeGlobalPrepBudget, consumeTrialPrep, trialIpHash } from '@/lib/free-trial';
import { consumeLegacySetup } from '@/lib/legacy-generation';
import { withDB, withPaymentDB } from '@/lib/store';
import { z } from 'zod';
import { fail, handleError, ok, photoInputError } from '@/lib/api';
import { getCurrentUser } from '@/lib/session';
import { enforceRateLimit } from '@/lib/ratelimit';
import { ConsistencyError, prepareWithFallback } from '@/lib/ai/consistency';
import { consumePlayGeneration } from '@/lib/play-usage';

export const runtime = 'nodejs';
export const maxDuration = 60;
const schema = z.object({
  photo: z.string().max(4_000_000).regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, '사진 형식을 확인해 주세요'),
  consent: z.literal(true),
  /** 구매한 팩 이행용일 때만 소유권·일일 예산을 별도로 확인한다. */
  packId: z.string().min(3).max(80).optional(),
  subjectKind: z.enum(['person', 'pet']).default('person'),
});
export async function POST(req: Request) {
  try {
    const user = await getCurrentUser();
    const limited = enforceRateLimit(user.id, 'consistency-prepare', 10);
    if (limited && !bypassesRateLimit(user)) return limited;
    const { photo, subjectKind, packId } = schema.parse(await req.json());
    // 사진 특징 재확인도 AI 호출이다. 관리자 전용 기간에는 AI·공정 이용을 소비하기 전에 막는다.
    const access = aiAccess(user);
    const fulfillment = packId ? await withPaymentDB((db) => {
      const pack = db.packs.find((item) => item.id === packId && item.userId === user.id);
      if (!pack) return 'none';
      const balance = db.users.find((account) => account.id === user.id)?.credits ?? 0;
      const entitled = !!pack.unlockedAt || pack.creditsSpent > 0 || isUnlimited(user) || effectivePlan(user) !== 'FREE';
      const unfinished = pack.frames.filter((frame) => !frame.hiddenAt && (pack.preview ? !frame.imageId || !(frame.finalizedAt || frame.hiResAt) : !frame.imageId));
      const canComplete = entitled && unfinished.some((frame) => (frame.finalRenderAttempts ?? 0) < 3);
      if (!canComplete && balance <= 0 && !isUnlimited(user)) {
        if (entitled) return unfinished.length ? 'support' : 'complete';
        return 'none';
      }
      const day = new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
      const budget = pack.fulfillmentPreparations?.day === day ? pack.fulfillmentPreparations : { day, count: 0 };
      if (budget.count >= 12 && !isUnlimited(user)) return 'limited';
      pack.fulfillmentPreparations = { day, count: budget.count + 1 };
      return 'allowed';
    }) : 'none';
    if (fulfillment === 'support') return fail('FINAL_RENDER_SUPPORT', '최초 고화질 완성에 도움이 필요합니다. 추가 결제 없이 주문번호와 컷 번호로 고객센터에 문의해 주세요.', 409);
    if (fulfillment === 'complete') return fail('NO_RENDER_REQUIRED', '이미 완성된 팩입니다. 저장된 결과를 이용해 주세요. 추가 AI 다시 그리기는 기존 잔액이 필요합니다.', 409);
    if (fulfillment === 'limited') return fail('FULFILLMENT_PREP_LIMIT', '이 팩의 사진 재확인 한도에 도달했습니다. 내일 다시 시도하거나 주문번호와 함께 고객센터에 문의해 주세요.', 429);
    const legacySetup = !packId && access !== 'full' && user.credits >= 12;
    if (legacySetup) await consumeLegacySetup(user.id);
    if (access === 'blocked' && fulfillment !== 'allowed' && !legacySetup) return fail('AI_ADMIN_ONLY', AI_ADMIN_ONLY_MESSAGE, 403);
    // 무료 체험은 사진 재확인도 하루 상한(prep:user·prep:ip·prep:all)을 둔다 (반복 호출로 원가를 만들지 못하게).
    // 그 밖의 요청(관리자·검증된 플레이 구매·기존 크레딧·구매 팩 이행)은 무료와 분리된 전역 예산(prep:paid)만 소비한다.
    if (access === 'trial' && fulfillment !== 'allowed' && !legacySetup) await consumeTrialPrep({ userId: user.id, ipHash: trialIpHash(req) });
    else await consumeGlobalPrepBudget();
    const match = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(photo)!;
    const playUsage = await consumePlayGeneration(user);
    const { guidance, method } = await prepareWithFallback({ mimeType: match[1], base64: match[2] }, subjectKind);
    const now = Date.now();
    const token = randomBytes(32).toString('hex');
    const hash = (s: string) => createHash('sha256').update(s).digest('hex');
    await withDB((db) => {
      db.consistencyPreparations = db.consistencyPreparations.filter((item) => item.expiresAt > now);
      db.consistencyPreparations.push({ tokenHash: hash(token), userId: user.id, photoHash: hash(photo), subjectKind, features: guidance.features, expiresAt: now + 60 * 60_000 });
    });
    return ok({ prepared: { token, createdAt: now, method }, playUsage });
  } catch (e) {
    const inputError = photoInputError(e);
    if (inputError) return inputError;
    if (e instanceof ConsistencyError) return fail(e.code, e.message, e.code === 'PHOTO_NEEDS_REVIEW' ? 422 : 503);
    return handleError(e);
  }
}
