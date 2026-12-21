"""Build the eight editable Kage actors. Blender 5.2, see README.md."""
import bpy, bmesh, sys, os, gzip, json, math, random, subprocess
from pathlib import Path
from math import sin, cos, pi, sqrt, exp, atan2
from mathutils import Vector as V, Matrix, Quaternion
ROOT=Path(__file__).resolve().parent.parent
ART=ROOT/'art'
exec((ART/'materials.py').read_text())
OUT=ROOT/'output/forge'
OUT.mkdir(exist_ok=True,parents=True)
NAMES=['hero_oni','hero_wind','hero_crow','hero_crane','hero_mountain','hero_void','boss_kensei','boss_shuten']
M='mixamorig:'
H=M+'Head';C=M+'Spine2';W=M+'Hips';T=M+'Spine1'
TAU=2*pi
with gzip.open(ART/'source/heads.json.gz','rt') as f: heads=json.load(f)
def clamp(x):return max(0,min(1,x))
def rgb(h):
 return tuple((int(h[j:j+2],16)/255)**2.2 for j in [0,2,4])
def tint(c,k):return tuple(min(1,v*k) for v in c)
def blend(a,b,k):return tuple(x*(1-k)+y*k for x,y in zip(a,b))
ink=rgb('161721');iron=rgb('38363a');steel=rgb('adb8c3');white=rgb('ece2c9');leather=rgb('322123')
def mat(name,metal,rough):
 m=bpy.data.materials.new(name);m.use_nodes=True
 tree=m.node_tree
 shader=tree.nodes.get('Principled BSDF')
 shader.inputs['Metallic'].default_value=metal;shader.inputs['Roughness'].default_value=rough
 node=tree.nodes.new('ShaderNodeVertexColor');node.layer_name='Pigment'
 tree.links.new(node.outputs[0],shader.inputs['Base Color']);node.location=(-340,320)
 return m

def bone(name,parent,pos,end=None):
 b=rig.data.edit_bones.new(name);b.head=pos;b.tail=end if end is not None else V(pos)+V((0,1,0));b.parent=rig.data.edit_bones[parent];return name

def init(i):
 global rig, body, idx, light, tone, silk,metal,gold,skin, mats,scale, hair,aged
 idx=i;random.seed(140+i);light=i in (1,2,5);aged=[.42,.18,.05,.28,.68,.78,.95,.55][i]
 tone,silk,metal,gold=[rgb(x) for x in [
 ('92271e','251719','451c1c','c79245'),('384f6a','b3c4c8','202633','aa8754'),('322e4a','1c1f32','2d3040','9f947c'),('405978','d2d2c9','8996a1','c9ac68'),('644322','b17e38','3a473c','c9914c'),('414145','222127','393739','a6895b'),('27404a','203039','27272e','b4b1a5'),('69221e','391817','451715','b88039')][i]]
 skin=rgb(['aa7051','b77956','a46a48','bb825d','9d6548','ae7858','986247','944e3d'][i])
 scale=[1.09,.96,.96,1.01,1.09,.97,1.04,1.14][i]
 hair=rgb(['211820','211b1c','151421','211c1d','2a2527','3d3634','68625d','251b19'][i])
 bpy.ops.wm.read_factory_settings(use_empty=True)
 path=ART/'source/base'/(NAMES[i]+'-base.glb')
 if not path.exists():
  path.write_bytes(subprocess.check_output(['git','show','9b88789:public/models/'+NAMES[i]+'.glb'],cwd=ROOT))
 bpy.ops.import_scene.gltf(filepath=str(path),bone_heuristic='BLENDER')
 rig=bpy.data.objects['SamuraiRig'];body=bpy.data.objects['SamuraiBody']
 for o in list(bpy.context.scene.objects):
  if o not in (rig,body):bpy.data.objects.remove(o,do_unlink=True)
 # Keep the sculpted boots and the articulated cuirass on armour-bearing roles.
 bm=bmesh.new();bm.from_mesh(body.data)
 keep={'legs_mat'}
 if not light:keep.add('armor_mat')
 if i in [0,3,6,7]:keep.add('details_mat')
 bmesh.ops.delete(bm,geom=[f for f in bm.faces if body.data.materials[f.material_index].name not in keep or ((light or idx==4) and f.calc_center_median().y>33 and body.data.materials[f.material_index].name=='legs_mat')],context='FACES')
 for v in bm.verts:
  if v.co.y>110:v.co.x*=scale
  # Open the armholes and ease the lower breastplate into the obi.
  if 119<v.co.y<155 and abs(v.co.x)>14:v.co.z-=.25
 bm.to_mesh(body.data);bm.free()
 bpy.context.view_layer.objects.active=body;bpy.ops.object.material_slot_remove_unused()
 bpy.context.view_layer.objects.active=rig;rig.select_set(True)
 bpy.ops.object.mode_set(mode='EDIT')
 for b in rig.data.edit_bones:b.length=max(1,b.length*.01)
 for side,s in [('Right',-1),('Left',1)]:
  k=M+side
  for part in ['Arm','ForeArm','UpLeg']:
   par=rig.data.edit_bones[k+part]
   helper=rig.data.edit_bones.new(side+part+'Twist')
   helper.head=par.head.lerp(par.tail,.37);helper.tail=par.tail;helper.roll=par.roll;helper.parent=par
  bone(side+'Heel',k+'Foot',(s*22,7,-18))
  bone(side+'Scapula',k+'Shoulder',(s*10,151,-18))
  bone(side+'Sode',k+'Arm',(s*19,153,-14))
  bone(side+'Skirt',k+'UpLeg',(s*14,105,-7))
  bone(side+'Lid',H,(s*3,175,-1))
  bone(side+'Brow',H,(s*3,176,-1))
  bone(side+'Eye',H,(s*3,175,-1))
  b=rig.data.edit_bones[k+'Hand']
  for j in range(5):
   prev=k+'Hand'
   for l in range(3):
    u=finger(j,l,s);v=finger(j,l+1,s)
    prev=bone(side+'Digit'+str(j)+str(l),prev,b.matrix@u,b.matrix@v)
 bone('Chin',H,(0,168,-4));bone('Knot',H,(0,183,-15))
 for j in range(3):
  bone('Mantle'+str(j),C if not j else 'Mantle'+str(j-1),(0,151-j*23,-26),(0,128-j*23,-29))
 bpy.ops.object.mode_set(mode='OBJECT')
 mats=[mat('Silk',.02,.86),mat('Urushi',.36,[.52,.58,.60,.46,.60,.48,.62,.54][i]),mat('Forged',.88,.26),mat('Skin',0,.82),mat('Cord',.05,.74)]
 textile(mats[0]);bpy.context.scene.render.fps=60
