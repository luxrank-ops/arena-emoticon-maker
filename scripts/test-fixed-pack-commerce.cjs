// Isolated route/library regression tests. No dev endpoints, real payment keys, AI calls, or external network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const Module = require('node:module');
const ts = require('typescript');

process.env.NODE_ENV = 'development';
process.env.STORE_BACKEND = 'file';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'fixed-pack-commerce-'));
process.env.PAYMENT_PROVIDER = 'portone';
process.env.PORTONE_STORE_ID = 'store-unit';
process.env.PORTONE_CHANNEL_KEY = 'channel-key-unit';
process.env.PORTONE_API_SECRET = 'unit-secret-not-real';
process.env.RATE_LIMIT_DISABLED = '1';
process.env.GENERATION_ADMIN_ONLY = '1';
process.env.TRIAL_FREE_ENABLED = '1';
process.env.DEMO_MODE = '0';
delete process.env.PORTONE_APPROVED_EASY_PAY_PROVIDERS;
delete process.env.PAYMENT_CHECKOUT_DISABLED;
for (const name of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY', 'FIRESTORE_EMULATOR_HOST', 'STORE_KV']) delete process.env[name];

const root = path.join(__dirname, '..');
const cache = new Map();
const originalLoad = Module._load;
const originalFetch = global.fetch;
const cookies = new Map();
const mocks = new Map();
let currentUserId = 'buyer';
let store;
let aiCalls = 0;
let aiFailure = false;
const qualities = [];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jfk0AAAAASUVORK5CYII=', 'base64');
class RenderError extends Error { constructor(code, message) { super(message); this.code = code; } }
mocks.set('@/lib/observability', { captureError: async () => {} });
mocks.set('@/lib/analytics-server', { captureServer: async () => {} });
mocks.set('@/lib/session', {
  getCurrentUser: async () => ({ ...await store.withDB((db) => db.users.find((u) => u.id === currentUserId)), isAuthenticated: true, playVerified: false }),
  sessionIdFromCookies: async () => currentUserId,
  ADMIN_USER_ID: 'account_admin', AUTH_COOKIE: 'emotime_auth',
});
mocks.set('@/lib/ai/gemini-render', { RenderError, renderWithGemini: async (input) => {
  aiCalls++; qualities.push(input.quality);
  await new Promise((resolve) => setTimeout(resolve, 20));
  if (aiFailure) throw new RenderError('AI_BUSY', 'Unit-test simulated AI failure');
  return png;
} });

function loadTs(filename) {
  const file = path.resolve(filename);
  if (cache.has(file)) return cache.get(file).exports;
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const mod = new Module(file, module); mod.filename = file; mod.paths = module.paths;
  cache.set(file, mod); mod._compile(js, file); return mod.exports;
}
Module._load = function(request, parent, isMain) {
  if (mocks.has(request)) return mocks.get(request);
  if (request === 'next/headers') return { cookies: async () => ({ get: (name) => cookies.has(name) ? { value: cookies.get(name) } : undefined }), headers: async () => new Headers() };
  if (request.startsWith('@/')) return loadTs(path.join(root, 'src', `${request.slice(2)}.ts`));
  if (request.startsWith('.') && parent?.filename?.startsWith(path.join(root, 'src'))) {
    const target = path.resolve(path.dirname(parent.filename), `${request.replace(/\.js$/, '')}.ts`);
    if (fs.existsSync(target)) return loadTs(target);
  }
  return originalLoad.call(this, request, parent, isMain);
};
const payments = new Map();
const requests = [];
global.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  requests.push({ url: url.toString(), method: init.method ?? 'GET', body: init.body, headers: init.headers });
  if (url.hostname === 'api.portone.io') {
    assert.equal(init.headers.Authorization, 'PortOne unit-secret-not-real');
    assert.equal(url.searchParams.get('storeId'), 'store-unit');
    const response = payments.get(decodeURIComponent(url.pathname.split('/').pop()));
    if (!response) return Response.json({ code: 'NOT_FOUND' }, { status: 404 });
    await new Promise((resolve) => setTimeout(resolve, 10));
    return Response.json(response);
  }
  if (url.hostname === 'api.tosspayments.com') {
    const paymentKey = decodeURIComponent(url.pathname.split('/').pop());
    const payment = payments.get(paymentKey);
    return Response.json(payment || { code: 'NOT_FOUND' }, { status: payment ? 200 : 404 });
  }
  throw new Error(`Unexpected external request blocked by test: ${url.hostname}`);
};
let checks = 0;
function check(name, condition) { assert.ok(condition, name); checks++; console.log(`  ✓ ${name}`); }
const route = (name) => loadTs(path.join(root, 'src/app/api', name, 'route.ts'));
async function call(name, body, headers = {}) {
  const response = await route(name).POST(new Request(`http://unit.local/api/${name}`, { method: 'POST', headers: { host: 'unit.local', 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
  return { status: response.status, data: await response.json() };
}
(async () => {
  store = loadTs(path.join(root, 'src/lib/store.ts'));
  const pricing = loadTs(path.join(root, 'src/lib/pricing.ts'));
  const images = loadTs(path.join(root, 'src/lib/images.ts'));
  const methods = loadTs(path.join(root, 'src/lib/payment-methods.ts'));
  const now = new Date().toISOString();
  await store.withDB((db) => {
    for (const [id, credits, role] of [['buyer', 17, 'user'], ['other', 0, 'user'], ['account_admin', 0, 'admin']]) db.users.push({ id, name: id, credits, plan: 'FREE', role, createdAt: now, lastGrantAt: now });
  });
  let nextPack = 0;
  const ref = images.newImageId(); await images.saveImage(ref, 'buyer', png);
  async function pack(overrides = {}) {
    const id = `pack_test_${++nextPack}`;
    const item = { id, userId: 'buyer', sheetId: `sheet_${id}`, subjectKind: 'person', renderer: 'ai', characterReferenceImageId: ref, tone: '2d-cute', title: 'Test 12-cut pack', size: 12, status: 'READY', creditsSpent: 0, createdAt: now, preview: { cuts: 12, watermark: 'test' }, frames: Array.from({ length: 12 }, (_, i) => ({ id: `frame_${id}_${i}`, packId: id, index: i, emotion: 'joy', intensity: 60, templateId: 'test', label: `cut ${i}`, line: 'hello', prop: 'none', background: 'transparent', seed: i, readyAt: 0, usageCount: 0, imageId: images.newImageId() })), ...overrides };
    await store.withDB((db) => { db.packs.push(item); });
    return item;
  }
  async function order(p = null, method = 'CARD') {
    p ??= await pack();
    const sku = pricing.unlockSkuForPack(p.format, p.subjectKind);
    const response = await call('checkout', { sku, packId: p.id, amount: 1, credits: 999, plan: 'STUDIO' });
    assert.equal(response.status, 200, JSON.stringify(response));
    return { ...response.data.order, method };
  }
  async function prepare(o, method = o.method ?? 'CARD') {
    const response = await call('checkout/prepare', { orderId: o.id, agreeDigital: true, paymentMethod: method });
    assert.equal(response.status, 200, JSON.stringify(response));
    o.paymentKey = response.data.paymentId; o.method = method;
    return response.data;
  }
  function approved(o, overrides = {}) {
    payments.set(o.paymentKey, { id: o.paymentKey, status: 'PAID', amount: { total: o.amount }, currency: 'KRW', storeId: 'store-unit', customData: JSON.stringify({ orderId: o.id }), channel: { key: 'channel-key-unit', type: 'LIVE' }, method: o.method === 'CARD' ? { type: 'PaymentMethodCard' } : { type: 'PaymentMethodEasyPay', provider: o.method }, ...overrides });
  }
  const confirm = (o, extras = {}) => call('checkout/confirm', { orderId: o.id, paymentKey: o.paymentKey, amount: o.amount, ...extras });
  const paid = async (o) => store.withDB((db) => db.orders.find((item) => item.id === o.id)?.status === 'PAID');

  if (process.argv.includes('--suspended')) {
    const existing = await order(); await prepare(existing); approved(existing);
    process.env.PAYMENT_CHECKOUT_DISABLED = '1';
    check('suspended: new order denied', (await call('checkout', { sku: existing.sku, packId: existing.packId })).status === 503);
    check('suspended: preparation denied', (await call('checkout/prepare', { orderId: existing.id, agreeDigital: true })).status === 503);
    check('suspended: previously approved order recovers once', (await call('checkout/recover', { orderId: existing.id })).status === 200 && (await call('checkout/recover', { orderId: existing.id })).data.alreadyPaid);
    console.log(`Checkout suspension: ${checks} checks passed with isolated provider responses.`); return;
  }

  console.log('\nFixed-pack commerce: actual route handlers with isolated payment/AI responses');
  check('only three zero-credit fixed SKUs can be sold', pricing.visibleSkus().length === 3 && pricing.visibleSkus().every((sku) => sku.kind === 'unlock' && sku.credits === 0 && sku.plan === null));
  check('free signup/monthly grant amount is zero', pricing.PLANS.FREE.credits === 0);
  for (const sku of ['credits-20', 'credits-60', 'credits-theme-9900', 'credits-theme-14900', 'credits-theme-22000', 'plan-creator-monthly', 'plan-plus-monthly', '__proto__']) {
    check(`direct new sale rejected: ${sku}`, (await call('checkout', { sku })).status === 400);
  }
  check('missing pack rejected', (await call('checkout', { sku: 'pack-unlock-single' })).status === 422);
  for (const [name, overrides] of [['24 cuts', { size: 24 }], ['not a preview', { preview: undefined }], ['wrong owner', { userId: 'other' }], ['unlocked', { unlockedAt: now }]]) {
    const p = await pack(overrides); check(`sale rejects ${name}`, (await call('checkout', { sku: 'pack-unlock-single', packId: p.id })).status !== 200);
  }
  const incomplete = await pack(); await store.withDB((db) => { delete db.packs.find((p) => p.id === incomplete.id).frames[0].imageId; });
  check('sale rejects incomplete preview images', (await call('checkout', { sku: 'pack-unlock-single', packId: incomplete.id })).status === 422);
  const pet = await pack({ subjectKind: 'pet' });
  check('pet cannot buy the cheaper person SKU', (await call('checkout', { sku: 'pack-unlock-single', packId: pet.id })).status === 422);
  check('pet and duo use server prices', (await order(pet)).amount === 6900 && (await order(await pack({ format: 'duo-chemi' }))).amount === 7900);
  const fourPack = await pack({ preview: { cuts: 12, sampleCuts: 4, watermark: 'test' } });
  await store.withDB((db) => { for (const frame of db.packs.find((item) => item.id === fourPack.id).frames) if (frame.index >= 3) delete frame.imageId; });
  check('new four-cut sample cannot be purchased before its fourth cut', (await call('checkout', { sku: 'pack-unlock-single', packId: fourPack.id })).status === 422);
  await store.withDB((db) => { db.packs.find((item) => item.id === fourPack.id).frames[3].imageId = images.newImageId(); });
  const fourOrder = await order(fourPack);
  check('completed four-cut sample sells the specified 12-cut output with eight cuts still unrendered', fourOrder.amount === 5900 && await store.withDB((db) => db.packs.find((item) => item.id === fourPack.id).frames.filter((frame) => frame.imageId).length === 4));
  const oldIncomplete = await pack();
  await store.withDB((db) => { delete db.packs.find((item) => item.id === oldIncomplete.id).frames[7].imageId; });
  check('old unmarked twelve-cut previews still require all twelve preview images', (await call('checkout', { sku: 'pack-unlock-single', packId: oldIncomplete.id })).status === 422);
  const malformedSample = await pack({ preview: { cuts: 12, sampleCuts: 3, watermark: 'test' } });
  check('a malformed sample count cannot weaken the fixed product contract', (await call('checkout', { sku: 'pack-unlock-single', packId: malformedSample.id })).status === 422);
  const malformedIndex = await pack();
  await store.withDB((db) => { db.packs.find((item) => item.id === malformedIndex.id).frames[11].index = 0; });
  check('duplicate cut indices cannot satisfy sample readiness', (await call('checkout', { sku: 'pack-unlock-single', packId: malformedIndex.id })).status === 422);
  const o = await order();
  check('server ignores posted price/balance/plan', o.amount === 5900 && o.credits === 0 && o.plan === null && o.checkoutVersion === 2);
  check('duplicate order creation returns same pending order', (await call('checkout', { sku: o.sku, packId: o.packId })).data.order.id === o.id);
  check('TWA cannot create or prepare web digital purchases', (await call('checkout', { sku: o.sku, packId: o.packId }, { 'user-agent': 'Unit TWA/com.emotihak.app' })).status === 409 && (await call('checkout/prepare', { orderId: o.id, agreeDigital: true }, { 'user-agent': 'Unit TWA/com.emotihak.app' })).status === 409);
  check('cross-origin creation rejected', (await call('checkout', { sku: o.sku, packId: o.packId }, { origin: 'https://other.local' })).status === 403);
  check('unchecked consent rejected', (await call('checkout/prepare', { orderId: o.id, agreeDigital: false })).status === 422);
  check('unapproved easy pay rejected at prepare', (await call('checkout/prepare', { orderId: o.id, agreeDigital: true, paymentMethod: 'NAVERPAY' })).status === 422);
  const prepared = await prepare(o);
  check('payment identifier server-bound, ASCII and under 40 characters', /^em_[a-f0-9]{32}$/.test(prepared.paymentId) && prepared.paymentId.length <= 40 && (await prepare(o)).paymentId === prepared.paymentId);
  const consent = await store.withDB((db) => db.orders.find((row) => row.id === o.id));
  check('versioned consent snapshot names this pack, 12 cuts and price', consent.consentVersion === methods.DIGITAL_CONSENT_VERSION && consent.consentAt && consent.consentSnapshot.packId === o.packId && consent.consentSnapshot.cuts === 12 && consent.consentSnapshot.amount === 5900);
  check('prepare never exposes payment secret', !JSON.stringify(prepared).includes('unit-secret'));
  check('not yet approved never fulfills', (await call('checkout/recover', { orderId: o.id })).status === 503 && !await paid(o));
  check('forged client payment ID rejected', (await confirm(o, { paymentKey: 'attacker-payment' })).status === 409);
  check('client amount mismatch rejected', (await confirm(o, { amount: o.amount + 1 })).status === 409);
  currentUserId = 'other'; check('other owner cannot confirm/recover', (await confirm(o)).status === 404 && (await call('checkout/recover', { orderId: o.id })).status === 404); currentUserId = 'buyer';
  for (const [name, overrides] of [
    ['unpaid status', { status: 'READY' }], ['amount', { amount: { total: 1 } }], ['currency', { currency: 'USD' }], ['store', { storeId: 'other-store' }],
    ['channel', { channel: { key: 'other-channel', type: 'LIVE' } }], ['order binding', { customData: JSON.stringify({ orderId: 'other-order' }) }], ['malformed metadata', { customData: '{broken' }], ['method', { method: { type: 'PaymentMethodEasyPay', provider: 'NAVERPAY' } }],
  ]) { approved(o, overrides); check(`server rejects mismatched ${name}`, (await confirm(o)).status === 409 && !await paid(o)); }
  approved(o);
  const simultaneous = await Promise.all([confirm(o), confirm(o)]);
  check('simultaneous confirmation unlocks exactly once', simultaneous.every((r) => r.status === 200) && simultaneous.filter((r) => r.data.alreadyPaid).length === 1);
  check('pack approval never grants or deducts credits', simultaneous.every((r) => r.data.credits === 17) && await store.withDB((db) => db.credits.length === 0));
  check('recovery returns the target pack', (await call('checkout/recover', { orderId: o.id })).data.packId === o.packId);
  const reused = await order(); await prepare(reused);
  check('another order cannot reuse a paid identifier', (await confirm(reused, { paymentKey: o.paymentKey })).status === 409);

  process.env.PORTONE_APPROVED_EASY_PAY_PROVIDERS = 'NAVERPAY,TOSSPAY';
  check('unknown method is not activated by configuration', methods.approvedPaymentMethods('INVALID,NAVERPAY').join(',') === 'CARD,NAVERPAY');
  for (const method of ['NAVERPAY', 'TOSSPAY']) {
    const easy = await order(null, method); await prepare(easy, method); approved(easy);
    check(`approved ${method} uses matching verified provider`, (await confirm(easy)).status === 200);
  }
  check('new orders cannot select an unlisted method', (await call('checkout/prepare', { orderId: reused.id, agreeDigital: true, paymentMethod: 'KAKAOPAY' })).status === 422);
  check('an already-bound method cannot be swapped', (await call('checkout/prepare', { orderId: reused.id, agreeDigital: true, paymentMethod: 'TOSSPAY' })).status === 409);

  const legacy = { id: 'ord_legacy_credit_order', userId: 'buyer', kind: 'credits', sku: 'credits-20', title: 'Existing credit purchase', amount: 4900, credits: 20, plan: null, provider: 'portone', status: 'PENDING', consentAt: now, paymentKey: 'legacycredits-approved', createdAt: now };
  await store.withDB((db) => { db.orders.push(legacy); });
  check('retired order cannot open a new payment window', (await call('checkout/prepare', { orderId: legacy.id, agreeDigital: true })).data.error.code === 'PRODUCT_RETIRED');
  approved({ ...legacy, method: 'CARD' });
  check('already-approved legacy balance is still recoverable', (await call('checkout/recover', { orderId: legacy.id })).data.credits === 37);
  check('legacy recovery remains idempotent', (await call('checkout/recover', { orderId: legacy.id })).data.alreadyPaid === true && await store.withDB((db) => db.credits.filter((row) => row.refId === legacy.id).length === 1));

  const suspended = await order(); await prepare(suspended); approved(suspended);
  process.env.PAYMENT_CHECKOUT_DISABLED = '1';
  check('emergency switch stops creation and preparation', (await call('checkout', { sku: suspended.sku, packId: suspended.packId })).status === 503 && (await call('checkout/prepare', { orderId: suspended.id, agreeDigital: true })).status === 503);
  check('suspension does not prevent approved-order recovery', (await call('checkout/recover', { orderId: suspended.id })).status === 200);
  delete process.env.PAYMENT_CHECKOUT_DISABLED;

  const adminOrder = await order(); await prepare(adminOrder); approved(adminOrder);
  check('non-admin cannot recover another owner via admin API', (await call('admin/payments/recover', { orderId: adminOrder.id })).status === 403);
  currentUserId = 'account_admin';
  check('admin recovery is origin-protected', (await call('admin/payments/recover', { orderId: adminOrder.id }, { origin: 'https://other.local' })).status === 403);
  check('admin uses the same verified one-time fulfillment path', (await call('admin/payments/recover', { orderId: adminOrder.id })).data.packId === adminOrder.packId);
  currentUserId = 'buyer';

  process.env.PAYMENT_PROVIDER = 'toss'; process.env.NEXT_PUBLIC_TOSS_CLIENT_KEY = 'test_ck_unit'; process.env.TOSS_SECRET_KEY = 'test_sk_unit';
  const oldToss = { ...legacy, id: 'ord_legacy_toss_order', provider: 'toss', paymentKey: 'legacy-toss', status: 'PENDING' };
  payments.set('legacy-toss', { paymentKey: 'legacy-toss', orderId: oldToss.id, totalAmount: oldToss.amount, status: 'DONE', method: '카드' });
  await store.withDB((db) => { db.orders.push(oldToss); });
  const beforeLookup = requests.length;
  check('legacy Toss recovery succeeds by lookup only', (await call('checkout/recover', { orderId: oldToss.id })).status === 200 && requests.slice(beforeLookup).every((r) => r.method === 'GET'));
  process.env.PAYMENT_PROVIDER = 'portone';

  const photo = `data:image/png;base64,${png.toString('base64')}`;
  const token = 'a'.repeat(64);
  await store.withDB((db) => db.consistencyPreparations.push({ tokenHash: crypto.createHash('sha256').update(token).digest('hex'), userId: 'buyer', photoHash: crypto.createHash('sha256').update(photo).digest('hex'), subjectKind: 'person', features: ['test'], expiresAt: Date.now() + 3600000 }));
  process.env.TRIAL_FREE_ENABLED = '0'; // Paid fulfillment must not depend on free trial availability or its exhausted counters.
  const boughtPack = await store.withDB((db) => db.packs.find((p) => p.id === o.packId));
  const renderBody = (frame, extra = {}) => ({ photo, consistency: { token, createdAt: Date.now() }, target: { kind: 'frame', frameId: frame.id, finalize: true, ...extra } });
  check('force+finalize free-redraw bypass rejected', (await call('render', renderBody(boughtPack.frames[0], { force: true }))).status === 422);
  const locked = await pack();
  check('unpaid pack cannot use finalize', (await call('render', renderBody(locked.frames[0]))).status === 403);
  const rendered = await Promise.all([call('render', renderBody(boughtPack.frames[0])), call('render', renderBody(boughtPack.frames[0]))]);
  check('paid initial completion works with trial closed; concurrent render leases prevent double AI calls', rendered.some((r) => r.status === 200) && aiCalls === 1 && qualities[0] === 'final');
  check('retry of completed cut returns cached final image', (await call('render', renderBody(boughtPack.frames[0]))).status === 200 && aiCalls === 1);
  check('one completed cut does not mark whole pack completed', !await store.withDB((db) => db.packs.find((p) => p.id === o.packId).hiResAt));
  aiFailure = true;
  for (let attempt = 0; attempt < 3; attempt++) assert.equal((await call('render', renderBody(boughtPack.frames[1]))).status, 503);
  const failedCalls = aiCalls;
  check('failed cut bounded to 3 attempts then support without another charge', (await call('render', renderBody(boughtPack.frames[1]))).data.error.code === 'FINAL_RENDER_SUPPORT' && aiCalls === failedCalls);
  aiFailure = false;
  // Simulate a recorded support-authorized retry after the synthetic outage.
  await store.withDB((db) => { db.packs.find((p) => p.id === o.packId).frames[1].finalRenderAttempts = 0; });
  for (const frame of boughtPack.frames.slice(1)) assert.equal((await call('render', renderBody(frame))).status, 200);
  check('only all 12 successful high-quality cuts mark pack complete', !!await store.withDB((db) => db.packs.find((p) => p.id === o.packId).hiResAt));

  const beforeFour = aiCalls;
  const lockedFifth = await call('render', renderBody(fourPack.frames[4], { finalize: false, force: true }));
  check('direct fifth-cut/force requests cannot bypass an unpaid four-cut sample', lockedFifth.data.error?.code === 'PREVIEW_CUT_LOCKED' && aiCalls === beforeFour);
  await prepare(fourOrder); approved(fourOrder); assert.equal((await confirm(fourOrder)).status, 200);
  check('purchased four-cut preview completes an unseen twelfth cut with trials closed', (await call('render', renderBody(fourPack.frames[11]))).status === 200 && aiCalls === beforeFour + 1);
  await store.withDB((db) => { const frame = db.packs.find((item) => item.id === fourPack.id).frames[11]; frame.hiResAt = frame.finalizedAt; delete frame.finalizedAt; });
  check('main-era per-frame hiResAt is cached without another paid render', (await call('render', renderBody(fourPack.frames[11]))).status === 200 && aiCalls === beforeFour + 1);
  const packLibrary = loadTs(path.join(root, 'src/lib/packs.ts'));
  check('a purchased FREE account gets watermark-free output', !(await packLibrary.getPackView('buyer', o.packId)).watermark);
  const credits = loadTs(path.join(root, 'src/lib/credits.ts'));
  const legacyPack = await pack({ preview: undefined, creditsSpent: 12 });
  check('an existing balance-funded pack never asks for a second purchase', packLibrary.packExportState(legacyPack, { role: 'user', plan: 'FREE', credits: 0 }).unlocked);
  const beforeRedraw = await store.withDB((db) => db.users.find((user) => user.id === 'buyer').credits);
  check('legacy redraw uses exactly one existing credit with trial closed', (await call('render', renderBody(legacyPack.frames[0], { finalize: false, force: true }))).status === 200 && (await store.withDB((db) => db.users.find((user) => user.id === 'buyer').credits)) === beforeRedraw - 1);
  aiFailure = true;
  await call('render', renderBody(legacyPack.frames[0], { finalize: false, force: true }));
  aiFailure = false;
  check('failed legacy redraw refunds the same deduction without a new grant', (await store.withDB((db) => db.users.find((user) => user.id === 'buyer').credits)) === beforeRedraw - 1);
  await store.withDB((db) => { db.users.find((user) => user.id === 'buyer').credits = 0; });
  const beforeEmpty = aiCalls;
  check('empty legacy balance cannot invoke a charged redraw', (await call('render', renderBody(legacyPack.frames[0], { finalize: false, force: true }))).status === 402 && aiCalls === beforeEmpty);
  await store.withDB((db) => { db.users.find((user) => user.id === 'buyer').credits = beforeRedraw - 1; });

  // Storage failures must never report delivery or call AI before a durable reservation.
  const atomic = store.withPaymentDB;
  const failurePack = await pack({ unlockedAt: now });
  let atomicCalls = 0;
  store.withPaymentDB = (fn) => { atomicCalls++; return Promise.reject(new store.StoreBusyError()); };
  const callsBeforeFailure = aiCalls;
  check('reservation failure fails closed before an AI call', (await call('render', renderBody(failurePack.frames[0]))).status === 503 && aiCalls === callsBeforeFailure);
  atomicCalls = 0;
  store.withPaymentDB = (fn) => (++atomicCalls === 2 ? Promise.reject(new store.StoreBusyError()) : atomic(fn));
  check('failed result persistence never returns a false success', (await call('render', renderBody(failurePack.frames[0]))).status === 503 && !await store.withDB((db) => db.packs.find((item) => item.id === failurePack.id).frames[0].finalizedAt));
  store.withPaymentDB = atomic;
  check('failed persistence clears its lease and preserves the previous preview', await store.withDB((db) => { const frame = db.packs.find((item) => item.id === failurePack.id).frames[0]; return !frame.finalRenderLease && frame.imageId === failurePack.frames[0].imageId; }));
  check('retry after storage recovery delivers without another purchase', (await call('render', renderBody(failurePack.frames[0]))).status === 200);
  await store.withDB((db) => { const frame = db.packs.find((item) => item.id === failurePack.id).frames[1]; frame.finalRenderLease = { id: 'interrupted-tab', expiresAt: Date.now() + 120000 }; });
  const callsBeforeLease = aiCalls;
  check('active lease from another tab is busy without an AI call', (await call('render', renderBody(failurePack.frames[1]))).data.error.code === 'FINAL_RENDER_BUSY' && aiCalls === callsBeforeLease);
  await store.withDB((db) => { db.packs.find((item) => item.id === failurePack.id).frames[1].finalRenderLease.expiresAt = Date.now() - 1; });
  check('expired lease can be resumed', (await call('render', renderBody(failurePack.frames[1]))).status === 200);

  // Existing-balance packs use the same durable first-completion path, not a local fallback.
  await store.withDB((db) => { delete db.packs.find((item) => item.id === legacyPack.id).frames[1].imageId; });
  const initialLegacy = renderBody(legacyPack.frames[1], { finalize: false });
  store.withPaymentDB = () => Promise.reject(new store.StoreBusyError());
  const beforeLegacyFailure = aiCalls;
  check('balance-funded first completion reserves durably before calling AI', (await call('render', initialLegacy)).status === 503 && aiCalls === beforeLegacyFailure);
  store.withPaymentDB = atomic;
  const legacyConcurrent = await Promise.all([call('render', initialLegacy), call('render', initialLegacy)]);
  check('balance-funded concurrent first completion generates exactly once', legacyConcurrent.some((result) => result.status === 200) && aiCalls === beforeLegacyFailure + 1);
  const beforeRedrawPersistence = await store.withDB((db) => ({ balance: db.users.find((user) => user.id === 'buyer').credits, imageId: db.packs.find((item) => item.id === legacyPack.id).frames[0].imageId }));
  atomicCalls = 0;
  store.withPaymentDB = (fn) => (++atomicCalls === 2 ? Promise.reject(new store.StoreBusyError()) : atomic(fn));
  const failedRedraw = await call('render', renderBody(legacyPack.frames[0], { finalize: false, force: true }));
  store.withPaymentDB = atomic;
  check('charged redraw result persistence is strict and failure preserves image/balance', failedRedraw.status === 503 && await store.withDB((db) => db.users.find((user) => user.id === 'buyer').credits === beforeRedrawPersistence.balance && db.packs.find((item) => item.id === legacyPack.id).frames[0].imageId === beforeRedrawPersistence.imageId));

  // Two-photo fulfillment must be enforced on the server, not only in the editor UI.
  const duoPack = await pack({ format: 'duo-chemi', unlockedAt: now });
  check('duo completion requires the second original photo and preparation', (await call('render', renderBody(duoPack.frames[0]))).data.error.code === 'SECOND_PHOTO_REQUIRED');
  check('duo completion accepts two verified photos', (await call('render', { ...renderBody(duoPack.frames[0]), secondPhoto: photo, secondConsistency: { token, createdAt: Date.now() } })).status === 200);

  // Legacy pack creation remains available without making arbitrary AI endpoints unlimited.
  const { DEFAULT_PALETTE, DEFAULT_SIGNATURE } = loadTs(path.join(root, 'src/lib/art/sticker.ts'));
  await store.withDB((db) => {
    db.faces.push({ id: 'face-legacy-balance', userId: 'buyer', palette: DEFAULT_PALETTE, signature: DEFAULT_SIGNATURE, purgedAt: new Date(Date.now() + 86400000).toISOString(), createdAt: now });
    db.sheets.push({ id: 'sheet-legacy-balance', userId: 'buyer', faceId: 'face-legacy-balance', tone: '2d-cute', mode: 'face', subjectKind: 'person', variants: [{ key: 'A', seed: 1, signature: DEFAULT_SIGNATURE, imageId: ref }], chosenKey: 'A', createdAt: now });
    db.users.find((user) => user.id === 'buyer').credits = 12;
  });
  const legacyCreation = await call('packs', { sheetId: 'sheet-legacy-balance', size: 12 });
  check('existing balance can create a pack with free trials closed', legacyCreation.status === 200 && await store.withDB((db) => db.users.find((user) => user.id === 'buyer').credits === 0 && db.packs.some((item) => item.id === legacyCreation.data.packId && item.creditsSpent === 12)));
  check('no balance means no non-preview pack even through direct API', (await call('packs', { sheetId: 'sheet-legacy-balance', size: 12 })).status === 403);
  const setup = loadTs(path.join(root, 'src/lib/legacy-generation.ts'));
  await store.withDB((db) => { db.users.find((user) => user.id === 'buyer').credits = 12; });
  for (let i = 0; i < setup.LEGACY_SETUP_PER_USER_DAY; i++) await setup.consumeLegacySetup('buyer');
  await assert.rejects(() => setup.consumeLegacySetup('buyer'), (error) => error.code === 'LEGACY_SETUP_LIMIT');
  check('legacy setup is bounded independently of the free sample budget', !await store.withDB((db) => db.trialUsage.some((row) => row.bucket.startsWith('img:') || row.bucket.startsWith('cut:'))));
  await assert.rejects(() => setup.consumeLegacySetup('other'), (error) => error.code === 'LEGACY_BALANCE_REQUIRED');
  // Verify the credits helper is present so storage transaction tests cover its actual entrypoint.
  store.withPaymentDB = () => Promise.reject(new store.StoreBusyError());
  await assert.rejects(() => credits.applyCredits({ userId: 'buyer', delta: -1, reason: 'GENERATION' }), (error) => error.code === 'STORE_BUSY');
  store.withPaymentDB = atomic;
  check('legacy balance adjustments fail closed without deducting locally', await store.withDB((db) => db.users.find((user) => user.id === 'buyer').credits === 12));

  // Photo preparation never grants an evergreen AI entitlement from a completed pack.
  const consistency = loadTs(path.join(root, 'src/lib/ai/consistency.ts'));
  let prepCalls = 0;
  consistency.prepareWithFallback = async () => { prepCalls++; return { guidance: { features: ['synthetic test photo'] }, method: 'basic' }; };
  await store.withDB((db) => { db.users.find((user) => user.id === 'buyer').credits = 0; });
  check('completed pack does not fund new photo analysis forever', (await call('face/consistency', { photo, consent: true, packId: o.packId })).data.error.code === 'NO_RENDER_REQUIRED' && prepCalls === 0);
  check('unfinished purchased pack can re-prepare with free trials closed', (await call('face/consistency', { photo, consent: true, packId: failurePack.id })).status === 200 && prepCalls === 1);
  currentUserId = 'other';
  check('photo preparation cannot borrow another buyer entitlement', (await call('face/consistency', { photo, consent: true, packId: failurePack.id })).status === 403 && prepCalls === 1);
  currentUserId = 'buyer';
  for (let i = 1; i < 12; i++) assert.equal((await call('face/consistency', { photo, consent: true, packId: failurePack.id })).status, 200);
  check('pack photo preparation stops at its independent daily cap', (await call('face/consistency', { photo, consent: true, packId: failurePack.id })).data.error.code === 'FULFILLMENT_PREP_LIMIT' && prepCalls === 12);

  // Historical paid plans keep their contracted features without becoming unlimited AI access.
  const access = loadTs(path.join(root, 'src/lib/admin-access.ts'));
  await store.withDB((db) => { const account = db.users.find((user) => user.id === 'buyer'); account.plan = 'STUDIO'; account.planExpiresAt = new Date(Date.now() + 86400000).toISOString(); account.credits = 12; });
  const planUser = await store.withDB((db) => db.users.find((user) => user.id === 'buyer'));
  check('historical paid-plan features remain without granting unrestricted AI', access.planAllows(planUser, 'STUDIO') && packLibrary.tonesForPlan(access.effectivePlan(planUser)).length === 11 && access.aiAccess(planUser) === 'blocked' && !access.isUnlimited(planUser));
  const planPack = await pack();
  check('existing paid-plan first completion records permanent per-pack ownership', (await call('render', renderBody(planPack.frames[0]))).status === 200 && !!await store.withDB((db) => db.packs.find((item) => item.id === planPack.id).unlockedAt));
  const planCreation = await call('packs', { sheetId: 'sheet-legacy-balance', size: 12 });
  check('a pack created with an active historical plan records its per-pack right', planCreation.status === 200 && !!await store.withDB((db) => db.packs.find((item) => item.id === planCreation.data.packId).unlockedAt));
  await store.withDB((db) => { db.users.find((user) => user.id === 'buyer').planExpiresAt = '2025-01-01T00:00:00.000Z'; });
  check('plan expiry does not re-lock those packs or alter the remaining balance', (await packLibrary.getPackView('buyer', planPack.id)).exportState.unlocked && !(await packLibrary.getPackView('buyer', planCreation.data.packId)).watermark && await store.withDB((db) => db.users.find((user) => user.id === 'buyer').credits === 0));
  await store.withDB((db) => { db.users.find((user) => user.id === 'buyer').plan = 'FREE'; });

  const realSession = loadTs(path.join(root, 'src/lib/session.ts'));
  cookies.set('emotime_sid', 'brand-new-guest');
  const newcomer = await realSession.getCurrentUser();
  check('new guest gets preview access without any balance grant', newcomer.credits === 0 && !await store.withDB((db) => db.credits.some((row) => row.userId === newcomer.id)));
  await store.withDB((db) => { db.users.push({ id: 'existing-free', name: 'old', credits: 31, plan: 'FREE', role: 'user', createdAt: now, lastGrantAt: '2025-01-01T00:00:00Z' }); });
  cookies.set('emotime_sid', 'existing-free');
  check('existing free balance is preserved without a new monthly grant', (await realSession.getCurrentUser()).credits === 31);

  const savedMode = process.env.NODE_ENV;
  const atomicReadiness = store.hasAtomicPaymentStore;
  process.env.NODE_ENV = 'production'; store.hasAtomicPaymentStore = () => true;
  check('atomic metadata alone does not allow ephemeral production image fulfillment', loadTs(path.join(root, 'src/lib/payments.ts')).paymentsUnavailable());
  const beforeEphemeral = aiCalls;
  check('existing paid fulfillment also blocks ephemeral production images before AI', (await call('render', renderBody(failurePack.frames[2]))).data.error.code === 'IMAGE_STORE_UNAVAILABLE' && aiCalls === beforeEphemeral);
  store.hasAtomicPaymentStore = atomicReadiness; process.env.NODE_ENV = savedMode;
  global.STORE_KV = { get: async () => null, put: async () => {} };
  process.env.STORE_BACKEND = 'auto'; process.env.NODE_ENV = 'production';
  check('Cloudflare KV-only cannot silently claim atomic payment storage', !store.hasAtomicPaymentStore() && loadTs(path.join(root, 'src/lib/payments.ts')).paymentsUnavailable());
  await assert.rejects(store.withPaymentDB(() => true), (error) => error.code === 'STORE_BUSY'); checks++;
  delete global.STORE_KV; process.env.NODE_ENV = savedMode; process.env.STORE_BACKEND = 'file';
  console.log(`\nFixed-pack commerce: ${checks} checks passed; no external payment/AI requests made.`);
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  Module._load = originalLoad; global.fetch = originalFetch;
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
});
