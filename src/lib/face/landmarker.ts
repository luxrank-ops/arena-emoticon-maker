// ─────────────────────────────────────────────────────────────
// MediaPipe FaceLandmarker 세션 — 타임아웃·세션 비활성화 가드
//  · ai-matte.ts 에서 이미 쓰는 패턴을 그대로 적용한다:
//      - 설치된 @mediapipe/tasks-vision 과 같은 버전의 WASM (예전에는 @latest → 버전 불일치·정지)
//      - 로드 20초 / 추론 6초 withTimeout
//      - 실패·타임아웃한 모델은 이 세션 동안 끄고, 다음 호출은 즉시 null(색상 기반 폴백)
//  · 브라우저(MediaPipe WASM)가 없어도 이 모듈은 가볍게 로드된다 — 모델 로드는 호출부(analyze.ts)가
//    dynamic import 로 넘긴다.
// ─────────────────────────────────────────────────────────────

import { withTimeout } from '../timeout';

/** 설치된 @mediapipe/tasks-vision 과 같은 버전의 WASM 을 쓴다 (package.json 설치본 1.2.0) */
export const FACE_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.0/wasm';
export const FACE_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

export const FACE_LOAD_TIMEOUT_MS = 20_000;
export const FACE_DETECT_TIMEOUT_MS = 6_000;

export interface FaceLandmark {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface FaceLandmarkerResultLike {
  faceLandmarks?: FaceLandmark[][];
}

export interface FaceLandmarkerLike {
  /** 실제 MediaPipe 는 동기 반환이지만, 지연 반환·hang 도 타임아웃으로 끊는다. */
  detect(image: unknown): FaceLandmarkerResultLike | undefined | Promise<FaceLandmarkerResultLike | undefined>;
}

export interface FaceLandmarkerSessionOptions {
  /** MediaPipe dynamic import + WASM/모델 로드 + createFromOptions. */
  load: () => Promise<FaceLandmarkerLike>;
  loadTimeoutMs?: number;
  detectTimeoutMs?: number;
  onDisable?: (reason: string) => void;
}

export interface FaceLandmarkerSession {
  /** 모델을 준비한다. 실패·타임아웃이면 세션 동안 비활성화하고 null 을 돌려준다. */
  ensure(): Promise<FaceLandmarkerLike | null>;
  /** 첫 얼굴의 랜드마크를 돌려준다. 비활성·검출 없음·실패·타임아웃은 모두 null. */
  detect(image: unknown): Promise<FaceLandmark[] | null>;
  isDisabled(): boolean;
  disabledReason(): string | null;
  isReady(): boolean;
}

export function createFaceLandmarkerSession(options: FaceLandmarkerSessionOptions): FaceLandmarkerSession {
  const loadTimeoutMs = options.loadTimeoutMs ?? FACE_LOAD_TIMEOUT_MS;
  const detectTimeoutMs = options.detectTimeoutMs ?? FACE_DETECT_TIMEOUT_MS;
  let pending: Promise<FaceLandmarkerLike | null> | null = null;
  let landmarker: FaceLandmarkerLike | null = null;
  let disabled = false;
  let reason: string | null = null;

  function disable(message: string) {
    if (disabled) return;
    disabled = true;
    reason = message;
    pending = null;
    landmarker = null;
    options.onDisable?.(message);
  }

  async function ensure(): Promise<FaceLandmarkerLike | null> {
    if (disabled) return null;
    if (landmarker) return landmarker;
    if (pending) return await pending;
    pending = (async (): Promise<FaceLandmarkerLike | null> => {
      try {
        const created = await withTimeout(
          Promise.resolve().then(options.load),
          loadTimeoutMs,
          'mediapipe face landmarker',
        );
        if (disabled) return null;
        landmarker = created;
        return created;
      } catch (error) {
        disable(error instanceof Error ? error.message : String(error));
        return null;
      }
    })();
    return await pending;
  }

  async function detect(image: unknown): Promise<FaceLandmark[] | null> {
    const model = await ensure();
    if (!model) return null;
    try {
      const result = await withTimeout(
        Promise.resolve().then(() => model.detect(image)),
        detectTimeoutMs,
        'mediapipe face detect',
      );
      const faces = result?.faceLandmarks;
      return faces && faces.length > 0 ? faces[0] : null;
    } catch (error) {
      // 추론 타임아웃·런타임 오류가 난 모델은 세션 동안 끈다 — 다음 사진부터 즉시 색상 폴백
      disable(error instanceof Error ? error.message : String(error));
      return null;
    }
  }

  return {
    ensure,
    detect,
    isDisabled: () => disabled,
    disabledReason: () => reason,
    isReady: () => landmarker !== null,
  };
}
