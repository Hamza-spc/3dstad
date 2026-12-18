"""Reopen each venue and compare its evaluated Blender instances to the web layout."""
from pathlib import Path
import json
import math
import bpy
from mathutils import Vector

root = Path(__file__).resolve().parents[1]
total = 0
for venue in json.loads((root / "website/lib/morocco.json").read_text()):
    slug = venue["id"]
    bpy.ops.wm.open_mainfile(filepath=str(root / "assets/venues" / (slug + ".blend")))
    scene = bpy.context.scene
    for name in ("bowl", "roof", "district", "shell"):
        assert len(scene.objects[name].data.polygons) > 0
    assert not any(i.source == "FILE" and not i.packed_file for i in bpy.data.images)
    layout = root / "website/public/venues" / (slug + "-layout.json")
    banks = {s["block"]: s for s in json.loads(layout.read_text())}
    clouds = {o.name:o.data for o in scene.objects if o.name.startswith(("primary •", "secondary •", "club •", "press •"))}
    assert len(clouds) == len(venue.get("upholstery", ["primary", "secondary"]))
    found = set()
    for title,cloud in clouds.items():
        block, row, number, yaw = (cloud.attributes[k].data for k in ("block","row","seat","yaw"))
        for i, v in enumerate(cloud.vertices):
            b, r, n = block[i].value, row[i].value, number[i].value
            s = banks[b]
            size = s["counts"][r-1]
            assert 1 <= n <= size
            if "finishes" in s:
                index = int(s["finishes"][r-1][n-1])
                assert title.split()[0] == ["primary","secondary","club","press"][index]
            a, side, c, d = (Vector(p) for p in s["corners"])
            t = (r-.5)/len(s["counts"])
            start = a.lerp(c, t)
            edge = side.lerp(d, t) - start
            assert abs(yaw[i].value - math.atan2(-edge.y, -edge.x)) < 1e-4
            u = (.825 + (n-.5)*(edge.length-1.65)/size)/edge.length
            expected = (start+edge*u).to_3d()
            expected.z = s["z"] + (r-1)*s["rise"]
            assert (v.co - expected).length < .0001
            found.add((b,r,n))
    assert len(found) == venue["capacity"]
    counts = {k:0 for k in clouds}
    graph = bpy.context.evaluated_depsgraph_get()
    for item in graph.object_instances:
        if not item.is_instance or item.object.name not in clouds:
            continue
        name = item.object.name
        i = counts[name]
        m = item.matrix_world
        assert (clouds[name].vertices[i].co - m.translation).length < .0001
        angle = clouds[name].attributes["yaw"].data[i].value
        assert abs(math.cos(angle)-m[0][0]) < .00001
        assert abs(math.sin(angle)-m[1][0]) < .00001
        counts[name] += 1
    assert sum(counts.values()) == len(found)
    print(slug, len(found), "chairs and transforms verified", flush=True)
    total += len(found)
assert total == 377957
