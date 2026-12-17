import bpy, math, os
from mathutils import Vector
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/lake/lake-gazebo.glb'

clear_scene()

M = {
    'wood': get_mat('WoodWarm', '#8a5a33', roughness=0.82),
    'wood_d': get_mat('WoodDark', '#4d3422', roughness=0.85),
    'wood_l': get_mat('WoodLight', '#c49a62', roughness=0.8),
    'roof': get_mat('RoofDark', '#3c3330', roughness=0.88),
    'roof_t': get_mat('RoofTrim', '#57463a', roughness=0.85),
    'stone': get_mat('Stone', '#6b665e', roughness=0.95),
    'metal': get_mat('Metal', '#2a2e33', metallic=0.65, roughness=0.38),
    'brass': get_mat('Brass', '#b88a3e', metallic=0.8, roughness=0.28),
    'bulb': get_mat('Bulb', '#fff1c8', roughness=0.3, emission='#ffd27a', strength=6.0),
    'glass': get_mat('GlassWarm', '#ffd58a', roughness=0.35, emission='#ffb75a', strength=4.0),
    'leaf': get_mat('Leaf', '#4f7d3a', roughness=0.9),
    'flower': get_mat('Flower', '#e26a86', roughness=0.7),
    'cream': get_mat('Cream', '#e6d4b2', roughness=0.8),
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
    if bevel > 0:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = 'ANGLE'
        mod.angle_limit = math.radians(40)
        apply_mods(obj)
    setup_mat(obj, mat)
    shade(obj, 50)
    return obj

def add_cone(name, radius, depth, loc, mat, vertices=12, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, radius2=0, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    setup_mat(obj, mat)
    shade(obj, 45)
    return obj

def add_beam(name, a, b, thick, mat):
    A = Vector(a)
    B = Vector(b)
    d = B - A
    length = d.length
    bpy.ops.mesh.primitive_cube_add(size=1, location=(A + B) * 0.5)
    obj = bpy.context.active_object
    obj.name = name
    obj.dimensions = (thick, thick, length)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = d.normalized().to_track_quat('Z', 'Y')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    setup_mat(obj, mat)
    if thick > 0.09:
        shade(obj, 40)
    return obj

# ---------------- octagonal stone base + timber floor ----------------
add_static(add_cyl('BaseStone', 3.55, 3.75, 0.4, (0, 0, 0.2), M['stone'], 'z', 8, bevel=0.06))
add_static(add_cyl('BaseBand', 3.62, 3.62, 0.12, (0, 0, 0.36), M['metal'], 'z', 8))
add_static(add_cyl('Floor', 3.26, 3.26, 0.14, (0, 0, 0.47), M['wood_l'], 'z', 8))
for k in range(8):
    a = k * math.pi / 4
    # radial deck plank seams
    x0, z0 = math.cos(a) * 0.4, math.sin(a) * 0.4
    add_static(add_box(f'FloorSeam{k}', (0.035, 6.2, 0.025), (0, 0, 0.55), M['wood_d'], rot=(0, 0, a)))

FLOOR = 0.54
R = 2.72
ENTRY_A = -math.pi / 2
post_angles = [ENTRY_A + math.pi / 8 + k * math.pi / 4 for k in range(8)]
posts = []
for k, a in enumerate(post_angles):
    px, pz = math.cos(a) * R, math.sin(a) * R
    posts.append((px, pz))
    add_static(add_cyl(f'Post{k}', 0.13, 0.16, 2.62, (px, pz, FLOOR + 1.31), M['wood'], 'z', 8, bevel=0.025))
    add_static(add_box(f'PostPlinth{k}', (0.38, 0.38, 0.26), (px, pz, FLOOR + 0.13), M['wood_d'], rot=(0, 0, a), bevel=0.035))
    add_static(add_box(f'PostCap{k}', (0.34, 0.34, 0.16), (px, pz, FLOOR + 2.52), M['wood_l'], rot=(0, 0, a), bevel=0.03))
    # knee braces up to the header ring
    for da in (-0.42, 0.42):
        ax, az = math.cos(a + da) * (R - 0.55), math.sin(a + da) * (R - 0.55)
        add_static(add_beam(f'Knee{k}{da}', (px, pz, FLOOR + 2.08), (ax, az, FLOOR + 2.62), 0.075, M['wood_d']))

# header ring (8 beams between posts) + mid rail + balusters
for k, a in enumerate(post_angles):
    a2 = post_angles[(k + 1) % 8]
    p1 = (math.cos(a) * R, math.sin(a) * R)
    p2 = (math.cos(a2) * R, math.sin(a2) * R)
    add_static(add_beam(f'Header{k}', (p1[0], p1[1], FLOOR + 2.6), (p2[0], p2[1], FLOOR + 2.6), 0.13, M['wood_d']))
    mid_angle = (a + (a2 if a2 > a else a2 + 2 * math.pi)) / 2
    is_entry = abs(math.atan2(math.sin(mid_angle - ENTRY_A), math.cos(mid_angle - ENTRY_A))) < math.pi / 6
    if not is_entry:
        add_static(add_beam(f'TopRail{k}', (p1[0], p1[1], FLOOR + 1.18), (p2[0], p2[1], FLOOR + 1.18), 0.075, M['wood_l']))
        add_static(add_beam(f'MidRail{k}', (p1[0], p1[1], FLOOR + 0.76), (p2[0], p2[1], FLOOR + 0.76), 0.05, M['wood_d']))
        for j in range(1, 4):
            t = j / 4
            bx = p1[0] + (p2[0] - p1[0]) * t
            bz = p1[1] + (p2[1] - p1[1]) * t
            add_static(add_box(f'Baluster{k}{j}', (0.05, 0.05, 0.64), (bx, bz, FLOOR + 0.52), M['wood'], rot=(0, 0, mid_angle)))
    else:
        # welcome arch across the entry bay
        add_static(add_beam('EntryArch', (p1[0], p1[1], FLOOR + 2.12), (p2[0], p2[1], FLOOR + 2.12), 0.09, M['wood_l']))
        add_static(add_beam('EntryArchTop', (p1[0], p1[1], FLOOR + 2.55), (p2[0], p2[1], FLOOR + 2.55), 0.08, M['wood_d']))
        for t in (0.35, 0.65):
            bx = p1[0] + (p2[0] - p1[0]) * t
            bz = p1[1] + (p2[1] - p1[1]) * t
            add_static(add_box(f'EntrySpindle{t}', (0.06, 0.06, 0.46), (bx, bz, FLOOR + 2.36), M['wood']))

# entry steps toward -Y
for i in range(3):
    sy = -3.72 - i * 0.42
    sz = 0.44 - i * 0.16
    add_static(add_box(f'Step{i}', (1.75, 0.42, 0.11), (0, sy, sz), M['wood'] if i % 2 else M['wood_l'], bevel=0.025))
    for sx in (-1, 1):
        add_static(add_box(f'StepStringer{sx}{i}', (0.12, 0.46, 0.4), (sx * 0.88, sy + 0.08, sz - 0.2), M['wood_d'], rot=(math.radians(-20), 0, 0), bevel=0.02))
for sx in (-1, 1):
    add_static(add_cyl(f'EntryPost{sx}', 0.075, 0.09, 1.25, (sx * 0.88, -3.55, 1.05), M['wood_l'], 'z', 8))
    add_static(add_sphere(f'EntryPostBall{sx}', 0.13, (sx * 0.88, -3.55, 1.78), M['wood_l'], segments=12, rings=8))

# ---------------- benches (three back bays) ----------------
for idx, off in enumerate([0.0, 2.0, -2.0]):
    ang = math.pi / 2 + off  # back / rear-side walls
    cx, cz = math.cos(ang) * (R - 0.62), math.sin(ang) * (R - 0.62)
    rot = ang + math.pi / 2
    add_static(add_box(f'BenchSeat{idx}', (1.85, 0.42, 0.09), (cx, cz, FLOOR + 0.5), M['wood_l'], rot=(0, 0, rot), bevel=0.025))
    add_static(add_box(f'BenchBack{idx}', (1.85, 0.07, 0.42), (math.cos(ang) * (R - 0.4), math.sin(ang) * (R - 0.4), FLOOR + 0.82), M['wood'], rot=(math.radians(-10), 0, rot), bevel=0.02))
    for sx in (-0.72, 0.72):
        lx = cx + math.cos(rot) * sx
        lz = cz - math.sin(rot) * sx
        add_static(add_box(f'BenchLeg{idx}{sx}', (0.1, 0.36, 0.48), (lx, lz, FLOOR + 0.25), M['wood_d'], rot=(0, 0, rot), bevel=0.02))

# ---------------- octagonal roof + ribs + finial ----------------
ROOF_Z = FLOOR + 2.72
APEX_Z = ROOF_Z + 2.15
add_static(add_cone('Roof', 4.35, 2.25, (0, 0, ROOF_Z + 1.13), M['roof'], 8, rot=(0, 0, math.pi / 8)))
add_static(add_torus('EaveRing', 4.02, 0.08, (0, 0, ROOF_Z + 0.08), M['roof_t'], (0, 0, 0), 8, 5))
for k in range(8):
    a = k * math.pi / 4 + math.pi / 8
    eave = (math.cos(a) * 4.28, math.sin(a) * 4.28, ROOF_Z - 0.02)
    add_static(add_beam(f'RoofRib{k}', (0, 0, APEX_Z), eave, 0.085, M['roof_t']))
    # scalloped fascia tabs under the eave
    add_static(add_box(f'EaveTab{k}', (0.62, 0.1, 0.16), (math.cos(a) * 4.06, math.sin(a) * 4.06, ROOF_Z - 0.06), M['wood_l'], rot=(0, 0, a + math.pi / 2), bevel=0.025))
add_static(add_cyl('RoofCollar', 0.52, 0.6, 0.28, (0, 0, APEX_Z - 0.05), M['roof_t'], 'z', 12, bevel=0.03))
add_static(add_cyl('FinialRod', 0.055, 0.07, 1.65, (0, 0, APEX_Z + 0.72), M['metal'], 'z', 8))
add_static(add_torus('FinialCoil', 0.25, 0.04, (0, 0, APEX_Z + 0.86), M['brass'], (0, 0, 0), 16, 6))
add_static(add_sphere('FinialBall', 0.16, (0, 0, APEX_Z + 1.38), M['brass'], segments=14, rings=10))
add_static(add_box('FinialArrow', (1.0, 0.055, 0.055), (0, 0, APEX_Z + 1.66), M['brass'], bevel=0.015))
add_static(add_cone('FinialHead', 0.13, 0.3, (0.62, 0, APEX_Z + 1.66), M['brass'], 8, rot=(0, math.pi / 2, 0)))
add_static(add_box('FinialTail', (0.06, 0.36, 0.22), (-0.36, 0, APEX_Z + 1.66), M['brass'], rot=(0, 0.5, 0), bevel=0.015))

# central ceiling lantern / warm orb under the roof apex
add_static(add_cyl('CenterChain', 0.025, 0.025, 1.2, (0, 0, ROOF_Z + 1.55), M['metal'], 'z', 6))
add_static(add_cone('CenterLanternCap', 0.5, 0.36, (0, 0, ROOF_Z + 1.0), M['metal'], 10))
add_static(add_sphere('CenterLanternGlobe', 0.32, (0, 0, ROOF_Z + 0.68), M['bulb'], segments=18, rings=12))
add_static(add_torus('CenterLanternRing', 0.3, 0.045, (0, 0, ROOF_Z + 0.42), M['brass'], (0, 0, 0), 20, 8))

# hanging eave lanterns (four around the pavilion)
for i in range(4):
    a = math.pi / 4 + i * math.pi / 2
    lx, lz = math.cos(a) * 3.85, math.sin(a) * 3.85
    add_static(add_cyl(f'HangChain{i}', 0.018, 0.018, 0.42, (lx, lz, ROOF_Z - 0.1), M['metal'], 'z', 6))
    add_static(add_box(f'HangCage{i}', (0.28, 0.28, 0.4), (lx, lz, ROOF_Z - 0.5), M['metal'], rot=(0, 0, a), bevel=0.03))
    add_static(add_box(f'HangGlow{i}', (0.2, 0.2, 0.3), (lx, lz, ROOF_Z - 0.5), M['bulb'], rot=(0, 0, a), bevel=0.045))
    add_static(add_cone(f'HangCap{i}', 0.25, 0.17, (lx, lz, ROOF_Z - 0.23), M['metal'], 4, rot=(0, 0, a + math.pi / 4)))

# sign over entry (dark board + two lantern dots)
add_static(add_box('EntrySignBoard', (1.55, 0.09, 0.48), (0, -R - 0.08, FLOOR + 2.82), M['wood_d'], bevel=0.035))
add_static(add_box('EntrySignTrim', (1.72, 0.06, 0.09), (0, -R - 0.1, FLOOR + 3.1), M['wood_l'], bevel=0.02))
add_static(add_box('EntrySignTrimB', (1.72, 0.06, 0.09), (0, -R - 0.1, FLOOR + 2.54), M['wood_l'], bevel=0.02))
for sx in (-1, 1):
    add_static(add_sphere(f'EntrySignLamp{sx}', 0.09, (sx * 0.52, -R - 0.16, FLOOR + 2.82), M['bulb'], segments=12, rings=8))

# ---------------- planters + potted flowers around the base ----------------
for i, (px, pz, a) in enumerate([(-3.35, -1.4, -0.35), (3.35, -1.4, 0.35), (-2.9, 1.9, -0.55), (2.9, 1.9, 0.55)]):
    add_static(add_box(f'Planter{i}', (0.95, 0.58, 0.5), (px, pz, 0.62), M['wood_d'], rot=(0, 0, a), bevel=0.05))
    for k in range(3):
        fx = px + (k - 1) * 0.26
        fz = pz + (0.08 if k % 2 else -0.05)
        add_static(add_sphere(f'PlanterLeaf{i}{k}', 0.27, (fx, fz, 1.0), M['leaf'] if k % 2 else M['wood'], segments=10, rings=8, scale=(1.0, 1.0, 0.82)))
        add_static(add_sphere(f'PlanterBloom{i}{k}', 0.13, (fx + 0.1, fz - 0.12, 1.2), M['flower'] if k % 2 else M['cream'], segments=10, rings=8))

# low stone foot-lantern posts by the steps
for sx in (-1, 1):
    add_static(add_box(f'FootPost{sx}', (0.34, 0.34, 0.85), (sx * 1.25, -3.45, 0.62), M['stone'], bevel=0.05))
    add_static(add_box(f'FootGlow{sx}', (0.24, 0.24, 0.26), (sx * 1.25, -3.45, 1.16), M['bulb'], bevel=0.04))
    add_static(add_cone(f'FootCap{sx}', 0.29, 0.2, (sx * 1.25, -3.45, 1.4), M['roof_t'], 4, rot=(0, 0, math.pi / 4)))

obj = join_objects('GazeboBody', static)
print('Gazebo parts:', len(obj.data.polygons))
export_glb(OUT)
