import struct,json,hashlib,sys
from pathlib import Path
if len(sys.argv)!=2:raise SystemExit('Usage: python scripts/inspect-fbx.py /path/to/animated.fbx')
p=Path(sys.argv[1]);data=p.read_bytes()
assert data[:23]==b'Kaydara FBX Binary  \x00\x1a\x00','Not binary FBX'
version=struct.unpack_from('<I',data,23)[0];wide=version>=7500;header=25 if wide else 13
bones={};links=[];details={'bones':0,'meshes':0,'skin_deformers':0,'clusters':0,'animation_stacks':0,'animation_curves':0,'curve_key_values':0}
def node(offset):
 end,nprops,plen,nlen=struct.unpack_from('<QQQB' if wide else '<IIIB',data,offset)
 if not end:return None,offset+header
 assert offset<end<=len(data),'Invalid node offset'
 pos=offset+header;name=data[pos:pos+nlen].decode('utf-8');pos+=nlen;prop_end=pos+plen;props=[]
 for _ in range(nprops):
  typ=chr(data[pos]);pos+=1
  if typ in 'Y C I F D L'.split():
   fmt={'Y':'h','C':'?','I':'i','F':'f','D':'d','L':'q'}[typ];value=struct.unpack_from('<'+fmt,data,pos)[0];pos+=struct.calcsize(fmt)
  elif typ in ['S','R']:
   length=struct.unpack_from('<I',data,pos)[0];pos+=4;value=data[pos:pos+length];pos+=length
   if typ=='S':value=value.decode('utf-8',errors='replace')
  elif typ in 'fdlibc':
   length,encoding,size=struct.unpack_from('<III',data,pos);pos+=12+size;value={'array_type':typ,'length':length}
  else:raise ValueError('Unknown property type '+typ)
  props.append(value)
 assert pos==prop_end,(name,pos,prop_end)
 if name=='Model' and len(props)>2 and props[2]=='LimbNode':
  details['bones']+=1;bones[props[0]]=props[1].split('\x00')[0]
 if name=='C' and len(props)>2 and props[0]=='OO':links.append((props[1],props[2]))
 if name=='Geometry' and len(props)>2 and props[2]=='Mesh':details['meshes']+=1
 if name=='Deformer' and len(props)>2:
  if props[2]=='Skin':details['skin_deformers']+=1
  if props[2]=='Cluster':details['clusters']+=1
 if name=='AnimationStack':details['animation_stacks']+=1
 if name=='AnimationCurve':details['animation_curves']+=1
 if name=='KeyValueFloat' and props:details['curve_key_values']+=props[0].get('length',0)
 while pos+header<=end:
  child,newpos=node(pos)
  if child is None:break
  pos=newpos
 return name,end
pos=27
while pos+header<len(data):
 name,pos=node(pos)
 if name is None:break
assert details['bones']>0 and details['animation_stacks']>0 and details['animation_curves']>0,details
parents={child:parent for child,parent in links if child in bones and parent in bones}
skeleton=sorted((label,bones.get(parents.get(identifier))) for identifier,label in bones.items())
details['skeleton_signature']=hashlib.sha256(json.dumps(skeleton,separators=(',',':')).encode()).hexdigest()
print(json.dumps({'bytes':len(data),'fbx_version':version,'sha256':hashlib.sha256(data).hexdigest(),**details}))
