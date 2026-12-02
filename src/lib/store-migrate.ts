import { createHash } from 'node:crypto';
import { firestoreCas, firestoreReadSafe, hasFirestore, storeLabel } from '@/lib/firestore';
import { countStoreEntries, readCloudflareSnapshotRaw } from '@/lib/store';

// ─────────────────────────────────────────────────────────────
// Cloudflare KV 샤드 → Firestore 이관 (2026-12-02)
//
// 왜 필요한가
//   · 운영은 지금 CF KV 샤드(`emotime:shard:*`)에 저장한다. KV 는 CAS 가 없어
//     결제·유료 이행 경로(`withPaymentDB`)가 `STORE_BUSY` 로 차단돼 있다.
//   · Firestore 어댑터(청크 + updateTime CAS)는 이미 있지만, 샤드 형식({updatedAt,data})을
//     그대로 넣을 수는 없다. 운영 읽기 경로와 같은 병합 코드로 **평평한 스냅샷**을 만들어
//     한 번의 CAS 로 넣는 것이 이 모듈의 역할이다.
//
// 안전 원칙 (docs/PAYMENT_OPERATIONS.md §3)
//   · 쓰기 없이 원본을 읽어 미리 보여 준다(dry-run).
//   · 대상 Firestore 가 비어 있을 때만, 존재하지 않아야 한다는 선행조건(`version === ''`)으로 쓴다.
//   · 이미 같은 스냅샷이 있으면 다시 쓰지 않는다(멱등).
//   · 다른 데이터가 있으면 절대 덮어쓰지 않는다.
//   · 원본 CF KV 는 건드리지 않는다 → `STORE_BACKEND=auto` 로 되돌리면 즉시 롤백된다.
//   · 쓴 뒤 다시 읽어 체크섬·건수를 대조하고, 다르면 실패로 보고한다.
// ─────────────────────────────────────────────────────────────

export type StoreCounts = Record<string, number>;

export type MigrateStatus =
  /** CF KV 바인딩이 없어 원본을 읽을 수 없다 */
  | 'no-source'
  /** FIREBASE_* 가 없어 대상에 쓸 수 없다 */
  | 'no-target'
  /** 원본을 읽었고 아직 쓰지 않았다(미리보기) */
  | 'dry-run'
  /** 대상에 이미 같은 스냅샷이 있다 */
  | 'already-migrated'
  /** 이관 완료 + 읽기 검증 통과 */
  | 'migrated'
  /** 대상에 다른 데이터가 있다 — 덮어쓰지 않음(운영자 판단 필요) */
  | 'target-has-different-data'
  /** CAS 경합이 반복돼 쓰지 못했다 — 다시 실행하면 된다 */
  | 'conflict-retry'
  /** 쓴 뒤 검증이 맞지 않았다 — 조사 필요 */
  | 'verify-failed';

export interface MigrateSide {
  label: string;
  bytes: number;
  sha256: string;
  counts: StoreCounts;
}

export interface MigrateReport {
  status: MigrateStatus;
  dryRun: boolean;
  source: MigrateSide | null;
  target: MigrateSide | null;
  /** 건수가 다른 항목만 (원본 → 대상) */
  differences: Record<string, { source: number; target: number }>;
  message: string;
  at: string;
}

function sha256(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

export function sideOf(label: string, raw: string): MigrateSide {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    // search: 건수 대사만 생략하고 체크섬·바이트는 그대로 보고한다
  }
  return {
    label,
    bytes: Buffer.byteLength(raw, 'utf8'),
    sha256: sha256(raw),
    counts: countStoreEntries(parsed),
  };
}

function diffCounts(source: StoreCounts, target: StoreCounts): Record<string, { source: number; target: number }> {
  const out: Record<string, { source: number; target: number }> = {};
  for (const key of new Set([...Object.keys(source), ...Object.keys(target)])) {
    const a = source[key] ?? 0;
    const b = target[key] ?? 0;
    if (a !== b) out[key] = { source: a, target: b };
  }
  return out;
}

const CF_LABEL = 'cloudflare-kv:emotime:shard:*';

