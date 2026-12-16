"""Parametric arena in metres. Run from the root via Blender --background."""

import bpy as B, math, random, json, os, sys
from math import sin, cos, pi, radians, atan2
from mathutils import Vector, Matrix
from collections import defaultdict

sys.path.insert(0, os.path.dirname(__file__))
from motion import animate

random.seed(114)
B.ops.wm.read_factory_settings(use_empty=True)
S = B.context.scene
S.render.engine = "CYCLES"
S.cycles.samples = 12
S.cycles.use_denoising = True
S.cycles.max_bounces = 3
S.cycles.diffuse_bounces = 1
S.cycles.glossy_bounces = 1
S.cycles.sample_clamp_indirect = 3
S.render.resolution_x, S.render.resolution_y = 1920, 1080
S.render.resolution_percentage = 100
S.render.fps = 25
S.frame_end = 880
S.view_settings.view_transform = "AgX"
S.view_settings.look = "AgX - Medium High Contrast"
S.world = B.data.worlds.new("Blue hour")
S.world.use_nodes = True
S.world.node_tree.nodes["Background"].inputs[0].default_value = (0.012, 0.018, 0.038, 1)
S.view_settings.exposure = -0.61


def group(name):
    global C
    C = B.data.collections.new(name)
    S.collection.children.link(C)


def obj(name, data):
    o = B.data.objects.new(name, data)
    C.objects.link(o)
    return o


def rgb(hex):
    return tuple((v / 255) ** 2.2 for v in bytes.fromhex(hex)) + (1,)


def mat(name, col, metal=0, rough=0.5, glow=0, grain=None):
    m = B.data.materials.new(name)
    m.use_nodes = True
    m.diffuse_color = rgb(col)
    n = m.node_tree.nodes
    l = m.node_tree.links.new
    p = n.get("Principled BSDF").inputs
    for k, v in [
        ("Base Color", rgb(col)),
        ("Metallic", metal),
        ("Roughness", rough),
        ("Emission Color", rgb(col)),
        ("Emission Strength", glow),
    ]:
        p[k].default_value = v
    if glow:
        m.cycles.emission_sampling = "NONE"
    if grain:
        a = n.new("ShaderNodeTexCoord")
        b = n.new("ShaderNodeTexNoise")
        r = n.new("ShaderNodeValToRGB")
        u = n.new("ShaderNodeBump")
        a.location = (-1050, 0)
        b.location = (-850, 0)
        r.location = (-540, 80)
        u.location = (-290, -240)
        b.inputs["Scale"].default_value = grain[1]
        b.inputs["Detail"].default_value = 3
        for e, col1, pos in zip(r.color_ramp.elements, [grain[0], col], [0.23, 0.78]):
            e.color = rgb(col1)
            e.position = pos
        u.inputs["Strength"].default_value = 0.32
        u.inputs["Distance"].default_value = 0.012
        l(a.outputs["Object"], b.inputs[0])
        l(b.outputs[0], r.inputs[0])
        l(r.outputs[0], p["Base Color"])
        l(b.outputs[0], u.inputs["Height"])
        l(u.outputs[0], p["Normal"])
    return m


cement = mat("Precast • limestone", "b3a696", grain=("786f68", 4))
stone = mat("Promenade • granite", "a89b91", grain=("77665b", 1.4))
dark = mat("Basalt", "242432")
rail = mat("Blackened steel", "373643", 0.65, 0.32)
al = mat("Titanium pearl", "d0c7c2", 0.64, 0.39)
iron = mat("Satin aluminum", "807d82", 0.63, 0.31)
window = mat("Smoked glass", "302f3d", 0.6, 0.17)
track = mat("Clay", "bd7051", grain=("a65c44", 14))
white = mat("Chalk", "fffcf0", 0, 0.7, 0.06)
red = mat("LED • vermilion", "eb1834", 0, 0.33, 0.65)
display = mat("Jumbotron", "ff213d", 0, 0.35, 1.9)
stripe = mat("Screen tone", "b30b28", 0, 0.35, 0.8)
lamp = mat("Arc lamp", "fffaff", 0, 0.2, 44)
warm = mat("Suite light", "ffddae", 0, 0.4, 2)
led = mat("LED • lettering", "ffebe0", 0, 0.3, 1.6)
blue = mat("Polypropylene • ultramarine", "2454aa", 0, 0.32, 0.045, ("102c68", 29))
lawn = [
    mat("Ryegrass " + str(i), c, 0, 0.8, 0.0, (d, 16))
    for i, (c, d) in enumerate([("9ac347", "52752a"), ("b2d25c", "668931"), ("688c34", "375b20")])
]
# Batch meshes by construction layer. Points retain metre scale for textures.
V = []
F = []
M = []
mats = []


