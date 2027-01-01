import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { PLAY_COOKIE, PLAY_HEADER, cookieFlagIsTWA, reqIsTWA } from '@/lib/twa';
import { LOCALE_HEADER, localeFromPathname, withoutLocalePrefix } from '@/lib/i18n/locale';

export const SID_COOKIE = 'emotime_sid';

function isSecureRequest(req: NextRequest): boolean {
  const forwarded = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  if (forwarded) return forwarded === 'https';
  return req.nextUrl.protocol === 'https:';
}

export function middleware(req: NextRequest) {
  const existing = req.cookies.get(SID_COOKIE)?.value;
  const sid = existing ?? crypto.randomUUID();
  const locale = localeFromPathname(req.nextUrl.pathname);

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set(LOCALE_HEADER, locale);
  if (!existing) {
    const cookie = requestHeaders.get('cookie');
    requestHeaders.set('cookie', `${SID_COOKIE}=${sid}${cookie ? `; ${cookie}` : ''}`);
  }
  // TWA(Play 앱) 환경 신호를 정규화 헤더로 전달한다 — UA `TWA/` 토큰,
  // referer `android-app://com.emotihak.app`, `?src=play`, `emotime_play=1` 쿠키.
  // UA·신호는 구매 증명이 아니며, 세션 해석은 크레딧 무차감 플래그만 부여하고
  // 속도·AI 공정 이용 제한은 유지한다. 실제 유료 앱 권한 검증은 Play 라이선스 확인이 별도로 필요하다.
  const isPlay = reqIsTWA(req);
  const hasPlayCookie = cookieFlagIsTWA(req.headers.get('cookie'));
  if (isPlay) {
    requestHeaders.set(PLAY_HEADER, '1');
  } else {
    requestHeaders.delete(PLAY_HEADER);
  }

  // Keep one implementation per page while preserving /en in the browser and on shared links.
  // Locale is carried in a trusted request header so server and client components share the same copy.
  const res = locale === 'en'
    ? NextResponse.rewrite(new URL(withoutLocalePrefix(req.nextUrl.pathname) + req.nextUrl.search, req.url), { request: { headers: requestHeaders } })
    : NextResponse.next({ request: { headers: requestHeaders } });
  if (!existing) {
    res.cookies.set(SID_COOKIE, sid, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 180,
    });
  }
  // 앱 진입 신호(UA·referrer·?src=play)를 본 요청에서 처음 봤다면 응답 쿠키로 남겨
  // 이후 SSR·API 요청에서도 즉시 TWA 로 인식하게 한다(세션 쿠키, Path=/; SameSite=Lax; Secure on HTTPS).
  if (isPlay && !hasPlayCookie) {
    res.cookies.set(PLAY_COOKIE, '1', {
      path: '/',
      sameSite: 'lax',
      secure: isSecureRequest(req),
    });
  }
  return res;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico).*)'],
};
