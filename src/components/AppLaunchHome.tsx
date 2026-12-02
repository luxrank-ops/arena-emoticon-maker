'use client';

import { useEffect } from 'react';
import { isTWA } from '@/lib/twa';
import { HIDDEN_AT_KEY, homeFor, shouldReturnHome } from '@/lib/app-launch';

// 앱(플레이스토어 TWA·홈 화면 PWA)을 다시 열면 안드로이드가 마지막으로 보던 페이지를
// 그대로 복원한다. 사용자는 '처음 접속 = 홈'을 기대하므로, 앱 실행 환경에서
// 오래(IDLE_MS) 백그라운드에 있다가 다시 열리면 홈('/')으로 돌려보낸다.
// 작업 중 데이터가 탭에만 있는 흐름(사진 업로드·편집·결제·로그인)은 진행분 보호를 위해 제외한다.
function isAppMode(): boolean {
  if (typeof window === 'undefined') return false;
  if (isTWA()) return true;
  if (document.referrer.startsWith('android-app://')) return true;
  return window.matchMedia?.('(display-mode: standalone)').matches ?? false;
}

export function AppLaunchHome() {
  useEffect(() => {
    if (!isAppMode()) return;
    const onVisibility = () => {
      try {
        if (document.visibilityState === 'hidden') {
          sessionStorage.setItem(HIDDEN_AT_KEY, String(Date.now()));
          return;
        }
        const raw = sessionStorage.getItem(HIDDEN_AT_KEY);
        sessionStorage.removeItem(HIDDEN_AT_KEY);
        const hiddenAt = raw ? Number(raw) : null;
        const { pathname } = window.location;
        if (shouldReturnHome(pathname, Number.isFinite(hiddenAt) ? hiddenAt : null, Date.now())) {
          window.location.replace(homeFor(pathname));
        }
      } catch {
        // sessionStorage 를 못 쓰는 환경에서는 아무것도 하지 않는다.
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);
  return null;
}
