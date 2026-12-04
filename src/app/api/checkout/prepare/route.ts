import { fixedPackSaleReady } from '@/lib/fixed-pack';
import { uaIsTWA } from '@/lib/twa';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { bypassesRateLimit } from '@/lib/admin-access';
import { validateAuthRequest } from '@/lib/auth-api';
import { fail, handleError, ok } from '@/lib/api';
import { checkoutSuspended, checkoutSuspendedResponse, paymentProvider, portonePaymentMethods, paymentsUnavailable, paymentsUnavailableResponse } from '@/lib/payments';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/ratelimit';
import { getCurrentUser } from '@/lib/session';
import { DIGITAL_CONSENT_VERSION, PAYMENT_METHODS } from '@/lib/payment-methods';
import { isOrderPayable, unlockSkuForPack } from '@/lib/pricing';
import { withPaymentDB } from '@/lib/store';

const schema = z.object({ orderId: z.string().min(6).max(64), agreeDigital: z.literal(true), paymentMethod: z.enum(PAYMENT_METHODS).default('CARD') });
export async function POST(req: Request) {
  try {
    const forbidden = validateAuthRequest(req); if (forbidden) return forbidden;
    const user = await getCurrentUser();
    if (uaIsTWA(req.headers.get('user-agent') ?? '')) return fail('IAP_POLICY_RESTRICTED', '앱 안에서는 웹 디지털 결제를 제공하지 않습니다.', 409);
    const limited = enforceRateLimit(user.id, 'confirm', RATE_LIMITS.confirm);
    if (limited && !bypassesRateLimit(user)) return limited;
    if (paymentsUnavailable()) return paymentsUnavailableResponse();
    if (checkoutSuspended()) return checkoutSuspendedResponse();
    const { orderId, paymentMethod } = schema.parse(await req.json());
    if ((paymentProvider() !== 'portone' && paymentMethod !== 'CARD') || (paymentProvider() === 'portone' && !portonePaymentMethods().includes(paymentMethod))) {
      return fail('PAYMENT_METHOD_UNAVAILABLE', '해당 결제수단은 아직 승인·설정되지 않았습니다.', 422);
    }
    const result = await withPaymentDB((db) => {
      const order = db.orders.find((o) => o.id === orderId && o.userId === user.id);
      if (!order || order.provider !== paymentProvider()) return 'not_found';
      if (order.status !== 'PENDING') return 'unavailable';
      if (!isOrderPayable(order)) return 'retired';
      let product: 'pack' | 'pass' | 'ready' = 'pack';
      if (order.packId) {
        const pack = db.packs.find((item) => item.id === order.packId && item.userId === user.id);
        if (!pack || pack.unlockedAt || !fixedPackSaleReady(pack) || unlockSkuForPack(pack.format, pack.subjectKind) !== order.sku) return 'unavailable';
      } else {
        // 바로구매(유형별 완성권·기성 상품)는 계정에 기록되는 권리라 로그인 회원만 결제한다.
        if (!user.isAuthenticated) return 'login';
        product = order.kind === 'ready' ? 'ready' : 'pass';
      }
      if (order.paymentKey && (order.provider !== 'portone' || order.checkoutVersion !== 2)) return 'unavailable';
      if (order.paymentMethod && order.paymentMethod !== paymentMethod) return 'method_locked';
      order.consentAt ??= new Date().toISOString();
      order.consentVersion = DIGITAL_CONSENT_VERSION;
      order.consentSnapshot = { sku: order.sku, ...(order.packId ? { packId: order.packId } : {}), product, cuts: 12, amount: order.amount, termsVersion: 'v1.5', refundVersion: 'v1.5' };
      order.paymentMethod = paymentMethod;
      // 모바일 복귀 전 탭이 닫혀도 이 서버 발급 식별자로 조회·복구한다. 35 ASCII자(이니시스 40자 제한 이내).
      if (order.provider === 'portone') {
        order.checkoutVersion = 2;
        order.paymentKey ??= `em_${createHash('sha256').update(order.id).digest('hex').slice(0, 32)}`;
      }
      return { prepared: true, paymentId: order.provider === 'portone' ? order.paymentKey : undefined, paymentMethod };

    });
    if (result === 'not_found') return fail('ORDER_NOT_FOUND', '주문을 찾을 수 없습니다', 404);
    if (result === 'login') return fail('LOGIN_REQUIRED', '바로구매는 로그인 후 이용할 수 있어요.', 401);
    if (result === 'retired') return fail('PRODUCT_RETIRED', '이 상품의 신규 결제는 종료되었습니다. 이미 승인된 주문은 결제 내역에서 확인하거나 고객센터에 문의해 주세요.', 409);
    if (result === 'method_locked') return fail('PAYMENT_METHOD_LOCKED', '이미 시작된 주문은 같은 결제수단으로 확인해 주세요. 다른 수단으로 변경하려면 고객센터에 문의해 주세요.', 409);
    if (typeof result === 'string') return fail('ORDER_UNAVAILABLE', '이미 처리 중인 주문입니다. 결제 내역을 확인해 주세요.', 409);
    return ok(result);
  } catch (e) { return handleError(e); }
}
