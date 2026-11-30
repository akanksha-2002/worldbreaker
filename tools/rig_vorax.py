"""Gives Vorax a real skeleton so he bends instead of splitting at the joints.

Input : the single-mesh, recoloured Vorax models (vorax.glb / vorax_phase2.glb, kept outside the repo)
Output: assets/models/vorax_rig.glb, assets/models/vorax2_rig.glb

- One skinned mesh. Bones: root, head, four legs (shoulders/hips), tail.
- Smooth skin weights: each limb's influence fades in over a band around its joint, so the skin
  stretches across the shoulder / hip / neck instead of tearing.
- Baked looping clips the game blends between: idle, walk, run, rear, roar, down.
- Two glowing red eyes are attached to the head bone, so they follow every head movement.

Usage: python3 tools/rig_vorax.py <vorax.glb> <vorax_phase2.glb>
"""
import io
import struct
import sys

import numpy as np
import pygltflib as G
import trimesh
from PIL import Image

# joint pivots (glTF model space)
JOINTS = {
    'head': (-0.45, 0.30, 1.05),
    'legFL': (-1.60, 0.00, 1.60),
    'legFR': (0.78, 0.00, 1.60),
    'legBL': (-1.79, -0.15, -0.73),
    'legBR': (1.15, -0.15, -0.74),
    'tail': (1.05, -0.10, -1.50),
}
ORDER = ['root', 'head', 'legFL', 'legFR', 'legBL', 'legBR', 'tail']
EYES = [(-0.62, 0.63, 2.10), (-0.28, 0.63, 2.08)]


