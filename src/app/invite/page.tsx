import type { Metadata } from 'next';
import { InvitePanel } from '@/components/referral/InvitePanel';
import { referralSummaryFor } from '@/lib/referral';
import { getCurrentUser } from '@/lib/session';
import { getLocale } from '@/lib/i18n/server';
import { tr } from '@/lib/i18n/locale';
import { pageAlternates } from '@/lib/seo';

export const dynamic = 'force-dynamic';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const title = tr(locale, '친구 초대 — 이모티학', 'Invite friends — EmotiHak');
  const description = tr(
    locale,
    '친구에게 4컷 워터마크 미리보기를 공유하세요. 신규 크레딧 보상 없이 함께 만들 수 있어요.',
    'Share a one-time free 4-cut watermarked preview with friends. No new credit rewards.',
  );
  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      url: '/invite',
      images: [{ url: '/og/emotihak-og.png', width: 1200, height: 630, alt: title }],
    },
    twitter: { card: 'summary_large_image', title, description, images: ['/og/emotihak-og.png'] },
    alternates: await pageAlternates('/invite'),
  };
}

export default async function InvitePage() {
  const [user, locale] = await Promise.all([getCurrentUser(), getLocale()]);
  const summary = await referralSummaryFor(user.id);
  return (
    <section className="mx-auto w-full max-w-xl px-4 py-8 sm:py-12">
      <div className="card p-6 sm:p-8">
        <span className="chip !border-primary/20 !bg-primary/10 !text-primary-dark">
          {tr(locale, '친구에게 공유', 'Share with friends')}
        </span>
        <h1 className="mt-4 break-keep text-2xl font-black leading-tight sm:text-3xl">
          {tr(locale, '우리 같이 이모티콘 만들어요', 'Create stickers together')}
        </h1>
        <p className="mt-2 break-keep text-sm leading-relaxed text-sub">
          {tr(
            locale,
            '친구도 무료 4컷 미리보기로 시작할 수 있어요. 신규 초대 적립은 종료했지만 기존 보상과 이미 기록된 약속은 보존합니다.',
            'Friends can start with a one-time free 4-cut preview. New referral credit rewards have ended; existing rewards and recorded commitments are preserved.',
          )}
        </p>
        <div className="mt-6">
          <InvitePanel locale={locale} summary={summary} />
        </div>
      </div>
    </section>
  );
}
