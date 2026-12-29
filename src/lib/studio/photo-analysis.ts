// ─────────────────────────────────────────────────────────────
// 업로드 사진 분석 실행기 — 전체 상한(deadline) 보장
//  · analyzeSelfie 안에서 MediaPipe 로드 20초·추론 6초 타임아웃을 걸지만,
//    파일 디코딩(createImageBitmap)처럼 브라우저가 멈추는 경우까지 막아
//    UploadFlow 의 busy=true 무한 대기를 끝낸다.
//  · 상한을 넘기면 reject → 호출부(onFile)의 catch·finally 가 안내를 띄우고 busy 를 푼다.
// ─────────────────────────────────────────────────────────────

import type { FaceAnalysis } from '../face/analyze';
import { withTimeout } from '../timeout';

/** 얼굴 분석 전체 상한 — MediaPipe 로드 20초 + 추론 6초 + 색상 폴백까지 여유를 둔 값 */
export const PHOTO_ANALYSIS_DEADLINE_MS = 30_000;

export interface PhotoAnalysisRunner {
  analyzeSelfie(file: File): Promise<FaceAnalysis>;
  analyzePetPhoto(file: File): Promise<FaceAnalysis>;
}

export async function runPhotoAnalysis(
  file: File,
  subjectKind: 'person' | 'pet',
  runner: PhotoAnalysisRunner,
  deadlineMs = PHOTO_ANALYSIS_DEADLINE_MS,
): Promise<FaceAnalysis> {
  const task = subjectKind === 'pet' ? runner.analyzePetPhoto(file) : runner.analyzeSelfie(file);
  return await withTimeout(task, deadlineMs, 'photo analysis');
}
