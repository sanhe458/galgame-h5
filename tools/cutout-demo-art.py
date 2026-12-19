"""把棋盘格/绿幕背景的差分图抠成真透明 PNG，并切成 2x2 表情。"""
import sys
from collections import deque
from PIL import Image
import numpy as np

def flood_bg(cand):
    h, w = cand.shape
    bg = np.zeros((h, w), bool)
    dq = deque()
    for x in range(w):
        for y in (0, h - 1):
            if cand[y, x] and not bg[y, x]:
                bg[y, x] = True; dq.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if cand[y, x] and not bg[y, x]:
                bg[y, x] = True; dq.append((y, x))
    while dq:
        y, x = dq.popleft()
        if y > 0 and cand[y-1, x] and not bg[y-1, x]: bg[y-1, x] = True; dq.append((y-1, x))
        if y < h-1 and cand[y+1, x] and not bg[y+1, x]: bg[y+1, x] = True; dq.append((y+1, x))
        if x > 0 and cand[y, x-1] and not bg[y, x-1]: bg[y, x-1] = True; dq.append((y, x-1))
        if x < w-1 and cand[y, x+1] and not bg[y, x+1]: bg[y, x+1] = True; dq.append((y, x+1))
    return bg

def cut(path, out, mode="checker"):
    im = Image.open(path).convert("RGB")
    a = np.array(im).astype(np.int16)
    mx = a.max(axis=2); mn = a.min(axis=2)
    if mode == "green":
        # 绿幕：绿通道显著高于红蓝
        cand = (a[..., 1] - np.maximum(a[..., 0], a[..., 2]) > 40)
    else:
        # 棋盘格：低饱和且很亮
        cand = (mn > 200) & ((mx - mn) < 22)
    bg = flood_bg(cand)
    alpha = np.where(bg, 0, 255).astype(np.uint8)
    rgba = np.dstack([a.astype(np.uint8), alpha])
    Image.fromarray(rgba, "RGBA").save(out)
    print(path, "bg%", round(float(bg.mean() * 100), 1), "->", out)

if __name__ == "__main__":
    cut(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else "checker")
