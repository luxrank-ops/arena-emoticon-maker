import { randomUUID } from 'node:crypto';
import { bypassesRateLimit } from '@/lib/admin-access';
import { validateAuthRequest } from '@/lib/auth-api';
import { z } from 'zod';
import { checkoutSuspended, checkoutSuspendedResponse, paymentProvider, paymentsUnavailable, paymentsUnavailableResponse } from '@/lib/payments';
import { reqIsTWA } from '@/lib/twa';
import { fail, handleError, ok } from '@/lib/api';
import { getCurrentUser } from '@/lib/session';
import { isPurchasableSku, SKUS, unlockSkuForPack } from '@/lib/pricing';
import { fixedPackSaleReady } from '@/lib/fixed-pack';
import { withPaymentDB } from '@/lib/store';
import { expireStalePendingOrders } from '@/lib/order-cancel';
import type { Order } from '@/lib/types';
import { enforceRateLimit, RATE_LIMITS } from '@/lib/ratelimit';

const schema = z.object({
  sku: z.string().min(3),
  /** 단건 팩 완성권 — 잠금 해제할 팩 */
  packId: z.string().min(3).max(80).optional(),
});

export async function POST(req: Request) {
  try {
    const forbidden = validateAuthRequest(req);
    if (forbidden) return forbidden;
    const user = await getCurrentUser();
    const limited = enforceRateLimit(user.id, 'checkout', RATE_LIMITS.checkout);
    if (limited && !bypassesRateLimit(user)) return limited;
    if (paymentsUnavailable()) return paymentsUnavailableResponse();
    if (checkoutSuspended()) return checkoutSuspendedResponse();
    const { sku, packId } = schema.parse(await req.json());
    const item = SKUS[sku];
    if (!item || !isPurchasableSku(sku)) return fail('SKU_NOT_FOUND', '신규 판매가 종료되었거나 존재하지 않는 상품입니다.', 400);
    // 팩 ID가 있으면 지정 팩 완성(기존 경로), 없으면 바로구매 — 유형별 1팩 완성권(unlock) 또는 기성 상품(ready).
    const product: 'pack' | 'pass' | 'ready' = item.kind === 'ready' ? 'ready' : packId ? 'pack' : 'pass';
    if (product === 'ready' && packId) return fail('INVALID_PRODUCT', '이 상품은 팩을 지정하지 않고 구매합니다.', 422);
    // 바로구매 권리는 계정에 기록되어 기기를 바꿔도 이어서 써야 하므로 회원 로그인이 필요하다.
    if (product !== 'pack' && !user.isAuthenticated) return fail('LOGIN_REQUIRED', '바로구매는 로그인 후 이용할 수 있어요.', 401);
    // TWA 환경 신호는 구매 증명이 아니다. 앱 내 웹 디지털 결제를 차단하고 마켓 검증·복구로 안내한다.
    // UA `TWA/` 토큰 · `emotime_play=1` 쿠키 · `x-emotihak-play: 1` 헤더 · referer · `?src=play` OR 판별.
    if (reqIsTWA(req)) {
      return fail('IAP_POLICY_RESTRICTED', '앱 안에서는 웹 디지털 결제를 제공하지 않습니다. 마켓 구매 확인·복구를 이용해 주세요.', 409);
    }

    const order: Order = {
      id: `ord_${randomUUID()}`,
      userId: user.id,
      kind: item.kind,
      checkoutVersion: 2,
      sku: item.sku,
      title: item.title,
      amount: item.price, // 금액은 항상 서버가 SKU로 산정 (클라이언트 금액 불신)
      credits: item.credits,
      plan: item.plan,
      ...(item.kind === 'unlock' && packId ? { packId } : {}),
      status: 'PENDING',
      provider: paymentProvider(),
      createdAt: new Date().toISOString(),
    };

    // 24시간 지난 미결제 주문은 미승인 확인 후 만료해 새 주문(다른 결제수단 포함)을 막지 않게 한다.
    // 조회가 불확실하면 기존 주문을 그대로 재사용한다(중복 과금 방지 우선).
    await expireStalePendingOrders({ userId: user.id, limit: 5 }).catch(() => null);

    const result = await withPaymentDB((db) => {
      if (product !== 'pack') {
        const pending = db.orders.find((old) => old.userId === user.id && !old.packId && old.sku === sku && old.status === 'PENDING' && old.provider === order.provider && old.checkoutVersion === 2);
        if (pending) return { order: pending };
        db.orders.push(order);
        return { order };
      }
      const pack = db.packs.find((p) => p.id === packId && p.userId === user.id);
      if (!pack) return { code: 'PACK_NOT_FOUND', message: '팩을 찾을 수 없습니다.', status: 404 };
      if (!fixedPackSaleReady(pack)) return { code: 'INVALID_PACK_PRODUCT', message: '이 팩의 무료 미리보기 생성을 마친 뒤 지정 12컷 완성을 구매해 주세요.', status: 422 };
      if (pack.unlockedAt) return { code: 'ALREADY_UNLOCKED', message: '이미 잠금이 해제된 팩입니다.', status: 409 };
      if (unlockSkuForPack(pack.format, pack.subjectKind) !== item.sku) return { code: 'SKU_MISMATCH', message: '이 팩에 맞는 완성권을 선택해 주세요.', status: 422 };
      // 버튼 중복 클릭/새 탭에서도 같은 팩의 미결제 주문을 재사용한다. 이미 시작한 결제를 확인하기 전 새로 과금하지 않는다.
      const pending = db.orders.find((old) => old.userId === user.id && old.packId === packId && old.sku === sku && old.status === 'PENDING' && old.provider === order.provider && old.checkoutVersion === 2);
      if (pending) return { order: pending };
      db.orders.push(order);
      return { order };
    });
    if (result.code) return fail(result.code, result.message, result.status);
    return ok({ order: result.order, clientKey: process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY ?? null });

  } catch (e) {
    return handleError(e);
  }
}
