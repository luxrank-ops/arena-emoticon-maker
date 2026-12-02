// CF KV 샤드 → Firestore 이관 안전장치 통합 테스트 (tsx)
//   · 실제 store.ts 병합 코드 + 실제 firestore.ts(CAS·청크) 를 로컬 Firestore 스텁으로 실행한다.
//   · CF KV 바인딩은 메모리 어댑터(worker 의 STORE_KV 와 같은 get/put 인터페이스)로 대신한다.
//   · 확인하는 것
//     1) 이관 전에 결제 저장소로 전환하면 **빈 DB 로 시작하지 않고** STORE_BUSY 로 막힌다
//     2) dry-run 은 아무것도 쓰지 않는다(CF KV put 0회)
//     3) apply 는 체크섬·건수가 원본과 같은 스냅샷을 넣는다
//     4) 다시 실행해도 덮어쓰지 않는다(멱등)
//     5) 이관 뒤에는 결제 저장소(withPaymentDB)가 실제로 동작한다
//     6) 대상이 원본과 달라지면 절대 덮어쓰지 않는다
// 실행: npx tsx scripts/test-store-migrate.ts
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = 4671;
process.env.FIRESTORE_EMULATOR_HOST = `127.0.0.1:${PORT}`;
process.env.FIREBASE_PROJECT_ID = 'emotime-migrate-test';
delete process.env.FIREBASE_CLIENT_EMAIL;
delete process.env.FIREBASE_PRIVATE_KEY;
delete process.env.KV_REST_API_URL;
delete process.env.KV_REST_API_TOKEN;
process.env.STORE_BACKEND = 'firestore';
process.env.DATA_DIR = mkdtempSync(path.join(os.tmpdir(), 'emotime-migrate-'));

let pass = 0;
let failCount = 0;
function check(name: string, cond: boolean, extra = '') {
  if (cond) { pass++; console.log(`  ✔ ${name}`); }
  else { failCount++; console.log(`  ✘ ${name} ${extra}`); }
}

const stub = spawn(process.execPath, ['scripts/firestore-stub.mjs', String(PORT)], { stdio: 'ignore' });

