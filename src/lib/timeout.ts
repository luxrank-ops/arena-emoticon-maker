// ─────────────────────────────────────────────────────────────
// 시간 상한(withTimeout) — 응답이 오지 않는 외부 로드·추론을 끊는다
//  · ai-matte.ts 의 같은 패턴(로드 20초·추론 6초)을 얼굴 분석과 업로드 분석에서도 쓴다.
//  · 상한을 넘기면 reject — 호출부가 색상 기반 폴백이나 안내로 넘어간다.
// ─────────────────────────────────────────────────────────────

export function withTimeout<T>(task: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      reject(new Error(`${label} timeout (${ms}ms)`));
    }, ms);
    task.then(
      (value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(value);
      },
      (error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}