def smooth(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def weights(V):
    x, y, z = V[:, 0], V[:, 1], V[:, 2]
    W = np.zeros((len(V), len(ORDER)))
    for k in ('legFL', 'legFR', 'legBL', 'legBR'):
        px, py, pz = JOINTS[k]
        dxz = np.maximum(np.abs(x - px), np.abs(z - pz))
        w_xz = 1 - smooth(0.55, 0.85, dxz)
        w_y = smooth(py + 0.25, py - 0.25, y)  # 0 above the joint, 1 well below it
        W[:, ORDER.index(k)] = w_xz * w_y
    legs = W[:, 2:6].sum(1)
    W[:, ORDER.index('head')] = smooth(0.80, 1.30, z) * smooth(-0.55, -0.20, y) * (1 - np.clip(legs, 0, 1))
    W[:, ORDER.index('tail')] = smooth(-1.25, -1.75, z) * (1 - smooth(0.6, 0.9, y)) * (1 - np.clip(legs, 0, 1))
    s = W[:, 1:].sum(1)
    over = s > 1
    W[over, 1:] /= s[over, None]
    W[:, 0] = 1 - W[:, 1:].sum(1)
    # keep the 4 strongest influences
    idx = np.argsort(-W, axis=1)[:, :4]
    w4 = np.take_along_axis(W, idx, 1)
    w4 /= w4.sum(1, keepdims=True)
    return idx.astype(np.uint16), w4.astype(np.float32)


def q(ex, ey, ez):
    """glTF quaternion (x, y, z, w) from XYZ euler degrees (applied X, then Y, then Z)."""
    ex, ey, ez = np.radians([ex, ey, ez]) / 2
    cx, sx, cy, sy, cz, sz = np.cos(ex), np.sin(ex), np.cos(ey), np.sin(ey), np.cos(ez), np.sin(ez)
    # q = qz * qy * qx
    w = cz * cy * cx + sz * sy * sx
    xq = cz * cy * sx - sz * sy * cx
    yq = cz * sy * cx + sz * cy * sx
    zq = sz * cy * cx - cz * sy * sx
    return [xq, yq, zq, w]


# poses per clip: list of (time, {joint: (ex, ey, ez)}); a negative X pitch swings a leg forward / lifts the head
def clips():
    out = {}
    n = 13

    def cycle(dur, fn):
        return [(dur * i / (n - 1), fn(2 * np.pi * i / (n - 1))) for i in range(n)]

    out['idle'] = cycle(4.0, lambda a: {'head': (np.sin(2 * a) * 3, np.sin(a) * 10, 0), 'tail': (np.sin(a) * 3, np.sin(a * 2) * 9, 0),
                                        'legFL': (np.sin(a) * 2, 0, 0), 'legFR': (-np.sin(a) * 2, 0, 0)})

    def gait(amp, nod):
        def f(a):
            s = np.sin(a)
            return {'legFL': (s * amp, 0, 0), 'legBR': (s * amp, 0, 0), 'legFR': (-s * amp, 0, 0), 'legBL': (-s * amp, 0, 0),
                    'head': (np.sin(2 * a) * nod, np.sin(a) * 7, 0), 'tail': (0, np.sin(a) * 16, 0)}
        return f
    out['walk'] = cycle(1.25, gait(30, 5))
    out['run'] = cycle(0.75, gait(42, 7))
    out['rear'] = cycle(1.0, lambda a: {'legFL': (-62, 0, -6), 'legFR': (-62, 0, 6), 'legBL': (8, 0, 0), 'legBR': (8, 0, 0),
                                        'head': (-14 + np.sin(a) * 2, 0, 0), 'tail': (0, np.sin(a) * 10, 0)})
    out['roar'] = cycle(1.0, lambda a: {'head': (-20 + np.sin(a * 2) * 3, np.sin(a) * 4, 0), 'tail': (8, np.sin(a) * 12, 0),
                                        'legFL': (-6, 0, 0), 'legFR': (-6, 0, 0)})
    out['down'] = cycle(2.0, lambda a: {'legFL': (30, 0, -8), 'legFR': (30, 0, 8), 'legBL': (-14, 0, 0), 'legBR': (-14, 0, 0),
                                        'head': (18 + np.sin(a) * 3, np.sin(a) * 6, 0), 'tail': (0, np.sin(a) * 5, 0)})
    return out


def uv_sphere(r, seg=10):
    vs, fs = [], []
    for i in range(seg + 1):
        th = np.pi * i / seg
        for j in range(seg + 1):
            ph = 2 * np.pi * j / seg
            vs.append([np.sin(th) * np.cos(ph) * r[0], np.cos(th) * r[1], np.sin(th) * np.sin(ph) * r[2]])
    for i in range(seg):
        for j in range(seg):
            a, b = i * (seg + 1) + j, i * (seg + 1) + j + 1
            c, d = a + seg + 1, b + seg + 1
            fs += [[a, c, b], [b, c, d]]
    v = np.array(vs, np.float32)
    nrm = v / np.maximum(np.linalg.norm(v / np.array(r), axis=1, keepdims=True), 1e-6) / np.array(r) ** 2
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True)
    return v, nrm.astype(np.float32), np.array(fs, np.uint16)


