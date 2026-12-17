"""Shared Blender helpers for the city hero assets.

These scripts are executed inside Blender (via the MCP bridge or
`blender --python`).  All dimensions are in metres in Blender's Z-up world:
  X = width, Y = length (nose points toward -Y), Z = up.
The glTF exporter maps that to Three.js as X = width, Y = up, Z = forward.
"""
import bpy
import bmesh
import math
import os
from mathutils import Vector


def hexcol(h):
    h = h.lstrip('#')
    r, g, b = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]

    def lin(c):
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return (lin(r), lin(g), lin(b))


def clear_scene():
    if bpy.context.object and bpy.context.object.mode != 'OBJECT':
        bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.object.delete(use_global=False)
    for coll in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
        for block in list(coll):
            if block.users == 0:
                coll.remove(block)


def get_mat(name, color, metallic=0.0, roughness=0.5, emission=None, strength=0.0):
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    bsdf.inputs['Base Color'].default_value = (*hexcol(color), 1.0)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    if emission is not None:
        ec = bsdf.inputs.get('Emission Color') or bsdf.inputs.get('Emission')
        if ec:
            ec.default_value = (*hexcol(emission), 1.0)
        es = bsdf.inputs.get('Emission Strength')
        if es:
            es.default_value = strength
    return mat


def select_only(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply_mods(obj):
    select_only(obj)
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as exc:
            print('modifier apply failed', obj.name, mod.name, exc)


def shade(obj, angle=38.0):
    select_only(obj)
    try:
        bpy.ops.object.shade_smooth_by_angle(angle=math.radians(angle))
    except Exception:
        try:
            bpy.ops.object.shade_auto_smooth(angle=math.radians(angle))
        except Exception:
            bpy.ops.object.shade_smooth()


def setup_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)
    return obj


