'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

export interface RefundSyncCandidate {
  orderId: string;
  title: string;
  amount: number;
  kind: string;
  paidAt?: string;
}

/**
 * 운영자 환불 동기화 — 결제사에서 취소한 PAID 주문을 다시 조회해
 * CANCELLED 로 반영하고 지급 권리를 회수한다(웹훅 누락·수동 취소 뒤 사용).
 */
export function AdminRefundSync({ items }: { items: RefundSyncCandidate[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});

  async function sync(orderId: string) {
    if (busyId) return;
    setBusyId(orderId);
    setMessages((current) => ({ ...current, [orderId]: '결제사 취소 상태를 확인하고 있어요.' }));
    try {
      const res = await fetch('/api/admin/payments/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error?.message || '동기화하지 못했어요.');
      setMessages((current) => ({
        ...current,
        [orderId]: json.alreadyCancelled ? '이미 취소된 주문입니다.' : '결제사 취소를 확인해 주문을 취소하고 권리를 회수했어요.',
      }));
      router.refresh();
    } catch (error) {
      setMessages((current) => ({ ...current, [orderId]: (error as Error).message }));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="card p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-black">환불 동기화 (PAID 주문)</p>
        <span className="chip !bg-cream">{items.length}건</span>
      </div>
      {items.length === 0 ? (
        <p className="mt-3 text-[11px] leading-relaxed text-sub">동기화할 결제 완료 주문이 없습니다.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {items.map((item) => (
            <li key={item.orderId} className="rounded-xl border border-line bg-cream p-3">
              <p className="text-xs font-black">{item.title} · {item.amount.toLocaleString('ko-KR')}원</p>
              <p className="mt-0.5 break-all text-[10px] text-sub">{item.orderId}</p>
              <button type="button" disabled={busyId !== null} onClick={() => void sync(item.orderId)} className="btn-ghost mt-2 !px-3 !py-1.5 text-[11px] disabled:opacity-50">
                {busyId === item.orderId ? '확인 중…' : '결제사 취소 확인·동기화'}
              </button>
              {messages[item.orderId] ? <p role="status" className="mt-2 text-[10px] leading-relaxed text-sub">{messages[item.orderId]}</p> : null}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[10px] leading-relaxed text-sub">포트원·PG에서 전액 취소된 주문만 반영됩니다. 부분 취소·금액 불일치는 자동 회수하지 않고 대사 이벤트만 남깁니다.</p>
    </div>
  );
}
