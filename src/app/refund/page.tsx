import type { Metadata } from 'next';
import Link from 'next/link';
import { BUSINESS } from '@/lib/business';
import { pageMetadata } from '@/lib/seo';
import { DOWNLOAD_PERIOD_NOTICE } from '@/lib/download-policy';

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({ path: '/refund', title: '환불·청약철회 정책 · 이모티학' });
}

export default function RefundPage() {
  const email = BUSINESS.email;
  return (
    <div className="wrap max-w-3xl py-12">
      <h1 className="h2">환불 · 청약철회 정책</h1>
      <p className="mt-2 text-xs text-sub">신규 상품 적용일: 2026년 12월 4일 · 버전 v1.5 (완성권·오리지널 팩 추가)</p>
      <p className="mt-3 text-xs leading-relaxed text-sub">기존 구매는 당시 조건과 관련 법령을 유지합니다. <Link href="/policies/refund-v1.4.txt" className="text-coralink underline">이전 환불 정책 v1.4</Link> · <Link href="/policies/refund-v1.3.txt" className="text-coralink underline">v1.3</Link> · <Link href="/policies/refund-v1.2.txt" className="text-coralink underline">v1.2</Link> · <Link href="/policies/refund-v1.1.txt" className="text-coralink underline">v1.1</Link></p>
      <div className="mt-8 space-y-8 text-sm leading-relaxed text-sub">
        <section>
          <h2 className="text-base font-black text-ink">상품의 제공(배송) 기간</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li><strong className="text-ink">신규 디지털 상품(지정한 12컷 완성팩):</strong> 결제 승인 후 해당 팩의 권한이 열립니다. 내 팩에서 같은 원본 사진을 사용해 12컷을 고화질로 완성한 후 워터마크 없는 투명 PNG·ZIP으로 저장합니다. 사진이 이 탭에 없으면 다시 올려야 할 수 있고, AI·네트워크 상태에 따라 시간이 소요됩니다. 별도 배송이나 다른 상품용 잔액 지급은 없습니다. 완성이 확인되지 않으면 추가 결제 없이 주문번호와 함께 고객센터로 알려 주세요.</li>
            <li><strong className="text-ink">유형별 12컷 완성권(요금제 화면 바로구매):</strong> 결제 승인 즉시 회원 계정(구매 내역)에 완성권 1개가 기록됩니다. 결제일로부터 1년 안에 같은 유형의 무료 미리보기 팩 1개에 적용하면 그때부터 위 완성팩과 같은 방법으로 제공됩니다. 금액 잔액·포인트가 아니며 다른 유형·다른 팩으로 전용되지 않습니다.</li>
            <li><strong className="text-ink">이모티학 오리지널 12컷 이모티콘 팩:</strong> 결제 승인 즉시 상품 화면과 구매 내역에서 투명 PNG 12개·ZIP을 내려받을 수 있습니다. 사진 업로드·AI 생성 과정이 없습니다.</li>
            <li><strong className="text-ink">실물 굿즈(기존 주문 한정·신규 판매 준비 중):</strong> 기존에 접수된 주문 제작 상품은 결제 후 제작 착수까지 영업일 2~3일, 제작·배송에 영업일 5~7일이 걸립니다. 배송 지연이 예상되면 주문에 안내된 연락처로 먼저 알려 드립니다.</li>
            <li><strong className="text-ink">다운로드 가능 기간(디지털 상품):</strong> {DOWNLOAD_PERIOD_NOTICE} 받은 PNG·ZIP은 기기에 보관해 주세요. 기간이 지났더라도 생성 실패·하자·계약과 다른 제공 등 법령상 이유로 생긴 청약철회·재지급 권리는 기간과 별도로 적용됩니다.</li>
            <li><strong className="text-ink">교환:</strong> 디지털 상품은 사본이 제공되는 성질상 단순 교환이 적용되지 않으며, 대신 생성 실패·미지급 시 재지급 또는 환불로 처리합니다. 실물 굿즈는 하자·오배송 시 수령 후 7일 이내 교환을 요청할 수 있습니다.</li>
          </ul>
        </section>
        <section>
          <h2 className="text-base font-black text-ink">청약철회 기간의 기산점</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li><strong className="text-ink">기본:</strong> 계약내용에 관한 서면(전자문서 포함, 주문 확인 화면·이메일 안내 포함)을 받은 날부터 7일 이내입니다. 서면을 늦게 받은 경우에는 그 받은 날부터 7일 이내입니다.</li>
            <li><strong className="text-ink">디지털 콘텐츠 공급이 더 늦은 경우:</strong> 공급받은 날 또는 공급이 시작된 날부터 7일 이내입니다.</li>
            <li><strong className="text-ink">서면을 받지 못한 경우:</strong> 공급받은 날부터 3개월 이내이면서, 그 사실을 알았거나 알 수 있었던 날부터 30일 이내에 청약철회를 할 수 있습니다.</li>
            <li><strong className="text-ink">표시·광고나 계약 내용과 다르게 제공된 경우:</strong> 공급받은 날부터 3개월 이내이면서 그 사실을 알았거나 알 수 있었던 날부터 30일 이내에 청약철회를 할 수 있습니다. 이 권리는 통상의 7일 기간과 별도로 적용됩니다.</li>
          </ul>
        </section>
        <section>
          <h2 className="text-base font-black text-ink">환급 기한과 지연배상</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li>적법한 청약철회를 접수하면 원칙적으로 결제한 수단으로 환급합니다. 재화를 반환받을 필요가 없는 디지털 콘텐츠는 청약철회를 접수한 날부터 <strong className="text-ink">3영업일 이내</strong>에 환급합니다. 실물 상품은 반환받은 날부터 3영업일 이내입니다.</li>
            <li>환급을 지연하면 지연기간에 대해 관련 법령이 정한 지연배상금(연 15%)을 더해 지급합니다.</li>
            <li>카드사·간편결제사·은행의 처리 일정에 따라 실제 취소·입금 표시까지 추가 시간이 걸릴 수 있습니다. 이 경우에도 회사는 법정 기한 안에 결제대행사에 환급을 요청하며, 진행 상황을 안내합니다.</li>
          </ul>
        </section>
        <section>
          <h2 className="text-base font-black text-ink">먼저 확인해 주세요</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li>신규 완성팩·완성권·오리지널 팩은 충전·구독 상품이 아니며, 자동 갱신되지 않습니다. 결제 전 상품·금액, 즉시 디지털 제공과 청약철회 안내를 별도 미선택 동의로 확인합니다.</li>
            <li>기존에 구매한 유료 크레딧을 사용하지 않았다면 위 기산점에 따른 기간 안에 전액 청약철회를 신청할 수 있습니다. 일부를 사용했더라도 가분적인 미사용 부분은 청약철회 대상이 될 수 있습니다.</li>
            <li>기존 잔액으로 팩을 만들 때는 선택한 컷 수만큼 차감됩니다. 신규 완성팩은 별도 크레딧을 차감하지 않습니다. 아직 이미지가 생성되지 않았거나 생성에 실패한 컷은 이용 내역을 확인해 처리합니다.</li>
            <li>환불은 현재 앱에서 자동 신청·처리되지 않습니다. 고객센터로 접수하면 주문과 이용 내역을 확인해 처리하는 방식이며, 접수·처리 결과는 이메일로 안내합니다.</li>
          </ul>
        </section>
        <section>
          <h2 className="text-base font-black text-ink">1. 지정한 12컷 완성팩</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li><strong className="text-ink">미제공·미사용:</strong> 위 기산점에 따른 7일 이내에 청약철회를 신청할 수 있습니다. 주문 상태·콘텐츠 제공 개시 여부를 확인한 뒤 원결제 취소로 처리합니다.</li>
            <li><strong className="text-ink">제공이 시작된 경우:</strong> 사전 안내와 별도 동의 후 고화질 생성·워터마크 제거 등 디지털 제공이 시작된 부분은 법령상 청약철회가 제한될 수 있습니다. 단순히 결제됐다는 이유만으로 모든 권리를 배제하지 않습니다.</li>
            <li><strong className="text-ink">부분 미제공·하자:</strong> 12컷 중 분리 가능한 미제공 부분, 생성 실패, 표시·계약 내용과 다른 제공과 그 밖의 법령상 권리는 별도 확인합니다. 미완성 컷의 최초 고화질 완성은 추가 결제 없이 재시도하며 컷당 최대 3회 시도 후에도 실패하면 고객센터에서 재이행 또는 미제공분·전부 환불 가능 여부를 확인합니다.</li>
            <li><strong className="text-ink">부분 환불 기준:</strong> 12컷이라는 이유만으로 1/12로 일률 산정하지 않습니다. 실제로 생성·제공된 컷 수와 범위, 팩 전체에서 차지하는 비중, 계약이 이행되지 않은 정도를 확인해 개별 안내합니다. 제공된 컷이 이미 메신저로 사용되어 원상회복이 어려운 경우에도 미제공분·하자에 대한 법령상 권리는 제한되지 않습니다.</li>
            <li>다른 팩으로의 전용이나 잔액 교환은 제공하지 않습니다. 환불을 위한 팩·권한의 종료 범위는 처리 전에 안내하며 다른 주문으로 취득한 권리는 회수하지 않습니다.</li>
          </ul>
        </section>
        <section>
          <h2 className="text-base font-black text-ink">1-1. 유형별 12컷 완성권</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li><strong className="text-ink">미사용(어느 팩에도 적용하지 않음):</strong> 디지털 콘텐츠 제공이 시작되지 않은 상태이므로 위 기산점에 따른 7일 이내에 청약철회를 신청할 수 있고, 원결제 취소로 전액 환급합니다. 7일이 지났더라도 미사용 완성권의 환불 요청은 주문번호로 고객센터에 접수하면 관련 법령과 결제 내역을 확인해 안내합니다.</li>
            <li><strong className="text-ink">적용 후:</strong> 완성권을 미리보기 팩에 적용하면 그 팩에 대해 위 &lsquo;1. 지정한 12컷 완성팩&rsquo; 기준(제공 개시 후 제한, 미제공·하자 권리 별도)이 그대로 적용됩니다.</li>
            <li><strong className="text-ink">사용 기한:</strong> 결제일로부터 1년이 지나도록 적용하지 않은 완성권은 사용할 수 없습니다. 기한 경과 전 회원에게 불리한 일방 변경은 하지 않으며, 다른 유형·현금으로의 교환이나 양도는 제공하지 않습니다.</li>
          </ul>
        </section>
        <section>
          <h2 className="text-base font-black text-ink">1-2. 이모티학 오리지널 12컷 이모티콘 팩</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li><strong className="text-ink">다운로드 전:</strong> 위 기산점에 따른 7일 이내에 청약철회를 신청할 수 있습니다. 회사는 주문별 첫 다운로드 시각을 기록해 제공 개시 여부를 확인합니다.</li>
            <li><strong className="text-ink">다운로드 후:</strong> 결제 전 별도 동의에 따라 다운로드가 시작된 디지털 콘텐츠는 청약철회가 제한될 수 있습니다. 파일 손상·표시와 다른 제공 등 법령상 권리는 별도이며 재지급 또는 환불로 처리합니다.</li>
          </ul>
        </section>
        <section>
          <h2 className="text-base font-black text-ink">2. 기존 유료 크레딧 (신규 판매 종료)</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li><strong className="text-ink">7일 이내, 전부 미사용:</strong> 해당 주문으로 받은 유료 크레딧과 관련 유료 혜택을 사용하지 않았다면 결제액 전액의 청약철회를 신청할 수 있습니다.</li>
            <li><strong className="text-ink">7일 이내, 일부 사용:</strong> 사용이 시작된 부분은 법령상 제한될 수 있지만, 분리 가능한 미사용 유료 크레딧 부분은 청약철회를 신청할 수 있습니다. 잔여분 금액은 원칙적으로 해당 주문의 실제 결제액 × 미사용 유료 크레딧 ÷ 해당 주문의 유료 크레딧 수로 계산하고 원 미만은 절사합니다. 할인과 함께 제공된 혜택은 주문 조건과 법령을 확인해 안내합니다.</li>
            <li><strong className="text-ink">7일 이후:</strong> 단순 변심 환불 가능 여부는 구매 조건과 관련 법령에 따라 검토합니다. 서비스 오류나 계약과 다른 제공 등 법령상 권리는 별도로 적용됩니다.</li>
            <li>기존 잔액은 일방적으로 소급 소멸시키지 않습니다. 신규 충전 및 신규 가입·무료 월간·초대 크레딧 지급은 종료했습니다.</li>
            <li>무료로 지급된 가입·이벤트 크레딧은 결제한 금액이 없어 현금 환불 대상이 아닙니다. 여러 주문과 무료 크레딧이 섞여 있으면 이용 내역을 확인하고 해당 주문의 미사용분과 산정 내역을 안내합니다.</li>
          </ul>
        </section>
        <section>
          <h2 className="text-base font-black text-ink">3. 기존 유료 플랜 · 마켓 구독 (웹 신규 판매 종료)</h2>
          <p className="mt-3">해당 결제의 유료 혜택을 사용하지 않았다면 위 기산점에 따른 7일 이내에 전액 청약철회를 신청할 수 있습니다. 일부 이용했더라도 법령상 가분적인 미제공 부분은 별도로 확인합니다.</p>
          <p className="mt-2">즉시 해지 요청 시에는 결제한 이용기간을 기준으로 해지 요청 접수일의 다음 날부터 남은 일수를 계산합니다. 환불액은 실제 결제액 × 잔여 일수 ÷ 전체 이용 일수로 산정하고 원 미만은 절사합니다. 예를 들어 30일 중 20일이 남은 9,900원 상품은 6,600원입니다. 즉시 해지와 함께 해당 플랜의 유료 혜택과 미사용 플랜 크레딧은 종료·회수합니다. 다른 주문으로 구매한 크레딧과 무료 크레딧은 별도로 확인합니다. 7일 이내 가분적인 미제공 부분의 법령상 권리는 별도이며 같은 부분을 중복 환불하지 않습니다. 산정 내역과 종료일은 처리 전에 안내합니다.</p>
          <p className="mt-2">현재 앱에는 구독 해지·부분 환불을 직접 처리하는 기능이 없습니다. 고객센터에 요청해 주세요. 앱마켓 결제라면 해당 마켓의 절차도 확인해야 하며, 법령상 권리는 제한되지 않습니다.</p>
        </section>
        <section>
          <h2 className="text-base font-black text-ink">4. 생성 실패 · 결제 오류</h2>
          <ul className="mt-3 list-disc space-y-2 pl-5">
            <li>중복 결제, 지정 팩 미제공, 기존 구매 미지급 또는 회사 측 장애로 결과물을 제공받지 못한 경우 주문번호와 상황을 알려 주세요. 확인 후 결제 취소, 미제공분 환불 또는 크레딧 복구 등 적절한 방법을 안내합니다.</li>
            <li>AI로 기존 컷을 다시 그리다 실패한 경우 차감된 크레딧의 자동 복구를 시도합니다. 복구가 확인되지 않거나 처음 팩을 만드는 중 일부 컷이 실패한 경우에는 고객센터에서 이용 내역을 확인합니다.</li>
            <li>AI 결과는 사진과 다르거나 문구가 부정확할 수 있습니다. 단순한 취향 차이로 이미 제공된 부분의 청약철회가 제한될 수 있으나, 서비스 장애나 표시·계약 내용과 다르게 제공된 경우의 법적 권리는 별도입니다.</li>
          </ul>
        </section>
        <section>
          <h2 className="text-base font-black text-ink">5. 기존 실물 굿즈 주문</h2>
          <p className="mt-3">제작 전 취소를 원하면 가능한 빨리 주문번호와 함께 문의해 주세요. 주문에 따라 개별 제작되는 상품은 제작이 시작된 뒤 관련 법령의 요건을 충족하는 경우 단순 변심 청약철회가 제한될 수 있습니다. 제작 착수 여부와 제한 사유는 개별 확인합니다.</p>
          <p className="mt-2">하자, 오배송 또는 표시·계약 내용과 다르게 제공된 경우에는 수령 후 7일이 지났더라도 법령상 청약철회 권리가 적용될 수 있습니다. 관련 법령상 공급받은 날부터 3개월 이내이면서 해당 사실을 안 날 또는 알 수 있었던 날부터 30일 이내의 청약철회 가능 여부를 확인합니다. 배송비 부담도 사유와 법령에 따라 안내합니다.</p>
        </section>
        <section>
          <h2 className="text-base font-black text-ink">6. 신청 방법과 처리</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5">
            <li><Link href="/support" className="font-bold text-coralink underline">고객센터</Link>{email ? <> 또는 <a href={`mailto:${email}`} className="font-bold text-coralink underline">{email}</a></> : null}로 환불 또는 해지를 요청해 주세요. {email ? null : '현재 환불 접수 연락처를 설정 중입니다.'}</li>
            <li>계정 이메일 또는 닉네임, 주문번호, 구매 상품과 결제일, 요청 사유를 알려 주세요. 장애라면 실패한 팩·컷과 발생 시각도 도움이 됩니다. 비밀번호, 카드번호 전체나 인증번호는 보내지 마세요.</li>
            <li>담당자가 결제·사용 내역과 적용 기준을 확인한 뒤 환불 가능 여부, 계산 내역, 크레딧·혜택 처리 및 진행 방법을 안내합니다. 환불 대상이 아닌 경우에도 이유와 이의 제기 방법을 안내합니다.</li>
            <li>환불은 원칙적으로 결제한 수단으로 처리합니다. 적법한 청약철회의 환급은 접수일부터 3영업일 이내에 진행하며, 지연 시 지연배상금을 더합니다. 카드사·결제사에 실제 표시되기까지 추가 시간이 걸릴 수 있습니다.</li>
          </ol>
          <p className="mt-3">청약철회는 정해진 서식이 없어도 주문번호와 함께 청약철회 의사를 밝히면 접수됩니다. 서면·전자문서로 서식을 원하시면 고객센터에 요청해 주세요. 분쟁이 해결되지 않으면 1372 소비자상담센터 등에 상담을 요청할 수 있습니다.</p>
        </section>
        <section className="border-t border-line pt-5 text-xs">
          <h2 className="font-black text-ink">작성 시 참고한 자료</h2>
          <p className="mt-2">카카오의 정책이 이모티학에 그대로 적용되는 것은 아닙니다.</p>
          <ul className="mt-2 list-disc space-y-1 pl-5">
            <li><a href="https://cs.kakao.com/helps_html/1073209001?locale=ko" target="_blank" rel="noopener noreferrer" className="text-coralink underline">카카오 이모티콘 결제 취소 안내</a></li>
            <li><a href="https://cs.kakao.com/helps_html/1073198521?locale=ko" target="_blank" rel="noopener noreferrer" className="text-coralink underline">카카오 My 구독 웹결제 해지 안내</a></li>
            <li><a href="https://www.law.go.kr/LSW/ftcInfoP.do?ftcSeq=14785" target="_blank" rel="noopener noreferrer" className="text-coralink underline">공정거래위원회 결정문: 가분적 디지털 콘텐츠</a></li>
          </ul>
        </section>
      </div>
    </div>
  );
}
