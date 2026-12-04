import Link from 'next/link';
import { getCurrentUser } from '@/lib/session';
import { getPlayUsage, playDailyLimit } from '@/lib/play-usage';
import { creditHistory } from '@/lib/credits';
import { withDB } from '@/lib/store';
import { isOrderPayable, won } from '@/lib/pricing';
import { creditsLabel, hasPlayEntitlement, isAdmin, planLabel } from '@/lib/admin-access';
import { formatKstDate, formatKstDateTime } from '@/lib/time';
import { packDisplayTitle } from '@/lib/pack-title';
import { PaymentOrderAction } from '@/components/payments/PaymentOrderAction';
import { paymentConfirmationAvailable } from '@/lib/payments';
import { isPackPassOrder, passState, READY_PACK, readyDownloadActive } from '@/lib/direct-purchase';

export const dynamic = 'force-dynamic';

const REASON_LABEL: Record<string, string> = {
  SIGNUP_BONUS: '가입 보너스',
  SUBSCRIPTION_GRANT: '기존 유료 계약 지급',
  REFERRAL: '기존 초대 적립',
  GENERATION: '팩 생성',
  REFUND: '환불',
  PURCHASE: '기존 크레딧 구매',
  ADMIN_GIFT: '운영 지급',
};

export default async function BillingPage() {
  const user = await getCurrentUser();
  const playUsage = await getPlayUsage(user);
  const [history, orders, packs] = await Promise.all([
    creditHistory(user.id, 12),
    withDB((db) => db.orders.filter((o) => o.userId === user.id).slice(-8).reverse()),
    withDB((db) => db.packs.filter((p) => p.userId === user.id).slice(-4).reverse()),
  ]);

  return (
    <div className="wrap py-10">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="h2">구매 내역 · 이용 권리</h1>
          <p className="mt-1 text-sm text-sub">신규 웹 상품은 지정한 12컷 팩의 1회 완성, 유형별 1팩 완성권, 오리지널 12컷 기성 팩입니다. 기존 잔액·구매 권리는 보존하며, 신규 크레딧 충전·Pro 판매·자동 갱신은 제공하지 않습니다.</p>
        </div>
        <Link href="/pricing" className="btn-primary !px-4 !py-2 text-xs">12컷 완성팩 안내</Link>
      </div>

      <div className="grid gap-4 md:grid-cols-[1fr_1.2fr]">
        <div className="card p-6">
          <p className="text-xs font-black uppercase tracking-widest text-sub">{planLabel(user)} · 기존 보유 잔액</p>
          <p className="mt-2 text-4xl font-black">
            {creditsLabel(user)}
            <span className="ml-1 text-sm font-bold text-sub">크레딧</span>
          </p>
          <p className="mt-1 text-xs text-sub">
            {hasPlayEntitlement(user)
              ? `구글 플레이 구매 확인 · 크레딧 차감 없음 · 오늘 AI ${playUsage?.count ?? 0}/${playDailyLimit()}회`
              : isAdmin(user)
                ? '관리자 계정 · 크레딧 차감 없음 · 모든 스타일 사용 가능'
                : user.plan !== 'FREE'
                  ? `기존 유료 구매 조건에 따라 제공됩니다${user.planExpiresAt ? ` · 만료 ${formatKstDate(user.planExpiresAt)}` : ''}. 자동 갱신되지 않습니다.`
                  : '신규 가입·무료 월간 크레딧 지급은 종료했습니다. 무료 4컷 미리보기는 계정당 최초 1회, 잔액 없이 별도 제공됩니다.'}
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <Link href="/studio/upload" className="btn-dark !py-2 text-xs">팩 만들기</Link>
          </div>
          <div className="mt-5 rounded-xl border border-line bg-cream p-3 text-[11px] leading-relaxed text-sub">
            {playUsage ? `AI 생성은 사진 준비·시안·컷·다시 그리기 시도 기준으로 하루 ${playDailyLimit()}회까지 제공하며, 한국 시간 자정에 초기화됩니다. 크레딧은 차감되지 않습니다.` : '기존에 구매·적립한 잔액을 소급 소멸시키지 않습니다. 잔액 사용·환불 문의는 주문번호와 함께 고객센터로 접수해 주세요.'}
          </div>
        </div>

        <div className="card p-5">
          <p className="text-sm font-black">기존 잔액 이용 내역</p>
          <ul className="mt-3 divide-y divide-line text-sm">
            {history.length === 0 ? (
              <li className="py-6 text-center text-xs text-sub">내역이 없습니다</li>
            ) : (
              history.map((h) => (
                <li key={h.id} className="flex items-center justify-between py-2">
                  <div>
                    <p className="text-[13px] font-bold">{h.refType === 'quote-pack' ? '대사 팩 구매' : REASON_LABEL[h.reason] ?? h.reason}</p>
                    <p className="text-[10px] text-sub">{formatKstDateTime(h.createdAt)}</p>
                  </div>
                  <span className={`text-sm font-black ${h.delta > 0 ? 'text-mint' : 'text-coralink'}`}>
                    {h.delta > 0 ? '+' : ''}
                    {h.delta}
                  </span>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="card p-5">
          <p className="text-sm font-black">결제 내역</p>
          {orders.length === 0 ? (
            <p className="py-6 text-center text-xs text-sub">결제 내역이 없습니다</p>
          ) : (
            <ul className="mt-3 divide-y divide-line text-sm">
              {orders.map((o) => (
                <li key={o.id} className="flex items-center justify-between py-2">
                  <div>
                    <p className="text-[13px] font-bold">{o.title}</p>
                    <p className="text-[10px] text-sub">
                      {formatKstDate(o.createdAt)} · {o.status}
                    </p>
                    <p className="break-all text-[10px] text-sub">주문번호 {o.id}</p>
                    {o.status === 'PAID' && o.packId ? <Link href={`/studio/pack/${o.packId}`} className="mt-1 inline-block text-xs font-bold text-coralink underline">구매한 팩 열기 →</Link> : null}
                    {isPackPassOrder(o) && o.status === 'PAID' ? (() => {
                      const state = passState(o);
                      if (state === 'used') return <Link href={`/studio/pack/${o.passPackId}`} className="mt-1 inline-block text-xs font-bold text-coralink underline">완성권 사용됨 · 적용한 팩 열기 →</Link>;
                      if (state === 'expired') return <p className="mt-1 text-[11px] font-bold text-sub">완성권 사용 기한 만료 · 문의는 고객센터</p>;
                      return <p className="mt-1 text-[11px] font-bold text-ink">12컷 팩 1개 완성권 · 미사용 · {o.passExpiresAt ? formatKstDate(o.passExpiresAt) : ''}까지 · <Link href="/studio/upload" className="text-coralink underline">미리보기 만들고 적용하기 →</Link><span className="block font-normal text-sub">미사용 완성권은 청약철회·환불할 수 있어요(주문번호로 고객센터 접수).</span></p>;
                    })() : null}
                    {o.kind === 'ready' && o.status === 'PAID' ? (readyDownloadActive(o)
                      ? <Link href={`${READY_PACK.href}#download`} className="mt-1 inline-block text-xs font-bold text-coralink underline">PNG·ZIP 다운로드{o.downloadExpiresAt ? ` (${formatKstDate(o.downloadExpiresAt)}까지)` : ''} →</Link>
                      : <p className="mt-1 text-[11px] text-sub">다운로드 보장 기간 종료 · 고객센터로 문의해 주세요</p>) : null}
                    {o.status === 'PENDING' ? <PaymentOrderAction orderId={o.id} hasPaymentKey={Boolean(o.paymentKey)} payable={isOrderPayable(o)} recoveryAvailable={paymentConfirmationAvailable()} /> : null}
                  </div>
                  <span className="text-sm font-black">{won(o.amount)}원</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card p-5">
          <div className="flex items-center justify-between gap-2"><p className="text-sm font-black">최근 팩</p><Link href="/studio/packs" className="text-xs font-bold text-coralink underline">전체 보기 →</Link></div>
          {packs.length === 0 ? (
            <div className="py-6 text-center text-xs text-sub">
              아직 팩이 없습니다.{' '}
              <Link href="/studio/upload" className="text-coralink underline">첫 팩 만들기 →</Link>
            </div>
          ) : (
            <ul className="mt-3 divide-y divide-line text-sm">
              {packs.map((p) => (
                <li key={p.id} className="flex items-center justify-between py-2">
                  <Link href={`/studio/pack/${p.id}`} className="text-[13px] font-bold hover:underline">
                    {packDisplayTitle(p, 'ko')}
                  </Link>
                  <span className="text-[11px] text-sub">
                    {p.size}컷 · {formatKstDate(p.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {user.isAuthenticated && user.role !== 'admin' ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line p-4 text-xs text-sub">
          <span>계정과 연관 데이터를 직접 삭제하거나 외부 삭제 경로를 확인할 수 있습니다.</span>
          <Link href="/account-deletion" className="font-black text-coralink underline">계정 및 데이터 삭제 →</Link>
        </div>
      ) : null}
    </div>
  );
}
