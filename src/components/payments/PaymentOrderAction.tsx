'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

export function PaymentOrderAction({ orderId, hasPaymentKey, payable = true, recoveryAvailable = true }: { orderId: string; hasPaymentKey: boolean; payable?: boolean; recoveryAvailable?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  if (!hasPaymentKey) {
    if (!payable) return <Link href="/support" className="mt-1 inline-block text-[11px] font-black text-coralink underline">판매 종료 · 기존 승인 문의</Link>;
    return <Link href={`/checkout/${orderId}`} className="mt-1 inline-block text-[11px] font-black text-coralink underline">결제 계속</Link>;
  }

  async function recover() {
    if (busy) return;
    setBusy(true); setFailed(false); setMessage('결제사 승인 결과를 확인하고 있어요.');
    try {
      const res = await fetch('/api/checkout/recover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error?.message || '승인 결과를 확인하지 못했어요.');
      setMessage(json.alreadyPaid ? '이미 지급이 완료된 주문입니다.' : '결제 승인과 상품 제공을 복구했어요.');
      router.refresh();
    } catch (error) {
      setFailed(true);
      setMessage((error as Error).message || '승인 결과를 확인하지 못했어요.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="mt-1 block">
      {recoveryAvailable ? (
        <button type="button" disabled={busy} onClick={recover} className="text-[11px] font-black text-coralink underline disabled:opacity-50">
          {busy ? '확인 중…' : '승인 결과 확인'}
        </button>
      ) : (
        <span className="text-[10px] font-bold text-sub">
          승인 결과 확인·복구는 결제 저장소 이전 전까지 잠시 중단되어 있습니다. 구매 내역은 볼 수 있으며, 실제 승인 여부는 카드사·결제사 앱에서 확인한 뒤 <Link href="/support" className="text-coralink underline">고객센터</Link>로 문의해 주세요.
        </span>
      )}
      {message ? <span role="status" className={`ml-2 text-[10px] ${failed ? 'text-coralink' : 'text-sub'}`}>{message}</span> : null}
    </span>
  );
}
