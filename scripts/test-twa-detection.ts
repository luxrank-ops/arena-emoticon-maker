// TWA(플레이 앱) 판별 OR 신호 회귀 테스트 (tsx)
//  · Chrome TWA 는 UA 에 `TWA/` 를 넣지 않는다 → UA 외 신호(referrer·?src=play·쿠키)로 판별
//  · 일반 모바일 Chrome 은 반드시 false (오탐 금지)
//  · display-mode: standalone 단독은 판별하지 않는다(홈 화면 PWA 오탐 방지)
//  · 미들웨어·라우트·컴포넌트가 같은 판별을 쓰는지 정적 확인
// 실행: npx tsx scripts/test-twa-detection.ts
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  PLAY_APP_PACKAGE,
  PLAY_COOKIE,
  PLAY_HEADER,
  clientSignalsAreTWA,
  cookieFlagIsTWA,
  detectTWA,
  isTWA,
  referrerIsTWA,
  relatedAppIsTWA,
  reqIsTWA,
  searchIsTWA,
  uaIsTWA,
} from '../src/lib/twa';

let pass = 0;
let failCount = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) { pass++; console.log(`  ✔ ${name}`); }
  else { failCount++; console.log(`  ✘ ${name} ${extra}`); }
}
const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');

const MOBILE_CHROME =
  'Mozilla/5.0 (Linux; Android 14; SM-S928N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const TWA_UA = `${MOBILE_CHROME} TWA/1.0`;
const APP_REFERRER = `android-app://${PLAY_APP_PACKAGE}`;

console.log('\n[1] UA 신호');
check('UA 에 TWA/ 토큰이 있으면 true', uaIsTWA(TWA_UA) === true);
check('일반 모바일 Chrome UA 는 false', uaIsTWA(MOBILE_CHROME) === false);
check('빈 UA 는 false', uaIsTWA('') === false);

console.log('\n[2] referrer 신호');
check('android-app://com.emotihak.app → true', referrerIsTWA(APP_REFERRER) === true);
check('android-app://com.emotihak.app/ → true', referrerIsTWA(`${APP_REFERRER}/`) === true);
check('https://emotihak.com/ → false', referrerIsTWA('https://emotihak.com/') === false);
check('비슷한 다른 패키지(com.emotihak.app.evil) → false', referrerIsTWA('android-app://com.emotihak.app.evil') === false);
check('다른 패키지(android-app://com.other.app) → false', referrerIsTWA('android-app://com.other.app') === false);
check('빈 referrer → false', referrerIsTWA('') === false);

console.log('\n[3] ?src=play 신호');
check('?src=play → true', searchIsTWA('?src=play') === true);
check('?src=play&utm=x → true', searchIsTWA('?src=play&utm=x') === true);
check('?src=web → false', searchIsTWA('?src=web') === false);
check('?foo=1 → false', searchIsTWA('?foo=1') === false);
check('빈 쿼리 → false', searchIsTWA('') === false);

console.log('\n[4] emotime_play=1 쿠키 신호');
check('emotime_play=1 → true', cookieFlagIsTWA(`${PLAY_COOKIE}=1`) === true);
check('다른 쿠키 사이의 emotime_play=1 → true', cookieFlagIsTWA(`a=b; ${PLAY_COOKIE}=1; c=d`) === true);
check('emotime_play=0 → false', cookieFlagIsTWA(`${PLAY_COOKIE}=0`) === false);
check('관련 없는 쿠키 → false', cookieFlagIsTWA('emotime_sid=abc') === false);
check('빈 쿠키 → false', cookieFlagIsTWA('') === false);

console.log('\n[5] 서버 reqIsTWA — 신호별 단독(OR)과 일반 모바일 Chrome');
const makeReq = (url: string, headers: Record<string, string> = {}) => new Request(url, { headers });
check('UA 만(TWA/) → true', reqIsTWA(makeReq('https://emotihak.com/pricing', { 'user-agent': TWA_UA })) === true);
check('referrer 만 → true', reqIsTWA(makeReq('https://emotihak.com/pricing', { referer: APP_REFERRER })) === true);
check('?src=play 만 → true', reqIsTWA(makeReq('https://emotihak.com/pricing?src=play')) === true);
check('쿠키만(emotime_play=1) → true', reqIsTWA(makeReq('https://emotihak.com/pricing', { cookie: `emotime_sid=x; ${PLAY_COOKIE}=1` })) === true);
check(`${PLAY_HEADER}: 1 헤더만 → true`, reqIsTWA(makeReq('https://emotihak.com/pricing', { [PLAY_HEADER]: '1' })) === true);
check('일반 모바일 Chrome(UA·referer https·쿠키 없음) → false',
  reqIsTWA(makeReq('https://emotihak.com/pricing', { 'user-agent': MOBILE_CHROME, referer: 'https://emotihak.com/' })) === false);
check('emotime_play=0 쿠키는 신호가 아니다 → false',
  reqIsTWA(makeReq('https://emotihak.com/pricing', { 'user-agent': MOBILE_CHROME, cookie: `${PLAY_COOKIE}=0` })) === false);
check('다른 앱 referrer 는 신호가 아니다 → false',
  reqIsTWA(makeReq('https://emotihak.com/pricing', { 'user-agent': MOBILE_CHROME, referer: 'android-app://com.other.app' })) === false);

