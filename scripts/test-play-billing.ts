// 구글 플레이 인앱결제 — 서버 검증·자격 원장 테스트 (tsx)
//  · UA 신호만으로는 유료 자격이 열리지 않는지 (P0-2 회귀 방지)
//  · 검증 설정이 없으면 아무 자격도 만들지 않는지 (fail-closed)
//  · 구글 API 스텁으로 검증 → acknowledge → 자격 기록 → 환불 회수까지
//  · TWA 매니페스트/AndroidManifest 의 Play Billing 설정과 클라이언트 골격 확인
// 실행: npx tsx scripts/test-play-billing.ts
import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { generateKeyPairSync } from 'node:crypto';
import { readFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// 저장소는 import 시점에 환경변수를 읽는다 → 모듈을 동적으로 불러온다.
process.env.STORE_BACKEND = 'file';
process.env.DATA_DIR = process.env.DATA_DIR || path.join(os.tmpdir(), `emotime-play-billing-${Date.now()}`);
delete process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
delete process.env.PLAY_VERIFY_WITH_FIREBASE_SA;
delete process.env.PLAY_API_BASE_URL;
delete process.env.PLAY_TOKEN_URL;

let pass = 0;
let failCount = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) { pass++; console.log(`  ✔ ${name}`); }
  else { failCount++; console.log(`  ✘ ${name} ${extra}`); }
}

const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');

const adminAccess = await import('../src/lib/admin-access');
const playPurchases = await import('../src/lib/play-purchases');
const { withDB } = await import('../src/lib/store');

const uaOnly = { role: 'user' as const, plan: 'FREE' as const, credits: 12, play: true };
const verified = { role: 'user' as const, plan: 'FREE' as const, credits: 12, play: true, playVerified: true };
const web = { role: 'user' as const, plan: 'FREE' as const, credits: 12 };
const admin = { role: 'admin' as const, plan: 'FREE' as const, credits: 12 };

console.log('\n[1] UA 신호만으로는 유료 자격·AI 생성이 열리지 않는다 (P0-2)');
process.env.GENERATION_ADMIN_ONLY = '1';
// 무료 체험(2026-11-18)이 기본 켜짐이라, '닫혀 있을 때'의 차단을 먼저 확인한다.
process.env.TRIAL_FREE_ENABLED = '0';
check('isFullAccess(UA만) = false', adminAccess.isFullAccess(uaOnly) === false);
check('isFullAccess(검증된 구매) = true', adminAccess.isFullAccess(verified) === true);
check('isFullAccess(웹 FREE) = false', adminAccess.isFullAccess(web) === false);
check('canUseAiGeneration(UA만) = false', adminAccess.canUseAiGeneration(uaOnly) === false);
check('canUseAiGeneration(웹 FREE) = false (체험 닫힘)', adminAccess.canUseAiGeneration(web) === false);
check('canUseAiGeneration(검증된 구매) = true', adminAccess.canUseAiGeneration(verified) === true);
check('canUseAiGeneration(관리자) = true', adminAccess.canUseAiGeneration(admin) === true);
// 체험이 열려 있어도 '무제한(full)'이 아니라 '맛보기(trial)'다 — 팩·배치는 여전히 막힌다.
process.env.TRIAL_FREE_ENABLED = '1';
check('aiAccess(UA만) = trial', adminAccess.aiAccess(uaOnly) === 'trial');
check('aiAccess(웹 FREE) = trial', adminAccess.aiAccess(web) === 'trial');
check('isUnlimited(UA만) = false', adminAccess.isUnlimited(uaOnly) === false);
delete process.env.TRIAL_FREE_ENABLED;
check('effectivePlan(UA만) = FREE', adminAccess.effectivePlan(uaOnly) === 'FREE');
check('watermarkFor(UA만) = true', adminAccess.watermarkFor(uaOnly) === true);
check('watermarkFor(검증된 구매) = false', adminAccess.watermarkFor(verified) === false);

