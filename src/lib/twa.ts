// TWA(Trusted Web Activity) environment detection.
// A TWA signal is an environment hint, never proof of a Play purchase.
// Keep rate limits and the KST daily AI fair-use quota enabled. Paid-app
// purchase/refund verification requires a separate Play licensing flow.
//
// Chrome 의 TWA 는 기본 UA 에 `TWA/` 토큰을 넣지 않는다(Chrome 이 UA 를 제어).
// 그래서 판별은 OR 신호로 한다:
//   ① UA `TWA/` 토큰(구형/커스텀 WebView 호환)
//   ② 앱 실행 referrer `android-app://com.emotihak.app`
//   ③ 시작 URL 의 `?src=play`
//   ④ 판별 성공 시 저장한 sessionStorage + `emotime_play=1` 쿠키(SSR/API 도 즉시 인식)
//   ⑤ 보조(비동기): standalone 표시 + `getInstalledRelatedApps()` 의 `com.emotihak.app`
//      — `display-mode: standalone` 단독은 홈 화면 PWA 오탐이므로 절대 쓰지 않는다.

export const PLAY_HEADER = 'x-emotihak-play';
/** TWA 로 판별된 세션에 남기는 쿠키 — 미들웨어가 요청 헤더로 정규화한다. */
export const PLAY_COOKIE = 'emotime_play';
/** sessionStorage 키(탭 세션 유지) — 쿠키와 같은 값을 쓴다. */
export const TWA_SESSION_KEY = 'emotime_play';
export const PLAY_APP_PACKAGE = 'com.emotihak.app';
export const PLAY_APP_REFERRER = `android-app://${PLAY_APP_PACKAGE}`;
export const PLAY_ENTRY_QUERY = 'src';
export const PLAY_ENTRY_VALUE = 'play';

export function uaIsTWA(ua: string): boolean {
  return /TWA\//i.test(ua ?? '');
}

/** `android-app://com.emotihak.app` (뒤에 / ? # 또는 끝)만 TWA 로 본다. */
export function referrerIsTWA(referrer: string | null | undefined): boolean {
  const value = (referrer ?? '').trim().toLowerCase();
  const prefix = PLAY_APP_REFERRER.toLowerCase();
  if (!value.startsWith(prefix)) return false;
  const next = value.charAt(prefix.length);
  return next === '' || next === '/' || next === '?' || next === '#';
}

/** 시작 URL 쿼리 `?src=play` (`URLSearchParams`). */
export function searchIsTWA(search: string | null | undefined): boolean {
  if (!search) return false;
  try {
    const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
    return params.getAll(PLAY_ENTRY_QUERY).some((value) => value.trim().toLowerCase() === PLAY_ENTRY_VALUE);
  } catch {
    return false;
  }
}

/** 요청 Cookie 헤더 또는 document.cookie 문자열에 `emotime_play=1` 이 있는지. */
export function cookieFlagIsTWA(cookieHeader: string | null | undefined): boolean {
  if (!cookieHeader) return false;
  return cookieHeader.split(';').some((part) => {
    const index = part.indexOf('=');
    if (index < 0) return false;
    return part.slice(0, index).trim() === PLAY_COOKIE && part.slice(index + 1).trim() === '1';
  });
}

/**
 * 서버(미들웨어·라우트 핸들러)용 TWA 판별.
 * OR 신호: `x-emotihak-play: 1` 헤더 · UA `TWA/` · `emotime_play=1` 쿠키 ·
 * referer `android-app://com.emotihak.app` · URL `?src=play`.
 * 환경 신호일 뿐 구매 자격이 아니다(자격은 playVerified 로만 판정).
 */
export function reqIsTWA(req: Request): boolean {
  const headers = req.headers;
  if (headers.get(PLAY_HEADER) === '1') return true;
  if (uaIsTWA(headers.get('user-agent') ?? '')) return true;
  if (cookieFlagIsTWA(headers.get('cookie'))) return true;
  if (referrerIsTWA(headers.get('referer'))) return true;
  try {
    const url = new URL(req.url);
    if (searchIsTWA(url.search)) return true;
  } catch {
    // URL 을 해석할 수 없으면 이 신호는 건너뛴다.
  }
  return false;
}

// ── 브라우저(클라이언트 컴포넌트) 판별 ─────────────────────────

