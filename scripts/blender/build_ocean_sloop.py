import bpy, math, os
from mathutils import Vector
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/ocean/ocean-sloop.glb'

clear_scene()

M = {
    'hull': get_mat('HullTeal', '#1f6b70', metallic=0.08, roughness=0.42),
    'cream': get_mat('HullCream', '#f0e2c4', roughness=0.5),
    'deck': get_mat('WoodDeck', '#b98a55', roughness=0.8),
    'wood': get_mat('WoodWarm', '#9a7043', roughness=0.78),
    'wood_d': get_mat('WoodDark', '#57381f', roughness=0.85),
    'wood_l': get_mat('WoodLight', '#cfa164', roughness=0.74),
    'sail': get_mat('SailCanvas', '#f4e8cc', roughness=0.86),
    'stripe': get_mat('SailStripe', '#d4573a', roughness=0.86),
    'brass': get_mat('Brass', '#c09645', metallic=0.82, roughness=0.26),
    'metal': get_mat('Metal', '#2a2e33', metallic=0.68, roughness=0.35),
    'glass': get_mat('GlassWarm', '#ffd58a', roughness=0.3, emission='#ffb75a', strength=4.2),
    'lantern': get_mat('LanternGlow', '#fff1c8', roughness=0.3, emission='#ffd27a', strength=6.2),
    'rope': get_mat('Rope', '#c9a76c', roughness=0.95),
    'red': get_mat('BuoyRed', '#c23a2c', roughness=0.62),
    'flag': get_mat('FlagCoral', '#e2573a', roughness=0.82),
    'seat': get_mat('SeatTeak', '#8a5a33', roughness=0.72),
}
M['sail'].use_backface_culling = False
M['stripe'].use_backface_culling = False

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
    if thick > 0.035:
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

# ---------------- hull (bow toward -Y, origin at waterline) ----------------
HULL_SECTIONS = [
    (-3.35, 0.36, 0.12, 0.26, 2.2),
    (-3.05, 0.20, 0.36, 0.46, 2.4),
    (-2.45, 0.10, 0.62, 0.58, 2.6),
    (-1.5, 0.04, 0.82, 0.64, 2.8),
    (-0.2, 0.02, 0.92, 0.66, 3.0),
    (1.1, 0.02, 0.92, 0.66, 3.0),
    (2.2, 0.06, 0.82, 0.64, 2.8),
    (2.95, 0.12, 0.64, 0.58, 2.6),
    (3.35, 0.2, 0.48, 0.5, 2.5),
]
add_static(loft_y('Hull', HULL_SECTIONS, M['hull'], seg=28, smooth_angle=58))

# cream sheer strake + wood cap rail along both sides
strake = [(-2.75, 0.50, 0.50), (-2.1, 0.70, 0.53), (-1.2, 0.84, 0.54), (0.4, 0.91, 0.54), (1.8, 0.86, 0.54), (2.75, 0.67, 0.52)]
rail = [(-2.9, 0.46, 0.66), (-2.35, 0.65, 0.70), (-1.5, 0.83, 0.71), (0.2, 0.93, 0.71), (1.4, 0.91, 0.71), (2.4, 0.79, 0.72), (3.2, 0.55, 0.72)]
for sx in (-1, 1):
    for i in range(len(strake) - 1):
        y1, x1, z1 = strake[i]
        y2, x2, z2 = strake[i + 1]
        add_static(add_beam(f'Strake{sx}{i}', (sx * x1, y1, z1), (sx * x2, y2, z2), 0.11, M['cream']))
        add_static(add_beam(f'StrakeLine{sx}{i}', (sx * (x1 + 0.03), y1, z1 - 0.09), (sx * (x2 + 0.03), y2, z2 - 0.09), 0.04, M['wood_d']))
    for i in range(len(rail) - 1):
        y1, x1, z1 = rail[i]
        y2, x2, z2 = rail[i + 1]
        add_static(add_beam(f'CapRail{sx}{i}', (sx * x1, y1, z1), (sx * x2, y2, z2), 0.09, M['wood_l']))
    # boot stripe at the waterline
    boot = [(-2.6, 0.56, 0.08), (-1.8, 0.77, 0.03), (0.0, 0.9, 0.02), (1.5, 0.88, 0.02), (2.5, 0.74, 0.04), (3.15, 0.5, 0.08)]
    for i in range(len(boot) - 1):
        y1, x1, z1 = boot[i]
        y2, x2, z2 = boot[i + 1]
        add_static(add_beam(f'BootStripe{sx}{i}', (sx * (x1 + 0.012), y1, z1), (sx * (x2 + 0.012), y2, z2), 0.055, M['red']))