console.log('\n[2] 관리자 로그인 기본값은 fail-closed');
delete process.env.ADMIN_LOGIN_ANY_IDENTIFIER;
check('ADMIN_LOGIN_ANY_IDENTIFIER 미설정 = 닉네임만', adminAccess.adminLoginAnyIdentifier() === false);
process.env.ADMIN_LOGIN_ANY_IDENTIFIER = '1';
check('ADMIN_LOGIN_ANY_IDENTIFIER=1 이면 허용', adminAccess.adminLoginAnyIdentifier() === true);
delete process.env.ADMIN_LOGIN_ANY_IDENTIFIER;

console.log('\n[3] 검증 설정이 없으면 아무 자격도 만들지 않는다');
check('playVerificationConfigured() = false', playPurchases.playVerificationConfigured() === false);
let unconfigured: unknown = null;
try {
  await playPurchases.verifyAndRecordPlayPurchase('usr_test', { productId: 'emotihak_credits_20', purchaseToken: 'tok-active' });
} catch (e) { unconfigured = e; }
check(
  '미설정 상태는 503 PLAY_VERIFICATION_UNAVAILABLE',
  (unconfigured as { code?: string; status?: number })?.code === 'PLAY_VERIFICATION_UNAVAILABLE'
    && (unconfigured as { status?: number })?.status === 503,
  JSON.stringify(unconfigured),
);
check('미설정 상태에서 원장이 비어 있음', await withDB((db) => db.playPurchases.length) === 0);

console.log('\n[4] 구글 API 스텁으로 검증 → acknowledge → 자격');
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048, publicKeyEncoding: { type: 'spki', format: 'pem' }, privateKeyEncoding: { type: 'pkcs8', format: 'pem' } });
const acknowledged: string[] = [];
// acknowledge 가 일부러 실패하는 토큰 — 즉시 실패분을 재검증 크론이 재시도하는지 검증한다.
const ackFailures = new Map<string, number>([['tok-unack-retry', 1], ['tok-unack-fail', 99]]);
const server: Server = createServer((req, res) => {
  const url = req.url ?? '';
  if (url === '/token') {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ access_token: 'stub-access-token', expires_in: 3600 }));
    return;
  }
  if (url.includes(':acknowledge')) {
    const flaky = [...ackFailures.keys()].find((token) => url.includes(token));
    if (flaky && (ackFailures.get(flaky) ?? 0) > 0) {
      ackFailures.set(flaky, (ackFailures.get(flaky) ?? 0) - 1);
      res.writeHead(503, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'ack unavailable' }));
      return;
    }
    acknowledged.push(url);
    res.writeHead(204);
    res.end();
    return;
  }
  const inapp = url.match(/purchases\/products\/([^/]+)\/tokens\/([^/:]+)$/);
  const subs = url.match(/purchases\/subscriptionsv2\/tokens\/([^/:]+)$/);
  if (inapp) {
    const token = decodeURIComponent(inapp[2]);
    if (token === 'tok-active') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ purchaseState: 0, acknowledgementState: 0, orderId: 'GPA.1000' }));
      return;
    }
    if (token === 'tok-refunded') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ purchaseState: 1, acknowledgementState: 1, orderId: 'GPA.1001' }));
      return;
    }
    if (token === 'tok-unack-retry' || token === 'tok-unack-fail') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ purchaseState: 0, acknowledgementState: 0, orderId: 'GPA.1002' }));
      return;
    }
    if (token === 'tok-broken') {
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'boom' }));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ error: 'not found' }));
    return;
  }
  if (subs) {
    const token = decodeURIComponent(subs[1]);
    if (token === 'sub-active') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        subscriptionState: 'SUBSCRIPTION_STATE_ACTIVE',
        acknowledgementState: '1',
        latestOrderId: 'GPA.2000',
        lineItems: [{ expiryTime: new Date(Date.now() + 30 * 86_400_000).toISOString() }],
      }));
      return;
    }
    if (token === 'sub-expired') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ subscriptionState: 'SUBSCRIPTION_STATE_EXPIRED', acknowledgementState: '1', lineItems: [] }));
      return;
    }
    const future = new Date(Date.now() + 5 * 86_400_000).toISOString();
    const past = new Date(Date.now() - 86_400_000).toISOString();
    const subsStates: Record<string, { state: string; expiry?: string }> = {
      'sub-canceled-active': { state: 'SUBSCRIPTION_STATE_CANCELED', expiry: future },
      'sub-canceled-expired': { state: 'SUBSCRIPTION_STATE_CANCELED', expiry: past },
      'sub-grace': { state: 'SUBSCRIPTION_STATE_IN_GRACE_PERIOD', expiry: future },
      'sub-onhold': { state: 'SUBSCRIPTION_STATE_ON_HOLD', expiry: future },
      'sub-paused': { state: 'SUBSCRIPTION_STATE_PAUSED', expiry: future },
      'sub-pending': { state: 'SUBSCRIPTION_STATE_PENDING' },
    };
    const stubSub = subsStates[token];
    if (stubSub) {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        subscriptionState: stubSub.state,
        acknowledgementState: '1',
        latestOrderId: 'GPA.2001',
        lineItems: stubSub.expiry ? [{ expiryTime: stubSub.expiry }] : [],
      }));
      return;
    }
    res.writeHead(404);
    res.end('{}');
    return;
  }
  res.writeHead(404);
  res.end('{}');
});
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
const address = server.address();
const port = typeof address === 'object' && address ? address.port : 0;

