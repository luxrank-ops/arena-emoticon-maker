import { uid, withPaymentDB } from '@/lib/store';
import { kstDateKey } from '@/lib/time';

/** Existing balances only: this is never a grant or a general AI entitlement. */
export const LEGACY_SETUP_PER_USER_DAY = 12;

/** Bound preparatory calls for spending an existing balance, independently of the free preview. */
export async function consumeLegacySetup(userId: string): Promise<void> {
  await withPaymentDB((db) => {
    const account = db.users.find((user) => user.id === userId);
    if (!account || account.credits < 12) throw Object.assign(new Error('기존 잔액으로 새 팩을 만들려면 최소 12크레딧이 필요합니다. 무료 12컷 미리보기는 별도로 이용할 수 있어요.'), { code: 'LEGACY_BALANCE_REQUIRED', status: 403 });
    const bucket = `legacy:setup:${userId}:${kstDateKey()}`;
    const row = db.trialUsage.find((item) => item.bucket === bucket);
    if ((row?.count ?? 0) >= LEGACY_SETUP_PER_USER_DAY) throw Object.assign(new Error('기존 잔액 사용을 위한 오늘의 사진·시안 준비 한도에 도달했습니다. 내일 다시 시도하거나 고객센터에 문의해 주세요.'), { code: 'LEGACY_SETUP_LIMIT', status: 429 });
    if (row) { row.count += 1; row.updatedAt = new Date().toISOString(); }
    else db.trialUsage.push({ id: uid('legacy'), bucket, count: 1, updatedAt: new Date().toISOString() });
  });
}
