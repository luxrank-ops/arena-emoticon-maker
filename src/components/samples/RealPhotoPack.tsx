import Image from 'next/image';
import { Sticker } from '@/components/Sticker';
import { DEFAULT_PALETTE, DEFAULT_SIGNATURE } from '@/lib/art/sticker';
import { layerFromLine, type TextLayer } from '@/lib/studio/layers';
import { tr, type Locale } from '@/lib/i18n/locale';
import { OWNER_PACK } from '@/lib/photo-samples';
import type { Emotion, StickerSpec } from '@/lib/types';

function specFor(src: string, emotion: Emotion, line: string): StickerSpec {
  // 12컷 그리드처럼 타일이 작은 자리에서는 대사가 옆 칸으로 넘치지 않게 조금 작게 잡는다(512 캔버스 기준).
  const size = Math.min(0.135, 0.62 / Math.max(line.length, 1));
  const layer = layerFromLine(line, { size, y: 0.86 });
  const textLayers: TextLayer[] = layer ? [layer] : [];
  return {
    seed: 1061,
    tone: 'photo-sticker',
    palette: DEFAULT_PALETTE,
    signature: DEFAULT_SIGNATURE,
    emotion,
    intensity: 74,
    prop: 'none',
    background: 'transparent',
    line,
    linePosition: 'bottom',
    imageUrl: src,
    textLayers,
  };
}

/**
 * '내 사진 1장 → 12컷' 실사 결과물 카드.
 *  · 앱을 만든 사람이 **자기 사진 한 장**으로 만든 12컷(OWNER_PACK)을 그대로 보여 준다.
 *    첫 화면에서 "캐릭터 그림이 아니라 실사진 이모티콘"이라는 점이 한눈에 보이게 하는 대표 비주얼이다.
 *  · 컷은 사진 누끼 + 흰 외곽선이고, 대사는 앱의 캘리그라피 레이어가 얹는다(그림에 굽지 않는다).
 */
export function RealPhotoPack({
  locale,
  className,
  priority = false,
}: {
  locale: Locale;
  className?: string;
  /** 첫 화면(above-the-fold)에서 쓰면 원본 썸네일을 우선 로드한다. */
  priority?: boolean;
}) {
  const t = (ko: string, en: string) => tr(locale, ko, en);
  return (
    <div className={['rounded-[1.6rem] border border-line/80 bg-white/95 p-3 shadow-card sm:p-4', className].filter(Boolean).join(' ')}>
      <div className="flex items-center gap-2">
        <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-line bg-white sm:h-12 sm:w-12">
          <Image
            src={OWNER_PACK.source.src}
            alt={t(OWNER_PACK.source.alt.ko, OWNER_PACK.source.alt.en)}
            fill
            sizes="48px"
            priority={priority}
            className="object-cover"
          />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-black uppercase tracking-[0.1em] text-sub">{t('내 사진 1장', 'One photo')}</p>
          <p className="break-keep text-[11.5px] font-extrabold leading-tight text-ink sm:text-xs">
            {t('캐릭터로 안 그리고, 사진 그대로 12컷', 'No cartoon — your photo, 12 cuts')}
          </p>
        </div>
        <span className="shrink-0 rounded-full border border-mint/30 bg-mint/10 px-2 py-1 text-[10px] font-black text-mint">
          {t('총 12컷', '12 cuts')}
        </span>
      </div>

      <ul className="mt-2.5 grid grid-cols-4 gap-1 sm:gap-1.5">
        {OWNER_PACK.cuts.map((cut) => (
          <li key={cut.src} className="min-w-0">
            <Sticker
              spec={specFor(cut.src, cut.emotion, t(cut.line.ko, cut.line.en))}
              ariaLabel={t(cut.alt.ko, cut.alt.en)}
            />
          </li>
        ))}
      </ul>

      <p className="mt-2 break-keep text-[10px] leading-relaxed text-sub/90">
        {t(
          '앱 만든 사람이 자기 사진으로 만든 실제 12컷이에요. 같은 방식으로 내 얼굴·우리 애 사진이 12컷이 됩니다. (예시 이미지)',
          'A real 12-cut pack made from the app maker’s own photo — yours works the same way. (Sample images)',
        )}
      </p>
    </div>
  );
}
