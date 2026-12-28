"""Builds the characters with Blender: python art/build.py [names]

Needs Python 3.13 with the packages in art/requirements.txt, and Node with internet
access for the last step, which packs the files with @gltf-transform/cli. The page
never runs this; it only loads the finished .glb files.
"""
import os
import subprocess
import sys

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from body import JOINTS
from cast import CAST
from shapes import Part
from moves import FPS, clips, solve
from props import clipboard, crate, invoice, pencil

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'web', 'team', 'models')
ROUGH = {'skin': 0.55, 'eye': 0.12, 'mouth': 0.5, 'metal': 0.3, 'glass': 0.05, 'leather': 0.6, 'hair': 0.6}


def swap(p):
    """Our axes (y up) to Blender's (z up)."""
    p = np.asarray(p, float)
    return np.stack([p[..., 0], -p[..., 2], p[..., 1]], -1)


def linear(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def material(name):
    found = bpy.data.materials.get(name)
    if found:
        return found
    m = bpy.data.materials.new(name)
    shader = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    shader.inputs['Roughness'].default_value = ROUGH.get(name, 0.85)
    shader.inputs['Metallic'].default_value = 0.8 if name == 'metal' else 0.0
    if name == 'glass':
        shader.inputs['Alpha'].default_value = 0.06
    if name == 'glint':
        shader.inputs['Emission Color'].default_value = (1, 1, 1, 1)
        shader.inputs['Emission Strength'].default_value = 1.0
    color = m.node_tree.nodes.new('ShaderNodeVertexColor')
    color.layer_name = 'Color'
    m.node_tree.links.new(color.outputs['Color'], shader.inputs['Base Color'])
    return m


def mesh_object(name, parts):
    """One object from many parts, with a material slot for each kind of surface."""
    kinds = sorted({p.material for p in parts})
    points, faces, slots, uvs, start = [], [], [], [], 0
    for p in parts:
        points.append(p.points)
        faces += [tuple(i + start for i in f) for f in p.faces]
        slots += [kinds.index(p.material)] * len(p.faces)
        uvs += [xy for f in p.uvs for xy in f]
        start += len(p.points)
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(swap(np.vstack(points)).tolist(), [], faces)
    for kind in kinds:
        mesh.materials.append(material(kind))
    mesh.polygons.foreach_set('material_index', slots)
    mesh.polygons.foreach_set('use_smooth', [True] * len(faces))
    mesh.uv_layers.new(name='UV').data.foreach_set('uv', np.array(uvs, float).ravel())
    colors = np.column_stack([linear(np.vstack([p.colors for p in parts])), np.ones(start)])
    mesh.color_attributes.new('Color', 'FLOAT_COLOR', 'POINT').data.foreach_set('color', colors.ravel())
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def make_rig():
    data = bpy.data.armatures.new('rig')
    rig = bpy.data.objects.new('rig', data)
    bpy.context.collection.objects.link(rig)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.mode_set(mode='EDIT')
    for name, (parent, at) in JOINTS.items():
        bone = data.edit_bones.new(name)
        bone.head = Vector(swap(at))
        bone.tail = bone.head + Vector((0, 0, 0.05))  # every joint points up, so all share the same axes
        bone.parent = data.edit_bones[parent] if parent else None
    bpy.ops.object.mode_set(mode='OBJECT')
    return rig


def lighten(obj, triangles):
    """Fewer triangles, keeping the shape, colours and bone weights."""
    now = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if now <= triangles:
        return
    modifier = obj.modifiers.new('lighten', 'DECIMATE')
    modifier.ratio = triangles / now
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.modifier_move_to_index(modifier=modifier.name, index=0)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def skin_to(rig, obj, parts):
    names = sorted({b for p in parts for b in p.weights})
    table = np.vstack([np.column_stack([p.weights.get(b, np.zeros(len(p.points))) for b in names]) for p in parts])
    top4 = np.sort(table, axis=1)[:, -4][:, None] if len(names) > 4 else 0
    table = np.where(table >= np.maximum(top4, 0.004), table, 0)
    table /= table.sum(1, keepdims=True)
    for k, bone in enumerate(names):
        group = obj.vertex_groups.new(name=bone)
        for i in np.nonzero(table[:, k])[0]:
            group.add([int(i)], float(table[i, k]), 'REPLACE')
    obj.parent = rig
    obj.modifiers.new('rig', 'ARMATURE').object = rig


def anchor(name, mesh):
    """An empty object that carries a mesh. The page moves the anchor, so packing may change the mesh freely."""
    empty = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(empty)
    mesh.parent = empty
    return empty


def hang(rig, name, spec):
    """A loose face part, hanging from the head bone at its own pivot."""
    pivot, scale, turn, part = spec
    parts = part if isinstance(part, list) else [part]
    shapes = getattr(parts[0], 'shapes', None)
    mesh = mesh_object(name if shapes else f'{name}.mesh', parts)
    obj = mesh if shapes else anchor(name, mesh)
    obj.parent, obj.parent_type, obj.parent_bone = rig, 'BONE', 'head'
    bpy.context.view_layer.update()
    obj.matrix_world = Matrix.LocRotScale(Vector(swap(pivot)), Matrix.Rotation(np.radians(turn), 3, 'Z'), Vector((scale[0], scale[2], scale[1])))
    if shapes:
        obj.shape_key_add(name='rest')
        for shape, points in shapes.items():
            key = obj.shape_key_add(name=shape, from_mix=False)
            key.data.foreach_set('co', swap(points).ravel())
            key.value = 0
    return mesh


MOVING = ('glint', 'eye', 'lid', 'mouth', 'disguise')  # their shadow would be wrong as soon as they move


def shade_corners(objects, rays=40, reach=0.16, strength=0.62):
    """Bakes soft shadow into the colours where surfaces meet, so folds and hair read as depth."""
    bpy.context.view_layer.update()
    points, faces, start = [], [], 0
    for obj in objects:
        if obj.name.startswith(MOVING):
            continue
        glass = [i for i, m in enumerate(obj.data.materials) if m.name == 'glass']
        points += [obj.matrix_world @ v.co for v in obj.data.vertices]
        faces += [[i + start for i in p.vertices] for p in obj.data.polygons if p.material_index not in glass]
        start += len(obj.data.vertices)
    tree = BVHTree.FromPolygons(points, faces)
    k = np.arange(rays) + 0.5
    up, around = 1 - k / rays, np.pi * (1 + 5 ** 0.5) * k
    dome = np.column_stack([np.sqrt(1 - up ** 2) * np.cos(around), np.sqrt(1 - up ** 2) * np.sin(around), up])
    for obj in objects:
        if obj.name.startswith(MOVING):
            continue
        world, turn = obj.matrix_world, obj.matrix_world.to_3x3().inverted().transposed()
        data = obj.data.color_attributes['Color'].data
        for v in obj.data.vertices:
            n = (turn @ v.normal).normalized()
            side = n.orthogonal().normalized()
            basis = np.array([side, n.cross(side), n]).T
            at = world @ v.co + n * 0.0035
            hit = 0.0
            for d in dome @ basis.T:
                found = tree.ray_cast(at, Vector(d), reach)
                if found[3] is not None:
                    hit += (1 - found[3] / reach) ** 0.6
            dark = strength * hit / rays * 1.5
            c = np.array(data[v.index].color)
            warm = np.array([0.80, 1.0, 1.06]) if 'skin' in obj.data.materials else np.ones(3)
            c[:3] *= np.clip(1 - dark * warm, 0.15, 1)
            data[v.index].color = c


def set_pose(rig, pose, frame=None):
    local, shift = solve(pose)
    for name, rotation in local.items():
        bone = rig.pose.bones[name]
        bone.rotation_quaternion = Matrix(rotation.tolist()).to_quaternion()
        if frame is not None:
            bone.keyframe_insert('rotation_quaternion', frame=frame)
    rig.pose.bones['hips'].location = shift.tolist()
    if frame is not None:
        rig.pose.bones['hips'].keyframe_insert('location', frame=frame)


def straighten(action):
    """Straight lines between frames. There is a key on every frame, so curves would only add size."""
    for layer in action.layers:
        for strip in layer.strips:
            for bag in strip.channelbags:
                for curve in bag.fcurves:
                    for key in curve.keyframe_points:
                        key.interpolation = 'LINEAR'


def build_moves():
    """One skeleton carrying every clip. All characters share its joints, so they share the clips."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = FPS
    rig = make_rig()
    rig.animation_data_create()
    for name, frames in clips().items():
        rig.animation_data.action = bpy.data.actions.new(name)
        for k, pose in enumerate(frames):
            set_pose(rig, pose, k)
        straighten(rig.animation_data.action)
        rig.animation_data.action.use_fake_user = True


def words(text, size, at, back=False):
    """Printed text as a flat mesh, facing the viewer or away from them."""
    curve = bpy.data.curves.new(text, 'FONT')
    curve.body, curve.size, curve.align_x, curve.align_y, curve.resolution_u = text, size, 'CENTER', 'CENTER', 3
    flat = bpy.data.objects.new(text, curve)
    bpy.context.collection.objects.link(flat)
    bpy.context.view_layer.update()
    mesh = flat.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    s = -1 if back else 1
    part = Part([(s * v.co.x + at[0], v.co.y + at[1], at[2]) for v in mesh.vertices], [tuple(p.vertices) for p in mesh.polygons], color='#22303f', material='paper')
    bpy.data.objects.remove(flat)
    return part


def build_props():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sheet = [*invoice(), words('INV-104', 0.040, (0, 0.128, 0.0084)), words('INV-104', 0.040, (0, 0.128, -0.0004), back=True)]
    box, units = crate()
    for name, parts in (('invoice', sheet), ('clipboard', clipboard()), ('pencil', pencil()), ('crate', box)):
        mesh = mesh_object(f'{name}.mesh', parts)
        for polygon in mesh.data.polygons:
            polygon.use_smooth = name == 'pencil'
        thing = anchor(name, mesh)
    for name, (at, parts) in units.items():
        mesh = mesh_object(f'{name}.mesh', parts)
        for polygon in mesh.data.polygons:
            polygon.use_smooth = False
        unit = anchor(name, mesh)
        unit.location, unit.parent = Vector(swap(at)), thing  # inside the crate, which came last


def build(name, corners=True, triangles=26000):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _, parts, face = CAST[name]()
    rig = make_rig()
    body = mesh_object('body', parts)
    skin_to(rig, body, parts)
    if triangles:
        lighten(body, triangles)
    objects = [body, *(hang(rig, n, spec) for n, spec in face.items())]
    if corners:
        shade_corners(objects)
    faces = sum(len(p.vertices) - 2 for o in objects for p in o.data.polygons)
    print(f'{name}: {sum(len(o.data.vertices) for o in objects)} points, {faces} triangles')
    return rig, objects


def export(path, animations=False):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_animations=animations, export_animation_mode='ACTIONS',
                              export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_yup=True, export_morph_normal=False, export_force_sampling=False)
    subprocess.run(['npx', '--yes', '@gltf-transform/cli@4.5.1', 'meshopt', path, path, '--level', 'medium'], check=True, capture_output=True)
    print(f'{os.path.basename(path)}: {os.path.getsize(path) // 1024} KB')


def main():
    names = sys.argv[1:] or ['moves', 'props', *CAST]
    os.makedirs(OUT, exist_ok=True)
    for name in names:
        {'moves': build_moves, 'props': build_props}.get(name, lambda: build(name))()
        export(os.path.join(OUT, f'{name}.glb'), animations=name == 'moves')


if __name__ == '__main__':
    main()
