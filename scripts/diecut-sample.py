"""다이컷 스티커 샘플 생성기 — public/samples/photo/pet-dog-*.webp 를 만든 방식.

앱(src/lib/studio/matte.ts)과 같은 순서를 파이썬으로 옮겨 둔 참고 스크립트다.

1) u2net saliency + 흰 배경 색상으로 알파를 얻는다.
2) 모폴로지 열기(잔털 정리) → 가우시안 → 알파 스냅.
3) 거리변환으로 실루엣 바깥에 굵은 흰 테두리 + 얇은 연회색 윤곽(다이컷)을 그린다.

필요: numpy, opencv-python, onnxruntime, pillow, u2net.onnx
사용: python3 scripts/diecut-sample.py IN.png OUT.webp [--size 512]

2026-11-29 사용자 피드백(레퍼런스 "누끼 효과만 이정도 좋아")으로 반려동물 마감을
원본 배경 프레임에서 다이컷 누끼로 되돌리며 만들었다.
"""
import sys

import cv2
import numpy as np
from PIL import Image

MODEL = '/workspace/.tmp/u2net.onnx'
# 앱의 DIE_CUT_DEFAULT 와 같은 비율 (캔버스 한 변 대비)
BORDER_RATIO = 0.019
CONTOUR_RATIO = 0.005
CONTOUR_COLOR = (201, 201, 205)
_sess = None


def session():
    global _sess
    if _sess is None:
        import onnxruntime as ort
        _sess = ort.InferenceSession(MODEL, providers=['CPUExecutionProvider'])
    return _sess


def saliency(bgr):
    h, w = bgr.shape[:2]
    inp = cv2.resize(bgr, (320, 320), interpolation=cv2.INTER_AREA)
    inp = cv2.cvtColor(inp, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], np.float32)
    std = np.array([0.229, 0.224, 0.225], np.float32)
    inp = ((inp - mean) / std).transpose(2, 0, 1)[None].astype(np.float32)
    sess = session()
    out = sess.run(None, {sess.get_inputs()[0].name: inp})[0][0, 0]
    out = (out - out.min()) / max(out.max() - out.min(), 1e-6)
    return cv2.resize(out, (w, h), interpolation=cv2.INTER_LINEAR)


def base_alpha(bgr):
    """u2net 확률 + 모서리에서 이어진 흰 배경 제거."""
    h, w = bgr.shape[:2]
    sal = saliency(bgr)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    bright = (gray > 238).astype(np.uint8)
    ff = bright.copy()
    mask = np.zeros((h + 2, w + 2), np.uint8)
    for seed in [(0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)]:
        if ff[seed[1], seed[0]]:
            cv2.floodFill(ff, mask, seed, 2)
    bg = ff == 2
    a = np.clip((sal - 0.25) / 0.5, 0, 1)
    a[bg & (sal < 0.55)] = 0.0
    a = np.maximum(a, (sal > 0.9).astype(np.float32))
    return (a * 255).astype(np.uint8)


def smooth_alpha(alpha, despeckle=2, blur=2.0):
    """모폴로지 열기 → 가우시안 → 알파 스냅 (앱 smoothAlphaMask 와 같은 순서)."""
    a = cv2.erode(alpha, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * despeckle + 1,) * 2))
    a = cv2.dilate(a, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * despeckle + 1,) * 2))
    if blur > 0:
        a = cv2.GaussianBlur(a, (0, 0), blur)
    af = np.clip((a.astype(np.float32) / 255.0 - 0.10) / 0.80, 0, 1)
    return (af * 255).astype(np.uint8)


def diecut_ring(alpha, border, contour, color=CONTOUR_COLOR):
    """흰 테두리 + 얇은 회색 윤곽 (거리변환 · 1px 안티앨리어스)."""
    solid = (alpha >= 128).astype(np.uint8)
    d = cv2.distanceTransform(1 - solid, cv2.DIST_L2, 5)
    white_a = np.clip(border - d + 0.5, 0, 1) * 255.0
    gray_a = np.clip(border + contour - d + 0.5, 0, 1) * 255.0
    out = np.zeros((*solid.shape, 4), np.float32)
    out[:, :, 0], out[:, :, 1], out[:, :, 2] = color[2], color[1], color[0]
    out[:, :, 3] = gray_a
    wa = white_a / 255.0
    out[:, :, :3] = 255 * wa[..., None] + out[:, :, :3] * (1 - wa[..., None])
    out[:, :, 3] = white_a + out[:, :, 3] * (1 - wa)
    return np.clip(out, 0, 255).astype(np.uint8)


def build(src, dst, size=512, pad_ratio=0.045):
    bgr = cv2.imread(src, cv2.IMREAD_COLOR)
    if bgr is None:
        raise SystemExit(f'cannot read {src}')
    h, w = bgr.shape[:2]
    side = max(h, w)
    alpha = smooth_alpha(base_alpha(bgr), 2, 1.8 * side / 1000)
    rgba = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGBA)
    rgba[:, :, 3] = alpha
    ring = diecut_ring(alpha, max(2, round(side * BORDER_RATIO)), max(1, round(side * CONTOUR_RATIO)))

    base = Image.fromarray(ring, 'RGBA')
    base.alpha_composite(Image.fromarray(rgba, 'RGBA'))
    bbox = base.getchannel('A').getbbox()
    pad = int(side * pad_ratio)
    bbox = (max(0, bbox[0] - pad), max(0, bbox[1] - pad), min(base.width, bbox[2] + pad), min(base.height, bbox[3] + pad))
    base = base.crop(bbox)
    sq = max(base.size)
    canvas = Image.new('RGBA', (sq, sq), (255, 255, 255, 0))
    canvas.alpha_composite(base, ((sq - base.size[0]) // 2, (sq - base.size[1]) // 2))
    canvas = canvas.resize((size, size), Image.LANCZOS)
    canvas.save(dst, 'WEBP', quality=92, method=6)
    return canvas


if __name__ == '__main__':
    if len(sys.argv) < 3:
        raise SystemExit('usage: python3 scripts/diecut-sample.py IN.png OUT.webp [--size 512]')
    args = sys.argv[1:]
    out_size = 512
    if '--size' in args:
        out_size = int(args[args.index('--size') + 1])
        args = args[:args.index('--size')]
    img = build(args[0], args[1], out_size)
    print('saved', args[1], img.size)