def finger(j,l,s):
 if j==4:return V([(3*s,4,2),(4.8*s,6,5.1),(3.1*s,8.2,7.4),(.6*s,8.1,7.5)][l])
 x=(j-1.5)*1.94*s
 return V((x,*[(9.4,2.0),(12.6,4.3),(11.4,7.1),(8.7,7.2)][l]))
class Surface:
 def __init__(self):
  self.v=[];self.f=[];self.w=[];self.col=[];self.mat=[];self.uv=[]
 def vert(self,p,b,c,uv=None):
  # Dust low on travelling clothes, chipped edges on campaign armour.
  if len(p)>1 and p[1]>15:
   wear=[.21,.09,.26,.06,.43,.05,.52,.47][idx]
   c=tint(c,1-wear*(.18+.14*sin(p[0]*.57+p[1]*.22)+.16*cos(p[2]*1.7-p[1]*.85)))
   if p[1]<69:c=blend(c,rgb('574534'),wear*.69*clamp((69-p[1])/35))
  self.v.append(tuple(p));self.w.append(b);self.col.append((*c,1))
  self.uv.append(uv or ((p[0]+p[2]*.37)/28,(p[1]-p[2]*.58)/28))
  return len(self.v)-1
 def face(self,ids,m):
  self.f.append(tuple(ids));self.mat.append(m)
 def strip(self,rows,m,loop=True,reverse=False,caps=False):
  for a,b in zip(rows,rows[1:]):
   for j in range(0 if loop else 1,len(a)):
    f=(a[j-1],a[j],b[j],b[j-1]);self.face(f[::-1] if reverse else f,m)
  if caps:self.face(rows[0][::-1],m);self.face(rows[-1],m)
 def finish(self,name,skinned=True):
  me=bpy.data.meshes.new(name);me.from_pydata(self.v,[],self.f);me.update()
  ob=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(ob)
  use=sorted(set(self.mat))
  for i in use:me.materials.append(mats[i])
  me.polygons.foreach_set('material_index',[use.index(m) for m in self.mat])
  me.polygons.foreach_set('use_smooth',[True]*len(self.mat))
  attr=me.color_attributes.new(name='Pigment',type='FLOAT_COLOR',domain='POINT')
  attr.data.foreach_set('color',[x for c in self.col for x in c])
  uv=me.uv_layers.new(name='UVMap');uv.data.foreach_set('uv',[x for loop in me.loops for x in self.uv[loop.vertex_index]])
  if skinned:
   ob.parent=rig;ob.modifiers.new('Armature','ARMATURE').object=rig
   weights={}
   for j,b in enumerate(self.w):
    for nm,w in (b.items() if isinstance(b,dict) else [(b,1)]):
     if w>0:weights.setdefault(nm,{}).setdefault(round(w,4),[]).append(j)
   for nm,ww in weights.items():
    vg=ob.vertex_groups.new(name=nm)
    for w,ids in ww.items():vg.add(ids,w,'REPLACE')
  else:
   for v in me.vertices:
    x,y,z=v.co;v.co=(x*.01,-z*.01,y*.01)
  return ob
def tube(path,rad,b,c,m=0,n=8):
 p=[V(x) for x in path];rows=[]
 for j,pt in enumerate(p):
  axis=(p[min(j+1,len(p)-1)]-p[max(0,j-1)]).normalized()
  if not j:u=axis.orthogonal().normalized()
  v=axis.cross(u).normalized();u=v.cross(axis).normalized()
  r=rad[j] if isinstance(rad,list) else rad
  rows.append([geo.vert(pt+r*(u*cos(a*TAU/n)+v*sin(a*TAU/n)),b[j] if isinstance(b,list) else b,c) for a in range(n)])
 geo.strip(rows,m,caps=True)
def loft(rings,b,c,m=0,n=32,span=(-pi,pi),fold=0,pleats=12,fn=None,cap=False):
 rows=[];loop=span==(-pi,pi)
 for j,(y,w,d,z,*xx) in enumerate(rings):
  row=[]
  for l in range(n if loop else n+1):
   a=span[0]+(span[1]-span[0])*l/n
   f=sin(pleats*a+y*.037+.18*sin(3*a+.24*y))+.27*sin(2*pleats*a+y*.092)
   k=fold[j] if isinstance(fold,list) else fold
   p=V(((xx[0] if xx else 0)+(w+k*f)*sin(a),y,z+(d+k*f)*cos(a)))
   if fn:p=fn(p,a,j)
   col=c[j] if isinstance(c,list) else c
   row.append(geo.vert(p,b[j] if isinstance(b,list) else b,tint(col,1+min(.22,k*.28)*f)))
  rows.append(row)
 geo.strip(rows,m,loop,caps=cap)
def oval(p,r,b,c,m=0,n=14,h=8):
 x,y,z=p;w,k,d=r
 loft([(y+k*sin(t),max(.001,w*cos(t)),max(.001,d*cos(t)),z,x) for t in [-1.57+3.14*j/h for j in range(h+1)]],b,c,m,n)
def band(y,w,d,z,height,b,c,m=0,x=0,n=36):
 loft([(y+off,w+k,d+k,z,x) for off,k in [(0,-.3),(.12,0),(height-.12,0),(height,-.3)]],b,c,m,n)
