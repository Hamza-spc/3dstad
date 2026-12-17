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
 (8,'tangier','Ibn Batouta Stadium','Tangier',75600,'T','17396a eee9e4 11cc83',70,45,2.36,[(0,31,32),(1,12,40),(2,32,52)],[0,30,85,165]),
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

def layout(spec):
    design,slug,name,city,capacity,prefix,colors,a,b,p,tiers,prices=spec
    d,z=0,1.65
    slots=[]; sections=[]; counts={}
    for level,rows,n in tiers:
        rise=[.405,.485,.565][level]
        start=perimeter(a+d,b+d,p,n)
        stop=perimeter(a+d+.84*rows,b+d+.84*rows,p,n)
        for j in range(n):
            k=(j+1)%n
            block=design*1000+100*level+j+1
            x,y=mix(start[j],start[k],.5)
            side=round(atan2(y,x)*4/pi+4)%8
            zone=3 if abs(x)<25 and level!=2 else 2 if abs(x)<51 else 1 if level!=2 else 0
            if level==1: zone=min(3,zone+1)
            item=dict(block=block,level=level,zone=zone,side=side,gate=prefix+str(level+1)+'-'+str(j+1).zfill(2),
                      rise=rise,z=round(z,3),corners=[[round(v,5) for v in pt] for pt in [start[j],start[k],stop[j],stop[k]]],counts=[])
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
    def __init__(self):
        self.data=bytearray()
        self.pack=struct.Struct("<hhhBBB").pack
    def face(self,col,*points):
        rgb=bytes.fromhex(col)
        v=[self.pack(*(round(x*100) for x in pt),*rgb) for pt in points]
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

