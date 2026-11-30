/** 공개 사업자·고객센터 정보. 운영 환경변수로 변경할 수 있다. */
export const BUSINESS = {
  name: process.env.NEXT_PUBLIC_BUSINESS_NAME || '아모가',
  owner: process.env.NEXT_PUBLIC_BUSINESS_OWNER || '이춘학',
  regNo: process.env.NEXT_PUBLIC_BUSINESS_REG_NO || '212-77-00245',
  // 공개 표시용 도로명 주소 (상세 주소는 노출하지 않는다)
  address: process.env.NEXT_PUBLIC_BUSINESS_ADDRESS || '부산광역시 강서구 명지오션시티2로 71',
  tel: process.env.NEXT_PUBLIC_BUSINESS_TEL || '010-2846-8906',
  email: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || 'support@emotihak.com',
  supportHours: '평일 10:00~18:00 (점심시간 없음) · 주말·공휴일 휴무',
  // 통신판매업 신고번호 (전자상거래법 표시의무 · Play 심사 공통). 실제 신고번호를 기본값으로 노출한다.
  mailOrder: process.env.NEXT_PUBLIC_MAIL_ORDER_NO || '2026-부산강서구-0693',
} as const;
