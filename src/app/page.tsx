import Link from 'next/link';
import { Camera, ChevronRight, MessageCircle, Package, Sparkles } from 'lucide-react';
import { ACCESSORIES } from '@/lib/accessories';
import { getLocale } from '@/lib/i18n/server';
import { EnglishLanding } from '@/components/home/EnglishLanding';
import { getCurrentUser } from '@/lib/session';
import { aiAccess, canUseAiGeneration } from '@/lib/admin-access';
import { PRICE_TIERS } from '@/lib/pricing';
import { SeasonTeaser } from '@/components/season/SeasonTeaser';
import { seasonQueryString, seasonTeaserViews, seasonTimeContext } from '@/lib/season';
import { pageMetadata } from '@/lib/seo';
import { PHOTO_SAMPLES, STYLE_TILES } from '@/lib/photo-samples';
import { RealPhotoPack } from '@/components/samples/RealPhotoPack';
import { PhotoSampleStrip } from '@/components/samples/PhotoSampleStrip';

// 홈 스타일 스트립 — '실사 짤'과 그림이 거의 같은 '실사 포토' 타일은 빼고 4개만 보여 준다.
// (무료 7가지 전체는 /studio/upload 의 스타일 단계에서 고른다. 유료 11종은 과거 Pro 구매자 전용)

const HOME_STYLE_TILES = STYLE_TILES.filter((tile) => tile.tone !== 'caricature').slice(0, 4);

// 홈은 layout 의 기본 title·description·OG 를 그대로 쓰고, canonical 만 자기 참조로 고정한다.
export async function generateMetadata() {
  return pageMetadata({ path: '/' });
}

const steps = [
  { number: '01', title: '만들 팩 고르기', text: '기본 감정 팩, 2인 케미, 반려동물 집사 밈 중에서 골라요.' },
  { number: '02', title: '사진 한 장 올리기', text: '얼굴이 잘 보이는 정면 사진 한 장이면 돼요. 2인 케미·커플 팩만 두 장이 필요해요.' },
  { number: '03', title: '4컷 먼저 확인', text: '고른 스타일로 4컷을 먼저 그려 드려요. 워터마크가 있어요.' },
  { number: '04', title: '12컷 완성·저장', text: '마음에 들면 잠금 해제로 나머지 8컷까지 받아 카톡에 보내요.' },
];
const questions = [
  { q: '사진은 어떻게 사용되나요?', a: '사진은 이 탭에 임시 보관되고, 생성 전 확인과 이미지 생성 시 Google Gemini로 전송됩니다. 원본 사진은 서버에 저장하지 않으며 생성된 시안과 컷은 보관됩니다.' },
  { q: '몇 장을 만들 수 있고 비용은 얼마인가요?', a: '무료로 앞 4컷을 워터마크 미리보기로 먼저 확인할 수 있어요. 결제 후에는 나머지 8컷까지 그려 지정한 12컷 팩을 완성합니다. 마음에 들면 단건 팩 완성권 5,900원(2인 케미 7,900원 · 반려동물 6,900원)으로 그 팩만 잠금 해제합니다. 지정한 팩의 최초 고화질 완성과 PNG·ZIP 저장이 포함되며 충전 잔액·크레딧 지급·구독·자동 갱신은 없습니다.' },
  { q: '사진을 다시 올려야 하나요?', a: '사진은 이 브라우저 탭에만 임시 보관됩니다. 탭을 닫거나 다른 기기에서 열면 시안을 만들 때 사용한 같은 사진을 다시 올려 주세요.' },
  { q: '카카오톡에서 사용할 수 있나요?', a: '내려받은 PNG나 GIF를 채팅방에 사진으로 보낼 수 있습니다. 카카오 이모티콘 스토어 정식 출품과 심사 통과는 별개이며 보장되지 않습니다.' },
];