def build(src, out):
    g0 = G.GLTF2().load(src)
    blob0 = g0.binary_blob()

    def img(i):
        bv = g0.bufferViews[g0.images[i].bufferView]
        return Image.open(io.BytesIO(blob0[bv.byteOffset:bv.byteOffset + bv.byteLength])).convert('RGB')
    m0 = g0.materials[0]
    base = img(g0.textures[m0.pbrMetallicRoughness.baseColorTexture.index].source)
    emis = img(g0.textures[m0.emissiveTexture.index].source)
    bcf = m0.pbrMetallicRoughness.baseColorFactor

    # read the raw mesh exactly as stored (trimesh would reorder vertices)
    p0 = g0.meshes[0].primitives[0]

    def acc(i):
        a = g0.accessors[i]
        bv = g0.bufferViews[a.bufferView]
        n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}[a.type]
        dt = np.dtype({G.FLOAT: np.float32, G.UNSIGNED_INT: np.uint32, G.UNSIGNED_SHORT: np.uint16, G.UNSIGNED_BYTE: np.uint8}[a.componentType])
        stride = bv.byteStride or n * dt.itemsize
        base_ = (bv.byteOffset or 0) + (a.byteOffset or 0)
        raw = np.frombuffer(blob0, np.uint8, count=(a.count - 1) * stride + n * dt.itemsize, offset=base_)
        rows = np.lib.stride_tricks.as_strided(raw, shape=(a.count, n * dt.itemsize), strides=(stride, 1))
        out = np.ascontiguousarray(rows).view(dt).reshape(a.count, n)
        return out if n > 1 else out.reshape(-1)
    V = acc(p0.attributes.POSITION).astype(np.float32)
    UV = acc(p0.attributes.TEXCOORD_0).astype(np.float32)
    F = acc(p0.indices).astype(np.uint32).reshape(-1, 3)
    if p0.attributes.NORMAL is not None:
        N = acc(p0.attributes.NORMAL).astype(np.float32)
    else:
        N = np.asarray(trimesh.Trimesh(V, F, process=False).vertex_normals, np.float32)
    J, Wt = weights(V)

    buf = bytearray()
    g = G.GLTF2()
    g.asset = G.Asset(version='2.0', generator='worldbreaker rig_vorax.py')

    def add_view(data, target=None):
        while len(buf) % 4:
            buf.append(0)
        off = len(buf)
        buf.extend(data)
        g.bufferViews.append(G.BufferView(buffer=0, byteOffset=off, byteLength=len(data), target=target))
        return len(g.bufferViews) - 1

    def add_acc(arr, ctype, typ, target=None, minmax=False):
        arr = np.ascontiguousarray(arr)
        bv = add_view(arr.tobytes(), target)
        acc = G.Accessor(bufferView=bv, componentType=ctype, count=len(arr), type=typ)
        if minmax:
            acc.min = arr.min(0).tolist() if arr.ndim > 1 else [float(arr.min())]
            acc.max = arr.max(0).tolist() if arr.ndim > 1 else [float(arr.max())]
        g.accessors.append(acc)
        return len(g.accessors) - 1

    def add_img(pil, q_=88):
        o = io.BytesIO()
        pil.save(o, 'JPEG', quality=q_)
        bv = add_view(o.getvalue())
        g.images.append(G.Image(bufferView=bv, mimeType='image/jpeg'))
        g.textures.append(G.Texture(source=len(g.images) - 1, sampler=0))
        return len(g.textures) - 1

    g.samplers.append(G.Sampler(magFilter=9729, minFilter=9987, wrapS=10497, wrapT=10497))
    bt, et = add_img(base), add_img(emis)
    g.materials.append(G.Material(name='vorax', pbrMetallicRoughness=G.PbrMetallicRoughness(
        baseColorTexture=G.TextureInfo(index=bt), baseColorFactor=bcf, metallicFactor=0.0, roughnessFactor=0.95),
        emissiveTexture=G.TextureInfo(index=et), emissiveFactor=[1, 1, 1]))
    g.materials.append(G.Material(name='eye', pbrMetallicRoughness=G.PbrMetallicRoughness(baseColorFactor=[0.75, 0, 0, 1], metallicFactor=0, roughnessFactor=0.5), emissiveFactor=[1, 0, 0]))
    g.materials.append(G.Material(name='eyeHalo', alphaMode='BLEND', pbrMetallicRoughness=G.PbrMetallicRoughness(baseColorFactor=[0.7, 0, 0, 0.3], metallicFactor=0, roughnessFactor=1), emissiveFactor=[0.9, 0, 0]))

    pos = add_acc(V, G.FLOAT, 'VEC3', G.ARRAY_BUFFER, True)
    nor = add_acc(N, G.FLOAT, 'VEC3', G.ARRAY_BUFFER)
    tex = add_acc(UV, G.FLOAT, 'VEC2', G.ARRAY_BUFFER)
    jo = add_acc(J, G.UNSIGNED_SHORT, 'VEC4', G.ARRAY_BUFFER)
    we = add_acc(Wt, G.FLOAT, 'VEC4', G.ARRAY_BUFFER)
    ind = add_acc(F.reshape(-1), G.UNSIGNED_INT, 'SCALAR', G.ELEMENT_ARRAY_BUFFER)
    g.meshes.append(G.Mesh(name='vorax', primitives=[G.Primitive(attributes=G.Attributes(POSITION=pos, NORMAL=nor, TEXCOORD_0=tex, JOINTS_0=jo, WEIGHTS_0=we), indices=ind, material=0)]))

    # eye meshes (rigid, children of the head bone)
    ev, en, ef = uv_sphere((0.06, 0.04, 0.03))
    hv, hn, hf = uv_sphere((0.1, 0.07, 0.05))
    for (vv, nn, ff, mi) in [(ev, en, ef, 1), (hv, hn, hf, 2)]:
        p_ = add_acc(vv, G.FLOAT, 'VEC3', G.ARRAY_BUFFER, True)
        n_ = add_acc(nn, G.FLOAT, 'VEC3', G.ARRAY_BUFFER)
        i_ = add_acc(ff.reshape(-1), G.UNSIGNED_SHORT, 'SCALAR', G.ELEMENT_ARRAY_BUFFER)
        g.meshes.append(G.Mesh(primitives=[G.Primitive(attributes=G.Attributes(POSITION=p_, NORMAL=n_), indices=i_, material=mi)]))

    # nodes: 0 scene root, 1 skinned mesh, 2.. joints
    g.nodes.append(G.Node(name='Vorax', children=[1, 2]))
    g.nodes.append(G.Node(name='VoraxMesh', mesh=0, skin=0))
    jstart = 2
    g.nodes.append(G.Node(name='root', translation=[0, 0, 0], children=[]))
    for k in ORDER[1:]:
        g.nodes.append(G.Node(name=k, translation=list(JOINTS[k])))
        g.nodes[jstart].children.append(len(g.nodes) - 1)
    head = jstart + ORDER.index('head')
    hp = np.array(JOINTS['head'])
    for e in EYES:
        rel = (np.array(e) - hp).tolist()
        g.nodes.append(G.Node(name='eye', mesh=1, translation=rel, children=[len(g.nodes) + 1]))
        g.nodes[head].children = (g.nodes[head].children or []) + [len(g.nodes) - 1]
        g.nodes.append(G.Node(name='eyeHalo', mesh=2))
    # inverse bind matrices: joints are pure translations at bind time
    ibm = []
    for k in ORDER:
        t = np.zeros(3) if k == 'root' else -np.array(JOINTS[k])
        mtx = np.eye(4, dtype=np.float32)
        mtx[:3, 3] = t
        ibm.append(mtx.T.reshape(-1))  # column-major
    ibm_acc = add_acc(np.array(ibm, np.float32).reshape(-1, 16), G.FLOAT, 'MAT4')
    g.skins.append(G.Skin(inverseBindMatrices=ibm_acc, joints=[jstart + i for i in range(len(ORDER))], skeleton=jstart))

    # animations
    for name, keys in clips().items():
        times = np.array([t for t, _ in keys], np.float32)
        t_acc = add_acc(times, G.FLOAT, 'SCALAR', None, True)
        samplers, channels = [], []
        for k in ORDER[1:]:
            rot = np.array([q(*pose.get(k, (0, 0, 0))) for _, pose in keys], np.float32)
            r_acc = add_acc(rot, G.FLOAT, 'VEC4')
            samplers.append(G.AnimationSampler(input=t_acc, output=r_acc, interpolation='LINEAR'))
            channels.append(G.AnimationChannel(sampler=len(samplers) - 1, target=G.AnimationChannelTarget(node=jstart + ORDER.index(k), path='rotation')))
        g.animations.append(G.Animation(name=name, samplers=samplers, channels=channels))

    g.scenes.append(G.Scene(nodes=[0]))
    g.scene = 0
    g.buffers.append(G.Buffer(byteLength=len(buf)))
    g.set_binary_blob(bytes(buf))
    g.save_binary(out)
    print(out, len(V), 'verts', len(F), 'tris')


if __name__ == '__main__':
    build(sys.argv[1], 'assets/models/vorax_rig.glb')
    build(sys.argv[2], 'assets/models/vorax2_rig.glb')
