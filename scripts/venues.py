"""Build all five parametric envelopes and districts in stadium metres.
Run with Python to export the web meshes. Blender also builds editable venues
and renders the match selector from the same geometry. See README.md.
"""

import os, sys, math, random, json, struct, gzip
from math import pi, sin, cos, sqrt
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "website/public/venues"
THEMES = json.loads((ROOT / "website/lib/venues.json").read_text())
TAU = 2 * pi


def rgb(c):
    return tuple(bytes.fromhex(c.lstrip("#")))


def tint(c, t):
    return tuple(min(255, round(t * v)) for v in c)


def add(a, b, s=1):
    return tuple(u + s * v for u, v in zip(a, b))


def cross(a, b):
    return (
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    )


def unit(v):
    d = max(0.00001, sqrt(sum(k * k for k in v)))
    return tuple(k / d for k in v)


def face(m, *points):
    faces.append((m, points))


def box(m, x, y, z, w, d, h, a=0):
    ux, uy = cos(a) * w / 2, sin(a) * w / 2
    vx, vy = -sin(a) * d / 2, cos(a) * d / 2
    q = [
        (x + ux * i + vx * j, y + uy * i + vy * j, z + h * k / 2)
        for k in (-1, 1)
        for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]
    ]
    face(m, *q[4:])
    face(m, *q[3::-1])
    for j in range(4):
        n = (j + 1) % 4
        face(m, q[j], q[n], q[n + 4], q[j + 4])


def beam(m, a, b, w, sides=4):
    v = unit(add(b, a, -1))
    r = unit(cross(v, (0, 0, 1) if abs(v[2]) < 0.98 else (1, 0, 0)))
    t = cross(v, r)
    offsets = [
        tuple(
            w * (x * cos(i * TAU / sides) + y * sin(i * TAU / sides))
            for x, y in zip(r, t)
        )
        for i in range(sides)
    ]
    for i, u in enumerate(offsets):
        p = offsets[i - 1]
        face(m, add(a, p), add(a, u), add(b, u), add(b, p))


def ring(u, r, z):
    # 32 + 20 straight bays and four 20-bay quadrants.
    v = (u % 1) * 184
    for i in range(4):
        x, y = [(54, 34), (-54, 34), (-54, -34), (54, -34)][i]
        if v < 20:
            a = (i + v / 20) * pi / 2
            return x + r * cos(a), y + r * sin(a), z
        v -= 20
        n = 32 if i % 2 == 0 else 20
        if v < n:
            return [
                (54 - 108 * v / n, 34 + r, z),
                (-54 - r, 34 - 68 * v / n, z),
                (-54 + 108 * v / n, -34 - r, z),
                (54 + r, -34 + 68 * v / n, z),
            ][i]
        v -= n
    return (54 + r, 34, z)


def band(m, r, z, R, Z, n=184):
    for i in range(n):
        a, b = i / n, (i + 1) / n
        face(m, ring(a, r, z), ring(b, r, z), ring(b, R, Z), ring(a, R, Z))


def loop(m, r, z, h=0.2):
    band(m, r, z, r, z + h)


