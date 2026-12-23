"""Build the six illustrative Moroccan venues. Coordinates in metres, Z up.
Outputs deterministic compressed triangle meshes and compact seat-row descriptors.
"""
from pathlib import Path
import bisect, gzip, json, math, random, struct, sys
from math import pi, cos, sin, atan2, hypot, dist, tau

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "website/public/venues"
# design index, id, name, city, demo capacity, section prefix, colours,
# front half axes, superellipse power, (tier index, rows, sections), zone premiums
DESIGNS = [
 (5,'hassan-ii','Grand Stade Hassan II','Benslimane',115000,'H','bd263c f2e7cf f7bc69',65,44,4.2,[(0,35,32),(1,18,48),(2,43,64)],[0,40,105,205]),
 (6,'rabat','Prince Moulay Abdellah','Rabat',69500,'R','da1436 f8f5e9 91eada',64,43,3.4,[(0,29,32),(1,10,36),(2,30,48)],[0,35,90,175]),
 (7,'marrakech','Grand Stade de Marrakech','Marrakech',41245,'M','1571ac 8dd4db ffab63',76,46,8,[(0,19,32),(2,22,40)],[0,20,60,110]),
 (8,'tangier','Ibn Batouta Stadium','Tangier',75600,'T','1261a2 c6c9cc 83c7fc',70,45,2.36,[(0,31,32),(1,12,40),(2,32,52)],[0,30,85,165]),
 (9,'agadir','Grand Stade d’Agadir','Agadir',41144,'A','329273 b5dec4 e77644',89,53,2.25,[(0,17,36),(2,23,44)],[0,25,55,105]),
 (10,'fes','Complexe Sportif de Fès','Fès',35468,'F','d81d39 f4f4eb 6ad6ee',87,51,2.55,[(0,16,32),(2,20,40)],[0,15,50,95]),
]

def mix(a,b,t):
    return tuple(x+(y-x)*t for x,y in zip(a,b))

def perimeter(a,b,p,n):
    """Equal arc length points around a Lamé curve, starting at the east end."""
    points=[]; arc=[0.]
    for j in range(1537):
        u=tau*j/1536
        r=(abs(cos(u))**p+abs(sin(u))**p)**(-1/p)
        pt=(a*r*cos(u),b*r*sin(u))
        if points: arc.append(arc[-1]+dist(pt,points[-1]))
        points.append(pt)
    def pick(d):
        i=bisect.bisect_left(arc,d,1)
        return mix(points[i-1],points[i],(d-arc[i-1])/(arc[i]-arc[i-1]))
    return [pick(arc[-1]*i/n) for i in range(n)]

# The allocation uses the original curves to keep all ticket numbers, gates
# and prices stable. Ease the front rows away from regulation pitch corners,
# tapering back to the original upper envelope before the roof supports.
FRONT_POWER = {5:4.6, 6:5.15, 8:3.58}

def layout(spec):
    design,slug,name,city,capacity,prefix,colors,a,b,p,tiers,prices=spec
    d,z=0,1.65
    slots=[]; sections=[]; counts={}
    for level,rows,n in tiers:
        rise=[.405,.485,.565][level]
        start=perimeter(a+d,b+d,p,n)
        stop=perimeter(a+d+.84*rows,b+d+.84*rows,p,n)
        front, rear = start, stop
        if design in FRONT_POWER and level == 0:
            front = perimeter(a+1, b+1, FRONT_POWER[design], n)
            rear = [shift(v, tuple(.28*(x-y) for x,y in zip(w,u)))
                    for u,v,w in zip(start,stop,front)]
        for j in range(n):
            k=(j+1)%n
            block=design*1000+100*level+j+1
            x,y=mix(start[j],start[k],.5)
            side=round(atan2(y,x)*4/pi+4)%8
            zone=3 if abs(x)<25 and level!=2 else 2 if abs(x)<51 else 1 if level!=2 else 0
            if level==1: zone=min(3,zone+1)
            item=dict(block=block,level=level,zone=zone,side=side,gate=prefix+str(level+1)+'-'+str(j+1).zfill(2),
                      rise=rise,z=round(z,3),corners=[[round(v,5) for v in pt] for pt in [front[j],front[k],rear[j],rear[k]]],counts=[])
            sections.append(item)
            for row in range(rows):
                t=(row+.5)/rows
                width=dist(mix(start[j],stop[j],t),mix(start[k],stop[k],t))-1.65
                slots.append((width,item))
        d+=.84*rows+4.6
        z+=rise*(rows-1)+4.35
    pitch=sum(w for w,_ in slots)/capacity
    base=[int(w/pitch) for w,_ in slots]
    order=sorted(range(len(base)),key=lambda i: (slots[i][0]/pitch-base[i], (i*713)%109),reverse=True)
    for i in order[:capacity-sum(base)]: base[i]+=1
    for (_,item),count in zip(slots,base): item["counts"].append(count)
    assert sum(base)==capacity and max(base)<1000
    print(slug,capacity,'width',round(pitch,3),'seats/row',min(base),max(base),'extent',a+d,b+d,'rim',round(z-4.35,2),flush=True)
    primary,secondary,trim=('#'+h for h in colors.split())
    info=dict(design=design,id=slug,name=name,city=city,capacity=capacity,primary=primary,secondary=secondary,
              trim=trim,prefix=prefix,prices=prices,tiers=len(tiers),sections=len(sections),
              extent=round(a+d+7,2),zoneCounts=[sum(sum(q['counts']) for q in sections if q['zone']==i) for i in range(4)],
              accessRow=next(rows for level,rows,_ in tiers if level==0))
    return info,sections,(a+d,b+d,z-4.35)

