'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

/** 보유한 유형별 12컷 완성권을 이 팩에 적용한다 (추가 결제 없음, 1회용). */
export function ApplyPassButton({ packId, label, expiresLabel, disabled }: { packId: string; label: string; expiresLabel: string; disabled?: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function apply() {
    if (!window.confirm(`보유한 완성권 1개를 이 팩에 사용합니다. 사용한 완성권은 다른 팩으로 옮길 수 없고, 사용 후에는 미사용 완성권 환불 대상에서 제외됩니다(미제공·하자 등 권리는 별도). 계속할까요?`)) return;
    setBusy(true); setError(null);
    try {
      const res = await fetch(`/api/packs/${encodeURIComponent(packId)}/apply-pass`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error?.message ?? '완성권을 적용하지 못했어요.');
      router.refresh();
    } catch (e) { setError((e as Error).message); setBusy(false); }
  }
  return <div className="w-full">
    <button type="button" className="btn-dark w-full !py-4 text-base" onClick={() => void apply()} disabled={busy || disabled}>{busy ? '적용 중…' : label}</button>
    <p className="mt-1 text-center text-[10px] text-sub">보유 완성권 사용 기한: {expiresLabel}</p>
    {error ? <p role="alert" className="mt-2 text-center text-[11px] font-bold text-coralink">{error}</p> : null}
  </div>;
}
