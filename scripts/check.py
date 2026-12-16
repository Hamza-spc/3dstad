import bpy, json, math, collections
from mathutils import Vector

s = bpy.context.scene
seats = json.load(open("data/seats.json"))
assert len({q["id"] for q in seats}) == len(seats) == 30000
q = next(q for q in seats if q["id"] == "B114-R12-S10")
eye = Vector(q["position"]) + Vector((0, 0, 1.19))
s.frame_set(601)
graph = bpy.context.evaluated_depsgraph_get()
cloud = next(o for o in s.objects if o.name.startswith("Reserved seating"))
mesh = cloud.data
print("POINTS", len(mesh.vertices))
for i, v in enumerate(mesh.vertices):
    a = seats[i]
    assert (v.co - Vector(a["position"])).length < 0.0001
    for k in ["yaw", "row", "block", "seat"]:
        assert abs(mesh.attributes[k].data[i].value - a[k]) < 0.00001
cnt = collections.Counter()
for inst in graph.object_instances:
    if inst.is_instance:
        cnt[inst.object.name] += 1
assert cnt[cloud.name] == 30000
o = cloud.evaluated_get(graph)
g = o.evaluated_geometry()
print("EVALUATED", g)
print("VIEW ERROR", (s.camera.location - eye).length)
assert (s.camera.location - eye).length < 1e-4
assert not any(im.source == "FILE" and not im.packed_file for im in bpy.data.images)
assert len({tuple(q["position"]) for q in seats}) == 30000
# Match actual instance matrices against the point mesh in export order
checked = 0
for instance in graph.object_instances:
    if not instance.is_instance or instance.object.name != cloud.name:
        continue
    m = instance.matrix_world
    v = mesh.vertices[checked]
    assert (m.translation - v.co).length < 0.0001
    assert abs(math.cos(seats[checked]["yaw"]) - m[0][0]) < 0.00001
    assert abs(math.sin(seats[checked]["yaw"]) - m[1][0]) < 0.00001
    checked += 1
assert checked == 30000
print("INSTANCES CHECKED", checked)
a = json.load(open("data/camera.json"))
assert len(a) == s.frame_end
cam = s.camera
for i in range(880):
    s.frame_set(i + 1)
    x, y, z, yaw, tilt, focal, focus = a[i]
    assert (cam.location - Vector((x, y, z))).length < 0.0001, (i, cam.location, (x, y, z))
    assert (
        abs(cam.rotation_euler.z + math.radians(yaw)) < 1e-5
        and abs(cam.rotation_euler.x - math.radians(90 - tilt)) < 1e-5
    )
    assert abs(cam.data.lens - focal) < 1e-4
    if i >= 600:
        assert (cam.location - eye).length < 0.0001
for i in (600, 641, 682):
    s.frame_set(i + 1)
    view = cam.matrix_world.to_quaternion() @ Vector((0, 0, -1))
    hit, loc, *_ = s.ray_cast(bpy.context.evaluated_depsgraph_get(), cam.location, view)
    print("SIGHTLINE", i + 1, hit, loc, (loc - eye).length)
    assert hit and (loc - eye).length > 30
print("SCENE CHECKS PASSED")