# keel + stem + bowsprit
add_static(add_beam('Keel', (0, -2.85, -0.45), (0, 3.12, -0.43), 0.15, M['wood_d']))
add_static(add_beam('Stem', (0, -3.32, 0.5), (0, -3.62, 0.96), 0.12, M['wood_l']))
add_static(add_beam('Bowsprit', (0, -3.02, 0.78), (0, -4.28, 1.08), 0.095, M['wood_l']))
add_static(add_sphere('BowspritCap', 0.11, (0, -4.3, 1.095), M['brass'], segments=12, rings=8))
add_static(add_beam('BowspritBase', (0, -2.55, 0.72), (0, -3.1, 0.84), 0.14, M['wood_d']))
add_static(add_torus('BowEye', 0.085, 0.025, (0, -3.68, 0.86), M['brass'], (math.pi / 2, 0, 0), 14, 6))

# deck planking (teak) as a flattened outline
deck_pts = [(0, -2.95), (0.38, -2.55), (0.68, -1.8), (0.84, -0.6), (0.85, 0.8), (0.82, 1.8), (0.74, 2.45), (0.6, 3.08), (0.48, 3.28),
            (-0.48, 3.28), (-0.6, 3.08), (-0.74, 2.45), (-0.82, 1.8), (-0.85, 0.8), (-0.84, -0.6), (-0.68, -1.8), (-0.38, -2.55)]
add_static(prism('Deck', deck_pts, 'xy', 0.075, M['deck'], loc=(0, 0, 0.70)))
for i in range(11):
    yy = -2.35 + i * 0.47
    w = 1.32 - abs(yy - 0.3) * 0.075
    add_static(add_box(f'DeckSeam{i}', (max(0.6, w), 0.025, 0.012), (0, yy, 0.742), M['wood_d']))

# ---------------- mast, boom, rigging, sails ----------------
MAST_Y = -0.55
MAST_TOP = 7.6
add_static(add_cyl('Mast', 0.045, 0.09, MAST_TOP - 0.62, (0, MAST_Y, (MAST_TOP + 0.62) / 2), M['wood_l'], 'z', 14, bevel=0.012))
add_static(add_box('MastStep', (0.34, 0.42, 0.2), (0, MAST_Y, 0.82), M['wood_d'], bevel=0.03))
add_static(add_sphere('MastTruck', 0.085, (0, MAST_Y, MAST_TOP + 0.03), M['brass'], segments=12, rings=8))
for i, zz in enumerate((1.55, 2.9, 5.6, 7.25)):
    add_static(add_cyl(f'MastBand{i}', 0.095 - i * 0.01, 0.1 - i * 0.01, 0.09, (0, MAST_Y, zz), M['brass'], 'z', 14))
