"""Run inside Blender with a private job directory as the only argument."""
import json
import os
import sys
from pathlib import Path
import bpy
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

# Weld within each part for continuous UV islands. Keep triangle and corner order.
points, faces, colors = [], [], []
for part in data['parts']:
    lookup = {}
    corners = []
    coords = part['vertices']
    for i in range(0, len(coords), 3):
        point = xyz(coords[i:i+3])
        if point not in lookup:
            lookup[point] = len(points)
            points.append(point)
        corners.append(lookup[point])
    for i in range(0, len(corners), 3):
        faces.append(corners[i:i+3])
        colors.append(tuple(part['color']))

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
bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=min(0.008, 0.2 / len(faces)**0.5), margin_method='FRACTION')
bpy.ops.object.mode_set(mode='OBJECT')

size = 512 if len(faces) < 1000 else 1024
image = bpy.data.images.new('Lighting', size, size, alpha=False, float_buffer=True)
image.colorspace_settings.name = 'sRGB'
slots = {}
for face, color in zip(mesh.polygons, colors, strict=True):
    if tuple(face.vertices) != tuple(faces[face.index]):
        raise ValueError('Unexpected corner order')
    if color not in slots:
        mat = bpy.data.materials.new('Diffuse')
        if not mat.use_nodes:
            mat.use_nodes = True
        nodes = mat.node_tree.nodes
        nodes.get('Principled BSDF').inputs['Base Color'].default_value = (*color, 1)
        target = nodes.new('ShaderNodeTexImage')
        target.image = image
        nodes.active = target
        slots[color] = len(mesh.materials)
        mesh.materials.append(mat)
    face.material_index = slots[color]

bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, margin=2, margin_type='EXTEND')
image.filepath_raw = str(job / 'light.png')
image.file_format = 'PNG'
image.save()
uv = [round(v, 7) for loop in mesh.uv_layers.active.data for v in loop.uv]
(job / 'uv.json').write_text(json.dumps(uv), encoding='utf-8')
