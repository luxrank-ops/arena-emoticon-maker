import { permanentRedirect } from 'next/navigation';
import { getLocale } from '@/lib/i18n/server';
import { localizedPath } from '@/lib/i18n/locale';

export const dynamic = 'force-dynamic';

/**
 * /shop 은 팩 상세의 상위 경로라 외부 링크·북마크로 자주 들어온다.
 * 페이지를 따로 두지 않고 정본인 오리지널 12컷 팩(/shop/original)으로 보낸다.
 *  · 308(permanentRedirect) — 이 경로는 앞으로도 팩 목록이 아니라 정본으로 고정된다.
 *  · /en/shop 으로 들어온 경우 영어 경로(/en/shop/original)를 유지한다.
 */
export default async function ShopIndexPage() {
  const locale = await getLocale();
  permanentRedirect(localizedPath(locale, '/shop/original'));
}