process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON = JSON.stringify({ client_email: 'play-verify@test.iam.gserviceaccount.com', private_key: privateKey });
process.env.PLAY_TOKEN_URL = `http://127.0.0.1:${port}/token`;
process.env.PLAY_API_BASE_URL = `http://127.0.0.1:${port}/androidpublisher/v3`;
process.env.PLAY_PACKAGE_NAME = 'com.emotihak.app';

check('playVerificationConfigured() = true', playPurchases.playVerificationConfigured() === true);
const record = await playPurchases.verifyAndRecordPlayPurchase('usr_play', { productId: 'emotihak_credits_20', purchaseToken: 'tok-active' });
check('구매 검증 결과 ACTIVE', record.status === 'ACTIVE', record.status);
check('서버가 acknowledge 를 호출함', record.acknowledged === true && acknowledged.length === 1, JSON.stringify(acknowledged));
check('자격이 계정에 기록됨', await playPurchases.hasActivePlayEntitlement('usr_play') === true);
check('다른 계정에는 자격 없음', await playPurchases.hasActivePlayEntitlement('usr_other') === false);
const again = await playPurchases.verifyAndRecordPlayPurchase('usr_play', { productId: 'emotihak_credits_20', purchaseToken: 'tok-active' });
check('재검증해도 기록은 1건(중복 없음)', again.id === record.id && await withDB((db) => db.playPurchases.length) === 1);
check('조회 응답에 구매 토큰이 노출되지 않음', !('purchaseToken' in (await playPurchases.listPlayEntitlements('usr_play'))[0]));

const sub = await playPurchases.verifyAndRecordPlayPurchase('usr_sub', { productId: 'emotihak_plus_monthly', purchaseToken: 'sub-active', kind: 'SUBS' });
check('구독 활성 상태 → ACTIVE + 만료일 기록', sub.status === 'ACTIVE' && !!sub.expiresAt, JSON.stringify(sub));
const expired = await playPurchases.verifyAndRecordPlayPurchase('usr_expired', { productId: 'emotihak_plus_monthly', purchaseToken: 'sub-expired', kind: 'SUBS' });
check('만료 구독은 자격 없음', expired.status === 'REVOKED' && await playPurchases.hasActivePlayEntitlement('usr_expired') === false);

console.log('\n[5] 환불·취소·오류 처리');
const refunded = await playPurchases.verifyAndRecordPlayPurchase('usr_refund', { productId: 'emotihak_credits_20', purchaseToken: 'tok-refunded' });
check('환불된 구매는 REVOKED', refunded.status === 'REVOKED', refunded.status);
check('환불 계정은 자격 없음', await playPurchases.hasActivePlayEntitlement('usr_refund') === false);
let notFound: unknown = null;
try {
  await playPurchases.verifyAndRecordPlayPurchase('usr_missing', { productId: 'emotihak_credits_20', purchaseToken: 'tok-nowhere' });
} catch (e) { notFound = e; }
check('없는 구매는 404 PLAY_PURCHASE_NOT_FOUND', (notFound as { code?: string })?.code === 'PLAY_PURCHASE_NOT_FOUND');
let broken: unknown = null;
try {
  await playPurchases.verifyAndRecordPlayPurchase('usr_broken', { productId: 'emotihak_credits_20', purchaseToken: 'tok-broken' });
} catch (e) { broken = e; }
check('구글 5xx 는 502 PLAY_VERIFICATION_FAILED', (broken as { code?: string; status?: number })?.code === 'PLAY_VERIFICATION_FAILED' && (broken as { status?: number })?.status === 502);

