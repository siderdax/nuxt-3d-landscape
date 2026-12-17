import bpy, math, os
from mathutils import Vector
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/ocean/ocean-hut.glb'

clear_scene()

M = {
    'teal': get_mat('HutTeal', '#2e7474', roughness=0.82),
    'teal_d': get_mat('HutTealDark', '#1e5257', roughness=0.85),
    'teal_l': get_mat('HutTealLight', '#3f8f8c', roughness=0.8),
    'cream': get_mat('HutCream', '#f0e2c4', roughness=0.72),
    'coral': get_mat('HutCoral', '#c9563a', roughness=0.76),
    'coral_d': get_mat('HutCoralDark', '#9c3f2b', roughness=0.8),
    'wood': get_mat('WoodWarm', '#8e6039', roughness=0.82),
    'wood_l': get_mat('WoodLight', '#c09058', roughness=0.78),
    'wood_d': get_mat('WoodDark', '#4f3521', roughness=0.88),
    'stone': get_mat('Stone', '#77736a', roughness=0.95),
    'roof': get_mat('RoofTin', '#b24b32', metallic=0.35, roughness=0.58),
    'roof_d': get_mat('RoofTinDark', '#8a3a28', metallic=0.35, roughness=0.62),
    'metal': get_mat('Metal', '#2a2e33', metallic=0.68, roughness=0.35),
    'brass': get_mat('Brass', '#c09645', metallic=0.82, roughness=0.26),
    'glass': get_mat('GlassWarm', '#ffd58a', roughness=0.32, emission='#ffb75a', strength=3.8),
    'lantern': get_mat('LanternGlow', '#fff1c8', roughness=0.3, emission='#ffd27a', strength=6.0),
    'leaf': get_mat('Leaf', '#3e7d44', roughness=0.88),
    'flower': get_mat('FlowerPink', '#f0789a', roughness=0.7),
    'bottle_g': get_mat('BottleGreen', '#2d5a4a', roughness=0.25, metallic=0.1),
    'bottle_a': get_mat('BottleAmber', '#a86a2c', roughness=0.25, metallic=0.1),
    'board': get_mat('SurfCream', '#f2e6ce', roughness=0.5),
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

def add_cone(name, radius, depth, loc, mat, vertices=4, rot=(0, 0, 0)):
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

def add_lantern(name, x, y, z, mat, size=0.24, arm_z=None):
    if arm_z is not None:
        add_static(add_cyl(f'{name}Chain', 0.014, 0.014, max(0.05, arm_z - z - size * 0.6), (x, y, (arm_z + z + size * 0.6) / 2), M['metal'], 'z', 6))
    add_static(add_box(f'{name}Base', (size, size, 0.04), (x, y, z - size * 0.56), M['metal'], bevel=0.01))
    add_static(add_box(f'{name}Top', (size, size, 0.04), (x, y, z + size * 0.56), M['metal'], bevel=0.01))
    for dx in (-1, 1):
        for dy in (-1, 1):
            add_static(add_box(f'{name}Bar{dx}{dy}', (0.024, 0.024, size * 1.1), (x + dx * size * 0.42, y + dy * size * 0.42, z), M['metal']))
    add_static(add_box(f'{name}Glow', (size * 0.66, size * 0.66, size * 0.85), (x, y, z), mat, bevel=0.025, smooth_angle=50))
    add_static(add_cone(f'{name}Cap', size * 0.8, 0.15, (x, y, z + size * 0.58 + 0.09), M['metal'], 4, rot=(0, 0, math.pi / 4)))
    add_static(add_sphere(f'{name}Finial', 0.035, (x, y, z + size * 0.58 + 0.19), M['brass'], segments=8, rings=6))

# ---------------- stone plinth + tall foundation + front deck + stone quay steps ----------------
add_static(add_box('Plinth', (4.3, 3.75, 0.4), (0, -0.32, 0.2), M['stone'], bevel=0.05))
# deep foundation so the hut sits level on the curved island slope
add_static(add_box('Foundation', (4.24, 3.7, 1.3), (0, -0.32, -0.25), M['stone'], bevel=0.05))
add_static(add_box('FoundationCourse', (4.34, 3.8, 0.12), (0, -0.32, 0.33), M['stone'], bevel=0.03))
# veranda planks in front of the door
for i in range(4):
    add_static(add_box(f'VerandaPlank{i}', (4.3, 0.26, 0.085), (0, -2.44 + i * 0.27, 0.4), M['wood_l'] if i % 2 == 0 else M['wood'], rot=(0, 0, 0.008 * (1 if i % 2 else -1)), bevel=0.015))
add_static(add_box('DeckTrim', (4.36, 0.09, 0.12), (0, -2.58, 0.38), M['wood_d'], bevel=0.02))
# stone retaining base under the veranda
add_static(add_box('VerandaFoundation', (4.22, 1.16, 1.3), (0, -2.03, -0.25), M['stone'], bevel=0.04))
for sx in (-1, 1):
    add_static(add_box(f'VerandaPost{sx}', (0.14, 0.14, 0.46), (sx * 1.82, -2.36, 0.2), M['wood_d'], bevel=0.025))
# four stone steps descending toward the lagoon
STEP_X = -0.25
steps = [(1.5, -2.84, 0.27), (1.64, -3.14, 0.09), (1.78, -3.44, -0.09), (1.92, -3.74, -0.27)]
for i, (sw, sy, stop) in enumerate(steps):
    add_static(add_box(f'StepStone{i}', (sw - 0.06, 0.3, stop - 0.085 + 0.88), (STEP_X, sy, (stop - 0.085 - 0.88) / 2), M['stone'], bevel=0.025))
    add_static(add_box(f'StepTread{i}', (sw, 0.33, 0.085), (STEP_X, sy, stop - 0.0425), M['wood_l'] if i % 2 == 0 else M['wood'], bevel=0.018))

# ---------------- walls ----------------
WALL_Y = -1.46
WALL_H = 2.15
BASE_Z = 0.4
# back wall
add_static(add_box('WallBack', (3.8, 0.14, WALL_H), (0, 1.43, BASE_Z + WALL_H / 2), M['teal']))
# side walls
for sx in (-1, 1):
    add_static(add_box(f'WallSide{sx}', (0.14, 2.9, WALL_H), (sx * 1.83, -0.06, BASE_Z + WALL_H / 2), M['teal']))
    # horizontal plank seam lines on outer side
    for k in range(8):
        add_static(add_box(f'SideSeam{sx}{k}', (0.03, 2.92, 0.035), (sx * 1.905, -0.06, 0.62 + k * 0.25), M['teal_d']))
# front-left header + corner post (door zone x -1.83..-0.55)
add_static(add_box('FrontHeaderLeft', (1.3, 0.14, 0.18), (-1.22, WALL_Y, 2.46), M['teal']))
add_static(add_box('FrontCornerL', (0.16, 0.18, WALL_H), (-1.76, WALL_Y, BASE_Z + WALL_H / 2), M['teal_l'], bevel=0.02))
# front-right lower wall (counter) + upper header + pillar
add_static(add_box('FrontLowerR', (2.22, 0.14, 1.02), (0.73, WALL_Y, 0.91), M['teal']))
add_static(add_box('FrontHeaderR', (2.22, 0.14, 0.45), (0.73, WALL_Y, 2.325), M['teal']))
add_static(add_box('FrontPillarM', (0.19, 0.18, WALL_H), (-0.46, WALL_Y, BASE_Z + WALL_H / 2), M['teal_l'], bevel=0.02))
add_static(add_box('FrontCornerR', (0.16, 0.18, WALL_H), (1.79, WALL_Y, BASE_Z + WALL_H / 2), M['teal_l'], bevel=0.02))
# horizontal seams on lower right
for k in range(4):
    add_static(add_box(f'FrontSeamR{k}', (2.16, 0.03, 0.035), (0.73, WALL_Y - 0.075, 0.6 + k * 0.22), M['teal_d']))
# corner trim boards (cream)
for sx in (-1, 1):
    add_static(add_box(f'CornerTrimF{sx}', (0.08, 0.06, WALL_H), (sx * 1.66, WALL_Y - 0.085, BASE_Z + WALL_H / 2), M['cream']))
    add_static(add_box(f'CornerTrimS{sx}', (0.06, 0.08, WALL_H), (sx * 1.915, -1.36, BASE_Z + WALL_H / 2), M['cream']))
# door frame + door
for sx, xx in ((-1, -1.68), (1, -0.6)):
    add_static(add_box(f'DoorFrame{sx}', (0.13, 0.2, 2.02), (xx, WALL_Y - 0.01, 1.44), M['cream'], bevel=0.02))
add_static(add_box('DoorFrameTop', (1.25, 0.2, 0.13), (-1.14, WALL_Y - 0.01, 2.42), M['cream'], bevel=0.02))
add_static(add_box('DoorPanel', (1.02, 0.09, 1.94), (-1.14, WALL_Y + 0.02, 1.39), M['teal_d'], bevel=0.02))
for k in range(4):
    add_static(add_box(f'DoorPlankSeam{k}', (0.025, 0.02, 1.9), (-1.55 + k * 0.25, WALL_Y - 0.035, 1.39), M['teal']))
for k, zz in enumerate((0.75, 1.95)):
    add_static(add_box(f'DoorHinge{k}', (0.3, 0.035, 0.07), (-1.63, WALL_Y - 0.04, zz), M['brass']))
add_static(add_sphere('DoorKnob', 0.055, (-0.79, WALL_Y - 0.07, 1.34), M['brass'], segments=12, rings=8))
add_static(add_torus('DoorPortholeRim', 0.19, 0.045, (-1.14, WALL_Y - 0.045, 1.78), M['brass'], (math.pi / 2, 0, 0), 22, 7))
add_static(add_cyl('DoorPortholeGlass', 0.155, 0.155, 0.03, (-1.14, WALL_Y - 0.035, 1.78), M['glass'], 'y', 20))
for k in range(4):
    a = k * math.pi / 4 + math.pi / 8
    add_static(add_box(f'DoorPortholeMuntin{k}', (0.022, 0.03, 0.3), (-1.14, WALL_Y - 0.055, 1.78), M['brass'], rot=(0, a, 0)))
add_static(add_box('DoorStep', (1.3, 0.45, 0.08), (-1.14, -1.72, 0.44), M['wood_d'], bevel=0.018))

# ---------------- serving hatch + counter + glowing interior ----------------
HATCH_X0, HATCH_X1 = -0.36, 1.7
HATCH_CX = (HATCH_X0 + HATCH_X1) / 2
HATCH_W = HATCH_X1 - HATCH_X0
add_static(add_box('HatchCounter', (HATCH_W + 0.14, 0.6, 0.085), (HATCH_CX, -1.63, 1.445), M['wood_l'], bevel=0.025))
add_static(add_box('HatchApron', (HATCH_W + 0.1, 0.06, 0.2), (HATCH_CX, -1.9, 1.34), M['wood'], bevel=0.015))
for k, xx in enumerate((HATCH_X0 + 0.2, HATCH_CX, HATCH_X1 - 0.2)):
    add_static(add_beam(f'HatchBrace{k}', (xx, -1.86, 1.32), (xx, -1.56, 1.12), 0.05, M['wood_d']))
# warm glowing back panel + shelves with bottles
add_static(add_box('HatchGlow', (HATCH_W, 0.05, 0.68), (HATCH_CX, -1.54, 1.76), M['glass']))
add_static(add_box('HatchShelfLow', (HATCH_W - 0.06, 0.24, 0.055), (HATCH_CX, -1.66, 1.58), M['wood_d']))
add_static(add_box('HatchShelfHigh', (HATCH_W - 0.06, 0.2, 0.05), (HATCH_CX, -1.65, 1.92), M['wood_d']))
for k, (xx, mat, hh) in enumerate([(-0.16, M['bottle_g'], 0.26), (0.02, M['bottle_a'], 0.22), (0.2, M['bottle_g'], 0.28), (0.55, M['bottle_a'], 0.24), (0.74, M['bottle_g'], 0.3), (1.42, M['bottle_a'], 0.26), (1.58, M['bottle_g'], 0.24)]):
    zz = 1.62 if k < 3 or k >= 5 else 1.95
    add_static(add_cyl(f'HatchBottle{k}', 0.036, 0.055, hh, (xx, -1.66, zz + hh / 2), mat, 'z', 10))
    add_static(add_cyl(f'HatchBottleNeck{k}', 0.022, 0.034, 0.1, (xx, -1.66, zz + hh + 0.05), mat, 'z', 8))
    add_static(add_sphere(f'HatchBottleCork{k}', 0.023, (xx, -1.66, zz + hh + 0.105), M['wood_l'], segments=8, rings=6))
# a couple of mugs / jars on the counter
add_static(add_cyl('CounterJar', 0.09, 0.1, 0.2, (1.35, -1.72, 1.59), M['bottle_a'], 'z', 12, bevel=0.02))
add_static(add_cyl('CounterJarLid', 0.095, 0.095, 0.04, (1.35, -1.72, 1.71), M['brass'], 'z', 12))
add_static(add_cyl('CounterMug', 0.06, 0.065, 0.13, (0.32, -1.7, 1.55), M['cream'], 'z', 12, bevel=0.015))
# hatch sill / frame trim
add_static(add_box('HatchSill', (HATCH_W + 0.06, 0.2, 0.07), (HATCH_CX, -1.52, 1.42), M['wood_d'], bevel=0.015))
add_static(add_box('HatchTopTrim', (HATCH_W + 0.06, 0.18, 0.08), (HATCH_CX, WALL_Y - 0.02, 2.1), M['teal_d']))

# striped canvas awning over the hatch
AWN_TH = 0.43
AWN_Y = -1.88
AWN_Z = 2.46
AWN_LEN = 0.78
AWN_X0 = -0.44
STRIPE_W = 0.285
for i in range(8):
    xx = AWN_X0 + STRIPE_W * (i + 0.5)
    mat = M['cream'] if i % 2 == 0 else M['coral']
    add_static(add_box(f'AwningStripe{i}', (STRIPE_W - 0.008, AWN_LEN, 0.04), (xx, AWN_Y, AWN_Z), mat, rot=(AWN_TH, 0, 0), bevel=0.008))
    # hanging valance
    add_static(add_box(f'AwningValance{i}', (STRIPE_W - 0.008, 0.035, 0.2), (xx, AWN_Y - AWN_LEN / 2 * math.cos(AWN_TH) - 0.012, AWN_Z - AWN_LEN / 2 * math.sin(AWN_TH) - 0.09), mat, bevel=0.008))
# awning support rods
for k, xx in enumerate((AWN_X0 + 0.04, 1.79)):
    add_static(add_beam(f'AwningArm{k}', (xx, WALL_Y - 0.06, 2.34), (xx, -2.3, 2.23), 0.045, M['wood_d']))
    add_static(add_beam(f'AwningBrace{k}', (xx, WALL_Y - 0.06, 2.0), (xx, -2.0, 2.28), 0.04, M['wood_d']))
# awning front bar
add_static(add_cyl('AwningBar', 0.035, 0.035, 2.34, (0.69, -2.31, 2.225), M['wood_d'], 'x', 8))

# string lights under the awning edge (emissive bulbs)
add_static(add_beam('StringLightCable', (-0.42, -2.2, 2.28), (1.76, -2.2, 2.28), 0.022, M['metal']))
for k in range(6):
    bx = -0.24 + k * 0.375
    drop = 0.16 + 0.05 * math.sin(k * 1.1)
    add_static(add_cyl(f'StringLightSocket{k}', 0.03, 0.035, 0.09, (bx, -2.2, 2.25 - drop / 2 + 0.02), M['brass'], 'z', 8))
    add_static(add_sphere(f'StringLightBulb{k}', 0.068, (bx, -2.2, 2.2 - drop), M['lantern'], segments=12, rings=8))

# hanging lantern in the hatch
add_static(add_box('HatchLanternArm', (0.08, 0.42, 0.07), (0.66, -1.68, 2.12), M['brass'], bevel=0.015))
add_lantern('HatchLantern', 0.66, -1.88, 1.88, M['lantern'], size=0.23, arm_z=2.08)

# ---------------- side window (right wall, visible from harbor) ----------------
WIN_Y = -0.45
WIN_Z = 1.62
add_static(add_box('SideWinFrameT', (0.07, 1.04, 0.1), (1.92, WIN_Y, WIN_Z + 0.35), M['cream'], bevel=0.02))
add_static(add_box('SideWinFrameB', (0.09, 1.15, 0.1), (1.92, WIN_Y, WIN_Z - 0.35), M['cream'], bevel=0.02))
for sy in (-1, 1):
    add_static(add_box(f'SideWinFrame{sy}', (0.07, 0.1, 0.8), (1.92, WIN_Y + sy * 0.47, WIN_Z), M['cream'], bevel=0.02))
add_static(add_box('SideWinGlass', (0.035, 0.84, 0.6), (1.9, WIN_Y, WIN_Z), M['glass']))
add_static(add_box('SideWinMuntinV', (0.055, 0.035, 0.62), (1.93, WIN_Y, WIN_Z), M['teal_d']))
add_static(add_box('SideWinMuntinH', (0.055, 0.86, 0.035), (1.93, WIN_Y, WIN_Z), M['teal_d']))
for sy in (-1, 1):
    add_static(add_box(f'Shutter{sy}', (0.05, 0.27, 0.74), (1.94, WIN_Y + sy * 0.68, WIN_Z), M['coral'], bevel=0.018))
    for k in range(3):
        add_static(add_box(f'ShutterSlat{sy}{k}', (0.02, 0.24, 0.03), (1.97, WIN_Y + sy * 0.68, WIN_Z - 0.22 + k * 0.22), M['coral_d']))
# flower box
add_static(add_box('FlowerBox', (0.28, 1.0, 0.24), (2.02, WIN_Y, WIN_Z - 0.53), M['wood_l'], bevel=0.025))
add_static(add_box('FlowerBoxTrim', (0.32, 1.06, 0.06), (2.02, WIN_Y, WIN_Z - 0.42), M['wood_d'], bevel=0.015))
for k in range(7):
    fy = WIN_Y - 0.42 + k * 0.14
    add_static(add_sphere(f'FlowerLeaf{k}', 0.12 + (k % 2) * 0.03, (2.02 + math.sin(k * 2.1) * 0.05, fy, WIN_Z - 0.36), M['leaf'], scale=(1, 1, 0.8), segments=8, rings=6))
    add_static(add_sphere(f'FlowerBloom{k}', 0.065, (2.07, fy + 0.03, WIN_Z - 0.26 + (k % 3) * 0.03), M['flower'] if k % 2 == 0 else M['cream'], segments=8, rings=6))

# ---------------- roof (ridge along X) + corrugated ridges + weathervane ----------------
EAVE_Z = 2.55
RIDGE_Z = 3.98
RIDGE_Y = -0.05
ROOF_X = 4.95
FRONT_Y = -2.0
BACK_Y = 1.9
ROOF_T = 0.085
# slopes: from ridge to eave
for side, (ey) in (('F', FRONT_Y), ('B', BACK_Y)):
    dy = ey - RIDGE_Y
    dz = EAVE_Z - RIDGE_Z
    length = math.hypot(dy, dz)
    theta = math.atan2(-dz, abs(dy)) if side == 'F' else -math.atan2(-dz, abs(dy))
    # angle around X: front slope descends toward -Y => positive theta, back slope descends toward +Y => negative theta
    cy = (RIDGE_Y + ey) / 2
    cz = (RIDGE_Z + EAVE_Z) / 2
    add_static(add_box(f'RoofSlab{side}', (ROOF_X, length + 0.15, ROOF_T), (0, cy, cz), M['roof'], rot=(theta, 0, 0), bevel=0.02))
    # corrugation ribs
    nx, nz = 0.0, 0.0
    if side == 'F':
        nx, nz = 0.0, math.cos(theta)
    ny = -math.sin(theta) if side == 'F' else math.sin(abs(theta))
    nz = math.cos(abs(theta))
    for k in range(25):
        rx = -ROOF_X / 2 + 0.1 + k * ((ROOF_X - 0.2) / 24)
        add_static(add_box(f'RoofRib{side}{k}', (0.05, length + 0.14, 0.05), (rx, cy + ny * 0.06, cz + nz * 0.06), M['roof_d'], rot=(theta, 0, 0)))
    # eave fascia
    add_static(add_box(f'EaveFascia{side}', (ROOF_X + 0.04, 0.11, 0.16), (0, ey, EAVE_Z - 0.02), M['cream'], bevel=0.02))
    # gable bargeboards on both roof ends
    for sx in (-1, 1):
        add_static(add_beam(f'Bargeboard{side}{sx}', (sx * (ROOF_X / 2 - 0.03), RIDGE_Y, RIDGE_Z + 0.02), (sx * (ROOF_X / 2 - 0.03), ey, EAVE_Z - 0.02), 0.12, M['cream'], thick_y=0.09))

# ridge cap
add_static(add_cyl('RidgeCap', 0.115, 0.115, ROOF_X + 0.06, (0, RIDGE_Y, RIDGE_Z + 0.03), M['roof_d'], 'x', 12, bevel=0.02))
for k in range(5):
    add_static(add_box(f'RidgeClip{k}', (0.1, 0.42, 0.09), (-2.0 + k * 1.0, RIDGE_Y, RIDGE_Z + 0.11), M['metal']))

# gable triangles (x = ±1.83..±1.9)
for sx in (-1, 1):
    pts = [(WALL_Y - 0.1, 2.48), (1.45, 2.48), (RIDGE_Y, 3.9)]
    add_static(prism(f'Gable{sx}', pts, 'yz', 0.16, M['teal'], loc=(sx * 1.83, 0, 0)))
    for k in range(3):
        add_static(add_box(f'GableSeam{sx}{k}', (0.03, 2.9 - k * 0.8, 0.035), (sx * 1.915, RIDGE_Y, 2.66 + k * 0.3), M['teal_d']))
    # gable attic vent (round louver, coral frame)
    add_static(add_torus(f'GableVentRim{sx}', 0.29, 0.05, (sx * 1.92, RIDGE_Y, 3.02), M['coral'], (0, math.pi / 2, 0), 20, 7))
    add_static(add_cyl(f'GableVentDisc{sx}', 0.27, 0.27, 0.035, (sx * 1.91, RIDGE_Y, 3.02), M['teal_d'], 'x', 20))
    for k in range(3):
        add_static(add_box(f'GableVentSlat{sx}{k}', (0.04, 0.44, 0.045), (sx * 1.935, RIDGE_Y, 2.9 + k * 0.12), M['wood_l']))

# stovepipe chimney on the back slope (smoke emitted at local ~ (1.15, 0.75, 4.72))
CH_X, CH_Y = 1.15, 0.78
add_static(add_cyl('ChimneyPipe', 0.105, 0.115, 1.85, (CH_X, CH_Y, 3.85), M['metal'], 'z', 14))
add_static(add_cyl('ChimneyCollar', 0.21, 0.24, 0.16, (CH_X, CH_Y, 3.38), M['roof_d'], 'z', 14))
add_static(add_cyl('ChimneyBand', 0.125, 0.125, 0.06, (CH_X, CH_Y, 4.4), M['brass'], 'z', 14))
add_static(add_cyl('ChimneyCapStem', 0.03, 0.03, 0.3, (CH_X, CH_Y, 4.88), M['metal'], 'z', 8))
add_static(add_cone('ChimneyCap', 0.28, 0.2, (CH_X, CH_Y, 4.78), M['metal'], 14))
add_static(add_sphere('ChimneyCapTip', 0.05, (CH_X, CH_Y, 5.03), M['brass'], segments=10, rings=6))

# brass fish weathervane on the ridge
add_static(add_cyl('WeatherVaneRod', 0.028, 0.035, 0.95, (0, RIDGE_Y, RIDGE_Z + 0.56), M['brass'], 'z', 8))
add_static(add_sphere('WeatherVaneHub', 0.08, (0, RIDGE_Y, RIDGE_Z + 0.72), M['brass'], segments=12, rings=8))
fish_pts = [(-0.5, 0.0), (-0.32, 0.17), (0.02, 0.2), (0.3, 0.11), (0.52, 0.3), (0.45, 0.0), (0.52, -0.3), (0.3, -0.11), (0.02, -0.2), (-0.32, -0.17)]
add_static(prism('WeatherVaneFish', fish_pts, 'xz', 0.035, M['brass'], loc=(0, RIDGE_Y, RIDGE_Z + 0.86)))
for k in range(4):
    a = k * math.pi / 2 + math.pi / 4
    add_static(add_box(f'WeatherVaneArm{k}', (0.32, 0.025, 0.025), (0, RIDGE_Y, RIDGE_Z + 0.38), M['brass'], rot=(0, a, 0)))
    add_static(add_sphere(f'WeatherVaneTip{k}', 0.035, (math.cos(a) * 0.16, RIDGE_Y, RIDGE_Z + 0.38 + math.sin(a) * 0.16), M['brass'], segments=8, rings=6))

# ---------------- props: barrels, crates, surfboard, buoys, bench ----------------
def barrel(name, x, y, r_top=0.27, r_bot=0.31, h=0.72, mat=None):
    mat = mat or M['wood']
    add_static(add_cyl(name, r_top, r_bot, h, (x, y, 0.4 + h / 2), mat, 'z', 14, bevel=0.03))
    add_static(add_cyl(name + 'Head', r_top + 0.01, r_top + 0.01, 0.05, (x, y, 0.4 + h - 0.01), M['wood_d'], 'z', 14))
    for k, zz in enumerate((0.16, 0.5)):
        add_static(add_torus(name + f'Hoop{k}', (r_top + r_bot) / 2 - 0.01, 0.024, (x, y, 0.4 + zz * h), M['metal'], (0, 0, 0), 18, 6))
barrel('BarrelA', -1.72, -1.86, r_top=0.25, r_bot=0.28, h=0.66)
barrel('BarrelB', -1.18, -1.72, r_top=0.21, r_bot=0.24, h=0.56, mat=M['wood_l'])
# crates by the right wall
add_static(add_box('CrateA', (0.62, 0.6, 0.46), (2.12, 0.55, 0.63), M['wood_l'], rot=(0, 0, 0.18), bevel=0.035))
add_static(add_box('CrateABand', (0.66, 0.08, 0.06), (2.12, 0.55, 0.74), M['wood_d'], rot=(0, 0, 0.18)))
add_static(add_box('CrateB', (0.5, 0.48, 0.36), (2.15, 0.6, 0.4 + 0.46 + 0.18), M['wood'], rot=(0, 0, -0.15), bevel=0.03))
add_static(add_box('CrateC', (0.52, 0.5, 0.4), (2.14, -0.1, 0.6), M['wood'], rot=(0, 0, -0.08), bevel=0.03))

# surfboard leaning on the right side wall
board_pts = [(0.0, -1.08), (0.22, -0.88), (0.28, -0.32), (0.25, 0.5), (0.14, 0.94), (0.0, 1.08), (-0.14, 0.94), (-0.25, 0.5), (-0.28, -0.32), (-0.22, -0.88)]
b1 = prism('Surfboard', board_pts, 'yz', 0.07, M['board'], loc=(2.24, -1.18, 1.5))
b1.rotation_euler = (0.05, -0.16, 0)
add_static(b1)
stripe_pts = [(-0.07, -1.0), (0.07, -1.0), (0.09, 0.0), (0.06, 0.9), (-0.06, 0.9), (-0.09, 0.0)]
b2 = prism('SurfboardStripe', stripe_pts, 'yz', 0.09, M['coral'], loc=(2.24, -1.18, 1.5))
b2.rotation_euler = (0.05, -0.16, 0)
add_static(b2)
add_static(add_box('SurfboardFin', (0.03, 0.3, 0.22), (2.28, -1.48, 0.62), M['teal_d'], rot=(0, 0.15, 0), bevel=0.01))

# hanging glass floats on the wall by the door
add_static(add_beam('FloatNet', (-0.62, WALL_Y - 0.09, 1.05), (-1.52, WALL_Y - 0.09, 1.05), 0.025, M['wood_d']))
for k in range(3):
    fx = -1.36 + k * 0.27
    fz = 0.92 - (k % 2) * 0.14
    add_static(add_torus(f'FloatRope{k}', 0.09, 0.02, (fx, WALL_Y - 0.1, fz + 0.12), M['wood_d'], (math.pi / 2, 0, 0), 12, 5))
    add_static(add_sphere(f'GlassFloat{k}', 0.12, (fx, WALL_Y - 0.1, fz), M['teal_l'] if k != 1 else M['coral'], segments=14, rings=10))

# small bench on the veranda beside the door
add_static(add_box('BenchSeat', (1.0, 0.36, 0.07), (0.18, -2.12, 0.82), M['wood_l'], bevel=0.02))
for sx in (-1, 1):
    add_static(add_box(f'BenchLeg{sx}', (0.09, 0.3, 0.42), (0.18 + sx * 0.38, -2.12, 0.62), M['wood_d'], bevel=0.018))
add_static(add_box('BenchBack', (1.0, 0.06, 0.36), (0.18, -1.95, 1.02), M['wood'], rot=(-0.12, 0, 0), bevel=0.02))

obj = join_objects('HutBody', static)
print('Hut parts:', len(obj.data.polygons))
export_glb(OUT)
