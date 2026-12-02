// 앱 재실행 시 홈 복귀 판단(순수 함수). AppLaunchHome 이 사용한다.
const IDLE_MS = 30 * 60 * 1000;
export const HIDDEN_AT_KEY = 'emotihak_app_hidden_at';
const KEEP_PREFIXES = ['/studio', '/editor', '/checkout', '/billing', '/login', '/signup', '/admin'];

export function homeFor(pathname: string): string {
  return pathname === '/en' || pathname.startsWith('/en/') ? '/en' : '/';
}

export function shouldReturnHome(pathname: string, hiddenAt: number | null, now: number): boolean {
  if (hiddenAt === null || now - hiddenAt < IDLE_MS) return false;
  const path = pathname.replace(/^\/en(?=\/|$)/, '') || '/';
  if (path === '/') return false;
  return !KEEP_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