def patharc(w,d,y,z,lo=-pi,hi=pi,n=38):
 return [(w*sin(a),y,z+d*cos(a)) for a in [lo+(hi-lo)*i/n for i in range(n+1)]]
def joint(j):return rig.data.bones[j].head_local.copy()
def armatureHands():
 for side,s in [('Right',-1),('Left',1)]:
  name=M+side+'Hand';matx=rig.data.bones[name].matrix_local
  gl=skin if idx in (1,5,4) else leather
  typ=3 if gl==skin else 4
  loft([(0,3.05,2.65,0),(3.4,3.85,2.7,.5),(7.8,4.35,2.05,1.15),(9.6,3.91,1.6,1.55),(10.35,3.6,1.05,1.8)],name,gl,typ,20,fn=lambda p,a,j:matx@p,cap=True)
  for j in range(5):
   for l in range(3):
    kn=side+'Digit'+str(j)+str(l)
    a=matx@finger(j,l,s);z=matx@finger(j,l+1,s);r=(1.06 if j<4 else 1.36)*(1-.082*l)*(.9 if j==3 else 1)
    tube([a,a.lerp(z,.3),a.lerp(z,.8),z],[r*.96,r,r*.93,r*.91],kn,gl,typ,9)
    oval(a,(r,r,r),kn,gl,typ,9,5)
    if l==2:oval(z,(r*.89,)*3,kn,gl,typ,9,5)
def head():
 # Composite two CC0 basemesh sculpts, shaping jaw and cheeks independently.
 age=aged;eye=blend(heads['maleeye'],heads['oldeye'],age)
 sw=[1.04,.95,.93,.96,1.06,.96,1.02,1.09][idx]
 sy=[1,.99,1,1,.99,1.04,1,1][idx]
 def convert(p):
  x,y,z=p
  v=(y-eye[1])*10.5*sy
  return V((x*10.4*sw*(1+(.13*age-.05)*clamp(-v/6)),175+v,1.55+(z-eye[2])*10.7))
 pts=[convert(blend(a,b,age)) for a,b in zip(heads['male'],heads['old'])]
 start=len(geo.v)
 for x,y,z in pts:
  b=H
  if y<160:x=max(-5.4,min(5.4,x))
  if y<164:b={M+'Neck':clamp((164-y)/5),H:1-clamp((164-y)/5)}
  u=abs(x)
  brow=exp(-((u-3.2)/2.5)**4)*exp(-((y-175)/1.3)**2)*clamp(z)
  lip=exp(-(x/2.15)**4)*exp(-((y-167.6)/.82)**2)*clamp(z-1.4)
  beard=clamp((169-y)/5)*clamp(z)*age
  col=blend(tint(skin,(1-.52*brow-.38*beard)*(.82+.18*clamp((y-162)/8))),rgb('7a413a'),lip*.82)
  if z>.8 and 174.9<y<176 and abs(u-3.15)<1.7:
   a=.91*clamp((176-y)/.8)*clamp((y-174.9)*8);b={('Left' if x>0 else 'Right')+'Lid':a,H:1-a}
  if z>1 and 165<y<168 and u<2.45:b={'Chin':.8,H:.2}
  if y>179.5-.48*max(0,1-z) or (y>173 and z<-9):col=hair
  # Cheek warmth, temples and age-dependent beard shadow.
  if z>-.8 and y<179:
   blush=exp(-((u-4.1)/2.7)**2-((y-171.6)/2.1)**2)
   col=blend(col,rgb('994134'),.19*blush)
   col=tint(col,1-.16*age*exp(-((y-173.7)/.47)**2)*clamp(u-1))
   if idx in (4,5):col=tint(col,1-.24*clamp((170-y)*.5)*clamp(u-2))
  geo.vert((x,y,z),b,col)
 for f in heads['faces']:geo.face([start+j for j in f],3)
 loft([(152,7.3,7.6,-12),(159,6.1,6.6,-11.2),(164,5.9,6.1,-9),(169,5.4,5.9,-8)],[C,M+'Neck',M+'Neck',H],skin,3)
 for s,side in [(1,'Left'),(-1,'Right')]:
  x=eye[0]*10.4*sw*s
  oval((x,175,1.55),(1.53,1.38,1.52),side+'Eye',rgb('c7b9a3'),3,20)
  oval((x,175,2.96),(.59,.62,.22),side+'Eye',rgb('231612'),3)
  oval((x-.135,175.17,3.17),(.092,.094,.052),side+'Eye',white,3,8,4)
  tube([(s*.87,176.15,3.48),(s*2.05,176.48,3.58),(s*3.95,176.87,3.16),(s*4.9,176.8,2.55),(s*6.1,176.05,1.1)],[.2,.48,.42,.27,.045],side+'Brow',hair,0)
  tube([(s*1.6,175.1,3.25),(s*3,175.47,3.29),(s*4.1,175.5,2.96),(s*4.65,175.36,2.7)],[.05,.116,.1,.04],side+'Lid',ink)
  if idx in (4,5,6,7):
   tube([(s*.2,169.35,4.05),(s*1.3,169.11,3.89),(s*2.25,168.7,3.29),(s*3,167.25,2.31)],[.15,.43,.37,.06],H,hair)
   for j in range(7):
    tube([(s*(.3+j*.26),166.1,2.85-j*.08),(s*(.43+j*.26),164,2.72-j*.09),(s*(.14+j*.15),161.75+j*.24,1.6)],[.24,.46,.04],'Chin',tint(hair,1+j*.07))
 # Custom shaped hairline, side locks and tied topknot.
 def scalp(p,a,j):
  p.y-=max(0,1-cos(a))*(1-j/6)*5.15
  p.x*=1.036;p.z=-7+(p.z+7)*1.063
  return p
 loft([(180.1,8.15*sw,10.35,-6.86),(181.5,8.12*sw,10.08,-6.86),(183.3,7.56*sw,9.54,-7.1),(185,6.44*sw,8.47,-7.1),(186.1,5,6.86,-7.25),(187,3.4,4.1,-7.6),(187.5,.12,.2,-7.9)],H,hair,0,64,fold=.085,pleats=28,fn=scalp)
 for s in [-1,1]:
  if light:
   for j in range(10):
    x=s*(4.3+j*.29)
    tube([(x*.73,183,1.1),(x,179.8+sin(j),2.75-j*.35),(x*1.11,177.7-1.6*sin(j*.47),2.55-j*.31),(x*1.13,176.6-1.8*sin(j*.47),2.44-j*.32)],[.27,.23,.14,.015],H,tint(hair,.73+.1*(j%5)),0,5)
  for j in range(8):
   x=s*(6.75+.18*j)
   tube([(x,181.4,-1-j*.74),(x*1.083,177,-1-j*.7),(x*1.04,172.6+.46*j,-2.4-j*.55)],[.83,.63,.05],H,tint(hair,.86+j*.11),0,7)
 if idx in (2,5):
  tube([(0,184,-13),(0,187,-16),(0,188,-18),(0,189,-14),(0,189,-9)],[3.3,2.2,2.8,2.64,1.5],'Knot',hair,0,18)
  tube([(0,186.45,-15.5),(0,187.6,-16.3)],2.45,'Knot',leather,4)
  if idx==2:
   band(177.2,9.74,12.4,-6.95,3.35,H,tone)
   band(177.27,9.87,12.55,-6.95,.52,H,ink)
   oval((0,178.88,5.55),(1.36,1.36,.4),H,gold,2)
   # Sleek black shinobi half-face cloth mask over nose & jaw
   loft([(162.6,6.1,7.0,-5.3),(165.5,7.6,9.5,-5.0),(169.0,8.4,10.2,-5.0),(172.8,8.7,9.9,-5.1),(173.6,8.2,8.8,-5.2)],H,ink,0,36,(-2.15,2.15))
   for s in [-1,1]:
    tube([(s*1.8,178.6,-18.5),(s*5.5,175,-26),(s*8.2,167,-34),(s*9.5,157,-40)],[1.1,1.35,1.1,.25],'Knot',tone,0,8)
  if idx==5:
   for s in [-1,1]:
    for j in range(7):
     tube([(s*(4+j*.45),183,2.1),(s*(5+j*.4),178,2.1-j*.34),(s*(5.7+j*.31),173,1.74-j*.31),(s*(5.7+j*.42),169+j*.58,1.7-j*.35)],[.44,.39,.25,.04],H,hair)
   # Iconic blood-red blindfold wrapped over eyes + twin fluttering crimson tails
   crimson=rgb('8e1216')
   band(173.8,9.8,12.1,-6.85,2.75,H,crimson)
   band(174.0,9.9,12.22,-6.85,.35,H,ink)
   for s in [-1,1]:
    tube([(s*2.1,175.2,-18.4),(s*6.2,171.5,-27),(s*9.4,163,-36),(s*11.2,152,-43)],[1.2,1.55,1.25,.28],'Knot',crimson,0,8)
 if idx==3:
  # Sweeping noble black samurai ponytail behind silver-crested kabuto
  tube([(0,179,-18.2),(0,175,-24),(0,165,-27),(0,151,-28.5),(0,136,-30)],[2.4,2.8,2.5,1.7,.35],'Knot',hair,0,12)
 if not light and idx!=4:helmet()
 if idx==1:hat()
 if idx==4:
  loft([(176.9,10,12,-7),(181,10.2,12.3,-7),(185,8.52,10.4,-7),(187.4,5.45,7,-7),(188.4,.1,.1,-7)],H,white,0,52,fold=.16)
  for j in range(5):
   tube([(9.6*sin(a),178+j*.97+1.15*sin(a),-7+12.35*cos(a)) for a in [i*TAU/40 for i in range(41)]],.66,H,tint(white,.71+j*.045))
  for s in [-1,1]:
   tube([(s*9.4,180,-4),(s*9.1,173,-4),(s*9.45,165,-6),(s*11,158,-9)],[2,2.3,2.15,1.2],H,white)
