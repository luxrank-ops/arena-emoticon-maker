import { z } from 'zod';
import { validateAuthRequest } from '@/lib/auth-api';
import { CheckoutError } from '@/lib/checkout';
import { cancelPendingOrder } from '@/lib/order-cancel';
import { refundSyncFailure, syncRefundedOrder } from '@/lib/order-refund';
import { fail, handleError, ok } from '@/lib/api';
import { paymentConfirmationUnavailableResponse, paymentsUnavailable } from '@/lib/payments';
import { getCurrentUser } from '@/lib/session';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/ratelimit';
import { withPaymentDB } from '@/lib/store';

const schema = z.object({ orderId: z.string().min(6).max(64) });
export const runtime = 'nodejs';

/**
 * 운영자 주문 취소.
 *  · PENDING(미결제) 주문: 결제사 단건 조회로 미승인을 확인한 뒤에만 CANCELLED 로 전이한다.
 *    승인된 결제를 지우는 경로는 없다. 취소 후에는 같은 상품의 새 주문을 만들 수 있다.
 *  · PAID 주문: 결제사에서 이미 전액 취소(CANCELLED)가 확인된 경우에만 CANCELLED 로 동기화하고
 *    지급된 권리를 회수한다(웹훅이 누락됐거나 수동 취소한 뒤 운영자가 실행하는 경로).
 *    결제사가 아직 PAID 면 ORDER_ALREADY_PAID 로 거부하고 아무것도 바꾸지 않는다.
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
    const status = await withPaymentDB((db) => db.orders.find((order) => order.id === orderId)?.status ?? null);
    if (!status) return fail('ORDER_NOT_FOUND', '주문을 찾을 수 없습니다', 404);
    if (status === 'PAID') {
      const result = await syncRefundedOrder({ orderId, actorId: admin.id, source: 'admin' });
      const failure = refundSyncFailure(result);
      if (failure) return fail(failure.code, failure.message, 409);
      return ok(result);
    }
    const result = await cancelPendingOrder({ orderId, actorId: admin.id, reason: 'admin' });
    return ok(result);
  } catch (error) {
    if (error instanceof CheckoutError) return fail(error.code, error.message, error.status);
    return handleError(error);
  }
}
