# Offline check: poses the Moki rig and renders views to /tmp/mokiposes.png (run from the project root)
import sys, numpy as np
sys.path.insert(0,'tools'); import rig_moki as rm
from rig_vorax import q
from PIL import Image
d=rm.read('art/moki.glb'); V=d['V'].astype(float); F=d['F']; UV=d['UV']; tex=np.asarray(d['base']).astype(float)
J,W=rm.weights(d['V'],F)
def R(ex,ey,ez):
  x,y,z=np.radians([ex,ey,ez]); Rx=np.array([[1,0,0],[0,np.cos(x),-np.sin(x)],[0,np.sin(x),np.cos(x)]]); Ry=np.array([[np.cos(y),0,np.sin(y)],[0,1,0],[-np.sin(y),0,np.cos(y)]]); Rz=np.array([[np.cos(z),-np.sin(z),0],[np.sin(z),np.cos(z),0],[0,0,1]]); return Rz@Ry@Rx
def pose(pz):
  out=np.zeros_like(V)
  for ji,k in enumerate(rm.ORDER):
    M=np.eye(3) if k=='root' else R(*pz.get(k,(0,0,0))); piv=np.zeros(3) if k=='root' else np.array(rm.JOINTS[k])
    out+=((V-piv)@M.T+piv)*(W*(J==ji)).sum(1)[:,None]
  return out
C=rm.clips(); S=300; ims=[]
for name,pz,view in [('rest',{},'front'),('walk',C['walk'][3][1],'side'),('punch',C['punchR'][0][1],'side'),('raise',C['raise'][0][1],'front'),('jump',C['jump'][0][1],'side')]:
  P=pose(pz); n=300000; fi=np.random.randint(0,len(F),n); r1,r2=np.random.rand(n),np.random.rand(n); s=np.sqrt(r1); a,b,c=1-s,s*(1-r2),s*r2
  T=P[F[fi]]; pts=T[:,0]*a[:,None]+T[:,1]*b[:,None]+T[:,2]*c[:,None]; u=UV[F[fi]]; up=u[:,0]*a[:,None]+u[:,1]*b[:,None]+u[:,2]*c[:,None]
  h,w,_=tex.shape; col=tex[(up[:,1]%1*(h-1)).astype(int),(up[:,0]%1*(w-1)).astype(int)]
  hx=pts[:,0] if view=='front' else pts[:,2]; dep=-pts[:,2] if view=='front' else pts[:,0]
  x=((hx/0.2+1)/2*(S-1)).astype(int).clip(0,S-1); y=((1-(pts[:,1]/0.2+1)/2)*(S-1)).astype(int).clip(0,S-1)
  o=np.argsort(dep); img=np.full((S,S,3),70.0); img[y[o],x[o]]=col[o]; ims.append(Image.fromarray(img.clip(0,255).astype(np.uint8)))
cc=Image.new('RGB',(S*len(ims),S)); [cc.paste(im,(i*S,0)) for i,im in enumerate(ims)]; cc.save('/tmp/mokiposes.png')
