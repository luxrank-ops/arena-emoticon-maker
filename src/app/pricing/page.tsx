import Link from 'next/link';
import { BUSINESS } from '@/lib/business';
import { PLAN_DISCLOSURES, PRICE_TIERS, won } from '@/lib/pricing';
import { READY_PACK, readyPackSpecs } from '@/lib/direct-purchase';
import { BuyNowButton } from '@/components/payments/BuyNowButton';
import { PlayBillingPanel } from '@/components/payments/PlayBillingPanel';
import { ReadyPackPreview } from '@/components/shop/ReadyPackPreview';
import { DOWNLOAD_PERIOD_NOTICE } from '@/lib/download-policy';
import { getCurrentUser } from '@/lib/session';
import { isFullAccess, planLabel } from '@/lib/admin-access';
import { checkoutSuspended, paymentsUnavailable } from '@/lib/payments';
import { playBillingEnabled } from '@/lib/play-purchases';
import { pageMetadata } from '@/lib/seo';
import { getLocale } from '@/lib/i18n/server';
import { tr } from '@/lib/i18n/locale';

export const dynamic = 'force-dynamic';

export async function generateMetadata() {
  const locale = await getLocale();
  return pageMetadata({
    path: '/pricing',
    title: tr(locale, '가격 — 지정한 12컷 팩 1회 완성 | 이모티학', 'Pricing — one-time 12-cut pack completion | EmotiHak'),
    description: tr(locale,
      '무료 4컷 워터마크 미리보기 후 그 팩만 1회 결제. 일반 5,900원·반려동물 6,900원·2인 케미 7,900원. 크레딧 충전·자동 갱신 없음.',
      'Preview 4 watermarked cuts free, then complete that specific pack. Person ₩5,900, pet ₩6,900, duo ₩7,900. No top-ups or automatic renewals.'),
  });
}

