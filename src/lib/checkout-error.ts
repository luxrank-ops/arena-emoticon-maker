/**
 * 결제·주문 흐름 공용 오류. checkout.ts 와 환불 동기화(order-refund.ts)가 서로를
 * 순환 참조하지 않도록 별도 모듈로 둔다. checkout.ts 가 다시 내보내므로 기존 import 경로는 그대로다.
 */
export class CheckoutError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status = 409) {
    super(message);
    this.name = 'CheckoutError';
    this.code = code;
    this.status = status;
  }
}
