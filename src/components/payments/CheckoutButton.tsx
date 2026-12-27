'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { track } from '@/lib/analytics';
import { checkoutClickProps } from '@/lib/paywall-analytics';

export function CheckoutButton({
  sku,
  label,
  className = 'btn-primary w-full',
  disabled,
  packId,
  surface,
}: {
  sku: string;
  label: string;
  className?: string;
  disabled?: boolean;
  /** 단건 팩 완성권 — 잠금 해제할 팩 */
  packId?: string;
  /** 어느 화면에서 눌렀는지 — 잠금 블록은 'pack_paywall'(paywall_click) */
  surface?: string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setBusy(true);
    setError(null);
    track('checkout_click', checkoutClickProps(sku, packId, surface));
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sku, ...(packId ? { packId } : {}) }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error?.message ?? '주문을 만들 수 없습니다');
      router.push(`/checkout/${json.order.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="w-full">
      <button className={className} onClick={go} disabled={busy || disabled}>
        {busy ? '이동 중…' : label}
      </button>
      {error ? <p className="mt-2 text-center text-[11px] font-bold text-coralink">{error}</p> : null}
    </div>
  );
}