def face(m, *v):
    if m not in mats:
        mats.append(m)
    F.append(tuple(range(len(V), len(V) + len(v))))
    V.extend(v)
    M.append(mats.index(m))


def flush(name):
    mesh = B.data.meshes.new(name)
    mesh.from_pydata(V, [], F)
    for m in mats:
        mesh.materials.append(m)
    mesh.polygons.foreach_set("material_index", M)
    mesh.update()
    V.clear()
    F.clear()
    mats.clear()
    M.clear()
    return obj(name, mesh)


def box(m, x, y, z, w, d, h, a=0):
    c, s = cos(a), sin(a)
    v = [
        (x + c * i * w / 2 - s * j * d / 2, y + s * i * w / 2 + c * j * d / 2, z + k * h / 2)
        for k in (-1, 1)
        for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    ]
    face(m, *v[3::-1])
    face(m, *v[4:])
    for i in range(4):
        j = (i + 1) % 4
        face(m, v[i], v[j], v[j + 4], v[i + 4])


def tube(m, a, b, r=0.03, N=6):
    a, b = Vector(a), Vector(b)
    w = (b - a).normalized()
    u = w.orthogonal().normalized() * r
    v = w.cross(u)
    p = [u * cos(i * 2 * pi / N) + v * sin(i * 2 * pi / N) for i in range(N)]
    for i, j in zip(p, p[1:] + p[:1]):
        face(m, a + i, a + j, b + j, b + i)


def path(m, ps, r=0.03):
    for a, b in zip(ps, ps[1:]):
        tube(m, a, b, r)