class Mesh:
    def __init__(self,scale=100):
        self.scale=scale
        self.data=bytearray()
        self.pack=struct.Struct("<hhhBBB").pack
    def face(self,col,*points):
        rgb=bytes.fromhex(col)
        v=[self.pack(*(round(x*self.scale) for x in pt),*rgb) for pt in points]
        for i in range(1,len(v)-1): self.data.extend(v[0]+v[i]+v[i+1])
    def save(self,name):
        (WEB/(name+'.bin')).write_bytes(gzip.compress(self.data,compresslevel=6,mtime=0))
    def box(self,col,x,y,z,w,d,h,angle=0):
        c,s=cos(angle),sin(angle)
        q=[(x+u*c-v*s,y+u*s+v*c,z+l*h/2) for l in (-1,1)
           for u,v in [(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]]
        self.face(col,*q[4:])
        self.face(col,*q[:4][::-1])
        for i in range(4):
            j=(i+1)%4
            self.face(col,q[i],q[j],q[j+4],q[i+4])
    def beam(self,col,a,b,width,depth=None):
        x,y,z=a; dx,dy,dz=[v-u for u,v in zip(a,b)]
        if hypot(dx,dy)<.001:
            self.box(col,x,y,z+dz/2,width,depth or width,abs(dz))
            return
        ang=atan2(dy,dx); tilt=atan2(dz,hypot(dx,dy)); h=(depth or width)/2
        path=[]
        for u,v in [(-1,-1),(1,-1),(1,1),(-1,1)]:
            path.append((-sin(ang)*width*u/2-cos(ang)*sin(tilt)*h*v,
                         cos(ang)*width*u/2-sin(ang)*sin(tilt)*h*v,cos(tilt)*h*v))
        for i,o in enumerate(path):
            k=path[i-1]
            self.face(col,shift(a,o),shift(b,o),shift(b,k),shift(a,k))
    def band(self,col,a,b):
        for j in range(len(a)):
            self.face(col if isinstance(col,str) else col(j),a[j-1],a[j],b[j],b[j-1])

def shift(pt,offset):
    return tuple(a+b for a,b in zip(pt,offset))

def up(pt,z):
    return (*pt[:2],z)

def ring(a,b,p,n,z):
    return [up(pt,z(i/n) if callable(z) else z) for i,pt in enumerate(perimeter(a,b,p,n))]

# Tangier • open bowl from the OMSI seating tour. One colour index per real
# position, including the lettering. The booking layout stays independent.
def tanger_letter(letter,x,y):
    if not (0<=x<=1 and 0<=y<=1): return False
    if letter=='T': return y<.2 or abs(x-.5)<.13
    if letter=='A':
        return abs(abs(x-.5)-.38*y)<.13 or (.56<y<.73 and .2<x<.8)
    if letter=='N': return x<.22 or x>.78 or abs(.82*y+.09-x)<.145
    if letter=='E': return x<.22 or y<.19 or y>.81 or (.4<y<.59 and x<.83)
    if letter=='G':
        corner=abs(x-.5)+abs(y-.5)<.83
        return corner and (x<.23 or y<.19 or y>.81 or
                           (x>.77 and (y<.34 or y>.46)) or (x>.51 and .45<y<.62))
    # R with a chamfered shoulder and a diagonal leg.
    return (x<.22 or (y<.59 and x+abs(y-.295)<1.14 and
            (y<.18 or y>.41 or x>.76)) or (y>.52 and abs(x-.79*y-.1)<.14))

def tangier_seating(meta,sections):
    meta['upholstery']=[meta['primary'],meta['secondary'],'#202b40','#8595a9']
    def finish(block,level,row,t,rnd):
        if 8211<=block<=8216:
            # Six central north banks, read left to right from the press stand.
            return int(tanger_letter('TANGER'[8216-block],(1-t-.026)/.948,(30.5-row)/28))
        if 8238<=block<=8241 or 8130<=block<=8131:
            return 2 if row<7 else 3
        if 8023<=block<=8026: return 2
        if level==0 and row<=7: return 0
        if level==0: silver=.98-.8*((row-8)/23)**1.4
        if level==1: silver=.18+.68*(row/12)**1.9
        if level==2: silver=.09+.88*(row/32)**1.3
        return int(rnd<silver)
    for s in sections:
        rng=random.Random(s['block'])
        s['finishes']=[''.join(str(finish(s['block'],s['level'],k+1,(i+.5)/n,rng.random()))
                        for i in range(n)) for k,n in enumerate(s['counts'])]

def moulded_chair():
    """Curved wraparound seat and rolled lip, with a steel support and two fasteners."""
    m=Mesh(scale=10000)
    col='2454aa'  # Slot replaced by the per-instance upholstery tone.
    shape=[(-.246,.422,.191),(-.239,.45,.216),(-.194,.464,.23),(-.07,.438,.231),
           (.058,.429,.227),(.115,.453,.221),(.144,.492,.22),(.151,.556,.22),
           (.155,.651,.217),(.173,.762,.214),(.212,.862,.219),(.22,.91,.216),
           (.222,.933,.196),(.224,.94,.162)]
    def point(i,j,back):
        y,z,width=shape[i]
        u=j/5
        f=min(1,max(0,(i-4)/3))
        bow=(.034+.014*f)*u*u
        return (u*width,y+f*(back*.033-bow),z+(1-f)*(bow-back*.033)-.009*f*u**4)
    for i in range(1,len(shape)):
        for j in range(-5,5):
            for back in (0,1):
                pts=[point(v,k,back) for v,k in [(i-1,j),(i-1,j+1),(i,j+1),(i,j)]]
                m.face(col,*(pts[::-1] if back else pts))
        for side in (-5,5):
            m.face(col,point(i-1,side,0),point(i,side,0),point(i,side,1),point(i-1,side,1))
    for i in [0,-1]:
        for j in range(-5,5):
            m.face(col,point(i,j,0),point(i,j+1,0),point(i,j+1,1),point(i,j,1))
    # Sloped folded-steel pedestal, flanges and a pair of cup supports.
    m.box('495463',0,.041,.016,.184,.255,.032)
    m.beam('384454',(0,.08,.031),(0,-.01,.372),.073,.094)
    m.box('495565',0,-.01,.366,.335,.092,.044)
    for side in (-1,1):
        m.box('354255',.135*side,-.01,.393,.042,.26,.038)
        m.box('93a0ad',.064*side,-.048,.036,.022,.022,.01)
        m.box('394252',.114*side,.174,.722,.033,.018,.033)
        m.box('adb6be',.114*side,.185,.722,.018,.008,.018)
    # Small moulded drainage recess where the seat rolls into the backrest.
    m.box('222735',0,.08,.443,.074,.015,.005)
    return m

def technical_areas(m):
    for sign in (-1,1):
        # Technical areas and two team benches with a swept blue hood.
        x=sign*13
        for j in range(23):
            m.box('ffffff',x-8.25+j*.75,-35.45,.016,.44,.105,.025)
        for side in (-1,1):
            for j in range(6):
                m.box('ffffff',x+side*8.25,-36-j*.74,.016,.105,.43,.025)
        # Dugouts sunk below pitch grade for the sightline from row one.
        m.box('b9c4cc',x,-40.85,.034,16,2.35,.066)
        profile=[(-41.8,.06),(-41.8,.61),(-41.56,1.07),(-41,1.38),(-39.7,1.41)]
        for j,((y,z),(v,w)) in enumerate(zip(profile,profile[1:])):
            m.face('153f77' if j<2 else '2060a0',(x-8,y,z),(x+8,y,z),(x+8,v,w),(x-8,v,w))
            for k in range(-4,5): m.beam('d1d8dc',(x+k*2,y,z),(x+k*2,v,w),.065)
        m.box('e6ebed',x,-39.7,1.36,16,.08,.14)
        m.box('102345',x,-40.8,.136,15.6,.5,.145)
        for k in range(22):
            px=x+(k-10.5)*.706
            m.box('3076b3',px,-40.68,.237,.63,.56,.14)
            m.box('174585',px,-40.96,.57,.63,.16,.66)

def tangier_gallery(m,bank):
    a,b,c,d=bank['corners']
    h=bank['z']
    def front(t,z,offset=0):
        u,v=mix(a,b,t),mix(c,d,t)
        return up(mix(u,v,-offset/dist(u,v)),h+z)
    def panel(col,l,r,z1,z2,off):
        m.face(col,front(l,z1,off),front(r,z1,off),front(r,z2,off),front(l,z2,off))
    if not bank['level']:
        panel('ece9e3',0,1,-1.65,0,.05)
        panel('183551',0,1,-1.65,-1.38,.08)
        # White first balcony nosing above the solid blue supporters' rows.
        lip=h+bank['rise']*7
        u,v=up(mix(a,c,7/31),lip),up(mix(b,d,7/31),lip)
        m.beam('f2efea',u,v,.21,.21)
        m.beam('384b63',up(u,lip-.208),up(v,lip-.208),.13,.2)
        for t in (.08,.92):
            m.beam('f8fafb',mix(u,v,t),up(mix(u,v,t),lip+.65),.062)
        m.beam('a7b4bc',up(mix(u,v,.08),lip+.65),up(mix(u,v,.92),lip+.65),.05)
        return
    if bank['level']==2:
        # A pale horizontal break at the mid-tier landing.
        lip=h+16*bank['rise']
        u,v=up(mix(a,c,.5),lip),up(mix(b,d,.5),lip)
        m.beam('eeefed',mix(u,v,.05),mix(u,v,.95),.1,.19)
        # Flank the mid-flight landings without placing anything in the aisle.
        def stair(r,side,height):
            t=r/len(bank['counts'])
            u,v=mix(a,c,t),mix(b,d,t)
            return up(mix(u,v,side*.725/dist(u,v)),h+bank['rise']*r+height)
        for side in (-1,1):
            m.beam('f3f3ef',stair(13,side,.13),stair(18,side,.13),.13,.38)
            m.beam('c0ced6',stair(13,side,.88),stair(18,side,.88),.068)
            for r in (13,15.5,18): m.beam('e3e5e5',stair(r,side,.2),stair(r,side,.89),.075)
    # Recessed glazed concourse, dark entry bay, slab edge and LED support.
    panel('172539',0,1,-4.35,-.03,.018)
    for j in range(1,9):
        l,r=j/9,(j+1)/9
        panel('345168' if j%3 else '2b445a',l,r,-4.17,-1.54,.04)
        panel('536f85',l,r,-2.75,-2.56,.05)
        panel('90a1ae',l,l+.005,-4.28,-1.48,.067)
    panel('101c2b',0,1/9,-4.32,-1.86,.044)
    panel('e4e5df',.109,.138,-4.35,-1.3,.09)
    panel('939eac',0,1,-1.54,-1.24,.075)
    panel('cb2539' if bank['block']%4 else 'edece8',0,1,-1.23,-.04,.085)
    m.beam('f7f6f2',front(0,0,.1),front(1,0,.1),.17,.12)

def tangier_architecture(shell,roof,a,b,z,p):
    # Open ends. The two-storey loggias sit behind the upper gallery, so
    # the entire bowl remains accessible from overhead.
    n=208
    base=ring(a,b,p,n,z)
    def point(i,d,h):
        x,y,_=base[i%n]
        return (x*(1+d/a),y*(1+d/b),z+h)
    def wall(i,color,d,l,h,end=None):
        e=d if end is None else end
        roof.face(color,point(i,d,l),point(i+1,d,l),point(i+1,e,h),point(i,e,h))
    for i,(x,y,_) in enumerate(base):
        wall(i,'e4e5e2',-.7,-1,1.28)
        wall(i,'f9f9f5',-.95,1.28,1.28,.35)
        if abs(i+.5-(52 if y>0 else 156))>26: continue
        press=y<0 and abs(i+.5-156)<5
        for level in range(2):
            floor=level*5.05
            depth=-.68 if press else (1.7 if level else 3.8)
            wall(i,'94a7b9',depth,floor,floor+4.97)
            for low,high,tint in [(1.11,2.42,'4d6a88'),(2.42,3.67,'7691ae'),(3.67,4.76,'405975')]:
                wall(i,tint,depth-.05,floor+low,floor+high)
            for t in (0,.5):
                s=mix(point(i,depth-.09,floor+.9),point(i+1,depth-.09,floor+.9),t)
                roof.beam('cbd2d6',s,up(s,z+floor+4.85),.095)
            if i%3==0 or i%104==26:
                roof.beam('ecebe8',point(i,-.6,floor),point(i,-.6,floor+5),.6,1.1)
            if press:
                wall(i,'c8c8c4',-1.75,floor,floor+1.53)
                wall(i,'7085a0',-1.77,floor+1.53,floor+4.24)
                wall(i,'e0ded9',-1.75,floor+4.24,floor+5.18)
                roof.beam('a1afbf',point(i,-1.82,floor+1.5),point(i,-1.82,floor+4.24),.1)
            wall(i,'e1e1dd',-.98,floor+.03,floor+.99)
            wall(i,'929fa9',-.99,floor+1,floor+1,depth)
            wall(i,'b7bfc4',-1.6,floor+4.63,floor+4.63,7)
            wall(i,'f8f6ef',-1.6,floor+4.63,floor+5.18)
            wall(i,'e4e8eb',-1.6,floor+5.18,floor+5.18,7)
            wall(i,'496881',7,floor,floor+4.61)
            wall(i,'7290a8',7.04,floor+1.19,floor+2.34)
            roof.beam('d7dfe4',point(i,7.08,floor),point(i,7.08,floor+5.15),.15)
            wall(i,'e2e5e8',7,floor+4.61,floor+5.18)
            if i%104 in (26,77):
                side=i if i%104==26 else i+1
                roof.face('e3e4df',*[point(side,d,floor+h) for d,h in [(-1,0),(7,0),(7,5),(-1,5)]])
    # Ribbed exterior and shaded horizontal window bands.
    for k in range(5):
        h=(k+1)*z/5
        shell.band('58738c',ring(a+2,b+2,p,n,h-5),ring(a+2,b+2,p,n,h))
        shell.band('f3f1eb',ring(a+3,b+3,p,n,h-1.78),ring(a+3,b+3,p,n,h))
        shell.band('cdd5d9',ring(a+.4,b+.4,p,n,h),ring(a+3,b+3,p,n,h))
    for i in range(n):
        shell.beam('dae1e5',point(i,4.3,-z),point(i,3.3,0),.48,.7)

def tube(m,color,start,end,radius,steps=12):
    # Circular goal frames and vertical support stanchions.
    x,y,z=start
    vertical=start[2]!=end[2]
    def section(pt):
        return [shift(pt,(radius*cos(tau*i/steps),
                         radius*sin(tau*i/steps) if vertical else 0,
                         0 if vertical else radius*sin(tau*i/steps))) for i in range(steps)]
    lo,hi=section(start),section(end)
    m.band(color,lo,hi)
    m.face(color,*hi)
    m.face(color,*reversed(lo))

def turf_strip(poly, x, side):
    # Clip a flat polygon against a mowing stripe. No buried rectangular slab.
    out=[]
    for i,v in enumerate(poly):
        u=poly[i-1]
        if (u[0]-x)*(v[0]-x)<0: out.append(mix(u,v,(x-u[0])/(v[0]-u[0])))
        if (v[0]-x)*side>=0: out.append(v)
    return out

def pitch(mesh,design,a,b,p,sections):
    box=mesh.box; beam=mesh.beam
    paint='f4f6f2'
    track={7:'a34e49',9:'b45442',10:'50add3'}.get(design)
    front=[item for item in sections if item['level']==0]
    boundary=[up(item['corners'][0],-.06) for item in front]
    for i,v in enumerate(boundary): mesh.face('313b40',(0,0,-.06),boundary[i-1],v)
    # Base, inset edge and steel cap behind the moving LED modules.
    edge=[]
    for item in front:
        u,_,v,_=item['corners']
        edge.append(up(mix(u,v,-.92/dist(u,v)),0))
    for i,c in enumerate(edge):
        d=edge[i-1]
        beam('202733',up(c,.51),up(d,.51),.16,1.02)
        beam('7b8895',up(c,1.03),up(d,1.03),.17,.04)
        for j in range(4):
            foot=mix(c,d,j/4)
            beam('303947',up(foot,.03),up(mix(foot,mix(boundary[i],boundary[i-1],j/4),.52),.89),.08)
    grass=[up(mix(v,boundary[i],.15),-.01) for i,v in enumerate(edge)]
    if track:
        # Keep the lanes entirely between the board line and the corner arcs.
        def lane(k,z):
            return ring(a-7.55+k,b-7.55+k,p,192,z)
        mesh.band(track,lane(0,-.025),lane(5.35,-.025))
        for j in range(6):
            off=1.04*j+.06
            mesh.band('dbcfc0',lane(off,-.01),lane(off+.055,-.01))
        grass=lane(0,-.01)
    # Verify the playable rectangle against every edge, including the chords
    # along the corners. At least 2 m of turf must extend beyond each flag.
    for i,v in enumerate(grass):
        u=grass[i-1]
        for x in (-52.5,52.5):
            for y in (-34,34):
                clearance=((v[0]-u[0])*(y-u[1])-(v[1]-u[1])*(x-u[0]))/dist(v,u)
                assert clearance>2, (design,clearance)
    for j in range(-18,18):
        patch=turf_strip(turf_strip(grass,j*5.25,1),(j+1)*5.25,-1)
        if len(patch)>2: mesh.face(('356e3d','407b43')[j%2],*patch)
    for x in (-52.5,0,52.5): box(paint,x,0,0,.12,68,.02)
    for y in (-34,34): box(paint,0,y,0,105,.12,.02)
    def arc(x,y,r,start=0,end=tau):
        count=max(10,round(12*(end-start)))
        for j in range(count):
            u,v=[start+(end-start)*t/count for t in (j,j+1)]
            beam(paint,(x+cos(u)*r,y+sin(u)*r,.01),(x+cos(v)*r,y+sin(v)*r,.01),.12,.02)
    arc(0,0,9.15)
    box(paint,0,0,.015,.23,.23,.02)
    for s in (-1,1):
        for length,w in [(16.5,40.32),(5.5,18.32)]:
            box(paint,s*(52.5-length),0,0,.12,w,.02)
            for j in (-1,1): box(paint,s*(52.5-length/2),j*w/2,0,length,.12,.02)
        center=pi if s==1 else 0
        angle=math.acos(5.5/9.15)
        arc(41.5*s,0,9.15,center-angle,center+angle)
        box(paint,41.5*s,0,.015,.23,.23,.02)
        tube(mesh,'fcfcfd',(s*52.5,-3.78,2.5),(s*52.5,3.78,2.5),.06)
        beam('d2d8d2',(s*54.5,-3.72,.04),(s*54.5,3.72,.04),.055)
        for j in (-1,1):
            tube(mesh,'fcfcfd',(s*52.5,3.72*j,0),(s*52.5,3.72*j,2.5),.06)
            tube(mesh,'525965',(s*55.07,j*4.04,0),(s*55.07,j*4.04,2.7),.035,8)
            beam('bec7c8',(s*55.07,j*4.04,2.66),(s*54.5,j*3.72,2.12),.02)
            beam('d2d8d2',(s*52.5,3.72*j,.04),(s*54.5,j*3.72,.04),.055)
            start=atan2(-j,-s)-pi/4
            arc(s*52.5,j*34,1,start,start+pi/2)
            box('fefdfc',s*52.5,j*34,.78,.04,.04,1.56)
            mesh.face('ffc730',(s*52.5,j*34,1.56),(s*52.5,j*34,1.24),(s*52.92,j*34,1.41))
        # Fine rear mesh. WebGL adds roof and side cords at the same anchors.
        for j in range(51): box('c1cbcc',s*54.5,-3.72+j*.1488,1.08,.012,.012,2.08)
        for j in range(15): box('c1cbcc',s*54.5,0,.04+j*.1486,.012,7.44,.012)
    if not track: technical_areas(mesh)

def suite_front(m,bank):
    # Each segment sits above the lower bank's gallery, behind the LED strip.
    a,b,c,d=bank['corners']
    h=bank['z']
    def at(t,z,depth):
        u,v=mix(a,b,t),mix(c,d,t)
        return up(mix(u,v,depth/dist(u,v)),h+z)
    def panel(col,l,r,z1,z2,depth):
        m.face(col,at(l,z1,depth),at(r,z1,depth),at(r,z2,depth),at(l,z2,depth))
    def ledge(col,z,d1,d2):
        m.face(col,at(0,z,d1),at(1,z,d1),at(1,z,d2),at(0,z,d2))
    panel('1a2130',0,1,-4.38,0,.07)
    panel('909ba5',0,1,-1.37,-1.24,-.12)
    ledge('353c49',-1.37,-.12,.07)
    panel('4d5663',0,1,-4.35,-4.01,-.065)
    ledge('8f979b',-4.01,-.065,.07)
    bays=max(5,round(dist(a,b)/1.62))
    for i in range(bays):
        u,v=i/bays,(i+1)/bays
        if i==0:
            panel('101927',u,v,-4.35,-1.45,.025)
            panel('45af9a',u+.027,v-.027,-1.88,-1.66,-.01)
        else:
            glass=['30485d','32495a','2d4155','44596b'][(5*i+bank['block'])%4]
            panel(glass,u,v,-4,-1.41,.045)
            panel('647382',u,v,-3.13,-3.06,.022)
            panel('192b3b',u,v,-1.87,-1.43,.022)
            if i%3!=0:
                panel('fff2cc',u+.013,v-.013,-1.79,-1.73,.001)
        m.beam('85919c',at(u,-4.33,0),at(u,-1.37,0),.068,.075)
    m.beam('ced5d8',at(0,-1.21,-.07),at(1,-1.21,-.07),.14,.06)

def stands(sections,design,a,b,p):
    m=Mesh()
    pitch(m,design,a,b,p,sections)
    tangier=design==8
    for item in sections:
        A,B,C,D=item['corners']
        rows=len(item['counts']); rise=item['rise']
        for r in range(rows):
            z=item['z']+rise*r
            a1,b1,c1,d1=[up(mix(x,y,t/rows),z) for x,y,t in [(A,C,r),(B,D,r),(A,C,r+1),(B,D,r+1)]]
            m.face('d5d6d6' if tangier else '777a82',a1,b1,d1,c1)
            bottom=z-rise if r else (z-1.25 if item['level'] and not tangier else 0)
            m.face('929ca8' if tangier else '464955',a1,b1,up(b1,bottom),up(a1,bottom))
            # Each section has a full flight of two half-height steps per seating row.
            for t in [0,.5]:
                left,right=mix(a1,c1,t),mix(b1,d1,t)
                end=mix(a1,c1,t+.5)
                h=z+(.015 if t==0 else rise*.5)
                off=mix(left,right,.8/dist(left,right))
                vec=tuple(o-l for l,o in zip(left,off))
                start=shift(left,tuple(-x for x in vec))
                back=shift(end,tuple(-x for x in vec))
                tread,riser=('b4aaa1','d3bd7a' if r%4==0 else '66606a')
                if tangier:
                    landing=item['level']==2 and 13<=r<18
                    tread,riser=('455871','20334a') if landing else ('f6f4ee','dcdde1')
                m.face(tread,up(start,h),up(off,h),up(shift(end,vec),h),up(back,h))
                m.face(riser,up(start,h),up(off,h),up(off,h-rise*.5),up(start,h-rise*.5))
        # Gallery landings, low rails and display ribbons behind each bank.
        e,f=up(C,z),up(D,z)
        ext=3.6/dist(C,A)
        m.face('d2d5d6' if tangier else '64626a',e,f,up(mix(D,B,-ext),z),up(mix(C,A,-ext),z))
        for j in range(3):
            m.beam('c4d1d1',up(mix(e,f,.1),z+.28+j*.31),up(mix(e,f,.9),z+.28+j*.31),.055)
        for t in (.1,.5,.9):
            m.beam('8499a9',mix(e,f,t),up(mix(e,f,t),z+.94),.08)
        if tangier:
            tangier_gallery(m,item)
        elif item['level']>0:
            suite_front(m,item)
    return m

def architecture(spec,extent):
    style,slug,_,_,_,prefix,colors,x,y,p,_tiers,_prices=spec
    a,b,z=extent; h=z+10
    shell,roof=Mesh(),Mesh()
    n=192
    def line(d,height,shape=p):
        return ring(a+d,b+d,shape,n,height)
    def ribbon(mesh,col,d,height,w):
        mesh.band(col,line(d,height),line(d,height+w))
    warm='fff2cc'; ice='eaf7ff'; dark='1e2a38'; steel='9ba7b4'
    if style==5:
        # Tension skin suspended from twelve high points. Radial strands run from the oculus to the apron.
        def tent(t):
            def height(u):
                # A pointed ridge at each mast and a scalloped, low outer skirt.
                peak=(1-abs(sin(12*pi*u)))**1.5
                ridge=max(0,1-abs(t-11/21)*1.9)**1.6
                return 3+(h+1)*(1-t**7)+peak*(39*ridge+3)+2*cos(tau*2*u)
            return ring(67+(a-10)*t,49+(b+9)*t,3.5-.89*t,n,height)
        last=tent(0)
        for i in range(1,22):
            row=tent(i/21)
            roof.band(lambda j:['f6f1e1','dddcd1','eef0e8','fff9e7'][j%4],last,row)
            for j in range(0,n,2):
                roof.beam('b3b8b4' if j%16 else warm,last[j],row[j],.12 if j%16 else .45)
            if i%4==0:
                for j,pt in enumerate(row): roof.beam('b8bdc1',row[j-1],pt,.15)
            last=row
        for i,pt in enumerate(tent(11/21)):
            if i%16==0: roof.beam(warm,up(pt,h-7),shift(pt,(0,0,1)),.6)
    if style==6:
        # Woven silver rainscreen and radial crown over a rounded rectangular opening.
        for k in range(17):
            v=k/17
            d=5+6*sin(pi*v)
            def weave(u): return h*v+1.05*sin(tau*(u*24+v*3))
            s=line(d,weave,2.56)
            shell.band('d1d8dc' if k%2 else 'a4b2ba',s,[shift(pt,(0,0,1.9)) for pt in s])
            for i in range(0,n,2):
                end=(i+(2 if k%2 else -2))%n
                shell.beam('e2ebef',s[i],shift(s[end],(0,0,3.5)),.34)
        outer=line(6,h+1,2.56); inner=ring(62,41,4.6,n,h+3)
        for k in range(9):
            def rib(t): return [shift(mix(v,w,t),(0,0,6*sin(pi*t))) for v,w in zip(outer,inner)]
            roof.band(lambda j:'c6d1d7' if j%4 else 'f5f4ef',rib(k/9),rib((k+1)/9))
        for i in range(0,n,2):
            for k in range(8):
                u=k/8
                roof.beam('8597a4',shift(mix(outer[i],inner[i],u),(0,0,6*sin(pi*u)+.22)),
                          shift(mix(outer[i],inner[i],u+.125),(0,0,6*sin(pi*(u+.125))+.22)),.17)
    if style==7:
        # Separate ochre bastions, colonnades, slit windows and four canopies.
        for k in range(4):
            ang=pi*k/2; l,w=(a,b) if k%2==0 else (b,a)
            def block(col,along,rad,height,wide,deep,tall):
                shell.box(col,rad*cos(ang)-along*sin(ang),rad*sin(ang)+along*cos(ang),height,deep,wide,tall,ang)
            block('bc7851',0,l+4,h*.44,1.8*w,9,h*.88)
            block('dc9764',0,l+13,6,1.7*w,17,12)
            for i in range(-9,10):
                pos=w*i*.089
                block('f4b87e',pos,l+22,6,1.65,1.6,12.5)
                for t in (3.7,8.8): block('382f3b',pos+3,l+21.7,t,3.8,.35,3.6)
                block('482d31',pos,l+8.6,h*.68,3.6,.4,6.4)
            for r in (-1,1):
                block('cf8856',r*w*.88,l+1,h/2,14,14,h)
                block('e9ae73',r*w*.88,l+1,h,15,15,1.6)
            if k%2:
                roof.box('f2d6a8',l*cos(ang)*.79,l*sin(ang)*.79,h+1,54,1.75*w,.8,ang)
                for j in range(-10,11):
                    roof.box('e4bd98',l*cos(ang)*.79-w*j*.084*sin(ang),l*sin(ang)*.79,h+1.7,55,.5,1,ang)
    if style==8:
        tangier_architecture(shell,roof,a,b,z,p)
    if style in (9,10):
        if style==9:
            # Terraced earth embankments wrapping the open bowl.
            for j in range(13):
                d=4+2.6*j
                t=(z-1)*(1-j/13)
                shell.band('bc7f53' if j%2 else 'cc956c',line(d,t),line(d+2.6,t))
                shell.band('996142',line(d+2.6,t),line(d+2.6,t-(z-1)/13))
        else:
            for j in range(0,n,2):
                q=line(3,z)[j]
                shell.beam('d9cdbb',up(q,0),q,.9,1.3)
            ribbon(shell,'e8dace',3,z-1.4,1.8)
        # Covered main grandstand with suspended truss.
        length=a*(1.08 if style==9 else 1.3)
        for i in range(22):
            dx=length/22
            xx=-length/2+dx*(i+.5)
            yy=b-10-8*(2*xx/length)**2
            roof.box(('b27259' if style==9 else 'd8e1e7') if i%2 else ('97473e' if style==9 else 'f1f1e4'),xx,yy,h,dx,35,.65)
            roof.beam(steel,(xx,yy+15,z-10),(xx,yy+15,h+4),.46)
            roof.beam(ice,(xx,yy+15,h+4),(xx,yy-16,h),.22)
            roof.box(ice,xx,yy-17,h-.5,dx,.18,.52)
    if style in (7,9,10):
        for i in (23,73,119,169):
            cx,cy,_=line(1,0)[i]
            ang=atan2(cy,cx)+pi/2
            for side in (-1,1):
                roof.beam(ice,(cx+side*3,cy,z-4),(cx+side*2,cy,h+19),.72)
            roof.box(steel,cx,cy,h+17,11,2,8,ang)
            for r in range(5):
                for c in range(-3,4):
                    roof.box(warm,cx+1.4*c*cos(ang)-sin(ang),cy+1.4*c*sin(ang)+cos(ang),h+14+1.4*r,1,.4,1,ang)
    # Glazing, structural core, concourse doors and canopied approaches.
    if style!=7:
        top=h if style==6 else z
        shell.band('273746' if style!=9 else 'a97455',line(.5,.05),line(.5,top))
        for r in range(1,6): ribbon(shell,'8d959a',1,r*top/6,.55)
        for j,pt in enumerate(line(1.2,top)):
            if j%2==0: shell.beam(steel,up(pt,0),pt,.72)
    if style in (5,6):
        edge=ring(67 if style==5 else 62,49 if style==5 else 41,3.5 if style==5 else 4.6,n,h-6 if style==5 else h+1)
        # Braced annular catwalk along the leading edge of the canopy.
        chord=[shift(v,(0,0,-1.68)) for v in edge]
        anchor=line(1,h-2)
        for j,pt in enumerate(edge):
            roof.beam('576175',pt,edge[j-1],.36,.48)
            roof.beam(steel,chord[j-1],chord[j],.22)
            roof.beam(steel,pt,chord[j],.15)
            roof.beam('75828e',chord[j-1],pt,.12)
            if j%3==0: roof.beam('83909c',chord[j],anchor[j],.17)

            if j%2==0: roof.beam(warm,edge[j-1],pt,.62,.95)
            if j%3==0: roof.beam(steel,pt,anchor[j],.34)
    gates=[24,16,12,20,16,12][style-5]
    extra={5:54,6:12,7:22,8:8,9:36,10:5}[style]
    for j,(cx,cy,_) in enumerate(ring(a+extra,b+extra,p,gates,0)):
        ang=atan2(cy,cx)
        shell.box(dark,cx,cy,2.4,7,11,5,ang)
        shell.box('eee0bb',cx,cy,5.1,9,13,.38,ang)
        def entry(color,u,v,z,w,d,h):
            shell.box(color,cx+u*cos(ang)-v*sin(ang),cy+u*sin(ang)+v*cos(ang),z,w,d,h,ang)
        entry('394f60',3.56,0,2,.09,10.72,3.98)
        entry(warm,3.72,0,4.49,.12,10.8,.12)
        entry(steel,3.73,0,3.36,.12,10.8,.14)
        for i in range(-3,4):
            entry(steel,3.7,i*1.5,2,.14,.13,4)
            entry('576175',4.9,i*1.5,.56,1.7,.15,1.14)
            entry(ice,4.9,i*1.5,1.14,1.74,.16,.06)

    return shell,roof

def district(spec,extent):
    style=spec[0];a,b,z=extent; p=spec[9]
    m=Mesh(); rnd=random.Random(2030+style)
    edge=[65,20,31,19,41,15][style-5]
    ground=['375640','606b64','be9067','3a5349','a77852','88745c'][style-5]
    m.box(ground,0,0,-.41,610,610,.14)
    outer=ring(a+edge,b+edge,p,128,-.18)
    for i,pt in enumerate(outer):
        m.face('a5a29e' if i%2 else 'afaba2',(0,0,-.18),pt,outer[i-1])
    for r in [5,23]:
        m.band('42434b',ring(a+edge+r,b+edge+r,p,128,-.25),ring(a+edge+r+10,b+edge+r+10,p,128,-.25))
        m.band('e9e1bd',ring(a+edge+r+4.9,b+edge+r+4.9,p,128,-.21),ring(a+edge+r+5.1,b+edge+r+5.1,p,128,-.21))
    for i,(x,y,_) in enumerate(ring(a+edge+2,b+edge+2,p,96,0)):
        m.box('727780',x,y,3,.14,.14,6)
        m.box('ffdd91',x,y,6,.86,.86,.34)
        if i%3:
            ang=atan2(y,x)
            m.box('4f705a' if i%2 else 'd6dee4',x+8*cos(ang),y+8*sin(ang),.6,1.8,4,1.3,ang)
    for i in range(470 if style==5 else 210):
        x=rnd.uniform(-277,277); y=rnd.uniform(-277,277)
        if (abs(x)/(a+edge+37))**p+(abs(y)/(b+edge+37))**p<1: continue
        h=rnd.uniform(4,11)
        m.box('745038',x,y,h*.35,.42,.42,h*.7)
        for j in range(6):
            u,v=tau*j/6,tau*(j+1)/6
            def end(t): return x+h*.34*cos(t),y+h*.34*sin(t),h*.72
            m.face(['236342','487653','395e34'][i%3],end(u),end(v),(x,y,h))
            m.face('244831',end(v),end(u),(x,y,h*.33))
    for row in (-1,1):
        for col in range(-8,9):
            x=col*29+rnd.uniform(-3,3); y=row*(b+edge+60+rnd.uniform(-9,9))
            h=rnd.uniform(7,35 if style in (6,8,10) else 22)
            m.box('a98669' if style in (7,9) else '999fa5',x,y,h/2,23,18,h)
            m.box('dddaca',x,y,h,23,18,.42)
            m.box('b7b5ac',x-4,y,h+.87,8,7,1.48)
            for t in (-6,-2,2):
                m.box('53616a',x+6,y+t,h+.6,3,2.65,.82)
            for r in range(1,int(h/3.5)):
                zl=3.5*r-.86
                for side in (-1,1):
                    v=x+11.54*side
                    m.face('405361',(v,y-7,zl),(v,y+7,zl),(v,y+7,zl+1.68),(v,y-7,zl+1.68))
                for k in (-9,-2,5):
                    u=y+9.04*row
                    m.face('384a57',(x+k,u,zl),(x+k+4,u,zl),(x+k+4,u,zl+1.58),(x+k,u,zl+1.58))
                for c in range(-3,4):
                    m.box('ffd999' if rnd.random()<.25 else '42546d',x+c*3,y-row*9.1,3.5*r,1.7,.2,1.45)
    # Access roads through the plaza and low-rise outskirts.
    for j,pt in enumerate(outer):
        if j%8==0:
            m.beam('dfd6bf',up(pt,-.12),up((pt[0]*.86,pt[1]*.86),-.12),7,.04)
        if j%2==0:
            xx,yy=pt[0]*.985,pt[1]*.985
            if style in (7,9):
                height=6+1.8*sin(j*8)
                m.box('846045',xx,yy,height/2,.46,.46,height)
                for j in range(9):
                    angle=tau*j/9+i
                    def leaf(t,w,z):
                        return xx+t*cos(angle)-w*sin(angle),yy+t*sin(angle)+w*cos(angle),height+z
                    k=.65*sin(j*7)
                    m.face('477643',leaf(0,0,0),leaf(1.8,.5,k+.48),leaf(3.5,0,k-.8),leaf(1.8,-.5,k+.48))
            else:
                height=4.6+1.25*sin(j*2)
                m.box('604832',xx,yy,1.1,.31,.31,2.6)
                for k in range(8):
                    def leaf(t,z,w):
                        return xx+cos(t*pi/4)*w,yy+sin(t*pi/4)*w,height*z
                    m.face('234d33',leaf(k,.67,1.75),leaf(k+1,.67,1.75),(xx,yy,height*.26))
                    m.face('497343' if k%2 else '366544',leaf(k,.67,1.75),leaf(k+1,.67,1.75),(xx+.4,yy,height))
    for side in (-1,1):
        for i in range(-8,9):
            xx=side*(a+edge+54+rnd.uniform(-4,5)); yy=i*29
            height=rnd.uniform(6,19)
            m.box('bbac91',xx,yy,height/2,18,24,height)
            m.box('ebe3db',xx,yy,height,18.5,24.5,.64)
            for j in range(int(height/3)):
                m.box('41515b',xx-side*9.1,yy,2+j*3,.28,21,1.1)
                for sign in (-1,1):
                    v=yy+sign*12.04
                    z0=j*3+1.15
                    m.face('41515b',(xx-7,v,z0),(xx+7,v,z0),(xx+7,v,z0+1.26),(xx-7,v,z0+1.26))
    return m

def build():
    # Keep the shared asset URL stable for existing deployments and caches.
    moulded_chair().save('tangier-chair')
    info=[]; inventory={}
    for spec in DESIGNS:
        meta,sections,extent=layout(spec); slug=spec[1]
        if slug=='tangier': tangier_seating(meta,sections)
        info.append(meta)
        for section in sections:
            inventory[section["block"]]={"zone":section["zone"],"counts":section["counts"]}
        (WEB/(slug+'-layout.json')).write_text(json.dumps(sections,separators=(',',':'))+'\n')
        if len(sys.argv)>1 and slug not in sys.argv: continue
        stands(sections,spec[0],*spec[7:10]).save(slug+'-bowl')
        shell,roof=architecture(spec,extent)
        shell.save(slug+'-shell');roof.save(slug+'-roof')
        district(spec,extent).save(slug+'-district')
    (ROOT/'website/lib/venue-inventory.json').write_text(json.dumps(inventory,separators=(',',':'))+chr(10))
    (ROOT/'website/lib/morocco.json').write_text(json.dumps(info,ensure_ascii=False,indent=2)+'\n')

if __name__=='__main__': build()
