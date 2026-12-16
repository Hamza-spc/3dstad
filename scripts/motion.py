import bpy, math, json
from math import sin, cos, radians, pi
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view


def ease(x):
    x = max(0, min(1, x))
    return x * x * x * (10 + x * (-15 + 6 * x))


def mix(a, b, u):
    return [x + (y - x) * u for x, y in zip(a, b)]


def orbit(x, y, z, yaw, tilt, d, f):
    a = radians(yaw)
    p = radians(tilt)
    return [x - sin(a) * cos(p) * d, y - cos(a) * cos(p) * d, z + sin(p) * d, yaw, tilt, f, d]


def shot(t, eye):
    start = orbit(0, 0, -17, -39, 43, 403, 39)
    top = orbit(0, 0, 0, 0, 90, 263, 30)
    stand = orbit(0, 60, 11, 0, 49, 101, 38)
    close = orbit(9, 49.4, 4.06, 0, 37, 26.4, 29)
    if t < 7:
        return mix(start, top, ease((t - 4.85) / 2.15))
    if t < 10.68:
        u = ease((t - 8.76) / 1.92)
        return orbit(0, 60 * u, 11 * u, 0, 90 - 41 * u, 263 - 162 * u, 30 + 8 * u)
    if t < 14.64:
        u = ease((t - 12.84) / 1.8)
        return orbit(
            9 * u, 60 - 10.6 * u, 11 - 6.94 * u, 0, 49 - 12 * u, 101 - 74.6 * u, 38 - 9 * u
        )
    if t < 24:
        u = ease((t - 22.36) / 1.64)
        p = mix(close, [*eye, 134, 6, 23, 48], u)
        p[2] += sin(u * pi) * 2.8
        return p
    return [*eye, 134 + 86 * ease((t - 24) / 3.25), 6 - 2 * sin(pi * ease((t - 24) / 3.25)), 23, 48]


def animate(S, cam, seats, blue):
    target = next(s for s in seats if s["id"] == "B114-R12-S10")
    eye = target["position"][:]
    eye[2] += 1.19
    cam.data.dof.use_dof = True
    cam.data.dof.aperture_fstop = 4
    cam.data.clip_end = 1500
    shader = blue.node_tree.nodes["Principled BSDF"].inputs
    for f, col in [
        (1, (0.55, 0.5, 0.44, 1)),
        (218, (0.55, 0.5, 0.44, 1)),
        (251, (0.009, 0.043, 0.255, 1)),
    ]:
        for k in ["Emission Color", "Base Color"]:
            shader[k].default_value = col
            shader[k].keyframe_insert("default_value", frame=f)
    # retain fine plastic bump but allow animation of the base
    for link in list(shader["Base Color"].links):
        blue.node_tree.links.remove(link)
    keys = []
    last = None
    for i in range(S.frame_end):
        p = shot(i / 25, eye)
        if p != last or i == 879:
            if keys and keys[-1][0] < i:
                keys.append((i, last))
            keys.append((i + 1, p))
            last = p
    for f, (x, y, z, a, t, l, d) in keys:
        cam.location = (x, y, z)
        cam.rotation_euler = (radians(90 - t), 0, -radians(a))
        cam.data.lens = l
        cam.data.dof.focus_distance = d
        for k in ("location", "rotation_euler"):
            cam.keyframe_insert(k, frame=f)
        for k in ("lens", "dof.focus_distance"):
            cam.data.keyframe_insert(k, frame=f)
    for t, name in [
        (0, "Reveal"),
        (2, "Bayern vs Dortmund"),
        (5, "Rise"),
        (7, "West stand"),
        (10.68, "Blocks"),
        (14.64, "Block 114"),
        (18, "Pair"),
        (22.36, "Dive"),
        (24, "Row 12"),
        (28, "Ticket"),
    ]:
        S.timeline_markers.new(name, frame=round(t * 25) + 1)
    projections = {}
    for f in [176, 268, 367]:
        S.frame_set(f)

        def screen(p):
            u, v, _ = world_to_camera_view(S, cam, Vector(p))
            return [round(u * 1920, 2), round((1 - v) * 1080, 2)]

        projections[f] = [
            dict(id=s["id"], xy=screen([*s["position"][:2], s["position"][2] + 0.64]))
            for s in seats
            if s["block"] in [112, 113, 114, 96, 97, 98, 99, 115, 212, 213, 214]
        ]
    json.dump(projections, open("data/screen.json", "w"))
    json.dump([shot(i / 25, eye) for i in range(880)], open("data/camera.json", "w"))
