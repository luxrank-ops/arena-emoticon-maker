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
  hasPaywallEventTracked,
  markPaywallEventTracked,
  paywallEventId,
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
  check('season_view 도 sessionStorage 1회 가드(새로고침·리마운트 재발화 0건) — 같은 결함 보완', tracker.includes("import { hasTrackedOnce, markTrackedOnce } from '@/lib/analytics-once'") && tracker.includes("const parts = [props.locale, props.anchor_pack];") && tracker.includes("if (hasTrackedOnce('season_view', parts)) return;") && tracker.includes("markTrackedOnce('season_view', parts);") && tracker.indexOf("if (hasTrackedOnce('season_view', parts)) return;") < tracker.indexOf("track('season_view', props);") && tracker.indexOf("markTrackedOnce('season_view', parts);") < tracker.indexOf("track('season_view', props);"));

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

  check('free4_complete 속성 = cuts·sku (event_id 없이 기존 모양 유지)', JSON.stringify(free4CompleteEventProps(4, 'pack-unlock-single')) === JSON.stringify({ cuts: 4, sku: 'pack-unlock-single' }));
  check('paywall_view 속성 = sku (event_id 없이 기존 모양 유지)', JSON.stringify(paywallViewEventProps('pack-unlock-pet')) === JSON.stringify({ sku: 'pack-unlock-pet' }));
  check('free4_complete event_id 병기 = cuts·sku·event_id', JSON.stringify(free4CompleteEventProps(4, 'pack-unlock-single', 'ev-1')) === JSON.stringify({ cuts: 4, sku: 'pack-unlock-single', event_id: 'ev-1' }));
  check('paywall_view event_id 병기 = sku·event_id', JSON.stringify(paywallViewEventProps('pack-unlock-pet', 'ev-2')) === JSON.stringify({ sku: 'pack-unlock-pet', event_id: 'ev-2' }));

  check("PAYWALL_SURFACE = 'pack_paywall'", PAYWALL_SURFACE === 'pack_paywall');
  const clicked = checkoutClickProps('pack-unlock-single', 'pack_1', PAYWALL_SURFACE);
  check("paywall_click = 기존 checkout_click + surface:'pack_paywall' · pack '1'", JSON.stringify(clicked) === JSON.stringify({ sku: 'pack-unlock-single', pack: '1', surface: 'pack_paywall' }));
  const plain = checkoutClickProps('pack-unlock-single', undefined, undefined);
  check('surface 없는 기존 클릭은 속성 모양 그대로(surface 키 없음)', JSON.stringify(plain) === JSON.stringify({ sku: 'pack-unlock-single', pack: '0' }) && !('surface' in plain));
  check('packId 만 있으면 pack 1 · surface 없음', JSON.stringify(checkoutClickProps('credit-10', 'pack_2')) === JSON.stringify({ sku: 'credit-10', pack: '1' }));
}