def light(name, pos, target, power, size, color="fff5e2", kind="AREA"):
    d = B.data.lights.new(name, kind)
    o = obj(name, d)
    o.location = pos
    o.rotation_euler = (Vector(target) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
    d.energy = power
    d.color = rgb(color)[:3]
    if kind == "AREA":
        d.shape = "DISK"
        d.size = size
    else:
        d.spot_size = radians(69)
        d.spot_blend = 0.85
        d.shadow_soft_size = size
    return o


def label(body, loc, rot, size, m):
    d = B.data.curves.new(body, "FONT")
    d.body = body
    d.align_x = "CENTER"
    d.align_y = "CENTER"
    d.size = size
    d.materials.append(m)
    o = obj(body, d)
    o.location = loc
    o.rotation_euler = rot
    return o


group("01 • Field of play")
box(track, 0, 0, -0.18, 126, 86, 0.32)
box(lawn[2], 0, 0, -0.052, 112, 74, 0.1)
for i in range(14):
    box(lawn[i % 2], -48.75 + i * 7.5, 0, -0.02, 7.5, 68, 0.04)


def line(x, y, X, Y, w=0.124):
    a = atan2(Y - y, X - x)
    box(white, (x + X) / 2, (y + Y) / 2, 0.007, math.hypot(Y - y, X - x) + 0.01, w, 0.009, a)


def arc(x, y, r, a=0, b=2 * pi):
    for i in range(96):
        u = a + (b - a) * i / 96
        v = u + (b - a) / 96
        line(x + r * cos(u), y + r * sin(u), x + r * cos(v), y + r * sin(v))


arc(0, 0, 9.15)
line(0, -34, 0, 34)
for x in (0, -41.5, 41.5):
    box(white, x, 0, 0.008, 0.24, 0.24, 0.012)
for s in [-1, 1]:
    x = 52.5 * s
    line(x, -34, x, 34)
    line(-52.5, 34 * s, 52.5, 34 * s)
    for d, y in [(16.5, 20.16), (5.5, 9.16)]:
        X = x - s * d
        line(X, -y, X, y)
        for j in [-y, y]:
            line(x, j, X, j)
    a = pi if s > 0 else 0
    arc(41.5 * s, 0, 9.15, a - 0.925, a + 0.925)
    for j in [-1, 1]:
        y = 34 * j
        a = atan2(-j, -s)
        arc(x, y, 1, a - pi / 4, a + pi / 4)
        tube(white, (x, y, 0), (x, y, 1.55), 0.023)
        face(red, (x, y, 1.55), (x + 0.4, y, 1.5), (x, y, 1.26))
        y = 3.66 * j
        tube(white, (x, y, 0), (x, y, 2.44), 0.063, 12)
        for k in range(19):
            z = k * 0.135
            tube(white, (x, y, z), (x + 2 * s, y, z), 0.009, 3)
            tube(white, (x + 2 * s, -3.66, z), (x + 2 * s, 3.66, z), 0.009, 3)
        for k in range(16):
            X = x + 2 * s * k / 15
            tube(white, (X, y, 0), (X, y, 2.44), 0.008, 3)
            tube(white, (X, -3.66, 2.44), (X, 3.66, 2.44), 0.008, 3)
    tube(white, (x, -3.66, 2.44), (x, 3.66, 2.44), 0.065, 12)
    for k in range(55):
        y = k * 7.32 / 54 - 3.66
        path(white, [(x, y, 2.44), (x + 2 * s, y, 2.44), (x + 2 * s, y, 0)], 0.008)
flush("105 × 68 m • turf, paint and woven nets")
for s in [-1, 1]:
    for i in range(13):
        line(s * (4 + i * 1.1), 35.1, s * (4.6 + i * 1.1), 35.1, 0.06)
    for i in range(13):
        x = s * (5 + i * 0.87)
        box(rail, x, 38, 0.34, 0.79, 0.63, 0.17)
        box(rail, x, 38.28, 0.69, 0.79, 0.15, 0.65)
    box(dark, s * 10.22, 38, 0.16, 11.5, 0.76, 0.32)
    for i in range(9):
        x = s * (4.5 + 1.43 * i)
        path(
            rail,
            [
                (x, 39, 0),
                (x, 39, 1.6),
                (x, 38.86, 1.9),
                (x, 38.62, 2.06),
                (x, 37.3, 2.06),
                (x, 37.1, 1.94),
            ],
            0.045,
        )
    box(window, s * 10.22, 38.98, 0.88, 11.44, 0.035, 1.76)
    box(window, s * 10.22, 37.99, 2.04, 11.44, 1.3, 0.04)
    box(iron, s * 10.22, 37.24, 2, 11.5, 0.09, 0.07)
flush("Technical zone • canopies")


# Continuous profile with CCW perimeter samples
def ring(r, z, n=14):
    return [
        (sx * 54 + r * cos(a), sy * 34 + r * sin(a), z)
        for k, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)])
        for a in [(k + i / n) * pi / 2 for i in range(n + 1)]
    ]


def band(m, r, z, R, Z, gate=0):
    p = ring(r, z)
    q = ring(R, Z)
    for i in range(len(p)):
        a, b, c, d = p[i - 1], p[i], q[i], q[i - 1]
        if gate and abs(a[0] - b[0]) > 100:
            h = 36 if a[1] > 0 else 0
            for j in (-1, 1):
                face(
                    m,
                    (h + j * gate, a[1], z),
                    (j * 54, a[1], z),
                    (j * 54, d[1], Z),
                    (h + j * gate, d[1], Z),
                )
        else:
            face(m, a, b, c, d)