def hat():
 # Deep-pressed wide-brim woven bamboo Ronin Kasa casting mysterious eye shadow.
 def slope(p,a,j):
  p.y+=.145*(p.z+8);return p
 loft([(178.8,28.2,28.2,-8),(179.4,28.6,28.6,-8),(180.6,25.4,25.4,-8),(189.4,4.2,4.2,-8),(189.8,.05,.05,-8)],H,[ink,tone,tone,ink,gold],1,72,fold=.12,pleats=24,fn=slope)
 for j in range(24):
  a=j*TAU/24
  tube([slope(V((r*sin(a),y,r*cos(a)-8)),a,0) for r,y in [(28.0,179.6),(4.2,189.5)]],.1,H,tint(silk,.56),4,5)
 for j in range(16):
  r=5.2+j*1.45
  yy=189.6-(r-4.2)*.415
  tube([slope(V(p),0,0) for p in patharc(r,r,yy,-8,n=64)],.085,H,tint(rgb('ba9255'),.65+.15*(j%3)),4,4)
 tube([slope(V(p),0,0) for p in patharc(28.5,28.5,179.1,-8,n=70)],.36,H,gold,2)
 for s in [-1,1]:
  tube([(s*9,179.4,-6),(s*7,171.2,-3),(s*5.5,164.5,-2),(0,161.6,-.9)],.29,H,leather,4)
