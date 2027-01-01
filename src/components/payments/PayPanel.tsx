'use client';

import { useEffect, useRef, useState } from 'react';
import type { TossPaymentsWidgets, WidgetAgreementWidget, WidgetPaymentMethodWidget } from '@tosspayments/tosspayments-sdk';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { won } from '@/lib/pricing';
import { DOWNLOAD_PERIOD_LABEL } from '@/lib/download-policy';
import { BUSINESS } from '@/lib/business';
import { PAYMENT_METHOD_LABELS, PAYMENT_METHODS, portoneMethodOptions, type PaymentMethod } from '@/lib/payment-methods';
import { detectTWA } from '@/lib/twa';

export function PayPanel({ orderId, amount, title, provider, clientKey, available, kind, product = 'pack', storeId = '', channelKey = '', methods = ['CARD'], boundMethod, buyerEmail = '', buyerName = '', packId, packTitle, recoveryAvailable = true }: {
  orderId: string; amount: number; title: string; credits: number; provider: string; clientKey: string; available: boolean;
  kind: 'subscription' | 'credits' | 'goods' | 'unlock' | 'ready'; product?: 'pack' | 'pass' | 'ready'; storeId?: string; channelKey?: string; methods?: PaymentMethod[]; boundMethod?: PaymentMethod; buyerEmail?: string; buyerName?: string; packId?: string; packTitle?: string; recoveryAvailable?: boolean;
}) {
  const router = useRouter();
  const [agree, setAgree] = useState(false);
  const [email, setEmail] = useState(buyerEmail);
  const [name, setName] = useState(buyerName);
  const [phone, setPhone] = useState('');
  const [preparedMethod, setPreparedMethod] = useState(boundMethod);
  const [selectedMethod, setSelectedMethod] = useState<PaymentMethod>(boundMethod ?? 'CARD');
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inTWA, setInTWA] = useState(false);
  const widgetsRef = useRef<TossPaymentsWidgets | null>(null);
  const methodRef = useRef<WidgetPaymentMethodWidget | null>(null);

  useEffect(() => {
    let cancelled = false;
    // 공통 TWA OR 신호 + 비동기 확정(getInstalledRelatedApps) 결과를 반영한다.
    void detectTWA().then((detected) => { if (!cancelled) setInTWA(detected); });
    return () => { cancelled = true; };
  }, []);
  const twaCreditBlocked = inTWA && kind !== 'goods';

  useEffect(() => {
    if (!available || provider !== 'toss' || twaCreditBlocked) return;
    let cancelled = false;
    let method: WidgetPaymentMethodWidget | undefined;
    let agreement: WidgetAgreementWidget | undefined;
    (async () => {
      const { loadTossPayments, ANONYMOUS } = await import('@tosspayments/tosspayments-sdk');
      const toss = await loadTossPayments(clientKey);
      if (cancelled) return;
      const widgets = toss.widgets({ customerKey: ANONYMOUS });
      await widgets.setAmount({ currency: 'KRW', value: amount });
      if (cancelled) return;
      method = await widgets.renderPaymentMethods({ selector: '#payment-method' });
      if (cancelled) { await method.destroy(); return; }
      agreement = await widgets.renderAgreement({ selector: '#payment-agreement' });
      if (cancelled) { await method.destroy(); await agreement.destroy(); return; }
      widgetsRef.current = widgets; methodRef.current = method; setReady(true);
    })().catch(() => { if (!cancelled) setError('결제창을 불러오지 못했어요. 새로고침하거나 고객센터에 문의해 주세요.'); });
    return () => { cancelled = true; widgetsRef.current = null; methodRef.current = null; if (method) void method.destroy().catch(() => {}); if (agreement) void agreement.destroy().catch(() => {}); };
  }, [amount, available, clientKey, provider, twaCreditBlocked]);

  async function pay() {
    if (!agree || !available || busy || twaCreditBlocked) return;
    setBusy(true); setError(null);
    try {
      const customerEmail = email.trim();
      const customerPhone = phone.replace(/[^0-9]/g, '');
      const customerName = name.trim();
      if (provider === 'portone') {
        if (!storeId || !channelKey || !methods.includes(selectedMethod)) throw new Error('선택한 결제수단은 아직 승인·설정되지 않았습니다.');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customerEmail)) throw new Error('결제에 필요한 이메일 주소를 정확히 입력해 주세요.');
        if (!/^0\d{8,10}$/.test(customerPhone)) throw new Error('결제에 필요한 휴대폰 번호를 정확히 입력해 주세요.');
        if (customerName.length < 1 || customerName.length > 40) throw new Error('결제에 필요한 이름을 입력해 주세요.');
      }
      if (provider === 'toss') {
        if (!widgetsRef.current || !methodRef.current) throw new Error('결제창을 불러오는 중입니다.');
        const method = await methodRef.current.getSelectedPaymentMethod();
        if (method.method !== 'CARD') throw new Error('현재 이 결제창에서는 카드 결제를 선택해 주세요.');
      }
      const prepared = await fetch('/api/checkout/prepare', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId, agreeDigital: true, paymentMethod: provider === 'portone' ? selectedMethod : 'CARD' }),
      });
      const json = await prepared.json();
      if (!prepared.ok) throw new Error(json?.error?.message || '결제 준비에 실패했어요.');
      setPreparedMethod(json.paymentMethod);
      if (provider === 'portone') {
        if (typeof json.paymentId !== 'string' || !/^em_[a-f0-9]{32}$/.test(json.paymentId)) throw new Error('결제 식별자를 확인하지 못했습니다. 결제 내역에서 확인해 주세요.');
        const PortOne = await import('@portone/browser-sdk/v2');
        const result = await PortOne.requestPayment({
          storeId, channelKey, paymentId: json.paymentId, orderName: title, totalAmount: amount,
          currency: 'KRW', productType: 'DIGITAL', ...portoneMethodOptions(selectedMethod),
          customer: { email: customerEmail, phoneNumber: customerPhone, fullName: customerName },
          customData: { orderId },
          redirectUrl: `${window.location.origin}/checkout/success?orderId=${encodeURIComponent(orderId)}&provider=portone`,
          // 카드 화면의 미승인 간편결제 노출도 막는다. 승인된 간편결제는 위의 별도 선택으로 호출한다.
          ...(selectedMethod === 'CARD' ? { bypass: { inicis_v2: { acceptmethod: ['noeasypay'], P_RESERVED: ['noeasypay=Y'] } } } : {}),
        });
        if (!result || result.code) throw new Error(result?.message || '결제가 취소되었거나 완료되지 않았어요. 재결제 전에 승인 결과를 확인해 주세요.');
        // PC와 모바일 모두 서버에 결합된 식별자·금액으로 확인한다. 브라우저의 성공 응답만으로 지급하지 않는다.
        const confirmed = await fetch('/api/checkout/recover', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId }) });
        const data = await confirmed.json();
        if (!confirmed.ok) throw new Error(data?.error?.message || '결제 승인을 확인하지 못했어요. 결제 내역에서 승인 결과를 확인해 주세요.');
        router.push(data.packId ? `/studio/pack/${data.packId}` : data.kind === 'ready' ? '/shop/original#download' : '/billing'); router.refresh();
      } else if (provider === 'toss' && widgetsRef.current) {
        await widgetsRef.current.requestPayment({ orderId, orderName: title, successUrl: `${window.location.origin}/checkout/success`, failUrl: `${window.location.origin}/checkout/fail` });
      } else if (provider === 'mock') {
        const res = await fetch('/api/checkout/confirm', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId, amount, paymentKey: `mock_${orderId}` }) });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error?.message || '테스트 결제에 실패했어요.');
        router.push(data.packId ? `/studio/pack/${data.packId}` : data.kind === 'ready' ? '/shop/original#download' : '/billing'); router.refresh();
      } else throw new Error('결제 연동이 준비되지 않았습니다.');
    } catch (e) { setError((e as Error).message || '결제를 시작하지 못했어요.'); setBusy(false); }
  }

  return <div className="card p-6">
    <div className="flex items-start justify-between gap-3 border-b border-line pb-4">
      <div><p className="text-sm font-black">{title}</p><p className="mt-0.5 break-all text-xs text-sub">주문번호 {orderId}</p></div>
      <p className="shrink-0 text-xl font-black">{won(amount)}원</p>
    </div>
    {product === 'ready' ? <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-4 text-xs leading-relaxed text-sub">
      <strong className="text-ink">미리 만든 오리지널 캐릭터 이모티콘 12컷</strong>을 결제 승인 즉시 투명 PNG 12개·ZIP으로 내려받는 기성 디지털 상품입니다. 사진 업로드·AI 생성이 없고, 크레딧·잔액을 지급하지 않으며 자동 갱신되지 않습니다.
    </div> : null}
    {kind === 'unlock' && product === 'pass' ? <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-4 text-xs leading-relaxed text-sub">
      <strong className="text-ink">이 유형 12컷 팩 1개를 완성하는 1회용 완성권</strong>입니다. 결제 승인 후 계정에 기록되고, 결제일로부터 1년 안에 같은 유형의 무료 미리보기 팩 1개에 적용하면 나머지 8컷 생성·고화질 완성·워터마크 제거·투명 PNG/ZIP 저장이 열립니다. 금액 잔액·포인트가 아니며 다른 유형·다른 팩·현금으로 바꾸거나 양도할 수 없습니다. 적용 전(미사용)이면 청약철회·환불할 수 있습니다.
    </div> : null}
    {kind === 'unlock' && product === 'pack' ? <div className="mt-4 rounded-xl border border-primary/20 bg-primary/5 p-4 text-xs leading-relaxed text-sub">
      {packId ? <Link href={`/studio/pack/${packId}`} className="mb-2 block font-black text-primary-dark underline">대상 팩: {packTitle || packId} · 12컷</Link> : null}
      <strong className="text-ink">이 주문에 지정된 12컷 팩 1개</strong>를 완성합니다. 무료로 확인한 4컷의 고화질 완성과 나머지 8컷 생성·워터마크 제거·투명 PNG/ZIP 저장이 포함됩니다(기존 12컷 미리보기 팩은 그 12컷의 고화질 완성). 다른 팩에 쓸 잔액·포인트·크레딧을 지급하지 않으며 자동 갱신되지 않습니다.
    </div> : null}
    {!available ? <p role="status" className="mt-4 text-sm font-bold text-coralink">신규 결제를 진행할 수 없는 주문입니다.{recoveryAvailable ? ' 기존 승인 결과는 결제 내역에서 확인·복구하거나 고객센터에 문의해 주세요.' : ' 지금은 기존 주문의 승인 확인·복구도 잠시 중단되어 있습니다(결제 저장소 이전 전). 구매 내역은 볼 수 있으며, 실제 승인 여부는 카드사·결제사 앱에서 확인한 뒤 고객센터로 문의해 주세요.'}</p> : null}
    {available && provider === 'toss' && !twaCreditBlocked ? <><div id="payment-method" className="mt-4" /><div id="payment-agreement" /></> : null}
    {available && provider === 'portone' && !twaCreditBlocked ? <>
      <fieldset className="mt-5" disabled={busy}>
        <legend className="text-sm font-black">결제수단 선택</legend>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          {PAYMENT_METHODS.map((method) => {
            const enabled = methods.includes(method) && (!preparedMethod || preparedMethod === method);
            return <label key={method} className={`flex min-h-14 items-center gap-2 rounded-xl border px-3 py-3 text-xs font-bold ${enabled ? 'cursor-pointer border-primary/30 bg-white' : 'border-line bg-cream text-sub'}`}>
              <input type="radio" name="payment-method" value={method} checked={selectedMethod === method} disabled={!enabled} onChange={() => setSelectedMethod(method)} className="accent-coral" />
              <span>{PAYMENT_METHOD_LABELS[method]}{!methods.includes(method) ? <span className="mt-1 block text-[10px] font-normal">심사·설정 후 제공</span> : preparedMethod && preparedMethod !== method ? <span className="mt-1 block text-[10px] font-normal">주문 결제수단 고정</span> : null}</span>
            </label>;
          })}
        </div>
        <p className="mt-2 text-[11px] leading-relaxed text-sub">포트원·KG이니시스의 해당 상점에 승인·설정된 수단만 사용할 수 있습니다.</p>
      </fieldset>
      <fieldset className="mt-5 space-y-3" disabled={busy}>
        <legend className="mb-2 text-xs font-black">결제 확인용 정보</legend>
        <label className="block text-xs font-bold text-sub">이름<input type="text" autoComplete="name" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm font-medium text-ink" /></label>
        <label className="block text-xs font-bold text-sub">이메일<input type="email" inputMode="email" autoComplete="email" required maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm font-medium text-ink" /></label>
        <label className="block text-xs font-bold text-sub">휴대폰 번호<input type="tel" inputMode="tel" autoComplete="tel" required maxLength={20} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="010-0000-0000" className="mt-1 min-h-11 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm font-medium text-ink" /></label>
        <p className="text-[10px] leading-relaxed text-sub">입력한 결제 연락처는 결제사로 전달하며 이 주문의 앱 데이터에는 저장하지 않습니다. 이미 가입한 계정 정보는 개인정보처리방침에 따라 별도 보관됩니다.</p>
      </fieldset>
    </> : null}
    {available && provider === 'mock' ? <p className="mt-4 text-xs font-bold text-sub">개발용 모의 결제입니다. 실제 결제는 발생하지 않습니다.</p> : null}
    {twaCreditBlocked ? <div className="mt-4 rounded-xl border border-line bg-cream p-4"><p className="text-sm font-black">앱 안에서는 웹 디지털 결제를 제공하지 않습니다</p><p className="mt-1 text-xs leading-relaxed text-sub">마켓 구매 확인·복구를 이용해 주세요. 구매 자격은 서버 검증 후 반영됩니다.</p><Link href="/billing" className="btn-primary mt-3 block w-full !py-4">구매 내역 확인</Link></div> : <>
      <label className="mt-5 flex items-start gap-3 rounded-xl border border-line bg-cream p-4 text-xs leading-relaxed text-sub">
        <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-coral" checked={agree} disabled={!available || busy} onChange={(e) => setAgree(e.target.checked)} />
        <span><strong>[필수]</strong> 상품·금액을 확인했고, {product === 'ready' ? '결제 승인 후 12컷 파일 다운로드(디지털 콘텐츠 제공)를 바로 시작하는 데 동의합니다.' : product === 'pass' ? '결제 승인 후 완성권이 계정에 기록되고, 미리보기 팩에 적용하는 시점에 그 팩의 고화질 완성과 디지털 콘텐츠 제공이 시작된다는 점을 확인합니다. 미사용 완성권은 청약철회·환불할 수 있습니다.' : '결제 승인 후 지정한 팩의 고화질 완성과 디지털 콘텐츠 제공을 바로 시작하는 데 동의합니다.'} 다운로드 가능 기간은 {DOWNLOAD_PERIOD_LABEL}이며 기간 내에는 내 팩에서 횟수 제한 없이 다시 저장할 수 있습니다. 제공이 시작된 부분의 청약철회는 법령상 제한될 수 있으나, 분리 가능한 미제공 부분·하자 등 법령상 권리는 별도입니다. <Link href="/terms" target="_blank" rel="noopener noreferrer" className="font-bold text-coralink underline">이용약관</Link> 및 <Link href="/refund" target="_blank" rel="noopener noreferrer" className="font-bold text-coralink underline">환불·청약철회 안내</Link>를 확인했습니다.</span>
      </label>
      {error ? <p role="alert" className="mt-3 rounded-lg border-2 border-coral/50 bg-coral/10 p-3 text-xs font-bold text-coralink">{error} <Link href="/billing" className="underline">승인 결과 확인 →</Link></p> : null}
      <p className="mt-3 rounded-xl border border-line bg-white/70 p-3 text-[11px] leading-relaxed text-sub">판매·제공자는 {BUSINESS.name}(이모티학)이고, KG이니시스는 판매자가 아닌 결제대행사(PG)입니다. 카드 명세서 등 결제 청구는 KG이니시스 명의로 표시될 수 있습니다.</p>
      <button type="button" className="btn-primary mt-4 w-full !py-4" disabled={!available || !agree || busy || (provider === 'toss' && !ready)} onClick={() => void pay()}>{busy ? '결제 처리 중…' : `${won(amount)}원 1회 결제하기`}</button>
      <p className="mt-3 text-center text-[11px] leading-relaxed text-sub">{product === 'ready' ? '결제 승인 후 바로 다운로드 화면으로 이동합니다.' : product === 'pass' ? '결제 승인 후 구매 내역에서 완성권 상태와 사용 기한을 확인할 수 있습니다.' : '결제 승인 후 해당 팩만 완성합니다. 사진이 이 탭에 없으면 같은 원본 사진을 다시 올려 주세요.'} 카드 정보는 앱에 저장하지 않습니다.</p>
    </>}
  </div>;
}