const FAQ = [
  {
    q: '요금제 카드의 바로구매는 무엇을 사는 건가요?',
    a: '그 카드 유형(일반·반려동물·2인 케미)의 12컷 팩 1개를 완성하는 1회용 완성권입니다. 결제 승인 후 계정에 기록되고, 결제일로부터 1년 안에 같은 유형으로 만든 무료 미리보기 팩 1개를 골라 적용하면 그 팩의 나머지 8컷 생성·고화질 완성·워터마크 제거·투명 PNG·ZIP 저장이 열립니다. 금액 잔액·포인트가 아니며 다른 유형·다른 팩·현금으로 바꾸거나 양도할 수 없습니다. 적용하지 않은(미사용) 완성권은 청약철회·환불할 수 있습니다. 먼저 보고 사고 싶다면 무료 4컷 미리보기 후 팩 화면에서 결제해도 됩니다.',
  },
  {
    q: '오리지널 12컷 팩은 무엇인가요?',
    a: `이모티학이 미리 만든 오리지널 캐릭터 이모티콘 12컷입니다. 사진 업로드나 AI 생성 없이, 결제 승인 즉시 투명 PNG 12개와 ZIP으로 저장합니다. 가격은 ${won(READY_PACK.price)}원(부가세 포함)이고 다운로드 가능 기간은 결제일로부터 1년입니다.`,
  },
  {
    q: '무엇을 구매하나요?',
    a: '무료 4컷으로 확인한 특정 팩의 12컷 완성 상품 1개입니다. 나머지 8컷 생성도 포함됩니다. 그 팩의 최초 고화질 완성, 워터마크 제거, 투명 PNG·ZIP 저장이 포함됩니다. 다른 팩에 사용할 잔액·포인트·크레딧이나 기간제 플랜을 받는 상품이 아닙니다.',
  },
  {
    q: '결제하면 바로 저장할 수 있나요?',
    a: '승인 후 해당 팩의 권한이 열리고, 팩 화면에서 12컷을 고화질로 완성합니다. 원본 사진이 이 탭에 없으면 같은 사진을 다시 올려 주세요. 생성 시간은 네트워크와 AI 상태에 따라 달라집니다. 저장한 PNG는 사진처럼 메신저로 보낼 수 있습니다.',
  },
  {
    q: '다운로드는 언제까지 받을 수 있나요?',
    a: `${DOWNLOAD_PERIOD_NOTICE} 기간이 지난 뒤의 재다운로드는 보장하지 않으니, 완성한 컷과 ZIP은 받은 뒤 기기에 보관해 주세요. 다운로드 기간이 지났더라도 생성 실패·하자·계약과 다른 제공 등 법령상 권리는 제한되지 않으며 고객센터에서 확인합니다.`,
  },
  {
    q: '계속 다시 생성할 수 있나요?',
    a: '무제한 생성 상품이 아닙니다. 지정한 12컷의 최초 고화질 결과 제공이 포함되며 완료된 컷은 재요청해도 같은 결과를 돌려줍니다. 실패한 컷은 컷당 최대 3회 시도 후 고객센터가 이행·환불을 확인합니다. 추가 AI 다시 그리기는 기존 보유 잔액이나 기존 구매 자격이 있는 경우에만 해당 조건으로 이용할 수 있습니다.',
  },
  {
    q: '기존 크레딧·Creator Pro 구매는 어떻게 되나요?',
    a: '신규 웹 판매·충전은 종료했습니다. 이미 받은 잔액, 기존 구매 내역과 잠금 해제 권리는 삭제하거나 소급 만료시키지 않습니다. 기존 유료 계약의 남은 혜택과 이미 승인된 주문의 복구는 결제 내역에서 주문 상태를 확인한 뒤 고객센터에 문의해 주세요(승인 결과 확인·복구 기능은 준비 중 일시 중단).',
  },
  {
    q: '네이버페이·토스페이를 쓸 수 있나요?',
    a: 'PG와 간편결제사의 해당 상점 계약 심사·채널 설정이 완료된 수단만 결제 화면에서 선택할 수 있습니다. 심사·설정 전에는 비활성 상태로 안내합니다. 이 상품 구조 변경 자체가 간편결제 승인 완료를 의미하지 않습니다.',
  },
  {
    q: '청약철회·환불은 어떻게 하나요?',
    a: '미제공·미사용 상태라면 계약내용을 서면(전자문서 포함)으로 받은 날부터 7일, 공급이 그보다 늦으면 공급받거나 공급이 시작된 날부터 7일 이내에 청약철회를 신청할 수 있습니다. 별도 동의 후 디지털 제공이 시작된 부분은 법령상 제한될 수 있으나, 분리 가능한 미제공 부분·생성 실패·하자·중복 결제 등 법령상 권리는 별도입니다. 적법한 청약철회의 환급은 청약철회를 접수한 날부터 3영업일 이내에 원결제 수단으로 처리하며, 지연 시 법정 지연배상금이 더해집니다. 주문번호로 고객센터에 접수해 주세요.',
  },
];

