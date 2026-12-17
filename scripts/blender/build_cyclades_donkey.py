import bpy, math, os
from mathutils import Vector
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/cyclades/cyclades-donkey.glb'

clear_scene()

M = {
    'grey': get_mat('DonkeyGrey', '#8c8378', roughness=0.86),
    'grey_d': get_mat('DonkeyDark', '#5c544c', roughness=0.88),
    'light': get_mat('DonkeyLight', '#d9cfbf', roughness=0.82),
    'mane': get_mat('DonkeyMane', '#40382f', roughness=0.9),
    'hoof': get_mat('DonkeyHoof', '#2f2a25', roughness=0.7),
    'blanket': get_mat('SaddleRed', '#b4472f', roughness=0.78),
    'trim': get_mat('SaddleGold', '#d9a23c', roughness=0.65, metallic=0.2),
    'wood': get_mat('PannierWood', '#9a7043', roughness=0.8),
    'wood_d': get_mat('PannierWoodDark', '#57381f', roughness=0.85),
    'rope': get_mat('Rope', '#c9a76c', roughness=0.95),
    'terra': get_mat('Terra', '#b56b43', roughness=0.85),
    'leaf': get_mat('Leaf', '#4e7a3d', roughness=0.9),
    'flower': get_mat('FlowerPink', '#e26a86', roughness=0.7),
    'orange': get_mat('Orange', '#e8912f', roughness=0.6),
    'brass': get_mat('Brass', '#c09645', metallic=0.82, roughness=0.26),
    'black': get_mat('EyeBlack', '#15181b', roughness=0.25),
    'white': get_mat('EyeGlint', '#f5f2e8', roughness=0.4),
}
M['flower'].name = 'FlowerPink'
M['black'].name = 'EyeBlack'

body_parts = []
head_parts = []
tail_parts = []
def add_body(o):
    body_parts.append(o)
    return o

def add_head(o):
    head_parts.append(o)
    return o

def add_tail(o):
    tail_parts.append(o)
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

