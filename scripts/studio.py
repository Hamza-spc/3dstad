import bpy as b, os, json
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

b.ops.wm.read_factory_settings(use_empty=True)
s = b.context.scene
s.world = b.data.worlds.new("Seamless")
s.world.use_nodes = True
s.world.node_tree.nodes["Background"].inputs[0].default_value = (0.38, 0.38, 0.4, 1)


def mat(name, c, metal=0, r=0.42):
    m = b.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes["Principled BSDF"].inputs
    p["Base Color"].default_value = (c, c, c, 1)
    p["Metallic"].default_value = metal
    p["Roughness"].default_value = r
    return m


def box(name, loc, dim, bevel, m):
    b.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = b.context.object
    o.name = name
    o.dimensions = dim
    b.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m)
    a = o.modifiers.new("Radius", "BEVEL")
    a.width = bevel
    a.segments = 8
    a.harden_normals = True
    o.modifiers.new("Normals", "WEIGHTED_NORMAL")


alu = mat("Anodized", 0.62, 0.78)
black = mat("Bezel", 0.003, 0.21, 0.22)
paper = mat("Cyclorama", 0.45)
box("Table", (0, 0.08, -0.064), (1.5, 0.73, 0.12), 0.058, mat("Snow", 0.83))
box("Backdrop", (0, 1.2, 1), (6, 0.04, 4), 0.01, paper)
box("Stand", (0, 0.046, 0.138), (0.152, 0.019, 0.27), 0.006, alu)
box("Foot", (0, 0.039, 0.001), (0.152, 0.19, 0.01), 0.0049, alu)
box("Display", (0, 0.017, 0.301), (0.672, 0.036, 0.395), 0.009, alu)
box("Bezel", (0, -0.002, 0.301), (0.67, 0.008, 0.393), 0.0039, black)


def aim(o, t):
    o.rotation_euler = (Vector(t) - o.location).to_track_quat("-Z", "Y").to_euler()


for loc, power, r in [
    ((-0.9, -0.45, 0.75), 29, 0.7),
    ((1.1, 0.42, 0.94), 48, 0.65),
    ((0, 0.1, 1.4), 12, 1.2),
]:
    b.ops.object.light_add(type="AREA", location=loc)
    o = b.context.object
    o.data.energy = power
    o.data.size = r
    aim(o, (0, 0, 0.25))
b.ops.object.camera_add(location=(-0.42, -1.58, 0.33))
cam = b.context.object
s.camera = cam
cam.data.lens = 64
aim(cam, (0, 0, 0.259))
s.render.engine = "CYCLES"
s.cycles.samples = 5
s.cycles.use_denoising = True
s.cycles.max_bounces = 2
s.render.resolution_x = 1920
s.render.resolution_y = 1080
s.render.resolution_percentage = 100
s.render.filepath = os.path.abspath("assets/studio.png")
b.context.view_layer.update()


def point(x, z):
    u, v, _ = world_to_camera_view(s, cam, Vector((x, -0.006, 0.301 + z)))
    return [1920 * u, 1080 * (1 - v)]


json.dump(
    [point(x, z) for x, z in [(-0.32, 0.18), (0.32, 0.18), (0.32, -0.18), (-0.32, -0.18)]],
    open("data/studio.json", "w"),
)
b.context.preferences.filepaths.save_version = 0
b.ops.wm.save_as_mainfile(filepath=os.path.abspath("assets/studio.blend"))
b.ops.render.render(write_still=True)