def loop(m, r, z, w):
    p = ring(r, z)
    path(m, p + [p[0]], w)


group("02 • Terraces and access")
band(cement, 6.4, 0, 8, 0.05, 2.1)
for s in (-1, 1):
    h = 36 if s == 1 else 0
    box(dark, h, s * 48, 1.6, 4.26, 0.2, 3.2)
    box(dark, h, s * 43.87, 2.79, 4.3, 6.48, 0.2)
    box(rail, h, s * 40.63, 2.63, 4.38, 0.16, 0.5)
    box(red, h, s * 40.53, 2.63, 4.2, 0.06, 0.25)
    for x in (h - 2.08, h + 2.08):
        box(rail, x, s * 43.89, 1.38, 0.11, 6.46, 2.76)
        tube(rail, (x, s * 40.72, 2.96), (x, s * 47.04, 2.96), 0.052)
    for x in (h - 2.05, h + 2.05):
        box(cement, x, s * 45, 1.3, 0.18, 6, 2.6)
for r, z in [(6.45, 0.05), (23.7, 10.35), (29, 15.45)]:
    band(red, r, z, r, z + 0.85, 2.1 if r < 8 else 0)
    loop(rail, r, z + 0.86, 0.044)
    for s in (-1, 1):
        for x in range(-50, 51, 10):
            if x == 0 and r < 8:
                continue
            label(
                "3 D S T A D" if x % 20 else "◆   ◆   ◆",
                (x, (34 + r - 0.025) * s, z + 0.42),
                (pi / 2, 0, 0 if s == 1 else pi),
                0.41,
                led,
            )
        for y in range(-30, 31, 10):
            label(
                "3 D S T A D",
                ((54 + r - 0.025) * s, y, z + 0.42),
                (pi / 2, 0, -pi / 2 * s),
                0.43,
                led,
            )
flush("LED ribbons")
for r, z in [(22.76, 8.05), (28.04, 12.63)]:
    band(dark, r, z, r + 7, z)
    band(window, r + 7, z, r + 7, z + 2.5)
    band(dark, r + 0.9, z + 2.3, r + 7, z + 2.3)
    band(rail, r + 0.9, z + 2.3, r + 0.9, z + 3.1)
    for s in (-1, 1):
        for x in range(-52, 53, 4):
            box(rail, x, s * (34 + r + 2), z + 1.15, 0.24, 0.44, 2.3)
            box(warm, x, s * (34 + r + 5), z + 2.14, 2.9, 0.3, 0.07)
            box(iron, x, s * (34 + r + 3), z + 0.46, 3.3, 0.55, 0.92)
flush("Hospitality suites")
seats = []


def add(b, row, num, x, y, z, a):
    seats.append(
        dict(
            id=f"B{b}-R{row:02d}-S{num:02d}",
            block=b,
            row=row,
            seat=num,
            position=[round(v, 6) for v in (x, y, z)],
            yaw=round(a, 9),
            available=random.random() > 0.21 or (b == 114 and row == 12 and num in (10, 11)),
        )
    )


def radius(i):
    return 8 + i * 0.82 + (0 if i < 18 else 2 if i < 22 else 4)


def height(i):
    return (
        0.95 + 0.39 * i
        if i < 18
        else 11.24 + (i - 18) * 0.45 if i < 22 else 16.35 + (i - 22) * 0.51
    )


counts = [
    round((pi / 2 * (radius(i) + 0.41) - (1.6 if i < 6 else 3 if i < 22 else 4.5)) / 0.6)
    for i in range(38)
]
for i in range(2344 - sum(counts)):
    counts[i * 7 % 38] += 1
