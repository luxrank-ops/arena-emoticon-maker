/**
 * 다이컷 스티커 엔진 회귀 테스트 — 잔털 정리·흰 테두리·얇은 회색 윤곽
 * 실행: npx tsx scripts/test-diecut.ts
 *  · 캔버스 없이 픽셀 배열만으로 검증한다(브라우저 없이 도는 순수 함수).
 *  · 실제 사진 결과는 /studio/photo 라이브 확인으로 본다.
 */
import assert from 'node:assert/strict';
import { DIE_CUT_DEFAULT, dieCutSilhouette, dieCutThickness, outsideDistance, smoothAlphaMask } from '../src/lib/studio/matte';

let passed = 0;
function check(name: string, condition: boolean, extra = '') {
  assert.ok(condition, `${name}${extra ? ` — ${extra}` : ''}`);
  passed++;
  console.log(`ok  ${name}`);
}

const W = 200;
const H = 200;

/** 가운데 사각형(60~139)만 불투명한 알파 */
function rectAlpha(): Uint8Array {
  const alpha = new Uint8Array(W * H);
  for (let y = 60; y < 140; y++) for (let x = 60; x < 140; x++) alpha[y * W + x] = 255;
  return alpha;
}

function rgba(alpha: Uint8Array): Uint8Array {
  const data = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    data[i * 4] = 120;
    data[i * 4 + 1] = 90;
    data[i * 4 + 2] = 60;
    data[i * 4 + 3] = alpha[i];
  }
  return data;
}

// ── 1. 잔털 정리(모폴로지 열기) ───────────────────────────────
{
  const alpha = rectAlpha();
  // 사각형 오른쪽에 1px짜리 털 한 올을 붙인다
  for (let x = 140; x < 160; x++) alpha[100 * W + x] = 255;
  const kept = smoothAlphaMask(alpha, W, H, { despeckle: 0, smooth: 0, floor: 0, ceil: 1 });
  check('정리 없이는 1px 잔털이 남는다', kept[100 * W + 155] === 255);

  const cleaned = smoothAlphaMask(alpha, W, H, { despeckle: 2, smooth: 0, floor: 0, ceil: 1 });
  check('잔털 정리 후 1px 돌기는 사라진다', cleaned[100 * W + 155] === 0, `got ${cleaned[100 * W + 155]}`);
  check('큰 덩어리(사각형 내부)는 그대로 남는다', cleaned[100 * W + 100] === 255);
  check('사각형 경계 1px 안쪽도 남는다', cleaned[60 * W + 100] === 255);
}

// ── 2. 알파 스냅 ────────────────────────────────────────────
{
  const alpha = new Uint8Array(W * H).fill(12);
  const snapped = smoothAlphaMask(alpha, W, H, { floor: 0.1, ceil: 0.9 });
  check('옅은 먼지(5%)는 지운다', snapped[100 * W + 100] === 0);
  const strong = new Uint8Array(W * H).fill(250);
  check('거의 불투명(98%)은 꽉 채운다', smoothAlphaMask(strong, W, H, { floor: 0.1, ceil: 0.9 })[0] === 255);
}

// ── 3. 거리변환 — 사각형 바깥 거리 ─────────────────────────────
{
  const solid = new Uint8Array(W * H);
  for (let y = 60; y < 140; y++) for (let x = 60; x < 140; x++) solid[y * W + x] = 1;
  const dist = outsideDistance(solid, W, H);
  check('불투명 안쪽 거리는 0', dist[100 * W + 100] === 0);
  check('바로 바깥 1px 거리는 1', Math.abs(dist[100 * W + 59] - 1) < 0.01, `got ${dist[100 * W + 59]}`);
  check('가로 10px 바깥은 10', Math.abs(dist[100 * W + 50] - 10) < 0.02, `got ${dist[100 * W + 50]}`);
  check('대각선 거리도 픽셀 단위와 같다', Math.abs(dist[50 * W + 50] - Math.hypot(10, 10)) < 0.4, `got ${dist[50 * W + 50]}`);
}

// ── 4. 다이컷 실루엣 — 흰 테두리 + 회색 윤곽 ──────────────────
{
  const border = 8;
  const contour = 2;
  const ring = dieCutSilhouette(rgba(rectAlpha()), W, H, { border, contour });
  const at = (x: number, y = 100) => [ring[(y * W + x) * 4], ring[(y * W + x) * 4 + 1], ring[(y * W + x) * 4 + 2], ring[(y * W + x) * 4 + 3]];

  check('테두리 안쪽은 흰색', at(56)[0] === 255 && at(56)[1] === 255 && at(56)[3] === 255, `got ${at(56)}`);
  check('바깥 얇은 윤곽은 연회색', Math.abs(at(60 - border - 1)[0] - DIE_CUT_DEFAULT.contourColor[0]) <= 2 && at(60 - border - 1)[3] === 255, `got ${at(60 - border - 1)}`);
  check('윤곽 바깥은 투명', at(60 - border - contour - 2)[3] === 0, `got ${at(60 - border - contour - 2)}`);
  check('피사체 안쪽은 흰색으로 덮인다', at(100)[0] === 255 && at(100)[3] === 255);

  // 두께는 대각선에서도 같다 — 45도 방향에서 흰 테두리가 살아 있는지
  const diag = ring[((60 - 5) * W + (60 - 5)) * 4 + 3];
  check('대각선 모서리에도 테두리가 있다', diag > 0, `alpha ${diag}`);

  // 두께 0/0 이면 아무것도 그리지 않는다
  const none = dieCutSilhouette(rgba(rectAlpha()), W, H, { border: 0, contour: 0 });
  check('두께 0이면 빈 실루엣', none[100 * W * 4 + 3] === 0);
}

// ── 5. 두께 비율 — 360·512 에서 같은 비율 ─────────────────────
{
  check('360 기준 기본 테두리는 약 7px', dieCutThickness(360) === 7, `got ${dieCutThickness(360)}`);
  check('512 기준 기본 테두리는 약 10px', dieCutThickness(512) === 10, `got ${dieCutThickness(512)}`);
  check('최소 2px 은 보장한다', dieCutThickness(60) >= 2);
  check('윤곽은 테두리보다 얇다', DIE_CUT_DEFAULT.contour < DIE_CUT_DEFAULT.border);
}

// ── 6. 빈 입력 안전성 ────────────────────────────────────────
{
  const empty = dieCutSilhouette(new Uint8Array(0), 0, 0, { border: 4, contour: 1 });
  check('빈 입력은 빈 배열', empty.length === 0);
  const alpha = new Uint8Array(W * H);
  check('완전 투명이면 실루엣도 비어 있다', dieCutSilhouette(rgba(alpha), W, H, { border: 5, contour: 1 }).every((v) => v === 0));
}

console.log(`\n${passed} checks passed — 다이컷 스티커 엔진`);