def facade():
    # Glazed podium, illuminated entries and support columns.
    band("glass", 46.8, 0, 46.8, 30)
    band("charcoal", 44.9, 25, 46.9, 29)
    for z in [3.7, 8.3, 13.4, 18.2, 23.4, 28.7]:
        loop("alloy", 47, z, 0.42)
    for i in range(184):
        u = i / 184
        beam("silver", ring(u, 47, 0), ring(u, 47, 29), 0.17)
        if i % 4 == 0:
            face(
                "warm",
                ring(u, 47.2, 0.1),
                ring(u + 0.009, 47.2, 0.1),
                ring(u + 0.009, 47.2, 3.1),
                ring(u, 47.2, 3.1),
            )
            beam("line", ring(u - 0.003, 47.6, 3.6), ring(u + 0.013, 47.6, 3.6), 0.14)
    if style == 0:
        # Diamond pillows with individually raised centers and white seams.
        def skin(u, v, offset=0):
            return ring(
                u,
                48.1 + 4.3 * sin(pi * v) + offset,
                4 + v * (26 + 1.2 * cos(TAU * 2 * u)),
            )

        for i in range(100):
            for j in range(11):
                u = (i + (j % 2) / 2) / 100
                v = j / 10
                edges = [
                    skin(u + du, max(0, min(1, v + dv)))
                    for du, dv in [(-0.0049, 0), (0, -0.098), (0.0049, 0), (0, 0.098)]
                ]
                top = skin(u, v, 0.62)
                for k in range(4):
                    face(
                        "snow" if j in (1, 9) else ("p" if (i + j) % 4 else "neon"),
                        edges[k - 1],
                        edges[k],
                        top,
                    )
        loop("line", 48, 3.55, 0.35)
    if style == 1:
        # Folded glass fins with a rolling top edge.
        for i in range(184):
            a, b = i / 184, (i + 1) / 184

            def sail(u):
                return 29 + 2.6 * sin(TAU * 4 * u)

            A, B = ring(a, 47.6, 3.8), ring(b, 47.6, 3.8)
            C, D = ring(b, 54, sail(b)), ring(a, 54, sail(a))
            face("deep", A, B, C, D)
            face("p", A, ring(a, 57, sail(a) + 0.35), D)
            beam("snow" if i % 4 == 0 else "neon", A, ring(a, 57, sail(a) + 0.35), 0.33)
            beam("line", D, C, 0.19)
        for z in [10, 17, 24]:
            loop("ice", 48 + z * 0.27, z, 0.14)
    if style == 2:
        # Graphite stepped sleeve and continuous sawtooth gold truss.
        for i in range(4):
            r = 49 + 1.45 * i
            band("s", r - 2, 4 + i * 6, r, 10 + i * 6, 46)
            band("charcoal", r, 10 + i * 6, r + 1, 10 + i * 6, 46)
            band("p" if i % 2 else "alloy", r, 9.52 + i * 6, r, 10 + i * 6, 46)
        for i in range(46):
            a, b = i / 46, (i + 1) / 46
            top = ring((a + b) / 2, 56, 29)
            for u in (a, b):
                beam("p", ring(u, 49, 2), top, 0.88)
                beam("neon", ring(u, 49.8, 2), add(top, (0, 0, 0.74)), 0.14)
            beam("p", ring(a, 56, 28.8), ring(b, 56, 28.8), 0.46)
        loop("line", 47.45, 3.7, 0.4)
    if style == 3:
        # Planted concourses and white, stepped cantilevers.
        for j in range(4):
            z = 6 + j * 6.7
            r = 55.8 - j * 1.75
            band("alloy", 47, z - 0.48, r, z - 0.48)
            band("snow", r, z - 0.48, r, z + 0.4)
            band("p", r, z + 0.4, r, z + 1.8)
            band("leaf", r, z + 1.8, r - 2.5, z + 1.8)
            band("silver", r - 2.5, z + 0.5, 47, z + 0.5)
            loop("line", r + 0.01, z - 0.19, 0.18)
            for i in range(92):
                a = i / 92
                beam("snow", ring(a, 48.3, z + 1), ring(a + 0.004, 48.3, z + 6.6), 0.2)
                if i % 4 != 0:
                    tree(*ring(a, r - 1, z + 1.55), 2.05 + (i % 3) * 0.37, "round")
    if style == 4:
        # Paired coloured ribbons weave around vertical bronze louvers.
        for i in range(184):
            a, b = i / 184, (i + 1) / 184
            beam("bronze", ring(a, 47.9, 1), ring(a, 48.1, 29), 0.38)
            for k in range(2):

                def wave(u, delta):
                    v = TAU * 5 * u + pi * k
                    return ring(u, 51 + 2.25 * cos(v), 16.7 + 7.2 * sin(v) + delta)

                face(
                    "s" if k else "p", wave(a, -4), wave(b, -4), wave(b, 4), wave(a, 4)
                )
                for h in (-4, 4):
                    beam("lime" if k else "neon", wave(a, h), wave(b, h), 0.18)
        loop("s", 48.7, 3.92, 1.32)
        loop("p", 48.7, 28.2, 1.29)


