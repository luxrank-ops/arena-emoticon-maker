// Cloudflare KV 샤드 → Firestore 이관 CLI (운영자용)
//
//   # 1) 미리보기 (쓰기 없음)
//   npx tsx scripts/migrate-cf-kv-to-firestore.ts --sa /path/service-account.json
//
//   # 2) 실제 이관 (대상 Firestore 가 비어 있을 때만 씀)
//   npx tsx scripts/migrate-cf-kv-to-firestore.ts --sa /path/service-account.json --apply
//
// 필요한 값
//   · CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID  (KV 읽기 전용이면 충분)
//   · KV_NAMESPACE_ID (기본값: 이모티학 운영 네임스페이스)
//   · 서비스 계정 JSON 파일 (--sa) — project_id/client_email/private_key 사용
//
// 안전장치
//   · 원본 CF KV 는 **읽기만** 한다(put 호출 시 즉시 예외).
//   · 대상 Firestore 가 비어 있지 않으면 덮어쓰지 않고 target-has-different-data 로 끝난다.
//   · 같은 스냅샷이 이미 있으면 다시 쓰지 않는다(멱등).
//   · 쓴 뒤 다시 읽어 SHA-256·건수를 대조한다.
import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const getFlag = (name: string) => {
  const idx = args.indexOf(`--${name}`);
  return idx >= 0 ? args[idx + 1] : undefined;
};
const apply = args.includes('--apply');
const saPath = getFlag('sa') || process.env.GOOGLE_APPLICATION_CREDENTIALS;

if (!saPath) {
  console.error('서비스 계정 JSON 경로가 필요합니다: --sa /path/service-account.json');
  process.exit(2);
}

const sa = JSON.parse(readFileSync(saPath, 'utf8')) as { project_id?: string; client_email?: string; private_key?: string };
if (!sa.project_id || !sa.client_email || !sa.private_key) {
  console.error('서비스 계정 JSON 에 project_id/client_email/private_key 가 없습니다.');
  process.exit(2);
}

const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
const namespace = process.env.KV_NAMESPACE_ID || 'cf10a2fa249a4c80b1163ea04948162e';
if (!token || !account) {
  console.error('CLOUDFLARE_API_TOKEN 과 CLOUDFLARE_ACCOUNT_ID 가 필요합니다.');
  process.exit(2);
}

process.env.FIREBASE_PROJECT_ID = sa.project_id;
process.env.FIREBASE_CLIENT_EMAIL = sa.client_email;
process.env.FIREBASE_PRIVATE_KEY = sa.private_key;
process.env.STORE_BACKEND = 'firestore';
process.env.DATA_DIR ||= `/tmp/emotime-migrate-${Date.now()}`;

const base = `https://api.cloudflare.com/client/v4/accounts/${account}/storage/kv/namespaces/${namespace}`;
const headers = { authorization: `Bearer ${token}` };

let writes = 0;
const adapter = {
  async get(key: string): Promise<string | null> {
    const res = await fetch(`${base}/values/${encodeURIComponent(key)}`, { headers });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`cloudflare kv get ${res.status} (${key})`);
    return await res.text();
  },
  async put(): Promise<void> {
    writes += 1;
    throw new Error('이관 스크립트는 CF KV 에 쓰지 않습니다.');
  },
};
// store.ts 의 getCFKV() 가 이 바인딩을 본다 (worker 의 STORE_KV 와 같은 인터페이스)
(globalThis as unknown as { STORE_KV: unknown }).STORE_KV = adapter;

const { migrateCloudflareToFirestore } = await import('../src/lib/store-migrate');

const report = await migrateCloudflareToFirestore({ apply });
console.log(JSON.stringify(report, null, 2));
if (writes > 0) console.error(`경고: CF KV put 호출 ${writes}회 감지`);
if (report.source) {
  console.log('\n원본 건수:', Object.entries(report.source.counts).filter(([, n]) => n > 0).map(([k, n]) => `${k}=${n}`).join(' '));
}
if (Object.keys(report.differences).length > 0) {
  console.log('불일치:', JSON.stringify(report.differences));
}

const failed = !['dry-run', 'migrated', 'already-migrated'].includes(report.status) || writes > 0;
process.exit(failed ? 1 : 0);