for i in range(38):
    r = radius(i)
    z = height(i)
    row = i + 1 if i < 18 else i - 17 if i < 22 else i - 21
    rise = 0.39 if i < 18 else 0.45 if i < 22 else 0.51
    gate = 2.08 if i < 6 else 0
    band(cement, r, z - (0.95 if i == 0 else rise), r, z, gate)
    band(cement, r, z, r + 0.82, z, gate)
    base = 111 if i < 18 else 211 if i < 22 else 95
    for side in range(4):
        a = side * pi / 2
        c = cos(a)
        s = sin(a)
        L, N, D, n = (108, 6, 34, 28) if side % 2 == 0 else (68, 4, 54, 26)
        for k in range(N):
            b = (
                base + k
                if not side
                else 300 + side * 100 + (0 if i < 18 else 20 if i < 22 else 40) + k
            )
            for j in range(n):
                t = -L / 2 + L / N * (k + 0.5) + (j - (n - 1) / 2) * 0.585
                if gate and not side % 2 and abs(t - (36 if side == 0 else 0)) < 2:
                    continue
                add(b, row, j + 1, c * t - s * (D + r + 0.48), s * t + c * (D + r + 0.48), z, a)
        for k in range(N + 1):
            t = -L / 2 + L * k / N
            if t == (36 if side == 0 else 0) and gate and not side % 2:
                continue

            def at(y, h):
                return (c * t - s * (D + r + y), s * t + c * (D + r + y), z + h)

            box(cement, *at(0.615, rise / 4), 1.43, 0.409, rise / 2, a)
            if row % 5 not in (0,):
                tube(rail, at(0, 0.73), at(0.82, 0.73 + rise), 0.029)
                if row % 5 in (1, 4):
                    tube(rail, at(0.3, 0), at(0.3, 0.73 + 0.36 * rise), 0.029)
    for k, (sx, sy) in enumerate([(1, 1), (-1, 1), (-1, -1), (1, -1)]):
        n = counts[i]
        aisles = 1 if i < 6 else 2 if i < 22 else 3
        for j in range(n):
            u = (j + 0.5) / n
            sector = int(u * aisles)
            a = k * pi / 2 + (
                u * (pi / 2 - 1.42 * aisles / (r + 0.48)) + 1.42 * (sector + 0.5) / (r + 0.48)
            )
            add(
                800 + k * 30 + (0 if i < 18 else 10 if i < 22 else 20) + sector,
                row,
                j + 1,
                sx * 54 + (r + 0.48) * cos(a),
                sy * 34 + (r + 0.48) * sin(a),
                z,
                a - pi / 2,
            )
    if i in (17, 21, 37):
        flush(["Lower • 18 rows", "Gallery • 4 rows", "Upper • 16 rows"][(17, 21, 37).index(i)])
for r, z in [(7.55, 0.98), (24.1, 11.24), (29.4, 16.35)]:
    for h in [0.39, 0.88]:
        loop(rail, r, z + h, 0.035)
    for s in (-1, 1):
        for x in range(-54, 55, 2):
            if r < 8 and abs(x - (36 if s == 1 else 0)) < 3:
                continue
            box(rail, x, s * (34 + r), z + 0.44, 0.042, 0.042, 0.88)
band(cement, 43.16, 24, 45, 24)
band(iron, 45, 24, 45, 29.9)
flush("Guards and upper walk")
print("SEATS", len(seats), flush=True)
assert len(seats) == len(set(q["id"] for q in seats)) == 30000
with open("data/seats.json", "w") as f:
    json.dump(seats, f, separators=(",", ":"))
group("03 • Seating | 30,000 instances")
# Formed shell with radiused top corners and a concave lumbar profile
sections = [
    (-0.235, 0.432, 0.17),
    (-0.22, 0.456, 0.206),
    (-0.15, 0.46, 0.223),
    (0.08, 0.44, 0.223),
    (0.14, 0.47, 0.222),
    (0.165, 0.54, 0.218),
    (0.174, 0.70, 0.216),
    (0.193, 0.85, 0.208),
    (0.201, 0.91, 0.192),
    (0.204, 0.935, 0.155),
]