def crown():
    # Removable overhead structure. Hide in the ticket picking view.
    for i in range(184):
        a, b = i / 184, (i + 1) / 184

        def rim(u, side):
            phase = TAU * u
            inner = [35, 33, 37, 32 + 2.55 * cos(phase * 23), 35][style]
            outer = [49.5, 56.8, 56, 52.6, 52][style]
            z = [
                32 + 1.4 * cos(2 * phase),
                38.5 + 4 * sin(4 * phase),
                32.9,
                35 + 2.1 * cos(23 * phase),
                34.5 + 2.6 * cos(phase * 2),
            ][style]
            return ring(
                u,
                outer if side else inner,
                z if side else z + [0.9, -2, 0.7, 1.1, 1][style],
            )

        A, B, C, D = rim(a, 0), rim(b, 0), rim(b, 1), rim(a, 1)
        roof = ["snow", "ice", "s", "snow", "p"][style]
        if style == 2 and i % 8 < 2:
            roof = "p"
        if style == 4 and i % 8 < 3:
            roof = "s"
        face(roof, A, D, C, B)
        face("charcoal", A, B, add(B, (0, 0, -1.25)), add(A, (0, 0, -1.25)))
        face("p", D, ring(a, 47, 27), ring(b, 47, 27), C)
        beam("line", A, B, 0.15)
        beam("p" if style != 4 else "s", D, C, 0.39)
        beam("alloy" if style != 2 else "p", A, D, 0.12 if i % 4 else 0.27)
        if not i % 2:
            beam("lamp", add(A, (0, 0, -1)), add(B, (0, 0, -1)), 0.19)
    if style == 1:
        for i in range(8):
            u = (i + 0.5) / 8
            tip = ring(u, 56, 52 + (i % 2) * 6)
            beam("snow", ring(u, 58, 0), tip, 0.67, 6)
            for offset in [-0.042, -0.026, -0.012, 0.012, 0.026, 0.042]:
                beam(
                    "ice",
                    tip,
                    ring(u + offset, 34, 36.65 + 4 * sin(TAU * 4 * (u + offset))),
                    0.107,
                )
            beam("neon", tip, add(tip, (0, 0, 1.65)), 0.4)
    if style == 2:
        for x in [-71, 71]:
            for y in [-68, 68]:
                for dx in [-3, 3]:
                    beam("s", (x + dx * 2, y, 23), (x + dx, y, 45), 0.58)
                box("s", x, y, 45, 16, 1.8, 5.3)
                for u in range(10):
                    for v in [-1, 0, 1]:
                        box(
                            "lamp",
                            x + 1.5 * (u - 4.5),
                            y,
                            45 + 1.44 * v,
                            1.18,
                            1.93,
                            1.03,
                        )
    if style == 4:
        for sign in (-1, 1):
            prev = None
            for i in range(49):
                x = -92 + 184 * i / 48
                arch = (
                    x,
                    sign * (66 + 19 * sin(pi * i / 48)),
                    4 + 46 * sin(pi * i / 48),
                )
                if prev:
                    beam("p", prev, arch, 1.28, 8)
                    beam(
                        "neon",
                        add(prev, (0, sign * 1.17, 0)),
                        add(arch, (0, sign * 1.17, 0)),
                        0.15,
                    )
                if i % 3 == 0 and 5 <= i <= 43:
                    beam("silver", arch, (x, sign * 76, 32), 0.115)
                prev = arch


def tree(x, y, z, h, kind):
    tip = z + h * 0.7
    beam("wood", (x, y, z), (x, y, tip), 0.033 * h)
    if kind == "palm":
        for i in range(11):
            a = i * 2.4
            b = (x, y, tip)
            t = (h * 0.38 * cos(a), h * 0.38 * sin(a), h * (0.15 - 0.03 * i))
            c = add(b, t)
            m = add(add(b, t, 0.48), (0, 0, 0.134 * h))
            r = (-0.053 * h * sin(a), 0.053 * h * cos(a), 0)
            face("leaf", b, add(m, r), c, m)
            face("fern", b, m, c, add(m, r, -1))
        return
    radius = h * (0.14 if kind == "spire" else 0.33)
    center = z + h * 0.58
    for j in range(6):
        a, b = j * TAU / 6, (j + 1) * TAU / 6

        def pt(v, t, s):
            return x + radius * s * cos(v), y + radius * s * sin(v), center + h * t

        A, B = pt(a, -0.22, 0.67), pt(b, -0.22, 0.67)
        C, D = pt(b, 0.08, 1), pt(a, 0.08, 1)
        face("leaf", A, B, C, D)
        face("fern" if j % 2 else "crown", C, D, (x + 0.05 * h, y, z + h))
        face("pine", B, A, (x, y, center - h * 0.29))