console.log('\n[6] 재검증 크론 (환불 회수)');
await withDB((db) => {
  const record = db.playPurchases.find((item) => item.purchaseToken === 'tok-active');
  if (record) record.status = 'ACTIVE';
});
const revalidated = await playPurchases.revalidatePlayEntitlements();
check('활성 구매는 재검증에서 유지', revalidated.configured === true && revalidated.revoked === 0, JSON.stringify(revalidated));
check('재검증 후에도 자격 유지', await playPurchases.hasActivePlayEntitlement('usr_play') === true);
// 구매가 구글에서 사라진 상황 (스텁은 남은 토큰을 404 로 응답)
await withDB((db) => {
  const record = db.playPurchases.find((item) => item.purchaseToken === 'tok-active');
  if (record) record.purchaseToken = 'tok-gone';
});
const revokedByCron = await playPurchases.revalidatePlayEntitlements();
check('구글에서 사라진 구매는 회수', revokedByCron.revoked >= 1, JSON.stringify(revokedByCron));
check('회수 후 자격 없음', await playPurchases.hasActivePlayEntitlement('usr_play') === false);

console.log('\n[6b] acknowledge 보조 — 즉시 확인이 실패한 건을 크론이 재시도한다');
const unackRetry = await playPurchases.verifyAndRecordPlayPurchase('usr_unack_retry', { productId: 'emotihak_credits_20', purchaseToken: 'tok-unack-retry' });
check('즉시 acknowledge 실패해도 자격 기록은 남음 (ACTIVE·acknowledged=false)', unackRetry.status === 'ACTIVE' && unackRetry.acknowledged === false, JSON.stringify({ status: unackRetry.status, acknowledged: unackRetry.acknowledged }));
const unackFail = await playPurchases.verifyAndRecordPlayPurchase('usr_unack_fail', { productId: 'emotihak_credits_20', purchaseToken: 'tok-unack-fail' });
check('계속 실패하는 건도 기록은 남고 acknowledged=false', unackFail.status === 'ACTIVE' && unackFail.acknowledged === false);
const cronAck = await playPurchases.revalidatePlayEntitlements();
check('크론 재검증이 acknowledge 를 재시도해 성공', await withDB((db) => db.playPurchases.find((item) => item.purchaseToken === 'tok-unack-retry')?.acknowledged === true));
check('여전히 미확인인 건은 unacknowledged 로 집계', cronAck.unacknowledged === 1, JSON.stringify(cronAck));
// 24시간 넘게 미확인인 건은 경보 로그를 남기고 verifiedAt 을 그대로 둔다(다음 크론에서도 먼저 재시도).
const staleBefore = new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString();
await withDB((db) => {
  const record = db.playPurchases.find((item) => item.purchaseToken === 'tok-unack-fail');
  if (record) record.verifiedAt = staleBefore;
});
const cronAckStale = await playPurchases.revalidatePlayEntitlements();
check('24시간 초과 미확인 건도 unacknowledged 로 남음', cronAckStale.unacknowledged === 1, JSON.stringify(cronAckStale));
check('미확인 건의 verifiedAt 은 바꾸지 않는다', await withDB((db) => db.playPurchases.find((item) => item.purchaseToken === 'tok-unack-fail')?.verifiedAt === staleBefore));

