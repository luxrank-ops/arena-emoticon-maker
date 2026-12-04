'use client';

import { useState } from 'react';
import type { StickerSpec } from '@/lib/types';

/**
 * 결제한 기성 상품 다운로드 — 서버가 권한을 확인한 사람에게만 12컷 사양을 넘긴다.
 * ADR-009에 따라 PNG·ZIP은 브라우저에서 만든다(서버 네이티브 의존 없음).
 */
export function ReadyPackDownload({ specs, title, sizePx, orderId }: { specs: StickerSpec[]; title: string; sizePx: number; orderId: string }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // 첫 다운로드 시각을 주문에 남긴다(청약철회 시 제공 개시 확인). 기록 실패가 다운로드를 막지는 않는다.
  async function logDownload() {
    try { await fetch('/api/shop/download-log', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orderId }) }); } catch { /* 다운로드는 계속 */ }
  }
  const name = (i: number) => `emotihak-original-${String(i + 1).padStart(2, '0')}`;

  async function png(i: number) {
    setBusy(`png-${i}`); setError(null);
    try {
      await logDownload();
      const { renderPngBlob, downloadBlob } = await import('@/lib/export');
      downloadBlob(await renderPngBlob(specs[i], { size: sizePx, watermark: false }), `${name(i)}.png`);
    } catch { setError('이미지를 만들지 못했어요. 다시 시도하거나 고객센터에 주문번호를 알려 주세요.'); }
    setBusy(null);
  }

  async function zip() {
    setBusy('zip'); setError(null);
    try {
      await logDownload();
      const { renderPngBlob, downloadBlob } = await import('@/lib/export');
      const JSZip = (await import('jszip')).default;
      const archive = new JSZip();
      for (let i = 0; i < specs.length; i++) archive.file(`${name(i)}.png`, await renderPngBlob(specs[i], { size: sizePx, watermark: false }));
      archive.file('README.txt', [
        `${title}`,
        '',
        `· 파일: ${sizePx}×${sizePx}px 투명 PNG · 총 ${specs.length}컷`,
        `· 주문번호: ${orderId}`,
        '· 이모티학이 미리 만든 오리지널 캐릭터 이모티콘입니다. 개인 메신저에서 사진처럼 보내는 용도로 제공합니다.',
        '· 카카오·라인 등 공식 스토어 등록·재판매·상업적 이용은 포함되지 않습니다.',
      ].join('\n'));
      downloadBlob(await archive.generateAsync({ type: 'blob' }), 'emotihak-original-12.zip');
    } catch { setError('ZIP을 만들지 못했어요. 다시 시도하거나 고객센터에 주문번호를 알려 주세요.'); }
    setBusy(null);
  }

  return (
    <div>
      <button type="button" className="btn-primary w-full !py-4 text-base" onClick={() => void zip()} disabled={!!busy}>{busy === 'zip' ? 'ZIP 만드는 중…' : `12컷 ZIP 한 번에 저장`}</button>
      <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4">
        {specs.map((_, i) => (
          <li key={i}><button type="button" className="btn-ghost w-full !py-2 text-xs" onClick={() => void png(i)} disabled={!!busy}>{busy === `png-${i}` ? '저장 중…' : `${i + 1}번 PNG`}</button></li>
        ))}
      </ul>
      {error ? <p role="alert" className="mt-3 text-xs font-bold text-coralink">{error}</p> : null}
    </div>
  );
}