# boom
BOOM_Z = 1.48
add_static(add_cyl('Boom', 0.05, 0.058, 3.48, (0, 1.18, BOOM_Z), M['wood_l'], 'y', 12, bevel=0.01))
add_static(add_torus('Gooseneck', 0.095, 0.03, (0, MAST_Y, BOOM_Z), M['brass'], (math.pi / 2, 0, 0), 16, 6))
add_static(add_cyl('BoomEndCap', 0.062, 0.062, 0.06, (0, 2.93, BOOM_Z), M['brass'], 'y', 10))
# boom crutch / mainsheet
add_static(add_beam('MainsheetA', (0, 2.68, BOOM_Z - 0.02), (0, 2.82, 0.86), 0.03, M['rope']))
add_static(add_beam('MainsheetB', (0, 2.46, BOOM_Z - 0.02), (0, 2.82, 0.86), 0.03, M['rope']))
add_static(add_sphere('MainsheetBlock', 0.055, (0, 2.8, 0.86), M['wood_d'], segments=10, rings=6))
# topping lift + band
add_static(add_beam('ToppingLift', (0, MAST_Y, MAST_TOP - 0.35), (0, 2.86, BOOM_Z + 0.04), 0.022, M['rope']))

# stays and shrouds
add_static(add_beam('Forestay', (0, -4.2, 1.08), (0, MAST_Y, MAST_TOP - 0.18), 0.024, M['metal']))
add_static(add_beam('Backstay', (0, MAST_Y, MAST_TOP - 0.1), (0, 3.28, 0.86), 0.024, M['metal']))
for sx in (-1, 1):
    for j, cy in enumerate((-0.15, 0.55)):
        add_static(add_beam(f'Shroud{sx}{j}', (0, MAST_Y, MAST_TOP - 1.15 - j * 0.35), (sx * 0.86, cy, 0.82), 0.024, M['metal']))
        add_static(add_box(f'Chainplate{sx}{j}', (0.07, 0.14, 0.1), (sx * 0.88, cy, 0.74), M['brass'], bevel=0.015))

def sail_vert(P0, P1, P2, s, u, bulge, xoff=0.0):
    ly = P0[0] + (P1[0] - P0[0]) * s
    lz = P0[1] + (P1[1] - P0[1]) * s
    ry = P2[0] + (P1[0] - P2[0]) * s
    rz = P2[1] + (P1[1] - P2[1]) * s
    y = ly + (ry - ly) * u
    z = lz + (rz - lz) * u
    x = bulge * math.sin(math.pi * s) * math.sin(math.pi * u) * (0.35 + 0.65 * u) + xoff
    return (x, y, z)

def make_sail(name, P0, P1, P2, bulge, mat, ns=12, nu=10, s0=0.0, s1=1.0, u0=0.0, u1=1.0, xoff=0.0):
    verts = []
    faces = []
    for i in range(ns + 1):
        s = s0 + (s1 - s0) * i / ns
        for j in range(nu + 1):
            u = u0 + (u1 - u0) * j / nu
            verts.append(sail_vert(P0, P1, P2, s, u, bulge, xoff))
    for i in range(ns):
        for j in range(nu):
            a = i * (nu + 1) + j
            b = a + 1
            c = a + nu + 1
            d = c + 1
            faces.append((a, c, d, b))
    return _finish_mesh(name, verts, faces, mat, smooth_angle=75)

MAIN = ((-0.58, 1.54), (-0.58, 7.08), (2.68, 1.5))
add_static(make_sail('Mainsail', MAIN[0], MAIN[1], MAIN[2], 0.6, M['sail'], ns=14, nu=10))
add_static(make_sail('MainsailStripe', MAIN[0], MAIN[1], MAIN[2], 0.6, M['stripe'], ns=5, nu=10, s0=0.16, s1=0.31, u0=0.04, u1=0.96, xoff=0.018))
add_static(make_sail('MainsailStripe2', MAIN[0], MAIN[1], MAIN[2], 0.6, M['stripe'], ns=3, nu=10, s0=0.40, s1=0.445, u0=0.04, u1=0.96, xoff=0.018))