console.log('\n[6c] 자격 경계 — CANCELED+만료 전·IN_GRACE 허용, 그 밖 상태는 차단');
const canceledActive = await playPurchases.verifyAndRecordPlayPurchase('usr_canceled', { productId: 'emotihak_plus_monthly', purchaseToken: 'sub-canceled-active', kind: 'SUBS' });
check('해지(CANCELED)됐지만 만료 전 → ACTIVE 자격', canceledActive.status === 'ACTIVE' && await playPurchases.hasActivePlayEntitlement('usr_canceled') === true, JSON.stringify({ status: canceledActive.status, expiresAt: canceledActive.expiresAt }));
const canceledExpired = await playPurchases.verifyAndRecordPlayPurchase('usr_canceled_expired', { productId: 'emotihak_plus_monthly', purchaseToken: 'sub-canceled-expired', kind: 'SUBS' });
check('해지(CANCELED) + 만료 시각 지남 → REVOKED', canceledExpired.status === 'REVOKED' && await playPurchases.hasActivePlayEntitlement('usr_canceled_expired') === false, canceledExpired.status);
const grace = await playPurchases.verifyAndRecordPlayPurchase('usr_grace', { productId: 'emotihak_plus_monthly', purchaseToken: 'sub-grace', kind: 'SUBS' });
check('유예(IN_GRACE_PERIOD) → ACTIVE 자격', grace.status === 'ACTIVE' && await playPurchases.hasActivePlayEntitlement('usr_grace') === true, grace.status);
for (const [token, account] of [['sub-onhold', 'usr_onhold'], ['sub-paused', 'usr_paused'], ['sub-pending', 'usr_pending']] as const) {
  const blocked = await playPurchases.verifyAndRecordPlayPurchase(account, { productId: 'emotihak_plus_monthly', purchaseToken: token, kind: 'SUBS' });
  check(`${token} → REVOKED (자격 없음)`, blocked.status === 'REVOKED' && await playPurchases.hasActivePlayEntitlement(account) === false, blocked.status);
}
const canceledBoundary = playPurchases.interpretPurchase('SUBS', {
  subscriptionState: 'SUBSCRIPTION_STATE_CANCELED',
  lineItems: [{ expiryTime: new Date(Date.now() + 1000).toISOString() }],
}, Date.now() + 2000);
check('CANCELED 는 만료 시각이 지나는 순간 자격이 끝난다 (now 경계)', canceledBoundary.active === false);

console.log('\n[7] 상품 허용 목록');
check('등록 상품 ID 는 허용', playPurchases.isAllowedPlayProduct('emotihak_credits_20') === true);
check('임의 상품 ID 는 거부', playPurchases.isAllowedPlayProduct('hacked_sku') === false);
process.env.PLAY_PRODUCT_IDS = 'custom_sku';
check('운영 환경변수로 상품 목록 교체', playPurchases.isAllowedPlayProduct('custom_sku') === true && playPurchases.isAllowedPlayProduct('emotihak_credits_20') === false);
delete process.env.PLAY_PRODUCT_IDS;

console.log('\n[8] TWA / 웹앱 골격');
const manifest = JSON.parse(read('twa/twa-manifest.json'));
check('twa-manifest 에 playBilling 활성', manifest.features?.playBilling?.enabled === true);
check('playBilling 은 alphaDependencies 필요 → 활성', manifest.alphaDependencies?.enabled === true);
check('알림 위임 활성 (playBilling 전제)', manifest.enableNotifications === true);
check('AndroidManifest 에 BILLING 권한', read('twa/app/src/main/AndroidManifest.xml').includes('com.android.vending.BILLING'));
const billing = read('src/lib/play-billing.ts');
check('Digital Goods API 사용', billing.includes('getDigitalGoodsService') && billing.includes('https://play.google.com/billing'));
check('PaymentRequest 사용', billing.includes('new PaymentRequest('));
check('구매 토큰은 서버로 검증 요청', billing.includes('/api/play/purchases/verify'));
check('클라이언트는 자격을 직접 만들지 않음', !/localStorage|document\.cookie/.test(billing));
const route = read('src/app/api/play/purchases/verify/route.ts');
check('검증 엔드포인트는 로그인 필수', route.includes("isAuthenticated") && route.includes('LOGIN_REQUIRED'));
check('검증 엔드포인트는 미설정 시 503', route.includes('PLAY_VERIFICATION_UNAVAILABLE'));
check('검증 엔드포인트는 상품 허용 목록 검사', route.includes('isAllowedPlayProduct'));
check('GENERATION_ADMIN_ONLY 기본값은 1 (원가 보호 유지)', /GENERATION_ADMIN_ONLY:\s*bindings\.text\("1"\)/.test(read('cloudflare.config.ts')));
const workerEntry = read('worker/index.ts');
check('worker scheduled 에 play-entitlements 크론 등록', workerEntry.includes('for (const job of ["purge", "order-expiry", "play-entitlements"])'));
check('PLAY_BILLING_ENABLED 기본값은 0 유지', /PLAY_BILLING_ENABLED:\s*bindings\.text\("0"\)/.test(read('cloudflare.config.ts')));
check('PLAY_VERIFY_WITH_FIREBASE_SA=1 로 Firebase SA 구매검증 연결', /PLAY_VERIFY_WITH_FIREBASE_SA:\s*bindings\.text\("1"\)/.test(read('cloudflare.config.ts')));
check('TWA 에서 웹 결제 버튼 숨김 (BuyNowButton)', read('src/components/payments/BuyNowButton.tsx').includes('detectTWA') && read('src/components/payments/BuyNowButton.tsx').includes('isTWA'));
check('TWA 에서 웹 결제 버튼 숨김 (CheckoutButton)', read('src/components/payments/CheckoutButton.tsx').includes('detectTWA'));
check('TWA 에서 주문 생성 차단 (checkout 409)', read('src/app/api/checkout/route.ts').includes('IAP_POLICY_RESTRICTED') && read('src/app/api/checkout/prepare/route.ts').includes('IAP_POLICY_RESTRICTED'));