def helmet():
 boss=idx>=6
 mask=rgb('89827a') if idx==6 else (rgb('75271c') if idx==7 else iron)
 # Lacquered menpo follows the jaw, with an actual mouth opening and nose.
 loft([(162.4,5.5,6,-5.6),(163,6,7.6,-5),(166.2,7.4,9.36,-4.9),(167.25,7.9,9.46,-4.9),(168,8.14,8.6,-4.95),(169.5,8.55,10.03,-5.1),(173.44,9.3,9.6,-5.1)],H,[ink,mask,mask,mask,ink,mask,mask],1,40,(-1.99,1.99),fn=lambda p,a,j:p+V((0,2.6*abs(sin(a))**2 if j==6 else 0,0)))
 loft([(169.4,2.43,2.25,4.44),(170.78,2.86,2.53,4.06),(173.86,.76,1.55,3.7),(174.8,.53,1.1,3.5)],H,mask,1,14)
 tube([(-3.2,167.9,4.1),(0,168,4.76),(3.2,167.9,4.1)],[.19,.73,.19],H,ink)
 for s in [-1,1]:
  tube([(s*.7,169.58,5.4),(s*3.7,169,4.5),(s*6.7,170.2,1.4),(s*8.15,171.1,-1)],[.45,1.04,.65,.12],H,hair)
  if boss:tube([(s*3.46,166.75,4.51),(s*3.76,168.28,5.25),(s*4.42,171.4,5.49)],[.92,.71,.035],H,white,2,10)
  for j in range(3):oval((s*(5.3+.62*j),165.3+.95*j,1.55-.44*j),(.4,.4,.44),H,gold,2,8,5)
 # Ribbed suji kabuto, flared neck lames, corded edge.
 loft([(177.1,11.68,13.8,-7),(181,11.3,13.6,-7),(185.7,9.35,11.26,-7),(188.4,6.13,7.2,-7),(190,2.26,2.5,-7),(190.4,.1,.1,-7)],H,metal,1,64)
 for j in range(24):
  a=j*TAU/24
  tube([(sin(a)*r,y,-7+cos(a)*r*1.19) for r,y in [(11.8,177.4),(11.42,181),(9.49,185.7),(6.32,188.4),(2.32,190)]],.21,H,tint(metal,1.65),1,6)
 band(189.6,2.87,2.87,-7,1.1,H,gold,2)
 band(176.9,11.94,14.24,-7,1.15,H,gold,2)
 for j in range(5):
  y=174.62-2.62*j;r=12.7+1.09*j
  loft([(y,r+1,r*1.1,-7),(y+.35,r+1.12,r*1.1,-7),(y+3.28,r-.31,r*1.1-1.38,-7)],H,[ink,tone,metal],1,36,(1.12,TAU-1.12))
  for a in [1.2,1.36,1.91,2.06,2.65,2.8,3.47,3.62,4.22,4.37,4.91,5.06]:
   tube([((r+1.22)*sin(a),y+.23,-7+(r*1.1+.14)*cos(a)),((r+.12)*sin(a),y+2.99,-7+(r*1.1-1)*cos(a))],.29,H,silk,4,6)
 loft([(176.52,13.9,18,-7),(177.28,13.95,18,-7),(178.44,11.1,13,-7)],H,metal,1,24,(-1.21,1.21))
 for s in [-1,1]:
  if idx==7:pts=[(10,179,-3),(15.5,184,-2),(19.5,192,-.1),(21.2,202,2),(20.2,213,3.2)];r=[3.9,3.3,2.5,1.5,.08];hcol=rgb('8a1912')
  elif idx==3:pts=[(0,180,8),(7.5,181.5,7.8),(14.6,186,7),(19.4,194,6.9)];r=[2.3,1.99,1.36,.06];hcol=steel
  elif idx==6:pts=[(0,180,8),(4.5,184,7),(6.5,190,5),(4.1,196,5)];r=[1.65,1.8,1.15,.02];hcol=rgb('6eb5cf')
  else:pts=[(0,180,8),(5,184,7),(8.75,190,6),(12.6,196,4)];r=[2.2,2.24,1.51,.055];hcol=gold
  tube([(s*x,y,z) for x,y,z in pts],r,H,hcol,2,12)
  tube([(s*9,178,-4),(s*8.3,172,-2),(s*6.93,166,-1.3),(0,161.1,-1.1)],.54,H,silk,4)
 oval((0,180.8,7.89),(3.37,3.37,1.44),H,gold,2,22)
 oval((0,180.8,9.16),(2.36,2.36,.48),H,tone,1)
 for j in range(3):oval((1.16*sin(j*TAU/3),180.8+1.16*cos(j*TAU/3),9.6),(.79,.8,.35),H,gold,2,9,5)