async function waitForStub() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/v1/projects/emotime-migrate-test/databases/(default)/documents/emotime/store`);
      if (res.status === 404) return;
    } catch { /* 아직 안 뜸 */ }
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('firestore stub did not start');
}

// ── CF KV 메모리 어댑터 (읽기만 일어나야 한다) ─────────────────
const kvStore = new Map<string, string>();
let puts = 0;
let failGets = false;
(globalThis as unknown as { STORE_KV: unknown }).STORE_KV = {
  get: async (key: string) => {
    if (failGets) throw new Error('synthetic kv outage');
    return kvStore.get(key) ?? null;
  },
  put: async (key: string, value: string) => { puts += 1; kvStore.set(key, value); },
};

const shard = (data: Record<string, unknown>) => JSON.stringify({ updatedAt: Date.now(), data });
const old = new Date(Date.now() - 7 * 24 * 3600_000).toISOString();
kvStore.set('emotime:shard:users', shard({
  users: [
    { id: 'u1', name: '가', plan: 'FREE', credits: 0, role: 'user', createdAt: old, lastGrantAt: old },
    { id: 'u2', name: '나', plan: 'PLUS', credits: 5, role: 'user', createdAt: old, lastGrantAt: old },
  ],
  accounts: [],
  sessions: [],
  sharedLinks: [],
  credits: [
    { id: 'c1', userId: 'u1', delta: 12, reason: 'GENERATION', balanceAfter: 0, createdAt: old },
    { id: 'c2', userId: 'u2', delta: 5, reason: 'SUBSCRIPTION_GRANT', balanceAfter: 5, createdAt: old },
    { id: 'c3', userId: 'u2', delta: -1, reason: 'GENERATION', balanceAfter: 4, createdAt: old },
  ],
  quotePurchases: [],
  orders: [{ id: 'o1', userId: 'u1', status: 'PENDING', amount: 5900, createdAt: old }],
  contentReports: [],
  deletionJobs: [],
  playUsage: [],
  trialUsage: [],
  referrals: [],
  waitlist: [],
  playPurchases: [],
  adminLoginAttempts: [],
}));
kvStore.set('emotime:shard:packs', shard({
  packs: [{ id: 'p1', userId: 'u1', status: 'READY', createdAt: old, frames: [] }],
  briefs: [],
}));
kvStore.set('emotime:shard:sheets', shard({
  sheets: [{ id: 's1', userId: 'u1', createdAt: old, variants: [], chosenKey: 'a' }],
}));
kvStore.set('emotime:shard:faces', shard({ faces: [] }));
kvStore.set('emotime:shard:prep', shard({ consistencyPreparations: [] }));

try {
  await waitForStub();
  const store = await import('../src/lib/store');
  const { migrateCloudflareToFirestore } = await import('../src/lib/store-migrate');

  // 1) 이관 전 전환 금지 — 빈 Firestore 로 시작하지 않는다
  await assert.rejects(
    store.withPaymentDB(() => true),
    (error: { code?: string }) => error.code === 'STORE_BUSY',
  );
  check('이관 전에는 결제 저장소가 STORE_BUSY 로 막힌다(빈 DB 시작 금지)', true);

  // 1-b) KV 읽기 장애도 '비었다'로 오인하지 않는다
  failGets = true;
  await assert.rejects(
    store.withPaymentDB(() => true),
    (error: { code?: string }) => error.code === 'STORE_BUSY',
  );
  failGets = false;
  check('CF KV 읽기 장애 시에도 빈 DB 를 만들지 않는다', true);

  // 2) dry-run 은 읽기만
  const dry = await migrateCloudflareToFirestore();
  check('dry-run 상태', dry.status === 'dry-run', JSON.stringify(dry.status));
  check('dry-run 은 대상이 비어 있다고 보고', dry.target === null);
  check('dry-run 원본 건수(users=2,orders=1,credits=3,packs=1,sheets=1)',
    dry.source?.counts.users === 2 && dry.source?.counts.orders === 1 && dry.source?.counts.credits === 3
    && dry.source?.counts.packs === 1 && dry.source?.counts.sheets === 1,
    JSON.stringify(dry.source?.counts));
  check('dry-run 은 CF KV 에 쓰지 않는다', puts === 0, `puts=${puts}`);

  // 3) apply → 이관 + 검증
  const applied = await migrateCloudflareToFirestore({ apply: true });
  check('apply 상태 migrated', applied.status === 'migrated', JSON.stringify(applied.status));
  check('원본/대상 체크섬 일치', applied.source?.sha256 === applied.target?.sha256);
  check('원본/대상 건수 일치', JSON.stringify(applied.differences) === '{}', JSON.stringify(applied.differences));
  check('이관 중에도 CF KV 쓰기 없음', puts === 0, `puts=${puts}`);

  // 4) 멱등 — 다시 실행해도 덮어쓰지 않는다
  const again = await migrateCloudflareToFirestore({ apply: true });
  check('재실행은 already-migrated', again.status === 'already-migrated', JSON.stringify(again.status));

  // 5) 이관 뒤 결제 저장소가 실제로 동작한다 (Firestore CAS)
  await store.withPaymentDB((db) => { db.orders.push({ id: 'o2', userId: 'u2', status: 'PAID', amount: 6900, createdAt: old } as never); });
  const afterPayment = await store.withPaymentDB((db) => db.orders.map((order) => order.id).join(','));
  check('이관 뒤 withPaymentDB 가 원자적으로 주문을 쓴다', afterPayment === 'o1,o2', String(afterPayment));

  // 6) 대상이 원본과 달라지면 덮어쓰지 않는다
  const divergent = await migrateCloudflareToFirestore({ apply: true });
  check('대상이 달라지면 target-has-different-data', divergent.status === 'target-has-different-data', JSON.stringify(divergent.status));
  check('불일치 항목을 orders 로 보고', divergent.differences.orders?.target === 2, JSON.stringify(divergent.differences));

  console.log(`\nStore migrate: ${pass} passed, ${failCount} failed`);
} finally {
  stub.kill();
}
if (failCount > 0) process.exitCode = 1;