export default async function LandingPage({
  searchParams,
}: {
  searchParams?: Promise<{ preview?: string; at?: string }>;
} = {}) {
  const [locale, user, params] = await Promise.all([
    getLocale(),
    getCurrentUser(),
    searchParams ?? Promise.resolve({} as { preview?: string; at?: string }),
  ]);
  // 시즌팩 커밍순 — 오픈 전에는 D-day 카운트다운, 오픈일 00:00(KST)부터 자동으로 '오픈'.
  const seasonTime = seasonTimeContext(params);
  const seasonViews = seasonTeaserViews(seasonTime.now, seasonTime.preview);
  const seasonQuery = seasonQueryString(seasonTime);
  const seasonNowIso = seasonTime.now.toISOString();
  // AI 스튜디오가 관리자 전용으로 잠겨 있는 동안에는 첫 화면이 막다른 길이 되지 않게
  // 지금 100% 동작하는 대사 스튜디오로 주 CTA 를 안내한다.
  const aiEnabled = canUseAiGeneration(user);
  // 일반 방문자에게는 '4컷 무료 미리보기 → 12컷 완성'이 열려 있다 — 첫 화면에서 그 사실을 분명히 알린다.
  const trial = aiAccess(user) === 'trial';
  if (locale === 'en') {
    return (
      <>
        <EnglishLanding aiEnabled={aiEnabled} />
        <SeasonTeaser views={seasonViews} nowIso={seasonNowIso} locale="en" query={seasonQuery} />
      </>
    );
  }

  // 첫 화면 바로가기 4카드 — 앱의 핵심 기능을 한 화면에서 한 번의 탭으로.
  // (긴 설명은 카드 아래 섹션으로 내리고, 여기서는 '무엇을 할 수 있는지'만 보여 준다.)
  const shortcuts = [
    {
      icon: Camera,
      tile: 'from-[#8B5CF6] to-[#6E29F5]',
      glow: 'shadow-[0_10px_22px_-12px_rgba(110,41,245,0.85)]',
      title: '내 사진 바로 스티커',
      desc: 'AI 없이 사진 그대로 바로 저장',
      cta: '무료로 시작',
      href: '/studio/photo',
      badge: '무료',
      badgeClass: 'border-mint/25 bg-mint/10 text-mint',
    },
    {
      icon: Sparkles,
      tile: 'from-[#6E29F5] via-[#A855F7] to-[#FF4D8D]',
      glow: 'shadow-[0_10px_22px_-12px_rgba(168,85,247,0.85)]',
      title: '실사진 이모티콘 12컷',
      desc: '내 사진·우리 애 사진 그대로',
      cta: aiEnabled ? (trial ? '4컷 무료로 미리보기' : '내 사진으로 만들기') : 'AI 스튜디오 (준비 중)',
      href: aiEnabled ? '/studio/upload' : '/studio/photo',
      badge: '12컷',
      badgeClass: 'border-primary/20 bg-primary/[0.07] text-primary-dark',
    },
    {
      icon: MessageCircle,
      tile: 'from-[#FF9F5A] to-[#FF4D8D]',
      glow: 'shadow-[0_10px_22px_-12px_rgba(255,77,141,0.8)]',
      title: '오늘 쓸 톡 답장',
      desc: '대화 넣으면 답장 컷 추천',
      cta: '답장 찾기',
      href: '/reply',
      badge: '',
      badgeClass: '',
    },
    {
      icon: Package,
      tile: 'from-[#5EEAD4] to-[#0E9F6E]',
      glow: 'shadow-[0_10px_22px_-12px_rgba(14,159,110,0.75)]',
      title: '내 이모티콘·굿즈',
      desc: '만든 팩 확인·편집·다운로드',
      cta: '내 팩 열기',
      href: '/studio/packs',
      badge: '',
      badgeClass: '',
    },
  ];

  // 첫 화면 주 CTA — AI 스튜디오가 잠겨 있어도 사진 그대로 만드는 무료 경로가 막다른 길이 되지 않게 한다.
  const primaryHref = aiEnabled ? '/studio/upload' : '/studio/photo';
  const primaryLabel = aiEnabled
    ? trial
      ? '내 사진으로 무료 4컷 만들기'
      : '내 사진으로 12컷 만들기'
    : '내 사진 그대로 스티커 만들기';

  const moreLinkClass =
    'rounded-full border border-line/80 bg-white/70 px-2.5 py-1 text-[10.5px] font-bold text-sub transition hover:border-primary/35 hover:bg-white hover:text-primary-dark';

  return (
    <div className="overflow-hidden">
      {/* ── 첫 화면: 바로가기 메뉴판 ─────────────────────────────── */}
      <section className="relative isolate overflow-hidden" aria-labelledby="start-title">
        <div aria-hidden="true" className="mesh-hero pointer-events-none absolute inset-0 -z-10" />
        <div aria-hidden="true" className="hero-grid pointer-events-none absolute inset-0 -z-10" />

        <div className="wrap relative pb-9 pt-7 sm:pb-12 sm:pt-11">
          <div className="grid items-center gap-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,468px)] lg:gap-9">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/80 py-1.5 pl-2 pr-3.5 text-[11px] font-black text-primary-dark shadow-[0_8px_20px_-16px_rgba(53,25,120,0.6)] backdrop-blur">
                <span aria-hidden="true" className="grid h-5 w-5 place-items-center rounded-full brand-gradient text-[9px] text-white">
                  ✦
                </span>
                캐릭터 그림 NO · 내 실제 사진 그대로
              </span>

              <h1
                id="start-title"
                className="mt-4 break-keep text-[2rem] font-extrabold leading-[1.16] tracking-[-0.04em] text-ink sm:text-[2.7rem] lg:text-[3.05rem]"
              >
                내 실제 사진 그대로
                <br />
                <span className="text-gradient">12컷 이모티콘</span>
              </h1>

              <p className="mt-3 max-w-xl break-keep text-[13.5px] leading-relaxed text-sub sm:text-[15px]">
                그림으로 바꾸지 않아요. <b className="font-extrabold text-ink">사진 한 장</b>을 배경만 오려 12컷 짤로
                만들어요. 무료 4컷 먼저, 마음에 들면 그 팩만 1회 결제 — 구독 없어요.
              </p>

              <div className="mt-4 flex flex-wrap gap-1.5">
                {['사진 1장 → 12컷', '무료 4컷 먼저', '1회 결제 · 구독 없음'].map((item) => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1 rounded-full border border-line/80 bg-white/65 px-2.5 py-1 text-[10.5px] font-bold text-sub backdrop-blur"
                  >
                    <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full brand-gradient" />
                    {item}
                  </span>
                ))}
              </div>

              <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
                <Link href={primaryHref} className="btn-primary !px-5 !py-3.5 text-[13.5px] sm:text-sm">
                  {primaryLabel}
                  <span aria-hidden="true">→</span>
                </Link>
                <Link href="/studio/photo" className="text-[12px] font-black text-primary-dark underline underline-offset-4">
                  사진 그대로 바로 스티커 (무료)
                </Link>
              </div>

              <p className="mt-2.5 text-[10.5px] leading-relaxed text-sub/90">
                원본 사진은 서버에 저장하지 않아요 · 생성 결과는 사진과 다를 수 있어요
              </p>
            </div>

            <RealPhotoPack locale={locale} priority className="lg:mx-0" />
          </div>

          <div className="mt-6 grid grid-cols-2 gap-2.5 sm:mt-8 sm:gap-3 lg:grid-cols-4">
            {shortcuts.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  key={item.title}
                  href={item.href}
                  className="group relative flex min-h-[136px] flex-col justify-between overflow-hidden rounded-[1.35rem] border border-line/80 bg-white/95 p-3.5 shadow-card transition duration-300 hover:-translate-y-1 hover:border-primary/25 hover:shadow-pop active:translate-y-0 sm:min-h-[164px] sm:p-4"
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-10 -top-12 h-28 w-28 rounded-full bg-primary/[0.06] blur-2xl transition duration-300 group-hover:bg-hot/[0.12]"
                  />
                  <span className="relative flex items-start justify-between gap-2">
                    <span className={`grid h-10 w-10 place-items-center rounded-[0.95rem] bg-gradient-to-br text-white ${item.tile} ${item.glow} sm:h-11 sm:w-11`}>
                      <Icon className="h-[19px] w-[19px] sm:h-5 sm:w-5" strokeWidth={2.2} aria-hidden="true" />
                    </span>
                    {item.badge ? (
                      <span className={`rounded-full border px-2 py-0.5 text-[9.5px] font-black uppercase leading-tight tracking-[0.06em] ${item.badgeClass}`}>
                        {item.badge}
                      </span>
                    ) : null}
                  </span>
                  <span className="relative mt-3 block">
                    <span className="block break-keep text-[13px] font-extrabold leading-tight tracking-[-0.02em] sm:text-[15px]">{item.title}</span>
                    <span className="mt-1 block break-keep text-[10.5px] leading-snug text-sub sm:text-xs">{item.desc}</span>
                    <span className="mt-2.5 flex items-center gap-1 text-[11px] font-black text-primary-dark">
                      {item.cta}
                      <ChevronRight className="h-3 w-3 transition duration-300 group-hover:translate-x-0.5" aria-hidden="true" />
                    </span>
                  </span>
                </Link>
              );
            })}
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            <span className="text-[10.5px] font-black uppercase tracking-[0.14em] text-sub/80">더 보기</span>
            <Link href="/presets" className={moreLinkClass}>프리셋 150</Link>
            <Link href="/quotes" className={moreLinkClass}>대사·드립</Link>
            <Link href="/brief" className={moreLinkClass}>오늘의 브리핑</Link>
            <Link href="/pricing" className={moreLinkClass}>요금제</Link>
          </div>
        </div>
      </section>

      {/* ── 실사진 이모티콘 소개 — 왜 '캐릭터 그림'이 아닌지 ───────── */}
      <section className="relative border-y border-line/70 bg-white/70 py-9 sm:py-12" aria-labelledby="realphoto-title">
        <div className="wrap grid items-center gap-7 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:gap-10">
          <div>
            <p className="eyebrow">REAL PHOTO · NOT A CARTOON</p>
            <h2 id="realphoto-title" className="h2 mt-2">
              캐릭터로 그리지 않아요.
              <br />
              사진 그대로 오려서 12컷.
            </h2>
            <p className="mt-3 max-w-xl break-keep text-sm leading-relaxed text-sub">
              AI가 얼굴을 새로 그리는 게 아니라, 올린 사진에서 <b className="font-extrabold text-ink">배경만 따고 흰 테두리</b>를
              붙여 단톡방에 바로 보낼 수 있는 짤로 만들어요. 얼굴·표정·옷·머리까지 사진 그대로예요.
            </p>
            <ul className="mt-5 grid gap-2.5 sm:grid-cols-3">
              {[
                ['사진 1장', '정면 사진 한 장이면 충분해요. 커플·친구 팩만 두 장.'],
                ['얼굴 그대로', '캐릭터로 다시 그리지 않고 사진만 오려요. 반려동물은 털 끝을 살린 다이컷.'],
                ['무료 4컷 먼저', '4컷 확인 후 그 팩 하나만 1회 결제. 구독·자동 결제 없음.'],
              ].map(([title, text]) => (
                <li key={title} className="rounded-[1.15rem] border border-line/80 bg-white p-3.5 shadow-card">
                  <p className="text-[12.5px] font-extrabold text-ink">{title}</p>
                  <p className="mt-1.5 break-keep text-[11px] leading-relaxed text-sub">{text}</p>
                </li>
              ))}
            </ul>
            <Link href={primaryHref} className="btn-primary mt-5 !px-5 !py-3.5 text-[13.5px]">
              내 사진으로 12컷 만들기
              <span aria-hidden="true">→</span>
            </Link>
          </div>
          <PhotoSampleStrip
            group={PHOTO_SAMPLES.pet}
            locale={locale}
            title="반려동물도 같은 방식 · 원본 사진 → 다이컷 스티커"
            note="반려동물은 털 잔털을 정리해 굵은 흰 테두리를 붙인 다이컷 스티커로 오려요. 사람·커플·팀도 사진 그대로예요. 예시 이미지입니다."
          />
        </div>
      </section>

      {/* ── 시즌팩 커밍순 티저 ───────────────────────────────────── */}
      <SeasonTeaser views={seasonViews} nowIso={seasonNowIso} locale="ko" query={seasonQuery} />

      {/* ── 화풍 예시 (짧게) ─────────────────────────────────────── */}
      <section className="wrap py-8 sm:py-11" aria-labelledby="tone-title">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <div>
            <p className="eyebrow">STYLE LIBRARY</p>
            <h2 id="tone-title" className="mt-2 text-lg font-extrabold tracking-[-0.025em] sm:text-xl">사진 그대로, 아니면 그림 스타일을 골라서</h2>
            <p className="mt-1 text-xs leading-relaxed text-sub sm:text-sm">기본은 사진 그대로 쓰는 <b>실사 짤</b>이에요. 반려동물도 털 잔털을 다듬어 굵은 흰 테두리 다이컷 스티커로 오려요. AI로 그리는 6가지 스타일은 무료 4컷으로 먼저 확인하고, 마음에 들면 지금 고른 그 팩의 12컷만 1회 결제로 완성해요.</p>
          </div>
          <Link href="/studio/upload" className="group inline-flex items-center gap-1 text-xs font-black text-primary-dark">
            사진으로 만들기
            <ChevronRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" aria-hidden="true" />
          </Link>
        </div>
        <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {HOME_STYLE_TILES.map((tile) => (
            <li key={tile.src} className={`group overflow-hidden rounded-[1.15rem] border bg-white p-1.5 text-center shadow-card transition duration-300 hover:-translate-y-0.5 hover:shadow-pop ${tile.tone === 'photo-sticker' ? 'border-primary/35 ring-1 ring-primary/20' : 'border-line/80'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={tile.src} alt={`${tile.label.ko} 스타일 이모티콘 예시`} width={512} height={512} className="aspect-square w-full rounded-[0.9rem] object-contain transition duration-300 group-hover:scale-[1.03]" />
              <p className="pb-0.5 pt-1.5 text-[11px] font-black">{tile.label.ko}</p>
              {'badge' in tile && tile.badge ? (
                <p className="pb-0.5 text-[9.5px] font-bold text-primary-dark">{tile.badge.ko}</p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {/* ── 킬러 테마 ────────────────────────────────────────────── */}
      <section className="relative border-y border-line/70 bg-white/70 py-9 sm:py-12" aria-labelledby="killer-title">
        <div className="wrap">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">KILLER THEMES</p>
              <h2 id="killer-title" className="h2 mt-2">요즘 제일 많이 만드는 두 팩</h2>
              <p className="mt-2 max-w-2xl break-keep text-sm leading-relaxed text-sub">사진 2장면 커플·단톡방 케미, 한 장이면 반려동물 집사 밈. 무료 4컷으로 먼저 보고 마음에 들면 잠금 해제로 12컷을 완성해요.</p>
            </div>
            <Link href="/presets" className="group inline-flex items-center gap-1 text-sm font-black text-primary-dark">
              전체 프리셋 보기
              <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-5 grid gap-3 md:grid-cols-2">
            <Link href="/studio/upload?format=duo-chemi" className="group relative overflow-hidden rounded-[1.5rem] border border-line/80 bg-white shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-pop">
              <div className="relative flex items-center justify-between gap-2 bg-[radial-gradient(120%_120%_at_8%_0%,#FFDCE9_0%,#FFF4F8_48%,#FFFFFF_100%)] px-5 py-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/samples/photo/couple-hug.webp" alt="" width={96} height={96} className="h-12 w-12 rounded-2xl border border-white/70 bg-white object-contain shadow-[0_10px_24px_-18px_rgba(255,77,141,0.9)]" />
                <span className="rounded-full border border-white/80 bg-white/80 px-2.5 py-1 text-[10px] font-black text-primary-dark shadow-sm backdrop-blur">
                  {trial ? '4컷 무료 미리보기' : '12컷 · 7,900원'}
                </span>
              </div>
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-lg font-extrabold tracking-[-0.02em]">2인 케미 팩</h3>
                <p className="mt-1 break-keep text-sm leading-relaxed text-sub">“퇴근 후 치맥 콜?”, “야근 중 살려줘”, “삐짐 vs 달래기” — 커플·친구 12컷 전용.</p>
                <p className="mt-3 text-[11px] font-bold text-sub">사진 2장 · 12컷 · 완성권 7,900원</p>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-black text-primary-dark">
                  4컷 먼저 보기
                  <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
            <Link href="/studio/upload?format=pet-meme&subject=pet" className="group relative overflow-hidden rounded-[1.5rem] border border-line/80 bg-white shadow-card transition duration-300 hover:-translate-y-1 hover:shadow-pop">
              <div className="relative flex items-center justify-between gap-2 bg-[radial-gradient(120%_120%_at_8%_0%,#D8F7E8_0%,#F2FDF7_48%,#FFFFFF_100%)] px-5 py-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/samples/photo/pet-dog-sit.webp" alt="" width={96} height={96} className="h-12 w-12 rounded-2xl border border-white/70 bg-white object-contain shadow-[0_10px_24px_-18px_rgba(14,159,110,0.9)]" />
                <span className="rounded-full border border-white/80 bg-white/80 px-2.5 py-1 text-[10px] font-black text-mint shadow-sm backdrop-blur">
                  {trial ? '4컷 무료 미리보기' : '12컷 · 6,900원'}
                </span>
              </div>
              <div className="flex flex-1 flex-col p-5">
                <h3 className="text-lg font-extrabold tracking-[-0.02em]">반려동물 집사 밈 팩</h3>
                <p className="mt-1 break-keep text-sm leading-relaxed text-sub">“지금 뭐 먹어?”, “나 좀 봐줘”, “삐졌어 건들지마”, “오늘 늦게 와?” — 우리 애가 사람 말로 말하는 12컷.</p>
                <p className="mt-3 text-[11px] font-bold text-sub">사진 1장 · 12컷 · 완성권 6,900원</p>
                <span className="mt-4 inline-flex items-center gap-1 text-sm font-black text-primary-dark">
                  4컷 먼저 보기
                  <ChevronRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
              </div>
            </Link>
          </div>
          {/* 채널 랜딩(/couple · /team) — 이 두 팩의 상세 안내로 이어지게 해 고아 페이지가 되지 않게 한다. */}
          <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px] font-black">
            <Link href="/couple" className="inline-flex items-center gap-1 text-primary-dark hover:underline">
              커플 이모티콘 12컷 안내
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
            <Link href="/team" className="inline-flex items-center gap-1 text-primary-dark hover:underline">
              팀 단톡방 이모티콘 12컷 안내
              <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </section>

      {/* ── 만드는 순서 ──────────────────────────────────────────── */}
      <section className="wrap py-10 sm:py-14" aria-labelledby="how-title">
        <p className="eyebrow">HOW IT WORKS</p>
        <h2 id="how-title" className="h2 mt-2">이렇게 만들어요</h2>
        <p className="mt-2 text-sm leading-relaxed text-sub">한 단계씩 선택하면 돼요. 그림을 직접 그리지 않아도 됩니다.</p>
        <ol className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          {steps.map((step) => (
            <li key={step.number} className="relative overflow-hidden rounded-[1.35rem] border border-line/80 bg-white p-4 shadow-card sm:p-5">
              <span aria-hidden="true" className="pointer-events-none absolute -right-1 -top-3 text-[54px] font-black leading-none text-primary/[0.06]">{step.number}</span>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-[0.14em] text-primary-dark">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full brand-gradient" />
                Step {step.number}
              </span>
              <h3 className="mt-2 break-keep text-base font-extrabold tracking-[-0.02em] sm:text-lg">{step.title}</h3>
              <p className="mt-2 break-keep text-xs leading-relaxed text-sub sm:text-sm">{step.text}</p>
            </li>
          ))}
        </ol>
        <Link href={aiEnabled ? '/studio' : '/quotes'} className="btn-dark mt-6">
          {aiEnabled ? '만들기 방법 고르기 →' : '대사 스튜디오에서 시작하기 →'}
        </Link>
      </section>

      {/* ── 가격 ────────────────────────────────────────────────── */}
      <section className="border-y border-line/70 bg-white/70 py-10 sm:py-14" aria-labelledby="price-title">
        <div className="wrap">
          <p className="eyebrow">PRICING</p>
          <h2 id="price-title" className="h2 mt-2">미리 보고, 필요한 만큼만</h2>
          <p className="mt-2 text-sm leading-relaxed text-sub">무료 4컷으로 먼저 확인한 뒤, 지정한 그 팩 하나만 1회 결제해 12컷을 완성하세요. 충전·크레딧 지급·자동 갱신은 없습니다.</p>
          {/* 홈에서는 가격을 한눈에 비교할 수 있게 세 줄로만 보여 주고, 조건·환불은 /pricing 에서 본다. */}
          <div className="mt-5 overflow-hidden rounded-[1.4rem] border border-line/80 bg-white shadow-card">
            {PRICE_TIERS.map((tier) => (
              <Link
                key={tier.id}
                href="/pricing"
                className={`flex items-center justify-between gap-3 px-4 py-3.5 transition hover:bg-primary/[0.03] sm:px-5 ${tier.highlight ? 'bg-primary/[0.04]' : 'border-t border-line/70'}`}
              >
                <span className="min-w-0">
                  <span className="block text-[10px] font-black uppercase tracking-[0.16em] text-sub">{tier.name}</span>
                  <span className="mt-0.5 block break-keep text-[12px] font-bold text-primary-dark">{tier.tagline}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-lg font-extrabold tracking-[-0.03em]">
                    {tier.priceLabel}
                    <span className="text-[11px] font-bold text-sub"> {tier.unit}</span>
                  </span>
                  <span className="mt-0.5 block text-[10.5px] font-black text-primary-dark">자세히 →</span>
                </span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── 컷 편집 가이드 ───────────────────────────────────────── */}
      <section id="accessory-guide" className="wrap scroll-mt-36 py-10 sm:py-14" aria-labelledby="accessory-guide-title">
        <p className="eyebrow">CUT EDITOR</p>
        <h2 id="accessory-guide-title" className="h2 mt-2">만든 뒤에도 고칠 수 있어요</h2>
        <p className="mt-2 max-w-2xl break-keep text-sm leading-relaxed text-sub">내 팩에서 컷을 누르면 표정·문구·액세서리를 바꿔 다시 그릴 수 있어요. 액세서리는 한 컷에 3개까지예요.</p>
        <div className="mt-4 flex flex-wrap gap-2" aria-label="액세서리 예시">
          {ACCESSORIES.slice(0, 4).map((item) => (
            <span key={item.id} className="inline-flex items-center gap-1.5 rounded-full border border-line/80 bg-white px-3 py-1.5 text-[11px] font-bold text-sub shadow-card">
              <span aria-hidden="true" className="text-sm">{item.emoji}</span> {item.name}
            </span>
          ))}
        </div>
        <p className="mt-4 text-xs leading-relaxed text-sub">완성팩에는 지정한 12컷의 최초 고화질 결과가 포함됩니다. 추가 AI 다시 그리기는 기존 보유 잔액·구매 자격의 조건으로만 제공하며 신규 충전은 없습니다. 실패·미제공은 추가 결제 없이 고객센터에 문의해 주세요.</p>
        <Link href="/studio/packs" className="btn-ghost mt-5">내 팩에서 편집하기 →</Link>
      </section>

      {/* ── FAQ ─────────────────────────────────────────────────── */}
      <section className="border-t border-line/70 bg-white/70 py-10 sm:py-14" aria-labelledby="faq-title">
        <div className="wrap grid gap-6 md:grid-cols-[0.7fr_1.3fr]">
          <div>
            <p className="eyebrow">FAQ</p>
            <h2 id="faq-title" className="h2 mt-2">자주 묻는 질문</h2>
            <p className="mt-2 text-sm text-sub">더 궁금한 점은 고객센터에서 확인해 주세요.</p>
            <Link href="/support" className="mt-3 inline-block text-sm font-black text-primary-dark underline underline-offset-4">고객센터 →</Link>
          </div>
          <div className="space-y-2.5">
            {questions.map((item) => (
              <details key={item.q} className="group rounded-[1.15rem] border border-line/80 bg-white p-4 shadow-card open:shadow-pop">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 text-sm font-extrabold">
                  {item.q}
                  <span aria-hidden="true" className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-primary/[0.08] text-[11px] font-black text-primary-dark transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-3 border-t border-line/70 pt-3 text-sm leading-relaxed text-sub">{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
