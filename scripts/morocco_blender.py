"""Run with blender -b --factory-startup -P scripts/morocco_blender.py.
Optional: VENUES=hassan-ii,rabat SCALE=50 SPP=4. Uses the same metres as the browser.
"""
import gzip, struct, json, os, math, subprocess, shutil
from pathlib import Path
import bpy as B
from mathutils import Vector

ROOT=Path(__file__).resolve().parents[1]
WEB=ROOT/'website/public'
( ROOT/'renders/venues' ).mkdir(parents=True,exist_ok=True)
( ROOT/'assets/venues' ).mkdir(parents=True,exist_ok=True)

def material(col):
    key=col.hex()
    if key in B.data.materials: return B.data.materials[key]
    mat=B.data.materials.new(key)
    mat.use_nodes=True
    p=mat.node_tree.nodes.get('Principled BSDF').inputs
    rgba=tuple((v/255)**2.2 for v in col)+(1,)
    mat.diffuse_color=rgba
    p['Base Color'].default_value=rgba
    p['Roughness'].default_value=.42
    if key in ('356e3d','407b43','777a82','d5d6d6','a5a29e','afaba2'):
        p['Roughness'].default_value=.84
        nodes=mat.node_tree.nodes
        tex=nodes.new('ShaderNodeTexNoise'); tex.location=(-850,-180)
        tex.inputs['Scale'].default_value=6
        coords=nodes.new('ShaderNodeTexCoord'); coords.location=(-1100,-180)
        bump=nodes.new('ShaderNodeBump'); bump.location=(-490,-180)
        bump.inputs['Strength'].default_value=.25
        bump.inputs['Distance'].default_value=.018
        link=mat.node_tree.links.new
        link(coords.outputs['Object'],tex.inputs['Vector'])
        link(tex.outputs['Fac'],bump.inputs['Height'])
        link(bump.outputs['Normal'],p['Normal'])
    if key in ('30485d','32495a','2d4155','44596b','394f60'):
        p['Metallic'].default_value=.54
        p['Roughness'].default_value=.18
    if key in ('fff2cc','ffdd91','eaf7ff','1ada84','ed2a41','ff7bae'):
        p['Emission Color'].default_value=rgba
        p['Emission Strength'].default_value=3 if key not in ('1ada84','ed2a41') else 1.7
    if key in ('d1d8dc','a4b2ba','9ba7b4','576175','414c61'): p['Metallic'].default_value=.38
    return mat

def mesh(name,file,scale=100,color=None,replace=None):
    data=gzip.decompress(file.read_bytes())
    mesh=B.data.meshes.new(name)
    vertices=[]; slots={}; ids=[]
    for x,y,z,r,g,b in struct.iter_unpack('<hhhBBB',data):
        if len(vertices)%3==0:
            rgb=bytes([r,g,b])
            if color and (not replace or rgb==replace): rgb=color
            ids.append(slots.setdefault(rgb,len(slots)))
        vertices.append((x/scale,y/scale,z/scale))
    mesh.from_pydata(vertices,[],[(i,i+1,i+2) for i in range(0,len(vertices),3)])
    for c in slots: mesh.materials.append(material(c))
    mesh.polygons.foreach_set('material_index',ids)
    mesh.update()
    ob=B.data.objects.new(name,mesh)
    scene.collection.objects.link(ob)
    return ob

