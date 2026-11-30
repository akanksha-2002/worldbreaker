"""Procedural textures: a round magma pool decal (crust plates split by glowing cracks)."""
import numpy as np
from PIL import Image, ImageFilter
rng = np.random.default_rng(7)
N = 512
y, x = np.mgrid[0:N, 0:N] / N * 2 - 1
r = np.hypot(x, y)
ang = np.arctan2(y, x)

def fbm(seed, oct=5):
    g = np.random.default_rng(seed)
    out = np.zeros((N, N))
    for o in range(oct):
        s = 4 * 2 ** o
        n = g.random((s + 1, s + 1))
        img = Image.fromarray((n * 255).astype(np.uint8)).resize((N, N), Image.BICUBIC)
        out += np.asarray(img) / 255 / 2 ** o
    return out / 2

# voronoi crust plates
pts = rng.random((70, 2)) * 2 - 1
d = np.stack([np.hypot(x - px, y - py) for px, py in pts])
d.sort(axis=0)
edge = d[1] - d[0]  # 0 on cracks
idx = np.argmin(np.stack([np.hypot(x - px, y - py) for px, py in pts]), axis=0)
molten_cell = (rng.random(len(pts)) < 0.28)[idx]
warp = fbm(3)
crack = np.clip(1 - (edge + (warp - 0.5) * 0.05) / 0.06, 0, 1) ** 1.3
crack = np.maximum(crack, molten_cell * (0.55 + 0.35 * fbm(13)))
# edge mask: wobbly circle
rim = 0.86 + (fbm(5, 3) - 0.5) * 0.18 + 0.03 * np.sin(ang * 7)
mask = np.clip((rim - r) / 0.08, 0, 1)
heat = np.clip(1.15 - r / rim, 0, 1)  # hotter toward the middle
glow = np.clip(crack * (0.55 + 0.6 * heat) + heat ** 3 * 0.35 * fbm(9), 0, 1)
crust = 0.10 + 0.10 * fbm(11)
R = crust * 0.9 + glow * 1.0
G = crust * 0.45 + glow ** 1.5 * 0.62
B = crust * 0.35 + glow ** 3 * 0.18
# darker cooled ring near the edge
cool = np.clip((r / rim - 0.75) / 0.25, 0, 1)
R *= 1 - cool * 0.5; G *= 1 - cool * 0.6; B *= 1 - cool * 0.4
A = mask
img = np.dstack([R, G, B, A])
Image.fromarray((np.clip(img, 0, 1) * 255).astype(np.uint8), 'RGBA').save('assets/textures/lava_pool.png', optimize=True)
# emissive-only map (cracks/heat) — black elsewhere
E = np.dstack([glow, glow ** 1.5 * 0.55, glow ** 3 * 0.12]) * mask[..., None]
Image.fromarray((np.clip(E, 0, 1) * 255).astype(np.uint8), 'RGB').save('assets/textures/lava_pool_glow.png', optimize=True)
print('ok')

# soft round particle sprite (white; tinted by the particle colour)
n = 64
yy, xx = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
rr = np.hypot(xx, yy)
a = np.clip(1 - rr, 0, 1) ** 2.2
Image.fromarray((np.dstack([np.ones_like(a), np.ones_like(a), np.ones_like(a), a]) * 255).astype(np.uint8), 'RGBA').save('assets/textures/spark.png')

# flame sprite: a licking teardrop flame, hot yellow core -> orange -> red edge (tinted white-ish)
n = 128
yy, xx = np.mgrid[0:n, 0:n] / (n - 1)
cx = 0.5 + 0.04 * np.sin(yy * 9)
w = 0.34 * np.clip((yy - 0.05) / 0.95, 0, 1) ** 0.6  # narrow at the top, round at the bottom
w *= np.clip((1.0 - yy) / 0.35, 0, 1) ** 0.4 + 0.6
d = np.abs(xx - cx) / np.maximum(w, 1e-3)
body = np.clip(1 - d, 0, 1) * np.clip((yy - 0.02) / 0.25, 0, 1) * np.clip((0.98 - yy) / 0.2, 0, 1)
noise = fbm(21, 4)[:n, :n] if False else np.asarray(Image.fromarray((fbm(21, 4) * 255).astype(np.uint8)).resize((n, n))) / 255
heat = np.clip(body * (0.75 + 0.5 * noise), 0, 1)
R = np.clip(heat * 2.2, 0, 1)
Gc = np.clip(heat ** 1.4 * 1.5, 0, 1)
Bc = np.clip(heat ** 3 * 1.2, 0, 1)
A = np.clip(heat * 1.8, 0, 1)
Image.fromarray((np.dstack([R, Gc, Bc, A]) * 255).astype(np.uint8), 'RGBA').save('assets/textures/flame.png')
print('flame ok')
