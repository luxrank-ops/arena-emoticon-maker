// ─────────────────────────────────────────────────────────────
// 결제 저장소가 준비되지 않은 상태의 /checkout/[orderId] 회귀 테스트 (실서버, 빌드 산출물 필요)
//
//  · 운영(Cloudflare KV 단독 = 원자적 CAS 없음)에서는 withPaymentDB() 가 StoreBusyError 로 거절한다.
//    그때 /checkout/<아무 id> 가 Next 기본 500(전역 에러 바운더리)이 아니라
//    "결제 준비 중" 안내를 HTTP 200 으로 보여 주는지 실제 `next start` 로 확인한다.
//  · 준비: 먼저 `npm run build` (CI 는 Build 단계 다음에 실행)
//  · 실행: npm run test:checkout:cold
// ─────────────────────────────────────────────────────────────
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const PORT = Number(process.env.COLD_CHECKOUT_PORT || 3187);
const BASE = `http://127.0.0.1:${PORT}`;
const ORDER_ID = 'test-preview';

if (!existsSync(join(ROOT, '.next'))) {
  console.error('✖ .next 빌드 산출물이 없습니다. 먼저 `npm run build` 를 실행하세요.');
  process.exit(1);
}

const dataDir = mkdtempSync(join(tmpdir(), 'emotihak-cold-store-'));
const server = spawn(process.execPath, [join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next'), 'start', '-H', '127.0.0.1', '-p', String(PORT)], {
  cwd: ROOT,
  env: {
    ...process.env,
    NODE_ENV: 'production',
    DEMO_MODE: '1',
    // 결제 저장소를 일부러 "준비되지 않은" 상태로 만든다 (원격 CAS 저장소 없음).
    STORE_BACKEND: 'file',
    DATA_DIR: dataDir,
    PAYMENT_PROVIDER: 'mock',
    RATE_LIMIT_DISABLED: '1',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

let serverLog = '';
server.stdout.on('data', (chunk) => { serverLog += chunk.toString(); });
server.stderr.on('data', (chunk) => { serverLog += chunk.toString(); });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitForServer() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`${BASE}/api/health`);
      if (res.ok) return true;
    } catch {
      /* 아직 기동 중 */
    }
    await sleep(500);
  }
  return false;
}

let failed = false;
function check(name, condition, detail = '') {
  if (condition) {
    console.log(`  ✔ ${name}`);
  } else {
    console.error(`  ✖ ${name}${detail ? ` — ${detail}` : ''}`);
    failed = true;
  }
}

try {
  if (!(await waitForServer())) {
    console.error('✖ 서버가 기동하지 않았습니다.\n' + serverLog.slice(-2000));
    process.exit(1);
  }

  const res = await fetch(`${BASE}/checkout/${ORDER_ID}`);
  const html = await res.text();
  console.log(`[cold payment store] GET /checkout/${ORDER_ID} → ${res.status}`);

  check('HTTP 200 (500 이 아니다)', res.status === 200, `status=${res.status}`);
  check('"결제 준비 중" 안내가 보인다', html.includes('결제 준비 중'));
  check('전역 500 에러 화면이 아니다', !html.includes('잠깐 문제가 생겼어요'));
  check('고객문의 메일이 보인다', html.includes('support@emotihak.com'));
  check('요금제 링크가 보인다', html.includes('href="/pricing"'));

  // 저장소 상태는 여전히 관측 가능해야 한다(안내 화면이 장애를 숨기지 않는다).
  const status = await fetch(`${BASE}/api/checkout/status?orderId=probe-abc-1`);
  const body = await status.json().catch(() => ({}));
  check('상태 API 는 STORE_BUSY 로 응답한다', status.status === 503 && body?.error?.code === 'STORE_BUSY', JSON.stringify(body).slice(0, 160));

  console.log(failed ? '\n✖ cold payment store: 실패' : '\n✅ cold payment store: 통과');
} finally {
  server.kill('SIGTERM');
  rmSync(dataDir, { recursive: true, force: true });
}

// 서버 종료를 잠깐 기다린 뒤 결과로 끝낸다.
await sleep(300);
process.exit(failed ? 1 : 0);
