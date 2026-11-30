// Exercise real store.ts CAS/retry/fail-closed code with isolated Redis/Firestore adapter responses.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');

const originalLoad = Module._load;
const originalFetch = global.fetch;
const savedEnv = { ...process.env };
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'payment-storage-'));
process.env.DATA_DIR = dataDir;
process.env.NODE_ENV = 'production';
process.env.STORE_BACKEND = 'kv';
process.env.KV_REST_API_URL = 'https://redis.unit.invalid';
process.env.KV_REST_API_TOKEN = 'isolated-not-a-real-secret';
let raw = null;
let down = false;
let conflictOnce = false;
let conflictsAlways = false;
let cfCalls = 0;
let firestoreEnabled = false;
let firestoreCalls = 0;
const cas = (expected, next) => {
  if (down) throw new Error('synthetic connection failure');
  if (conflictsAlways) return false;
  if (conflictOnce) { conflictOnce = false; raw = JSON.stringify({ ...JSON.parse(raw || '{}'), version: 7 }); return false; }
  if ((raw ?? '') !== expected) return false;
  raw = next; return true;
};
const firestore = {
  hasFirestore: () => firestoreEnabled,
  storeLabel: () => 'isolated-firestore',
  firestoreReadSafe: async () => { firestoreCalls++; if (down) throw new Error('synthetic read failure'); return { raw, version: raw ?? '' }; },
  firestoreCas: async (version, next) => { firestoreCalls++; return cas(version, next); },
};
Module._load = function(request, parent, isMain) {
  if (request === '@/lib/firestore') return firestore;
  return originalLoad.call(this, request, parent, isMain);
};
global.STORE_KV = { get: async () => { cfCalls++; return null; }, put: async () => { cfCalls++; } };
global.fetch = async (url, init) => {
  assert.equal(url, process.env.KV_REST_API_URL);
  if (down) throw new Error('synthetic connection failure');
  const [op, ...args] = JSON.parse(init.body);
  if (op === 'GET') return Response.json({ result: raw });
  assert.equal(op, 'EVAL');
  return Response.json({ result: cas(args[3], args[4]) ? 1 : 0 });
};
const filename = path.resolve('src/lib/store.ts');
const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const mod = new Module(filename, module); mod.filename = filename; mod.paths = module.paths; mod._compile(js, filename);
const store = mod.exports;
let checks = 0;
function check(message, value) { assert.ok(value, message); checks++; console.log(`  ✓ ${message}`); }
(async () => {
  check('explicit Redis CAS wins over a bound Cloudflare KV', store.hasAtomicPaymentStore());
  conflictOnce = true;
  await store.withPaymentDB((db) => db.orders.push({ id: 'one-order' }));
  check('CAS conflict reruns from fresh defaults, not mutated shared EMPTY arrays', JSON.parse(raw).orders.length === 1 && JSON.parse(raw).version === 7);
  const snapshot = raw;
  await assert.rejects(store.withPaymentDB((db) => { db.orders.push({ id: 'must-not-commit' }); throw Object.assign(new Error('business failure'), { code: 'DENIED' }); }), (error) => error.code === 'DENIED');
  check('business failure does not commit mutations', raw === snapshot);
  down = true;
  await assert.rejects(store.withPaymentDB((db) => db.orders.push({ id: 'network-down' })), (error) => error.code === 'STORE_BUSY');
  check('network failure never writes a local payment fallback', raw === snapshot && !fs.existsSync(path.join(dataDir, 'store.json')));
  down = false;
  raw = '{corrupt';
  await assert.rejects(store.withPaymentDB((db) => db.orders.push({ id: 'overwrite-corrupt' })), (error) => error.code === 'STORE_BUSY');
  check('corrupt store is never silently overwritten', raw === '{corrupt');
  raw = snapshot;
  conflictsAlways = true;
  await assert.rejects(store.withPaymentDB((db) => db.orders.push({ id: 'conflict-exhausted' })), (error) => error.code === 'STORE_BUSY');
  conflictsAlways = false;
  check('CAS retry exhaustion is not a false success', raw === snapshot);
  await store.withPaymentDB((db) => db.orders.push({ id: 'after-recovery' }));
  check('strict path recovers against the remote source without local replay', JSON.parse(raw).orders.map((order) => order.id).join(',') === 'one-order,after-recovery');
  check('explicit Redis path did not read or write the non-CAS binding', cfCalls === 0);
  process.env.STORE_BACKEND = 'firestore'; firestoreEnabled = true;
  check('explicit Firestore CAS also wins over the CF binding', store.hasAtomicPaymentStore());
  await store.withPaymentDB((db) => db.orders.push({ id: 'firestore-path' }));
  check('Firestore driver selected, CF remains unused', firestoreCalls >= 2 && cfCalls === 0 && JSON.parse(raw).orders.length === 3);
  process.env.STORE_BACKEND = 'auto';
  check('auto with CF binding is not called atomic even if other credentials exist', !store.hasAtomicPaymentStore());
  await assert.rejects(store.withPaymentDB(() => true), (error) => error.code === 'STORE_BUSY');
  process.env.STORE_BACKEND = 'file';
  await assert.rejects(store.withPaymentDB(() => true), (error) => error.code === 'STORE_BUSY');
  check('production file payments are blocked', !store.hasAtomicPaymentStore());
  console.log(`Payment storage: ${checks} checks passed. Adapter responses are simulated, not a production health check.`);
})().catch((error) => { console.error(error); process.exitCode = 1; }).finally(() => {
  Module._load = originalLoad; global.fetch = originalFetch; delete global.STORE_KV;
  for (const name of Object.keys(process.env)) if (!(name in savedEnv)) delete process.env[name];
  Object.assign(process.env, savedEnv);
  fs.rmSync(dataDir, { recursive: true, force: true });
});