def add_box(name, size, loc, mat, rot=(0, 0, 0), bevel=0.0, seg=2, smooth_angle=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = seg
        mod.limit_method = 'ANGLE'
        mod.angle_limit = math.radians(35)
        mod.harden_normals = True
        apply_mods(obj)
    setup_mat(obj, mat)
    if smooth_angle is not None:
        shade(obj, smooth_angle)
    elif bevel > 0:
        shade(obj, 50)
    return obj


def add_cyl(name, radius, depth, loc, mat, axis='z', segments=24, bevel=0.0, rot=None, smooth=True):
    bpy.ops.mesh.primitive_cylinder_add(vertices=segments, radius=radius, depth=depth, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    if rot is not None:
        obj.rotation_euler = rot
    elif axis == 'x':
        obj.rotation_euler = (0, math.pi / 2, 0)
    elif axis == 'y':
        obj.rotation_euler = (math.pi / 2, 0, 0)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    if bevel > 0:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = 'ANGLE'
        mod.angle_limit = math.radians(40)
        apply_mods(obj)
    setup_mat(obj, mat)
    if smooth:
        shade(obj, 50)
    return obj


def add_sphere(name, radius, loc, mat, scale=(1, 1, 1), segments=24, rings=16, smooth=True):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=rings, radius=radius, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    setup_mat(obj, mat)
    if smooth:
        shade(obj, 60)
    return obj


def add_torus(name, major, minor, loc, mat, rot=(0, 0, 0), major_seg=32, minor_seg=8, smooth=True):
    bpy.ops.mesh.primitive_torus_add(
        major_radius=major, minor_radius=minor,
        major_segments=major_seg, minor_segments=minor_seg,
        location=loc, rotation=rot
    )
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    setup_mat(obj, mat)
    if smooth:
        shade(obj, 60)
    return obj


def _finish_mesh(name, verts, faces, mat, smooth_angle=None):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    setup_mat(obj, mat)
    if smooth_angle is not None:
        shade(obj, smooth_angle)
    return obj


def loft_y(name, sections, mat, seg=20, cap=True, smooth_angle=55.0):
    """Loft a superellipse cross-section along Y.

    sections: list of (y, center_z, half_width, half_height, exponent)
    exponent 2 = ellipse, higher = boxier.
    """
    verts = []
    faces = []
    for (y, cz, hw, hh, exp) in sections:
        for k in range(seg):
            a = 2 * math.pi * k / seg
            ca, sa = math.cos(a), math.sin(a)
            x = hw * (abs(ca) ** (2.0 / exp)) * (1 if ca >= 0 else -1)
            z = cz + hh * (abs(sa) ** (2.0 / exp)) * (1 if sa >= 0 else -1)
            verts.append((x, y, z))
    for i in range(len(sections) - 1):
        for k in range(seg):
            a = i * seg + k
            b = i * seg + (k + 1) % seg
            c = (i + 1) * seg + k
            d = (i + 1) * seg + (k + 1) % seg
            faces.append((a, c, d, b))
    if cap:
        c0 = len(verts)
        y0, cz0 = sections[0][0], sections[0][1]
        verts.append((0, y0, cz0))
        c1 = len(verts)
        y1, cz1 = sections[-1][0], sections[-1][1]
        verts.append((0, y1, cz1))
        last = (len(sections) - 1) * seg
        for k in range(seg):
            faces.append((c0, k, (k + 1) % seg))
            faces.append((c1, last + (k + 1) % seg, last + k))
    return _finish_mesh(name, verts, faces, mat, smooth_angle=smooth_angle)


def prism(name, pts, plane, thickness, mat, loc=(0, 0, 0), smooth_angle=None, bevel=0.0):
    """Extrude a 2D polygon into a slab.

    plane='yz': pts are (y, z), extruded along X by thickness.
    plane='xz': pts are (x, z), extruded along Y by thickness.
    plane='xy': pts are (x, y), extruded along Z by thickness.
    Polygon winding is fixed by the normal recalculation pass.
    """
    h = thickness / 2.0
    n = len(pts)
    verts = []
    for s in (-h, h):
        for (a, b) in pts:
            if plane == 'yz':
                verts.append((s, a, b))
            elif plane == 'xz':
                verts.append((a, s, b))
            else:
                verts.append((a, b, s))
    faces = []
    faces.append(tuple(range(n)))
    faces.append(tuple(reversed(range(n, 2 * n))))
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    obj = _finish_mesh(name, verts, faces, mat, smooth_angle=smooth_angle)
    if bevel > 0:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = 'ANGLE'
        mod.angle_limit = math.radians(35)
        apply_mods(obj)
        shade(obj, 45)
    obj.location = loc
    return obj


def join_objects(name, objs):
    objs = [o for o in objs if o is not None]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    obj = bpy.context.active_object
    obj.name = name
    return obj


def export_glb(path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format='GLB',
        use_selection=False,
        export_apply=True,
    )
    size = os.path.getsize(path)
    print('EXPORTED', path, round(size / 1024, 1), 'KB', 'objects=', [(o.name, o.type) for o in bpy.context.scene.objects])
    return path


def make_wheel(prefix, hub, radius, width, tire_mat, rim_mat):
    """Built-in wheel whose object origin is the hub centre; spins around local X."""
    tire = add_cyl(prefix + '_tire', radius, width, hub, tire_mat, axis='x', segments=28, bevel=width * 0.22)
    rim = add_cyl(prefix + '_rim', radius * 0.64, width * 1.04, hub, rim_mat, axis='x', segments=20, bevel=width * 0.08)
    # a few spokes so the spin reads clearly
    spokes = []
    for i in range(5):
        ang = i * math.pi * 2 / 5
        a = math.cos(ang) * radius * 0.34
        b = math.sin(ang) * radius * 0.34
        sp = add_box(prefix + f'_spoke{i}', (width * 0.3, radius * 0.58, radius * 0.1), (hub[0], hub[1] + a, hub[2] + b), rim_mat, rot=(ang, 0, 0), bevel=0.01)
        spokes.append(sp)
    hubcap = add_cyl(prefix + '_cap', radius * 0.2, width * 1.1, hub, tire_mat, axis='x', segments=16)
    obj = join_objects(prefix, [tire, rim, hubcap] + spokes)
    obj.location = hub
    return obj