def pitch(mesh,design,a,b,p):
    box=mesh.box; beam=mesh.beam
    paint='f4f6f2'
    # Coloured tracks with individual lane lines, aprons and perimeter advertising.
    track={7:'a34e49',9:'b45442',10:'50add3'}.get(design,'2a614b')
    border=ring(a,b,p,144,-.09)
    for i,pt in enumerate(border): mesh.face('34725a' if design!=10 else '78b596',(0,0,-.09),border[i-1],pt)
    inner=(a-9,b-8)
    mesh.band(track,ring(*inner,p,144,-.065),ring(a-.8,b-.8,p,144,-.065))
    if design in (7,9,10):
        for i in range(7):
            mesh.band('ebdcd4',ring(a-9+i*1.32,b-8+i*1.16,p,144,-.035),
                      ring(a-8.94+i*1.32,b-7.94+i*1.16,p,144,-.035))
    for i in range(20):
        box('389250' if i%2 else '489e54',-54.15+5.7*i,0,-.06,5.7,75,.1)
    for x in (-52.5,0,52.5): box(paint,x,0,0,.13,68,.02)
    for y in (-34,34): box(paint,0,y,0,105,.13,.02)
    def circle(x,y,r,start=0,end=tau):
        for j in range(48):
            u,v=[start+(end-start)*t/48 for t in (j,j+1)]
            beam(paint,(x+cos(u)*r,y+sin(u)*r,.012),(x+cos(v)*r,y+sin(v)*r,.012),.13,.02)
    circle(0,0,9.15)
    for s in (-1,1):
        for length,w in [(16.5,40.32),(5.5,18.32)]:
            box(paint,s*(52.5-length),0,0,.13,w,.023)
            for j in (-1,1): box(paint,s*(52.5-length/2),j*w/2,0,length,.13,.02)
        center=pi if s==1 else 0
        circle(41.5*s,0,9.15,center-.925,center+.925)
        box(paint,41.5*s,0,.015,.25,.25,.02)
        box(paint,s*52.5,0,2.44,.12,7.44,.12)
        for j in (-1,1):
            box(paint,s*52.5,3.66*j,1.22,.12,.12,2.44)
            beam('dedfe1',(s*52.5,3.66*j,2.44),(s*54.5,3.66*j,1.85),.065)
            box(paint,s*52.5,j*34,.78,.04,.04,1.56)
            mesh.face('ffc730',(s*52.5,j*34,1.56),(s*52.5,j*34,1.24),(s*52.92,j*34,1.41))
        for j in range(34): box('d2d8d2',s*54.5,-3.66+j*.222,.92,.018,.018,1.84)
        for j in range(9): box('d2d8d2',s*54.5,0,j*.23,.018,7.32,.018)
    curb=ring(a-1.5,b-1.5,p,96,.01)
    for i,c in enumerate(curb): beam(['145187','118461','943242','ebede5'][i//3%4],up(c,.4),up(curb[i-1],.4),.15,.8)

def stands(sections,design,a,b,p):
    m=Mesh()
    pitch(m,design,a,b,p)
    for item in sections:
        A,B,C,D=item['corners']
        rows=len(item['counts']); rise=item['rise']
        for r in range(rows):
            z=item['z']+rise*r
            a1,b1,c1,d1=[up(mix(x,y,t/rows),z) for x,y,t in [(A,C,r),(B,D,r),(A,C,r+1),(B,D,r+1)]]
            m.face('777a82',a1,b1,d1,c1)
            m.face('464955',a1,b1,up(b1,z-rise if r else 0),up(a1,z-rise if r else 0))
            # Each section has a full flight of two half-height steps per seating row.
            for t in [0,.5]:
                left,right=mix(a1,c1,t),mix(b1,d1,t)
                end=mix(a1,c1,t+.5)
                h=z+(.015 if t==0 else rise*.5)
                off=mix(left,right,.8/dist(left,right))
                vec=tuple(o-l for l,o in zip(left,off))
                start=shift(left,tuple(-x for x in vec))
                back=shift(end,tuple(-x for x in vec))
                m.face('b4aaa1',up(start,h),up(off,h),up(shift(end,vec),h),up(back,h))
                m.face('d3bd7a' if r%4==0 else '66606a',up(start,h),up(off,h),up(off,h-rise*.5),up(start,h-rise*.5))
        # Gallery landings, low rails and display ribbons behind each bank.
        e,f=up(C,z),up(D,z)
        ext=3.6/dist(C,A)
        m.face('64626a',e,f,up(mix(D,B,-ext),z),up(mix(C,A,-ext),z))
        for j in range(3):
            m.beam('c4d1d1',up(mix(e,f,.1),z+.28+j*.31),up(mix(e,f,.9),z+.28+j*.31),.055)
        for t in (.1,.5,.9):
            m.beam('8499a9',mix(e,f,t),up(mix(e,f,t),z+.94),.08)
        if item['level']>0:
            h=item['z']
            m.face('163557' if item['block']%3 else 'b62b3c',up(A,h),up(B,h),up(B,h-1),up(A,h-1))
            m.beam('ebe8cb',up(A,h-.96),up(B,h-.96),.1)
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
        # Segmented cushion roof and horizontal bands of red and green light.
        def cushion(t):
            return ring(a+8-(a-54)*t,b+8-(b-35)*t,2.3,n,
                        lambda u:h+2+10*sin(pi*t)+1.05*sin(tau*32*u)**2+.55*sin(6*pi*t)**2)
        for k in range(24):
            roof.band(lambda j:'576175' if j%3==1 else '414c61',cushion(k/24),cushion((k+1)/24))
        for d in range(11):
            ribbon(shell,'1ada84' if d<6 else 'ed2a41',6.5,h*.32+2.8*d,1.12)
        ribbon(shell,'dbad55',7,h-1,1)
        roof.band('ff7bae',cushion(.99),cushion(1))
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
        top=h if style in (6,8) else z
        shell.band('273746' if style!=9 else 'a97455',line(.5,.05),line(.5,top))
        for r in range(1,6): ribbon(shell,'8d959a',1,r*top/6,.55)
        for j,pt in enumerate(line(1.2,top)):
            if j%2==0: shell.beam(steel,up(pt,0),pt,.72)
    if style in (5,6,8):
        edge=ring(67 if style==5 else 62,49 if style==5 else 41,3.5 if style==5 else 4.6 if style==6 else 2.3,n,h-6 if style==5 else h+1)
        for j,pt in enumerate(edge):
            roof.beam(ice,pt,edge[j-1],.4,.75)
            if j%2==0: roof.beam(warm,edge[j-1],pt,.62,.95)
            if j%3==0: roof.beam(steel,pt,line(1,h-2)[j],.34)
    gates=[24,16,12,20,16,12][style-5]
    extra={5:54,6:12,7:22,8:8,9:36,10:5}[style]
    for j,(cx,cy,_) in enumerate(ring(a+extra,b+extra,p,gates,0)):
        ang=atan2(cy,cx)
        shell.box(dark,cx,cy,2.4,7,11,5,ang)
        shell.box('eee0bb',cx,cy,5.1,9,13,.38,ang)
        for i in range(-3,4):
            shell.box(warm,cx+3.6*cos(ang)-i*1.5*sin(ang),cy+3.6*sin(ang)+i*1.5*cos(ang),2.3,.2,.15,4.6,ang)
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
            for r in range(1,int(h/3.5)):
                for c in range(-3,4):
                    m.box('ffd999' if rnd.random()<.25 else '42546d',x+c*3,y-row*9.1,3.5*r,1.7,.2,1.45)
    # Access roads through the plaza and low-rise outskirts.
    for j,pt in enumerate(outer):
        if j%8==0:
            m.beam('dfd6bf',up(pt,-.12),up((pt[0]*.86,pt[1]*.86),-.12),7,.04)
        if j%2==0:
            xx,yy=pt[0]*.985,pt[1]*.985
            if style in (7,9):
                height=6+1.8*sin(i*8)
                m.box('846045',xx,yy,height/2,.46,.46,height)
                for j in range(9):
                    angle=tau*j/9+i
                    def leaf(t,w,z):
                        return xx+t*cos(angle)-w*sin(angle),yy+t*sin(angle)+w*cos(angle),height+z
                    k=.65*sin(j*7)
                    m.face('477643',leaf(0,0,0),leaf(1.8,.5,k+.48),leaf(3.5,0,k-.8),leaf(1.8,-.5,k+.48))
            else:
                m.box('29553b',xx,yy,1,2,2,2)
                m.box('38764d',xx,yy,2,1.5,1.5,1.4)
    for side in (-1,1):
        for i in range(-8,9):
            xx=side*(a+edge+54+rnd.uniform(-4,5)); yy=i*29
            height=rnd.uniform(6,19)
            m.box('bbac91',xx,yy,height/2,18,24,height)
            m.box('ebe3db',xx,yy,height,18.5,24.5,.64)
            for j in range(int(height/3)):
                m.box('41515b',xx-side*9.1,yy,2+j*3,.28,21,1.1)
    return m

def build():
    info=[]; inventory={}
    for spec in DESIGNS:
        meta,sections,extent=layout(spec); slug=spec[1]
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
