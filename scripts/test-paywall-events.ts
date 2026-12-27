// ─────────────────────────────────────────────────────────────
// 전환 퍼널 계측 — paywall 3종(free4_complete · paywall_view · checkout_click+surface:'pack_paywall')
//                   + season_view (뮤즈1 1146 안)
//  · 기존 analytics.ts 의 track() 한 번으로 PostHog + GA4 에 동시 전송한다(새 헬퍼·이름 매핑 없음).
//  · 화면(PackViewer·CheckoutButton·SeasonPageViewTracker)은 순수 판정 함수를 쓰고,
//    이 스크립트가 판정 로직(동작)과 화면 배선(정적)을 함께 검사한다.
// 실행: npx tsx scripts/test-paywall-events.ts
// ─────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';

let passed = 0;
let failed = 0;
function check(name: string, condition: boolean, extra = '') {
  if (condition) { passed++; console.log(`  ✔ ${name}`); }
  else { failed++; console.log(`  ✘ ${name} ${extra}`); }
}

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');
const GA4_NAME = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;

const paywall = await import('../src/lib/paywall-analytics');
const {
  PAYWALL_SURFACE,
  checkoutClickProps,
  free4CompleteEventProps,
  paywallViewEventProps,
  shouldTrackFree4Complete,
  shouldTrackPaywallView,
} = paywall;
const seasonAnalytics = await import('../src/lib/season-analytics');
const { seasonAnchorPackFromHash, seasonViewEventProps } = seasonAnalytics;
const { seasonViews } = await import('../src/lib/season');

console.log('\n[1] season_view 속성 — 뮤즈1 1146 안 (surface·pack_count·open_count·stages·anchor_pack·locale)');
{
  const entries = (at: string) => seasonViews(at).map((v) => ({ id: v.pack.id, stage: v.stage }));
  const views = entries('2026-12-20T09:00:00+09:00');
  const props = seasonViewEventProps(views, 'ko', '');
  check('surface = season_page', props.surface === 'season_page');
  check('pack_count = 노출 팩 수(3)', props.pack_count === 3, JSON.stringify(props));
  check('open_count = 오픈 중 팩 수(12/20: 크리스마스만 오픈→1)', props.open_count === 1, JSON.stringify(props));
  check('stages = 팩별 단계 콤마 결합(open,teasing,upcoming)', props.stages === 'open,teasing,upcoming', props.stages);
  check('해시 없으면 anchor_pack = none', props.anchor_pack === 'none');
  check('locale 그대로 실림', props.locale === 'ko');

  const later = seasonViewEventProps(entries('2026-12-27T12:00:00+09:00'), 'en', '#newyear');
  check('12/27: 크리스마스·새해 오픈 → open_count 2, stages open,open,upcoming', later.open_count === 2 && later.stages === 'open,open,upcoming', JSON.stringify(later));
  check('해시 #newyear → anchor_pack newyear · locale en', later.anchor_pack === 'newyear' && later.locale === 'en');
  check('속성은 6개 화이트리스트만(개인정보 없음)', Object.keys(props).sort().join(',') === 'anchor_pack,locale,open_count,pack_count,stages,surface');
  check('값은 전부 스칼라(문자열·숫자)', Object.values(props).every((v) => typeof v === 'string' || typeof v === 'number'));

  check('해시 #christmas → christmas', seasonAnchorPackFromHash('#christmas', ['christmas', 'newyear', 'lunar']) === 'christmas');
  check('해시에 없는 팩 id → none', seasonAnchorPackFromHash('#halloween', ['christmas', 'newyear', 'lunar']) === 'none');
  check('빈 해시 → none', seasonAnchorPackFromHash('', ['christmas']) === 'none' && seasonAnchorPackFromHash('#', ['christmas']) === 'none');
  check('URL 인코딩 해시(#%63hristmas)도 풀어서 판정', seasonAnchorPackFromHash('#%63hristmas', ['christmas']) === 'christmas');
  check('팩이 하나도 없으면 none', seasonAnchorPackFromHash('#christmas', []) === 'none');
  check('계산 함수는 순수(같은 입력 → 같은 출력)', JSON.stringify(seasonViewEventProps(views, 'ko', '#lunar')) === JSON.stringify(seasonViewEventProps(views, 'ko', '#lunar')));
  check('closed 팩은 open_count 에 세지 않는다(1/7 이후 크리스마스 closed)', seasonViewEventProps(entries('2027-01-25T09:00:00+09:00'), 'ko', '').open_count === 1);
}