console.log('\n[3-1] GA4 1회 가드 — sessionStorage(팩 id·sku 키) + event_id (새로고침·리마운트 재발화 0건)');
{
  const memoryStorage = () => {
    const map = new Map<string, string>();
    return {
      getItem: (key: string) => (map.has(key) ? map.get(key)! : null),
      setItem: (key: string, value: string) => { map.set(key, value); },
    };
  };
  const storage = memoryStorage();
  const pack = 'pack-1';
  const sku = 'pack-unlock-single';

  check('처음엔 미전송', hasPaywallEventTracked('free4_complete', pack, sku, storage) === false);
  check('처음엔 paywall_view 도 미전송', hasPaywallEventTracked('paywall_view', pack, sku, storage) === false);

  markPaywallEventTracked('free4_complete', pack, sku, storage);
  check('보낸 뒤에는 전송 완료로 기억', hasPaywallEventTracked('free4_complete', pack, sku, storage) === true);
  // 새로고침·리마운트 = ref 초기화 후 같은 sessionStorage 로 다시 확인하는 상황
  check('새로고침·리마운트(같은 팩·sku) → 재발화 차단', hasPaywallEventTracked('free4_complete', pack, sku, storage) === true);
  check('paywall_view 는 별도 이벤트 키라 영향 없음', hasPaywallEventTracked('paywall_view', pack, sku, storage) === false);
  markPaywallEventTracked('paywall_view', pack, sku, storage);
  check('paywall_view 1회 후에도 세션 동안 유지', hasPaywallEventTracked('paywall_view', pack, sku, storage) === true);

  check('서로 다른 팩 ID 는 정상 발화(미전송)', hasPaywallEventTracked('free4_complete', 'pack-2', sku, storage) === false);
  check('서로 다른 SKU 는 정상 발화(미전송)', hasPaywallEventTracked('paywall_view', pack, 'pack-unlock-pet', storage) === false);
  markPaywallEventTracked('free4_complete', 'pack-2', sku, storage);
  check('다른 팩을 보낸 뒤에도 pack-1 이력은 그대로', hasPaywallEventTracked('free4_complete', pack, sku, storage) === true && hasPaywallEventTracked('free4_complete', 'pack-2', sku, storage) === true);

  const id1 = paywallEventId('free4_complete', pack, sku, storage);
  const id2 = paywallEventId('free4_complete', pack, sku, storage);
  const idOtherPack = paywallEventId('free4_complete', 'pack-2', sku, storage);
  const idOtherEvent = paywallEventId('paywall_view', pack, sku, storage);
  check('event_id 접두 = 이벤트:팩:sku', id1.startsWith('free4_complete:pack-1:pack-unlock-single:'));
  check('같은 탭 세션·같은 팩은 event_id 가 같다(새로고침 후에도 동일)', id1 === id2 && id1.length > 30);
  check('다른 팩·다른 이벤트는 event_id 가 다르다', id1 !== idOtherPack && id1 !== idOtherEvent);

  // sessionStorage 가 막힌 환경(접근 시 예외) — 크래시 없이 동작해야 한다
  const throwing = {
    getItem: (_key: string): string | null => { throw new Error('storage blocked'); },
    setItem: (_key: string, _value: string): void => { throw new Error('storage blocked'); },
  };
  let crashed = false;
  try {
    const before = hasPaywallEventTracked('paywall_view', pack, sku, throwing);
    markPaywallEventTracked('paywall_view', pack, sku, throwing);
    const eventId = paywallEventId('paywall_view', pack, sku, throwing);
    check('저장소 차단 시 미전송으로 간주(크래시 없음)', before === false);
    check('저장소 차단 시에도 event_id 문자열을 돌려준다', typeof eventId === 'string' && eventId.startsWith('paywall_view:pack-1:pack-unlock-single:'));
  } catch {
    crashed = true;
  }
  check('sessionStorage 예외 시 크래시 없음', crashed === false);

  let nullCrashed = false;
  try {
    check('저장소 없음(null) → 미전송', hasPaywallEventTracked('free4_complete', pack, sku, null) === false);
    markPaywallEventTracked('free4_complete', pack, sku, null);
    check('저장소 없음(null) → event_id 는 여전히 문자열', paywallEventId('free4_complete', pack, sku, null).startsWith('free4_complete:pack-1:pack-unlock-single:'));
  } catch {
    nullCrashed = true;
  }
  check('저장소 null 도 크래시 없음', nullCrashed === false);

  const once = await import('../src/lib/analytics-once');
  check('analytics-once 키 접두 = emotihak:tracked:v1:', once.trackedOnceKey('paywall_view', ['p', 's']) === 'emotihak:tracked:v1:paywall_view:p:s');
  check('analytics-once — 서버(브라우저 없음)에서는 저장소 null → 미전송', once.hasTrackedOnce('scope', ['a']) === false);
  const empty = memoryStorage();
  check('attemptIdOnce — 같은 저장소에서 동일 id(재시도해도 event_id 안정)', once.attemptIdOnce('paywall', ['p', 's'], empty) === once.attemptIdOnce('paywall', ['p', 's'], empty));
  check('attemptIdOnce — 다른 대상은 다른 id', once.attemptIdOnce('paywall', ['p', 's'], empty) !== once.attemptIdOnce('paywall', ['p2', 's'], empty));
}