def district():
    rand = random.Random(481 + style)
    # Paved public realm, ring boulevard, lane lines and paths to the gates.
    band("paving", 44, -0.14, 79, -0.14)
    band("asphalt", 79, -0.13, 94, -0.13)
    band("paving", 94, -0.14, 148, -0.14)
    band("street", 148, -0.15, 232, -0.15)
    if blender:
        box("asphalt", 0, 0, -0.38, 1550, 1550, 0.12)
    for d in [57, 58, 62, 75, 77, 79.3, 93.7, 96, 102, 125]:
        band("curb", d, -0.1, d + 0.24, -0.1)
    for i in range(184):
        u = i / 184
        for r in [83.2, 89.8]:
            face(
                "paint",
                ring(u, r, -0.08),
                ring(u + 0.0024, r, -0.08),
                ring(u + 0.0024, r + 0.15, -0.08),
                ring(u, r + 0.15, -0.08),
            )
        if i % 8 == 4:
            for j in range(8):
                r = 79.65 + 1.8 * j
                face(
                    "paint",
                    ring(u - 0.003, r, -0.09),
                    ring(u + 0.003, r, -0.09),
                    ring(u + 0.003, r + 0.86, -0.09),
                    ring(u - 0.003, r + 0.86, -0.09),
                )
            for d in [-0.005, 0.005]:
                beam("curb", ring(u + d, 48, 0), ring(u + d, 78, 0), 0.088)
        if i % 4 == 1:
            x, y, z = ring(u, 76, 0)
            beam("steel", (x, y, 0), (x, y, 6), 0.099)
            box("lamp", x, y, 6, 0.54, 0.54, 0.72)
            box("steel", x, y, 6.45, 0.72, 0.72, 0.16)
        if i % 3 == 0 and i % 8 != 4:
            lane = rand.choice([81.3, 85, 88, 92])
            x, y, z = ring(u, lane, 0)
            d = add(ring(u + 0.002, lane, 0), (x, y, 0), -1)
            a = math.atan2(d[1], d[0]) + pi * (lane < 86)
            box(
                rand.choice(["silver", "charcoal", "silver", "deep", "steel"]),
                x,
                y,
                0.5,
                4.5,
                1.84,
                1.05,
                a,
            )
            box("glass", x, y, 1.14, 2.48, 1.66, 0.67, a)
            for s in [-1, 1]:
                box(
                    "warm",
                    x + 2.27 * cos(a) - s * 0.61 * sin(a),
                    y + 2.27 * sin(a) + s * 0.61 * cos(a),
                    0.62,
                    0.11,
                    0.46,
                    0.23,
                    a,
                )
    for i in range(23):
        u = i / 23
        lo, hi = u - 0.015, u + 0.015
        # Separate garden islands, reflecting basins and ribbons of architectural light.
        water = (
            (style == 1 and i % 3 != 0)
            or (style == 3 and i % 4 == 0)
            or (style == 0 and i % 6 == 0)
        )
        for j in range(6):
            a, b = lo + j * 0.005, lo + (j + 1) * 0.005
            face(
                "pool" if water else "hedge",
                ring(a, 62, 0.08),
                ring(b, 62, 0.08),
                ring(b, 73, 0.08),
                ring(a, 73, 0.08),
            )
            for r in (62, 73):
                beam(
                    "ice" if water else "stone", ring(a, r, 0.18), ring(b, r, 0.18), 0.2
                )
            if water:
                beam("ice", ring(a, 65, 0.115), ring(a, 70, 0.115), 0.07)
            elif style == 2 and j == 2:
                tip = ring(a, 67, 9)
                for d in (-0.005, 0.005):
                    beam("p", ring(a + d, 67, 0), tip, 0.66)
            else:
                tree(
                    *ring(a + 0.002, rand.uniform(65.3, 69.7), 0.12),
                    rand.uniform(6, 11.8),
                    ["spire", "round", "spire", "round", "palm"][style]
                )
        if i % 2 == 0:
            for j in range(2):
                x, y, z = ring(u + j * 0.008, 58, 0)
                beam("silver", (x, y, 0), (x, y, 10.4), 0.09)
                face(
                    "p" if j == 0 else "s",
                    (x, y, 10.4),
                    (x + 2.92, y + 0.92, 10.1),
                    (x + 2.92, y + 0.92, 8.2),
                    (x, y, 8.5),
                )
        for j in range(6 if style == 3 else 4):
            tree(
                *ring(u - 0.017 + 0.006 * j, rand.randint(96, 101), 0),
                rand.uniform(7.5, 14),
                "palm" if style == 4 else "round"
            )
    for s in [-1, 1]:
        for i in range(12):
            x = -133 + i * 24
            tower(x, s * 151, rand, False)
            if i % 2 == 0:
                tower(x, s * 194, rand, False)
        for j in range(10):
            y = -118 + 26 * j
            tower(s * 174, y, rand, True)
            if j % 2:
                tower(s * 217, y, rand, True)


