import { Sticker } from '@/components/Sticker';
import type { StickerSpec } from '@/lib/types';

/** 기성 상품 미리보기 — 화면 표시용으로 'SAMPLE' 워터마크를 얹는다. 구매 파일에는 워터마크가 없다. */
export function ReadyPackPreview({ specs, limit, className = 'grid-cols-4' }: { specs: StickerSpec[]; limit?: number; className?: string }) {
  return (
    <ul className={`grid gap-2 ${className}`}>
      {specs.slice(0, limit ?? specs.length).map((spec, i) => (
        <li key={i} className="relative overflow-hidden rounded-xl border border-line bg-[repeating-conic-gradient(#f4efe6_0%_25%,#fff_0%_50%)] [background-size:16px_16px]">
          <Sticker spec={spec} ariaLabel={`오리지널 이모티콘 ${i + 1}번 컷 미리보기`} className="block aspect-square w-full" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 flex items-center justify-center text-[10px] font-black tracking-[0.3em] text-ink/15 [transform:rotate(-24deg)]">SAMPLE</span>
        </li>
      ))}
    </ul>
  );
}