JIB = ((-3.98, 1.04), (-0.82, 6.3), (-0.46, 1.72))
add_static(make_sail('Jib', JIB[0], JIB[1], JIB[2], 0.4, M['sail'], ns=12, nu=8))
add_static(make_sail('JibStripe', JIB[0], JIB[1], JIB[2], 0.4, M['stripe'], ns=4, nu=8, s0=0.18, s1=0.33, u0=0.05, u1=0.95, xoff=0.015))
# sail hanks along the forestay
for k in range(5):
    f = 0.12 + k * 0.19
    add_static(add_sphere(f'Hank{k}', 0.035, (0, -4.2 + (MAST_Y + 4.2) * f * 0.94 + 0.15, 1.08 + (MAST_TOP - 0.18 - 1.08) * f), M['brass'], segments=8, rings=6))
# boom sail cover ties + clew outhaul
add_static(add_beam('ClewOuthaul', (-0.52, 1.57, 1.48), (0, 2.86, BOOM_Z), 0.028, M['rope']))
add_static(add_beam('TackLine', (-0.52, 1.57, 1.48), (0, MAST_Y, 1.62), 0.028, M['rope']))

# masthead pennant
add_static(prism('Pennant', [(-0.55, 7.52), (0.18, 7.4), (-0.55, 7.28)], 'yz', 0.02, M['flag']))

# ---------------- cabin trunk on deck ----------------
CAB_Y = -1.45
add_static(add_box('CabinBase', (1.02, 1.42, 0.38), (0, CAB_Y, 0.93), M['cream'], bevel=0.05, smooth_angle=40))
add_static(add_box('CabinTrim', (1.08, 1.48, 0.1), (0, CAB_Y, 0.78), M['hull'], bevel=0.025))
add_static(add_box('CabinRoof', (1.16, 1.56, 0.075), (0, CAB_Y, 1.155), M['wood_l'], bevel=0.03, smooth_angle=40))
add_static(add_box('CabinRoofTrim', (1.2, 0.08, 0.06), (0, CAB_Y - 0.76, 1.15), M['hull']))
add_static(add_box('CabinRoofTrimB', (1.2, 0.08, 0.06), (0, CAB_Y + 0.76, 1.15), M['hull']))
# skylight with glowing glass top
add_static(add_box('Skylight', (0.5, 0.66, 0.1), (0, CAB_Y + 0.12, 1.235), M['wood_d'], bevel=0.025))
add_static(add_box('SkylightGlass', (0.38, 0.52, 0.025), (0, CAB_Y + 0.12, 1.29), M['glass'], bevel=0.01), )
# brass handrails on the cabin roof
for sx in (-1, 1):
    add_static(add_cyl(f'CabinGrab{sx}', 0.022, 0.022, 0.78, (sx * 0.46, CAB_Y, 1.28), M['brass'], 'y', 8))
    for j, yy in enumerate((-0.31, 0.31)):
        add_static(add_cyl(f'CabinGrabPost{sx}{j}', 0.018, 0.018, 0.11, (sx * 0.46, CAB_Y + yy, 1.225), M['brass'], 'z', 6))
# portholes on both cabin sides
for sx in (-1, 1):
    for j, yy in enumerate((-1.75, -1.15)):
        add_static(add_torus(f'PortholeRim{sx}{j}', 0.135, 0.032, (sx * 0.535, yy, 0.99), M['brass'], (0, math.pi / 2, 0), 18, 6))
        add_static(add_cyl(f'PortholeGlass{sx}{j}', 0.115, 0.115, 0.025, (sx * 0.53, yy, 0.99), M['glass'], 'x', 16))
        add_static(add_box(f'PortholeHatch{sx}{j}', (0.03, 0.36, 0.08), (sx * 0.55, yy, 1.14), M['brass'], bevel=0.012))

# ---------------- cockpit, wheel, stern rail ----------------
for sx in (-1, 1):
    add_static(add_box(f'CockpitCoaming{sx}', (0.08, 2.05, 0.22), (sx * 0.78, 1.85, 0.83), M['hull'], bevel=0.02))
    add_static(add_box(f'Bench{sx}', (0.3, 1.86, 0.08), (sx * 0.61, 1.85, 0.93), M['seat'], bevel=0.025))
    add_static(add_box(f'BenchBack{sx}', (0.07, 1.86, 0.26), (sx * 0.74, 1.85, 1.05), M['seat'], rot=(0, sx * -0.12, 0), bevel=0.02))
    for j, yy in enumerate((1.0, 2.15)):
        add_static(add_box(f'BenchBrace{sx}{j}', (0.08, 0.12, 0.24), (sx * 0.62, yy, 0.8), M['wood_d']))
