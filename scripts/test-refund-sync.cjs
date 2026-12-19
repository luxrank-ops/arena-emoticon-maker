// Refund / cancellation webhook and sync regression tests. Isolated route handlers with mocked PortOne responses; no real payment keys, AI calls, or external network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const Module = require('node:module');
const ts = require('typescript');

process.env.NODE_ENV = 'development';
process.env.STORE_BACKEND = 'file';
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'refund-sync-'));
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
delete process.env.PORTONE_WEBHOOK_SECRET;
for (const name of ['KV_REST_API_URL', 'KV_REST_API_TOKEN', 'FIREBASE_PROJECT_ID', 'FIREBASE_CLIENT_EMAIL', 'FIREBASE_PRIVATE_KEY', 'FIRESTORE_EMULATOR_HOST', 'STORE_KV', 'TOSS_SECRET_KEY']) delete process.env[name];

const root = path.join(__dirname, '..');
const cache = new Map();
const originalLoad = Module._load;
const originalFetch = global.fetch;
const cookies = new Map();
const mocks = new Map();
let currentUserId = 'buyer';
let authenticated = true;
let store;
let portoneDown = false;

mocks.set('@/lib/observability', { captureError: async () => {} });
mocks.set('@/lib/analytics-server', { captureServer: async () => {} });
mocks.set('@/lib/session', {
  getCurrentUser: async () => ({ ...await store.withDB((db) => db.users.find((u) => u.id === currentUserId)), isAuthenticated: authenticated, playVerified: false }),
  sessionIdFromCookies: async () => currentUserId,
  ADMIN_USER_ID: 'account_admin', AUTH_COOKIE: 'emotime_auth',
});
mocks.set('@/lib/ai/gemini-render', { RenderError: class RenderError extends Error {}, renderWithGemini: async () => { throw new Error('unused in refund sync test'); } });

