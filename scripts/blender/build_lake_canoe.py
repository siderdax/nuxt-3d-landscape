import bpy, math, os
from mathutils import Vector
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/lake/lake-canoe.glb'

clear_scene()

M = {
    'cedar': get_mat('Cedar', '#b5793f', roughness=0.68),
    'cedar_l': get_mat('CedarLight', '#d6a05c', roughness=0.65),
    'cedar_d': get_mat('CedarDark', '#6f4524', roughness=0.78),
    'inner': get_mat('CedarInner', '#835632', roughness=0.75),
    'brass': get_mat('Brass', '#c09645', metallic=0.82, roughness=0.26),
    'metal': get_mat('Metal', '#2a2e33', metallic=0.68, roughness=0.35),
    'rope': get_mat('Rope', '#c9a76c', roughness=0.95),
}

static = []
def add_static(o):
    static.append(o)
    return o

def add_cyl(name, r_top, r_bot, height, loc, mat, axis='z', segments=10, bevel=0.0):
    rot = (0, 0, 0)
    if axis == 'x':
        rot = (0, math.pi / 2, 0)
    elif axis == 'y':
        rot = (math.pi / 2, 0, 0)
    bpy.ops.mesh.primitive_cone_add(vertices=segments, radius1=r_bot, radius2=r_top, depth=height, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    setup_mat(obj, mat)
    shade(obj, 50)
    return obj

def add_handle_beam(name, a, b, thick, mat):
    A, B = Vector(a), Vector(b)
    d = B - A
    bpy.ops.mesh.primitive_cube_add(size=1, location=(A + B) * 0.5)
    obj = bpy.context.active_object
    obj.name = name
    obj.dimensions = (thick, thick, d.length)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = d.normalized().to_track_quat('Z', 'Y')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    setup_mat(obj, mat)
    if thick > 0.045:
        shade(obj, 35)
    return obj

# (y, half width, depth, rim z) — forward is -Y, origin at the waterline
sections = [
    (-2.65, 0.05, 0.04, 0.62),
    (-2.35, 0.22, 0.18, 0.58),
    (-1.85, 0.39, 0.31, 0.50),
    (-1.15, 0.49, 0.39, 0.36),
    (-0.35, 0.54, 0.42, 0.29),
    (0.45, 0.54, 0.42, 0.29),
    (1.25, 0.49, 0.39, 0.37),
    (1.90, 0.39, 0.31, 0.50),
    (2.38, 0.22, 0.18, 0.58),
    (2.65, 0.05, 0.04, 0.62),
]

def make_hull_mesh(name, hw_off, depth_off, mat):
    seg = 12
    verts = []
    faces = []
    for (y, hw, depth, rim) in sections:
        w = max(0.025, hw - hw_off)
        d = max(0.025, depth - depth_off)
        for k in range(seg + 1):
            a = math.pi * k / seg
            x = w * math.cos(a)
            z = rim - d * (math.sin(a) ** 0.7)
            verts.append((x, y, z))
    for s in range(len(sections) - 1):
        for k in range(seg):
            a = s * (seg + 1) + k
            b = a + 1
            c = (s + 1) * (seg + 1) + k
            d = c + 1
            faces.append((a, c, d, b))
    obj = _finish_mesh(name, verts, faces, mat, smooth_angle=60.0)
    return obj

add_static(make_hull_mesh('HullOuter', 0.0, 0.0, M['cedar']))
add_static(make_hull_mesh('HullInner', 0.065, 0.06, M['inner']))

# gunwales (outer + inner cap rails) following the rim on both sides
for sx in (-1, 1):
    for i in range(len(sections) - 1):
        y1, hw1, d1, r1 = sections[i]
        y2, hw2, d2, r2 = sections[i + 1]
        add_static(add_handle_beam(f'Gunwale{sx}{i}', (sx * hw1, y1, r1), (sx * hw2, y2, r2), 0.075, M['cedar_l']))
        add_static(add_handle_beam(f'GunwaleInner{sx}{i}', (sx * max(0.02, hw1 - 0.075), y1, r1 - 0.01), (sx * max(0.02, hw2 - 0.075), y2, r2 - 0.01), 0.045, M['cedar_d']))
    # brass stem bands at bow and stern
    for e, sgn in ((0, -1), (len(sections) - 1, 1)):
        y0, hw0, d0, r0 = sections[e]
        y1, hw1, d1, r1 = sections[e + (-1 if e == 0 else -1)]
        add_static(add_handle_beam(f'StemBand{sx}{e}', (sx * hw0 * 0.8, y0, r0), (sx * hw1 * 0.95, (y0 + y1) / 2, (r0 + r1) / 2), 0.06, M['brass']))

# keel strip outside along the bottom
for i in range(len(sections) - 1):
    y1, hw1, d1, r1 = sections[i]
    y2, hw2, d2, r2 = sections[i + 1]
    add_static(add_handle_beam(f'KeelStrip{i}', (0, y1, r1 - d1 - 0.025), (0, y2, r2 - d2 - 0.025), 0.07, M['cedar_d']))
    add_static(add_handle_beam(f'KeelBrass{i}', (0, y1, r1 - d1 - 0.055), (0, y2, r2 - d2 - 0.055), 0.035, M['brass']))

# interior ribs
rib_ys = [-2.1, -1.7, -1.3, -0.9, -0.5, -0.1, 0.3, 0.7, 1.1, 1.5, 1.9, 2.25]
def section_at(y):
    for i in range(len(sections) - 1):
        y1, hw1, d1, r1 = sections[i]
        y2, hw2, d2, r2 = sections[i + 1]
        if y1 <= y <= y2:
            t = (y - y1) / (y2 - y1)
            return hw1 + (hw2 - hw1) * t, d1 + (d2 - d1) * t, r1 + (r2 - r1) * t
    return sections[-1][1], sections[-1][2], sections[-1][3]

for idx, ry in enumerate(rib_ys):
    hw, depth, rim = section_at(ry)
    iw, idepth = max(0.06, hw - 0.08), max(0.05, depth - 0.07)
    keel = rim - idepth
    kx = iw * 0.46
    kz = rim - idepth * 0.72
    add_static(add_handle_beam(f'Rib{idx}R1', (iw, ry, rim - 0.02), (kx, ry, kz), 0.035, M['cedar_l']))
    add_static(add_handle_beam(f'Rib{idx}R2', (kx, ry, kz), (-kx, ry, kz), 0.035, M['cedar_l']))
    add_static(add_handle_beam(f'Rib{idx}L1', (-kx, ry, kz), (-iw, ry, rim - 0.02), 0.035, M['cedar_l']))
    add_static(add_handle_beam(f'RibBottom{idx}', (-kx * 0.9, ry, keel + 0.02), (kx * 0.9, ry, keel + 0.02), 0.032, M['cedar_l']))

# thwarts (seats) + bow/stern decks + carrying yoke
for i, ty in enumerate([-1.45, -0.25, 1.05, 2.0]):
    hw, depth, rim = section_at(ty)
    w = hw * 1.72
    add_static(add_box(f'Thwart{i}', (w, 0.24, 0.055), (0, ty, rim + 0.06), M['cedar_l'], bevel=0.02))
    add_static(add_box(f'ThwartBrace{i}', (w * 0.72, 0.05, 0.05), (0, ty, rim - 0.02), M['cedar_d']))
# small triangular bow/stern deck plates
add_static(prism('BowDeck', [(0, -2.62), (0.36, -2.15), (-0.36, -2.15)], 'xy', 0.045, M['cedar_l'], loc=(0, 0, 0.60)))
add_static(prism('SternDeck', [(0, 2.62), (0.36, 2.15), (-0.30, 2.15)], 'xy', 0.045, M['cedar_l'], loc=(0, 0, 0.60)))
# carrying yoke across the centre
add_static(add_box('Yoke', (1.42, 0.2, 0.075), (0, 0.42, 0.45), M['cedar'], bevel=0.025))
add_static(add_cyl('YokeBolt', 0.03, 0.03, 0.1, (0, 0.42, 0.45), M['brass'], 'y', 8))

# two paddles stowed along the inside
for k, px in enumerate((-0.26, 0.24)):
    add_static(add_handle_beam(f'PaddleShaft{k}', (px, -2.0 + k * 0.12, 0.47 + k * 0.02), (px, 0.75, 0.38 + k * 0.02), 0.045, M['cedar_l']))
    add_static(add_handle_beam(f'PaddleGrip{k}', (px, 0.75, 0.38 + k * 0.02), (px, 1.18, 0.37 + k * 0.02), 0.07, M['cedar_d']))
    blade = prism(f'PaddleBlade{k}', [(0, 0.0), (0.13, 0.08), (0.14, 0.55), (-0.14, 0.55), (-0.13, 0.08)], 'xy', 0.035, M['cedar_l'], loc=(px, -2.0 + k * 0.12, 0.47 + k * 0.02))
    blade.rotation_euler = (0, 0, math.pi)
    add_static(blade)
# rope coil & brass bow eye
add_static(add_torus('BowRope', 0.16, 0.05, (0.0, -2.36, 0.66), M['rope'], (0, 0, 0), 16, 6))
add_static(add_torus('BowEye', 0.09, 0.025, (0, -2.68, 0.58), M['brass'], (math.pi / 2, 0, 0), 14, 6))

obj = join_objects('CanoeBody', static)
print('Canoe parts:', len(obj.data.polygons))
export_glb(OUT)
