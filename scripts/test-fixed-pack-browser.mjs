// Local UI regression only. Uses a disposable Redis stub and synthetic image/SDK/provider responses.
// Never point this script at production. See docs/FIXED_PACK_QA.md for isolated server setup.
import assert from 'node:assert/strict';
import { mkdir, copyFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = await import(path.join(root, 'tmp/browser/node_modules/playwright-core/index.mjs'));
const { default: binary } = await import(path.join(root, 'tmp/browser/node_modules/@sparticuz/chromium/build/index.js'));
const base = process.env.BROWSER_BASE_URL || 'http://127.0.0.1:3000';
const storage = process.env.BROWSER_STORAGE_URL || 'http://127.0.0.1:4588';
for (const url of [base, storage]) assert.ok(['localhost', '127.0.0.1'].includes(new URL(url).hostname), 'This test may only use disposable local servers');
const output = path.join(root, 'tmp/fixed-pack-browser'); await mkdir(output, { recursive: true });
// Install a local Korean system fallback for the headless browser; do not alter the page's CSS.
await binary.executablePath();
for (const weight of ['Regular', 'Bold']) await copyFile(path.join(root, `tmp/browser/node_modules/pretendard/dist/public/static/Pretendard-${weight}.otf`), `/tmp/fonts/Pretendard-${weight}.otf`);
const browser = await chromium.launch({ executablePath: await binary.executablePath(), args: binary.args, headless: true, env: { ...process.env, FONTCONFIG_PATH: '/tmp/fonts', LD_LIBRARY_PATH: `/tmp/al2023/lib:${process.env.LD_LIBRARY_PATH || ''}` } });
let checks = 0;
function check(name, condition) { assert.ok(condition, name); checks++; console.log(`  ✓ ${name}`); }
async function command(...args) { const res = await fetch(storage, { method: 'POST', body: JSON.stringify(args) }); assert.equal(res.status, 200); return (await res.json()).result; }
const dbRead = async () => JSON.parse(await command('GET', 'emotime:store'));
// Serialize synthetic provider writes so this UI fixture itself cannot lose a completed frame.
let writeChain = Promise.resolve();
function mutate(fn) { const run = writeChain.then(async () => { const db = await dbRead(); const result = fn(db); await command('SET', 'emotime:store', JSON.stringify(db)); return result; }); writeChain = run.catch(() => {}); return run; }
const now = '2026-11-27T03:00:00.000Z';
const packId = 'pack_browser_review';
const userId = 'guest_browser_fixed_pack';
const png = await sharp(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="360" height="360"><rect x="36" y="36" width="288" height="288" rx="110" fill="#eadcff" stroke="#6e29f5" stroke-width="8"/><circle cx="135" cy="153" r="12" fill="#17102b"/><circle cx="225" cy="153" r="12" fill="#17102b"/><path d="M130 213q50 50 100 0" fill="none" stroke="#17102b" stroke-width="9" stroke-linecap="round"/><text x="180" y="94" text-anchor="middle" font-family="sans-serif" font-size="20" fill="#521fcc">LOCAL UI TEST</text></svg>')).png().toBuffer();
const idFor = (index) => `img_${index.toString(16).padStart(32, '0')}`;
const initialPack = { id: packId, userId, sheetId: 'sheet_browser_review', title: '심사용 테스트 12컷', tone: '2d-cute', subjectKind: 'person', size: 12, renderer: 'ai', textMode: 'baked', status: 'GENERATING', creditsSpent: 0, createdAt: now, characterReferenceImageId: idFor(99), preview: { cuts: 12, sampleCuts: 4, watermark: '이모티학으로 내 얼굴 짤 만들기', model: 'flash' }, frames: Array.from({ length: 12 }, (_, index) => ({ id: `frame_browser_${index}`, packId, index, templateId: 'test', label: `테스트 ${index + 1}`, emotion: 'joy', intensity: 60, line: '안녕하세요', prop: 'none', background: 'transparent', seed: index, readyAt: 0, usageCount: 0, ...(index < 3 ? { imageId: idFor(index) } : {}) })) };
const fixture = Object.fromEntries(['users','accounts','sessions','adminLoginAttempts','consistencyPreparations','faces','sheets','packs','sharedLinks','credits','quotePurchases','orders','contentReports','deletionJobs','playUsage','trialUsage','referrals','waitlist','playPurchases','briefs','events'].map((key) => [key, []]));
Object.assign(fixture, { version: 1, users: [{ id: userId, name: '로컬 심사 테스트', plan: 'FREE', role: 'user', credits: 0, createdAt: now, lastGrantAt: now }], packs: [initialPack], orders: [{ id: 'ord_browser_historical', userId, sku: 'credits-20', title: '기존 크레딧 구매 (보존 예시)', kind: 'credits', amount: 4900, credits: 20, plan: null, status: 'PAID', provider: 'portone', createdAt: now, paidAt: now }] });
await command('SET', 'emotime:store', JSON.stringify(fixture));
const context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'ko-KR', serviceWorkers: 'block' });
const runtimeErrors = []; context.on('page', (page) => page.on('pageerror', (error) => runtimeErrors.push(error.message)));
await context.addCookies([{ name: 'emotime_sid', value: userId, url: base, httpOnly: true, sameSite: 'Lax' }]);
await context.route('**/*', async (route) => { const url = new URL(route.request().url()); if (url.origin !== new URL(base).origin) return route.abort(); return route.continue(); });
await context.route('**/api/images/*', (route) => route.fulfill({ status: 200, contentType: 'image/png', body: png }));
await context.addInitScript(({ packId, photo }) => {
  if (!['http:', 'https:'].includes(window.location.protocol)) return;
  const prefix = 'emotime:photo:v2:';
  sessionStorage.setItem(`${prefix}scope:pack:${packId}`, 'local-photo');
  sessionStorage.setItem(`${prefix}data:local-photo`, photo);
  sessionStorage.setItem(`${prefix}guidance:local-photo`, JSON.stringify({ token: 'a'.repeat(64), createdAt: Date.now(), method: 'basic' }));
  window.__paymentRequests = [];
  window.PortOne = { requestPayment: async (request) => { window.__paymentRequests.push(request); return { paymentId: request.paymentId }; } };
}, { packId, photo: `data:image/png;base64,${png.toString('base64')}` });
let releasePreview;
const previewGate = new Promise((resolve) => { releasePreview = resolve; });
const renderCalls = []; let activeFinal = 0; let maxFinal = 0; let failOne = true;
await context.route('**/api/render', async (route) => {
  const body = route.request().postDataJSON(); renderCalls.push(body.target);
  if (!body.target.finalize) await previewGate;
  else { activeFinal++; maxFinal = Math.max(maxFinal, activeFinal); }
  await new Promise((resolve) => setTimeout(resolve, 30));
  if (body.target.finalize && body.target.frameId === 'frame_browser_3' && failOne) { failOne = false; activeFinal--; return route.fulfill({ status: 503, json: { ok: false, error: { code: 'AI_BUSY', message: '로컬 UI 테스트: 일시 실패 · 추가 결제 없이 재시도' } } }); }
  await mutate((db) => { const pack = db.packs.find((item) => item.id === packId); const frame = pack.frames.find((item) => item.id === body.target.frameId); frame.imageId = idFor(frame.index + (body.target.finalize ? 100 : 0)); if (body.target.finalize) frame.finalizedAt = new Date().toISOString(); if (pack.frames.every((item) => item.finalizedAt)) pack.hiResAt = now; });
  if (body.target.finalize) activeFinal--;
  return route.fulfill({ status: 200, json: { ok: true, imageUrl: `/api/images/${idFor(renderCalls.length + 1000)}` } });
});
let recoverFailOnce = false; const recoverPayloads = [];
await context.route('**/api/checkout/recover', async (route) => {
  const body = route.request().postDataJSON(); recoverPayloads.push(body);
  if (recoverFailOnce) { recoverFailOnce = false; return route.fulfill({ status: 503, json: { ok: false, error: { code: 'PAYMENT_RETRY', message: '로컬 UI 테스트: 승인 조회 일시 실패' } } }); }
  const result = await mutate((db) => { const order = db.orders.find((item) => item.id === body.orderId); assert.ok(order?.consentAt); const alreadyPaid = order.status === 'PAID'; order.status = 'PAID'; order.paidAt = now; db.packs.find((item) => item.id === order.packId).unlockedAt = now; return { ok: true, orderId: order.id, packId: order.packId, kind: 'unlock', credits: 0, alreadyPaid }; });
  return route.fulfill({ status: 200, json: result });
});
const page = await context.newPage(); page.setDefaultTimeout(25000);
async function shot(name, target = page, fullPage = true) { await target.evaluate(() => document.fonts.ready); await target.screenshot({ path: path.join(output, name), fullPage, type: 'jpeg', quality: 78, style: 'nextjs-portal { display: none !important; }' }); }
try {
  await page.goto(`${base}/pricing`); await page.getByRole('heading', { name: /지금 바로 구매/ }).waitFor();
  const pricingText = await page.locator('main').innerText();
  check('pricing shows exactly the three fixed prices without checkout/top-up buttons', ['5,900','6,900','7,900'].every((price) => pricingText.includes(price)) && !await page.getByRole('button', { name: /충전|결제하기/ }).count());
  await shot('01-pricing.jpg');
  await page.goto(`${base}/studio/pack/${packId}`);
  const buy = page.getByRole('button', { name: /미리보기 완료 후 구매/ }); await buy.waitFor();
  check('incomplete four-cut sample cannot start checkout', await buy.isDisabled());
  releasePreview();
  const purchase = page.getByRole('button', { name: '5,900원으로 잠금 해제', exact: true }); await purchase.waitFor(); await purchase.waitFor({ state: 'visible' });
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some((button) => button.textContent.includes('5,900원으로 잠금 해제') && !button.disabled));
  check('fourth sample image enables purchase without refreshing the server page', await purchase.isEnabled());
  check('StrictMode does not duplicate the initial preview request', renderCalls.filter((item) => !item.finalize).length === 1);
  await purchase.click(); await page.waitForURL(/\/checkout\/ord_/);
  const orderId = new URL(page.url()).pathname.split('/').pop();
  const agree = page.getByRole('checkbox'); await agree.waitFor();
  check('digital consent starts unchecked and the payment button is disabled', !await agree.isChecked() && await page.getByRole('button', { name: '5,900원 1회 결제하기' }).isDisabled());
  check('unapproved Naver Pay and Toss Pay cannot be selected', await page.getByRole('radio', { name: /네이버페이/ }).isDisabled() && await page.getByRole('radio', { name: /토스페이/ }).isDisabled());
  await shot('02-checkout.jpg');
  await page.getByLabel('이름', { exact: true }).fill('로컬 테스트');
  await page.getByLabel('이메일', { exact: true }).fill('buyer@local.invalid');
  await page.getByLabel('휴대폰 번호', { exact: true }).fill('01000000000');
  await agree.check(); await page.getByRole('button', { name: '5,900원 1회 결제하기' }).click();
  await page.waitForURL(`**/studio/pack/${packId}`);
  const sdk = (await page.evaluate(() => window.__paymentRequests))[0];
  check('SDK sends server ID, bound CARD, DIGITAL, contact, order binding and mobile redirect', /^em_[a-f0-9]{32}$/.test(sdk.paymentId) && sdk.payMethod === 'CARD' && sdk.productType === 'DIGITAL' && sdk.totalAmount === 5900 && sdk.customData.orderId === orderId && sdk.redirectUrl.includes(`orderId=${orderId}`) && sdk.bypass.inicis_v2.P_RESERVED.includes('noeasypay=Y'));
  await page.getByText('구매한 팩 고화질 완성 11/12', { exact: true }).waitFor();
  check('partial final failure is visible and the full ZIP remains disabled', await page.getByRole('button', { name: /ZIP.*저장|ZIP 다운로드/ }).first().isDisabled() && await page.getByRole('button', { name: '미완료 고화질 컷 다시 확인' }).isVisible());
  check('full-quality batch limits browser concurrency to two', maxFinal <= 2 && renderCalls.filter((item) => item.finalize).length === 12);
  await page.getByRole('button', { name: '미완료 고화질 컷 다시 확인' }).click();
  await page.getByText('구매한 팩 고화질 완성 12/12', { exact: true }).waitFor();
  check('retry requests only the unfinished cut', renderCalls.filter((item) => item.finalize).length === 13);
  await shot('04-final-pack.jpg');
  await page.reload(); await page.getByText('구매한 팩 고화질 완성 12/12', { exact: true }).waitFor();
  check('reload reuses final cuts without another render request', renderCalls.filter((item) => item.finalize).length === 13);
  await mutate((db) => { for (const frame of db.packs.find((item) => item.id === packId).frames) { frame.hiResAt = frame.finalizedAt; delete frame.finalizedAt; } });
  await page.reload(); await page.getByText('구매한 팩 고화질 완성 12/12', { exact: true }).waitFor();
  check('main-era hiResAt cuts remain complete after reload without more generation', renderCalls.filter((item) => item.finalize).length === 13);
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: /ZIP.*저장|ZIP 다운로드/ }).first().click();
  check('completed pack exports a ZIP', (await download).suggestedFilename().endsWith('.zip'));
  await page.goto(`${base}/billing`); await page.getByRole('heading', { name: /구매 내역|결제 내역/ }).first().waitFor(); await shot('03-billing.jpg');
  check('billing preserves past purchases without selling new credits', (await page.locator('main').innerText()).includes('기존 크레딧 구매') && !await page.getByRole('button', { name: /충전하기|Pro 구매/ }).count());
  const mobile = await context.newPage(); await mobile.setViewportSize({ width: 390, height: 844 });
  recoverFailOnce = true;
  await mobile.goto(`${base}/checkout/success?provider=portone&orderId=${orderId}&paymentId=forged&amount=1`);
  await mobile.getByRole('heading', { name: '결제 확인 필요' }).waitFor();
  check('mobile failure keeps a retry path while stripping callback parameters', await mobile.getByRole('button', { name: '승인 결과 다시 확인' }).isVisible() && new URL(mobile.url()).search === '');
  await mobile.reload(); await mobile.getByRole('heading', { name: '결제 완료' }).waitFor();
  check('reload recovers from cached order identity, never callback price/key', Object.keys(recoverPayloads.at(-1)).join(',') === 'orderId' && recoverPayloads.at(-1).orderId === orderId);
  check('mobile result page does not horizontally overflow', await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await shot('05-mobile-recovery.jpg', mobile);
  const twa = await browser.newContext({ userAgent: 'Local Test TWA/com.emotihak.app' }); await twa.addCookies([{ name: 'emotime_sid', value: userId, url: base }]);
  const denied = await twa.request.post(`${base}/api/checkout/prepare`, { data: { orderId, agreeDigital: true } });
  check('TWA direct preparation is rejected at the server', denied.status() === 409); await twa.close();
  const publicPages = ['/', '/pricing', '/shop/original', '/quotes', '/brief', '/support', '/terms', '/refund', '/privacy', '/guide', '/invite', '/waitlist', '/team', '/season'];
  const publicStatuses = [];
  const guideUpdates = { '/': '01-home.jpg', '/quotes': '09-quote-studio.jpg', '/brief': '12-daily-brief.jpg', '/support': '17-support.jpg' };
  for (const pathname of publicPages) {
    const response = await mobile.goto(`${base}${pathname}`); publicStatuses.push(response.status());
    await mobile.locator('main').waitFor();
    assert.equal(await mobile.getByRole('main').count(), 1, `single main landmark: ${pathname}`);
    assert.equal(await mobile.getByRole('button', { name: /충전하기|Pro 구매/ }).count(), 0, pathname);
    if (guideUpdates[pathname]) await shot(guideUpdates[pathname], mobile, false);
  }
  check('13 public/policy pages load with no new credit/Pro sale buttons', publicStatuses.every((status) => status === 200));
  await mobile.goto(`${base}/pricing`);
  check('mobile pricing has no horizontal overflow', await mobile.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  for (const name of Object.values(guideUpdates)) for (const folder of ['public/guide/assets', 'docs/emotihak-guide/assets']) await copyFile(path.join(output, name), path.join(root, folder, name));
  // Preserve the existing-balance UI separately from the fixed-pack checkout.
  const legacyId = 'pack_browser_legacy';
  const legacySheetId = 'sheet_browser_legacy';
  const duoId = 'pack_browser_duo';
  const signature = { headScale: 1, faceWidth: 1, eyeSpacing: 1, eyeSize: 1, eyeShape: 'almond', browWeight: 1, mouthWidth: 1, lipThickness: 1, noseSize: 1, hairStyle: 0, cheek: 0.6, jawline: 'round', glasses: false };
  await mutate((db) => {
    db.users.find((item) => item.id === userId).credits = 12;
    db.faces.push({ id: 'face_browser_legacy', userId, createdAt: now, purgedAt: new Date(Date.now() + 86400000).toISOString(), palette: { skin: '#F6D3B3', skinShade: '#E8BA95', hair: '#332621', shirt: '#5AB8F5', accent: '#FF6B5B' }, signature });
    db.sheets.push({ id: legacySheetId, userId, faceId: 'face_browser_legacy', tone: '2d-cute', mode: 'face', subjectKind: 'person', variants: [{ key: 'A', label: '기본형', seed: 1, signature, imageId: idFor(99) }], chosenKey: 'A', createdAt: now });
    db.packs.push({ ...initialPack, id: legacyId, sheetId: legacySheetId, title: '기존 잔액 테스트 팩', creditsSpent: 12, preview: undefined, frames: initialPack.frames.map((frame) => ({ ...frame, id: `frame_legacy_${frame.index}`, packId: legacyId, imageId: idFor(200 + frame.index) })) });
    db.packs.push({ ...initialPack, id: duoId, format: 'duo-chemi', title: '2인 사진 복원 테스트 팩', unlockedAt: now, frames: initialPack.frames.map((frame) => ({ ...frame, id: `frame_duo_${frame.index}`, packId: duoId, imageId: idFor(300 + frame.index), ...(frame.index < 11 ? { finalizedAt: now } : {}) })) });
  });
  let legacyCreationBody;
  await context.route('**/api/packs', async (route) => {
    const body = route.request().postDataJSON();
    if (body?.sheetId !== legacySheetId) return route.fallback();
    legacyCreationBody = body;
    // Real balance debit/insertion is covered by Node route tests; this mock isolates UI payload/linking.
    return route.fulfill({ status: 200, json: { ok: true, packId: legacyId, size: 12, cost: 12 } });
  });
  await page.goto(`${base}/studio/sheet/${legacySheetId}`);
  const tooLarge = page.getByRole('button', { name: '24컷 만들기 (24크레딧)', exact: true }); await tooLarge.waitFor();
  check('legacy creation disables a size above the existing balance', await tooLarge.isDisabled());
  await page.getByRole('button', { name: /^12컷\s*12크레딧$/ }).click();
  await page.getByRole('button', { name: '12컷 만들기 (12크레딧)', exact: true }).click();
  await page.waitForURL(`**/studio/pack/${legacyId}`);
  check('legacy UI creates a balance-funded 12-cut pack, not a new preview purchase', legacyCreationBody?.size === 12 && legacyCreationBody?.preview !== true);
  check('balance-funded pack exports without a second purchase', await page.getByRole('button', { name: '전체 PNG ZIP 다운로드', exact: true }).isEnabled() && await page.locator('#unlock').count() === 0);

  // Restore both originals after a closed tab; expired server guidance must refresh both tokens.
  const duoRequests = []; const duoPreparations = [];
  await context.route('**/api/face/consistency', async (route) => {
    const body = route.request().postDataJSON(); duoPreparations.push(body);
    assert.equal(body.packId, duoId);
    return route.fulfill({ status: 200, json: { ok: true, prepared: { token: (duoPreparations.length % 16).toString(16).repeat(64), createdAt: Date.now(), method: 'basic' } } });
  });
  await context.route('**/api/render', async (route) => {
    const body = route.request().postDataJSON();
    if (!body.target.frameId?.startsWith('frame_duo_')) return route.fallback();
    duoRequests.push(body);
    if (duoRequests.length === 1) return route.fulfill({ status: 409, json: { ok: false, error: { code: 'CONSISTENCY_REQUIRED', message: '로컬 테스트: 사진 준비 세션이 바뀌었습니다.' } } });
    await mutate((db) => { db.packs.find((item) => item.id === duoId).frames.at(-1).finalizedAt = now; });
    return route.fulfill({ status: 200, json: { ok: true, imageUrl: `/api/images/${idFor(399)}` } });
  });
  page.on('dialog', (dialog) => dialog.accept());
  await page.goto(`${base}/studio/pack/${duoId}`);
  await page.getByLabel('사진 다시 올리기', { exact: true }).waitFor({ state: 'attached' });
  await page.getByLabel('사진 다시 올리기', { exact: true }).setInputFiles({ name: 'original-one.png', mimeType: 'image/png', buffer: png });
  await page.getByLabel('사진 다시 올리기', { exact: true }).waitFor({ state: 'detached' });
  check('duo completion waits for both original photos', duoRequests.length === 0);
  await page.getByLabel('사진 올리기', { exact: true }).setInputFiles({ name: 'original-two.png', mimeType: 'image/png', buffer: png });
  await page.getByText('구매한 팩 고화질 완성 12/12', { exact: true }).waitFor();
  check('duo restore refreshes both guidance tokens and completes only the unfinished cut', duoRequests.length === 2 && duoPreparations.length === 4 && duoRequests.every((body) => body.target.frameId === 'frame_duo_11' && body.target.finalize && body.secondPhoto && body.secondConsistency));
  await page.reload(); await page.getByText('두 번째 사진이 연결되었어요. 2인 구도 컷을 만들 수 있어요.', { exact: true }).waitFor();
  check('completed duo reload restores its second-photo status without another render', duoRequests.length === 2 && duoPreparations.length === 4);
  check('no uncaught client runtime errors', runtimeErrors.length === 0);
  for (const [image, target] of [['01-pricing.jpg','15-pricing.jpg'],['03-billing.jpg','16-pricing-credits.jpg']]) for (const folder of ['public/guide/assets','docs/emotihak-guide/assets']) await copyFile(path.join(output,image),path.join(root,folder,target));
  await mkdir(path.join(root,'docs/pg-review/assets'),{recursive:true});
  for (const name of ['01-pricing.jpg','02-checkout.jpg','03-billing.jpg','04-final-pack.jpg','05-mobile-recovery.jpg']) await copyFile(path.join(output,name),path.join(root,'docs/pg-review/assets',name));
  await writeFile(path.join(output,'result.json'),JSON.stringify({ checks, runtimeErrors, maxFinal, previewRequests: 1, finalRequests: 13, externalApproval: 'mocked', duoRenderRequests: duoRequests.length, duoPreparations: duoPreparations.length, legacyCreation: 'UI payload only; actual debit covered by Node tests', base },null,2));
  console.log(`Fixed-pack browser: ${checks} checks passed. SDK approval, AI and image responses are synthetic; no real payment was attempted.`);
} finally { releasePreview(); if (runtimeErrors.length) console.error('Client runtime errors:', JSON.stringify(runtimeErrors, null, 2)); await browser.close(); }
