"""Run from frontend after installing python-fcl==0.7.0.11 and numpy."""
import itertools
import json
from pathlib import Path
import subprocess
import tempfile

import fcl
import numpy as np


def geometry(meshes):
    vertices, triangles = [], []
    for points, indices in meshes:
        triangles.append(np.asarray(indices).reshape(-1, 3) + len(vertices))
        vertices.extend(points)
    if not vertices:
        raise ValueError("Componente sem geometria")
    model = fcl.BVHModel()
    model.beginModel()
    model.addSubModel(np.asarray(vertices), np.vstack(triangles).astype("int32"))
    model.endModel()
    return fcl.CollisionObject(model)


def check(folder, mission):
    objects, names = {}, {}
    for step in range(41):
        changed = set()
        for key, name, meshes in json.loads((folder / f"{mission}-{step}.json").read_text()):
            objects[key] = geometry(meshes)
            names[key] = name
            changed.add(key)
        for a, b in itertools.combinations(objects, 2):
            if not changed.intersection((a, b)):
                continue
            bus = names[a].startswith("bus-")
            supported = bus and names[b] != "hga-large" or {names[a], names[b]} == {"radiation-vault", "hga-large"}
            distance = fcl.distance(objects[a], objects[b], fcl.DistanceRequest(), fcl.DistanceResult())
            if (supported and distance > 0.00001) or (not supported and distance < 0.0005):
                raise ValueError(f"{mission} {step/40:.1%}: {a} / {b}, {distance*1000:.3f} mm")
    print(mission, len(objects), "componentes com malha, 41 posições aprovadas")


with tempfile.TemporaryDirectory() as directory:
    subprocess.run(["node_modules/.bin/vite-node", "--script", "scripts/mechanical.mts", directory], check=True)
    for family in ("leo-climate", "lunar-he3", "jupiter-system"):
        check(Path(directory), family)