def dress():
 robe=tint(silk,.72) if light else tint(silk,.29)
 trim=silk if not light else tone
 # Overlap the collar, hitoe, kosode and obi with separate layers.
 rings=[(96,16.1,11.4,-7),(106,15.9,12.2,-7),(116,14.6,11.9,-7),(126,15.2,12.9,-9),(138,18.8,14.8,-10),(148,21,15.5,-11),(153.5,20,13.6,-12.7),(156.7,14,10,-12),(158,7,7,-11)]
 loft([(y,w*scale*(1 if light else .86),d*(1 if light else .79),z) for y,w,d,z in rings],[W,W,M+'Spine',T,T,C,C,C,C],robe,0,64,fold=[.3,.25,.44,.58,.46,.31,.33,.2,.05],pleats=14)
 band(155,8.2,8.5,-11,4.7,C,ink)
 if not light:
  for j in range(4):
   band(153+j*2.75,14-j*1.51,15.92-j*1.43,-10,3.12,C,metal,1)
   band(153+j*2.75,14.26-j*1.51,16.21-j*1.43,-10,.47,C,gold if j==3 else tone,4)
 if idx in (2,5,1,4):
  for j in range(4):
   tube([(sin(a)*(10-j*.58),157+j*1.24-5*cos(a)+.91*sin(2*a+j*.4),-10+(12-j*.51)*cos(a)) for a in [q*TAU/40 for q in range(41)]],1.36,C,tint(tone if idx!=4 else silk,.86+.098*j),0,9)
 if idx==2:
  for j in range(6):band(118+j*3.02,17.24+.55*j,15.31+.195*j,-9.9,3.13,T if j<4 else C,metal,1)
 if light or idx==4:
  for s in [-1,1]:
   line=[(s*6,159,-9),(s*8.7,155,-3.1),(s*7.8,150,2.94),(s*2.23,142,5.48),(-s*4.7,134,5.73),(-s*11.2,124,1.12),(-s*13,116,-1)]
   wt=[C,C,C,C,T,T,M+'Spine']
   if s<0:line=line[:4];wt=wt[:4]
   tube(line,2.15,wt,tone if idx!=4 else silk,0,12)
   tube([(x+s*1.58,y,z+1.04) for x,y,z in line],.43,wt,white if idx==1 else gold,4)
  for j in range(5):
   band(108+j*1.73,18.51-j*.2,14.2,-7.1,2,W,tint(tone,.73+.12*j))
  for j in range(3):band(110.9+j*.66,18.9,14.64,-7, .68,W,gold if j==1 else leather,4)
  oval((6,112,7.08),(3.16,2.71,1.4),W,tone)
  for j in range(2):tube([(6,112,7),(7+2*j,105,8.54),(10+4*j,98-j*6,8.84)],[1.22,1.56,.93],W,tone)
  # The ends of the lapels sit on top of the chest, never on the shoulder.
  for side in (-1,1):
   cover=tone if idx!=4 else silk
   tube([(side*10,156,-7),(side*10.1,152,1.3),(side*7,146,5.59),(side*3.6,141,6.47),(side*.62,137,6.55)],[1.94,2.05,1.89,1.71,1.31],C,cover,0,12)
   tube([(side*10.8,156,-7),(side*10.96,152,2.91),(side*7.96,146,7.16),(side*4.5,141,7.94),(side*1.53,137,7.81)],.26,C,gold,4,7)
  if idx==4:
   for j in range(23):
    a=(j-11)*.136
    oval((16*sin(a),148-13*cos(a),-10+21*cos(a)),(1.58,1.58,1.58),C,tint(rgb('754022'),.84+.26*(j%2)),4,12)
 for side,s in [('Right',-1),('Left',1)]:
  k=M+side;ua=k+'Arm';fa=k+'ForeArm';leg=k+'UpLeg';shin=k+'Leg'
  a,e,h=[joint(x) for x in (ua,fa,k+'Hand')]
  u=side+'ArmTwist';l=side+'ForeArmTwist'
  # Sleeve folds run along the limb. Blend the cuff and elbow across both bones.
  def sleeve(P,Q,rr,wt,colour,fold):
   rows=[];axis=(Q-P).normalized();v=axis.orthogonal().normalized();z=axis.cross(v)
   for j,(d,r) in enumerate(rr):
    ring=[]
    for r0 in range(40):
     phi=TAU*r0/40;wave=sin(phi*9+.44*j)+.45*sin(5*phi-.82*j)
     pleat=sin(phi*3+j*1.46)*.61+sin(1.1*j+5*phi)*.27
     p=P.lerp(Q,d)+(v*cos(phi)+z*sin(phi))*(r*(.83 if light else .95)+wave*fold*.76+pleat*.8)+axis*pleat*.52
     ring.append(geo.vert(p,wt[j],tint(colour,1+wave*fold*.25)))
    rows.append(ring)
   geo.strip(rows,0,caps=True)
  sleeve(a,e,[(-.36,7.21),(-.22,8.85),(.06,9.77),(.25,9.22),(.58,8.53),(.75,8.94),(.92,7.65),(1.05,6.94),(1.11,5.22)],
    [{ua:.45,side+'Scapula':.55},ua,ua,u,u,u,{u:.83,fa:.17},{u:.4,fa:.6},fa],robe,.65)
  sleeve(e,h,[(-.23,6.3),(-.03,7.3),(.14,7.35),(.28,6.84),(.51,5.41),(.8,4.7),(.98,3.85),(1.08,3.44)],
   [u,{u:.35,fa:.65},fa,fa,l,l,l,l],tint(robe,.85),.34)
  # Fitted split kote. Taper away from the elbow and lace along the outer seam.
  cuff=.82 if light else .95
  for j in range(7):
   t=.235+.103*j
   tube([e.lerp(h,t),e.lerp(h,t+.068),e.lerp(h,t+.105)],[cuff*r for r in (7.61-3.48*t,8.28-3.71*t,8.11-3.63*t)],fa if j<2 else l,metal if idx!=5 else leather,1,20)
   if j in [0,2,5,6]:tube([e.lerp(h,t+.063),e.lerp(h,t+.09)],cuff*(8.38-3.71*t),fa if j<2 else l,gold if j in [0,6] else tone,4,18)
  oval(a,(8.72,8.55,8.81),side+'Scapula',robe,0,20,14)
  if light or idx==4:
   # Tapered sleeve binding with silk tassels. Silver kamon on the outer panel.
   for j in range(2):
    t=.17+.025*j
    tube([a.lerp(e,t),a.lerp(e,t+.018)],[9.66*cuff,9.74*cuff],ua,tint(robe,.56+j*.12),4,24)
   for j in range(3):
    tube([a.lerp(e,.49+.059*j),a.lerp(e,.54+.059*j)],cuff*(8.98+.19*j),u,trim if j!=1 else gold,4,24)
  if not light:
   # Articulated sode lames, with each row carried on the floating shoulder.
   for j in range(5 if idx!=4 else 3):
    y=158-4.26*j;x=(22.7+1.38*j)*s
    bb=side+'Sode'
    loft([(y-4.8,7.84,12.47,-14.7,x+2*s),(y-4.43,8.14,12.68,-14.7,x+2*s),(y,7.86,12.53,-14.7,x),(y+.5,7.44,12.44,-14.7,x)],bb,[ink,metal,metal,gold],1,18,(-.43,3.57) if s>0 else (-3.57,.43))
    for a in [.42,1.53,2.69]:
     oval((x+s*8.51*sin(a),y-1.12,-14.7+12.83*cos(a)),(.49,.45,.48),bb,gold,2,8,5)
    for a in [0,.23,.84,1.16,1.86,2.21,2.93,3.13]:
     p=(x+s*8.2*sin(a),y,-14.7+12.83*cos(a))
     tube([p,(p[0]+2*s,y-4.3,p[2])],.37,bb,trim,4,5)
  if light or idx==4:
   # Pleated hakama follows the knee and leaves clearance for a forward lunge.
   q=side+'UpLegTwist'
   loose=1 if idx not in (2,4) else .69
   rr=[(24,6.64,7.2,-12,s*20.1),(34,7.95,8.6,-11,s*18),(43,9.56,10.41,-10,s*16),(49,10.7,11.4,-9,s*15),(58,11.41,12.5,-8,s*14),(73,11.23,13.74,-8,s*13),(89,11.4,14.2,-8,s*11.4),(100,10.7,14.32,-7.5,s*10),(109,8.8,12.58,-7,s*8.6)]
   if loose==1:rr=[(y,w+max(0,60-y)*.16,d+max(0,60-y)*.143,z,x) for y,w,d,z,x in rr]
   loft(rr,[shin,shin,shin,{shin:.85,q:.15},{q:.68,shin:.32},q,leg,leg,{leg:.46,W:.54}],tone if idx in (1,5) else robe,0,56,fold=[.91,.94,.86,.92,.81,.97,.82,.46,.21],pleats=11,cap=True)
   loft([(84,14,11,-7),(94,18,14.6,-7),(100,18,15,-7),(109,18,14.45,-7)],W,tone if idx!=4 else robe,0,40,fold=.49)
   for j in range(2):
    band(24.15+1.05*j,6.9+5.8*(loose==1),7.68+4.87*(loose==1),-12,.94,shin,trim,4,20.1*s)
   # Waist-mounted pleat with a rounded split beneath the obi.
   for j in range(4):
    x=s*(3+j*3.1)
    tube([(x,109,6.52-j*.28),(x*1.23,102,8.08-j*.39),(x*1.41,92,7-j*.36),(x*1.51,84,5.2-j*.4)],[.58,.85,.77,.12],[W,W,leg,leg],tint(tone,1.26))
  if light:
   # Chest to waist seam, folded piping and field ties.
   for z0 in [0,1]:
    tube([(s*1.46,138,6.71+z0*.4),(s*7.45,127,5.2+z0*.4),(s*12.75,116,1.63+z0*.4)],[.65,.58,.37],[C,T,M+'Spine'],tone,0)
  if not light or idx==2:
   bb=side+'Skirt'
   for j in range(4):
    y=102-5.45*j
    r=11+j*.22
    loft([(y-5.7,r+.22,16.15,-7,s*11),(y-5.4,r+.39,16.4,-7,s*11),(y,r,15.79,-7,s*11),(y+.2,r-.22,15.64,-7,s*11)],bb,[ink,metal,metal,tone],1,16,(-1.14,1.14))
    for x in [-7,-5,5,7]:
     z=-7+16.71*sqrt(1-(x/(r+.39))**2)
     tube([(s*11+x,y,z-.39),(s*11+x,y-5.3,z)],.35,bb,silk,4,6)
  for j in range(1 if light or idx==4 else 4):
   y=18+j*7.1
   band(y,7.68+.37*j,8.25+.32*j,-14+.149*(y-15),.97,shin,tone if j%2 else leather,4,s*(21.9-.163*(y-14)),20)
 # A small family mon on both lapels.
 for s in [-1,1]:
  x=11*s;y=145;z=4.4 if light else 6.32
  oval((x,y,z),(2.3,2.3,.49),C,tone,1,16)
  for j in range(3+idx%4):
   a=TAU*j/(3+idx%4)
   oval((x+sin(a)*1.13,y+cos(a)*1.13,z+.4),(.53,.68,.25),C,gold,2,8,4)
