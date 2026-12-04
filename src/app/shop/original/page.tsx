import Link from 'next/link';
import { BUSINESS } from '@/lib/business';
import { DOWNLOAD_PERIOD_LABEL, DOWNLOAD_PERIOD_NOTICE } from '@/lib/download-policy';
import { findActiveReadyOrder, READY_PACK, readyPackSpecs } from '@/lib/direct-purchase';
import { checkoutSuspended, paymentsUnavailable } from '@/lib/payments';
import { won } from '@/lib/pricing';
import { getCurrentUser } from '@/lib/session';
import { withDB } from '@/lib/store';
import { formatKstDate } from '@/lib/time';
import { pageMetadata } from '@/lib/seo';
import { BuyNowButton } from '@/components/payments/BuyNowButton';
import { ReadyPackPreview } from '@/components/shop/ReadyPackPreview';
import { ReadyPackDownload } from '@/components/shop/ReadyPackDownload';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  return pageMetadata({
    path: READY_PACK.href,
    title: `${READY_PACK.title} — ${won(READY_PACK.price)}원 바로구매 | 이모티학`,
    description: '미리 만든 오리지널 캐릭터 이모티콘 12컷. 결제 승인 즉시 투명 PNG 12개와 ZIP으로 저장. 사진 업로드·AI 생성 없음, 구독·충전 없음.',
  });
}

export default async function ReadyPackPage({ searchParams }: { searchParams: Promise<{ buy?: string }> }) {
  const { buy } = await searchParams;
  const user = await getCurrentUser();
  const checkoutReady = !paymentsUnavailable() && !checkoutSuspended();
  const owned = user.isAuthenticated ? await withDB((db) => findActiveReadyOrder(db.orders, user.id)) : null;
  const specs = readyPackSpecs();
  const until = owned?.downloadExpiresAt ?? null;

  return (
    <div className="wrap max-w-4xl py-12">
      <nav className="mb-6 flex items-center gap-2 text-xs font-bold text-sub">
        <Link href="/pricing" className="hover:text-ink">요금제</Link><span>/</span><span className="text-ink">오리지널 12컷 팩</span>
      </nav>
      <div className="grid gap-8 md:grid-cols-[1.1fr_1fr]">
        <div>
          <ReadyPackPreview specs={specs} className="grid-cols-3 sm:grid-cols-4" />
          <p className="mt-2 text-[11px] text-sub">화면 미리보기에는 &lsquo;SAMPLE&rsquo; 표시가 있습니다. 구매한 파일은 표시 없는 투명 PNG입니다.</p>
        </div>
        <div>
          <span className="chip !border-ink !bg-lemon !text-ink">바로구매 · 기성 디지털 상품</span>
          <h1 className="h2 mt-3">{READY_PACK.title}</h1>
          <p className="mt-3 text-3xl font-black">{won(READY_PACK.price)}원<span className="text-xs font-bold text-sub"> 부가세 포함 · 1회 결제</span></p>
          <ul className="mt-4 space-y-1.5 text-sm text-ink/80">
            <li>· 이모티학 오리지널 캐릭터 이모티콘 {READY_PACK.cuts}컷 (위 이미지 그대로)</li>
            <li>· {READY_PACK.sizePx}×{READY_PACK.sizePx}px 투명 PNG {READY_PACK.cuts}개 + ZIP 한 번에 저장</li>
            <li>· 결제 승인 즉시 이 화면과 구매 내역에서 다운로드</li>
            <li>· 다운로드 가능 기간: {DOWNLOAD_PERIOD_LABEL}</li>
            <li>· 사진 업로드·AI 생성 없음 · 크레딧·충전·구독·자동 갱신 없음</li>
          </ul>
          <div className="mt-6">
            {owned ? (
              <div id="download" className="card-flat p-4">
                <p className="text-sm font-black">구매 완료 · 다운로드</p>
                <p className="mt-1 text-[11px] text-sub">주문번호 {owned.id}{until ? ` · ${formatKstDate(until)}까지 보장` : ''}</p>
                <div className="mt-3"><ReadyPackDownload specs={specs} title={READY_PACK.title} sizePx={READY_PACK.sizePx} orderId={owned.id} /></div>
              </div>
            ) : (
              <>
                <BuyNowButton sku={READY_PACK.sku} returnTo={READY_PACK.href} autoStart={buy === READY_PACK.sku && checkoutReady} disabled={!checkoutReady} label={checkoutReady ? `${won(READY_PACK.price)}원 바로구매` : '결제 준비 중'} className="btn-primary w-full !py-4 text-base" />
                <p className="mt-2 text-center text-[11px] leading-relaxed text-sub">{user.isAuthenticated ? '다음 화면에서 상품·금액을 확인하고 필수 동의 후 결제합니다.' : '로그인 후 주문 확인 화면으로 이어집니다. 구매한 파일은 계정에서 다시 받을 수 있어요.'}</p>
              </>
            )}
            {!checkoutReady && !owned ? <p role="status" className="mt-3 text-xs font-bold text-coralink">현재 신규 결제를 진행할 수 없습니다. 고객센터로 문의해 주세요.</p> : null}
          </div>
        </div>
      </div>
      <div className="card-flat mt-10 space-y-2 p-5 text-xs leading-relaxed text-sub">
        <h2 className="text-sm font-black text-ink">상품·환불 안내</h2>
        <p>· {DOWNLOAD_PERIOD_NOTICE.replace('내 팩에서', '이 상품 화면에서')}</p>
        <p>· 다운로드 전(제공 시작 전)이면 계약내용을 받은 날부터 7일 이내 청약철회할 수 있습니다. 결제 승인 후 다운로드를 시작한 디지털 콘텐츠는 결제 전 별도 동의에 따라 청약철회가 제한될 수 있으나, 파일 손상·표시와 다른 제공 등 법령상 권리는 별도입니다.</p>
        <p>· 개인 메신저에서 사진처럼 보내는 용도입니다. 카카오·라인 공식 스토어 등록, 재판매·상업적 이용은 포함되지 않습니다.</p>
        <p>· 판매·제공자는 {BUSINESS.name}(이모티학)이며, KG이니시스는 판매자가 아닌 결제대행사(PG)입니다. 문의: {BUSINESS.tel} · {BUSINESS.email}</p>
        <p className="flex flex-wrap gap-3 font-bold text-coralink"><Link href="/terms" className="underline">이용약관</Link><Link href="/refund" className="underline">환불·청약철회</Link><Link href="/billing" className="underline">구매 내역</Link></p>
      </div>
    </div>
  );
}