console.log('\n[4] paywall 3종 발화 배선 — PackViewer · CheckoutButton');
{
  const viewer = read('src/components/studio/PackViewer.tsx');
  check("PackViewer 가 기존 track() 를 쓴다", viewer.includes("import { track } from '@/lib/analytics'"));
  check('순수 판정·속성 헬퍼를 import', viewer.includes("from '@/lib/paywall-analytics'") && viewer.includes('shouldTrackFree4Complete') && viewer.includes('shouldTrackPaywallView') && viewer.includes('free4CompleteEventProps') && viewer.includes('paywallViewEventProps') && viewer.includes('PAYWALL_SURFACE'));
  check("free4_complete — 조건 헬퍼로 1회 · ref + sessionStorage(팩 id·sku) 가드", viewer.includes('shouldTrackFree4Complete({ previewLocked, previewReady, previewTotal, alreadyTracked })') && viewer.includes("hasPaywallEventTracked('free4_complete', packId, unlockSku)") && viewer.includes("markPaywallEventTracked('free4_complete', packId, unlockSku)") && viewer.includes("track('free4_complete', free4CompleteEventProps(previewTotal, unlockSku, paywallEventId('free4_complete', packId, unlockSku)))"));
  check("paywall_view — 잠금 상태에서 sku 로 1회 · ref + sessionStorage 가드", viewer.includes('shouldTrackPaywallView({ locked, alreadyTracked })') && viewer.includes("hasPaywallEventTracked('paywall_view', packId, unlockSku)") && viewer.includes("markPaywallEventTracked('paywall_view', packId, unlockSku)") && viewer.includes("track('paywall_view', paywallViewEventProps(unlockSku, paywallEventId('paywall_view', packId, unlockSku)))"));
  check('1회 키에 쓰는 packId = initialPack.id', viewer.includes('const packId = initialPack.id;'));
  const freeRefAt = viewer.indexOf('free4CompleteTrackedRef.current = true;');
  const freeMarkAt = viewer.indexOf("markPaywallEventTracked('free4_complete'");
  const freeTrackAt = viewer.indexOf("track('free4_complete'");
  const pwRefAt = viewer.indexOf('paywallViewTrackedRef.current = true;');
  const pwMarkAt = viewer.indexOf("markPaywallEventTracked('paywall_view'");
  const pwTrackAt = viewer.indexOf("track('paywall_view'");
  check('1회 마커(ref·sessionStorage)를 track 보다 먼저 세운다(free4·paywall 둘 다)', freeRefAt >= 0 && freeMarkAt > freeRefAt && freeTrackAt > freeMarkAt && pwRefAt >= 0 && pwMarkAt > pwRefAt && pwTrackAt > pwMarkAt);
  check('가드 확인(sessionStorage)이 ref 다음·track 앞에 온다', viewer.indexOf("hasPaywallEventTracked('free4_complete', packId, unlockSku)") > viewer.indexOf('const alreadyTracked = free4CompleteTrackedRef.current') && viewer.indexOf("hasPaywallEventTracked('free4_complete', packId, unlockSku)") < freeTrackAt && viewer.indexOf("hasPaywallEventTracked('paywall_view', packId, unlockSku)") > viewer.indexOf('const alreadyTracked = paywallViewTrackedRef.current') && viewer.indexOf("hasPaywallEventTracked('paywall_view', packId, unlockSku)") < pwTrackAt);
  check('effect 의존성에 packId 포함', viewer.includes('[packId, previewLocked, previewReady, previewTotal, unlockSku]') && viewer.includes('[packId, locked, unlockSku]'));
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