def chairs(kind,color,points):
    file=WEB/'venues/tangier-chair.bin'
    source=mesh('Chair '+kind,file,10000,bytes.fromhex(color[1:]),bytes.fromhex('2454aa'))
    source.hide_render=True
    source.hide_set(True)
    data=B.data.meshes.new(kind)
    data.from_pydata([pt[:3] for pt in points],[],[])
    for i,key in enumerate(['yaw','block','row','seat']):
        attribute=data.attributes.new(key,'FLOAT' if key=='yaw' else 'INT','POINT')
        attribute.data.foreach_set('value',[pt[3+i] for pt in points])
    ob=B.data.objects.new(kind+' • '+str(len(points)),data)
    scene.collection.objects.link(ob)
    g=B.data.node_groups.new(kind,'GeometryNodeTree')
    g.interface.new_socket(name='Geometry',in_out='INPUT',socket_type='NodeSocketGeometry')
    g.interface.new_socket(name='Geometry',in_out='OUTPUT',socket_type='NodeSocketGeometry')
    def node(t,x,y):
        n=g.nodes.new(t); n.location=(x,y); return n
    a=node('NodeGroupInput',-540,300); out=node('NodeGroupOutput',270,300)
    inst=node('GeometryNodeInstanceOnPoints',40,300)
    chair=node('GeometryNodeObjectInfo',-260,120); chair.inputs['Object'].default_value=source
    attr=node('GeometryNodeInputNamedAttribute',-550,-160);attr.data_type='FLOAT';attr.inputs['Name'].default_value='yaw'
    rot=node('ShaderNodeCombineXYZ',-230,-180)
    link=g.links.new
    link(a.outputs[0],inst.inputs['Points']);link(chair.outputs['Geometry'],inst.inputs['Instance'])
    link(attr.outputs['Attribute'],rot.inputs['Z']); link(rot.outputs[0],inst.inputs['Rotation'])
    link(inst.outputs[0],out.inputs[0])
    ob.modifiers.new('Seat instancing','NODES').node_group=g

def populate(meta):
    palette=meta.get('upholstery',[meta['primary'],meta['secondary']])
    pts=[[] for _ in palette]
    for s in json.loads((WEB/'venues'/(meta['id']+'-layout.json')).read_text()):
        a,b,c,d=[Vector(p) for p in s['corners']]
        for k,n in enumerate(s['counts']):
            t=(k+.5)/len(s['counts']); u=a.lerp(c,t);v=b.lerp(d,t); delta=v-u
            yaw=math.atan2(-delta.y,-delta.x)
            step=(delta.length-1.65)/n
            for j in range(n):
                x,y=u.lerp(v,(.825+(j+.5)*step)/delta.length)
                # Same deterministic upholstery mask as website/lib/venues.ts.
                r,num,block=k+1,j+1,s['block']
                seed=(num*991+r*751+block*173)%1009
                noise=seed*seed%101
                band=abs((r+abs(block%8-4)*2)%24-12)
                accent=int(noise < [5,8,18,0,13,6][meta['design']-5]+max(0,4-band)*14)
                if 'finishes' in s: accent=int(s['finishes'][k][j])
                pts[accent].append((x,y,s['z']+s['rise']*k,yaw,s['block'],k+1,j+1))
    assert sum(map(len,pts))==meta['capacity']
    for k,color in enumerate(palette): chairs(['primary','secondary','club','press'][k],color,pts[k])

