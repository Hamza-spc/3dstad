"""Compact GPU batches from evaluated Blender geometry. Run with stadium.blend."""
import bpy,struct,gzip,json,math
from pathlib import Path
s=bpy.context.scene;s.frame_set(601)
g=bpy.context.evaluated_depsgraph_get()
root=Path('website/public')
def export(name,obs,scale):
 data=bytearray()
 for ob in obs:
  ev=ob.evaluated_get(g);me=ev.to_mesh()
  if not me:continue
  me.calc_loop_triangles()
  palette=[tuple(round(255*min(1,c)**(1/2.2)) for c in m.diffuse_color[:3]) for m in me.materials]
  for tri in me.loop_triangles:
   col=palette[tri.material_index]
   for v in tri.vertices:
    xyz=me.vertices[v].co if name=='chair' else ev.matrix_world @ me.vertices[v].co
    data.extend(struct.pack('<hhhBBB',*(round(x*scale) for x in xyz),*col))
  ev.to_mesh_clear()
 print(name,len(data)//27)
 (root/(name+'.bin')).write_bytes(gzip.compress(data,compresslevel=6,mtime=0))
export('exterior',[o for o in s.objects if o.users_collection[0].name[:2]=='05' and o.type=='MESH'],280)
export('open',[o for o in s.objects if o.users_collection[0].name[:2] in ['01','02'] and o.type in ['MESH','FONT']],280)
export('bowl',[o for o in s.objects if o.users_collection[0].name[:2] in ['01','02','04'] and o.type in ['MESH','FONT']],280)
export('chair',[o for o in s.objects if o.name.startswith('Seat 01') or o.name=='Pedestal'],10000)
items=json.load(open('data/seats.json'))
blocks={}
for q in items:
 b=str(q['block'])
 blocks.setdefault(b,[]).append([q['row'],q['seat'],*[round(x,4) for x in q['position']],round(q['yaw'],5),int(q['available'])])
(root/'seats.json').write_text(json.dumps(blocks,separators=(',',':')))
(Path('website/lib')/'inventory.json').write_text(json.dumps({k:[i[0]*1000+i[1] for i in v if i[-1]] for k,v in blocks.items()},separators=(',',':')))