console.log('\n[9] Play 2종 버튼 UI 연결 (TWA + PLAY_BILLING_ENABLED=1 일 때만)');
const panel = read('src/components/payments/PlayBillingPanel.tsx');
check('PlayBillingPanel 은 TWA 에서만 그린다', panel.includes('detectTWA'));
check('PlayBillingPanel 은 enabled(=PLAY_BILLING_ENABLED) 일 때만 노출', panel.includes('if (!inTWA || !enabled) return null;'));
check('PlayBillingPanel 은 기존 Play 2종(Plus·20 이용권) 상수를 쓴다', panel.includes('PLAY_SUBSCRIPTION_PRODUCT_ID') && panel.includes('PLAY_CREDITS_PRODUCT_ID'));
check('PlayBillingPanel 은 이전 구매 복원 버튼을 제공', panel.includes('이전 구매 복원') && panel.includes('/api/play/purchases/verify'));
check('PlayBillingPanel 은 자격을 직접 열지 않음', !/localStorage|document\.cookie/.test(panel));
const pricingPage = read('src/app/pricing/page.tsx');
check('요금제 화면이 서버에서 PLAY_BILLING_ENABLED 를 읽어 패널에 넘김', pricingPage.includes('playBillingEnabled()') && pricingPage.includes('<PlayBillingPanel enabled={playBilling}'));
check('요금제 화면이 BuyNowButton 에 같은 플래그를 넘김', (pricingPage.match(/playBillingEnabled=\{playBilling\}/g) ?? []).length === 2);
const buyNow = read('src/components/payments/BuyNowButton.tsx');
check('BuyNowButton 은 TWA + 플래그 1 이면 안내를 숨기고 패널에 맡김', buyNow.includes('if (playBillingEnabled) return null;'));
check('BuyNowButton 은 TWA + 플래그 0 이면 기존 준비 중 안내 유지', buyNow.includes('인앱결제 상품을 준비 중입니다.'));
check('BuyNowButton 의 비-TWA 분기는 그대로 (웹 결제 흐름 무변경)', buyNow.includes('onClick={() => void go()}') && buyNow.includes('POST'));
check('PlayBillingButton 은 showRestore 옵션을 지원', read('src/components/payments/PlayBillingButton.tsx').includes('showRestore'));
delete process.env.PLAY_BILLING_ENABLED;
check('playBillingEnabled() 기본 = false', playPurchases.playBillingEnabled() === false);
process.env.PLAY_BILLING_ENABLED = '1';
check('playBillingEnabled() 는 "1" 일 때만 true', playPurchases.playBillingEnabled() === true);
process.env.PLAY_BILLING_ENABLED = 'true';
check('playBillingEnabled() 는 "true" 를 거부', playPurchases.playBillingEnabled() === false);
delete process.env.PLAY_BILLING_ENABLED;

server.close();
console.log(`\n결과: ${pass} 통과, ${failCount} 실패`);
process.exit(failCount ? 1 : 0);