def shell(p, u):
    y, z, w = p
    return (
        w * u,
        y + 0.035 * (1 - u * u) * max(0, (z - 0.5) / 0.44),
        z - 0.02 * (1 - u * u) * max(0, (0.54 - z) / 0.1),
    )


for p, q in zip(sections, sections[1:]):
    for u, v in zip([-1, -0.67, 0, 0.67], [-0.67, 0, 0.67, 1]):
        face(blue, shell(p, u), shell(p, v), shell(q, v), shell(q, u))
master = flush("Seat 01 • injection molded")
B.context.view_layer.objects.active = master
master.select_set(True)
B.ops.object.mode_set(mode="EDIT")
B.ops.mesh.select_all(action="SELECT")
B.ops.mesh.remove_doubles()
B.ops.object.mode_set(mode="OBJECT")
for p in master.data.polygons:
    p.use_smooth = True
m = master.modifiers.new("Wall", "SOLIDIFY")
m.thickness = 0.037
m.offset = -1
m = master.modifiers.new("Rolled rim", "BEVEL")
m.width = 0.01
m.segments = 2
m.angle_limit = 0.8
box(rail, 0, 0.08, 0.21, 0.09, 0.13, 0.42)
box(rail, 0, 0.08, 0.024, 0.26, 0.21, 0.048)
leg = flush("Pedestal")


def instances(name, items):
    mesh = B.data.meshes.new(name)
    mesh.from_pydata([q["position"] for q in items], [], [])
    for key, typ in [("yaw", "FLOAT"), ("block", "INT"), ("row", "INT"), ("seat", "INT")]:
        attr = mesh.attributes.new(key, typ, "POINT")
        attr.data.foreach_set("value", [q[key] for q in items])
    o = obj(name, mesh)
    g = B.data.node_groups.new(name, "GeometryNodeTree")
    for label1, io in [("Geometry", "INPUT"), ("Geometry", "OUTPUT")]:
        g.interface.new_socket(name=label1, in_out=io, socket_type="NodeSocketGeometry")

    def node(k, x, y):
        n = g.nodes.new(k)
        n.location = (x, y)
        return n

    link = g.links.new
    a = node("NodeGroupInput", -650, 200)
    b = node("NodeGroupOutput", 400, 200)
    i = node("GeometryNodeInstanceOnPoints", 130, 200)
    rot = node("GeometryNodeInputNamedAttribute", -640, -340)
    rot.data_type = "FLOAT"
    rot.inputs["Name"].default_value = "yaw"
    xyz = node("ShaderNodeCombineXYZ", -260, -330)
    link(rot.outputs[0], xyz.inputs[2])
    link(xyz.outputs[0], i.inputs["Rotation"])
    join = node("GeometryNodeJoinGeometry", -170, -30)
    for j, asset in enumerate([master, leg]):
        m = node("GeometryNodeObjectInfo", -640, 60 - 185 * j)
        m.inputs["Object"].default_value = asset
        link(m.outputs["Geometry"], join.inputs[0])
    link(join.outputs[0], i.inputs["Instance"])
    link(a.outputs[0], i.inputs[0])
    link(i.outputs[0], b.inputs[0])
    o.modifiers.new(name, "NODES").node_group = g
    return o


master.hide_render = leg.hide_render = True
master.hide_set(True)
leg.hide_set(True)
cloud = instances("Reserved seating • yaw + block + row + seat", seats)
group("04 • Crown | trussed canopy")


def skin(a):
    return (
        54 * (1 if cos(a) > 0 else -1) + 45 * cos(a),
        34 * (1 if sin(a) > 0 else -1) + 45 * sin(a),
    )


for r, z in [(44.5, 25.4), (44.5, 31.7), (40, 30.5), (50, 32.3)]:
    loop(rail, r, z, 0.21)
band(iron, 40, 30.5, 50, 32.3)
band(dark, 40, 30.5, 40, 29.96)
band(dark, 40, 29.96, 50, 31.5)
band(window, 45, 24.8, 45, 30.4)
for i in range(8):
    loop(iron, 44.85, 25 + 0.65 * i, 0.057)
