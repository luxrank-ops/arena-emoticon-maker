// ─────────────────────────────────────────────────────────────
// 얼굴 분석 정지(P0) 방지 — MediaPipe FaceLandmarker 타임아웃·세션 비활성화·색상 폴백
//  · 브라우저(MediaPipe WASM) 없이 세션 가드·타임아웃·폴백 배선을 검증한다.
//  · 실기기 실브라우저 검증 항목은 PR 본문에 적는다(머지 후).
// 실행: npx tsx scripts/test-face-landmarker.ts
// ─────────────────────────────────────────────────────────────
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  FACE_DETECT_TIMEOUT_MS,
  FACE_LOAD_TIMEOUT_MS,
  FACE_MODEL_URL,
  FACE_WASM_URL,
  createFaceLandmarkerSession,
  type FaceLandmarkerLike,
} from '../src/lib/face/landmarker';
import { withTimeout } from '../src/lib/timeout';
import { PHOTO_ANALYSIS_DEADLINE_MS, runPhotoAnalysis } from '../src/lib/studio/photo-analysis';
import type { FaceAnalysis } from '../src/lib/face/analyze';

let passed = 0;
let failed = 0;
function check(name: string, condition: boolean, extra = '') {
  if (condition) { passed++; console.log(`  ✔ ${name}`); }
  else { failed++; console.log(`  ✘ ${name} ${extra}`); }
}
const read = (file: string) => readFileSync(path.join(process.cwd(), file), 'utf8');
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

console.log('\n[1] withTimeout — 응답 없는 로드·추론을 상한 시간에 끊는다');
{
  check('빠른 작업은 값 그대로', (await withTimeout(Promise.resolve(42), 50, 'fast')) === 42);
  let message = '';
  try {
    await withTimeout(new Promise(() => {}), 20, 'mediapipe load');
  } catch (error) {
    message = (error as Error).message;
  }
  check('응답 없는 작업은 상한 시간에 reject', message.includes('mediapipe load timeout'), message);
  let rejectedWith = '';
  try {
    await withTimeout(Promise.reject(new Error('boom')), 50, 'load');
  } catch (error) {
    rejectedWith = (error as Error).message;
  }
  check('원래 오류는 그대로 전달', rejectedWith === 'boom');
  check('로드 타임아웃 기본 20초', FACE_LOAD_TIMEOUT_MS === 20_000);
  check('추론 타임아웃 기본 6초', FACE_DETECT_TIMEOUT_MS === 6_000);
}

console.log('\n[2] WASM 버전 고정 — 설치된 @mediapipe/tasks-vision 과 같은 버전(@latest 금지)');
{
  const installed = JSON.parse(read('node_modules/@mediapipe/tasks-vision/package.json')).version as string;
  check(`FACE_WASM_URL 이 설치 버전 ${installed} 로 고정`, FACE_WASM_URL === `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${installed}/wasm`, FACE_WASM_URL);
  check('WASM URL 에 @latest 없음', !FACE_WASM_URL.includes('@latest'));
  check('모델 URL 은 face_landmarker.task', FACE_MODEL_URL.endsWith('/face_landmarker/face_landmarker/float16/1/face_landmarker.task'));
  const aiMatte = read('src/lib/studio/ai-matte.ts');
  check('ai-matte.ts 와 같은 WASM 버전을 쓴다', aiMatte.includes(`@mediapipe/tasks-vision@${installed}/wasm`));
}

console.log('\n[3] 세션 — 로드 타임아웃 → null(폴백) → 세션 비활성화 → 두 번째 호출 즉시 폴백');
{
  let loadCalls = 0;
  const reasons: string[] = [];
  const session = createFaceLandmarkerSession({
    load: () => { loadCalls++; return new Promise<FaceLandmarkerLike>(() => {}); },
    loadTimeoutMs: 60,
    detectTimeoutMs: 20,
    onDisable: (reason) => reasons.push(reason),
  });
  const started = Date.now();
  const first = await session.ensure();
  const elapsedFirst = Date.now() - started;
  check('로드가 멎어도 상한(60ms)에 ensure() 가 null 로 끝난다', first === null && elapsedFirst >= 50, `elapsed=${elapsedFirst}`);
  check('로더 호출은 1회', loadCalls === 1);
  check('세션 동안 비활성화', session.isDisabled() === true && (session.disabledReason() ?? '').includes('timeout'), session.disabledReason() ?? '');
  check('onDisable 안내가 1회 불린다', reasons.length === 1);

  const again = Date.now();
  const second = await session.ensure();
  const elapsedSecond = Date.now() - again;
  check('두 번째 ensure() 는 즉시 null(로더 재시도 0)', second === null && loadCalls === 1 && elapsedSecond < 30, `elapsed=${elapsedSecond}`);
  const detected = await session.detect({});
  check('비활성 세션의 detect() 도 즉시 null(색상 기반 폴백으로 직행)', detected === null && loadCalls === 1);
  check('준비 상태 아님', session.isReady() === false);
}

