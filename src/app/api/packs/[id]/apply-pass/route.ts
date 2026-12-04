import { bypassesRateLimit } from '@/lib/admin-access';
import { validateAuthRequest } from '@/lib/auth-api';
import { fail, handleError, ok } from '@/lib/api';
import { findUsablePass } from '@/lib/direct-purchase';
import { fixedPackSaleReady } from '@/lib/fixed-pack';
import { unlockSkuForPack } from '@/lib/pricing';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/ratelimit';
import { getCurrentUser } from '@/lib/session';
import { logEvent, withPaymentDB } from '@/lib/store';

export const dynamic = 'force-dynamic';

/**
 * POST /api/packs/<id>/apply-pass
 * 바로구매로 산 유형별 12컷 완성권 1개를 이 팩에 적용한다(추가 결제 없음).
 *  · 같은 유형(SKU)의 완성권만, 결제일로부터 1년 안에, 1회만 쓴다.
 *  · 대상은 본인 소유·무료 미리보기 완료·잠금 상태인 12컷 팩. 적용하면 팩 화면 결제와 같은 이행 경로로 완성한다.
 *  · 같은 팩에 결제가 이미 시작된 주문이 있으면 이중 과금을 막기 위해 적용하지 않는다.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const forbidden = validateAuthRequest(req);
    if (forbidden) return forbidden;
    const { id } = await params;
    const user = await getCurrentUser();
    const limited = enforceRateLimit(user.id, 'checkout', RATE_LIMITS.checkout);
    if (limited && !bypassesRateLimit(user)) return limited;
    if (!user.isAuthenticated) return fail('LOGIN_REQUIRED', '완성권은 로그인한 계정에서 사용할 수 있어요.', 401);

    type Refusal = { code: string; message: string; status: number };
    const result = await withPaymentDB((db): Refusal | { packId: string; orderId: string } => {
      const pack = db.packs.find((item) => item.id === id && item.userId === user.id);
      if (!pack) return { code: 'PACK_NOT_FOUND', message: '팩을 찾을 수 없습니다.', status: 404 };
      if (pack.unlockedAt) return { code: 'ALREADY_UNLOCKED', message: '이미 잠금이 해제된 팩입니다.', status: 409 };
      if (!fixedPackSaleReady(pack)) return { code: 'INVALID_PACK_PRODUCT', message: '무료 미리보기 생성을 마친 뒤 완성권을 적용해 주세요.', status: 422 };
      const sku = unlockSkuForPack(pack.format, pack.subjectKind);
      if (db.orders.some((order) => order.userId === user.id && order.packId === pack.id && order.status === 'PENDING' && order.paymentKey)) {
        return { code: 'PAYMENT_IN_PROGRESS', message: '이 팩에 진행 중인 결제가 있어요. 결제 내역에서 승인 결과를 먼저 확인해 주세요.', status: 409 };
      }
      const pass = findUsablePass(db.orders, user.id, sku);
      if (!pass) return { code: 'PASS_NOT_FOUND', message: '이 유형에 쓸 수 있는 완성권이 없어요.', status: 404 };
      const nowIso = new Date().toISOString();
      pass.passPackId = pack.id;
      pass.passUsedAt = nowIso;
      pack.unlockedAt = nowIso;
      pack.unlockSku = sku;
      logEvent(db, user.id, 'pack_pass_applied', { orderId: pass.id, packId: pack.id, sku });
      return { packId: pack.id, orderId: pass.id };
    });
    if ('code' in result) return fail(result.code, result.message, result.status);
    return ok(result);
  } catch (e) {
    return handleError(e);
  }
}