def add_cone(name, radius, depth, loc, mat, vertices=10, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, radius2=0, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    setup_mat(obj, mat)
    shade(obj, 45)
    return obj

def add_beam(name, a, b, thick, mat, thick_y=None):
    A = Vector(a)
    B = Vector(b)
    d = B - A
    bpy.ops.mesh.primitive_cube_add(size=1, location=(A + B) * 0.5)
    obj = bpy.context.active_object
    obj.name = name
    obj.dimensions = (thick, thick_y if thick_y is not None else thick, d.length)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = d.normalized().to_track_quat('Z', 'Y')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    setup_mat(obj, mat)
    if thick > 0.05:
        shade(obj, 40)
    return obj

# ================= DONKEY BODY (origin at ground) =================
# torso loft along Y (front toward -Y): chest -> belly -> rump
BODY_SECTIONS = [
    (-0.88, 1.05, 0.24, 0.28, 2.2),
    (-0.7, 1.03, 0.3, 0.33, 2.3),
    (-0.25, 1.0, 0.34, 0.36, 2.4),
    (0.25, 1.0, 0.35, 0.37, 2.4),
    (0.65, 1.04, 0.32, 0.35, 2.4),
    (0.92, 1.08, 0.24, 0.28, 2.3),
]
body = loft_y('Torso', BODY_SECTIONS, M['grey'], seg=18, smooth_angle=58)
add_body(body)

# pale belly + chest bib
add_body(add_sphere('BellyPatch', 0.3, (0, -0.1, 0.79), M['light'], scale=(0.92, 1.55, 0.45), segments=16, rings=10))
add_body(add_sphere('ChestPatch', 0.2, (0, -0.82, 0.95), M['light'], scale=(0.95, 0.55, 0.95), segments=12, rings=8))

# legs (upper thigh + cannon + hoof) — four stout legs
def leg(tag, x, y, hind=False):
    top = 0.86 if not hind else 0.98
    add_body(add_sphere(f'LegTop{tag}', 0.16, (x, y, top - 0.08), M['grey'], scale=(0.85, 1.0, 1.25), segments=12, rings=8))
    add_body(add_cyl(f'LegUpper{tag}', 0.08, 0.11, 0.48, (x, y + (0.04 if hind else 0.0), top - 0.28), M['grey'], 'z', 10, bevel=0.02))
    add_body(add_cyl(f'LegLower{tag}', 0.06, 0.075, 0.42, (x, y + (0.05 if hind else 0.0), 0.33), M['grey'], 'z', 10, bevel=0.015))
    hx = y + (0.05 if hind else 0.0)
    add_body(add_box(f'Hoof{tag}', (0.17, 0.2, 0.12), (x, hx - 0.02, 0.06), M['hoof'], bevel=0.03))
for sx in (-1, 1):
    leg(f'FL{sx}', sx * 0.21, -0.62)
    leg(f'FR{sx}', sx * 0.21, -0.5)
    leg(f'HL{sx}', sx * 0.22, 0.62, hind=True)
    leg(f'HR{sx}', sx * 0.22, 0.5, hind=True)

# neck base (static part leading up to head pivot)
add_body(add_cyl('NeckBase', 0.21, 0.3, 0.62, (0, -1.02, 1.32), M['grey'], 'z', 14, bevel=0.04))
# rotate neck slightly forward: pitch around X so top leans -Y
for o in body_parts:
    pass
# dark dorsal stripe + mane ridge along the back (static)
for k in range(9):
    yy = -0.82 + k * 0.2
    add_body(add_box(f'ManeTuft{k}', (0.09, 0.16, 0.12 + (k % 2) * 0.04), (0, yy, 1.42 - abs(yy - 0.05) * 0.1), M['mane'], rot=(0.1, 0, 0), bevel=0.035))

# saddle blanket (red with gold trim + tassels) draped over the back
add_body(add_box('SaddleBlanket', (0.86, 0.88, 0.08), (0, -0.02, 1.385), M['blanket'], rot=(0, 0, 0), bevel=0.035, smooth_angle=40))
add_body(add_box('SaddleBlanketEdgeF', (0.88, 0.08, 0.1), (0, -0.42, 1.37), M['trim'], bevel=0.02))
add_body(add_box('SaddleBlanketEdgeB', (0.88, 0.08, 0.1), (0, 0.38, 1.37), M['trim'], bevel=0.02))
for sx in (-1, 1):
    add_body(add_box(f'BlanketSide{sx}', (0.07, 0.84, 0.5), (sx * 0.42, -0.02, 1.15), M['blanket'], bevel=0.025))
    add_body(add_box(f'BlanketSideTrim{sx}', (0.075, 0.86, 0.09), (sx * 0.425, -0.02, 0.93), M['trim']))
    for k in range(3):
        add_body(add_sphere(f'Tassel{sx}{k}', 0.045, (sx * 0.44, -0.28 + k * 0.26, 0.86), M['trim'], scale=(1, 1, 1.5), segments=8, rings=6))
# wooden pack frame + pannier baskets with island goods
for sx in (-1, 1):
    # saddle racks
    add_body(add_beam(f'RackBar{sx}', (sx * 0.44, -0.38, 1.28), (sx * 0.44, 0.36, 1.28), 0.08, M['wood_d']))
    # pannier basket (woven look with slats)
    add_body(add_box(f'Pannier{sx}', (0.34, 0.62, 0.46), (sx * 0.62, -0.02, 1.12), M['wood'], bevel=0.035, smooth_angle=40))
    for k in range(3):
        add_body(add_box(f'PannierBand{sx}{k}', (0.37, 0.64, 0.045), (sx * 0.62, -0.02, 0.94 + k * 0.18), M['wood_d']))
    add_body(add_box(f'PannierRim{sx}', (0.4, 0.68, 0.06), (sx * 0.62, -0.02, 1.36), M['wood_d'], bevel=0.015))
    # rope straps over the blanket
    add_body(add_beam(f'Strap{sx}', (sx * 0.36, -0.3, 1.42), (sx * 0.44, -0.3, 1.15), 0.045, M['rope']))
    add_body(add_beam(f'StrapB{sx}', (sx * 0.36, 0.28, 1.42), (sx * 0.44, 0.28, 1.15), 0.045, M['rope']))

# goods: terracotta flower pots & greens on the left/right pannier, oranges + bottles on the other
# left side (x=-1) pannier: clay pots with geraniums
for k, (py, pz) in enumerate([(-0.2, 1.47), (0.08, 1.44), (-0.08, 1.52)]):
    add_body(add_cyl(f'Pot{k}', 0.1, 0.075, 0.2, (-0.62 + (k - 1) * 0.07, py, pz), M['terra'], 'z', 10, bevel=0.02))
    add_body(add_sphere(f'PotLeaf{k}', 0.13, (-0.62 + (k - 1) * 0.07, py, pz + 0.16), M['leaf'], scale=(1, 1, 0.7), segments=8, rings=6))
    add_body(add_sphere(f'PotBloom{k}', 0.06, (-0.58 + (k - 1) * 0.07, py - 0.03, pz + 0.22), M['flower'], segments=8, rings=6))
# right side (x=+1) pannier: wooden tray of oranges + green bottle
add_body(add_box('FruitTray', (0.36, 0.54, 0.08), (0.62, -0.02, 1.46), M['wood_d'], rot=(0, 0, 0), bevel=0.02))
for k in range(7):
    a = k * 0.9
    add_body(add_sphere(f'Orange{k}', 0.07, (0.53 + (k % 2) * 0.18 + math.cos(a) * 0.04, -0.22 + (k % 3) * 0.15, 1.53 + (k // 3) * 0.04), M['orange'], segments=10, rings=7))
# a bundle of wild herbs tied to the side
for k in range(5):
    add_body(add_beam(f'Herb{k}', (0.55, 0.34 + k * 0.012, 1.42), (0.68 + k * 0.02, 0.48, 0.92), 0.022, M['leaf']))
add_body(add_torus('HerbTie', 0.09, 0.018, (0.62, 0.4, 1.2), M['rope'], (0.3, 0, 0.2), 12, 5))
# rope halter coil hanging on the front of the pack frame
add_body(add_torus('HalterCoil1', 0.13, 0.035, (0.44, -0.45, 1.18), M['rope'], (0, math.pi / 2, 0), 14, 5))
add_body(add_torus('HalterCoil2', 0.09, 0.03, (0.45, -0.45, 1.18), M['rope'], (0, math.pi / 2, 0), 14, 5))

# ================= DONKEY HEAD (local coords relative to neck pivot) =================
# pivot will be placed at world (0, -1.24, 1.55)
PIVOT = (0, -1.24, 1.55)
# neck: from pivot down/back into chest, top joins head
neck = loft_y('HeadNeck', [
    (0.32, -0.06, 0.2, 0.24, 2.2),   # y relative +0.32 (down/back toward chest)
    (0.12, -0.02, 0.205, 0.24, 2.2),
    (-0.1, 0.02, 0.17, 0.2, 2.3),
    (-0.28, 0.03, 0.15, 0.17, 2.3),  # throat
], M['grey'], seg=14, smooth_angle=58)
# loft_y built around world origin? It's around x/y with z offsets relative to 0; we need relative to pivot:
# sections use (y, center_z, hw, hh); shift them so they sit around pivot: easiest move object
neck.location = (PIVOT[0], PIVOT[1], PIVOT[2] + 0.02)
add_head(neck)

# skull + long muzzle (loft along Y, head forward horizontal/down)
skull_sections = [
    (-0.56, 0.06, 0.075, 0.095, 2.2),  # nose/muzzle tip (relative y from pivot)
    (-0.44, 0.07, 0.1, 0.115, 2.2),
    (-0.3, 0.09, 0.13, 0.15, 2.3),
    (-0.14, 0.11, 0.155, 0.18, 2.3),
    (0.02, 0.1, 0.16, 0.19, 2.3),
    (0.12, 0.05, 0.15, 0.18, 2.3),
]
skull = loft_y('HeadSkull', skull_sections, M['grey'], seg=16, smooth_angle=58)
skull.location = PIVOT
add_head(skull)
# pale muzzle tip
muzzle = add_sphere('Muzzle', 0.115, (PIVOT[0], PIVOT[1] - 0.56, PIVOT[2] + 0.09), M['light'], scale=(0.95, 1.0, 0.82), segments=14, rings=10)
add_head(muzzle)
# nostrils
for sx in (-1, 1):
    add_head(add_sphere(f'Nostril{sx}', 0.026, (PIVOT[0] + sx * 0.055, PIVOT[1] - 0.66, PIVOT[2] + 0.1), M['grey_d'], scale=(1, 0.7, 1.2), segments=8, rings=6))
    # eyes with glint
    eye_pos = (PIVOT[0] + sx * 0.145, PIVOT[1] - 0.26, PIVOT[2] + 0.2)
    add_head(add_sphere(f'Eye{sx}', 0.048, eye_pos, M['black'], segments=12, rings=8))
    add_head(add_sphere(f'EyeGlint{sx}', 0.017, (eye_pos[0] + sx * 0.028, eye_pos[1] - 0.01, eye_pos[2] + 0.035), M['white'], segments=6, rings=4))
    # eyelids/brow ridge
    add_head(add_box(f'Brow{sx}', (0.16, 0.06, 0.04), (eye_pos[0], eye_pos[1], eye_pos[2] + 0.06), M['grey_d'], rot=(0, sx * 0.2, 0), bevel=0.015))
# long ears (cones splayed outward, tilted)
for sx in (-1, 1):
    ear_base = (PIVOT[0] + sx * 0.12, PIVOT[1] - 0.02, PIVOT[2] + 0.33)
    ear = add_cone(f'Ear{sx}', 0.085, 0.52, (ear_base[0] + sx * 0.09, ear_base[1] + 0.02, ear_base[2] + 0.22), M['grey'], 8, rot=(0.12, sx * 0.28, 0))
    add_head(ear)
    inner = add_cone(f'EarInner{sx}', 0.052, 0.4, (ear_base[0] + sx * 0.095, ear_base[1] - 0.012, ear_base[2] + 0.22), M['light'], 8, rot=(0.12, sx * 0.28, 0))
    add_head(inner)
# dark forelock tuft between the ears
add_head(add_sphere('Forelock', 0.13, (PIVOT[0], PIVOT[1] + 0.0, PIVOT[2] + 0.27), M['mane'], scale=(1.0, 1.2, 0.55), segments=10, rings=8))
add_head(add_sphere('ForelockB', 0.1, (PIVOT[0], PIVOT[1] - 0.14, PIVOT[2] + 0.3), M['mane'], scale=(0.8, 1.3, 0.5), segments=10, rings=8))
# rope halter around the muzzle + lead rope hanging down
add_head(add_torus('HalterNose', 0.115, 0.025, (PIVOT[0], PIVOT[1] - 0.56, PIVOT[2] + 0.08), M['rope'], (math.pi / 2, 0, 0), 16, 6))
for sx in (-1, 1):
    add_head(add_beam(f'HalterSide{sx}', (PIVOT[0] + sx * 0.12, PIVOT[1] - 0.48, PIVOT[2] + 0.15), (PIVOT[0] + sx * 0.155, PIVOT[1] - 0.08, PIVOT[2] + 0.16), 0.028, M['rope']))
add_head(add_torus('HalterCrown', 0.15, 0.024, (PIVOT[0], PIVOT[1] - 0.08, PIVOT[2] + 0.23), M['rope'], (0, 0, 0), 16, 5))
add_head(add_beam('LeadRope', (PIVOT[0] + 0.11, PIVOT[1] - 0.5, PIVOT[2] + 0.02), (PIVOT[0] + 0.1, PIVOT[1] - 0.6, PIVOT[2] - 0.55), 0.03, M['rope']))

# ================= DONKEY TAIL (local relative to tail pivot) =================
TAIL_PIVOT = (0, 0.9, 1.12)
tail_pts = [
    (TAIL_PIVOT[0], TAIL_PIVOT[1] + 0.02, TAIL_PIVOT[2]),
    (TAIL_PIVOT[0] + 0.02, TAIL_PIVOT[1] + 0.18, TAIL_PIVOT[2] - 0.3),
    (TAIL_PIVOT[0] + 0.02, TAIL_PIVOT[1] + 0.24, TAIL_PIVOT[2] - 0.62),
    (TAIL_PIVOT[0] + 0.0, TAIL_PIVOT[1] + 0.2, TAIL_PIVOT[2] - 0.82),
]
for i in range(len(tail_pts) - 1):
    a, b = tail_pts[i], tail_pts[i + 1]
    add_tail(add_beam(f'TailSeg{i}', a, b, 0.05 if i == 0 else 0.036, M['mane']))
add_tail(add_sphere('TailTuft', 0.085, (TAIL_PIVOT[0], TAIL_PIVOT[1] + 0.18, TAIL_PIVOT[2] - 0.9), M['mane'], scale=(0.7, 0.8, 1.6), segments=10, rings=8))

# -------- join & set origins at their pivots --------
def set_origin_at(obj, pivot):
    # move object origin to pivot while keeping geometry in place: set 3D cursor, use origin_set, then reset
    bpy.context.scene.cursor.location = pivot
    select_only(obj)
    bpy.ops.object.origin_set(type='ORIGIN_CURSOR')
    bpy.context.scene.cursor.location = (0, 0, 0)

body_obj = join_objects('DonkeyBody', body_parts)
head_obj = join_objects('DonkeyHead', head_parts)
tail_obj = join_objects('DonkeyTail', tail_parts)
set_origin_at(head_obj, PIVOT)
set_origin_at(tail_obj, TAIL_PIVOT)

print('Donkey parts:', len(body_obj.data.polygons), len(head_obj.data.polygons), len(tail_obj.data.polygons))
export_glb(OUT)
