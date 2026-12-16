"""Verify the editable variant files against the original seat inventory."""

import bpy
import math
import json
from mathutils import Vector
from pathlib import Path

root = Path(__file__).resolve().parents[1]
themes = json.loads((root / "website/lib/venues.json").read_text())
inventory = json.loads((root / "data/seats.json").read_text())
seats = {(s["block"], s["row"], s["seat"]): s for s in inventory}
for theme in themes:
    name = theme["id"]
    bpy.ops.wm.open_mainfile(filepath=str(root / "assets/venues" / (name + ".blend")))
    scene = bpy.context.scene
    assert all(scene.objects.get(k) for k in ["shell", "district", "roof"])
    clouds = {
        o.name: o.data for o in scene.objects if o.name.startswith("Reserved seating")
    }
    assert len(clouds) == 2
    visited = set()
    for data in clouds.values():
        for i, v in enumerate(data.vertices):
            key = tuple(
                data.attributes[k].data[i].value for k in ("block", "row", "seat")
            )
            q = seats[key]
            assert (v.co - Vector(q["position"])).length < 0.0001
            assert abs(data.attributes["yaw"].data[i].value - q["yaw"]) < 0.00001
            visited.add(key)
    assert len(visited) == len(seats) == 30000
    graph = bpy.context.evaluated_depsgraph_get()
    counts = {k: 0 for k in clouds}
    for item in graph.object_instances:
        if not item.is_instance or item.object.name not in clouds:
            continue
        key = item.object.name
        mesh = clouds[key]
        i = counts[key]
        transform = item.matrix_world
        yaw = mesh.attributes["yaw"].data[i].value
        assert (mesh.vertices[i].co - transform.translation).length < 0.0001
        assert (
            abs(math.sin(yaw) - transform[1][0]) < 0.00001
            and abs(math.cos(yaw) - transform[0][0]) < 0.00001
        )
        counts[key] += 1
    assert sum(counts.values()) == 30000
    assert not any(im.source == "FILE" and not im.packed_file for im in bpy.data.images)
    print(name, "verified 30000 seats", list(counts.values()), flush=True)
