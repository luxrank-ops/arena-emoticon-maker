/** 공개 결제수단 코드. PG 승인 상태는 서버의 명시적 허용 목록으로만 결정한다. */
export const PAYMENT_METHODS = ['CARD', 'KAKAOPAY', 'NAVERPAY', 'TOSSPAY'] as const;
export type PaymentMethod = typeof PAYMENT_METHODS[number];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  CARD: '신용·체크카드', KAKAOPAY: '카카오페이', NAVERPAY: '네이버페이', TOSSPAY: '토스페이',
};
export const DIGITAL_CONSENT_VERSION = 'fixed-pack-2026-11-27-v1';

/** 알 수 없는 수단·오타는 활성화하지 않는다. 빈 값이면 카드만 제공한다. */
export function approvedPaymentMethods(value: string | undefined): PaymentMethod[] {
  const configured = new Set((value ?? '').split(',').map((method) => method.trim().toUpperCase()));
  return PAYMENT_METHODS.filter((method) => method === 'CARD' || configured.has(method));
}

/** SDK의 간편결제 요청도 고정된 허용 코드에서만 만든다. */
export function portoneMethodOptions(method: PaymentMethod) {
  return method === 'CARD'
    ? { payMethod: 'CARD' as const }
    : { payMethod: 'EASY_PAY' as const, easyPay: { easyPayProvider: method } };
}