console.log('\n[6] 클라이언트 신호(순수 함수) — 신호별 단독과 일반 Chrome');
const base = { ua: MOBILE_CHROME, referrer: 'https://emotihak.com/', search: '', storedFlag: false, cookieFlag: false };
check('UA 만 → true', clientSignalsAreTWA({ ...base, ua: TWA_UA }) === true);
check('referrer 만 → true', clientSignalsAreTWA({ ...base, referrer: APP_REFERRER }) === true);
check('?src=play 만 → true', clientSignalsAreTWA({ ...base, search: '?src=play' }) === true);
check('쿠키만 → true', clientSignalsAreTWA({ ...base, cookieFlag: true }) === true);
check('sessionStorage 만 → true', clientSignalsAreTWA({ ...base, storedFlag: true }) === true);
check('일반 모바일 Chrome(모든 신호 없음) → false', clientSignalsAreTWA(base) === false);
check('standalone 신호는 clientSignalsAreTWA 입력에 없다(PWA 오탐 제외)', !/standalone/i.test(clientSignalsAreTWA.toString()));

console.log('\n[7] 보조 신호 — getInstalledRelatedApps 매칭');
check('id 가 com.emotihak.app → true', relatedAppIsTWA([{ id: PLAY_APP_PACKAGE }]) === true);
check('play URL 에 패키지 id → true', relatedAppIsTWA([{ url: `https://play.google.com/store/apps/details?id=${PLAY_APP_PACKAGE}` }]) === true);
check('다른 앱 → false', relatedAppIsTWA([{ id: 'com.other.app' }]) === false);
check('빈 목록 → false', relatedAppIsTWA([]) === false);
check('null → false', relatedAppIsTWA(null) === false);

console.log('\n[8] 서버 렌더(Node)에서는 클라이언트 판별이 false');
check('isTWA() in Node = false', isTWA() === false);
check('detectTWA() in Node = false', (await detectTWA()) === false);

console.log('\n[9] 코드 배선 — 같은 OR 판별을 쓰는지 정적 확인');
const twa = read('src/lib/twa.ts');
check('twa.ts 에 referrer·src=play·쿠키·relatedApps 판별이 있다',
  twa.includes('android-app://') && twa.includes('URLSearchParams') && twa.includes(PLAY_COOKIE) && twa.includes('getInstalledRelatedApps'));
check('클라이언트 판별 성공 시 sessionStorage + 쿠키 저장', twa.includes('sessionStorage.setItem') && twa.includes('Path=/; SameSite=Lax'));
check('쿠키는 HTTPS 에서만 Secure', twa.includes("location.protocol === 'https:'") && twa.includes('; Secure'));
check('display-mode standalone 단독은 판별에 쓰지 않는다(보조에서만 standalone 확인)',
  twa.includes('if (!isStandaloneDisplay()) return false;') && !/display-mode:\s*standalone/.test(twa.replace(/\/\/.*$/gm, '').split('export function isStandaloneDisplay')[0]));
const middleware = read('src/middleware.ts');
check('middleware 가 reqIsTWA 를 쓴다', middleware.includes('reqIsTWA(req)') && !middleware.includes('uaIsTWA'));
check('middleware 가 TWA 일 때 x-emotihak-play: 1 세팅', middleware.includes('requestHeaders.set(PLAY_HEADER, \'1\')'));
check('middleware 가 TWA 신호 진입 시 emotime_play=1 응답 쿠키 세팅(Path·SameSite=Lax·Secure)',
  middleware.includes('res.cookies.set(PLAY_COOKIE, \'1\'') && middleware.includes("sameSite: 'lax'") && middleware.includes('secure: isSecureRequest(req)'));
const checkoutRoute = read('src/app/api/checkout/route.ts');
const prepareRoute = read('src/app/api/checkout/prepare/route.ts');
check('checkout 라우트가 reqIsTWA 로 409', checkoutRoute.includes('reqIsTWA(req)') && checkoutRoute.includes('IAP_POLICY_RESTRICTED') && !checkoutRoute.includes('uaIsTWA'));
check('checkout/prepare 라우트가 reqIsTWA 로 409', prepareRoute.includes('reqIsTWA(req)') && prepareRoute.includes('IAP_POLICY_RESTRICTED') && !prepareRoute.includes('uaIsTWA'));
for (const file of [
  'src/components/payments/BuyNowButton.tsx',
  'src/components/payments/CheckoutButton.tsx',
  'src/components/payments/PayPanel.tsx',
  'src/components/payments/PlayBillingPanel.tsx',
]) {
  const src = read(file);
  check(`${path.basename(file)} 가 detectTWA(비동기 확정 포함)를 쓴다`, src.includes('detectTWA'));
}
const manifest = JSON.parse(read('public/manifest.webmanifest'));
check('웹 매니페스트에 related_applications(com.emotihak.app) 선언',
  Array.isArray(manifest.related_applications) && manifest.related_applications.some((app: { platform?: string; id?: string }) => app.platform === 'play' && app.id === PLAY_APP_PACKAGE));
check('prefer_related_applications 로 웹 설치를 대체하지 않는다', manifest.prefer_related_applications !== true);
const doc = read('docs/PLAY-BILLING.md');
check('PLAY-BILLING §2-6 이 OR 신호·쿠키를 설명한다', doc.includes('src=play') && doc.includes(PLAY_COOKIE) && doc.includes('getInstalledRelatedApps'));
check('PLAY-BILLING 에 "TWA UA 를 409" 단일 신호 문구가 남아 있지 않다', !doc.includes('TWA UA 를 409'));

console.log(`\n결과: ${pass} 통과, ${failCount} 실패`);
process.exit(failCount ? 1 : 0);
