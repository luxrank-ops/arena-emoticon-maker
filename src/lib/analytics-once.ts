// ─────────────────────────────────────────────────────────────
// 1회성 분석 이벤트 중복 송신 방지 가드
//  · useRef 만으로는 새로고침·리마운트 때 초기화되어 같은 이벤트가 다시 나간다.
//  · sessionStorage 에 1회 마커와 시도(attempt) id 를 둔다 — 탭 세션 동안 유지되고
//    새로고침·리마운트 후에도 같은 키는 다시 보내지 않는다.
//  · sessionStorage 가 차단된 환경(접근 시 예외)에서도 크래시 없이 동작한다
//    — 저장이 안 되면 ref 가드만으로 같은 마운트 안 중복을 막는다.
// ─────────────────────────────────────────────────────────────

export interface OnceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const TRACKED_PREFIX = 'emotihak:tracked:v1:';
const ATTEMPT_PREFIX = 'emotihak:attempt:v1:';

/** 브라우저 세션 저장소를 안전하게 돌려준다 — 접근이 막혀 throw 하면 null. */
export function browserSessionStorage(): OnceStorage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function trackedOnceKey(scope: string, parts: readonly string[]): string {
  return `${TRACKED_PREFIX}${scope}:${parts.join(':')}`;
}

/** 이미 보냈는지 — 저장소가 없거나 읽기가 막혔으면 false(아직 안 보냄으로 간주). */
export function hasTrackedOnce(
  scope: string,
  parts: readonly string[],
  storage: OnceStorage | null = browserSessionStorage(),
): boolean {
  try {
    if (!storage) return false;
    return storage.getItem(trackedOnceKey(scope, parts)) === '1';
  } catch {
    return false;
  }
}

/** 보냈다고 표시 — 저장소가 막혀 있으면 조용히 넘어간다. */
export function markTrackedOnce(
  scope: string,
  parts: readonly string[],
  storage: OnceStorage | null = browserSessionStorage(),
): void {
  try {
    storage?.setItem(trackedOnceKey(scope, parts), '1');
  } catch {
    /* 저장 차단 환경: ref 가드가 마운트 안 중복을 막는다 */
  }
}

/**
 * 같은 탭 세션·같은 대상의 시도(attempt) id.
 *  · 새로고침해도 sessionStorage 에 남아 같은 값 → 이벤트의 event_id 가 안정적이다.
 *  · 저장소가 막혀 있으면 매번 새 id 를 돌려준다(크래시 없음).
 */
export function attemptIdOnce(
  scope: string,
  parts: readonly string[],
  storage: OnceStorage | null = browserSessionStorage(),
): string {
  const key = `${ATTEMPT_PREFIX}${scope}:${parts.join(':')}`;
  const fresh = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    if (!storage) return fresh();
    const existing = storage.getItem(key);
    if (existing) return existing;
    const created = fresh();
    storage.setItem(key, created);
    return created;
  } catch {
    return fresh();
  }
}
