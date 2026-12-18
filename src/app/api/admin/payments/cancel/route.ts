import { z } from 'zod';
import { validateAuthRequest } from '@/lib/auth-api';
import { CheckoutError } from '@/lib/checkout';
import { cancelPendingOrder } from '@/lib/order-cancel';
import { fail, handleError, ok } from '@/lib/api';
import { paymentConfirmationUnavailableResponse, paymentsUnavailable } from '@/lib/payments';
import { getCurrentUser } from '@/lib/session';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/ratelimit';

const schema = z.object({ orderId: z.string().min(6).max(64) });
export const runtime = 'nodejs';

/**
 * 운영자가 미결제 PENDING 주문을 해제한다.
 * 결제사 단건 조회로 미승인을 확인한 뒤에만 CANCELLED 로 전이하므로
 * 승인된 결제를 지우는 경로는 없다. 취소 후에는 같은 상품의 새 주문을 만들 수 있다.
 */
export async function POST(req: Request) {
  try {
    const forbidden = validateAuthRequest(req); if (forbidden) return forbidden;
    const admin = await getCurrentUser();
    if (admin.role !== 'admin') return fail('FORBIDDEN', '관리자 권한이 필요합니다', 403);
    const limited = enforceRateLimit(admin.id, 'confirm', RATE_LIMITS.confirm);
    if (limited) return limited;
    if (paymentsUnavailable()) return paymentConfirmationUnavailableResponse();
    const { orderId } = schema.parse(await req.json());
    const result = await cancelPendingOrder({ orderId, actorId: admin.id, reason: 'admin' });
    return ok(result);
  } catch (error) {
    if (error instanceof CheckoutError) return fail(error.code, error.message, error.status);
    return handleError(error);
  }
}