console.log('\n[4] 세션 — 로드 오류(reject) 도 세션 비활성화');
{
  let loadCalls = 0;
  const session = createFaceLandmarkerSession({
    load: async () => { loadCalls++; throw new Error('wasm 404'); },
    loadTimeoutMs: 50,
    detectTimeoutMs: 20,
  });
  const first = await session.ensure();
  check('로드 예외 → null', first === null && session.isDisabled() === true && (session.disabledReason() ?? '').includes('wasm 404'));
  const second = await session.ensure();
  check('이후 호출은 재시도 없이 null', second === null && loadCalls === 1);
}

console.log('\n[5] 세션 — 정상 로드 1회 재사용 · 첫 얼굴 랜드마크 반환');
{
  let loadCalls = 0;
  let detectCalls = 0;
  const face = [{ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }];
  const landmarker: FaceLandmarkerLike = {
    detect: () => { detectCalls++; return { faceLandmarks: [face] }; },
  };
  const session = createFaceLandmarkerSession({ load: async () => { loadCalls++; return landmarker; }, loadTimeoutMs: 50, detectTimeoutMs: 50 });
  const a = await session.ensure();
  const b = await session.ensure();
  check('ensure() 는 같은 모델을 재사용(로더 1회)', a === landmarker && b === landmarker && loadCalls === 1 && session.isReady() === true);
  const found = await session.detect({});
  check('detect() — 첫 얼굴 랜드마크 배열', Array.isArray(found) && found.length === 2 && found[0].x === 0.4);
  await session.detect({});
  check('모델이 살아 있으면 매 사진 추론', detectCalls === 2 && session.isDisabled() === false);
}

console.log('\n[6] 세션 — 추론 타임아웃·예외 → null + 세션 비활성화 · 얼굴 없음은 비활성화 안 함');
{
  let detectCalls = 0;
  const hanging: FaceLandmarkerLike = { detect: () => { detectCalls++; return new Promise(() => {}); } };
  const session = createFaceLandmarkerSession({ load: async () => hanging, loadTimeoutMs: 50, detectTimeoutMs: 30 });
  const started = Date.now();
  const found = await session.detect({});
  const elapsed = Date.now() - started;
  check('추론이 멎어도 상한(30ms)에 null', found === null && elapsed >= 25, `elapsed=${elapsed}`);
  check('추론 타임아웃 → 세션 비활성화', session.isDisabled() === true && session.isReady() === false);
  const second = await session.detect({});
  check('다음 호출은 즉시 null(추론 재시도 0)', second === null && detectCalls === 1);

  const throwing = createFaceLandmarkerSession({
    load: async () => ({ detect: () => { throw new Error('inference crash'); } }),
    loadTimeoutMs: 50,
    detectTimeoutMs: 30,
  });
  check('추론 예외 → null + 세션 비활성화', (await throwing.detect({})) === null && throwing.isDisabled() === true);

  let noFaceCalls = 0;
  const noFace = createFaceLandmarkerSession({
    load: async () => ({ detect: () => { noFaceCalls++; return { faceLandmarks: [] }; } }),
    loadTimeoutMs: 50,
    detectTimeoutMs: 30,
  });
  check('얼굴 미검출 → null 이지만 모델은 살려 둔다(다음 사진 재시도)', (await noFace.detect({})) === null && noFace.isDisabled() === false && noFace.isReady() === true);
  await noFace.detect({});
  check('미검출 뒤에도 추론 계속', noFaceCalls === 2);
}

console.log('\n[7] analyze.ts 배선 — 세션 가드 사용 · @latest 제거 · 색상 폴백 유지');
{
  const analyze = read('src/lib/face/analyze.ts');
  check("landmarker 세션 모듈을 import", analyze.includes("import { createFaceLandmarkerSession, FACE_MODEL_URL, FACE_WASM_URL, type FaceLandmark") && analyze.includes("from './landmarker'"));
  check('createFaceLandmarkerSession 으로 세션 생성', analyze.includes('const faceLandmarkerSession = createFaceLandmarkerSession({'));
  check('WASM·모델 URL 은 고정 상수 사용', analyze.includes('FilesetResolver.forVisionTasks(FACE_WASM_URL)') && analyze.includes('modelAssetPath: FACE_MODEL_URL'));
  check('@latest/wasm 제거됨', !analyze.includes('@latest/wasm'));
  check('타임아웃 없는 옛 ensureLandmarker/전역 변수 제거', !analyze.includes('ensureLandmarker') && !analyze.includes('landmarkerReady') && !analyze.includes('landmarkerError'));
  check('analyzeSelfie 가 session.detect(canvas) 를 기다린다', analyze.includes('const landmarks = await faceLandmarkerSession.detect(canvas);'));
  const detectAt = analyze.indexOf('const landmarks = await faceLandmarkerSession.detect(canvas);');
  const fallbackAt = analyze.indexOf('return analyzeByColor(data, W, H);', detectAt);
  check('랜드마크가 없거나 타임아웃이면 색상 기반 폴백으로 내려간다', detectAt > 0 && fallbackAt > detectAt && analyze.includes('if (landmarks) {'));
  check('dynamic import 는 세션 load 안에서만', (analyze.match(/import\('@mediapipe\/tasks-vision'\)/g) ?? []).length === 1 && analyze.indexOf("import('@mediapipe/tasks-vision')") > analyze.indexOf('createFaceLandmarkerSession({'));
}