function loadTs(filename) {
  const file = path.resolve(filename);
  if (cache.has(file)) return cache.get(file).exports;
  const js = ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
  const mod = new Module(file, module); mod.filename = file; mod.paths = module.paths;
  cache.set(file, mod); mod._compile(js, file); return mod.exports;
}
Module._load = function (request, parent, isMain) {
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
  requests.push({ url: url.toString(), method: init.method ?? 'GET' });
  if (url.hostname === 'api.portone.io') {
    assert.equal(init.headers.Authorization, 'PortOne unit-secret-not-real');
    assert.equal(url.searchParams.get('storeId'), 'store-unit');
    if (portoneDown) return new Response('unavailable', { status: 503 });
    const paymentId = decodeURIComponent(url.pathname.split('/').pop());
    const response = payments.get(paymentId);
    if (!response) return Response.json({ code: 'NOT_FOUND' }, { status: 404 });
    return Response.json(response);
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
async function postRaw(name, rawBody, headers = {}) {
  const response = await route(name).POST(new Request(`http://unit.local/api/${name}`, { method: 'POST', headers: { host: 'unit.local', 'content-type': 'application/json', ...headers }, body: rawBody }));
  let data = null;
  try { data = await response.json(); } catch { /* non-JSON error bodies */ }
  return { status: response.status, data };
}

const WEBHOOK_SECRET_TEXT = 'unit-webhook-secret';
const WEBHOOK_SECRET_ENV = `whsec_${Buffer.from(WEBHOOK_SECRET_TEXT, 'utf8').toString('base64')}`;
function signedHeaders(rawBody, secretText = WEBHOOK_SECRET_TEXT, options = {}) {
  const id = options.id ?? `msg_${crypto.randomUUID()}`;
  const at = options.at ?? Math.floor(Date.now() / 1000);
  const signature = crypto.createHmac('sha256', Buffer.from(secretText, 'utf8')).update(`${id}.${at}.${rawBody}`, 'utf8').digest('base64');
  return { 'webhook-id': id, 'webhook-timestamp': String(at), 'webhook-signature': `v1,${signature}` };
}

(async () => {
  store = loadTs(path.join(root, 'src/lib/store.ts'));
  const pricing = loadTs(path.join(root, 'src/lib/pricing.ts'));
  const direct = loadTs(path.join(root, 'src/lib/direct-purchase.ts'));
  const packLibrary = loadTs(path.join(root, 'src/lib/packs.ts'));
  const orderRefund = loadTs(path.join(root, 'src/lib/order-refund.ts'));
  const webhookLib = loadTs(path.join(root, 'src/lib/portone-webhook.ts'));
  const now = new Date().toISOString();
  await store.withDB((db) => {
    for (const [id, credits, role] of [['buyer', 0, 'user'], ['other', 0, 'user'], ['account_admin', 0, 'admin']]) {
      db.users.push({ id, name: id, credits, plan: 'FREE', role, createdAt: now, lastGrantAt: now });
    }
  });

  let nextPack = 0;
  async function pack(overrides = {}) {
    const id = `pack_refund_${++nextPack}`;
    const item = {
      id, userId: 'buyer', sheetId: `sheet_${id}`, subjectKind: 'person', renderer: 'ai', tone: '2d-cute', title: 'Refund test pack', size: 12, status: 'READY', creditsSpent: 0, createdAt: now,
      preview: { cuts: 12, watermark: 'test' },
      frames: Array.from({ length: 12 }, (_, i) => ({ id: `frame_${id}_${i}`, packId: id, index: i, emotion: 'joy', intensity: 60, templateId: 'test', label: `cut ${i}`, line: 'hello', prop: 'none', background: 'transparent', seed: i, readyAt: 0, usageCount: 0, imageId: `img_${id}_${i}` })),
      ...overrides,
    };
    await store.withDB((db) => { db.packs.push(item); });
    return item;
  }
  const getOrder = (id) => store.withDB((db) => structuredClone(db.orders.find((o) => o.id === id)));
  const getPack = (id) => store.withDB((db) => structuredClone(db.packs.find((p) => p.id === id)));
  const getEvents = (orderId) => store.withDB((db) => structuredClone(db.events.filter((e) => e.meta && e.meta.orderId === orderId)));
  const getBuyer = () => store.withDB((db) => structuredClone(db.users.find((u) => u.id === 'buyer')));

  async function createOrder(sku, extra = {}) {
    const res = await call('checkout', { sku, ...extra });
    assert.equal(res.status, 200, JSON.stringify(res));
    return res.data.order;
  }
  async function prepare(order, method = 'CARD') {
    const res = await call('checkout/prepare', { orderId: order.id, agreeDigital: true, paymentMethod: method });
    assert.equal(res.status, 200, JSON.stringify(res));
    return res.data.paymentId;
  }
  function paidSnapshot(order, paymentKey, overrides = {}) {
    return { id: paymentKey, status: 'PAID', storeId: 'store-unit', currency: 'KRW', amount: { total: order.amount }, customData: JSON.stringify({ orderId: order.id }), method: { type: 'PaymentMethodCard' }, channel: { key: 'channel-key-unit', type: 'LIVE' }, ...overrides };
  }
  function cancelledSnapshot(order, paymentKey, overrides = {}) {
    const at = new Date().toISOString();
    return paidSnapshot(order, paymentKey, { status: 'CANCELLED', cancelledAt: at, cancellations: [{ id: 'canc_unit', status: 'SUCCEEDED', totalAmount: order.amount, cancelledAt: at }], ...overrides });
  }
  async function payOrder(order, method = 'CARD') {
    const paymentKey = await prepare(order, method);
    payments.set(paymentKey, paidSnapshot(order, paymentKey));
    const res = await call('checkout/confirm', { orderId: order.id, paymentKey, amount: order.amount });
    assert.equal(res.status, 200, JSON.stringify(res));
    return paymentKey;
  }
  function cancelInPg(order, paymentKey, overrides = {}) {
    payments.set(paymentKey, cancelledSnapshot(order, paymentKey, overrides));
    return paymentKey;
  }
  const webhookBody = (paymentKey, overrides = {}) => ({ type: 'Transaction.Cancelled', timestamp: new Date().toISOString(), data: { paymentId: paymentKey, storeId: 'store-unit', transactionId: 'tx-unit', cancellationId: 'canc_unit', ...overrides } });
  const sendWebhook = (body, headers = {}) => postRaw('webhooks/portone', JSON.stringify(body), headers);
  const applyPassRoute = loadTs(path.join(root, 'src/app/api/packs/[id]/apply-pass/route.ts'));
  async function applyPass(packId) {
    const response = await applyPassRoute.POST(new Request(`http://unit.local/api/packs/${packId}/apply-pass`, { method: 'POST', headers: { host: 'unit.local', 'content-type': 'application/json' }, body: '{}' }), { params: Promise.resolve({ id: packId }) });
    return { status: response.status, data: await response.json() };
  }

  console.log('\nPortOne webhook signature verification');
  {
    const raw = JSON.stringify(webhookBody('em_sig_unit'));
    const headers = signedHeaders(raw);
    const input = { secret: WEBHOOK_SECRET_ENV, rawBody: raw, webhookId: headers['webhook-id'], webhookTimestamp: headers['webhook-timestamp'], webhookSignature: headers['webhook-signature'] };
    check('valid Standard Webhooks signature passes', webhookLib.verifyPortoneWebhookSignature(input).valid === true);
    check('tampered body fails signature check', webhookLib.verifyPortoneWebhookSignature({ ...input, rawBody: `${raw} ` }).valid === false);
    check('wrong secret fails signature check', webhookLib.verifyPortoneWebhookSignature({ ...input, secret: `whsec_${Buffer.from('other-secret').toString('base64')}` }).reason === 'SIGNATURE_MISMATCH');
    check('stale timestamp is rejected', webhookLib.verifyPortoneWebhookSignature({ ...input, nowMs: Date.now() + 10 * 60 * 1000 }).reason === 'TIMESTAMP_OUT_OF_RANGE');
    check('missing headers are rejected', webhookLib.verifyPortoneWebhookSignature({ ...input, webhookSignature: null }).reason === 'HEADERS_MISSING');
  }

  console.log('\nReady product: cancellation webhook closes download and is idempotent');
  const ready = await createOrder('ready-pack-original');
  const readyKey = await payOrder(ready);
  check('ready order is PAID with an active download', await store.withDB((db) => { const o = db.orders.find((row) => row.id === ready.id); return o.status === 'PAID' && direct.readyDownloadActive(o) && !!direct.findActiveReadyOrder(db.orders, 'buyer'); }));
  check('unrelated webhook type is ignored with 2xx', (await sendWebhook({ type: 'Transaction.Paid', data: { paymentId: readyKey, storeId: 'store-unit' } })).status === 200 && (await getOrder(ready.id)).status === 'PAID');
  check('unknown webhook event is ignored without error', (await sendWebhook({ type: 'BillingKey.Issued', data: { paymentId: readyKey, storeId: 'store-unit' } })).data.ignored === true && (await getOrder(ready.id)).status === 'PAID');
  check('webhook for another store id is ignored', (await sendWebhook(webhookBody(readyKey, { storeId: 'store-other' }))).data.reason === 'STORE_MISMATCH' && (await getOrder(ready.id)).status === 'PAID');
  check('cancellation webhook while PG still reports PAID changes nothing', (await sendWebhook(webhookBody(readyKey))).data.providerState === 'PAID' && (await getOrder(ready.id)).status === 'PAID');
  cancelInPg(ready, readyKey);
  const hook = await sendWebhook(webhookBody(readyKey));
  const readyAfter = await getOrder(ready.id);
  check('cancelled webhook transitions PAID -> CANCELLED and closes ready download', hook.status === 200 && hook.data.changed === true && readyAfter.status === 'CANCELLED' && readyAfter.cancelReason === 'pg_cancelled' && readyAfter.refundSource === 'webhook' && !!readyAfter.refundedAt && !direct.readyDownloadActive(readyAfter) && !(await store.withDB((db) => direct.findActiveReadyOrder(db.orders, 'buyer'))));
  const refundEvent = (await getEvents(ready.id)).find((e) => e.type === 'order_refunded');
  check('order_refunded audit event records revocation and source', !!refundEvent && refundEvent.meta.revoked_readyDownloadClosed === true && refundEvent.meta.source === 'webhook' && refundEvent.meta.actorId === 'system:portone-webhook' && refundEvent.meta.cancellationId === 'canc_unit');
  check('firstDownloadAt/downloadExpiresAt record is preserved for dispute review', readyAfter.firstDownloadAt === undefined && !!readyAfter.downloadExpiresAt);
  const repeat = await sendWebhook(webhookBody(readyKey));
  check('repeated cancellation webhook is idempotent', repeat.status === 200 && repeat.data.alreadyCancelled === true && repeat.data.changed === false && (await getEvents(ready.id)).filter((e) => e.type === 'order_refunded').length === 1);
  check('unknown payment id is ignored with 2xx', (await sendWebhook(webhookBody('em_unknown_unit'))).data.reason === 'ORDER_NOT_FOUND');

  console.log('\nWebhook signature enforcement');
  const sigReady = await createOrder('ready-pack-original');
  const sigKey = await payOrder(sigReady);
  cancelInPg(sigReady, sigKey);
  process.env.PORTONE_WEBHOOK_SECRET = WEBHOOK_SECRET_ENV;
  const sigRaw = JSON.stringify(webhookBody(sigKey));
  const unsigned = await postRaw('webhooks/portone', sigRaw);
  check('unsigned webhook is rejected when a secret is configured', unsigned.status === 401 && unsigned.data.error.code === 'INVALID_SIGNATURE' && (await getOrder(sigReady.id)).status === 'PAID');
  const wrongSig = await postRaw('webhooks/portone', sigRaw, signedHeaders(sigRaw, 'wrong-secret'));
  check('wrong signature is rejected without changes', wrongSig.status === 401 && (await getOrder(sigReady.id)).status === 'PAID');
  const staleSig = await postRaw('webhooks/portone', sigRaw, signedHeaders(sigRaw, WEBHOOK_SECRET_TEXT, { at: Math.floor(Date.now() / 1000) - 3600 }));
  check('stale signature timestamp is rejected', staleSig.status === 401 && (await getOrder(sigReady.id)).status === 'PAID');
  const validSig = await postRaw('webhooks/portone', sigRaw, signedHeaders(sigRaw));
  check('valid signature is processed', validSig.status === 200 && validSig.data.changed === true && (await getOrder(sigReady.id)).status === 'CANCELLED');
  delete process.env.PORTONE_WEBHOOK_SECRET;

  console.log('\nLookup failure and mismatch handling');
  const mismatchOrder = await createOrder('ready-pack-original');
  const mismatchKey = await payOrder(mismatchOrder);
  cancelInPg(mismatchOrder, mismatchKey, { amount: { total: 4000 } });
  const mismatch = await sendWebhook(webhookBody(mismatchKey));
  check('amount mismatch is not applied and leaves a review event', mismatch.status === 200 && mismatch.data.changed === false && mismatch.data.reviewRequired === 'AMOUNT_MISMATCH' && (await getOrder(mismatchOrder.id)).status === 'PAID' && (await getEvents(mismatchOrder.id)).some((e) => e.type === 'refund_review_required' && e.meta.reason === 'AMOUNT_MISMATCH'));
  cancelInPg(mismatchOrder, mismatchKey, { customData: JSON.stringify({ orderId: 'ord_other' }) });
  const metaMismatch = await sendWebhook(webhookBody(mismatchKey));
  check('customData order binding mismatch is not applied', metaMismatch.data.reviewRequired === 'ORDER_METADATA_MISMATCH' && (await getOrder(mismatchOrder.id)).status === 'PAID');
  cancelInPg(mismatchOrder, mismatchKey, { storeId: 'store-other' });
  const storeMismatch = await sendWebhook(webhookBody(mismatchKey));
  check('store mismatch is not applied', storeMismatch.data.reviewRequired === 'STORE_MISMATCH' && (await getOrder(mismatchOrder.id)).status === 'PAID');
  cancelInPg(mismatchOrder, mismatchKey);
  portoneDown = true;
  const down = await sendWebhook(webhookBody(mismatchKey));
  check('provider lookup failure returns 503 for retry and changes nothing', down.status === 503 && (await getOrder(mismatchOrder.id)).status === 'PAID');
  portoneDown = false;
  const recoveredHook = await sendWebhook(webhookBody(mismatchKey));
  check('cancel is applied once the provider lookup is consistent', recoveredHook.data.changed === true && (await getOrder(mismatchOrder.id)).status === 'CANCELLED');

  console.log('\nAdmin sync route and cancel route for PAID orders');
  const adminOrder = await createOrder('ready-pack-original');
  const adminKey = await payOrder(adminOrder);
  currentUserId = 'buyer';
  check('non-admin cannot use the sync route', (await call('admin/payments/sync', { orderId: adminOrder.id })).status === 403);
  currentUserId = 'account_admin';
  const adminStillPaid = await call('admin/payments/sync', { orderId: adminOrder.id });
  check('sync on a payment that is still PAID refuses without changes', adminStillPaid.status === 409 && adminStillPaid.data.error.code === 'ORDER_ALREADY_PAID' && (await getOrder(adminOrder.id)).status === 'PAID');
  cancelInPg(adminOrder, adminKey, { status: 'PARTIAL_CANCELLED' });
  const partial = await call('admin/payments/sync', { orderId: adminOrder.id });
  check('partial cancellation is flagged for manual review only', partial.status === 409 && partial.data.error.code === 'REFUND_PARTIAL_REVIEW' && (await getOrder(adminOrder.id)).status === 'PAID' && (await getEvents(adminOrder.id)).some((e) => e.type === 'refund_review_required' && e.meta.reason === 'PARTIAL_CANCELLED'));
  cancelInPg(adminOrder, adminKey);
  const adminSynced = await call('admin/payments/sync', { orderId: adminOrder.id });
  check('admin sync cancels a PG-cancelled order and revokes download', adminSynced.status === 200 && adminSynced.data.status === 'CANCELLED' && adminSynced.data.changed === true && adminSynced.data.revoked.readyDownloadClosed === true && (await store.withDB((db) => direct.findActiveReadyOrder(db.orders, 'buyer'))) === null);
  check('admin sync is idempotent', (await call('admin/payments/sync', { orderId: adminOrder.id })).data.alreadyCancelled === true);

  const cancelOrder = await createOrder('ready-pack-original');
  const cancelKey = await payOrder(cancelOrder);
  currentUserId = 'account_admin';
  const cancelStillPaid = await call('admin/payments/cancel', { orderId: cancelOrder.id });
  check('admin cancel refuses a PAID order the provider has not cancelled', cancelStillPaid.status === 409 && cancelStillPaid.data.error.code === 'ORDER_ALREADY_PAID' && (await getOrder(cancelOrder.id)).status === 'PAID');
  cancelInPg(cancelOrder, cancelKey);
  const cancelSynced = await call('admin/payments/cancel', { orderId: cancelOrder.id });
  check('admin cancel syncs a PG-cancelled PAID order to CANCELLED', cancelSynced.status === 200 && cancelSynced.data.status === 'CANCELLED' && cancelSynced.data.changed === true && (await getOrder(cancelOrder.id)).status === 'CANCELLED');

  currentUserId = 'buyer';
  const pendingOrder = await createOrder('ready-pack-original');
  await prepare(pendingOrder);
  currentUserId = 'account_admin';
  const pendingCancel = await call('admin/payments/cancel', { orderId: pendingOrder.id });
  check('existing PENDING cancel path still works unchanged', pendingCancel.status === 200 && pendingCancel.data.status === 'CANCELLED' && pendingCancel.data.alreadyCancelled === false && (await getOrder(pendingOrder.id)).cancelReason === 'admin');
  currentUserId = 'buyer';

  console.log('\nPENDING order cancelled in PG and recovery paths');
  const pendingCancelled = await createOrder('ready-pack-original');
  const pendingKey = await prepare(pendingCancelled);
  cancelInPg(pendingCancelled, pendingKey);
  const pendingHook = await sendWebhook(webhookBody(pendingKey));
  const pendingRow = await getOrder(pendingCancelled.id);
  check('PENDING order cancelled in PG is closed without granting rights', pendingHook.status === 200 && pendingHook.data.changed === true && pendingHook.data.cancelledWithoutGrant === true && pendingRow.status === 'CANCELLED' && pendingRow.cancelReason === 'pg_cancelled' && !pendingRow.revoked);

  const recPending = await createOrder('ready-pack-original');
  const recPendingKey = await prepare(recPending);
  cancelInPg(recPending, recPendingKey);
  const recPendingRes = await call('checkout/recover', { orderId: recPending.id });
  check('recover on a PG-cancelled PENDING order closes it and reports ORDER_CANCELLED', recPendingRes.status === 409 && recPendingRes.data.error.code === 'ORDER_CANCELLED' && (await getOrder(recPending.id)).status === 'CANCELLED');

  const recPaid = await createOrder('ready-pack-original');
  const recPaidKey = await payOrder(recPaid);
  const recAlready = await call('checkout/recover', { orderId: recPaid.id });
  check('recover on a still-PAID order returns alreadyPaid as before', recAlready.status === 200 && recAlready.data.alreadyPaid === true);
  cancelInPg(recPaid, recPaidKey);
  const recCancelled = await call('checkout/recover', { orderId: recPaid.id });
  const recPaidRow = await getOrder(recPaid.id);
  check('recover on a PAID order cancelled in PG revokes the download', recCancelled.status === 409 && recCancelled.data.error.code === 'ORDER_CANCELLED' && recPaidRow.status === 'CANCELLED' && recPaidRow.refundSource === 'recover' && !direct.readyDownloadActive(recPaidRow));

  const recConfirm = await createOrder('ready-pack-original');
  const recConfirmKey = await prepare(recConfirm);
  cancelInPg(recConfirm, recConfirmKey);
  const confirmCancelled = await call('checkout/confirm', { orderId: recConfirm.id, paymentKey: recConfirmKey, amount: recConfirm.amount });
  check('confirm on a PG-cancelled payment closes the order with ORDER_CANCELLED', confirmCancelled.status === 409 && confirmCancelled.data.error.code === 'ORDER_CANCELLED' && (await getOrder(recConfirm.id)).status === 'CANCELLED');

  console.log('\nPack unlock, pack pass and credit revocations');
  const pack1 = await pack();
  const unlockSku = pricing.unlockSkuForPack(pack1.format, pack1.subjectKind);
  const unlockOrder = await createOrder(unlockSku, { packId: pack1.id });
  const unlockKey = await payOrder(unlockOrder);
  check('pack unlock order opens the pack for export', await store.withDB((db) => { const p = db.packs.find((row) => row.id === pack1.id); const buyer = db.users.find((u) => u.id === 'buyer'); return !!p.unlockedAt && p.unlockSku === unlockSku && packLibrary.packExportState(p, buyer).unlocked === true; }));
  cancelInPg(unlockOrder, unlockKey);
  const unlockHook = await sendWebhook(webhookBody(unlockKey));
  check('cancelled pack unlock relocks the pack and restores paywall watermark', unlockHook.data.revoked.packRelocked === pack1.id && await store.withDB((db) => { const p = db.packs.find((row) => row.id === pack1.id); const buyer = db.users.find((u) => u.id === 'buyer'); const state = packLibrary.packExportState(p, buyer); return p.unlockedAt === undefined && p.unlockSku === undefined && state.unlocked === false && state.watermark === true; }));

  const pack2 = await pack();
  const unlockOrder2 = await createOrder(pricing.unlockSkuForPack(pack2.format, pack2.subjectKind), { packId: pack2.id });
  const unlockKey2 = await payOrder(unlockOrder2);
  await store.withDB((db) => {
    db.orders.push({ id: 'ord_second_paid_unlock', userId: 'buyer', kind: 'unlock', sku: unlockOrder2.sku, title: 'second paid unlock', amount: 5900, credits: 0, plan: null, status: 'PAID', provider: 'portone', createdAt: now, paidAt: now, paymentKey: 'em_second_paid_unlock', packId: pack2.id, checkoutVersion: 2 });
  });
  cancelInPg(unlockOrder2, unlockKey2);
  const keptHook = await sendWebhook(webhookBody(unlockKey2));
  check('another PAID unlock order keeps the pack unlocked', keptHook.data.changed === true && keptHook.data.revoked.packRelocked === undefined && !keptHook.data.reviewRequired && await store.withDB((db) => !!db.packs.find((row) => row.id === pack2.id).unlockedAt));

  const passOrder = await createOrder('pack-unlock-pet');
  const passKey = await payOrder(passOrder);
  check('paid pack pass is usable once', await store.withDB((db) => { const row = db.orders.find((o) => o.id === passOrder.id); return direct.passState(row) === 'unused' && direct.paidPassCount(db.orders, 'buyer') === 1; }));
  cancelInPg(passOrder, passKey);
  const passHook = await sendWebhook(webhookBody(passKey));
  check('cancelled unused pass is no longer usable and adds no preview allowance', passHook.data.revoked.passRevoked === 'unused' && await store.withDB((db) => !direct.findUsablePass(db.orders, 'buyer', 'pack-unlock-pet') && direct.paidPassCount(db.orders, 'buyer') === 0));

  const usedPassOrder = await createOrder('pack-unlock-pet');
  const usedPassKey = await payOrder(usedPassOrder);
  const petPack = await pack({ subjectKind: 'pet' });
  const applied = await applyPass(petPack.id);
  check('paid pass unlock sets the pack and marks the pass used', applied.status === 200 && await store.withDB((db) => { const p = db.packs.find((row) => row.id === petPack.id); const pass = db.orders.find((o) => o.id === usedPassOrder.id); return !!p.unlockedAt && pass.passPackId === petPack.id && direct.passState(pass) === 'used'; }));
  cancelInPg(usedPassOrder, usedPassKey);
  const usedPassHook = await sendWebhook(webhookBody(usedPassKey));
  check('cancelled used pass relocks the pack it unlocked', usedPassHook.data.revoked.passRevoked === 'used' && usedPassHook.data.revoked.packRelocked === petPack.id && await store.withDB((db) => { const p = db.packs.find((row) => row.id === petPack.id); return p.unlockedAt === undefined; }));

  console.log('\nLegacy credits, subscription and goods revocation');
  await store.withDB((db) => {
    db.users.find((u) => u.id === 'buyer').credits = 10;
    db.credits.push({ id: 'cr_legacy_1', userId: 'buyer', delta: 20, reason: 'PURCHASE', refType: 'order', refId: 'ord_legacy_credits', balanceAfter: 30, createdAt: now });
    db.orders.push({ id: 'ord_legacy_credits', userId: 'buyer', kind: 'credits', sku: 'credits-20', title: '크레딧 20팩', amount: 4900, credits: 20, plan: null, status: 'PAID', provider: 'portone', createdAt: now, paidAt: now, paymentKey: 'em_legacy_credits' });
  });
  payments.set('em_legacy_credits', { id: 'em_legacy_credits', status: 'CANCELLED', storeId: 'store-unit', currency: 'KRW', amount: { total: 4900 }, cancellations: [{ id: 'canc_legacy', status: 'SUCCEEDED', cancelledAt: now }] });
  const creditsSynced = await orderRefund.syncRefundedOrder({ orderId: 'ord_legacy_credits', actorId: 'unit-admin', source: 'admin' });
  check('legacy credits: unused balance is reclaimed and used part is flagged for review', creditsSynced.changed === true && creditsSynced.revoked.creditsClawedBack === 10 && creditsSynced.revoked.creditsUnrecovered === 10 && creditsSynced.reviewRequired === 'CREDITS_ALREADY_USED' && await store.withDB((db) => db.users.find((u) => u.id === 'buyer').credits === 0 && db.credits.some((c) => c.reason === 'REFUND' && c.refId === 'ord_legacy_credits' && c.delta === -10 && c.balanceAfter === 0)));
  const creditsAgain = await orderRefund.syncRefundedOrder({ orderId: 'ord_legacy_credits', actorId: 'unit-admin', source: 'admin' });
  check('legacy credits revocation is idempotent', creditsAgain.alreadyCancelled === true && await store.withDB((db) => db.credits.filter((c) => c.reason === 'REFUND' && c.refId === 'ord_legacy_credits').length === 1));

  await store.withDB((db) => {
    db.users.find((u) => u.id === 'buyer').credits = 30;
    db.credits.push({ id: 'cr_legacy_2', userId: 'buyer', delta: 30, reason: 'PURCHASE', refType: 'order', refId: 'ord_legacy_credits2', balanceAfter: 30, createdAt: now });
    db.orders.push({ id: 'ord_legacy_credits2', userId: 'buyer', kind: 'credits', sku: 'credits-60', title: '크레딧 60팩', amount: 12900, credits: 30, plan: null, status: 'PAID', provider: 'portone', createdAt: now, paidAt: now, paymentKey: 'em_legacy_credits2' });
  });
  payments.set('em_legacy_credits2', { id: 'em_legacy_credits2', status: 'CANCELLED', storeId: 'store-unit', currency: 'KRW', amount: { total: 12900 }, cancellations: [{ id: 'canc_legacy_2', status: 'SUCCEEDED', cancelledAt: now }] });
  const creditsSynced2 = await orderRefund.syncRefundedOrder({ orderId: 'ord_legacy_credits2', actorId: 'unit-admin', source: 'admin' });
  check('unused legacy credits are fully reclaimed without review', creditsSynced2.revoked.creditsClawedBack === 30 && creditsSynced2.revoked.creditsUnrecovered === 0 && !creditsSynced2.reviewRequired && (await getBuyer()).credits === 0);

  await store.withDB((db) => {
    const buyer = db.users.find((u) => u.id === 'buyer');
    buyer.plan = 'STUDIO'; buyer.planExpiresAt = new Date(Date.now() + 86400000).toISOString(); buyer.credits = 80;
    db.credits.push({ id: 'cr_sub_1', userId: 'buyer', delta: 80, reason: 'SUBSCRIPTION_GRANT', refType: 'order', refId: 'ord_legacy_sub', balanceAfter: 80, createdAt: now });
    db.orders.push({ id: 'ord_legacy_sub', userId: 'buyer', kind: 'subscription', sku: 'plan-creator-monthly', title: 'Creator Pro 1개월 이용권', amount: 19900, credits: 80, plan: 'STUDIO', status: 'PAID', provider: 'portone', createdAt: now, paidAt: now, paymentKey: 'em_legacy_sub' });
  });
  payments.set('em_legacy_sub', { id: 'em_legacy_sub', status: 'CANCELLED', storeId: 'store-unit', currency: 'KRW', amount: { total: 19900 }, cancellations: [{ id: 'canc_sub', status: 'SUCCEEDED', cancelledAt: now }] });
  const subSynced = await orderRefund.syncRefundedOrder({ orderId: 'ord_legacy_sub', actorId: 'unit-admin', source: 'admin' });
  const buyerAfterSub = await getBuyer();
  check('legacy subscription revocation returns plan to FREE and reclaims granted credits', subSynced.revoked.planRevoked === true && subSynced.revoked.creditsClawedBack === 80 && buyerAfterSub.plan === 'FREE' && buyerAfterSub.planExpiresAt === undefined && buyerAfterSub.credits === 0);

  await store.withDB((db) => {
    db.orders.push({ id: 'ord_goods_1', userId: 'other', kind: 'goods', sku: 'goods-frame', title: '굿즈', amount: 9900, credits: 0, plan: null, status: 'PAID', provider: 'portone', createdAt: now, paidAt: now, paymentKey: 'em_goods_1', goodsStatus: 'AWAITING_FULFILLMENT', frameId: 'f1', frameThumb: '' });
    db.orders.push({ id: 'ord_goods_2', userId: 'other', kind: 'goods', sku: 'goods-frame', title: '굿즈2', amount: 9900, credits: 0, plan: null, status: 'PAID', provider: 'portone', createdAt: now, paidAt: now, paymentKey: 'em_goods_2', goodsStatus: 'SHIPPED', frameId: 'f2', frameThumb: '' });
  });
  payments.set('em_goods_1', { id: 'em_goods_1', status: 'CANCELLED', storeId: 'store-unit', currency: 'KRW', amount: { total: 9900 }, cancellations: [{ id: 'canc_goods_1', status: 'SUCCEEDED', cancelledAt: now }] });
  payments.set('em_goods_2', { id: 'em_goods_2', status: 'CANCELLED', storeId: 'store-unit', currency: 'KRW', amount: { total: 9900 }, cancellations: [{ id: 'canc_goods_2', status: 'SUCCEEDED', cancelledAt: now }] });
  const goodsSynced = await orderRefund.syncRefundedOrder({ orderId: 'ord_goods_1', actorId: 'unit-admin', source: 'admin' });
  check('unshipped goods order is marked CANCELLED', goodsSynced.revoked.goodsCancelled === true && await store.withDB((db) => db.orders.find((o) => o.id === 'ord_goods_1').goodsStatus === 'CANCELLED'));
  const shippedSynced = await orderRefund.syncRefundedOrder({ orderId: 'ord_goods_2', actorId: 'unit-admin', source: 'admin' });
  check('shipped goods order keeps its goods status and is flagged for review', shippedSynced.reviewRequired === 'GOODS_ALREADY_SHIPPED' && await store.withDB((db) => db.orders.find((o) => o.id === 'ord_goods_2').goodsStatus === 'SHIPPED'));

  console.log(`\nRefund sync: ${checks} checks passed; no external payment/AI requests made.`);
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  Module._load = originalLoad; global.fetch = originalFetch;
  fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true });
});