add_static(add_box('CockpitSole', (1.22, 1.9, 0.05), (0, 1.85, 0.745), M['wood_d']))
add_static(add_box('HelmPedestal', (0.22, 0.26, 0.62), (0, 0.78, 1.04), M['wood_d'], bevel=0.035))
add_static(add_box('HelmTop', (0.34, 0.2, 0.08), (0, 0.68, 1.33), M['brass'], bevel=0.02))
add_static(add_torus('WheelRim', 0.27, 0.035, (0, 0.55, 1.3), M['brass'], (math.pi / 2, 0, 0), 24, 8))
add_static(add_sphere('WheelHub', 0.07, (0, 0.55, 1.3), M['brass'], segments=12, rings=8))
for k in range(8):
    a = k * math.pi / 4
    dx, dz = math.cos(a), math.sin(a)
    add_static(add_beam(f'WheelSpoke{k}', (dx * 0.06, 0.55, 1.3 + dz * 0.06), (dx * 0.29, 0.55, 1.3 + dz * 0.29), 0.03, M['wood_l']))
    add_static(add_cyl(f'WheelHandle{k}', 0.026, 0.032, 0.16, (dx * 0.34, 0.55, 1.3 + dz * 0.34), M['wood_d'], 'y', 8))
# compass binnacle in front of the wheel
add_static(add_cyl('Binnacle', 0.1, 0.13, 0.26, (0, 1.22, 0.88), M['brass'], 'z', 12))
add_static(add_sphere('CompassDome', 0.105, (0, 1.22, 1.02), M['brass'], scale=(1, 1, 0.7), segments=14, rings=8))

# stern rail
for sx in (-1, 1):
    for j, yy in enumerate((2.05, 2.62, 3.08)):
        add_static(add_box(f'SternPost{sx}{j}', (0.055, 0.055, 0.82), (sx * (0.62 + (3.08 - yy) * 0.14), yy, 1.13), M['wood_l'], bevel=0.012))
    add_static(add_beam(f'SternRailTop{sx}', (sx * 0.78, 2.0, 1.52), (sx * 0.6, 3.12, 1.52), 0.06, M['wood_l']))
    add_static(add_beam(f'SternRailMid{sx}', (sx * 0.78, 2.0, 1.18), (sx * 0.6, 3.12, 1.18), 0.04, M['wood_d']))
add_static(add_beam('SternRailBackTop', (-0.6, 3.12, 1.52), (0.6, 3.12, 1.52), 0.07, M['wood_l']))
add_static(add_beam('SternRailBackMid', (-0.6, 3.12, 1.18), (0.6, 3.12, 1.18), 0.045, M['wood_d']))
# bow pulpit rail
for sx in (-1, 1):
    add_static(add_box(f'BowPulpitPost{sx}', (0.055, 0.055, 0.5), (sx * 0.3, -2.55, 0.94), M['wood_l'], bevel=0.012))
    add_static(add_beam(f'BowPulpitRail{sx}', (sx * 0.3, -2.55, 1.18), (sx * 0.16, -3.28, 1.12), 0.06, M['wood_l']))
add_static(add_beam('BowPulpitFront', (-0.16, -3.28, 1.12), (0.16, -3.28, 1.12), 0.055, M['brass']))
# rudder
add_static(prism('Rudder', [(3.1, 0.76), (3.5, 0.72), (3.68, -0.42), (3.28, -0.38), (3.18, 0.1)], 'yz', 0.085, M['wood_d'], loc=(0, 0, 0)))
add_static(add_cyl('RudderStock', 0.055, 0.065, 0.85, (0, 3.22, 0.74), M['brass'], 'z', 10))