for s in [-1, 1]:
    for x in range(-54, 55, 6):
        path(
            rail,
            [(x, s * 78.5, 24.1), (x, s * 74, 30), (x, s * 78.5, 28.7), (x, s * 84, 31.6)],
            0.13,
        )
        tube(rail, (x, s * 78.5, 24), (x, s * 78.5, 31.2), 0.13)
    for y in range(-34, 35, 4):
        path(rail, [(s * 98.5, y, 24), (s * 94, y, 30), (s * 98.5, y, 29)], 0.15)
    # curved screen strip on ends
    box(rail, s * 93.4, 0, 27.67, 0.44, 69, 6.6)
    box(display, s * 93.1, 0, 27.67, 0.09, 68.7, 6.18)
    for j in range(-3, 4):
        for y in [-31, -24, 18, 25]:
            path(
                stripe,
                [
                    (s * 93, y, 26 + j * 0.4),
                    (s * 93, y + 3, 28 + j * 0.4),
                    (s * 93, y + 4, 27 + j * 0.4),
                    (s * 93, y + 6, 29 + j * 0.4),
                ],
                0.105,
            )
    label("3 D S T A D", (92.95 * s, 0, 27.7), (pi / 2, 0, -s * pi / 2), 2.8, led)
    for x in range(-50, 51, 10):
        box(rail, x, 73.9 * s, 27.75, 3.36, 0.5, 1.88)
        for u in range(6):
            for v in range(3):
                box(
                    lamp, x + (u - 2.5) * 0.52, 73.63 * s, 27.75 + (v - 1) * 0.55, 0.415, 0.1, 0.446
                )
    for y in range(-30, 31, 10):
        box(lamp, 92.9 * s, y, 24.4, 1, 2.45, 0.46)
flush("Cantilever, display walls and lamp banks")
group("05 • Twisted titanium envelope")
# Rounded rectangle arc length parameter; alternating rows of rhombi
P = []
profile2 = ring(49, 0, 96)
for a, b in zip(profile2, profile2[1:] + profile2[:1]):
    A = Vector(a)
    B1 = Vector(b)
    D = (B1 - A).length
    for j in range(round(D / 0.32)):
        P.append(A.lerp(B1, j / round(D / 0.32)))


def skinpoint(u, v, offset=0):
    u %= 1
    pos = u * len(P)
    i = int(pos)
    p = P[i].lerp(P[(i + 1) % len(P)], pos - i)
    norm = (P[(i + 6) % len(P)] - P[i - 6]).cross(Vector((0, 0, 1))).normalized()
    phase = 4 * pi * u + 0.62
    z = 4 + v * (27 + 3.25 * sin(phase))
    return p + norm * (offset + 3 * sin(pi * v) - 2.55 * sin(phase + v * 3.14)) + Vector((0, 0, z))


band(window, 47, 0, 47, 29)
band(rail, 44, 0, 47, 0)
for i in range(300):
    u = i / 300
    a, b, c, d = (
        skinpoint(u, 0),
        skinpoint(u + 1 / 300, 0),
        skinpoint(u + 1 / 300, 1),
        skinpoint(u, 1),
    )
    face(window, a, b, c, d)
    tube(iron, a, a - Vector((0, 0, 4)), 0.11)
    tube(al, d, c, 0.26)
    tube(rail, a, b, 0.28)
    for j in range(21):
        U = u + (j % 2) * 0.5 / 300
        v = j / 20
        size = 0.989 - 0.62 * max(0, sin(U * 8 * pi + v * 3)) ** 2 * sin(v * pi) ** 2

        def panel(dx, dy):
            return skinpoint(U + dx * size / 600, max(0, min(1, v + dy * size / 20)), 0.23)

        face(al if (i + j) % 7 else iron, panel(-1, 0), panel(0, -1), panel(1, 0), panel(0, 1))
