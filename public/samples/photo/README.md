# 실사 사진 샘플 (public/samples/photo)

이모티학의 대표 예시는 **실사 사진 기반 스티커**입니다. 이 폴더는 /pets · /couple · /team ·
홈 히어로 · 영문 랜딩 · /waitlist 에서 쓰는 실사 컷과, 그 컷을 만든 원본 사진을 담고 있습니다.

| 파일 | 내용 |
|---|---|
| `src-dog.webp`, `src-couple.webp`, `src-team.webp` | 누끼 전 원본 사진('원본 → 스티커' 예시용) |
| `pet-dog-sit.webp`, `pet-dog-beg.webp`, `pet-dog-look.webp` | 반려동물 실사 컷 3종 (시츄 예시 사진 · 다이컷 스티커) |
| `couple-hug.webp`, `couple-sulk.webp`, `couple-heart.webp` | 커플 실사 컷 3종 |
| `team-laugh.webp`, `team-tired.webp`, `team-cheer.webp` | 팀·직장 실사 컷 3종 |

## 만든 방식

1. 스튜디오 사진(사람)을 생성하거나, 반려동물은 앱 소유자가 보내 준 사진에서 구도가 좋은 컷을 고른다.
2. **사람·커플·팀** — `emotihak-assets/cutout_u2net.py` 로 배경을 떼고 흰 외곽선을 붙여 512×512 투명 WebP 로 저장한다.
   - saliency 모델(u2net, onnxruntime)로 전경 확률을 먼저 얻고, 그 확률을 grabCut trimap 으로 넘겨 경계만 다듬는다.
   - 흰 셔츠·밝은 스웨터가 배경으로 빠지는 사진은 `--union`(예전 floodFill 알파와 합집합)으로 되살린다.
3. **반려동물** — 다이컷 스티커로 오린다(2026-11-29 사용자 피드백 "반려동물 결과물이 이정도의 누끼가 좋은것같아",
   참고 이미지: 부드러운 굵은 흰 테두리 + 바깥 얇은 연회색 윤곽).
   - `scripts/diecut-sample.py` 로 만든다: u2net 알파 → 모폴로지 열기(잔털 정리) → 가우시안 → 알파 스냅 →
     거리변환으로 **흰 테두리(한 변의 1.9%) + 얇은 회색 윤곽(#C9C9CD, 0.5%)**.
   - 앱이 실제로 그리는 순서(`src/lib/studio/matte.ts` 의 `smoothAlphaMask` · `dieCutSilhouette`)와 같다.
   - 2026-11-27 에는 털 때문에 누끼를 포기하고 원본 배경 + 둥근 프레임으로 마감했지만, 다이컷 누끼가 승인돼 되돌렸다.
   - `src-dog.webp` 는 같은 강아지의 누끼 전(흰 배경) 사진이다 — '원본 → 스티커' 스트립의 앞 컷.
4. 앱은 이 컷 위에 대사를 그림으로 굽지 않고 캘리그라피 레이어로 얹는다(`src/lib/photo-samples.ts`).

```bash
# 사람·커플·팀(누끼 + 흰 외곽선)
python3 emotihak-assets/cutout_u2net.py emotihak-assets/photo-samples/team-base.png \
  emotihak/public/samples/photo/team-laugh.webp

# 반려동물(다이컷: 흰 테두리 + 얇은 회색 윤곽)
python3 scripts/diecut-sample.py 입력.png public/samples/photo/pet-dog-sit.webp
```

## 표기 원칙

- 커플·팀 사진은 **앱 화면용으로 생성한 예시 사진**이며 실제 고객·모델의 사진이 아닙니다.
  반려동물 컷 3종(`pet-dog-*.webp`, `src-dog.webp`)도 같은 방식으로 만든 시츄 예시 사진이며, 특정 고객의 반려견을 지칭하지 않습니다.
  화면에서는 어느 쪽이든 항상 '예시 이미지입니다'로 표기합니다.
- 실제 사용자가 올린 사진은 서버에 저장하지 않습니다(앱 정책 동일).
