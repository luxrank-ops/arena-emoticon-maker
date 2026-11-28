# 반려동물 다이컷 스티커 누끼 (2026-11-29)

← 앱 구조·페이월은 [emotihak-webapp.md](../../memory/topics/github-luxrank-ops-portfolio/docs/emotihak-webapp.md),
11-26~27 런칭 준비는 [emotihak-launch-nov2026.md](../../memory/topics/github-luxrank-ops-portfolio/docs/emotihak-launch-nov2026.md).

## 계기 — 사용자 레퍼런스

11-29 아침, 사용자가 타 앱(이모티미)으로 만든 시츄 스티커 11장을 붙이고 이렇게 말했다.

> "반려동물 결과물이 이렇게 이정도의 누끼가 좋은것같아. 누끼 효과만 이정도 좋아. 적당히 표현 된것 같아"

레퍼런스의 특징은 세 가지다.

1. 털 실루엣이 **잔털 하나하나 따라가지 않고** 매끈하게 정리돼 있다.
2. 그 실루엣 바깥에 **굵은 흰 테두리**(360 기준 약 7px, 한 변의 약 2%)가 두른다.
3. 흰 테두리 바깥에 **1~2px 연회색 윤곽선**(약 #C9C9CD)이 한 줄 — 인쇄해 오린 스티커 느낌.

11-27 에는 이 정리가 안 돼 털 끝이 거칠게 뜯겨 보여서 "누끼를 안 따는 게 좋다"로 원본 배경 + 둥근 프레임으로
돌렸는데, 이번에 레퍼런스 수준의 정리가 가능해져 **다이컷 누끼를 기본으로 되돌렸다**(프레임은 옵션으로 유지).

## 무엇을 바꿨나

### 1) 다이컷 엔진 — `src/lib/studio/matte.ts`

| 함수 | 역할 |
|---|---|
| `smoothAlphaMask(alpha, w, h, {despeckle, smooth, floor, ceil})` | 모폴로지 열기로 1~2px 잔털·돌기 제거 → 가우시안 → 알파 스냅(0.08 미만 제거, 0.92 이상 채움) |
| `outsideDistance(solid, w, h)` | 5-7 챔퍼 거리변환(2패스). 대각선 오차 약 1% — 모서리에서도 테두리 두께가 일정 |
| `dieCutSilhouette(data, w, h, {border, contour, color})` | 흰 테두리(밴드 안쪽 꽉 참, 바깥 1px 안티앨리어스) + 연회색 윤곽. 그림 **뒤**에 까는 RGBA |
| `DIE_CUT_DEFAULT` | border 0.019 · contour 0.005 · color #C9C9CD (캔버스 한 변 대비) |

거리변환을 쓰는 이유: 단순 팽창(dilate)은 대각선 방향에서 테두리가 얇아지고 계단이 진다. 거리 기반으로
`alpha = clamp(border - d + 0.5)` 를 계산하면 어떤 방향에서도 두께가 같고 가장자리가 1px 로 부드럽다.

### 2) 생성·후처리 파이프라인 — `src/lib/export.ts`

- `renderFrameCanvas` 에 `dieCut?: boolean` 옵션 추가. **기본값은 실사 사진 컷(`tone === 'photo-sticker'`)이면 켜짐**.
- 누끼(색상/AI) 직후 `smoothAlphaMask` 로 그림 알파를 다듬고, 외곽선 단계에서 `dieCutSilhouette` 를 깐다.
  - despeckle 반지름 `size/400`, 가우시안 σ `size/520` — 360·512 어디서든 같은 세기.
  - 테두리 두께는 화면의 외곽선 슬라이더 값(360 기준 px)을 캔버스 크기에 맞춰 환산한다.
- `dieCut: false` 면 옛 단순 흰 외곽선(`outlineSilhouette`)으로 돌아간다.

### 3) 반려동물 기본값

- **펫 AI 팩(`PackViewer`)** — `petPhotoFrame`(원본 배경 프레임) → `petDieCut`(다이컷, 테두리 7). 팩 화면 안내 문구도 교체.
- **`/studio/photo`** — `?subject=pet` 으로 들어와도 `initialBackdrop = 'cutout'`(다이컷)로 시작. '배경 유지(사진 프레임)' 토글은 유지.
- **생성 프롬프트(`gemini-render.ts`)** — 반려동물 실사는 다시 **단색 흰 배경**을 요구한다(`PET_PHOTO_BACKGROUND_RULES`).
  배경 제거·잔털 정리·테두리는 앱이 맡고, 모델에는 "테두리·그림자·글로우를 그리지 말라"고 명시.

### 4) 실사 샘플 — `public/samples/photo/pet-dog-*.webp`

- `scripts/diecut-sample.py` 로 새로 만들었다(u2net → 잔털 정리 → 거리변환 다이컷). 앱과 같은 순서·같은 비율.
- `src-dog.webp` 는 같은 강아지의 누끼 전(흰 배경) 사진으로 교체 — '원본 → 스티커' 스트립의 앞 컷과 톤이 맞는다.
- 컷 3종: 앉아서 돌아보기(**오늘 늦게 와?**) · 앞발 들기(**지금 뭐 먹어?**) · 볼 짚고 부끄(**나 좀 봐줘**).

### 5) 문구

- `/pets` · 홈 · 업로드 화면 · `/studio/photo` 메타설명에서 "원본 배경 + 둥근 프레임" → "다이컷 스티커(굵은 흰 테두리 + 얇은 회색 윤곽)".
- 마감 방식 토글 첫 버튼 이름: '누끼 (투명)' → '다이컷 스티커'.

## 검증

- `npx tsx scripts/test-diecut.ts` — 22 checks(잔털 정리·거리변환·테두리/윤곽 위치·두께 비율·빈 입력).
- `npm test` 전체 통과(다이컷 포함), `tsc --noEmit` 0 오류, `eslint .` 0 오류(경고 6건은 기존 것).
- `scripts/test-sample-cuts.ts` 를 다이컷 서명(바깥 연회색 → 안쪽 흰색) 검사로 갱신.
- 로컬 `next start` + Playwright(390×844 모바일): `/pets` 예시 스트립, 홈, `/studio/photo?subject=pet` 업로드 후 캔버스 캡처로 확인.

## 남은 것

- 실제 반려견 사진(배경 복잡)은 기기 안 MediaPipe 세그멘터(deeplab_v3) 해상도 한계로 실루엣이 뭉툭하다.
  다이컷 테두리가 이를 가려 주지만, 생성 팩(흰 배경)만큼 매끈하지는 않다 — 상용 모델 도입은 별도 판단.
- `/studio/photo` 외곽선 슬라이더(0~14px)는 다이컷 테두리 두께로 그대로 쓰인다. 0 이면 외곽선 없이 알파만 다듬는다.
