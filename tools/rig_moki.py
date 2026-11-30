"""Gives Moki a skeleton so his limbs bend instead of splitting (same idea as rig_vorax.py).

Input : art/moki.glb (the optimised single-mesh Moki), the two gauntlet models
Output: assets/models/moki_titan_rig.glb and moki_volt_rig.glb (Moki wearing each pair of gauntlets)

Bones: root (body), armL, armR (shoulders), legL, legR (hips). Smooth skin weights blend across
each joint. The gauntlets are rigid meshes attached to the arm bones, so they follow the fists.
Looping clips the game blends by weight: idle, walk, punchL, punchR, jump, cheer, raise.
(L / R here are the model's own +X / -X sides; the Decentraland loader mirrors X.)
"""
import io
import sys

import numpy as np
import pygltflib as G
from PIL import Image

sys.path.insert(0, 'tools')
from rig_vorax import q, smooth  # noqa: E402

JOINTS = {'armL': (-0.068, 0.06, 0.0), 'armR': (0.068, 0.06, 0.0), 'legL': (-0.038, -0.045, 0.0), 'legR': (0.038, -0.045, 0.0)}
ORDER = ['root', 'armL', 'armR', 'legL', 'legR']
FIST = 0.017, -0.11, 0.03  # fist position relative to the shoulder (x away from the body)
GAUNTLET_SCALE = 0.8 / 5.3  # 0.8 m in-world, Moki is scaled x5.3


def read(path):
    g = G.GLTF2().load(path)
    blob = g.binary_blob()

    def acc(i):
        a = g.accessors[i]
        bv = g.bufferViews[a.bufferView]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a.type]
        dt = np.dtype({G.FLOAT: np.float32, G.UNSIGNED_INT: np.uint32, G.UNSIGNED_SHORT: np.uint16, G.UNSIGNED_BYTE: np.uint8}[a.componentType])
        st = bv.byteStride or n * dt.itemsize
        raw = np.frombuffer(blob, np.uint8, count=(a.count - 1) * st + n * dt.itemsize, offset=(bv.byteOffset or 0) + (a.byteOffset or 0))
        r = np.ascontiguousarray(np.lib.stride_tricks.as_strided(raw, shape=(a.count, n * dt.itemsize), strides=(st, 1))).view(dt).reshape(a.count, n)
        return r if n > 1 else r.reshape(-1)

    def img(ti):
        if ti is None:
            return None
        bv = g.bufferViews[g.images[g.textures[ti.index].source].bufferView]
        return Image.open(io.BytesIO(blob[bv.byteOffset:bv.byteOffset + bv.byteLength])).convert('RGB')
    p = g.meshes[0].primitives[0]
    m = g.materials[p.material or 0]
    V = acc(p.attributes.POSITION).astype(np.float32)
    F = acc(p.indices).astype(np.uint32).reshape(-1, 3)
    UV = acc(p.attributes.TEXCOORD_0).astype(np.float32)
    # flat-ish normals from geometry (the source has none)
    N = np.zeros_like(V)
    fn = np.cross(V[F[:, 1]] - V[F[:, 0]], V[F[:, 2]] - V[F[:, 0]])
    for k in range(3):
        np.add.at(N, F[:, k], fn)
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    return dict(V=V, F=F, UV=UV, N=N.astype(np.float32), base=img(m.pbrMetallicRoughness.baseColorTexture), emis=img(m.emissiveTexture),
                bcf=m.pbrMetallicRoughness.baseColorFactor, rough=m.pbrMetallicRoughness.roughnessFactor)


