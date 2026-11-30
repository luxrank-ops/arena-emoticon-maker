import type { Pack } from '@/lib/types';

/** 실제로 미리 확인한 12컷 결과물만 새로 판매한다. 숨긴 컷·미완성 팩은 판매하지 않는다. */
export function fixedPackSaleReady(pack: Pack): boolean {
  return pack.size === 12 && pack.frames.length === 12 && pack.preview?.cuts === 12
    && new Set(pack.frames.map((frame) => frame.id)).size === 12
    && pack.frames.every((frame) => !!frame.imageId && !frame.hiddenAt);
}

/** 결제는 성공한 고화질 결과 1개/컷을 포함한다. 실패는 최대 3회 시도 후 지원으로 연결한다. */
export const FINAL_RENDER_MAX_ATTEMPTS = 3;
export const FINAL_RENDER_LEASE_MS = 120_000;

/** 완료된 컷은 재생성하지 않으며, 동시 요청/실패 반복으로 무제한 원가가 발생하지 않게 한다. */
export function reserveFinalRender(pack: Pack, frameId: string, leaseId: string, now: number): 'reserved' | 'complete' | 'busy' | 'support' | 'not_found' {
  const frame = pack.frames.find((item) => item.id === frameId && !item.hiddenAt);
  if (!frame) return 'not_found';
  if (frame.finalizedAt && frame.imageId) return 'complete';
  if (frame.finalRenderLease && frame.finalRenderLease.expiresAt > now) return 'busy';
  if ((frame.finalRenderAttempts ?? 0) >= FINAL_RENDER_MAX_ATTEMPTS) return 'support';
  frame.finalRenderAttempts = (frame.finalRenderAttempts ?? 0) + 1;
  frame.finalRenderLease = { id: leaseId, expiresAt: now + FINAL_RENDER_LEASE_MS };
  return 'reserved';
}
