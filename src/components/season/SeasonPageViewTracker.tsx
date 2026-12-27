'use client';

import { useEffect, useRef } from 'react';
import { track } from '@/lib/analytics';
import { seasonViewEventProps, type SeasonViewEntry } from '@/lib/season-analytics';

// ─────────────────────────────────────────────────────────────
// /season 페이지 진입 1회 계측 — season_view (뮤즈1 1146 안)
//  · 서버 컴포넌트인 season/page.tsx 는 track() 을 부를 수 없어 클라이언트 껍데기에서 보낸다.
//  · 마운트 시 1회만(ref 가드) — StrictMode 의 effect 2회 실행·리렌더로 중복 전송하지 않는다.
//  · 해시(#christmas 등)는 서버로 오지 않으므로 브라우저에서 읽어 anchor_pack 으로 싣는다.
//  · 속성 계산은 season-analytics.ts 의 seasonViewEventProps 하나만 쓴다(테스트가 같은 함수를 검증).
// ─────────────────────────────────────────────────────────────
export function SeasonPageViewTracker({
  views,
  locale,
}: {
  /** 노출 팩의 최소 정보(id·stage)만 — 서버가 seasonViews() 결과에서 잘라 넘긴다 */
  views: ReadonlyArray<SeasonViewEntry>;
  locale: 'ko' | 'en';
}) {
  const sentRef = useRef(false);

  useEffect(() => {
    if (sentRef.current) return;
    sentRef.current = true;
    const props = seasonViewEventProps(views, locale, window.location.hash);
    track('season_view', props);
  }, [views, locale]);

  return null;
}
