import { NextResponse } from 'next/server';
import { storeStatus, withDB } from '@/lib/store';

export const dynamic = 'force-dynamic';

/**
 * 공개 헬스체크.
 *  · 살아있는지와 저장소 상태만 알린다 — 사용자·팩·주문 건수 같은 운영 지표는
 *    비인증 요청에 노출하지 않는다(경쟁·탐색에 쓰일 수 있고 서비스 상태 판단에도 필요 없다).
 *  · 저장소 읽기가 실제로 성공했는지만 확인하며, 건수 집계는 하지 않는다.
 */
export async function GET() {
  const t0 = Date.now();
  let dbReachable = true;
  try {
    await withDB(() => null);
  } catch {
    dbReachable = false;
  }
  // 저장소 상태 중 공개에 필요한 값만 — 마지막 오류 메시지·가져온 원본 등 내부 정보는 내보내지 않는다.
  const { mode, backend, dir } = storeStatus();
  return NextResponse.json({
    ok: true,
    service: 'emotime',
    version: '0.2.0',
    mode: process.env.GEMINI_API_KEY ? 'gemini' : 'demo-renderer',
    db: { reachable: dbReachable },
    // 저장소 상태: persistent(영속) / ephemeral(/tmp · 인스턴스 로컬) / memory(휘발)
    store: { mode, backend, dir },
    latencyMs: Date.now() - t0,
    time: new Date().toISOString(),
  });
}