export default async function PricingPage({ searchParams }: { searchParams: Promise<{ buy?: string }> }) {
  const { buy } = await searchParams;
  const user = await getCurrentUser();
  const checkoutReady = !paymentsUnavailable() && !checkoutSuspended();
  // TWA(플레이 앱) 안에서만 쓰는 Play 인앱결제 버튼 스위치 — 기본 0 이면 아무것도 그리지 않는다.
  const playBilling = playBillingEnabled();
  return (
    <div className="wrap py-12">
      <div className="mx-auto max-w-2xl text-center">
        <span className="chip !border-ink !bg-lemon !text-ink">바로구매 · 1회 결제</span>
        <h1 className="h1 mt-4 !text-[clamp(1.8rem,4vw,2.8rem)]">이모티콘 팩,<br className="sm:hidden" /> 지금 바로 구매</h1>
        <p className="mt-3 text-sm leading-relaxed text-sub">완성된 오리지널 팩은 결제 즉시 저장 · 내 사진 팩은 유형별 완성권을 사거나, 무료 4컷을 먼저 보고 그 팩만 결제</p>
        <p className="mt-2 text-xs font-bold text-sub">충전 잔액·포인트 지급 없음 · 구독·자동 갱신 없음 · 표시 가격은 부가세 포함</p>
      </div>
      {!checkoutReady ? <p role="status" className="card-flat mx-auto mt-6 max-w-2xl p-4 text-center text-xs font-bold text-coralink">현재 신규 결제를 진행할 수 없습니다. 무료 미리보기와 구매 내역 조회는 계속 이용할 수 있고, 기존 주문의 승인 결과 확인·복구는 잠시 중단되어 있습니다. 카드 승인 여부는 카드사·결제사 앱에서 확인한 뒤 고객센터로 문의해 주세요.</p> : null}
      {isFullAccess(user) ? <div className="card-flat mt-6 p-4 text-sm text-sub"><strong className="text-ink">{planLabel(user)} 자격 확인됨</strong> · 기존 자격에 따른 이용 범위는 유지됩니다. 아래 가격은 신규 웹 단건 상품 안내입니다.</div> : null}
      <PlayBillingPanel enabled={playBilling} className="mx-auto mt-6 max-w-2xl" />
      <section aria-labelledby="ready-pack" className="card mt-10 grid gap-6 p-6 md:grid-cols-[1fr_1.1fr]">
        <div>
          <span className="rounded-full border-2 border-ink bg-coral px-3 py-1 text-[11px] font-black text-white">바로 다운로드</span>
          <h2 id="ready-pack" className="mt-3 text-lg font-black">{READY_PACK.title}</h2>
          <p className="mt-2 text-3xl font-black">{won(READY_PACK.price)}원<span className="text-xs font-bold text-sub"> 1회 · 부가세 포함</span></p>
          <ul className="mt-3 space-y-1.5 text-sm text-ink/80">
            <li>· 미리 만든 오리지널 캐릭터 이모티콘 12컷</li>
            <li>· 투명 PNG 12개 + ZIP, 결제 승인 즉시 저장</li>
            <li>· 사진 업로드·AI 생성 없음 · 구독·충전 없음</li>
            <li>· 다운로드 가능 기간: 결제일로부터 1년</li>
          </ul>
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <BuyNowButton sku={READY_PACK.sku} returnTo="/pricing" autoStart={buy === READY_PACK.sku && checkoutReady} playBillingEnabled={playBilling} disabled={!checkoutReady} label={checkoutReady ? '바로구매' : '결제 준비 중'} className="btn-primary w-full" />
            <Link href={READY_PACK.href} className="btn-ghost block w-full text-center">상품 상세 보기</Link>
          </div>
        </div>
        <Link href={READY_PACK.href} aria-label={`${READY_PACK.title} 상세`}><ReadyPackPreview specs={readyPackSpecs()} limit={8} /></Link>
      </section>
      <h2 className="mt-12 text-center text-lg font-black">내 사진으로 만드는 12컷 완성팩</h2>
      <p className="mt-1 text-center text-xs text-sub">바로구매하면 그 유형 1팩 완성권(1년 내 1회 사용, 미사용 시 환불 가능)이 계정에 기록됩니다.</p>
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {PRICE_TIERS.map((tier) => (
          <div key={tier.id} className={`card flex flex-col p-6 ${tier.highlight ? 'relative ring-4 ring-coral/30' : ''}`}>
            {tier.highlight ? <span className="absolute -top-3 left-6 rounded-full border-2 border-ink bg-coral px-3 py-1 text-[11px] font-black text-white">기본 상품</span> : null}
            <h2 className="text-sm font-black">{tier.name}</h2>
            <p className="mt-2 text-3xl font-black">{tier.priceLabel}<span className="text-xs font-bold text-sub"> {tier.unit}</span></p>
            <p className="mt-2 text-sm font-bold text-coralink">{tier.tagline}</p>
            <ul className="mt-4 flex-1 space-y-2 text-sm text-ink/80">{tier.points.map((point) => <li key={point}>· {point}</li>)}</ul>
            <div className="mt-6"><BuyNowButton sku={tier.sku} returnTo="/pricing" autoStart={buy === tier.sku && checkoutReady} playBillingEnabled={playBilling} disabled={!checkoutReady} label={checkoutReady ? `${tier.priceLabel} 바로구매` : '결제 준비 중'} className="btn-primary w-full" /></div>
            <p className="mt-2 text-center text-[10px] leading-relaxed text-sub">결제 후 1년 안에 같은 유형 미리보기 팩 1개에 적용 · 미사용 시 환불 가능</p>
            <Link href={tier.href} className="btn-ghost mt-2 block w-full text-center !py-2 text-xs">무료 4컷 미리보기 먼저 보기</Link>
          </div>
        ))}
      </div>
      <div className="card-flat mt-6 flex flex-wrap items-center justify-between gap-3 p-5">
        <div><h2 className="text-sm font-black">기존 구매자는 그대로</h2><p className="mt-1 text-xs leading-relaxed text-sub">충전팩·크레딧 포함 Pro의 신규 판매는 종료했습니다. 기존 잔액·구매 권리는 보존합니다. 새 무료 미리보기는 크레딧을 지급하거나 사용하지 않습니다.</p></div>
        <Link href="/billing" className="btn-ghost shrink-0 !py-2 text-xs">구매 내역·기존 잔액 확인</Link>
      </div>
      <div className="card-flat mt-8 p-5">
        <h2 className="text-sm font-black">상품·제공 범위 안내</h2>
        <ul className="mt-2 space-y-2 text-xs leading-relaxed text-sub">{PLAN_DISCLOSURES.map((line) => <li key={line}>· {line}</li>)}</ul>
        <p className="mt-3 text-xs leading-relaxed text-sub">완성팩은 개인 메신저 사용을 위한 디지털 이미지입니다. 카카오·라인 공식 스토어 등록, 상업용 라이선스, 무제한 재생성은 포함하지 않습니다.</p>
      </div>
      <div className="mt-10 grid gap-5 md:grid-cols-2">
        <div><h2 className="text-lg font-black">결제 전 꼭 확인하세요</h2><div className="mt-3 space-y-2">{FAQ.map((item) => <details key={item.q} className="card-flat p-4"><summary className="cursor-pointer text-sm font-black">{item.q}</summary><p className="mt-3 border-t border-line pt-3 text-xs leading-relaxed text-sub">{item.a}</p></details>)}</div></div>
        <div className="card h-fit p-5">
          <h2 className="text-lg font-black">결제·환불 문의</h2>
          <p className="mt-3 text-xs leading-relaxed text-sub">{BUSINESS.tel} · <a className="underline" href={`mailto:${BUSINESS.email}`}>{BUSINESS.email}</a><br />운영시간: {BUSINESS.supportHours}<br />상호·대표·사업자등록번호·통신판매업신고·주소는 페이지 아래 사업자 정보에서 확인할 수 있습니다.</p>
          <p className="mt-3 rounded-xl border border-line bg-cream p-3 text-[11px] leading-relaxed text-sub">판매·제공자는 {BUSINESS.name}(이모티학)이며, KG이니시스는 판매자가 아닌 결제대행사(PG)입니다. 카드 명세서 등 결제 청구는 KG이니시스 명의로 표시될 수 있습니다.</p>
          <div className="mt-4 flex flex-wrap gap-3 text-xs font-bold text-coralink"><Link href="/terms" className="underline">이용약관</Link><Link href="/refund" className="underline">환불·청약철회</Link><Link href="/privacy" className="underline">개인정보처리방침</Link><Link href="/support" className="underline">고객센터</Link></div>
          <p className="mt-4 rounded-xl border border-line bg-cream p-3 text-xs leading-relaxed text-sub">결제 전 즉시 디지털 제공과 청약철회 안내를 별도로 확인합니다. 동의는 기본 선택되어 있지 않습니다. 콘텐츠 제공이 시작됐다는 이유만으로 미제공분·하자 등 모든 환불 권리가 배제되지는 않습니다.</p>
        </div>
      </div>
    </div>
  );
}
