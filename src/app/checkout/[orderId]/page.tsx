import Link from 'next/link';
import { fixedPackSaleReady } from '@/lib/fixed-pack';
import { BUSINESS } from '@/lib/business';
import { isOrderPayable } from '@/lib/pricing';
import { DOWNLOAD_PERIOD_SHORT } from '@/lib/download-policy';
import { READY_PACK } from '@/lib/direct-purchase';
import { PaymentOrderAction } from '@/components/payments/PaymentOrderAction';
import { PayPanel } from '@/components/payments/PayPanel';
import { CheckoutPending } from '@/components/payments/CheckoutPending';
import { CheckoutUnavailable } from '@/components/payments/CheckoutUnavailable';
import { getCurrentUser } from '@/lib/session';
import { isStoreBusyError, withDB, withPaymentDB } from '@/lib/store';
import { checkoutSuspended, paymentConfirmationAvailable, paymentProvider, paymentsUnavailable, portoneClientConfig } from '@/lib/payments';

export const dynamic = 'force-dynamic';

/** 주문 생성 직후 저장소 반영이 늦으면(원격 KV) 짧게 다시 읽는다. */
const ORDER_READ_RETRY_MS = [0, 120, 300, 600, 1200];

function findOrder(orderId: string, userId: string) {
  return withPaymentDB((db) => db.orders.find((o) => o.id === orderId && o.userId === userId) ?? null);
}

function findTargetPack(packId: string, userId: string) {
  return withPaymentDB((db) => db.packs.find((pack) => pack.id === packId && pack.userId === userId) ?? null);
}

