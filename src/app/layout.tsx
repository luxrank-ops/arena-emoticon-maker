import type { Metadata, Viewport } from 'next';
import './globals.css';
import { SiteHeader } from '@/components/SiteHeader';
import { SiteFooter } from '@/components/SiteFooter';
import { BottomNav } from '@/components/BottomNav';
import { AnalyticsProvider } from '@/components/analytics/AnalyticsProvider';
import { GoogleAnalytics } from '@/components/analytics/GoogleAnalytics';
import { PwaRegistration } from '@/components/PwaRegistration';
import { AppLaunchHome } from '@/components/AppLaunchHome';
import { InviteCapture } from '@/components/referral/InviteCapture';
import { getLocale } from '@/lib/i18n/server';
import { tr } from '@/lib/i18n/locale';

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  // 첫 방문자가 '캐릭터 그림 앱'이 아니라 '내 실사진 이모티콘 앱'임을 검색·공유 문구에서 바로 알 수 있게 한다(2026-12-01 사용자 지시).
  const title = tr(locale, '이모티학 · 내 실제 사진 그대로 12컷 이모티콘', 'EmotiHak · Your real photo, a 12-cut sticker pack');
  const description = tr(
    locale,
    '캐릭터 그림이 아니라 내 사진 그대로 12컷 이모티콘. 얼굴·반려동물 사진 한 장을 배경만 오려 단톡방 짤로 만들어요. 무료 4컷으로 먼저 확인하고 그 팩 하나만 1회 결제 — 구독 없음.',
    'No cartoon characters: your real photo, cut out into a 12-cut sticker pack. Check 4 cuts free, then pay once for that pack — no subscription.',
  );
  return {
  metadataBase: new URL('https://emotihak.com'),
  title,
  description,
  keywords: locale === 'en'
    ? ['real photo sticker maker', 'photo stickers', 'personal emoticons', 'custom reaction stickers', 'EmotiHak']
    : ['실사진 이모티콘', '내 사진 이모티콘', '사진 그대로 이모티콘', '캐릭터 그림 없는 이모티콘', '얼굴 사진 이모티콘', '반려동물 이모티콘', '이모티콘 만들기', '카카오 이모티콘'],
  openGraph: {
    title,
    description,
    type: 'website',
    locale: locale === 'en' ? 'en_US' : 'ko_KR',
    siteName: tr(locale, '이모티학', 'EmotiHak'),
    url: '/',
    images: [
      {
        url: '/og/emotihak-og.png',
        width: 1200,
        height: 630,
        alt: tr(
          locale,
          '이모티학 — 내 실제 사진 그대로 12컷 이모티콘 (캐릭터 그림 아님)',
          'EmotiHak — your real photo, 12 sticker cuts (not a cartoon)',
        ),
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title,
    description,
    images: ['/og/emotihak-og.png'],
  },
  alternates: { languages: { 'ko-KR': '/', 'en-US': '/en' } },
  robots: { index: true, follow: true },
  verification: {
    google: 'lrB1CBJAO7vWKLVV5KuNM-6qrDfY06GRAP1daWMikjE',
  },
  // PWA / 플레이스토어(TWA) 준비
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: tr(locale, '이모티학', 'EmotiHak'),
  },
  formatDetection: { telephone: false },
  other: {
    'mobile-web-app-capable': 'yes',
    themeColor: '#6E29F5',
  },
  };
}

// 홈 화면(PWA)·엣지투엣지 기기에서 하단 바가 안전 영역(safe-area-inset-bottom)을 피하도록 한다.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#6E29F5',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const locale = await getLocale();
  return (
    <html lang={locale}>
      <head>
        {/* GA4 — 마케팅 채널·전환 측정 (측정 ID: G-47XFW9HYF9) */}
        <GoogleAnalytics />
        {/* 이모티콘 대사 레터링 폰트 — 첫 미리보기부터 같은 서체(주아)로 그린다 */}
        {/* 기본 서체(동글 손글씨)만 미리 받는다 — 나머지 3종은 고를 때 받는다. */}
        <link rel="preload" href="/fonts/EmotiHakRound.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
      </head>
      {/* 본문 하단 여백 = 하단 고정 바 높이(3.375rem) + 안전 영역. 바가 콘텐츠를 가리지 않게 한다. */}
      <body className="flex min-h-screen flex-col pb-[calc(4.25rem_+_env(safe-area-inset-bottom))] lg:pb-0">
        <AnalyticsProvider>
          <PwaRegistration />
          <AppLaunchHome />
          <InviteCapture />
          <SiteHeader />
          <main className="flex-1">{children}</main>
          <SiteFooter />
          <BottomNav locale={locale} />
        </AnalyticsProvider>
      </body>
    </html>
  );
}
