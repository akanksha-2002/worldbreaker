# Cuts the (optimised, recoloured) Vorax models into body/head/legs/tail parts with origins at the joints.
# Inputs are the single-mesh vorax.glb / vorax_phase2.glb produced by optimize_models.py (not kept in the repo).
import trimesh, numpy as np, pygltflib, io, json
from PIL import Image
PIV={'head':(-0.45,0.45,1.4),'legFL':(-1.55,-0.75,1.55),'legFR':(0.75,-0.75,1.55),'legBL':(-1.75,-0.75,-0.75),'legBR':(1.1,-0.75,-0.75),'tail':(1.05,-0.1,-1.5),'body':(0,0,0)}
def split(src, prefix):
    g=pygltflib.GLTF2().load(src); blob=g.binary_blob()
    def img(i):
        bv=g.bufferViews[g.images[i].bufferView]; return Image.open(io.BytesIO(blob[bv.byteOffset:bv.byteOffset+bv.byteLength])).convert('RGB')
    mat=g.materials[0]
    base=img(g.textures[mat.pbrMetallicRoughness.baseColorTexture.index].source)
    emis=img(g.textures[mat.emissiveTexture.index].source)
    bcf=mat.pbrMetallicRoughness.baseColorFactor
    m=trimesh.load(src,force='mesh'); C=m.triangles_center; x,y,z=C[:,0],C[:,1],C[:,2]
    leg=y<-0.8
    masks={'legFL':leg&(z>0.3)&(x<-0.42),'legFR':leg&(z>0.3)&(x>=-0.42),'legBL':leg&(z<=0.3)&(x<-0.42),'legBR':leg&(z<=0.3)&(x>=-0.42)}
    masks['tail']=(~leg)&(z<-1.5)&(y<0.75)
    masks['head']=(~leg)&(z>1.45)&(y>-0.1)
    used=np.zeros(len(C),bool)
    for k in masks: used|=masks[k]
    masks['body']=~used
    for k,mask in masks.items():
        sub=m.submesh([np.where(mask)[0]],append=True)
        sub.apply_translation(-np.array(PIV[k]))
        res=1024 if k in ('body','head') else 512
        sub.visual=trimesh.visual.TextureVisuals(uv=sub.visual.uv,material=trimesh.visual.material.PBRMaterial(baseColorTexture=base.resize((res,res)),metallicFactor=0.0,roughnessFactor=0.95,baseColorFactor=[int(c*255) for c in bcf]))
        path=f'/home/claude/worldbreaker/assets/models/{prefix}_{k}.glb'
        sub.export(path)
        # add emissive + jpeg-encode
        G=pygltflib.GLTF2().load(path); B=bytearray(G.binary_blob())
        def add(pil):
            o=io.BytesIO(); pil.save(o,'JPEG',quality=85); d=o.getvalue()
            while len(B)%4: B.append(0)
            off=len(B); B.extend(d)
            G.bufferViews.append(pygltflib.BufferView(buffer=0,byteOffset=off,byteLength=len(d)))
            G.images.append(pygltflib.Image(bufferView=len(G.bufferViews)-1,mimeType='image/jpeg'))
            G.textures.append(pygltflib.Texture(source=len(G.images)-1,sampler=0 if G.samplers else None))
            return len(G.textures)-1
        bt=add(base.resize((res,res))); et=add(emis.resize((res,res)))
        M=G.materials[0]
        M.pbrMetallicRoughness.baseColorTexture=pygltflib.TextureInfo(index=bt)
        M.pbrMetallicRoughness.baseColorFactor=bcf
        M.pbrMetallicRoughness.metallicFactor=0.0; M.pbrMetallicRoughness.roughnessFactor=0.95
        M.emissiveTexture=pygltflib.TextureInfo(index=et); M.emissiveFactor=[1,1,1]
        G.buffers[0].byteLength=len(B); G.set_binary_blob(bytes(B)); G.save(path)
        print(prefix,k,int(mask.sum()))
split('/home/claude/worldbreaker/assets/models/vorax.glb','vorax')
split('/home/claude/worldbreaker/assets/models/vorax_phase2.glb','vorax2')