# ---------------- lanterns + lights (local positions used by runtime) ----------------
# stern lantern on a little carved post: local (0, 3.05, 1.72)
add_static(add_box('SternLanternPost', (0.1, 0.1, 0.72), (0, 3.08, 1.05), M['wood_l'], bevel=0.02))
add_static(add_box('SternLanternArm', (0.34, 0.07, 0.07), (0, 2.96, 1.42), M['wood_l'], bevel=0.015))
add_lantern('SternLantern', 0, 3.02, 1.68, M['lantern'], size=0.24, arm_z=1.42)
# small lantern hanging off the boom near the mast: local (0, 0.5, 1.22)
add_lantern('BoomLantern', 0, 0.5, 1.22, M['lantern'], size=0.2, arm_z=BOOM_Z - 0.03)

# ---------------- deck props ----------------
# rope coils on the foredeck
add_static(add_torus('RopeCoil1', 0.2, 0.05, (0.36, -1.85, 0.79), M['rope'], (0, 0, 0), 18, 6))
add_static(add_torus('RopeCoil2', 0.14, 0.045, (0.36, -1.85, 0.86), M['rope'], (0, 0, 0), 16, 6))
# small barrel on deck
def barrel(name, x, y, z, r_top=0.16, r_bot=0.175, h=0.4):
    add_static(add_cyl(name, r_top, r_bot, h, (x, y, z + h / 2), M['wood'], 'z', 14, bevel=0.02))
    for k, zz in enumerate((0.28, 0.74)):
        add_static(add_torus(name + f'Hoop{k}', (r_top + r_bot) / 2 - 0.008, 0.018, (x, y, z + zz * h), M['metal'], (0, 0, 0), 16, 5))
barrel('DeckBarrel', -0.38, -2.36, 0.74, r_top=0.15, r_bot=0.17, h=0.38)
add_static(add_box('DeckCrate', (0.36, 0.34, 0.28), (0.32, -2.32, 0.885), M['wood_d'], rot=(0, 0, 0.16), bevel=0.025))
add_static(add_box('DeckCrateBand', (0.1, 0.38, 0.03), (0.32, -2.32, 0.95), M['wood_l'], rot=(0, 0, 0.16)))

# fenders hanging along both sides
for sx in (-1, 1):
    for fy in (-0.65, 1.35):
        add_static(add_cyl(f'Fender{sx}{fy}', 0.09, 0.11, 0.44, (sx * 1.01, fy, 0.42), M['rope'], 'z', 10, bevel=0.03))
        add_static(add_cyl(f'FenderStrap{sx}{fy}', 0.018, 0.018, 0.28, (sx * 0.99, fy, 0.72), M['metal'], 'z', 6))

# life ring on the stern rail side
add_static(add_torus('LifeRing', 0.24, 0.07, (0.66, 2.35, 1.3), M['cream'], (0, math.pi / 2, 0), 18, 7))
add_static(add_torus('LifeRingBand', 0.24, 0.076, (0.67, 2.35, 1.3), M['red'], (0, math.pi / 2, 0), 18, 7))
add_static(add_torus('LifeRingCore', 0.19, 0.012, (0.66, 2.35, 1.3), M['metal'], (0, math.pi / 2, 0), 16, 5))

# brass ship bell on a little bracket by the mast
add_static(add_box('BellBracket', (0.08, 0.08, 0.5), (-0.36, MAST_Y + 0.1, 1.06), M['wood_l'], bevel=0.015))
add_static(add_cone('ShipBell', 0.12, 0.22, (-0.36, MAST_Y + 0.1, 1.29), M['brass'], 14))
add_static(add_sphere('BellClapper', 0.04, (-0.36, MAST_Y + 0.1, 1.16), M['metal'], segments=8, rings=6))

obj = join_objects('SloopBody', static)
print('Sloop parts:', len(obj.data.polygons))
export_glb(OUT)
