import { NextResponse } from 'next/server';
import { fail } from '@/lib/api';
import { expireStalePendingOrders } from '@/lib/order-cancel';

export const dynamic = 'force-dynamic';

/**
 * 미결제 주문 만료 크론 — 매일 크론(worker/index.ts scheduled)이 얼굴 파기와 함께 호출한다.
 *  · 생성 후 24시간 지난 PENDING 주문만, 결제사 단건 조회로 미승인을 확인한 뒤 취소한다.
 *  · 승인됐거나 조회가 불확실한 주문은 건드리지 않는다.
 *  · CRON_SECRET 검증은 얼굴 파기 크론과 동일하게 fail-closed 다.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get('authorization') ?? '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
    if (token !== secret) return fail('UNAUTHORIZED', '크론 인증에 실패했습니다', 401);
  } else if (process.env.NODE_ENV === 'production') {
    return fail('FORBIDDEN', 'CRON_SECRET 이 설정되지 않아 크론 실행을 거부했습니다', 403);
  }

  const result = await expireStalePendingOrders({ limit: 50 });
  return NextResponse.json({ ok: true, job: 'order-expiry', ...result });
}