console.log('\n[8] UploadFlow 배선 — 전체 상한(30초) + finally 에서 busy 해제 보장');
{
  const upload = read('src/components/studio/UploadFlow.tsx');
  check('runPhotoAnalysis 를 import', upload.includes("import { runPhotoAnalysis } from '@/lib/studio/photo-analysis'"));
  const onFileStart = upload.indexOf('const onFile = useCallback(async (file: File) => {');
  const onFileEnd = upload.indexOf('}, [subjectKind, locale]);', onFileStart);
  const onFile = onFileStart >= 0 && onFileEnd > onFileStart ? upload.slice(onFileStart, onFileEnd) : '';
  check('onFile — setBusy(true) 로 시작', onFile.includes('setBusy(true);'));
  check('onFile — 상한 있는 runPhotoAnalysis 로 분석(맨 await analyzeSelfie 제거)', onFile.includes('const result = await runPhotoAnalysis(file, subjectKind, { analyzeSelfie, analyzePetPhoto });') && !onFile.includes('await analyzeSelfie(file)'));
  const awaitAt = onFile.indexOf('await runPhotoAnalysis(');
  const finallyAt = onFile.indexOf('} finally {');
  const releaseAt = onFile.indexOf('setBusy(false);', finallyAt);
  check('onFile — catch 뒤 finally 에서 busy 를 푼다(분석이 어떤 이유로 끝나도)', awaitAt >= 0 && finallyAt > awaitAt && releaseAt > finallyAt);
  check('분석 호출이 try 블록 안', onFile.indexOf('try {') < awaitAt && awaitAt < finallyAt);
}

console.log('\n[9] runPhotoAnalysis — 상한 초과 시 reject(→ finally busy 해제), 펫 분기 유지');
{
  const file = { name: 'selfie.jpg', type: 'image/jpeg', size: 1000 } as unknown as File;
  const okResult = { ok: true, palette: {}, signature: {}, metrics: {}, issues: [] } as unknown as FaceAnalysis;
  let selfieCalls = 0;
  let petCalls = 0;
  const runner = {
    analyzeSelfie: () => { selfieCalls++; return new Promise<FaceAnalysis>(() => {}); },
    analyzePetPhoto: async () => { petCalls++; return okResult; },
  };
  check('기본 상한 = 30초(내부 로드 20초 + 추론 6초보다 길다)', PHOTO_ANALYSIS_DEADLINE_MS === 30_000 && PHOTO_ANALYSIS_DEADLINE_MS > FACE_LOAD_TIMEOUT_MS + FACE_DETECT_TIMEOUT_MS);

  let message = '';
  let busy = true;
  const isBusy = (): boolean => busy;
  const started = Date.now();
  try {
    // UploadFlow 의 onFile 과 같은 try/finally 구조 — 상한에 걸려도 busy 가 풀려야 한다
    busy = true;
    await (async () => {
      try {
        return await runPhotoAnalysis(file, 'person', runner, 40);
      } finally {
        busy = false;
      }
    })();
  } catch (error) {
    message = (error as Error).message;
  }
  const elapsed = Date.now() - started;
  check('분석이 멎어도 상한(40ms)에 reject', message.includes('photo analysis timeout') && elapsed >= 30, `message=${message}`);
  check('reject 뒤 busy 해제(finally)', isBusy() === false && selfieCalls === 1);

  const pet = await runPhotoAnalysis(file, 'pet', runner, 40);
  check('반려동물은 analyzePetPhoto 경로', pet === okResult && petCalls === 1 && selfieCalls === 1);

  const fast = await runPhotoAnalysis(file, 'person', { analyzeSelfie: async () => okResult, analyzePetPhoto: async () => okResult }, 40);
  check('빠른 분석은 그대로 반환', fast === okResult);
  await sleep(1);
}

console.log(`\n결과: ${passed} passed / ${failed} failed`);
assert.ok(failed === 0, 'face landmarker / deadline guard tests failed');
process.exit(failed ? 1 : 0);