def render(meta):
    global scene
    B.ops.wm.read_factory_settings(use_empty=True)
    B.context.preferences.filepaths.save_version=0
    scene=B.context.scene
    slug=meta['id']; i=meta['design']-5
    for part in ['district','bowl','shell','roof']:
        mesh(part,WEB/'venues'/(slug+'-'+part+'.bin'))
    # Keep the working district in the web asset compact and extend the aerial background here.
    import random
    rng=random.Random(i+2030)
    B.ops.mesh.primitive_plane_add(size=6000,location=(0,0,-.56))
    land=B.context.object
    land.name='Landscape'
    land.data.materials.append(material(bytes.fromhex(['425c3c','637463','af895b','343d4d','ab7951','a79678'][i])))
    vertices=[]; faces=[]; slots=[]
    def building(x,y,sx,sy,height,col):
        j=len(vertices)
        vertices.extend((x+dx*sx,y+dy*sy,z) for z in (-.44,height) for dx,dy in ((-1,-1),(1,-1),(1,1),(-1,1)))
        for k in range(4):
            l=(k+1)%4
            faces.append((j+k,j+l,j+l+4,j+k+4));slots.append(col)
        faces.append(tuple(j+t for t in (4,5,6,7)));slots.append((col+1)%5 if col<5 else col)
    # Small irregular crowns instead of cuboid stand-ins in the camera
    # frustum. Each crown is a single mesh island with a sunlit cap.
    def tree(x,y,h):
        j=len(vertices)
        radius=h*rng.uniform(.31,.52)
        shade=rng.randrange(5,8)
        for layer in range(2):
            for k in range(6):
                a=(k+.3*layer)*math.pi/3
                r=radius*rng.uniform(.68,1.15)*(1-.39*layer)
                vertices.append((x+r*math.cos(a),y+r*math.sin(a),h*(.48+.35*layer+rng.uniform(-.12,.08))))
        vertices.extend([(x,y,h),(x,y,-.3)])
        for k in range(6):
            a=j+k;b=j+(k+1)%6
            faces.extend([(a,b,b+6,a+6),(a+6,b+6,j+12),(b,a,j+13)])
            slots.extend([shade,shade,6])
    for x in range(-28,29):
        for y in range(-28,29):
            if max(abs(x),abs(y))<11 or rng.random()<.14: continue
            xx=x*30+rng.uniform(-3,3);yy=y*30+rng.uniform(-3,3)
            if i==0 or rng.random()<.32:
                for k in range(3):tree(xx+rng.uniform(-11,11),yy+rng.uniform(-11,11),rng.uniform(5,15))
            else:
                ht=rng.uniform(4,24)
                building(xx,yy,rng.uniform(6,12),rng.uniform(5,11),ht,rng.randint(0,4))
                building(xx,yy,4,3,ht+2,1)
    a=meta['extent']-7+[65,20,31,19,41,15][i]
    b=a-[21,21,30,25,36,36][i]
    power=[4.2,3.4,8,2.36,2.25,2.55][i]
    for _ in range(245 if i==0 else 155):
        x,y=rng.uniform(-310,310),rng.uniform(-310,310)
        if (abs(x)/(a+49))**power+(abs(y)/(b+49))**power<1: continue
        for k in range(12):
            tree(x+rng.uniform(-10,10),y+rng.uniform(-10,10),rng.uniform(5,13))
    # Low ridges behind the site fall into warmer atmospheric haze.
    for n in range(3):
        for k in range(256):
            angle=k*math.tau/256
            radius=930+340*n
            height=(68+n*58+26*math.sin(8*angle+n)+16*math.cos(27*angle)+rng.uniform(-7,7))
            if i==0:
                # The lower Hassan II camera sees beyond the tree line.
                # Use shallow, overlapping foothills so the horizon stays open.
                radius=1050+280*n
                height=16+n*7+11*math.sin(11*angle+n)+3*math.cos(41*angle)
            j=len(vertices)
            for d,z in [(radius-(340 if i==0 else 150),-.9 if i==0 else 0),(radius,height)]:
                vertices.append((math.cos(angle)*d,math.sin(angle)*d,z))
            if k:
                faces.append((j-2,j-1,j+1,j));slots.append(8+n)
    buildings=B.data.meshes.new('Outskirts')
    buildings.from_pydata(vertices,[],faces)
    for tone in ('b8aca0','eee6d8','bc967f','cfc1af','dbc2a5','435222','172d1e','314627','7b848a','a0998d','c7b59e'):
        buildings.materials.append(material(bytes.fromhex(tone)))
    buildings.polygons.foreach_set('material_index',slots)
    if i==0:
        for polygon in buildings.polygons:
            if polygon.material_index>=5: polygon.use_smooth=True
    scene.collection.objects.link(B.data.objects.new('Outskirts',buildings))
    populate(meta)
    scene.world=B.data.worlds.new("Tangier daylight" if i==3 else "Dusk")
    scene.world.use_nodes=True
    sky=scene.world.node_tree.nodes['Background'].inputs[0]
    # Gradient on the actual sky dome, with separate camera and diffuse energy.
    world=scene.world.node_tree
    tex=world.nodes.new('ShaderNodeTexCoord')
    separate=world.nodes.new('ShaderNodeSeparateXYZ')
    ramp=world.nodes.new('ShaderNodeValToRGB')
    tex.location=(-940,80); separate.location=(-730,80); ramp.location=(-520,80)
    ramp.color_ramp.elements[0].color=(1.32,1.14,.91,1) if i!=3 else (1.16,1.3,1.5,1)
    ramp.color_ramp.elements[1].position=.5
    ramp.color_ramp.elements[1].color=(.15,.35,.7,1)
    world.links.new(tex.outputs['Generated'],separate.inputs[0])
    world.links.new(separate.outputs['Z'],ramp.inputs[0])
    world.links.new(ramp.outputs[0],sky)
    world.nodes['Background'].inputs[1].default_value=.43
    scene.view_settings.look='AgX - Medium High Contrast'
    sun=B.data.lights.new('Atlas sun','SUN')
    sun.color=(1,.74,.48) if i!=3 else (1,.925,.79)
    sun.energy=5.4 if i!=3 else 4.4
    sun.angle=.055
    lamp=B.data.objects.new('Atlas sun',sun);scene.collection.objects.link(lamp)
    lamp.rotation_euler=(.37,-.81,.11) if i==3 else (.32,-1.07,.43)
    for j in range(12):
        u=j*math.pi/6
        l=B.data.lights.new('Floodlights','POINT'); l.energy=4500 if i!=3 else 0
        l.color=(.76,.88,1)
        l.shadow_soft_size=4
        obj=B.data.objects.new('Lighting',l);scene.collection.objects.link(obj)
        obj.location=(60*math.cos(u),39*math.sin(u),35)
    cam=B.data.objects.new('Venue overview',B.data.cameras.new('Aerial'));scene.collection.objects.link(cam)
    scene.camera=cam
    yaw=math.radians([26,-30,28,12,22,-17][i]); elev=math.radians([18,35,38,34,45,41][i])
    center=Vector((0,0,[22,20,8,19,5,6][i]))
    cam.location=center+Vector((math.sin(yaw)*math.cos(elev),-math.cos(yaw)*math.cos(elev),math.sin(elev)))*meta['extent']*[4.45,3.85,3.96,3.4,4.05,3.68][i]
    cam.rotation_euler=(center-cam.location).to_track_quat('-Z','Y').to_euler()
    cam.data.lens=40;cam.data.clip_end=4800
    # A small amount of air perspective pulls distant geometry off the rim.
    for index,mat in enumerate(buildings.materials):
        nodes=mat.node_tree.nodes
        camera=nodes.new('ShaderNodeCameraData'); camera.location=(-780,-190)
        falloff=nodes.new('ShaderNodeMapRange'); falloff.location=(-525,-190)
        falloff.inputs['From Min'].default_value=meta['extent']*4.5
        falloff.inputs['From Max'].default_value=meta['extent']*9.2
        falloff.inputs['To Max'].default_value=.27 if index>=8 else .085
        properties=nodes['Principled BSDF'].inputs
        properties['Emission Color'].default_value=(.61,.77,.94,1)
        mat.node_tree.links.new(camera.outputs['View Distance'],falloff.inputs[0])
        mat.node_tree.links.new(falloff.outputs[0],properties['Emission Strength'])
    if i==0:
        mat=land.data.materials[0]
        nodes=mat.node_tree.nodes
        cam_depth=nodes.new('ShaderNodeCameraData')
        falloff=nodes.new('ShaderNodeMapRange')
        falloff.inputs['From Min'].default_value=810
        falloff.inputs['From Max'].default_value=2200
        falloff.inputs['To Max'].default_value=.51
        surface=nodes['Principled BSDF'].inputs
        surface['Emission Color'].default_value=(.75,.8,.9,1)
        mat.node_tree.links.new(cam_depth.outputs['View Distance'],falloff.inputs[0])
        mat.node_tree.links.new(falloff.outputs[0],surface['Emission Strength'])
    scene.render.engine='CYCLES'
    scene.cycles.samples=int(os.getenv('SPP','5'));scene.cycles.max_bounces=2;scene.cycles.use_denoising=True
    prefs=B.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type='METAL';prefs.refresh_devices()
        for dev in prefs.devices:dev.use=dev.type=='METAL'
        if any(d.use for d in prefs.devices):scene.cycles.device='GPU'
    except TypeError: pass
    scene.render.resolution_x=1600; scene.render.resolution_y=900
    scene.render.resolution_percentage=int(os.getenv('SCALE','100'))
    scene.render.image_settings.file_format='PNG';scene.render.image_settings.color_mode='RGB'
    file=ROOT/'renders/venues'/(slug+'.png')
    scene.render.filepath=str(file)
    B.ops.wm.save_as_mainfile(filepath=str(ROOT/'assets/venues'/(slug+'.blend')),compress=True)
    B.ops.render.render(write_still=True)
    subprocess.run([shutil.which('cwebp') or '/opt/homebrew/bin/cwebp','-quiet','-q',('78' if i==0 else '88'),str(file),'-o',str(WEB/'venues'/(slug+'.webp'))],check=True)
    print("READY",slug,flush=True)

for meta in json.loads((ROOT/'website/lib/morocco.json').read_text()):
    if not os.getenv('VENUES') or meta['id'] in os.environ['VENUES'].split(','): render(meta)