def tower(x, y, rand, side):
    w = rand.uniform(14, 21)
    d = rand.uniform(14, 24)
    h = rand.randint(3, [9, 15, 7, 6, 10][style]) * 3.7
    # Keep the camera's sight line clear near the front of the forecourt.
    if (abs(x) < 180 and y < 0) or abs(y) < 130:
        h = min(h, 27)
    brick = (
        ["slate", "tower", "brick", "stone", "terra"][style]
        if rand.random() > 0.22
        else "glass"
    )
    box(brick, x, y, h / 2, w, d, h)
    box("steel", x, y, h + 0.21, w + 0.66, d + 0.66, 0.52)
    box("glass", x, y, h + 1, w * 0.54, d * 0.64, 1.5)
    for i in range(3):
        box("alloy", x - 3 + 3 * i, y, h + 2.02, 2, 3, 0.55)
    for k in range(1, int(h / 3.7) + 1):
        z = k * 3.7 - 1.8
        windows = ["window", "window", "window", "warm", "ice"]
        for s in [-1, 1]:
            for t in [-0.30, -0.15, 0, 0.15, 0.3]:
                light = rand.choice(windows) if rand.random() > 0.37 else "glass"
                if side:
                    box(
                        light,
                        x + s * (w * 0.5 + 0.04),
                        y + t * d,
                        z,
                        0.12,
                        d * 0.105,
                        1.34,
                    )
                else:
                    box(
                        light,
                        x + t * w,
                        y + s * (d * 0.5 + 0.04),
                        z,
                        w * 0.105,
                        0.12,
                        1.34,
                    )
    for j in range(-2, 3):
        if side:
            box(brick, x, y + j * d * 0.15 + d * 0.076, h / 2, w + 0.28, 0.57, h)
        else:
            box(brick, x + j * w * 0.15 + w * 0.076, y, h / 2, 0.57, d + 0.28, h)


def palette(theme):
    p, s = rgb(theme["primary"]), rgb(theme["secondary"])
    return dict(
        p=p,
        s=s,
        neon=rgb(theme["trim"]),
        deep=tint(p, 0.59),
        line=rgb("fff1dc"),
        silver=rgb("a8bad3"),
        ice=rgb("b2e7ff"),
        lime=rgb("5df199"),
        charcoal=rgb("222437"),
        glass=rgb("23324a"),
        lamp=rgb("fffffb"),
        snow=rgb("fffaf0"),
        bronze=rgb("b77a52"),
        steel=rgb("3b465c"),
        alloy=rgb("747d97"),
        wood=rgb("624739"),
        pine=rgb("12312c"),
        leaf=rgb("1d6747"),
        fern=rgb("48ac67"),
        crown=rgb("3a9359"),
        curb=rgb("85879a"),
        asphalt=rgb("1e2638"),
        paving=rgb("4c546a"),
        street=rgb("2e3445"),
        paint=rgb("ccd2cf"),
        stone=rgb("717d8b"),
        hedge=rgb("254739"),
        pool=rgb("177696"),
        slate=rgb("344360"),
        tower=rgb("224872"),
        brick=rgb("693e37"),
        terra=rgb("905141"),
        window=rgb("637499"),
        warm=rgb("ffce89"),
    )


