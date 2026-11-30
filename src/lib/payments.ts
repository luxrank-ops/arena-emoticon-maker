import { hasPersistentImageStore } from '@/lib/images';
import { hasAtomicPaymentStore } from '@/lib/store';
import { fail } from '@/lib/api';
import { approvedPaymentMethods, type PaymentMethod } from '@/lib/payment-methods';

export function paymentProvider(): string {
  return (process.env.PAYMENT_PROVIDER ?? 'mock').toLowerCase();
}

/** 키가 없거나 서로 다른 환경의 키면 활성화하지 않는다. 운영에서는 테스트 키를 거부한다. */
export function tossConfigured(): boolean {
  const client = process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY || '';
  const secret = process.env.TOSS_SECRET_KEY || '';
  const mode = client.startsWith('test_ck_') && secret.startsWith('test_sk_') ? 'test'
    : client.startsWith('live_ck_') && secret.startsWith('live_sk_') ? 'live' : null;
  return !!mode && (process.env.NODE_ENV !== 'production' || mode === 'live');
}

/** 포트원(PortOne) V2 결제창: 스토어 ID·채널키·API 시크릿이 모두 있어야 활성화한다. */
export function portoneConfigured(): boolean {
  const storeId = process.env.PORTONE_STORE_ID || process.env.NEXT_PUBLIC_PORTONE_STORE_ID || '';
  const channelKey = process.env.PORTONE_CHANNEL_KEY || '';
  const apiSecret = process.env.PORTONE_API_SECRET || '';
  return !!storeId && !!channelKey && !!apiSecret;
}

/** 결제창을 그리는 데 필요한 공개 값(스토어 ID·채널키) — 시크릿은 포함하지 않는다. */
export function portoneClientConfig(): { storeId: string; channelKey: string; methods: PaymentMethod[] } | null {
  if (!portoneConfigured()) return null;
  return {
    storeId: process.env.PORTONE_STORE_ID || process.env.NEXT_PUBLIC_PORTONE_STORE_ID || '',
    channelKey: process.env.PORTONE_CHANNEL_KEY || '',
    methods: portonePaymentMethods(),
  };
}

/** PG 담당자가 해당 상점에 승인한 수단만 운영자가 명시적으로 활성화한다. */
export function portonePaymentMethods(): PaymentMethod[] {
  return approvedPaymentMethods(process.env.PORTONE_APPROVED_EASY_PAY_PROVIDERS);
}

export function paymentsUnavailable(): boolean {
  const provider = paymentProvider();
  if (process.env.NODE_ENV === 'production' && (!hasAtomicPaymentStore() || !hasPersistentImageStore())) return true;
  if (provider === 'toss') return !tossConfigured();
  if (provider === 'portone') return !portoneConfigured();
  return provider !== 'mock' || process.env.NODE_ENV === 'production';
}

export function paymentsUnavailableResponse() {
  return fail('PAYMENT_UNAVAILABLE', '결제 연동이 준비되지 않아 지금은 구매할 수 없어요', 503);
}

/**
 * 기존 주문의 승인 확인·복구가 지금 가능한지.
 *  · 결제 저장소·영속 이미지 저장소가 준비되지 않으면 confirm/recover 라우트도 503 이다.
 *  · 그래서 '기존 승인 결과는 결제 내역에서 확인·복구할 수 있다'는 안내는 이 값이 true 일 때만 쓴다.
 */
export function paymentConfirmationAvailable(): boolean {
  return !paymentsUnavailable();
}

/** 기존 주문의 승인 확인·복구가 불가능할 때의 응답 — 구매 내역 조회는 계속 가능하다. */
export function paymentConfirmationUnavailableResponse() {
  return fail(
    'PAYMENT_UNAVAILABLE',
    '지금은 기존 주문의 결제 승인 확인·복구를 할 수 없어요. 구매 내역은 확인할 수 있으며, 실제 승인 여부는 카드사·결제사 앱에서 확인한 뒤 고객센터로 문의해 주세요.',
    503,
  );
}

/** 비상 시 새 주문·결제 준비만 멈추고 기존 승인 확인과 복구는 계속 허용한다. */
export function checkoutSuspended(): boolean {
  return process.env.PAYMENT_CHECKOUT_DISABLED === '1';
}

export function checkoutSuspendedResponse() {
  // 새 결제만 멈춘 경우에는 승인 확인·복구가 살아 있지만, 저장소까지 준비되지 않은 경우에는 둘 다 멈춘다.
  const message = paymentConfirmationAvailable()
    ? '새 결제를 잠시 멈췄어요. 기존 주문의 승인 결과 확인은 계속할 수 있습니다.'
    : '새 결제와 기존 주문의 승인 결과 확인·복구를 잠시 멈췄어요. 구매 내역 조회는 계속할 수 있습니다.';
  return fail('CHECKOUT_SUSPENDED', message, 503);
}
