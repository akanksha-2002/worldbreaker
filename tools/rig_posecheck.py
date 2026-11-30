# Offline check: poses the rig with linear blend skinning and renders side views to /tmp/poses.png
import sys, numpy as np, importlib.util
sys.argv=['x']
spec=importlib.util.spec_from_file_location('rig','tools/rig_vorax.py'); rig=importlib.util.module_from_spec(spec); spec.loader.exec_module(rig)
import pygltflib as G
from PIL import Image
g=G.GLTF2().load('/home/claude/work/vorax.glb'); b=g.binary_blob(); p=g.meshes[0].primitives[0]
def acc(i):
  a=g.accessors[i]; bv=g.bufferViews[a.bufferView]; n={'SCALAR':1,'VEC2':2,'VEC3':3}[a.type]
  dt=np.dtype({G.FLOAT:np.float32,G.UNSIGNED_INT:np.uint32,G.UNSIGNED_SHORT:np.uint16}[a.componentType]); st=bv.byteStride or n*dt.itemsize
  raw=np.frombuffer(b,np.uint8,count=(a.count-1)*st+n*dt.itemsize,offset=(bv.byteOffset or 0)+(a.byteOffset or 0))
  r=np.ascontiguousarray(np.lib.stride_tricks.as_strided(raw,shape=(a.count,n*dt.itemsize),strides=(st,1))).view(dt).reshape(a.count,n)
  return r if n>1 else r.reshape(-1)
V=acc(p.attributes.POSITION).astype(float); F=acc(p.indices).reshape(-1,3); UV=acc(p.attributes.TEXCOORD_0)
bvi=g.textures[g.materials[0].pbrMetallicRoughness.baseColorTexture.index].source; bv=g.bufferViews[g.images[bvi].bufferView]
import io; tex=np.asarray(Image.open(io.BytesIO(b[bv.byteOffset:bv.byteOffset+bv.byteLength])).convert('RGB')).astype(float)
J,W=rig.weights(V)
def R(ex,ey,ez):
  x,y,z=np.radians([ex,ey,ez])
  Rx=np.array([[1,0,0],[0,np.cos(x),-np.sin(x)],[0,np.sin(x),np.cos(x)]]); Ry=np.array([[np.cos(y),0,np.sin(y)],[0,1,0],[-np.sin(y),0,np.cos(y)]]); Rz=np.array([[np.cos(z),-np.sin(z),0],[np.sin(z),np.cos(z),0],[0,0,1]])
  return Rz@Ry@Rx
def pose(pz):
  out=np.zeros_like(V)
  for ji,k in enumerate(rig.ORDER):
    if k=='root': M=np.eye(3); piv=np.zeros(3)
    else: M=R(*pz.get(k,(0,0,0))); piv=np.array(rig.JOINTS[k])
    Vk=(V-piv)@M.T+piv
    w=(W*(J==ji)).sum(1)
    out+=Vk*w[:,None]
  return out
C=rig.clips()
poses=[('rest',{}),('walk',C['walk'][3][1]),('rear',C['rear'][0][1]),('down',C['down'][0][1])]
S=360; ims=[]
for name,pz in poses:
  P=pose(pz)
  # sample surface points per triangle (barycentric) for a dense splat
  n=500000; fi=np.random.randint(0,len(F),n); r1,r2=np.random.rand(n),np.random.rand(n); s=np.sqrt(r1)
  a,bb,c=(1-s),s*(1-r2),s*r2
  T=P[F[fi]]; pts=T[:,0]*a[:,None]+T[:,1]*bb[:,None]+T[:,2]*c[:,None]
  uv=UV[F[fi]]; uvp=uv[:,0]*a[:,None]+uv[:,1]*bb[:,None]+uv[:,2]*c[:,None]
  h,w,_=tex.shape; col=tex[(uvp[:,1]%1*(h-1)).astype(int),(uvp[:,0]%1*(w-1)).astype(int)]*1.8
  x=((pts[:,2]/2.8+1)/2*(S-1)).astype(int).clip(0,S-1); y=((1-(pts[:,1]/2.8+1)/2)*(S-1)).astype(int).clip(0,S-1)
  o=np.argsort(pts[:,0]); img=np.full((S,S,3),70.0); img[y[o],x[o]]=col[o]
  ims.append(Image.fromarray(img.clip(0,255).astype(np.uint8)))
c=Image.new('RGB',(S*4,S)); [c.paste(im,(i*S,0)) for i,im in enumerate(ims)]; c.save('/tmp/poses.png')
