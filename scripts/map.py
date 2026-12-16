"""Isolate B114 and light the original instanced shells as a seat picker."""

import bpy, json, os

s = bpy.context.scene
s.frame_set(367)
cloud = next(o for o in s.objects if o.name.startswith("Reserved seating"))
for o in s.objects:
    if o.type not in ("CAMERA", "LIGHT"):
        o.hide_render = True
cloud.hide_render = False
items = [q for q in json.load(open("data/seats.json")) if q["block"] == 114]
mesh = bpy.data.meshes.new("114 • availability")
mesh.from_pydata([[x, y, z + 0.15] for x, y, z in [q["position"] for q in items]], [], [])
for k in ("yaw", "available"):
    a = mesh.attributes.new(k, "FLOAT", "POINT")
    a.data.foreach_set("value", [float(q[k]) for q in items])
cloud.data = mesh
for n in cloud.modifiers[0].node_group.nodes:
    if n.type == "INSTANCE_ON_POINTS":
        n.inputs["Scale"].default_value = (0.91, 0.83, 0.76)
    if n.type == "OBJECT_INFO" and n.inputs["Object"].default_value.name == "Pedestal":
        n.inputs["Object"].default_value = None
m = next(m for m in bpy.data.materials if "Polypropylene" in m.name)
nt = m.node_tree
nt.animation_data_clear()
p = nt.nodes["Principled BSDF"].inputs
a = nt.nodes.new("ShaderNodeAttribute")
a.attribute_type = "INSTANCER"
a.attribute_name = "available"
r = nt.nodes.new("ShaderNodeValToRGB")
r.color_ramp.elements[0].color = (0.009, 0.016, 0.027, 1)
r.color_ramp.elements[1].color = (0.13, 0.24, 0.46, 1)
nt.links.new(a.outputs["Fac"], r.inputs[0])
for k in ("Base Color", "Emission Color"):
    nt.links.new(r.outputs[0], p[k])
p["Emission Strength"].default_value = 0.44
p["Roughness"].default_value = 0.56
s.view_settings.exposure = -1.1
s.render.film_transparent = True
s.render.image_settings.file_format = "PNG"
s.render.image_settings.color_mode = "RGBA"
s.render.filepath = os.path.abspath("assets/availability.png")
s.cycles.samples = 8
s.cycles.max_bounces = 1
bpy.ops.render.render(write_still=True)
