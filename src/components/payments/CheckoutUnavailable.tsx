import Link from 'next/link';
import { BUSINESS } from '@/lib/business';

/**
 * 결제 저장소가 준비되지 않은 상태(StoreBusyError)에서 보여 주는 안내 화면.
 *
 *  · Next 기본 500 화면 대신, 결제가 열리지 않는 이유와 다음 행동(다시 시도·요금제·홈·문의)을 보여 준다.
 *  · 주문·승인 상태는 저장소를 읽지 못해 확인할 수 없으므로 "결제되지 않았다"고 단정하지 않는다.
 *    (결제를 시작하지 않은 경우에만 청구가 없다고 안내하고, 이미 결제한 경우는 고객센터 확인으로 안내)
 *  · 서버 컴포넌트(페이지)와 에러 바운더리(error.tsx) 양쪽에서 쓸 수 있도록 훅·서버 전용 API 를 쓰지 않는다.
 */
export function CheckoutUnavailable({ orderId }: { orderId?: string }) {
  const retryHref = orderId ? `/checkout/${encodeURIComponent(orderId)}` : '/pricing';

  return (
    <div className="wrap max-w-2xl py-16">
      <div className="card p-8 text-center">
        <p aria-hidden="true" className="text-4xl">
          🛠️
        </p>
        <h1 className="mt-4 text-xl font-black text-ink">결제 준비 중이에요</h1>
        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-sub">
          지금은 결제 시스템을 준비하고 있어 결제 화면을 열 수 없어요. 잠시 후 다시 시도해 주세요.
        </p>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-sub">
          결제를 시작하지 않으셨다면 결제나 금액 청구는 이뤄지지 않습니다. 이미 결제를 마치셨는데 이
          화면이 보인다면 고객센터로 주문번호를 알려 주세요.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <a href={retryHref} className="btn-primary !px-5 !py-2.5 text-sm">
            다시 시도
          </a>
          <Link href="/pricing" className="btn-ghost !px-5 !py-2.5 text-sm">
            요금제 보기
          </Link>
          <Link href="/" className="btn-ghost !px-5 !py-2.5 text-sm">
            홈으로
          </Link>
        </div>
        <p className="mt-5 text-[11px] leading-relaxed text-sub">
          {orderId ? (
            <>
              주문번호 <span className="font-bold text-ink">{orderId}</span>
              <br />
            </>
          ) : null}
          고객문의{' '}
          <a href={`mailto:${BUSINESS.email}`} className="font-bold text-coralink underline">
            {BUSINESS.email}
          </a>{' '}
          · {BUSINESS.supportHours}
        </p>
      </div>
    </div>
  );
}
