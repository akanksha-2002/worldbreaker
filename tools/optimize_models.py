import sys, os, io, json, numpy as np, trimesh, pymeshlab
from PIL import Image
from pygltflib import GLTF2, Image as GImage, Texture, TextureInfo, BufferView
import os as _os
IN=_os.environ.get('WB_IN','art/originals'); OUT=_os.environ.get('WB_OUT','assets/models'); WK=_os.environ.get('WB_WORK','/tmp/wb_work')

def decimate(i, target, clip_below=None):
    sc=trimesh.load(f'{IN}/tex_mesh_{i}.glb', force='scene')
    geoms=list(sc.dump())
    m=geoms[0] if len(geoms)==1 else trimesh.util.concatenate(geoms)
    tex=m.visual.material.baseColorTexture
    if clip_below is not None:
        keep = m.vertices[m.faces][:, :, 1].max(axis=1) >= clip_below
        m.update_faces(keep); m.remove_unreferenced_vertices()
    d=f'{WK}/m{i}'; os.makedirs(d,exist_ok=True)
    m.export(f'{d}/in.obj')
    ms=pymeshlab.MeshSet(); ms.load_new_mesh(f'{d}/in.obj')
    ms.meshing_merge_close_vertices()
    ms.meshing_decimation_quadric_edge_collapse_with_texture(targetfacenum=target, qualitythr=0.4, preserveboundary=True, optimalplacement=True, preservenormal=True)
    ms.save_current_mesh(f'{d}/out.obj')
    out=trimesh.load(f'{d}/out.obj', force='mesh')
    return out, tex

def emissive_mask(img, mode, strength=1.0):
    a=np.asarray(img.convert('RGB')).astype(np.float32)/255
    r,g,b=a[...,0],a[...,1],a[...,2]
    mx=a.max(-1); mn=a.min(-1); sat=(mx-mn)/(mx+1e-5)
    if mode=='molten':   # bright warm pixels glow
        m=np.clip(((r-0.45)*3)*(sat>0.35)*(r>g)*(g>b*0.8),0,1)
    elif mode=='cyan':
        m=np.clip(((b-0.4)*3)*(sat>0.3)*(b>r),0,1) + np.clip(((g-0.45)*3)*(sat>0.3)*(g>r)*(b>r),0,1)
    else:
        return None
    m=np.clip(m,0,1)[...,None]
    e=(a*m*strength)
    return Image.fromarray((np.clip(e,0,1)*255).astype(np.uint8))

def build(i, name, target, res, emissive=None, emissive_strength=1.0, clip_below=None):
    mesh, tex = decimate(i, target, clip_below)
    img = tex.convert('RGB').resize((res,res), Image.LANCZOS)
    mesh.visual = trimesh.visual.TextureVisuals(uv=mesh.visual.uv, material=trimesh.visual.material.PBRMaterial(baseColorTexture=img, metallicFactor=0.0, roughnessFactor=0.85))
    path=f'{OUT}/{name}.glb'
    mesh.export(path)
    # re-encode textures as JPEG and add emissive
    g=GLTF2().load(path)
    blob=bytearray(g.binary_blob())
    def add_image(pil, mime):
        buf=io.BytesIO(); pil.save(buf, 'JPEG' if mime=='image/jpeg' else 'PNG', quality=85); data=buf.getvalue()
        while len(blob)%4: blob.append(0)
        off=len(blob); blob.extend(data)
        g.bufferViews.append(BufferView(buffer=0, byteOffset=off, byteLength=len(data)))
        g.images.append(GImage(bufferView=len(g.bufferViews)-1, mimeType=mime))
        g.textures.append(Texture(source=len(g.images)-1, sampler=0 if g.samplers else None))
        return len(g.textures)-1
    base_tex=add_image(img,'image/jpeg')
    mat=g.materials[0]
    mat.pbrMetallicRoughness.baseColorTexture=TextureInfo(index=base_tex)
    mat.pbrMetallicRoughness.metallicRoughnessTexture=None
    mat.pbrMetallicRoughness.metallicFactor=0.0
    mat.pbrMetallicRoughness.roughnessFactor=0.85
    if emissive:
        em=emissive_mask(img, emissive, emissive_strength)
        if em is not None:
            mat.emissiveTexture=TextureInfo(index=add_image(em,'image/jpeg'))
            mat.emissiveFactor=[1.0,1.0,1.0]  # glTF limits the factor to 1; brightness is baked into the map
    # drop the original PNG image (first image) by pointing nothing at it, then prune via gltf-transform
    g.buffers[0].byteLength=len(blob)
    g.set_binary_blob(bytes(blob))
    g.save(path)
    os.system(f'npx --yes @gltf-transform/cli prune {path} {path} >/dev/null 2>os.system(f'cd /home/claude/gltftools && npx gltf-transform prune {path} {path} >/dev/null 2>&1')1')
    s=trimesh.load(path, force='scene')
    tris=sum(len(x.faces) for x in s.geometry.values())
    print(f'{name}: tex_mesh_{i} -> {tris} tris, {os.path.getsize(path)/1e6:.2f} MB, extents {np.round(s.extents,3)}', flush=True)

jobs={
 'vorax':(11,24000,1024,'molten',1.6),
 'vorax_phase2':(13,24000,1024,'molten',2.2),
 'moki':(10,6000,512,None,1),
 'gauntlet_titan':(9,2500,512,'molten',1.5),
 'gauntlet_volt':(8,2500,512,'cyan',1.8),
 'energy_ball':(7,2000,512,'molten',2.0),
 'molten_wall':(6,2500,512,'molten',2.0),
 'molten_pool':(5,700,512,'molten',2.0),
 'rock_chunk':(6,400,256,'molten',1.6),
 'battlefield':(12,24000,1024,None,1,1.5),
}
for n in (sys.argv[1:] or jobs.keys()):
    build(jobs[n][0], n, *jobs[n][1:])
