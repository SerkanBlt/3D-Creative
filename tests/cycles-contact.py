"""Integration check run by node tests/cycles-contact.mjs <blender executable>."""
from pathlib import Path
import runpy
import numpy as np

bake = runpy.run_path(str(Path(__file__).resolve().parents[1] / 'desktop' / 'cycles.py'))
closed_shell = bake['closed_shell']
data, mesh, points = bake['data'], bake['mesh'], bake['points']
uv_data, size, rgb = bake['uv_data'], bake['size'], bake['rgb']
assert [closed_shell(p["vertices"]) for p in data["parts"]]==[True,True,True,True,False]

# Three.js BoxGeometry emits the two upward-facing triangles at offsets 4 and 5.
def sample(i,x,z):
    for j in range(2):
        face=mesh.polygons[i*12+4+j]
        p=np.array([points[k] for k in face.vertices])
        weights=np.linalg.solve(np.array([p[:,0],-p[:,1],[1,1,1]]),[x,z,1])
        if weights.min()>=-1e-6:
            u,v=weights@np.array([uv_data[k].uv for k in face.loop_indices])*size
            return rgb[int(v),int(u)].mean()
lit,shadow=sample(0,3,0),sample(0,-3,0)
joint=[sample(1,.5,.1),sample(2,.5,.1),sample(1,-.8,.1)]
print("lit",lit,"shadow",shadow,"joints",joint)
assert lit > shadow + .2 and min(joint) > .5
