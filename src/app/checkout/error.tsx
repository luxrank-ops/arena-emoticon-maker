'use client';

import { useEffect } from 'react';
import * as Sentry from '@sentry/nextjs';
import { CheckoutUnavailable } from '@/components/payments/CheckoutUnavailable';

// /checkout 세그먼트의 예상 밖 오류 — Sentry 기록은 그대로 남기고, 화면은 결제 준비 중 안내로 받는다.
// (결제 저장소 미준비는 페이지가 직접 잡아 200 안내로 처리하고, 여기는 그 밖의 렌더 오류용 안전망)
export default function CheckoutError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    Sentry.captureException(error, { tags: { scope: 'app:checkout-error' } });
  }, [error]);

  return <CheckoutUnavailable />;
}