/**
 * CF KV → Firestore 이관. `apply=false` 면 아무것도 쓰지 않는다.
 *  · worker(운영)와 로컬 스크립트(scripts/migrate-cf-kv-to-firestore.mjs)가 같은 함수를 쓴다.
 */
export async function migrateCloudflareToFirestore(opts: { apply?: boolean } = {}): Promise<MigrateReport> {
  const apply = opts.apply === true;
  const at = new Date().toISOString();
  const base = { dryRun: !apply, differences: {}, at } as const;

  const source = await readCloudflareSnapshotRaw();
  if (!source) {
    return {
      ...base,
      status: 'no-source',
      source: null,
      target: null,
      message: 'Cloudflare KV(STORE_KV) 바인딩이 없어 원본 스냅샷을 읽을 수 없습니다.',
    };
  }
  const sourceSide = sideOf(CF_LABEL, source.raw);

  if (!hasFirestore()) {
    return {
      ...base,
      status: 'no-target',
      source: sourceSide,
      target: null,
      message: 'FIREBASE_PROJECT_ID/CLIENT_EMAIL/PRIVATE_KEY 가 없어 Firestore 에 쓸 수 없습니다.',
    };
  }

  let current = await firestoreReadSafe();
  const targetSide = current.raw ? sideOf(storeLabel(), current.raw) : null;

  if (current.raw === source.raw) {
    return {
      ...base,
      status: 'already-migrated',
      source: sourceSide,
      target: targetSide,
      message: '대상 Firestore 에 같은 스냅샷이 이미 있습니다. 다시 쓰지 않았습니다.',
    };
  }

  if (current.raw) {
    return {
      ...base,
      status: 'target-has-different-data',
      source: sourceSide,
      target: targetSide,
      differences: diffCounts(sourceSide.counts, targetSide!.counts),
      message: '대상 Firestore 에 다른 데이터가 있어 덮어쓰지 않았습니다. 운영자가 직접 대사해야 합니다.',
    };
  }

  if (!apply) {
    return {
      ...base,
      status: 'dry-run',
      source: sourceSide,
      target: targetSide,
      message: '원본을 읽었습니다. 대상은 비어 있습니다. 실제 쓰기는 하지 않았습니다.',
    };
  }

  // 대상이 비어 있을 때만(exists:false 선행조건) 쓴다. 경합하면 최신본을 다시 읽어 판단한다.
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt > 0) await new Promise((resolve) => setTimeout(resolve, 50 * attempt));
    if (attempt > 0) current = await firestoreReadSafe();
    if (current.raw === source.raw) {
      return {
        ...base,
        status: 'already-migrated',
        source: sourceSide,
        target: current.raw ? sideOf(storeLabel(), current.raw) : null,
        message: '다른 인스턴스가 같은 스냅샷을 먼저 썼습니다. 다시 쓰지 않았습니다.',
      };
    }
    if (current.raw) {
      return {
        ...base,
        status: 'target-has-different-data',
        source: sourceSide,
        target: sideOf(storeLabel(), current.raw),
        differences: diffCounts(sourceSide.counts, sideOf(storeLabel(), current.raw).counts),
        message: '쓰기 직전 대상에 다른 데이터가 생겨 덮어쓰지 않았습니다.',
      };
    }
    if (await firestoreCas(current.version, source.raw)) break;
  }

  const written = await firestoreReadSafe();
  if (written.raw !== source.raw) {
    const got = written.raw ? sideOf(storeLabel(), written.raw) : null;
    return {
      ...base,
      status: written.raw ? 'verify-failed' : 'conflict-retry',
      source: sourceSide,
      target: got,
      differences: got ? diffCounts(sourceSide.counts, got.counts) : {},
      message: written.raw
        ? '쓴 뒤 다시 읽은 스냅샷이 원본과 다릅니다. CF KV 원본은 그대로이므로 조사 후 재실행하세요.'
        : 'CAS 경합이 반복돼 쓰지 못했습니다. 잠시 후 다시 실행하세요.',
    };
  }

  return {
    ...base,
    status: 'migrated',
    source: sourceSide,
    target: sideOf(storeLabel(), written.raw),
    message: '이관 완료: 체크섬·건수가 원본과 일치합니다.',
  };
}