def mantle():
 # Every warrior now carries a signature flowing cloth element rigged to Mantle0/1/2!
 length=[68,62,54,66,64,74,98,78][idx]
 wide=idx in [5,6,7]
 narrow=idx in [0,1,2]
 tattered=idx in [5,6]
 baseCol=[rgb('8e1a18'),blend(white,tone,.22),blend(ink,tone,.45),blend(silk,tone,.28),ink,ink,rgb('14242d'),rgb('341010')][idx]
 trimCol=[gold,tone,rgb('7a52b8'),gold,gold,rgb('6b161a'),rgb('5cc7e6'),rgb('c43818')][idx]
 strips=[(-1,1)] if idx==1 else [(0,)]
 for sideTuple in strips:
  for sgn in sideTuple:
   rows=[]
   for j in range(14):
    t=j/13;row=[]
    for l in range(35):
     u=l/17-1;edge=abs(u)
     w=(25+13*t if wide else (3.6+1.8*t if narrow else 17+12*t))
     xoff=(sgn*(5.5+4.5*t) if idx==1 else (-7 if idx==2 else (5 if idx==0 else 0)))
     y=153-length*t-2.9*edge+(max(0,10*t-9)*random.uniform(-7.5,2.2) if tattered else 0)
     z=-30-t*15+8*edge**3+sin(u*19+t*1.7)*(1.13+1.14*t)
     f=min(1.999,t*2.66);a=int(f)
     c=trimCol if l in (1,33) or j==12 else baseCol
     row.append(geo.vert((w*u+xoff,y,z),{'Mantle'+str(a):1-(f-a),'Mantle'+str(a+1):f-a},tint(c,.86+.18*sin(u*19+t*1.7))))
    rows.append(row)
   geo.strip(rows,0,False)