flush("Shifting diamond rainscreen • 6300 panels")
group("06 • District")
box(stone, 0, 0, -0.34, 1300, 1300, 0.26)
for r in [56, 57, 65, 78, 81, 93, 95]:
    loop(iron, r, -0.23, 0.095)
for i in range(55):
    a = 2 * pi * i / 55
    d = random.uniform(165, 240)
    x = d * cos(a)
    y = d * sin(a)
    h = random.uniform(13, 69)
    w = random.uniform(13, 26)
    box(random.choice([stone, iron, dark]), x, y, h / 2, w, 19, h)
    box(rail, x, y, h, w - 1, 18, 0.21)
    for j in range(int(h / 3)):
        box(window, x, y, j * 3 + 1.4, w + 0.06, 19.1, 1.36)
flush("Perimeter • skyline")
tree = mat("Hornbeam", "474634", grain=("282520", 3))
for i in range(112):
    a = random.random() * pi * 2
    d = random.uniform(115, 149)
    x = 1.14 * d * cos(a)
    y = d * sin(a)
    z = random.uniform(3, 7)
    if abs(x) < 109 and abs(y) < 88:
        continue
    tube(rail, (x, y, -0.3), (x, y, z), 0.18)
    for j in range(6):
        p = Vector(
            (
                x + random.uniform(-1.4, 1.4),
                y + random.uniform(-1.3, 1.3),
                z + random.uniform(-1.3, 1.4),
            )
        )
        t = p + Vector((0, 0, 2))
        b = p - Vector((0, 0, 1.45))
        r = [
            p
            + Vector(
                (
                    cos(k * pi / 4) * random.uniform(1.2, 2),
                    sin(k * pi / 4) * random.uniform(1.3, 1.9),
                    random.uniform(-0.8, 0.8),
                )
            )
            for k in range(8)
        ]
        for k in range(8):
            face(tree, t, r[k - 1], r[k])
            face(tree, b, r[k], r[k - 1])
flush("Plaza trees")
group("07 • Lighting")
light("Pitch • softbox", (0, 0, 54), (0, 0, 0), 35500, 43)
for s in (-1, 1):
    for x in [-40, 0, 40]:
        light("Stadium wash", (x, s * 69, 28), (x, s * 16, 0), 5600, 10, "eeeaff")
    light("End screen bounce", (94 * s, 0, 27), (s * 76, 0, 14), 1400, 22, "ff3244")
    light("Plaza • rake", (s * 145, -63, 47), (s * 91, -35, 3), 295000, 4, "ffdbad", "SPOT")
    light("Diagonal • key", (s * 96, s * 88, 70), (s * 61, s * 32, 0), 335000, 6, "ffdcac", "SPOT")
light("Moon", (-88, 12, 110), (-100, 20, 0), 168000, 80, "809fff")
light("Plaza • approach", (-36, -146, 26), (-40, -77, 12), 152000, 4, "ffd19d", "SPOT")
light("Kickoff • centre spot", (6, 1, 49), (0, 0, 0), 96000, 13, "fffcd9", "SPOT")
light("Plaza • west", (16, 146, 52), (5, 84, 0), 148000, 5, "ffd7ac", "SPOT")
light("Facade • grazing", (76, -146, 27), (51, -68, 10), 156000, 6, "ffe1be", "SPOT")
light("West • sidelight", (-45, 6, 42), (10, 48, 5), 41500, 8, "ffefd7", "SPOT")
group("08 • Journey")
cam = obj("Journey", B.data.cameras.new("Cinema • 36 mm gate"))
S.camera = cam
animate(S, cam, seats, blue)
S.frame_set(1)
for a in B.context.screen.areas:
    if a.type == "VIEW_3D":
        a.spaces.active.region_3d.view_perspective = "CAMERA"
        a.spaces.active.clip_end = 2000
        a.spaces.active.overlay.show_overlays = False
B.context.preferences.filepaths.save_version = 0
B.ops.wm.save_as_mainfile(filepath=os.path.abspath("assets/stadium.blend"), compress=True)