def write_bin(name):
    data = bytearray()
    pack = struct.Struct("<hhhBBB").pack
    for material, verts in faces:
        color = colors[material]
        for j in range(1, len(verts) - 1):
            for x, y, z in [verts[0], verts[j], verts[j + 1]]:
                data.extend(
                    pack(round(x * 100), round(y * 100), round(z * 100), *color)
                )
    (WEB / (name + ".bin")).write_bytes(gzip.compress(data, compresslevel=6, mtime=0))
    print(name, len(data) // 27, "triangles", flush=True)


def build(index):
    global faces, style, colors
    style = index
    theme = THEMES[index]
    colors = palette(theme)
    if blender:
        setup_scene(theme)
    for part, fn in [("shell", facade), ("roof", crown), ("district", district)]:
        faces = []
        fn()
        if not blender:
            write_bin(theme["id"] + "-" + part)
        else:
            make_mesh(part)
    if blender:
        render_scene(theme)


indices = tuple(map(int, os.getenv("VENUES", "0,1,2,3,4").split(",")))
blender = "bpy" in sys.modules
if not blender:
    try:
        import bpy as B
    except ImportError:
        pass
    else:
        blender = True
if not blender:
    WEB.mkdir(exist_ok=True, parents=True)
    for i in indices:
        build(i)
    sys.exit(0)
import bpy as B
from mathutils import Vector


def linear(color):
    return tuple((i / 255) ** 2.2 for i in color) + (1,)


def finish(m, color, glow=0, metal=0, rough=0.44):
    m.use_nodes = True
    m.diffuse_color = linear(color)
    if m.node_tree.animation_data:
        m.node_tree.animation_data_clear()
    params = m.node_tree.nodes.get("Principled BSDF").inputs
    for k, v in [
        ("Base Color", linear(color)),
        ("Emission Color", linear(color)),
        ("Emission Strength", glow),
        ("Metallic", metal),
        ("Roughness", rough),
    ]:
        for link in list(params[k].links):
            m.node_tree.links.remove(link)
        params[k].default_value = v
    m.cycles.emission_sampling = "NONE"
    return m


def accent(q):
    b, r, n = q["block"], q["row"], q["seat"]
    return [
        r in [4, 13, 14] or (n + r) % 28 in (0, 1),
        (n + 2 * r) % 22 < 5,
        ((n - 1) // 5 + (r - 1) // 5) % 3 == 0,
        r in (3, 4, 9, 15),
        (b + (n - 1) // 8) % 2 == 0,
    ][style]


def setup_scene(theme):
    global scene, collection, materials
    B.ops.wm.open_mainfile(filepath=str(ROOT / "assets/stadium.blend"))
    scene = B.context.scene
    scene.frame_set(1)
    for ob in list(scene.objects):
        if ob.users_collection[0].name[:2] in ("05", "06"):
            B.data.objects.remove(ob, do_unlink=True)
    collection = B.data.collections.new("09 • " + theme["id"].title())
    scene.collection.children.link(collection)
    materials = {}
    for key, col in colors.items():
        power = {
            "lamp": 9,
            "warm": 1.75,
            "neon": 2.1,
            "line": 3.2,
            "lime": 2.3,
            "ice": 0.86,
            "p": 0.5,
            "s": 0.4,
            "deep": 0.36,
            "snow": 0.32,
            "window": 0.29,
            "pool": 0.25,
            "fern": 0.13,
            "leaf": 0.08,
            "crown": 0.14,
        }.get(key, 0.04)
        metal = (
            0.63
            if key in ("alloy", "steel", "bronze", "glass", "pool", "window")
            else 0.18
        )
        rough = 0.17 if key in ("glass", "pool", "window") else 0.44
        materials[key] = finish(
            B.data.materials.new(theme["id"] + " • " + key), col, power, metal, rough
        )
    for name, col, glow in [
        ("LED • vermilion", "p", 0.75),
        ("Jumbotron", "p", 1.65),
        ("Screen tone", "deep", 0.78),
    ]:
        finish(B.data.materials[name], colors[col], glow)
    for ob in scene.objects:
        if ob.name.startswith("End screen bounce"):
            ob.data.color = linear(colors["p"])[:3]
    source = next(o for o in scene.objects if o.name.startswith("Seat 01"))
    cloud = next(o for o in scene.objects if o.name.startswith("Reserved seating"))
    source2 = source.copy()
    source2.data = source.data.copy()
    collection.objects.link(source2)
    source2.name = "Seat 02 • accent"
    source2.hide_render = True
    source2.hide_set(True)
    finish(source.data.materials[0], colors["p"], 0.15, 0, 0.34)
    source2.data.materials[0] = finish(
        B.data.materials.new("Seat • contrast"), colors["s"], 0.12, 0, 0.34
    )
    items = json.loads((ROOT / "data/seats.json").read_text())
    cloud2 = cloud.copy()
    collection.objects.link(cloud2)
    group = cloud.modifiers[0].node_group.copy()
    for node in group.nodes:
        if node.type == "OBJECT_INFO" and node.inputs["Object"].default_value == source:
            node.inputs["Object"].default_value = source2
    cloud2.modifiers[0].node_group = group
    for idx, obj in enumerate([cloud, cloud2]):
        subset = [q for q in items if accent(q) == idx]
        mesh = B.data.meshes.new(["Primary", "Contrast"][idx] + " seating")
        mesh.from_pydata([q["position"] for q in subset], [], [])
        for key in ("yaw", "block", "row", "seat"):
            attr = mesh.attributes.new(key, "FLOAT" if key == "yaw" else "INT", "POINT")
            attr.data.foreach_set("value", [q[key] for q in subset])
        obj.data = mesh
    assert sum(len(o.data.vertices) for o in [cloud, cloud2]) == 30000
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (
        0.045,
        0.075,
        0.15,
        1,
    )
    scene.view_settings.exposure = -0.28
    light = B.data.lights.new("Sky bounce", "SUN")
    light.energy = 1.18
    light.angle = 0.19
    light.color = (0.62, 0.75, 1.0)
    sun = B.data.objects.new("District • sky bounce", light)
    collection.objects.link(sun)
    sun.rotation_euler = (0.5, -0.5, 0.32)
    for i in range(23):
        point = ring(i / 23, 59, 6)
        light = B.data.lights.new("Plaza lamps", "POINT")
        light.energy = 2150
        light.shadow_soft_size = 2.6
        light.color = (1, 0.67, 0.37)
        ob = B.data.objects.new("Plaza lamp", light)
        collection.objects.link(ob)
        ob.location = point
    cam = scene.camera
    cam.animation_data_clear()
    cam.data.animation_data_clear()
    cam.data.dof.use_dof = False
    cam.name = "Venue overview"
    yaw = math.radians([34, -27, 24, -36, 29][style])
    pitch = math.radians([35, 32, 34, 37, 31][style])
    point = Vector((0, 0, 3))
    cam.location = (
        point
        + Vector((sin(yaw) * cos(pitch), -cos(yaw) * cos(pitch), sin(pitch))) * 394
    )
    cam.rotation_euler = (point - cam.location).to_track_quat("-Z", "Y").to_euler()
    cam.data.lens = 39
    scene.frame_start = scene.frame_end = 1


def make_mesh(name):
    mesh = B.data.meshes.new(name)
    verts = []
    indices = []
    slots = []
    keys = list(materials)
    for m, points in faces:
        indices.append(tuple(range(len(verts), len(verts) + len(points))))
        verts.extend(points)
        slots.append(keys.index(m))
    mesh.from_pydata(verts, [], indices)
    for m in materials.values():
        mesh.materials.append(m)
    mesh.polygons.foreach_set("material_index", slots)
    mesh.update()
    ob = B.data.objects.new(name, mesh)
    collection.objects.link(ob)


def render_scene(theme):
    name = theme["id"]
    s = scene
    s.render.resolution_percentage = int(os.getenv("SCALE", "45"))
    s.cycles.samples = int(os.getenv("SPP", "4"))
    s.cycles.max_bounces = 2
    s.cycles.use_denoising = True
    s.cycles.use_adaptive_sampling = False
    p = B.context.preferences.addons["cycles"].preferences
    p.compute_device_type = "METAL"
    p.refresh_devices()
    for d in p.devices:
        d.use = d.type == "METAL"
    s.cycles.device = "GPU" if any(d.use for d in p.devices) else "CPU"
    s.cycles.denoising_use_gpu = s.cycles.device == "GPU"
    s.cycles.denoiser = "OPENIMAGEDENOISE"
    s.render.image_settings.file_format = "PNG"
    s.render.image_settings.color_mode = "RGB"
    s.render.filepath = str(ROOT / "renders/venues" / (name + ".png"))
    if os.getenv("SAVE"):
        B.context.preferences.filepaths.save_version = 0
        B.ops.wm.save_as_mainfile(
            filepath=str(ROOT / "assets/venues" / (name + ".blend")),
            compress=True,
            copy=True,
        )
    B.ops.render.render(write_still=True)
    print("RENDERED", name, flush=True)


for directory in ("assets/venues", "renders/venues"):
    (ROOT / directory).mkdir(exist_ok=True, parents=True)
for index in indices:
    build(index)