console.log('\n[2] season_view 발화 배선 — /season 마운트 1회 · 화면도 같은 계산 함수를 쓴다(이중 로직 방지)');
{
  const tracker = read('src/components/season/SeasonPageViewTracker.tsx');
  check("클라이언트 컴포넌트('use client')", tracker.includes("'use client'") || tracker.includes('"use client"'));
  check("analytics.ts 의 기존 track() 사용", tracker.includes("import { track } from '@/lib/analytics'") && tracker.includes("track('season_view'"));
  check('속성 계산은 seasonViewEventProps 한 곳에 맡긴다(화면에서 속성을 따로 조립하지 않음)', tracker.includes("import { seasonViewEventProps, type SeasonViewEntry } from '@/lib/season-analytics'") && tracker.includes('const props = seasonViewEventProps(views, locale, window.location.hash);') && tracker.includes('track(\'season_view\', props);') && !tracker.includes('pack_count:'));
  check("surface: 'season_page' 는 계산 함수가 채운다", seasonViewEventProps([], 'ko').surface === 'season_page');
  const refAt = tracker.indexOf('useRef(false)');
  const guardAt = tracker.indexOf('if (sentRef.current) return;');
  const setAt = tracker.indexOf('sentRef.current = true;');
  const trackAt = tracker.indexOf('seasonViewEventProps(views, locale, window.location.hash)');
  check('ref 가드 — track 보다 먼저 1회 마커를 세운다(StrictMode·리렌더 중복 방지)', refAt >= 0 && guardAt > refAt && setAt > guardAt && trackAt > setAt);

  const page = read('src/app/season/page.tsx');
  check('/season 페이지가 SeasonPageViewTracker 를 렌더', page.includes("import { SeasonPageViewTracker } from '@/components/season/SeasonPageViewTracker'") && page.includes('<SeasonPageViewTracker'));
  check('서버가 최소 정보(id·stage)만 넘긴다', page.includes('views={views.map((view) => ({ id: view.pack.id, stage: view.stage }))}') && page.includes('locale={locale}'));
  check('open_count 기준(openNow)과 계산 함수의 기준이 같은 stage === open', page.includes("const openNow = views.filter((view) => view.stage === 'open');") && seasonViewEventProps([{ id: 'a', stage: 'open' }, { id: 'b', stage: 'teasing' }], 'ko').open_count === 1);
  check('서버 컴포넌트에서 직접 track() 을 부르지 않는다', !page.includes('track('));
}

console.log('\n[3] paywall 3종 — 판정 로직(1회 가드 · 잠금 상태 조건)');
{
  const base = { previewLocked: true, previewReady: 4, previewTotal: 4, alreadyTracked: false };
  check('무료 4컷이 다 그려지면 free4_complete 1회', shouldTrackFree4Complete(base) === true);
  check('3/4 컷이면 아직 안 보낸다', shouldTrackFree4Complete({ ...base, previewReady: 3 }) === false);
  check('이미 보냈으면 다시 보내지 않는다(1회 가드)', shouldTrackFree4Complete({ ...base, alreadyTracked: true }) === false);
  check('잠금이 풀린 팩(유료)은 free4_complete 아님', shouldTrackFree4Complete({ ...base, previewLocked: false }) === false);
  check('previewTotal 0 인 비정상 상태는 막는다', shouldTrackFree4Complete({ previewLocked: true, previewReady: 0, previewTotal: 0, alreadyTracked: false }) === false);

  check('잠금 블록이 렌더되면 paywall_view 1회', shouldTrackPaywallView({ locked: true, alreadyTracked: false }) === true);
  check('이미 보냈으면 paywall_view 중복 0', shouldTrackPaywallView({ locked: true, alreadyTracked: true }) === false);
  check('잠금이 풀리면 paywall_view 없음', shouldTrackPaywallView({ locked: false, alreadyTracked: false }) === false);

  check('free4_complete 속성 = cuts·sku', JSON.stringify(free4CompleteEventProps(4, 'pack-unlock-single')) === JSON.stringify({ cuts: 4, sku: 'pack-unlock-single' }));
  check('paywall_view 속성 = sku', JSON.stringify(paywallViewEventProps('pack-unlock-pet')) === JSON.stringify({ sku: 'pack-unlock-pet' }));

  check("PAYWALL_SURFACE = 'pack_paywall'", PAYWALL_SURFACE === 'pack_paywall');
  const clicked = checkoutClickProps('pack-unlock-single', 'pack_1', PAYWALL_SURFACE);
  check("paywall_click = 기존 checkout_click + surface:'pack_paywall' · pack '1'", JSON.stringify(clicked) === JSON.stringify({ sku: 'pack-unlock-single', pack: '1', surface: 'pack_paywall' }));
  const plain = checkoutClickProps('pack-unlock-single', undefined, undefined);
  check('surface 없는 기존 클릭은 속성 모양 그대로(surface 키 없음)', JSON.stringify(plain) === JSON.stringify({ sku: 'pack-unlock-single', pack: '0' }) && !('surface' in plain));
  check('packId 만 있으면 pack 1 · surface 없음', JSON.stringify(checkoutClickProps('credit-10', 'pack_2')) === JSON.stringify({ sku: 'credit-10', pack: '1' }));
}