export interface ClientTwaSignals {
  ua: string;
  referrer: string;
  search: string;
  storedFlag: boolean;
  cookieFlag: boolean;
}

/** 동기 신호 OR 판정(순수 함수 — 회귀 테스트용). standalone 단독은 포함하지 않는다. */
export function clientSignalsAreTWA(signals: ClientTwaSignals): boolean {
  return (
    uaIsTWA(signals.ua) ||
    referrerIsTWA(signals.referrer) ||
    searchIsTWA(signals.search) ||
    signals.storedFlag ||
    signals.cookieFlag
  );
}

function readStoredFlag(): boolean {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(TWA_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

function readCookieFlag(): boolean {
  try {
    return typeof document !== 'undefined' && cookieFlagIsTWA(document.cookie);
  } catch {
    return false;
  }
}

/** 판별 성공 시 sessionStorage + `emotime_play=1` 쿠키(Path=/; SameSite=Lax; Secure/HTTPS) 저장. */
function persistPlayFlag(): void {
  try {
    if (typeof sessionStorage !== 'undefined') sessionStorage.setItem(TWA_SESSION_KEY, '1');
  } catch {
    // 저장소를 쓸 수 없는 환경(시크릿 모드 등)에서는 이번 요청 판별만 유지한다.
  }
  try {
    if (typeof document !== 'undefined' && !cookieFlagIsTWA(document.cookie)) {
      const secure = typeof location !== 'undefined' && location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${PLAY_COOKIE}=1; Path=/; SameSite=Lax${secure}`;
    }
  } catch {
    // 쿠키를 쓸 수 없으면 클라이언트 신호만으로 동작한다.
  }
}

/** Browser-only helper; returns false during server rendering. */
export function isTWA(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const detected = clientSignalsAreTWA({
    ua: navigator.userAgent ?? '',
    referrer: typeof document !== 'undefined' ? document.referrer ?? '' : '',
    search: typeof location !== 'undefined' ? location.search ?? '' : '',
    storedFlag: readStoredFlag(),
    cookieFlag: readCookieFlag(),
  });
  if (detected) persistPlayFlag();
  return detected;
}

export interface RelatedAppInfo {
  platform?: string;
  id?: string;
  url?: string;
}

type NavigatorWithRelatedApps = Navigator & {
  getInstalledRelatedApps?: () => Promise<RelatedAppInfo[]>;
};

/** `getInstalledRelatedApps()` 결과에 `com.emotihak.app` 이 있는지. */
export function relatedAppIsTWA(apps: RelatedAppInfo[] | null | undefined): boolean {
  if (!Array.isArray(apps)) return false;
  return apps.some(
    (app) =>
      app?.id === PLAY_APP_PACKAGE ||
      (typeof app?.url === 'string' && (app.url.includes(`id=${PLAY_APP_PACKAGE}`) || app.url.includes(`://${PLAY_APP_PACKAGE}`))),
  );
}

/** 현재 표시 모드가 standalone 인지(보조 신호에서만 사용). */
export function isStandaloneDisplay(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(display-mode: standalone)').matches;
}

/**
 * 보조 비동기 판별. `getInstalledRelatedApps()` 는 Play 앱이 설치된 기기의
 * 일반 Chrome 탭에서도 값을 돌려주므로, standalone 표시(앱/PWA 창)일 때만 인정한다.
 * `display-mode: standalone` 단독으로는 판별하지 않는다(홈 화면 PWA 오탐 방지).
 */
export async function confirmTWAFromRelatedApps(): Promise<boolean> {
  if (typeof navigator === 'undefined') return false;
  const nav = navigator as NavigatorWithRelatedApps;
  if (typeof nav.getInstalledRelatedApps !== 'function') return false;
  if (!isStandaloneDisplay()) return false;
  try {
    return relatedAppIsTWA(await nav.getInstalledRelatedApps());
  } catch {
    return false;
  }
}

/**
 * 동기 신호 확인 후, 없으면 보조 신호(getInstalledRelatedApps)까지 확인하는
 * 클라이언트 확정 판별. 성공 시 sessionStorage + 쿠키에 기록한다.
 */
export async function detectTWA(): Promise<boolean> {
  if (isTWA()) return true;
  if (await confirmTWAFromRelatedApps()) {
    persistPlayFlag();
    return true;
  }
  return false;
}