export default async function CheckoutPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const user = await getCurrentUser();

  let order: Awaited<ReturnType<typeof findOrder>> = null;
  let targetPack: Awaited<ReturnType<typeof findTargetPack>> = null;
  try {
    for (const delay of ORDER_READ_RETRY_MS) {
      if (delay) await new Promise((resolve) => setTimeout(resolve, delay));
      order = await findOrder(orderId, user.id);
      if (order) break;
    }
    if (order?.packId) targetPack = await findTargetPack(order.packId, user.id);
  } catch (error) {
    // 결제 저장소가 준비되지 않은 상태(예: CAS 없는 Cloudflare KV 단독, 저장소 장애·경합 소진)에서는
    // 결제 원장을 읽지 못한다. 이때 Next 기본 500 화면 대신 "결제 준비 중" 안내로 받는다.
    if (!isStoreBusyError(error)) throw error;
    return <CheckoutUnavailable orderId={orderId} />;
  }

  // 방금 만든 주문이 아직 원격 저장소에 보이지 않는 경우 — 404 대신 잠깐 기다리게 한다(클라이언트 폴링).
  if (!order) return <CheckoutPending orderId={orderId} />;

  const product: 'pack' | 'pass' | 'ready' = order.packId ? 'pack' : order.kind === 'ready' ? 'ready' : 'pass';
  const targetReady = product === 'pack'
    ? !!targetPack && !targetPack.unlockedAt && fixedPackSaleReady(targetPack)
    : user.isAuthenticated;
  const portone = portoneClientConfig();
  const canRecover = paymentConfirmationAvailable();
  // KG이니시스 V2는 구매자 이메일이 필수라, 로그인 회원은 가입 이메일을 기본값으로 넘긴다.
  const account = await withDB((db) => db.accounts.find((a) => a.userId === user.id) ?? null);

  return (
    <div className="wrap max-w-3xl py-12">
      <nav className="mb-6 flex items-center gap-2 text-xs font-bold text-sub">
        <Link href="/pricing" className="hover:text-ink">요금제</Link>
        <span>/</span>
        <span className="text-ink">결제</span>
      </nav>

      <h1 className="h2 mb-6">주문 확인</h1>

      <PayPanel
        orderId={order.id}
        packId={order.packId}
        packTitle={targetPack?.title}
        amount={order.amount}
        title={order.title}
        credits={order.credits}
        kind={order.kind}
        product={product}
        provider={paymentProvider()}
        clientKey={process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY || ''}
        methods={portone?.methods}
        boundMethod={order.paymentKey ? order.paymentMethod : undefined}
        storeId={portone?.storeId ?? ''}
        channelKey={portone?.channelKey ?? ''}
        available={!paymentsUnavailable() && !checkoutSuspended() && order.status === 'PENDING' && order.provider === paymentProvider() && isOrderPayable(order) && targetReady && (!order.paymentKey || (order.provider === 'portone' && order.checkoutVersion === 2))}
        buyerEmail={account?.email ?? ''}
        buyerName={account?.name ?? ''}
        recoveryAvailable={canRecover}
      />

      {order.status === 'PENDING' && order.paymentKey ? <div className="card-flat mt-4 p-4"><p className="text-xs text-sub">결제를 시작한 주문입니다. 다시 결제하기 전에 승인 결과를 먼저 확인해 주세요. 같은 주문의 결제 식별자는 바뀌지 않습니다.</p><PaymentOrderAction orderId={order.id} hasPaymentKey recoveryAvailable={canRecover} /></div> : null}
      {order.status === 'PAID' ? <Link href={order.packId ? `/studio/pack/${order.packId}` : product === 'ready' ? READY_PACK.href : '/billing'} className="btn-primary mt-4 inline-flex">{product === 'ready' ? '구매한 파일 다운로드' : '구매한 결과 확인'}</Link> : null}

      <div className="mt-6 space-y-2 text-[11px] leading-relaxed text-sub">
        <p>· 결제 승인이 완료되어야 주문이 접수됩니다. 카드 정보는 이모티학에 저장되지 않습니다.</p>
        <p>· 판매·제공자는 {BUSINESS.name}(이모티학)이며, KG이니시스는 판매자가 아닌 결제대행사(PG)입니다. 카드 명세서 등 결제 청구는 KG이니시스 명의로 표시될 수 있습니다.</p>
        <p>· {order.kind === 'goods' ? '결제 후 운영자가 주문을 확인합니다.' : product === 'ready' ? '결제 승인 즉시 상품 화면과 구매 내역에서 투명 PNG 12개·ZIP을 내려받을 수 있습니다.' : product === 'pass' ? `결제 승인 후 이 유형 12컷 팩 1개 완성권이 계정에 기록됩니다. 결제일로부터 1년 안에 같은 유형의 무료 미리보기 팩 1개에 적용하며, 적용 전(미사용) 완성권은 청약철회·환불할 수 있습니다.` : order.kind === 'unlock' ? '결제 승인 후 해당 팩의 최초 고화질 완성을 진행합니다. 12컷 완성 후 PNG·ZIP으로 저장할 수 있습니다.' : canRecover ? '신규 판매가 종료된 상품입니다. 이미 승인된 기존 구매의 확인·복구는 결제 내역에서 진행해 주세요.' : '신규 판매가 종료된 상품입니다. 기존 주문의 승인 결과 확인·복구는 잠시 중단되어 있으니 카드 승인 여부를 카드사·결제사 앱에서 확인한 뒤 고객센터로 문의해 주세요.'}</p>
        {order.kind === 'unlock' || order.kind === 'ready' ? <p>· {DOWNLOAD_PERIOD_SHORT}. 승인 후 {product === 'ready' ? '상품 화면' : '내 팩'}에서 다시 저장(PNG·ZIP)할 수 있고, 기간 내에는 횟수 제한이 없습니다.{product === 'pass' ? ' 완성권을 적용한 팩은 적용일(완성 권한이 열린 날)부터 이 기간을 보장합니다.' : ''}</p> : null}
        <p>
          · 환불 규정은 <Link href="/refund" className="text-coralink underline">환불·청약철회 정책</Link>을
          따릅니다.
        </p>
      </div>
    </div>
  );
}
