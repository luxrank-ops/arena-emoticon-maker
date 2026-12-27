// ─────────────────────────────────────────────────────────────
// /season 화면 진입 계측 — season_view (뮤즈1 1146 안)
//  · 기존에 퍼널에 /season 진입 자체를 세는 이벤트가 없었다(서버 컴포넌트라 track 호출 0건).
//    시즌팩 티저 클릭 → /season 도착 → 소품 선택 사이의 이탈을 볼 수 있게 한다.
//  · 값은 모두 저카디널리티·개인정보 없음. analytics.ts 의 기존 track() 그대로 PostHog + GA4 로 보낸다
//    (이벤트 이름이 GA4 규격(40자·영숫자/밑줄)을 그대로 만족해 별도 이름 매핑이 필요 없다).
//  · 속성 계산은 이 함수 하나만 한다 — 화면(SeasonPageViewTracker)과 테스트가 같은 함수를 쓴다.
// ─────────────────────────────────────────────────────────────

export type SeasonViewEventProps = {
  surface: 'season_page';
  pack_count: number;
  open_count: number;
  stages: string;
  anchor_pack: string;
  locale: 'ko' | 'en';
};

export type SeasonViewEntry = { id: string; stage: string };

/** URL 해시(#christmas 등)가 이 화면에 있는 팩 id 면 그 id, 아니면 'none'. */
export function seasonAnchorPackFromHash(hash: string, packIds: readonly string[]): string {
  const raw = String(hash ?? '').replace(/^#/, '').trim();
  if (!raw) return 'none';
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    /* 깨진 인코딩은 원문으로 비교 */
  }
  return packIds.includes(decoded) ? decoded : 'none';
}

/**
 * season_view 속성 계산.
 *  · pack_count: 노출 팩 수 · open_count: 오픈 중 팩 수
 *  · stages: 팩별 단계 콤마 결합(season_teaser_view 와 같은 방식)
 *  · anchor_pack: 해시로 특정 팩에 바로 들어온 경우 그 pack id, 없으면 'none'
 */
export function seasonViewEventProps(
  views: ReadonlyArray<SeasonViewEntry>,
  locale: 'ko' | 'en',
  hash = '',
): SeasonViewEventProps {
  return {
    surface: 'season_page',
    pack_count: views.length,
    open_count: views.filter((view) => view.stage === 'open').length,
    stages: views.map((view) => view.stage).join(','),
    anchor_pack: seasonAnchorPackFromHash(hash, views.map((view) => view.id)),
    locale,
  };
}
