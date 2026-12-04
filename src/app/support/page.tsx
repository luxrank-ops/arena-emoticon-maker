import type { Metadata } from 'next';
import Link from 'next/link';
import { BUSINESS } from '@/lib/business';
import { pageMetadata } from '@/lib/seo';
import { DOWNLOAD_PERIOD_NOTICE } from '@/lib/download-policy';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({ path: '/support', title: '고객센터 · 이모티학' });
}

export default function SupportPage() {
  const email = BUSINESS.email;
  const phone = BUSINESS.tel;
  return (
    <div className="wrap max-w-3xl py-12">
      <h1 className="h2">고객센터</h1>
      <p className="mt-2 text-sm text-sub">이용 중 궁금한 점이나 결제·환불 문의를 접수해 주세요.</p>
      <p className="mt-1 text-xs text-sub">고객센터 운영시간: {BUSINESS.supportHours}</p>
      <Link href="/guide" className="btn-ghost mt-4 inline-flex !px-4 !py-2 text-xs">📖 사용 설명서 보기</Link>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        <div className="card p-5">
          <p className="text-sm font-black">1:1 문의</p>
          <p className="mt-1 text-xs text-sub">환불·결제 문의는 주문번호와 함께 접수해 주세요.</p>
          {email ? <a href={`mailto:${email}`} className="btn-dark mt-3 w-full !py-2.5 text-xs">{email}</a> : <p className="mt-3 text-xs font-bold text-coralink">이메일 접수처를 설정 중입니다.</p>}
        </div>
        <div className="card p-5">
          <p className="text-sm font-black">전화 상담</p>
          <p className="mt-1 text-xs text-sub">문의 전화를 이용하실 수 있습니다.</p>
          {phone ? <a href={`tel:${phone.replace(/[^0-9+]/g, '')}`} className="btn-ghost mt-3 w-full !py-2.5 text-xs">{phone}</a> : <p className="mt-3 text-xs font-bold text-coralink">전화 접수처를 설정 중입니다.</p>}
        </div>
      </div>

      <div className="card mt-4 flex flex-wrap items-center justify-between gap-3 p-5">
        <div><p className="text-sm font-black">계정·콘텐츠 관리</p><p className="mt-1 text-xs text-sub">계정과 연관 데이터를 직접 삭제하거나, 각 AI 컷의 신고 버튼으로 부적절한 결과를 알려 주세요.</p></div>
        <Link href="/account-deletion" className="btn-ghost !py-2 text-xs">계정 및 데이터 삭제</Link>
      </div>

      <div className="mt-8 space-y-3">
        {[
          { q: '네이버페이·토스페이는 언제 제공되나요?', a: '해당 상점의 PG·간편결제사 심사 및 채널 설정이 완료된 수단만 결제 화면에서 선택할 수 있습니다. 비활성 수단은 승인·설정 대기 중이며, 상품 개편만으로 승인된 것은 아닙니다.' },
          { q: '기존 크레딧은 없어지나요?', a: '아니요. 신규 충전팩·크레딧 포함 Pro 판매와 신규 무료 적립은 종료했지만 이미 받은 잔액·구매 권리는 삭제하거나 소급 만료시키지 않습니다. 결제 내역에서 주문 상태를 확인할 수 있으며, 이전에 승인된 주문의 미지급은 승인 결과 확인·복구 기능이 재개된 뒤 결제 내역에서 처리하거나 그 전이라도 고객센터로 문의해 주세요.' },
          {
            q: '구매한 팩의 고화질 완성이 실패했어요.',
            a: '같은 팩 화면에서 미완료 고화질 컷을 다시 확인해 주세요. 완료된 컷은 재생성하지 않고, 실패한 컷은 최대 3회 시도한 뒤 고객센터에서 추가 결제 없이 이행·환불을 확인합니다. 기존 잔액으로 다시 그리다 실패한 경우에는 자동 잔액 복구를 시도합니다.',
          },
          {
            q: '다운로드는 언제까지 가능한가요?',
            a: `${DOWNLOAD_PERIOD_NOTICE} 다운로드 기간과 관계없이 생성 실패·하자·계약과 다른 제공에 관한 법령상 권리는 별도로 확인합니다.`,
          },
          {
            q: '얼굴이 잘 안 나와요.',
            a: '캐릭터 시트 단계에서 다른 시안을 고르면 표정이 달라집니다. 밝은 정면 사진일수록 결과가 좋습니다. 완성팩은 미리 확인한 그 팩의 12컷 결과를 완성하는 상품이며, 다른 화풍·다른 팩의 무제한 제작권은 아닙니다.',
          },
          {
            q: '요금제에서 바로구매한 완성권은 어떻게 쓰나요?',
            a: '바로구매한 유형(일반·반려동물·2인 케미)으로 무료 미리보기 팩을 만든 뒤, 팩 화면에서 \'보유한 완성권으로 완성\'을 누르면 그 팩 1개가 추가 결제 없이 열립니다. 완성권은 결제일로부터 1년 안에 1회만 쓸 수 있고 다른 유형·다른 팩·현금으로 바꾸거나 양도할 수 없습니다. 상태와 사용 기한은 구매 내역에서 확인하며, 적용하지 않은(미사용) 완성권은 청약철회·환불할 수 있습니다.',
          },
          {
            q: '오리지널 12컷 팩은 어디서 내려받나요?',
            a: '결제 승인 직후 상품 화면(/shop/original)과 구매 내역에서 투명 PNG 12개를 하나씩 또는 ZIP으로 저장할 수 있습니다. 다운로드 가능 기간은 결제일로부터 1년(365일)입니다.',
          },
          {
            q: '결제 취소하고 싶어요.',
            a: '미제공·미사용 상태의 완성팩·미사용 완성권·다운로드 전 오리지널 팩은 계약내용을 서면(전자문서 포함)으로 받은 날부터 7일, 공급이 늦으면 공급받거나 공급이 시작된 날부터 7일 이내에 청약철회를 신청할 수 있습니다. 제공이 시작된 부분은 법령상 제한될 수 있으나 분리 가능한 미제공분·하자 등 권리는 별도이며, 적법한 철회의 환급은 접수일부터 3영업일 이내에 원결제 수단으로 처리합니다. 기존 구매는 당시 조건과 환불 정책에 따라 확인하니 주문번호와 함께 문의해 주세요.',
          },
          {
            q: '내 사진이 저장되나요?',
            a: '원본 사진은 이 브라우저 탭에 임시 보관하며 사전 확인·생성 때 Google Gemini로 전송됩니다. 앱 서버는 원본을 저장하지 않지만 사진 해시·시각 특징은 1시간 유효하게 처리하고, 생성한 시안·컷은 팩과 함께 보관합니다. 상세 흐름은 개인정보처리방침을 확인해 주세요.',
          },
        ].map((f) => (
          <details key={f.q} className="card-flat p-4">
            <summary className="cursor-pointer list-none text-sm font-black">Q. {f.q}</summary>
            <p className="mt-2 border-t border-line pt-2 text-xs leading-relaxed text-sub">{f.a}</p>
          </details>
        ))}
      </div>
    </div>
  );
}
