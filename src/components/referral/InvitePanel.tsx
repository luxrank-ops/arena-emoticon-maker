'use client';

import { useState } from 'react';
import type { Locale } from '@/lib/i18n/locale';
import type { ReferralSummary } from '@/lib/referral';

interface Props {
  locale: Locale;
  summary: ReferralSummary;
}

const COPY = {
  ko: {
    invited: '초대한 친구', cuts: '기존 보상 내역', cutsUnit: '컷',
    howTitle: '함께 만드는 방법',
    how1: '아래 링크를 친구에게 보낸다',
    how2: '친구가 처음 미리보기 팩을 만든다',
    how3: (_n: number) => '각자 마음에 드는 팩만 선택해서 완성',
    copy: '초대 링크 복사', copied: '복사됨!', codeLabel: '추천 코드',
    share: '카톡으로 보내기',
    note: '신규 크레딧 적립은 종료했습니다. 위 실적은 과거 보상 내역이며 이미 받은 잔액은 유지됩니다.',
  },
  en: {
    invited: 'Invited friends', cuts: 'Bonus cuts earned', cutsUnit: 'cuts',
    howTitle: 'Create together',
    how1: 'Send the link below to a friend',
    how2: 'Your friend makes their first preview pack',
    how3: (_n: number) => 'Each person chooses their own pack to complete',
    copy: 'Copy invite link', copied: 'Copied!', codeLabel: 'Invite code',
    share: 'Send via KakaoTalk',
    note: 'New credit rewards have ended. The figures above are historical rewards; existing balances remain yours.',
  },
} as const;

export function InvitePanel({ locale, summary }: Props) {
  const t = COPY[locale === 'en' ? 'en' : 'ko'];
  const [copied, setCopied] = useState(false);
  // 링크가 잘려 추천 코드가 안 보이던 문제 — 코드를 따로 한 줄 더 보여 준다.
  let refCode = '';
  try {
    refCode = new URL(summary.link).searchParams.get('ref') ?? '';
  } catch {
    refCode = '';
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(summary.link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* 클립보드 미지원 환경 */ }
  }

  async function share() {
    const text = locale === 'en'
      ? 'Make stickers from your face in 3 minutes — 4 cuts free to preview!'
      : '내 얼굴로 3분 만에 12컷 이모티콘 — 4컷 미리보기 무료!';
    try {
      if (navigator.share) {
        await navigator.share({ title: document.title, text, url: summary.link });
        return;
      }
    } catch { /* 취소·미지원 → 복사 폴백 */ }
    void copy();
  }

  return (
    <div>
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-2xl bg-cream px-4 py-4 text-center">
          <p className="text-2xl font-black">{summary.invited}</p>
          <p className="mt-1 text-xs font-bold text-sub">{t.invited}</p>
        </div>
        <div className="rounded-2xl bg-cream px-4 py-4 text-center">
          <p className="text-2xl font-black">+{summary.earnedCuts}<span className="text-sm">{t.cutsUnit}</span></p>
          <p className="mt-1 text-xs font-bold text-sub">{t.cuts}</p>
        </div>
      </div>
      <div className="mt-4 flex items-center gap-2 rounded-2xl border border-line bg-white px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 break-all text-[12.5px] font-bold leading-snug text-coralink">{summary.link}</p>
          {refCode ? (
            <p className="mt-1 text-[11px] font-semibold text-sub">
              {t.codeLabel}: <strong className="text-ink">{refCode}</strong>
            </p>
          ) : null}
        </div>
        <button type="button" onClick={() => void copy()} className="h-9 shrink-0 rounded-full bg-ink px-4 text-[13px] font-bold text-white">
          {copied ? t.copied : t.copy}
        </button>
      </div>
      <button type="button" onClick={() => void share()} className="btn-primary mt-3 h-12 w-full text-sm">
        💬 {t.share}
      </button>
      <div className="mt-6 rounded-2xl bg-cream px-4 py-4 text-left">
        <p className="text-[13px] font-black">{t.howTitle}</p>
        <ol className="mt-2 space-y-1 text-[13px] font-semibold leading-relaxed text-sub">
          <li>1. {t.how1}</li>
          <li>2. {t.how2}</li>
          <li>3. {t.how3(summary.rewardCuts)}</li>
        </ol>
      </div>
      <p className="mt-3 text-center text-[11px] leading-relaxed text-sub">{t.note}</p>
    </div>
  );
}
