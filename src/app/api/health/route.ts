import { NextResponse } from 'next/server';
import { probeStore, storeStatus } from '@/lib/store';

export const dynamic = 'force-dynamic';

/**
 * 공개 헬스체크.
 *  · 살아있는지와 저장소 상태만 알린다 — 사용자·팩·주문 건수 같은 운영 지표는
 *    비인증 요청에 노출하지 않는다(경쟁·탐색에 쓰일 수 있고 서비스 상태 판단에도 필요 없다).
 *  · 저장소는 **읽기 전용 프로브**로만 확인한다 (probeStore). 이전에는 withDB(() => null) 로
 *    스냅샷을 읽고 그대로 CAS 쓰기해, 헬스 호출마다 쓰기가 발생하고 경합 시 db.reachable:false
 *    오탐·쓰기 지연이 생겼다. 이제 Firestore 메타 문서 1건만 읽는다.
 *  · 응답 JSON 포맷(ok · db.reachable · store · latencyMs)은 그대로 유지한다 — 모니터링 호환.
 */
export async function GET() {
  const t0 = Date.now();
  const dbReachable = await probeStore();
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