console.log('\n[4] paywall 3종 발화 배선 — PackViewer · CheckoutButton');
{
  const viewer = read('src/components/studio/PackViewer.tsx');
  check("PackViewer 가 기존 track() 를 쓴다", viewer.includes("import { track } from '@/lib/analytics'"));
  check('순수 판정·속성 헬퍼를 import', viewer.includes("from '@/lib/paywall-analytics'") && viewer.includes('shouldTrackFree4Complete') && viewer.includes('shouldTrackPaywallView') && viewer.includes('free4CompleteEventProps') && viewer.includes('paywallViewEventProps') && viewer.includes('PAYWALL_SURFACE'));
  check("free4_complete — previewLocked && previewReady >= previewTotal 조건 헬퍼로 1회", viewer.includes('shouldTrackFree4Complete({ previewLocked, previewReady, previewTotal, alreadyTracked: free4CompleteTrackedRef.current })') && viewer.includes("track('free4_complete', free4CompleteEventProps(previewTotal, unlockSku))"));
  check("paywall_view — 잠금 상태에서 sku 로 1회", viewer.includes('shouldTrackPaywallView({ locked, alreadyTracked: paywallViewTrackedRef.current })') && viewer.includes("track('paywall_view', paywallViewEventProps(unlockSku))"));
  const freeRefAt = viewer.indexOf('free4CompleteTrackedRef.current = true;');
  const freeTrackAt = viewer.indexOf("track('free4_complete'");
  const pwRefAt = viewer.indexOf('paywallViewTrackedRef.current = true;');
  const pwTrackAt = viewer.indexOf("track('paywall_view'");
  check('1회 마커를 track 보다 먼저 세운다(free4·paywall 둘 다)', freeRefAt >= 0 && freeTrackAt > freeRefAt && pwRefAt >= 0 && pwTrackAt > pwRefAt);
  check('새 이벤트 이름 paywall_click 을 따로 만들지 않는다(기존 checkout_click 재사용)', !viewer.includes("track('paywall_click'"));
  const unlockStart = viewer.indexOf('id="unlock"');
  const unlockEnd = viewer.indexOf('</section>', unlockStart);
  const unlockBlock = unlockStart >= 0 && unlockEnd > unlockStart ? viewer.slice(unlockStart, unlockEnd) : '';
  check('잠금 블록(#unlock) 안 CheckoutButton 에 surface={PAYWALL_SURFACE}', unlockBlock.includes('<CheckoutButton') && unlockBlock.includes('surface={PAYWALL_SURFACE}') && unlockBlock.includes('sku={unlockSku}'));
  check('잠금 해제 SKU 는 paywall_view 와 결제 버튼이 같은 값', viewer.includes("const unlockSku = exportState?.unlockSku ?? 'pack-unlock-single';"));

  const button = read('src/components/payments/CheckoutButton.tsx');
  check('CheckoutButton 에 surface prop 추가', button.includes('surface,') && button.includes('surface?: string;'));
  check("checkout_click 은 checkoutClickProps(sku, packId, surface) 로 전송", button.includes("track('checkout_click', checkoutClickProps(sku, packId, surface))"));
  check("표면 지정이 없으면 예전과 같은 checkout_click({ sku, pack })", button.includes("import { checkoutClickProps } from '@/lib/paywall-analytics'"));
}

console.log('\n[5] GA4 이벤트 이름·헬퍼 재사용 (analytics.ts 무변경 확인)');
{
  const analytics = read('src/lib/analytics.ts');
  check('track() 가 PostHog + GA4 공통 전송 헬퍼', analytics.includes('export function track(event: string, props: Props = {})') && analytics.includes('sendPosthog(event, safe)') && analytics.includes('sendGa4(event, safe)'));
  check('새 이벤트 3종은 GA4 이름 매핑 없이 원래 이름으로 통과(화이트리스트 불필요)', !analytics.includes('free4_complete') && !analytics.includes('paywall_view') && !analytics.includes('season_view'));
  check('checkout_click 은 GA4 매핑 이름 없음(그대로 checkout_click)', !/checkout_click\s*:/.test(analytics.match(/const GA4_EVENT_NAMES[\s\S]*?\};/)?.[0] ?? ''));
  for (const name of ['free4_complete', 'paywall_view', 'season_view']) {
    check(`GA4 규칙(40자·영숫자/밑줄) 부합: ${name}`, GA4_NAME.test(name) && name.length <= 40);
  }
  check('paywall_click 은 이벤트 이름이 아니라 checkout_click 의 surface 값으로 전달', PAYWALL_SURFACE === 'pack_paywall');
}

console.log(`\n결과: ${passed} passed / ${failed} failed`);
assert.ok(failed === 0, 'paywall/season view analytics tests failed');
process.exit(failed ? 1 : 0);