def weapon(name,length,pole=False,saya=False):
 global geo
 geo=Surface();b=H
 def shaft(a,z,r,c,m=4,n=16):tube([(0,0,a),(0,0,z)],r,b,c,m,n)
 if saya:
  tube([(0,-2.8*t*t,-length*t) for t in [j/20 for j in range(21)]],[2.27-.54*j/20 for j in range(21)],b,metal,1,16)
  shaft(-2,.1,2.51,gold,2)
  tube([(0,-2.6,-length+3),(0,-2.83,-length)],1.99,b,gold,2,16)
  for j in range(6):shaft(-12-j,-11.33-j,2.34,silk)
  tube([(0,-2,-12),(.3,-7,-14),(1.2,-12,-19),(.5,-14,-28)],[.78,.8,.79,.5],b,tone)
 else:
  h=[39,29,20,76,76,29,39,40][idx]
  base=(114 if idx==3 else 94) if pole else 4
  shaft(-h,base,1.67 if pole else 1.76,leather,4,20)
  shaft(-h-1,-h+2.5,1.94,gold,2)
  shaft(base-3,base,2.02,gold,2)
  if pole:
   for z in [-50,-29,26,66,base-14,base-10,base-7]:shaft(z,z+1.42,1.83,gold,2)
  if idx!=3:
   # Ornate octagonal chamfered Tsuba guard + filigree relief studs
   tr=5.45 if idx in (0,6,7) else (3.75 if idx==2 else 4.95)
   shaft(base-4.2,base-3.25,tr,iron,1,8)
   shaft(base-3.6,base-3.32,tr+.18,gold,2,8)
   for j in range(8):
    a=j*TAU/8;oval((tr*.58*sin(a),tr*.58*cos(a),base-3.18),(.52,.52,.24),b,gold,2,8,4)
  for s in [-1,1]:
   tube([(1.76*sin(t*.92*s),1.76*cos(t*.92*s),-min(h,35)+2.5+t*.43) for t in range(int((min(h,35)-3)/.43))],.285,b,silk if idx!=1 else tone,4,6)
  # The draw blade slides out of its saya independently from the hilt.
  if idx==5:
   handle=geo.finish(name,False)
   geo=Surface()
  rows=[]
  for j in range(43):
   t=j/42
   bw=[2.12,1.80,1.62,1.88,2.75,1.86,2.18,2.42][idx]
   w=bw*(1-.22*t)*min(1,(1-t)*10)+.006
   if idx==3:w*=.69+.72*t
   z=base+t*(length-base);y=0 if idx==3 else -(5.2 if idx==4 else 2.9)*t*t
   row=[]
   for x,d,col in [(0,-1,white),(.29,-.66,steel),(.42,.4,steel),(.28,1,iron),(-.28,1,iron),(-.42,.4,steel),(-.29,-.66,steel)]:
    row.append(geo.vert((x*w*.69,y+d*w,z),b,col))
   rows.append(row)
  geo.strip(rows,2,caps=True)
  for s in [-1,1]:
   tube([(s*.34,-.97-(0 if idx==3 else (5.2 if idx==4 else 2.9)*t*t)+.16*sin(65*t),base+t*(length-base)) for t in [j/60 for j in range(55)]],.06,b,white,2,4)
  if idx==3:
   for s in [-1,1]:tube([(0,0,115),(0,8.5*s,117),(0,13.8*s,122.5)],[1.42,1.02,.07],b,steel,2,10)
   # Crimson spear tassel collar beneath Jumonji cross-blade
   for j in range(10):
    a=j*TAU/10
    tube([(2.0*sin(a),2.0*cos(a),113.5),(2.9*sin(a),2.9*cos(a),105.5),(3.4*sin(a),3.4*cos(a),98.5)],[.45,.40,.12],b,rgb('8c1518'),0,6)
 if idx==5 and not saya:
  edge=geo.finish('Nukitsuke',False);edge.parent=handle
 else:geo.finish(name,False)
def build(i):
 global geo
 init(i)
 geo=Surface();head();geo.finish('Portrait')
 geo=Surface();armatureHands();geo.finish('Grip')
 geo=Surface();dress();geo.finish('Kosode')
 geo=Surface();mantle()
 if geo.v:geo.finish('SamuraiCape')
 weapon('KageWeaponR',[118,88,56,165,156,95,132,138][i],i in [3,4])
 if i==2:weapon('KageWeaponL',54)
 if i==5:weapon('KageWeaponL',95,saya=True)
 if i in [0,1,2,6,7]:weapon('KageScabbard',[116,88,54,0,0,0,122,128][i],saya=True)
 bpy.ops.object.select_all(action='DESELECT');rig.select_set(True)
 bpy.context.view_layer.objects.active=rig;bpy.context.view_layer.update()
 print('BUILT',NAMES[i],len(rig.data.bones),sum(len(p.vertices)-2 for o in bpy.context.scene.objects if o.type=='MESH' for p in o.data.polygons))
 bpy.context.preferences.filepaths.save_version=0
 for obj in bpy.context.scene.objects:
  if obj.type=='MESH' and len(obj.data.polygons)>1500:
   lod=obj.modifiers.new('Preview • 56 percent','DECIMATE');lod.ratio=.56;lod.show_viewport=False;lod.show_render=False
 bpy.ops.wm.save_as_mainfile(filepath=str(ART/'actors'/(NAMES[i]+'.blend')),compress=True)
 for suffix in ('','_lite'):
  if suffix:
   for ob in bpy.context.scene.objects:
    if ob.type!='MESH':continue
    for mod in ob.modifiers:
     if mod.type=='DECIMATE':
      mod.ratio=.45 if ob.name=='Portrait' else .42
      mod.show_viewport=mod.show_render=True
  bpy.ops.export_scene.gltf(filepath=str(OUT/(NAMES[i]+suffix+'.glb')),export_apply=bool(suffix),export_format='GLB',export_vertex_color='ACTIVE',export_animations=False,export_draco_mesh_compression_enable=True,export_draco_position_quantization=15,export_draco_normal_quantization=10,export_image_format='WEBP',export_image_quality=83)
for arg in sys.argv[sys.argv.index('--')+1:]:build(int(arg))
