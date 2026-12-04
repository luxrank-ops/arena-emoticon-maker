import { z } from 'zod';
import { validateAuthRequest } from '@/lib/auth-api';
import { fail, handleError, ok } from '@/lib/api';
import { readyDownloadActive } from '@/lib/direct-purchase';
import { getCurrentUser } from '@/lib/session';
import { withPaymentDB } from '@/lib/store';

export const dynamic = 'force-dynamic';

const schema = z.object({ orderId: z.string().min(6).max(64) });

/**
 * POST /api/shop/download-log — 기성 상품의 첫 다운로드 시각을 주문에 남긴다.
 * 청약철회 요청 때 '다운로드(제공 개시) 전'인지 확인하는 근거다. 이미 기록돼 있으면 바꾸지 않는다.
 */
export async function POST(req: Request) {
  try {
    const forbidden = validateAuthRequest(req);
    if (forbidden) return forbidden;
    const user = await getCurrentUser();
    const { orderId } = schema.parse(await req.json());
    const recorded = await withPaymentDB((db) => {
      const order = db.orders.find((item) => item.id === orderId && item.userId === user.id);
      if (!order || !readyDownloadActive(order)) return null;
      order.firstDownloadAt ??= new Date().toISOString();
      return order.firstDownloadAt;
    });
    if (!recorded) return fail('ORDER_NOT_FOUND', '다운로드할 수 있는 주문을 찾지 못했어요.', 404);
    return ok({ firstDownloadAt: recorded });
  } catch (e) {
    return handleError(e);
  }
}
