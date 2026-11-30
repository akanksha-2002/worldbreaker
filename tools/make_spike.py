"""Procedural assets for the boss fight:
- assets/models/spike.glb   : a faceted obsidian spike cluster with glowing molten cracks (eruptions)
- assets/textures/beam.png  : a streaky light-ray texture (Vorax's death rays)
- assets/textures/shock_ring.png : a fiery shockwave ring (phase II transformation)
Run from the project root: python3 tools/make_spike.py
"""
import sys
import io
import numpy as np
import trimesh
import pygltflib
from PIL import Image, ImageFilter

rng = np.random.default_rng(11)


def fbm(n, seed, octaves=5):
    g = np.random.default_rng(seed)
    out = np.zeros((n, n))
    for o in range(octaves):
        s = 4 * 2 ** o
        img = Image.fromarray((g.random((s + 1, s + 1)) * 255).astype(np.uint8)).resize((n, n), Image.BICUBIC)
        out += np.asarray(img) / 255 / 2 ** o
    return out / 2


# ---------------------------------------------------------------- spike textures
N = 512
yy, xx = np.mgrid[0:N, 0:N] / N
pts = rng.random((60, 2))
d = np.stack([np.hypot((xx - px + 0.5) % 1 - 0.5, (yy - py + 0.5) % 1 - 0.5) for px, py in pts])  # tileable in u
d.sort(axis=0)
crack = np.clip(1 - (d[1] - d[0]) / 0.03, 0, 1) ** 1.5
height = 1 - yy  # image top = v 1 = tip
heat = np.clip(height * 1.3 - 0.15, 0, 1)
crack_e = crack * (0.25 + 0.95 * heat) + np.clip(height - 0.82, 0, 1) * 4 * (0.6 + 0.4 * fbm(N, 3))  # glowing tip
crack_e = np.clip(crack_e, 0, 1)
stone = 0.07 + 0.09 * fbm(N, 5) + 0.05 * (np.asarray(Image.fromarray((rng.random((N, N)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))) / 255)
base = np.dstack([stone * 1.05 + crack_e * 0.5, stone * 0.92 + crack_e * 0.16, stone * 0.95 + crack_e * 0.04])
emis = np.dstack([crack_e, crack_e ** 1.6 * 0.4, crack_e ** 3 * 0.07])
base_img = Image.fromarray((np.clip(base, 0, 1) * 255).astype(np.uint8))
emis_img = Image.fromarray((np.clip(emis, 0, 1) * 255).astype(np.uint8))


# ---------------------------------------------------------------- spike geometry
def spike(h, r, sides, rings, lean, seed):
    g = np.random.default_rng(seed)
    verts, uvs, faces = [], [], []
    for j in range(rings + 1):
        t = j / rings
        rad = r * (1 - t) ** 1.15 * (1 + g.uniform(-0.12, 0.12))
        for i in range(sides + 1):
            a = 2 * np.pi * i / sides
            jit = 1 + (g.uniform(-0.18, 0.18) if i < sides else 0)
            verts.append([np.cos(a) * rad * jit + lean[0] * t * h, t * h, np.sin(a) * rad * jit + lean[1] * t * h])
            uvs.append([i / sides, t])
    # weld the seam column to the first column
    verts = np.array(verts)
    for j in range(rings + 1):
        verts[j * (sides + 1) + sides] = verts[j * (sides + 1)]
    W = sides + 1
    for j in range(rings):
        for i in range(sides):
            a, b, c, d2 = j * W + i, j * W + i + 1, (j + 1) * W + i, (j + 1) * W + i + 1
            faces += [[a, c, b], [b, c, d2]]
    m = trimesh.Trimesh(verts, np.array(faces), process=False)
    m.visual = trimesh.visual.TextureVisuals(uv=np.array(uvs))
    return m


parts = [spike(1.0, 0.42, 7, 7, (0.05, 0.02), 1), spike(0.62, 0.26, 6, 5, (0.35, 0.1), 2), spike(0.5, 0.22, 6, 5, (-0.25, -0.3), 3),
         spike(0.35, 0.18, 5, 4, (0.1, 0.4), 4)]
offs = [(0, 0, 0), (0.3, 0, 0.12), (-0.26, 0, -0.18), (0.05, 0, 0.32)]
for p, o in zip(parts, offs):
    p.apply_translation(o)
m = trimesh.util.concatenate(parts)
m.unmerge_vertices()  # flat-shaded facets
m.visual = trimesh.visual.TextureVisuals(uv=m.visual.uv, material=trimesh.visual.material.PBRMaterial(baseColorTexture=base_img, metallicFactor=0.0, roughnessFactor=0.75))
path = 'assets/models/spike.glb'
m.export(path)
G = pygltflib.GLTF2().load(path)
B = bytearray(G.binary_blob())


def add(pil):
    o = io.BytesIO()
    pil.save(o, 'JPEG', quality=88)
    dd = o.getvalue()
    while len(B) % 4:
        B.append(0)
    off = len(B)
    B.extend(dd)
    G.bufferViews.append(pygltflib.BufferView(buffer=0, byteOffset=off, byteLength=len(dd)))
    G.images.append(pygltflib.Image(bufferView=len(G.bufferViews) - 1, mimeType='image/jpeg'))
    G.textures.append(pygltflib.Texture(source=len(G.images) - 1))
    return len(G.textures) - 1


bt, et = add(base_img), add(emis_img)
M = G.materials[0]
M.pbrMetallicRoughness.baseColorTexture = pygltflib.TextureInfo(index=bt)
M.pbrMetallicRoughness.metallicFactor = 0.0
M.pbrMetallicRoughness.roughnessFactor = 0.75
M.emissiveTexture = pygltflib.TextureInfo(index=et)
M.emissiveFactor = [1, 1, 1]
G.buffers[0].byteLength = len(B)
G.set_binary_blob(bytes(B))
G.save(path)
print('spike', len(m.faces), 'tris')

# ---------------------------------------------------------------- light ray texture (u around, v along)
n = 256
yy, xx = np.mgrid[0:n, 0:n] / (n - 1)
streak = np.asarray(Image.fromarray((rng.random((1, n)) * 255).astype(np.uint8)).resize((n, n), Image.BICUBIC)) / 255
along = np.clip(np.minimum(yy, 1 - yy) / 0.35, 0, 1) ** 0.8  # soft at both ends
a = np.clip((0.55 + 0.6 * streak) * along, 0, 1)
core = np.clip(1 - np.abs(xx - 0.5) * 2, 0, 1) ** 0.5
rgb = np.dstack([np.ones_like(a), 0.9 + 0.1 * core, 0.7 + 0.3 * core])
Image.fromarray((np.dstack([rgb, a]) * 255).astype(np.uint8), 'RGBA').save('assets/textures/beam.png')

# ---------------------------------------------------------------- fiery shockwave ring
n = 512
yy, xx = np.mgrid[0:n, 0:n] / (n - 1) * 2 - 1
r = np.hypot(xx, yy)
ang = np.arctan2(yy, xx)
wob = 0.03 * np.sin(ang * 13) + 0.02 * np.sin(ang * 29 + 1.3) + (fbm(n, 9) - 0.5) * 0.06
edge = np.exp(-((r - 0.9 - wob) / 0.035) ** 2)
inner = np.clip((r - 0.45) / 0.45, 0, 1) ** 2.2 * (r < 0.93) * 0.55 * (0.6 + 0.8 * fbm(n, 12))
k = np.clip(edge + inner, 0, 1)
rgb = np.dstack([np.clip(k * 1.6, 0, 1), np.clip(k ** 1.5 * 0.9, 0, 1), np.clip(k ** 3 * 0.35, 0, 1)])
Image.fromarray((np.dstack([rgb, k]) * 255).astype(np.uint8), 'RGBA').save('assets/textures/shock_ring.png')
print('textures ok')

# white version of the ring for tinted (e.g. Volt-blue) shockwaves
img = Image.open('assets/textures/shock_ring.png').convert('RGBA')
a = np.asarray(img).astype(float) / 255
lum = np.clip(a[..., :3].max(-1), 0, 1)
w = np.dstack([lum, lum, lum, a[..., 3]])
Image.fromarray((w * 255).astype(np.uint8), 'RGBA').save('assets/textures/shock_ring_w.png')
print('white ring ok')


def volt_shield(seed, path):
    """Branching lightning arcs on a transparent canvas (wraps horizontally): the Volt energy shield."""
    from PIL import ImageDraw
    g = np.random.default_rng(seed)
    W, H = 1024, 512
    im = Image.new('L', (W * 3, H), 0)
    d = ImageDraw.Draw(im)

    def bolt(x0, y0, x1, y1, w, depth):
        pts = [(x0, y0), (x1, y1)]
        disp = np.hypot(x1 - x0, y1 - y0) * 0.22
        for _ in range(6):
            nxt = [pts[0]]
            for (ax, ay), (bx, by) in zip(pts, pts[1:]):
                mx, my = (ax + bx) / 2 + g.normal(0, disp), (ay + by) / 2 + g.normal(0, disp)
                nxt += [(mx, my), (bx, by)]
            pts = nxt
            disp *= 0.55
        d.line(pts, fill=255, width=w)
        if depth > 0:
            for _ in range(g.integers(1, 3)):
                i = g.integers(len(pts) // 4, len(pts) - 1)
                ax, ay = pts[i]
                ang = g.uniform(0, 2 * np.pi)
                ln = g.uniform(40, 120)
                bolt(ax, ay, ax + np.cos(ang) * ln, ay + np.sin(ang) * ln, max(1, w - 1), depth - 1)
    for _ in range(26):
        x0, y0 = g.uniform(W, 2 * W), g.uniform(20, H - 20)
        ang = g.uniform(0, 2 * np.pi)
        ln = g.uniform(120, 320)
        bolt(x0, y0, x0 + np.cos(ang) * ln, y0 + np.sin(ang) * ln, 3, 2)
    a = np.asarray(im).astype(float) / 255
    a = a[:, :W] + a[:, W:2 * W] + a[:, 2 * W:]  # wrap
    core = np.clip(a, 0, 1)
    glow = np.asarray(Image.fromarray((core * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(6))).astype(float) / 255
    k = np.clip(core * 0.9 + glow * 1.6, 0, 1)
    rgb = np.dstack([0.55 + 0.45 * core, 0.9 + 0.1 * core, np.ones_like(core)])  # white-hot core, cyan halo
    Image.fromarray((np.dstack([rgb, k]) * 255).astype(np.uint8), 'RGBA').save(path)


if __name__ == '__main__' and 'shield' in sys.argv:
    volt_shield(3, 'assets/textures/volt_shield_a.png')
    volt_shield(8, 'assets/textures/volt_shield_b.png')
    print('shield textures ok')
