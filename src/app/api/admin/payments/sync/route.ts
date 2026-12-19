import { z } from 'zod';
import { validateAuthRequest } from '@/lib/auth-api';
import { CheckoutError } from '@/lib/checkout';
import { refundSyncFailure, syncRefundedOrder } from '@/lib/order-refund';
import { fail, handleError, ok } from '@/lib/api';
import { paymentConfirmationUnavailableResponse, paymentsUnavailable } from '@/lib/payments';
import { getCurrentUser } from '@/lib/session';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/ratelimit';

const schema = z.object({ orderId: z.string().min(6).max(64) });
export const runtime = 'nodejs';

/**
 * POST /api/admin/payments/sync — 운영자가 주문의 결제사 상태를 다시 조회해 동기화한다.
 *  · PG에서 이미 취소(CANCELLED)된 주문이면 CANCELLED 로 전이하고 지급 권리를 회수한다(멱등).
 *  · PG가 아직 PAID 면 아무것도 바꾸지 않고 ORDER_ALREADY_PAID(409)로 알린다.
 *  · 미결제 PENDING 주문 해제는 이 경로가 아니라 /api/admin/payments/cancel 로 한다.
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
    const result = await syncRefundedOrder({ orderId, actorId: admin.id, source: 'admin' });
    const failure = refundSyncFailure(result);
    if (failure) return fail(failure.code, failure.message, 409);
    return ok(result);
  } catch (error) {
    if (error instanceof CheckoutError) return fail(error.code, error.message, error.status);
    return handleError(error);
  }
}
