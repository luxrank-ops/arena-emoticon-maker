'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { track } from '@/lib/analytics';
import { detectTWA, isTWA } from '@/lib/twa';

/**
 * 바로구매 — 팩 ID 없이 서버 고정가 주문을 만들고 /checkout/[orderId] 주문 확인으로 보낸다.
 *  · 로그인이 필요하면 로그인 화면으로 보냈다가 `?buy=<sku>`로 돌아와 같은 주문 생성을 이어 간다.
 *  · 이 버튼은 주문서만 만든다. 실제 결제는 주문 확인 화면에서 필수 동의 후 결제창에서 일어난다.
 *  · 플레이 앱(TWA) 안에서는 웹(KG이니시스) 결제 버튼을 숨긴다 — 앱 안 디지털 결제는 Play 인앱결제만 허용(Play 결제 정책).
 */
export function BuyNowButton({
  sku,
  label,
  returnTo,
  className = 'btn-primary w-full',
  disabled,
  autoStart = false,
  playBillingEnabled = false,
}: {
  sku: string;
  label: string;
  /** 로그인 후 돌아올 경로 (예: /pricing, /shop/original) */
  returnTo: string;
  className?: string;
  disabled?: boolean;
  /** 로그인 후 `?buy=<sku>`로 돌아왔을 때 자동으로 이어서 주문을 만든다 */
  autoStart?: boolean;
  /** 서버에서 읽은 PLAY_BILLING_ENABLED === "1" — TWA 안에서 같은 화면의 PlayBillingPanel 이 결제 버튼을 맡는다 */
  playBillingEnabled?: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [inTWA, setInTWA] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    let cancelled = false;
    // 공통 TWA OR 신호 + 비동기 확정(getInstalledRelatedApps) 결과를 반영한다.
    void detectTWA().then((detected) => { if (!cancelled) setInTWA(detected); });
    return () => { cancelled = true; };
  }, []);

  const go = useCallback(async () => {
    setBusy(true);
    setError(null);
    track('checkout_click', { sku, pack: '0', direct: '1' });
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sku }),
      });
      const json = await res.json().catch(() => null);
      if (res.status === 401 && json?.error?.code === 'LOGIN_REQUIRED') {
        const back = `${returnTo}${returnTo.includes('?') ? '&' : '?'}buy=${encodeURIComponent(sku)}`;
        router.push(`/login?next=${encodeURIComponent(back)}`);
        return;
      }
      if (!res.ok || !json?.order?.id) throw new Error(json?.error?.message ?? '주문을 만들 수 없습니다');
      router.push(`/checkout/${json.order.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }, [returnTo, router, sku]);

  useEffect(() => {
    if (!autoStart || disabled || inTWA || started.current || isTWA()) return;
    started.current = true;
    window.history.replaceState(null, '', returnTo);
    void go();
  }, [autoStart, disabled, go, inTWA, returnTo]);

  if (inTWA) {
    // Play 인앱결제가 켜져 있으면 같은 화면의 PlayBillingPanel 이 Play 2종 버튼을 보여주므로 여기서는 안내를 겹쳐 그리지 않는다.
    if (playBillingEnabled) return null;
    return (
      <div className="w-full">
        <p className="rounded-xl border border-line bg-cream p-3 text-center text-[11px] font-bold leading-relaxed text-sub">앱 안에서는 구글 플레이 인앱결제로만 구매할 수 있어요. 인앱결제 상품을 준비 중입니다.</p>
      </div>
    );
  }

  return (
    <div className="w-full">
      <button type="button" className={className} onClick={() => void go()} disabled={busy || disabled}>
        {busy ? '주문서로 이동 중…' : label}
      </button>
      {error ? <p role="alert" className="mt-2 text-center text-[11px] font-bold text-coralink">{error}</p> : null}
    </div>
  );
}
