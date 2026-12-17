import bpy, math, os
from mathutils import Vector
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/lake/lake-launch.glb'

clear_scene()

M = {
    'red': get_mat('HullRed', '#a9322b', metallic=0.15, roughness=0.42),
    'cream': get_mat('HullCream', '#efe2c4', metallic=0.05, roughness=0.45),
    'wood': get_mat('WoodWarm', '#9a7043', roughness=0.78),
    'wood_d': get_mat('WoodDark', '#5a3a22', roughness=0.82),
    'wood_l': get_mat('WoodLight', '#c59a63', roughness=0.75),
    'roof': get_mat('RoofDark', '#3d3430', roughness=0.85),
    'roof_t': get_mat('RoofTrim', '#59483b', roughness=0.82),
    'brass': get_mat('Brass', '#c09645', metallic=0.82, roughness=0.26),
    'metal': get_mat('Metal', '#2a2e33', metallic=0.68, roughness=0.35),
    'glass': get_mat('GlassWarm', '#ffd58a', roughness=0.3, emission='#ffb75a', strength=3.6),
    'bulb': get_mat('Bulb', '#fff1c8', roughness=0.3, emission='#ffd27a', strength=6.0),
    'seat': get_mat('SeatLeather', '#7a3f32', roughness=0.72),
    'flag': get_mat('FlagRed', '#c53a2d', roughness=0.8),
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
    bpy.ops.mesh.primitive_cube_add(size=1, location=(A + B) * 0.5)
    obj = bpy.context.active_object
    obj.name = name
    obj.dimensions = (thick, thick, d.length)
    obj.rotation_mode = 'QUATERNION'
    obj.rotation_quaternion = d.normalized().to_track_quat('Z', 'Y')
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    setup_mat(obj, mat)
    if thick > 0.08:
        shade(obj, 40)
    return obj

# ---------------- hull (forward = -Y, origin at waterline) ----------------
hull = loft_y('Hull', [
    (-3.25, 0.45, 0.36, 0.32, 2.2),
    (-2.85, 0.38, 0.78, 0.55, 2.5),
    (-2.0, 0.30, 1.04, 0.66, 2.8),
    (-0.5, 0.28, 1.12, 0.68, 3.0),
    (1.0, 0.28, 1.10, 0.68, 3.0),
    (2.3, 0.30, 0.98, 0.62, 2.8),
    (3.0, 0.36, 0.68, 0.50, 2.4),
    (3.3, 0.40, 0.40, 0.32, 2.2),
], M['red'], seg=24, smooth_angle=55)
add_static(hull)

# cream sheer strake + wood rub rail along both sides
for sx in (-1, 1):
    side_segments = [(-2.55, 0.93, 0.92), (-1.4, 1.06, 0.94), (0.4, 1.10, 0.94), (1.8, 1.05, 0.93), (2.75, 0.82, 0.88)]
    for i in range(len(side_segments) - 1):
        y1, x1, z1 = side_segments[i]
        y2, x2, z2 = side_segments[i + 1]
        add_static(add_beam(f'Bulwark{sx}{i}', (sx * x1, y1, z1), (sx * x2, y2, z2), 0.10, M['cream']))
        add_static(add_beam(f'CapRail{sx}{i}', (sx * (x1 + 0.04), y1, z1 + 0.10), (sx * (x2 + 0.04), y2, z2 + 0.10), 0.11, M['wood_l']))
        add_static(add_beam(f'RedStripe{sx}{i}', (sx * (x1 + 0.03), y1, z1 - 0.10), (sx * (x2 + 0.03), y2, z2 - 0.10), 0.045, M['red']))

# deck plates
add_static(add_box('MainDeck', (1.94, 3.75, 0.075), (0, 0.15, 0.955), M['wood'], bevel=0.025))
add_static(add_box('ForeDeck', (1.3, 1.05, 0.075), (0, -2.32, 0.875), M['wood_l'], bevel=0.025))
add_static(add_box('AftDeck', (1.5, 0.8, 0.075), (0, 2.65, 0.885), M['wood'], bevel=0.025))
for i in range(6):
    add_static(add_box(f'DeckSeamF{i}', (1.22, 0.025, 0.012), (0, -2.72 + i * 0.16, 0.917), M['wood_d']))
for i in range(7):
    add_static(add_box(f'DeckSeamM{i}', (1.86, 0.022, 0.012), (0, -1.35 + i * 0.5, 0.996), M['wood_d']))

# ---------------- open canopy cabin ----------------
CAB_Z = 0.995
ROOF_Z = 2.56
post_ys = [-1.72, -0.58, 0.58, 1.42]
for sx in (-1, 1):
    for i, cy in enumerate(post_ys):
        add_static(add_cyl(f'CabinPost{sx}{i}', 0.07, 0.085, ROOF_Z - CAB_Z - 0.05, (sx * 0.72, cy, (ROOF_Z + CAB_Z) / 2 - 0.02), M['wood_l'], 'z', 8, bevel=0.02))
        add_static(add_box(f'PostBase{sx}{i}', (0.22, 0.22, 0.1), (sx * 0.72, cy, CAB_Z + 0.05), M['wood_d'], bevel=0.025))
        add_static(add_box(f'PostCapital{sx}{i}', (0.2, 0.2, 0.12), (sx * 0.72, cy, ROOF_Z - 0.1), M['brass'], bevel=0.025))
    # side railing with balusters between posts
    for i in range(3):
        y1, y2 = post_ys[i] + 0.08, post_ys[i + 1] - 0.08
        add_static(add_beam(f'SideRail{sx}{i}', (sx * 0.72, y1, CAB_Z + 0.42), (sx * 0.72, y2, CAB_Z + 0.42), 0.06, M['wood_l']))
        add_static(add_beam(f'SideMidRail{sx}{i}', (sx * 0.72, y1, CAB_Z + 0.18), (sx * 0.72, y2, CAB_Z + 0.18), 0.04, M['wood_d']))
        for j in range(1, 4):
            t = j / 4
            by = y1 + (y2 - y1) * t
            add_static(add_box(f'SideBaluster{sx}{i}{j}', (0.04, 0.04, 0.28), (sx * 0.72, by, CAB_Z + 0.3), M['wood']))
        # drop-down window flap / curtain panel in upper half
        if i == 1:
            add_static(add_box(f'CabinCurtain{sx}{i}', (0.03, 0.78, 0.52), (sx * 0.725, (y1 + y2) / 2, CAB_Z + 0.82), M['cream'], bevel=0.01))
# front windshield (at -Y, facing forward)
WY = -1.78
add_static(add_box('Windshield', (1.22, 0.06, 0.72), (0, WY, CAB_Z + 0.95), M['glass'], rot=(math.radians(-8), 0, 0), bevel=0.03))
add_static(add_box('WindshieldTop', (1.42, 0.1, 0.1), (0, WY + 0.04, CAB_Z + 1.34), M['wood_l'], bevel=0.02))
add_static(add_box('WindshieldBottom', (1.42, 0.12, 0.09), (0, WY - 0.01, CAB_Z + 0.56), M['wood_l'], bevel=0.02))
for sx in (-1, 1):
    add_static(add_box(f'WindshieldSide{sx}', (0.1, 0.1, 0.82), (sx * 0.66, WY + 0.03, CAB_Z + 0.95), M['wood_l'], rot=(math.radians(-8), 0, 0), bevel=0.02))
add_static(add_box('WindshieldMullion', (0.045, 0.07, 0.72), (0, WY, CAB_Z + 0.95), M['wood_d'], rot=(math.radians(-8), 0, 0)))

# curved roof: layered dark roof + wood edge trim + skylight strip
add_static(add_box('CabinRoof', (1.82, 4.05, 0.12), (0, -0.12, ROOF_Z), M['roof'], bevel=0.05, seg=3, smooth_angle=40))
add_static(add_box('CabinRoofCrown', (1.25, 3.55, 0.13), (0, -0.12, ROOF_Z + 0.13), M['roof_t'], bevel=0.06, seg=3, smooth_angle=40))
for sx in (-1, 1):
    add_static(add_box(f'RoofEave{sx}', (0.1, 4.12, 0.1), (sx * 0.9, -0.12, ROOF_Z - 0.02), M['wood_l'], bevel=0.025))
    add_static(add_box(f'RoofCrownRail{sx}', (0.06, 3.45, 0.06), (sx * 0.6, -0.12, ROOF_Z + 0.22), M['wood_l'], bevel=0.015))
add_static(add_torus('RoofRoofRack', 0.32, 0.04, (0, -0.12, ROOF_Z + 0.26), M['brass'], (math.pi / 2, 0, 0), 20, 6))
add_static(add_torus('RoofRoofRackB', 0.32, 0.04, (0, 1.5, ROOF_Z + 0.26), M['brass'], (math.pi / 2, 0, 0), 20, 6))
add_static(add_torus('RoofRoofRackC', 0.32, 0.04, (0, -1.7, ROOF_Z + 0.26), M['brass'], (math.pi / 2, 0, 0), 20, 6))

# interior: bench rows + table + hanging lanterns
for row, sy in enumerate([-0.95, 0.05, 0.98]):
    add_static(add_box(f'SeatCushion{row}', (1.08, 0.42, 0.13), (0, sy, CAB_Z + 0.44), M['seat'], bevel=0.04, seg=2, smooth_angle=40))
    add_static(add_box(f'SeatBase{row}', (1.12, 0.4, 0.36), (0, sy, CAB_Z + 0.2), M['wood_d'], bevel=0.025))
    add_static(add_box(f'SeatBack{row}', (1.08, 0.1, 0.5), (0, sy + 0.23, CAB_Z + 0.76), M['seat'], rot=(math.radians(-10), 0, 0), bevel=0.035))
add_static(add_box('CabinTable', (0.55, 0.52, 0.06), (0, 0.5, CAB_Z + 0.68), M['wood_l'], bevel=0.02))
add_static(add_cyl('CabinTablePed', 0.045, 0.065, 0.6, (0, 0.5, CAB_Z + 0.35), M['wood_d'], 'z', 8))
for i, ly in enumerate([-1.15, -0.25, 0.7]):
    add_static(add_cyl(f'CabinLanternChain{i}', 0.014, 0.014, 0.34, (0, ly, ROOF_Z - 0.26), M['brass'], 'z', 6))
    add_static(add_sphere(f'CabinLantern{i}', 0.13, (0, ly, ROOF_Z - 0.48), M['bulb'], segments=14, rings=10))
    add_static(add_torus(f'CabinLanternRing{i}', 0.16, 0.028, (0, ly, ROOF_Z - 0.44), M['brass'], (0, 0, 0), 16, 6))

# ---------------- smokestack + bell + bow lantern ----------------
STACK_Y = -2.12
add_static(add_box('StackBase', (0.62, 0.62, 0.28), (0, STACK_Y, CAB_Z + 0.14), M['wood_d'], bevel=0.05))
add_static(add_cyl('Funnel', 0.19, 0.23, 3.05, (0, STACK_Y, 2.55), M['metal'], 'z', 18, bevel=0.025))
for zz in (1.65, 2.55, 3.42):
    add_static(add_cyl('FunnelBand', 0.215, 0.235, 0.12, (0, STACK_Y, zz), M['brass'], 'z', 18))
add_static(add_cyl('FunnelCrown', 0.31, 0.2, 0.3, (0, STACK_Y, 4.15), M['metal'], 'z', 18, bevel=0.035))
add_static(add_torus('FunnelCrownRing', 0.3, 0.045, (0, STACK_Y, 4.3), M['brass'], (0, 0, 0), 20, 6))
for a in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
    add_static(add_beam('FunnelStay', (0, STACK_Y, 3.55), (math.cos(a) * 0.42, STACK_Y + math.sin(a) * 0.42, 4.0), 0.032, M['metal']))
add_static(add_cyl('FunnelPipe', 0.035, 0.035, 0.55, (0.26, STACK_Y + 0.25, 4.46), M['brass'], 'z', 8))
add_static(add_cone('FunnelCap', 0.16, 0.14, (0.26, STACK_Y + 0.25, 4.77), M['metal'], 10))
add_static(add_cyl('SteamWhistle', 0.05, 0.065, 0.42, (-0.34, STACK_Y + 0.1, 3.4), M['brass'], 'z', 10, bevel=0.02))
add_static(add_sphere('WhistleTop', 0.075, (-0.34, STACK_Y + 0.1, 3.64), M['brass'], segments=10, rings=8))
# ship bell in a small wooden arch next to the windshield
add_static(add_box('BellArch', (0.1, 0.1, 0.72), (-0.52, WY + 0.25, CAB_Z + 1.34), M['wood_l'], bevel=0.02))
add_static(add_box('BellArchArm', (0.5, 0.1, 0.1), (-0.28, WY + 0.25, CAB_Z + 1.64), M['wood_l'], bevel=0.025))
add_static(add_cyl('BellStem', 0.028, 0.028, 0.24, (-0.48, WY + 0.25, CAB_Z + 1.5), M['brass'], 'z', 8))
add_static(add_cone('Bell', 0.16, 0.28, (-0.48, WY + 0.25, CAB_Z + 1.28), M['brass'], 14))

# bowsprit + bow lantern + pennant at the prow
add_static(add_beam('Bowsprit', (0, -2.92, 1.02), (0, -4.12, 1.46), 0.09, M['wood_l']))
add_static(add_sphere('BowspritCap', 0.11, (0, -4.16, 1.48), M['brass'], segments=12, rings=8))
add_static(add_cyl('BowLanternChain', 0.018, 0.018, 0.45, (0, -3.75, 1.12), M['metal'], 'z', 6))
add_static(add_box('BowLanternCage', (0.24, 0.24, 0.34), (0, -3.75, 0.81), M['metal'], bevel=0.035))
add_static(add_box('BowLanternGlow', (0.17, 0.17, 0.25), (0, -3.75, 0.81), M['bulb'], bevel=0.04))
add_static(add_cone('BowLanternCap', 0.22, 0.16, (0, -3.75, 1.02), M['metal'], 4, rot=(0, 0, math.pi / 4)))
add_static(prism('BowSpritFlag', [(0, 0), (0, -0.52), (0.58, -0.2), (0, 0.08)], 'xy', 0.025, M['flag'], loc=(0, -4.12, 1.56), bevel=0.0))

# ---------------- aft deck, rail, stern flag ----------------
for sx in (-1, 1):
    p1 = (sx * 0.94, 1.72, CAB_Z + 0.1)
    p2 = (sx * 0.88, 3.0, CAB_Z + 0.1)
    add_static(add_beam(f'AftRail{sx}', (p1[0], p1[1], CAB_Z + 0.56), (p2[0], p2[1], CAB_Z + 0.56), 0.075, M['wood_l']))
    add_static(add_beam(f'AftRailLow{sx}', (p1[0], p1[1], CAB_Z + 0.28), (p2[0], p2[1], CAB_Z + 0.28), 0.05, M['wood_d']))
    for t in (0.15, 0.42, 0.68, 0.92):
        px = p1[0] + (p2[0] - p1[0]) * t
        py = p1[1] + (p2[1] - p1[1]) * t
        add_static(add_box(f'AftBaluster{sx}{t}', (0.05, 0.05, 0.46), (px, py, CAB_Z + 0.33), M['wood']))
add_static(add_beam('AftSternRail', (-0.86, 3.04, CAB_Z + 0.56), (0.86, 3.04, CAB_Z + 0.56), 0.08, M['wood_l']))
add_static(add_beam('AftSternRailLow', (-0.86, 3.04, CAB_Z + 0.28), (0.86, 3.04, CAB_Z + 0.28), 0.05, M['wood_d']))
for t in (-0.6, -0.2, 0.2, 0.6):
    add_static(add_box(f'AftSternBaluster{t}', (0.05, 0.05, 0.46), (t, 3.04, CAB_Z + 0.33), M['wood']))
add_static(add_cyl('SternStaff', 0.045, 0.06, 1.9, (0, 3.05, 1.95), M['wood_l'], 'z', 8, bevel=0.015))
add_static(add_sphere('SternStaffBall', 0.09, (0, 3.05, 2.93), M['brass'], segments=12, rings=8))
add_static(prism('SternFlag', [(0, 0), (0, 0.55), (0.72, 0.3), (0, 0.05)], 'xy', 0.025, M['flag'], loc=(0, 3.05, 2.7)))

# life rings hanging on the cabin sides + rope coils on decks
for sx in (-1, 1):
    add_static(add_torus(f'LifeRing{sx}', 0.27, 0.075, (sx * 0.79, 1.0, CAB_Z + 0.6), M['cream'] if sx < 0 else M['red'], (0, math.pi / 2, 0), 18, 7))
    add_static(add_torus(f'LifeRingBand{sx}', 0.27, 0.08, (sx * 0.8, 1.0, CAB_Z + 0.6), M['red'] if sx < 0 else M['cream'], (0, math.pi / 2, 0), 18, 7))
add_static(add_torus('ForeRopeA', 0.3, 0.065, (0.36, -2.3, 0.93), M['rope'], (0, 0, 0), 18, 6))
add_static(add_torus('ForeRopeB', 0.2, 0.06, (0.36, -2.3, 1.02), M['rope'], (0, 0, 0), 16, 6))
add_static(add_box('CargoCrate', (0.55, 0.5, 0.42), (-0.22, -2.38, 1.12), M['wood_d'], rot=(0, 0, 0.12), bevel=0.035))

# ---------------- mast details: flag halyards + fender floats ----------------
for sx in (-1, 1):
    for fy in (-1.2, 1.3):
        add_static(add_cyl(f'Fender{sx}{fy}', 0.09, 0.11, 0.45, (sx * 1.18, fy, 0.82), M['rope'], 'z', 10, bevel=0.03))
        add_static(add_cyl(f'FenderStrap{sx}{fy}', 0.016, 0.016, 0.24, (sx * 1.17, fy, 1.13), M['metal'], 'z', 6))

obj = join_objects('LaunchBody', static)
print('Launch parts:', len(obj.data.polygons))
export_glb(OUT)
