import type { Pack } from '@/lib/types';

/** A specified 12-cut output: its declared preview sample must be ready before purchase.
 * New packs sample 4 cuts; old packs without sampleCuts retain the original 12-cut preview.
 * Hidden cuts, malformed indices and missing sample images are never sale-ready.
 */
export function fixedPackSaleReady(pack: Pack): boolean {
  const sampleCuts = pack.preview?.sampleCuts ?? 12;
  return pack.size === 12 && pack.frames.length === 12 && pack.preview?.cuts === 12
    && (sampleCuts === 4 || sampleCuts === 12)
    && new Set(pack.frames.map((frame) => frame.id)).size === 12
    && new Set(pack.frames.map((frame) => frame.index)).size === 12
    && pack.frames.every((frame) => Number.isInteger(frame.index) && frame.index >= 0 && frame.index < 12
      && !frame.hiddenAt && (frame.index >= sampleCuts || !!frame.imageId));
}

/** 결제는 성공한 고화질 결과 1개/컷을 포함한다. 실패는 최대 3회 시도 후 지원으로 연결한다. */
export const FINAL_RENDER_MAX_ATTEMPTS = 3;
export const FINAL_RENDER_LEASE_MS = 120_000;

/** 완료된 컷은 재생성하지 않으며, 동시 요청/실패 반복으로 무제한 원가가 발생하지 않게 한다. */
export function reserveFinalRender(pack: Pack, frameId: string, leaseId: string, now: number): 'reserved' | 'complete' | 'busy' | 'support' | 'not_found' {
  const frame = pack.frames.find((item) => item.id === frameId && !item.hiddenAt);
  if (!frame) return 'not_found';
  if ((frame.finalizedAt || frame.hiResAt) && frame.imageId) return 'complete';
  if (frame.finalRenderLease && frame.finalRenderLease.expiresAt > now) return 'busy';
  if ((frame.finalRenderAttempts ?? 0) >= FINAL_RENDER_MAX_ATTEMPTS) return 'support';
  frame.finalRenderAttempts = (frame.finalRenderAttempts ?? 0) + 1;
  frame.finalRenderLease = { id: leaseId, expiresAt: now + FINAL_RENDER_LEASE_MS };
  return 'reserved';
}