def weights(V, F, iters=10):
    """Hard part labels (same split as before), then blended across each joint by diffusing the
    weights along the connected surface: the fist and the leg beside it are not connected, so
    they cannot bleed into each other, while the skin around a shoulder or hip blends smoothly."""
    x, y = V[:, 0], V[:, 1]
    arm = (np.abs(x) > 0.056) & (y > -0.105) & (y < 0.06)
    leg = (~arm) & (y < -0.045)
    L = np.zeros((len(V), len(ORDER)))
    L[:, 0] = 1
    for mask, k in [(arm & (x < 0), 'armL'), (arm & (x >= 0), 'armR'), (leg & (x < 0), 'legL'), (leg & (x >= 0), 'legR')]:
        L[mask] = 0
        L[mask, ORDER.index(k)] = 1
    # weld coincident vertices (UV seams) so the blend crosses them
    key = np.round(V * 1e5).astype(np.int64)
    _, wid, inv = np.unique(key, axis=0, return_index=True, return_inverse=True)
    inv = inv.reshape(-1)
    nW = len(wid)
    E = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    E = inv[E]
    E = E[E[:, 0] != E[:, 1]]
    E = np.unique(np.sort(E, 1), axis=0)
    Wv = np.zeros((nW, len(ORDER)))
    np.add.at(Wv, inv, L)
    cnt = np.bincount(inv, minlength=nW)[:, None]
    Wv /= cnt
    deg = np.bincount(E.reshape(-1), minlength=nW)[:, None].astype(float)
    for _ in range(iters):
        acc = np.zeros_like(Wv)
        np.add.at(acc, E[:, 0], Wv[E[:, 1]])
        np.add.at(acc, E[:, 1], Wv[E[:, 0]])
        nb = np.where(deg > 0, acc / np.maximum(deg, 1), Wv)
        Wv = 0.5 * Wv + 0.5 * nb
    W = Wv[inv]
    idx = np.argsort(-W, axis=1)[:, :4]
    w4 = np.take_along_axis(W, idx, 1)
    w4 /= w4.sum(1, keepdims=True)
    return idx.astype(np.uint16), w4.astype(np.float32)


def clips():
    n = 13

    def cyc(dur, fn):
        return [(dur * i / (n - 1), fn(2 * np.pi * i / (n - 1))) for i in range(n)]

    def hold(pose):
        return [(0.0, pose), (1.0, pose)]
    # negative X pitch swings a hanging limb forward; Z roll splays an arm outwards (+ for the +X arm)
    return {
        'idle': cyc(2.4, lambda a: {'armL': (np.sin(a) * 3, 0, -6), 'armR': (-np.sin(a) * 3, 0, 6)}),
        'walk': cyc(0.6, lambda a: {'legL': (np.sin(a) * 48, 0, 0), 'legR': (-np.sin(a) * 48, 0, 0),
                                    'armL': (-np.sin(a) * 45, 0, -8), 'armR': (np.sin(a) * 45, 0, 8)}),
        'punchL': hold({'armL': (-95, 0, 0), 'armR': (20, 0, 10)}),
        'punchR': hold({'armR': (-95, 0, 0), 'armL': (20, 0, -10)}),
        # a real jab: wind back, snap straight forward, hold, recover; the other fist guards
        'jabL': [(0.0, {'armL': (0, 0, -6), 'armR': (-30, 0, 10)}), (0.07, {'armL': (38, 0, -14), 'armR': (-40, 0, 12), 'legL': (-10, 0, 0), 'legR': (10, 0, 0)}),
                 (0.15, {'armL': (-90, 0, 4), 'armR': (-45, 0, 14), 'legL': (-18, 0, 0), 'legR': (14, 0, 0)}),
                 (0.27, {'armL': (-86, 0, 2), 'armR': (-45, 0, 14), 'legL': (-18, 0, 0), 'legR': (14, 0, 0)}),
                 (0.42, {'armL': (-25, 0, -6), 'armR': (-20, 0, 8)})],
        'jabR': [(0.0, {'armR': (0, 0, 6), 'armL': (-30, 0, -10)}), (0.07, {'armR': (38, 0, 14), 'armL': (-40, 0, -12), 'legR': (-10, 0, 0), 'legL': (10, 0, 0)}),
                 (0.15, {'armR': (-90, 0, -4), 'armL': (-45, 0, -14), 'legR': (-18, 0, 0), 'legL': (14, 0, 0)}),
                 (0.27, {'armR': (-86, 0, -2), 'armL': (-45, 0, -14), 'legR': (-18, 0, 0), 'legL': (14, 0, 0)}),
                 (0.42, {'armR': (-25, 0, 6), 'armL': (-20, 0, -8)})],
        'jump': hold({'legL': (-40, 0, 0), 'legR': (25, 0, 0), 'armL': (-45, 0, -25), 'armR': (-45, 0, 25)}),
        'cheer': cyc(0.53, lambda a: {'armL': (-150 - max(0, np.sin(a)) * 25, 0, -18), 'armR': (-40 - max(0, -np.sin(a)) * 110, 0, 18),
                                      'legL': (np.sin(a) * 10, 0, 0), 'legR': (-np.sin(a) * 10, 0, 0)}),
        'raise': hold({'armL': (-165, 0, -18), 'armR': (-165, 0, 18), 'legL': (-25, 0, 0), 'legR': (15, 0, 0)}),
    }


