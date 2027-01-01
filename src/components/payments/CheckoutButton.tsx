'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { track } from '@/lib/analytics';
import { checkoutClickProps } from '@/lib/paywall-analytics';
import { detectTWA } from '@/lib/twa';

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
  const [inTWA, setInTWA] = useState(false);

  useEffect(() => {
    let cancelled = false;
    // 공통 TWA OR 신호 + 비동기 확정(getInstalledRelatedApps) 결과를 반영한다.
    void detectTWA().then((detected) => { if (!cancelled) setInTWA(detected); });
    return () => { cancelled = true; };
  }, []);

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

  if (inTWA) {
    // 플레이 앱(TWA) 안에서는 웹(KG이니시스) 결제 버튼을 숨긴다 — 앱 안 디지털 결제는 Play 인앱결제만 허용(Play 결제 정책).
    return (
      <div className="w-full">
        <p className="rounded-xl border border-line bg-cream p-3 text-center text-[11px] font-bold leading-relaxed text-sub">앱 안에서는 구글 플레이 인앱결제로만 구매할 수 있어요. 인앱결제 상품을 준비 중입니다.</p>
      </div>
    );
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
