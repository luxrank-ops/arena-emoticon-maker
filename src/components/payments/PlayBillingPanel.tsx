'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { PLAY_CREDITS_PRODUCT_ID, PLAY_SUBSCRIPTION_PRODUCT_ID } from '@/lib/play-products';
import { listPlayPurchases } from '@/lib/play-billing';
import { detectTWA } from '@/lib/twa';
import { PlayBillingButton } from '@/components/payments/PlayBillingButton';

/**
 * 요금제 화면용 구글 플레이 인앱결제 묶음 (TWA 전용).
 *  · 앱(TWA) 안에서 `PLAY_BILLING_ENABLED === "1"` 일 때만 기존 Play 2종 버튼과
 *    '이전 구매 복원' 버튼을 보여준다.
 *  · 플래그가 꺼져 있거나 일반 웹 브라우저면 아무것도 그리지 않는다 —
 *    TWA 의 기존 "준비 중" 안내는 BuyNowButton 이 그대로 보여주고, 웹 결제 흐름은 바뀌지 않는다.
 *  · 여기서 유료 자격을 직접 열지 않는다(서버 검증 기록으로만 판정).
 */
export const PLAY_PANEL_PRODUCTS = [
  { productId: PLAY_SUBSCRIPTION_PRODUCT_ID, kind: 'SUBS' as const, label: '이모티학 Plus 월 구독' },
  { productId: PLAY_CREDITS_PRODUCT_ID, kind: 'INAPP' as const, label: '20 이용권' },
] as const;

export function PlayBillingPanel({
  enabled,
  className = '',
}: {
  /** 서버에서 읽은 PLAY_BILLING_ENABLED === "1" 여부 */
  enabled: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [inTWA, setInTWA] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // 공통 TWA OR 신호 + 비동기 확정(getInstalledRelatedApps) 결과를 반영한다.
    void detectTWA().then((detected) => { if (!cancelled) setInTWA(detected); });
    return () => { cancelled = true; };
  }, []);

  if (!inTWA || !enabled) return null;

  async function restore() {
    setBusy(true);
    setNotice(null);
    const purchases = await listPlayPurchases();
    let verified = false;
    for (const item of purchases) {
      const product = PLAY_PANEL_PRODUCTS.find((entry) => entry.productId === item.itemId);
      if (!product || !item.purchaseToken) continue;
      const res = await fetch('/api/play/purchases/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productId: product.productId, purchaseToken: item.purchaseToken, kind: product.kind }),
      });
      if (res.ok) verified = true;
    }
    setBusy(false);
    setNotice(verified ? '이전 구매를 찾았어요. 이용 권한이 반영됩니다.' : '이 계정에서 이전 구매를 찾지 못했어요.');
    if (verified) router.refresh();
  }

  return (
    <section aria-labelledby="play-billing" className={`card p-5 ${className}`}>
      <h2 id="play-billing" className="text-sm font-black">앱 전용 인앱결제 (구글 플레이)</h2>
      <p className="mt-1 text-xs leading-relaxed text-sub">
        플레이 스토어 앱 안에서만 판매하는 인앱결제 상품입니다. 결제 금액은 구글 플레이에 등록된 가격으로 표시됩니다
        (기준: Plus 월 9,900원 · 20 이용권 4,900원).
      </p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {PLAY_PANEL_PRODUCTS.map((product) => (
          <PlayBillingButton
            key={product.productId}
            productId={product.productId}
            kind={product.kind}
            label={product.label}
            showRestore={false}
          />
        ))}
      </div>
      <button
        type="button"
        onClick={() => void restore()}
        disabled={busy}
        className="mt-2 w-full text-[11px] font-bold text-sub underline underline-offset-2"
      >
        이전 구매 복원
      </button>
      {notice ? <p role="status" className="mt-2 text-[11px] font-bold leading-relaxed text-primary-dark">{notice}</p> : null}
    </section>
  );
}