VOLT_GLOW = np.array([0.31, 0.88, 0.87])  # the Volt gauntlets' emissive colour


def volt_skin(d):
    """Recolours Moki to match the Volt gauntlets: dark blue-steel stone with cyan energy glowing
    through the raised plates."""
    a = np.asarray(d['base']).astype(float) / 255
    lum = a.mean(-1, keepdims=True)
    base = np.clip(lum * np.array([0.55, 0.78, 0.85]) * 1.05 + 0.02, 0, 1)
    hi = np.clip((lum - 0.42) / 0.4, 0, 1) ** 1.6  # the lighter plates carry the charge
    glow = np.clip(hi * VOLT_GLOW * 0.9, 0, 1)
    d = dict(d)
    d['base'] = Image.fromarray((base * 255).astype(np.uint8))
    d['emis'] = Image.fromarray((glow * 255).astype(np.uint8))
    return d


def build(moki, gauntlet, out, volt=False):
    buf = bytearray()
    g = G.GLTF2()
    g.asset = G.Asset(version='2.0', generator='worldbreaker rig_moki.py')
    g.samplers.append(G.Sampler(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497))

    def view(data, target=None):
        while len(buf) % 4:
            buf.append(0)
        off = len(buf)
        buf.extend(data)
        g.bufferViews.append(G.BufferView(buffer=0, byteOffset=off, byteLength=len(data), target=target))
        return len(g.bufferViews) - 1

    def acc(arr, ct, typ, target=None, mm=False):
        arr = np.ascontiguousarray(arr)
        a = G.Accessor(bufferView=view(arr.tobytes(), target), componentType=ct, count=len(arr), type=typ)
        if mm:
            a.min = arr.min(0).tolist() if arr.ndim > 1 else [float(arr.min())]
            a.max = arr.max(0).tolist() if arr.ndim > 1 else [float(arr.max())]
        g.accessors.append(a)
        return len(g.accessors) - 1

    def tex(pil):
        o = io.BytesIO()
        pil.save(o, 'JPEG', quality=88)
        g.images.append(G.Image(bufferView=view(o.getvalue()), mimeType='image/jpeg'))
        g.textures.append(G.Texture(source=len(g.images) - 1, sampler=0))
        return G.TextureInfo(index=len(g.textures) - 1)

    def material(d, name):
        g.materials.append(G.Material(name=name, pbrMetallicRoughness=G.PbrMetallicRoughness(
            baseColorTexture=tex(d['base']), baseColorFactor=d['bcf'], metallicFactor=0.0, roughnessFactor=d['rough'] if d['rough'] is not None else 0.9),
            emissiveTexture=tex(d['emis']) if d['emis'] is not None else None, emissiveFactor=[1, 1, 1] if d['emis'] is not None else [0, 0, 0]))
        return len(g.materials) - 1

    mk = read(moki)
    if volt:
        mk = volt_skin(mk)
    gl = read(gauntlet)
    J, W = weights(mk['V'], mk['F'])
    m0 = material(mk, 'moki')
    m1 = material(gl, 'gauntlet')
    attrs = G.Attributes(POSITION=acc(mk['V'], G.FLOAT, 'VEC3', G.ARRAY_BUFFER, True),  # no NORMAL: keep the faceted look of the source
                        
                         TEXCOORD_0=acc(mk['UV'], G.FLOAT, 'VEC2', G.ARRAY_BUFFER), JOINTS_0=acc(J, G.UNSIGNED_SHORT, 'VEC4', G.ARRAY_BUFFER),
                         WEIGHTS_0=acc(W, G.FLOAT, 'VEC4', G.ARRAY_BUFFER))
    g.meshes.append(G.Mesh(name='moki', primitives=[G.Primitive(attributes=attrs, indices=acc(mk['F'].reshape(-1), G.UNSIGNED_INT, 'SCALAR', G.ELEMENT_ARRAY_BUFFER), material=m0)]))
    gattrs = G.Attributes(POSITION=acc(gl['V'], G.FLOAT, 'VEC3', G.ARRAY_BUFFER, True), TEXCOORD_0=acc(gl['UV'], G.FLOAT, 'VEC2', G.ARRAY_BUFFER))
    g.meshes.append(G.Mesh(name='gauntlet', primitives=[G.Primitive(attributes=gattrs, indices=acc(gl['F'].reshape(-1), G.UNSIGNED_INT, 'SCALAR', G.ELEMENT_ARRAY_BUFFER), material=m1)]))

    g.nodes.append(G.Node(name='Moki', children=[1, 2]))
    g.nodes.append(G.Node(name='MokiMesh', mesh=0, skin=0))
    js = 2
    g.nodes.append(G.Node(name='root', children=[]))
    for k in ORDER[1:]:
        g.nodes.append(G.Node(name=k, translation=list(JOINTS[k]), children=[]))
        g.nodes[js].children.append(len(g.nodes) - 1)
    for k in ('armL', 'armR'):
        sx = 1 if JOINTS[k][0] > 0 else -1
        gi = len(g.nodes)
        # matches the old per-hand setup: the hand on the model's +X side was turned 180 degrees
        g.nodes.append(G.Node(name='gauntlet_' + k, mesh=1, translation=[sx * FIST[0], FIST[1], FIST[2]],
                              rotation=q(0, 180, 0) if sx > 0 else [0, 0, 0, 1], scale=[GAUNTLET_SCALE] * 3))
        g.nodes[js + ORDER.index(k)].children.append(gi)
    ibm = []
    for k in ORDER:
        mtx = np.eye(4, dtype=np.float32)
        if k != 'root':
            mtx[:3, 3] = -np.array(JOINTS[k])
        ibm.append(mtx.T.reshape(-1))
    g.skins.append(G.Skin(inverseBindMatrices=acc(np.array(ibm, np.float32).reshape(-1, 16), G.FLOAT, 'MAT4'), joints=[js + i for i in range(len(ORDER))], skeleton=js))
    for name, keys in clips().items():
        t_acc = acc(np.array([t for t, _ in keys], np.float32), G.FLOAT, 'SCALAR', None, True)
        samplers, channels = [], []
        for k in ORDER[1:]:
            r = np.array([q(*pose.get(k, (0, 0, 0))) for _, pose in keys], np.float32)
            samplers.append(G.AnimationSampler(input=t_acc, output=acc(r, G.FLOAT, 'VEC4'), interpolation='LINEAR'))
            channels.append(G.AnimationChannel(sampler=len(samplers) - 1, target=G.AnimationChannelTarget(node=js + ORDER.index(k), path='rotation')))
        g.animations.append(G.Animation(name=name, samplers=samplers, channels=channels))
    g.scenes.append(G.Scene(nodes=[0]))
    g.scene = 0
    g.buffers.append(G.Buffer(byteLength=len(buf)))
    g.set_binary_blob(bytes(buf))
    g.save_binary(out)
    print(out, len(mk['V']), 'verts')


if __name__ == '__main__':
    build('art/moki.glb', 'assets/models/gauntlet_titan.glb', 'assets/models/moki_titan_rig.glb')
    build('art/moki.glb', 'assets/models/gauntlet_volt.glb', 'assets/models/moki_volt_rig.glb', volt=True)
