"""Run inside Blender with a private job directory as the only argument."""
import json
import os
import sys
from pathlib import Path
import bpy
import numpy as np
from mathutils import Vector

job = Path(sys.argv[-1])
data = json.loads((job / 'scene.json').read_text(encoding='utf-8-sig'))
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 12
scene.cycles.max_bounces = 3
scene.render.threads_mode = 'FIXED'
scene.render.threads = max(1, (os.cpu_count() or 2) // 2)
scene.world = bpy.data.worlds.new('Sky')
if not scene.world.use_nodes:
    scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs['Color'].default_value = (0.32, 0.38, 0.45, 1)

def xyz(p):
    return (p[0], -p[2], p[1])

sun = bpy.data.lights.new('Sun', 'SUN')
sun.energy = data['energy']
sun.color = data['sun']
light = bpy.data.objects.new('Sun', sun)
scene.collection.objects.link(light)
light.rotation_euler = Vector(xyz(data['direction'])).to_track_quat('Z', 'Y').to_euler()

def closed_shell(coords):
    # Test oriented edges on a temporary grid so seams at cylinder caps and
    # bevels match without changing the vertices or the returned UV order.
    vertices = [tuple(round(x, 6) for x in coords[i:i+3]) for i in range(0, len(coords), 3)]
    edges = set()
    for i in range(0, len(vertices), 3):
        a, b, c = vertices[i:i+3]
        if a == b or b == c or c == a:
            continue
        for edge in ((a,b), (b,c), (c,a)):
            if edge in edges:
                return False
            edges.add(edge)
    return bool(edges) and all((b,a) in edges for a,b in edges)


def allow_exit_rays(tree):
    # A bake sample within another solid must be able to leave it.
    # Incoming rays still strike the opaque front, retaining cast shadows.
    nodes = tree.nodes
    geometry = nodes.new('ShaderNodeNewGeometry')
    clear = nodes.new('ShaderNodeBsdfTransparent')
    mix = nodes.new('ShaderNodeMixShader')
    tree.links.new(geometry.outputs['Backfacing'], mix.inputs[0])
    tree.links.new(nodes['Principled BSDF'].outputs[0], mix.inputs[1])
    tree.links.new(clear.outputs[0], mix.inputs[2])
    tree.links.new(mix.outputs[0], nodes['Material Output'].inputs['Surface'])


# Weld within each part for continuous UV islands. Keep triangle and corner order.
points, faces, colors, boxes = [], [], [], []
for part in data['parts']:
    lookup = {}
    corners = []
    coords = part['vertices']
    surface = (tuple(part['color']), closed_shell(coords))
    for i in range(0, len(coords), 3):
        point = xyz(coords[i:i+3])
        if point not in lookup:
            lookup[point] = len(points)
            points.append(point)
        corners.append(lookup[point])
    for i in range(0, len(corners), 3):
        if len(corners) == 36:
            boxes.append((len(faces), part.get('wall', False)))
        faces.append(corners[i:i+3])
        colors.append(surface)

mesh = bpy.data.meshes.new('Plan')
mesh.from_pydata(points, [], faces)
mesh.update()
obj = bpy.data.objects.new('Plan', mesh)
scene.collection.objects.link(obj)
bpy.context.view_layer.objects.active = obj
obj.select_set(True)
mesh.uv_layers.new(name='Lightmap')
bpy.ops.object.mode_set(mode='EDIT')
bpy.ops.mesh.select_all(action='SELECT')
size = 512 if len(faces) < 1000 else 1024
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=3 / size, margin_method='FRACTION')
bpy.ops.object.mode_set(mode='OBJECT')

image = bpy.data.images.new('Lighting', size, size, alpha=False, float_buffer=True)
# Store linear irradiance as data, including values written by the denoiser.
image.colorspace_settings.name = 'Non-Color'
slots = {}
for face, surface in zip(mesh.polygons, colors, strict=True):
    color, closed = surface
    if tuple(face.vertices) != tuple(faces[face.index]):
        raise ValueError('Unexpected corner order')
    if surface not in slots:
        mat = bpy.data.materials.new('Diffuse')
        if not mat.use_nodes:
            mat.use_nodes = True
        nodes = mat.node_tree.nodes
        nodes.get('Principled BSDF').inputs['Base Color'].default_value = (*color, 1)
        if closed:
            allow_exit_rays(mat.node_tree)
        target = nodes.new('ShaderNodeTexImage')
        target.image = image
        nodes.active = target
        slots[surface] = len(mesh.materials)
        mesh.materials.append(mat)
    face.material_index = slots[surface]

bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=2, margin_type='EXTEND')
# Denoise linear irradiance only. Never filter the original surface textures.
pixels = np.empty(size * size * 4, dtype=np.float32)
image.pixels.foreach_get(pixels)
rgb = pixels.reshape(size, size, 4)[:, :, :3]
uv_data = mesh.uv_layers.active.data

# Intersecting wall and furniture boxes can occlude their own coplanar end caps.
# Replace unlit texels from the same face, leaving real penumbrae intact.
sun_vector = Vector(xyz(data['direction']))
sun_rgb = np.array(data['sun']) * sun.energy / np.pi
for index, wall in boxes:
    a, b, c = [np.array(uv_data[i].uv) * size for i in mesh.polygons[index].loop_indices]
    x0, y0 = np.maximum(np.floor(np.minimum.reduce([a,b,c])).astype(int), 0)
    x1, y1 = np.minimum(np.ceil(np.maximum.reduce([a,b,c])).astype(int), size)
    u, v = b-a, c-a
    det = u[0]*v[1] - u[1]*v[0]
    if abs(det) < 1e-6:
        continue
    y, x = np.ogrid[y0:y1, x0:x1]
    dx, dy = x+.5-a[0], y+.5-a[1]
    s, t = (dx*v[1]-dy*v[0])/det, (dy*u[0]-dx*u[1])/det
    inside = (s >= 0) & (t >= 0) & (s+t <= 1)
    region = rgb[y0:y1,x0:x1]
    dark = region.max(axis=2) < (.06 if wall else .025)
    if (dark & inside).any():
        valid = region[inside & ~dark]
        normal = mesh.polygons[index].normal
        fallback = (np.array([.32,.38,.45]) + max(0,normal.dot(sun_vector))*sun_rgb
                    if wall else .14 + .17 * max(0, normal.z))
        region[dark & inside] = np.median(valid,axis=0) if valid.size else fallback

# Two separable edge-aware passes. Reject the empty atlas background
# and large light changes, including sharp sunlight boundaries.
for axis in (0,1,0,1):
    level = rgb.mean(axis=2)
    total = rgb.copy()
    weight = np.ones_like(level)
    for step in (-2,-1,1,2):
        other = np.roll(level, step, axis)
        w = np.exp(-((other-level)/.18)**2) * (.8 if abs(step)==1 else .45)
        w[other < .005] = 0
        if step > 0:
            w.swapaxes(0,axis)[:step] = 0
        else:
            w.swapaxes(0,axis)[step:] = 0
        total += np.roll(rgb,step,axis)*w[:,:,None]
        weight += w
    rgb[:] = total/weight[:,:,None]

# Limit black fringes where subpixel details sample unused atlas texels.
np.maximum(rgb, .125, out=rgb)
image.pixels.foreach_set(pixels)
image.filepath_raw = str(job / 'light.png')
image.file_format = 'PNG'
image.save()
uv = [round(v, 7) for loop in mesh.uv_layers.active.data for v in loop.uv]
(job / 'uv.json').write_text(json.dumps(uv), encoding='utf-8')
