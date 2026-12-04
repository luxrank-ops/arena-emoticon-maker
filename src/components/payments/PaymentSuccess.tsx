'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { track } from '@/lib/analytics';

type Payload = { orderId: string; mode: 'portone' } | { orderId: string; mode?: 'toss'; paymentKey: string; amount: number };
const KEY = 'emotime:pending-payment';
export function PaymentSuccess() {
  const started = useRef(false);
  const [payload, setPayload] = useState<Payload | null>(null);
  const [state, setState] = useState<'loading' | 'success' | 'error'>('loading');
  const [message, setMessage] = useState('결제 승인을 확인하고 있어요.');
  const [unlockedPackId, setUnlockedPackId] = useState<string | null>(null);
  const [nextHref, setNextHref] = useState<string | null>(null);
  const confirm = useCallback(async (data: Payload) => {
    setState('loading'); setMessage('결제 승인을 확인하고 있어요.');
    try {
      // 포트원 모바일 복귀 값의 금액/성공 여부는 신뢰하지 않는다. 서버가 보관한 결제 식별자로 재조회한다.
      const res = await fetch(data.mode === 'portone' ? '/api/checkout/recover' : '/api/checkout/confirm', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data.mode === 'portone' ? { orderId: data.orderId } : data),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message || '결제를 확인하지 못했어요.');
      try { sessionStorage.removeItem(KEY); } catch { /* Payment has completed even if storage is unavailable. */ }
      if (json.kind === 'unlock' && json.packId) setUnlockedPackId(json.packId);
      else if (json.kind === 'ready') setNextHref('/shop/original#download');
      else if (json.kind === 'unlock') setNextHref('/billing');
      if (!json.alreadyPaid && data.mode !== 'portone') track('purchase', { value: data.amount, currency: 'KRW', kind: String(json.kind ?? '') });
      setState('success');
      setMessage(json.kind === 'ready'
        ? '승인이 확인되었습니다. 오리지널 12컷을 투명 PNG·ZIP으로 바로 저장할 수 있어요.'
        : json.kind === 'unlock' && !json.packId
        ? '승인이 확인되어 12컷 팩 1개 완성권이 계정에 기록되었습니다. 같은 유형으로 무료 미리보기 팩을 만든 뒤 팩 화면에서 완성권을 적용해 주세요(결제일로부터 1년 내 1회).'
        : json.kind === 'unlock'
        ? '승인이 확인되어 지정한 12컷 팩이 열렸습니다. 팩 화면에서 고화질 완성을 진행하고 PNG·ZIP으로 저장해 주세요.'
        : '기존 주문의 결제 승인과 상품 제공을 확인했습니다. 구매 내역에서 확인해 주세요.');
    } catch (e) { setState('error'); setMessage((e as Error).message || '결제를 확인하지 못했어요.'); }
  }, []);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const params = new URLSearchParams(window.location.search);
    const key = params.get('paymentKey'); const id = params.get('orderId'); const rawAmount = params.get('amount');
    let data: Payload | null = null;
    if (id && params.get('provider') === 'portone') data = { orderId: id, mode: 'portone' };
    else if (key && id && rawAmount && /^\d+$/.test(rawAmount)) data = { orderId: id, paymentKey: key, amount: Number(rawAmount) };
    else {
      try { data = JSON.parse(sessionStorage.getItem(KEY) || 'null') as Payload | null; } catch { /* Ignore an invalid cached payload. */ }
    }
    if (data && typeof data.orderId === 'string') {
      try { sessionStorage.setItem(KEY, JSON.stringify(data)); } catch { /* An in-page retry remains available. */ }
      window.history.replaceState(null, '', '/checkout/success');
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Capture the payment callback once on mount.
      setPayload(data);
      if (params.get('code')) {
        setState('error'); setMessage('결제가 취소되었거나 완료 여부 확인이 필요합니다. 재결제하지 말고 승인 결과를 확인해 주세요.');
      } else void confirm(data);
      return;
    }
    setState('error'); setMessage('결제 정보가 없습니다. 결제 내역을 확인해 주세요.');
  }, [confirm]);
  return <div className="wrap max-w-xl py-16"><div className="card p-6">
    <h1 className="h2">{state === 'success' ? '결제 완료' : state === 'error' ? '결제 확인 필요' : '결제 확인 중'}</h1>
    <p role="status" className="mt-4 text-sm text-sub">{message}</p>
    {state === 'error' && payload ? <><p className="mt-2 break-all text-xs text-sub">주문번호: {payload.orderId} · 중복 결제를 하지 말고 다시 확인해 주세요.</p><button type="button" className="btn-primary mt-4" onClick={() => void confirm(payload)}>승인 결과 다시 확인</button></> : null}
    {state === 'success' && nextHref ? <Link className="btn-primary mt-5 block w-full !py-4 text-center" href={nextHref}>{nextHref.startsWith('/shop') ? '다운로드하러 가기 →' : '완성권 확인 →'}</Link> : null}
    {state === 'success' && unlockedPackId ? <Link className="btn-primary mt-5 block w-full !py-4 text-center" href={`/studio/pack/${unlockedPackId}`}>잠금 해제한 팩 열기 →</Link> : null}
    <div className="mt-5 flex gap-2"><Link className="btn-ghost" href="/billing">결제 내역</Link><Link className="btn-ghost" href="/support">고객센터</Link></div>
  </div></div>;
}
