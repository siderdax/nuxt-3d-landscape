import bpy, math, os
from mathutils import Vector
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/cyclades/cyclades-caique.glb'

clear_scene()

M = {
    'hull': get_mat('CaiqueBlue', '#1f5f8f', metallic=0.06, roughness=0.46),
    'hull_d': get_mat('CaiqueBlueDark', '#173f66', roughness=0.5),
    'cream': get_mat('CaiqueCream', '#f1e5ca', roughness=0.55),
    'red': get_mat('CaiqueCoral', '#c9563a', roughness=0.52),
    'white': get_mat('CaiqueWhite', '#f4f0e4', roughness=0.62),
    'deck': get_mat('WoodDeck', '#b98a55', roughness=0.8),
    'wood': get_mat('WoodWarm', '#9a7043', roughness=0.78),
    'wood_d': get_mat('WoodDark', '#57381f', roughness=0.85),
    'wood_l': get_mat('WoodLight', '#cfa164', roughness=0.74),
    'sail': get_mat('FurledCanvas', '#efe0be', roughness=0.86),
    'roof': get_mat('CabinRoof', '#b04b32', roughness=0.65),
    'brass': get_mat('Brass', '#c09645', metallic=0.82, roughness=0.26),
    'metal': get_mat('Metal', '#2a2e33', metallic=0.68, roughness=0.35),
    'glass': get_mat('GlassWarm', '#ffd58a', roughness=0.3, emission='#ffb75a', strength=4.0),
    'lantern': get_mat('LanternGlow', '#fff1c8', roughness=0.3, emission='#ffd27a', strength=6.2),
    'rope': get_mat('Rope', '#c9a76c', roughness=0.95),
    'net': get_mat('FishingNet', '#37655d', roughness=0.95),
    'fish': get_mat('FishSilver', '#b9cbd2', metallic=0.35, roughness=0.35),
    'black': get_mat('EyeBlack', '#14181c', roughness=0.3),
    'leaf': get_mat('Leaf', '#4e7a3d', roughness=0.9),
}
M['sail'].use_backface_culling = False

static = []
def add_static(o):
    static.append(o)
    return o

def add_cyl(name, r_top, r_bot, height, loc, mat, axis='z', segments=12, bevel=0.0):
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

def add_lantern(name, x, y, z, mat, size=0.22, arm_z=None):
    if arm_z is not None:
        add_static(add_cyl(f'{name}Chain', 0.014, 0.014, max(0.05, arm_z - z - size * 0.6), (x, y, (arm_z + z + size * 0.6) / 2), M['metal'], 'z', 6))
    add_static(add_box(f'{name}Base', (size, size, 0.04), (x, y, z - size * 0.56), M['metal'], bevel=0.01))
    add_static(add_box(f'{name}Top', (size, size, 0.04), (x, y, z + size * 0.56), M['metal'], bevel=0.01))
    for dx in (-1, 1):
        for dy in (-1, 1):
            add_static(add_box(f'{name}Bar{dx}{dy}', (0.022, 0.022, size * 1.1), (x + dx * size * 0.42, y + dy * size * 0.42, z), M['metal']))
    add_static(add_box(f'{name}Glow', (size * 0.66, size * 0.66, size * 0.85), (x, y, z), mat, bevel=0.025, smooth_angle=50))
    add_static(add_cone(f'{name}Cap', size * 0.8, 0.14, (x, y, z + size * 0.58 + 0.08), M['metal'], 4, rot=(0, 0, math.pi / 4)))
    add_static(add_sphere(f'{name}Finial', 0.03, (x, y, z + size * 0.58 + 0.17), M['brass'], segments=8, rings=6))

# ---------------- hull (bow toward -Y, origin at waterline) ----------------
HULL = [
    (-3.65, 0.5, 0.13, 0.36, 2.2),
    (-3.2, 0.3, 0.33, 0.5, 2.4),
    (-2.5, 0.14, 0.58, 0.6, 2.6),
    (-1.4, 0.05, 0.83, 0.66, 2.8),
    (0.0, 0.02, 0.95, 0.68, 3.0),
    (1.3, 0.04, 0.93, 0.66, 3.0),
    (2.4, 0.1, 0.83, 0.62, 2.8),
    (3.1, 0.22, 0.7, 0.55, 2.6),
    (3.5, 0.32, 0.56, 0.46, 2.4),
]
add_static(loft_y('Hull', HULL, M['hull'], seg=28, smooth_angle=58))

# cream sheer band + coral boot stripe + varnished cap rail
strake = [(-2.95, 0.42, 0.46), (-2.35, 0.64, 0.55), (-1.4, 0.82, 0.58), (0.1, 0.93, 0.58), (1.4, 0.91, 0.58), (2.55, 0.77, 0.55), (3.3, 0.56, 0.52)]
rail = [(-3.15, 0.36, 0.73), (-2.55, 0.62, 0.82), (-1.5, 0.83, 0.83), (0.2, 0.94, 0.82), (1.5, 0.91, 0.82), (2.5, 0.79, 0.8), (3.42, 0.56, 0.78)]
boot = [(-2.7, 0.55, 0.06), (-1.9, 0.78, 0.02), (0.0, 0.93, 0.01), (1.5, 0.9, 0.0), (2.6, 0.74, 0.04), (3.3, 0.55, 0.1)]
for sx in (-1, 1):
    for i in range(len(strake) - 1):
        y1, x1, z1 = strake[i]
        y2, x2, z2 = strake[i + 1]
        add_static(add_beam(f'Strake{sx}{i}', (sx * x1, y1, z1), (sx * x2, y2, z2), 0.12, M['cream']))
        add_static(add_beam(f'CoralLine{sx}{i}', (sx * (x1 + 0.02), y1, z1 - 0.11), (sx * (x2 + 0.02), y2, z2 - 0.11), 0.045, M['red']))
    for i in range(len(rail) - 1):
        y1, x1, z1 = rail[i]
        y2, x2, z2 = rail[i + 1]
        add_static(add_beam(f'CapRail{sx}{i}', (sx * x1, y1, z1), (sx * x2, y2, z2), 0.1, M['wood_l']))
    for i in range(len(boot) - 1):
        y1, x1, z1 = boot[i]
        y2, x2, z2 = boot[i + 1]
        add_static(add_beam(f'BootStripe{sx}{i}', (sx * (x1 + 0.012), y1, z1), (sx * (x2 + 0.012), y2, z2), 0.06, M['white'] if i % 2 == 0 else M['red']))

# keel, stem post, bow eye
add_static(add_beam('Keel', (0, -3.15, -0.4), (0, 3.25, -0.38), 0.16, M['hull_d']))
add_static(add_beam('StemPost', (0, -3.42, 0.55), (0, -3.86, 1.08), 0.15, M['wood_l']))
add_static(add_sphere('StemCap', 0.1, (0, -3.88, 1.1), M['brass'], segments=10, rings=8))
add_static(add_torus('BowEye', 0.11, 0.03, (0, -3.8, 0.88), M['brass'], (math.pi / 2, 0, 0), 14, 6))
# painted apotropaic eyes on both sides of the bow
for sx in (-1, 1):
    add_static(add_cyl(f'EyeDisc{sx}', 0.16, 0.16, 0.035, (sx * 0.66, -2.5, 0.52), M['white'], 'x', 18))
    add_static(add_torus(f'EyeIris{sx}', 0.095, 0.03, (sx * 0.685, -2.5, 0.52), M['hull'], (0, math.pi / 2, 0), 16, 6))
    add_static(add_cyl(f'EyePupil{sx}', 0.055, 0.055, 0.04, (sx * 0.69, -2.5, 0.52), M['black'], 'x', 14))

# deck plank outline
deck_pts = [(0, -3.25), (0.3, -2.85), (0.58, -2.2), (0.78, -1.2), (0.84, 0.0), (0.82, 1.4), (0.74, 2.4), (0.6, 3.05), (0.46, 3.26),
            (-0.46, 3.26), (-0.6, 3.05), (-0.74, 2.4), (-0.82, 1.4), (-0.84, 0.0), (-0.78, -1.2), (-0.58, -2.2), (-0.3, -2.85)]
add_static(prism('Deck', deck_pts, 'xy', 0.08, M['deck'], loc=(0, 0, 0.70)))
for i in range(12):
    yy = -2.6 + i * 0.48
    w = 1.36 - abs(yy - 0.2) * 0.07
    add_static(add_box(f'DeckSeam{i}', (max(0.6, w), 0.025, 0.014), (0, yy, 0.745), M['wood_d']))
# inner bulwark lip along the deck edge
for sx in (-1, 1):
    add_static(add_beam(f'BulwarkTop{sx}', (sx * 0.8, -2.25, 0.8), (sx * 0.86, 0.2, 0.86), 0.07, M['wood']))
    add_static(add_beam(f'BulwarkTopB{sx}', (sx * 0.86, 0.2, 0.86), (sx * 0.74, 2.45, 0.85), 0.07, M['wood']))

# rudder
add_static(prism('Rudder', [(3.25, 0.7), (3.62, 0.66), (3.78, -0.36), (3.4, -0.32), (3.32, 0.1)], 'yz', 0.09, M['wood_d'], loc=(0, 0, 0)))
add_static(add_cyl('RudderStock', 0.055, 0.065, 0.7, (0, 3.36, 0.72), M['brass'], 'z', 10))

# ---------------- wheelhouse / cabin at the stern ----------------
CAB_Y0, CAB_Y1 = 1.32, 2.95
CAB_CY = (CAB_Y0 + CAB_Y1) / 2
CAB_H = 1.25
CAB_Z0 = 0.74
add_static(add_box('CabinWalls', (1.4, CAB_Y1 - CAB_Y0, CAB_H), (0, CAB_CY, CAB_Z0 + CAB_H / 2), M['white'], bevel=0.04, smooth_angle=40))
add_static(add_box('CabinSkirt', (1.46, CAB_Y1 - CAB_Y0 + 0.06, 0.14), (0, CAB_CY, CAB_Z0 + 0.07), M['hull'], bevel=0.025))
add_static(add_box('CabinRoof', (1.62, CAB_Y1 - CAB_Y0 + 0.22, 0.09), (0, CAB_CY, CAB_Z0 + CAB_H + 0.03), M['roof'], bevel=0.035, smooth_angle=40))
add_static(add_box('CabinRoofRidge', (0.5, CAB_Y1 - CAB_Y0 + 0.1, 0.07), (0, CAB_CY, CAB_Z0 + CAB_H + 0.1), M['wood_d'], bevel=0.02))
# cabin windows (front pair) glowing warm
for sx in (-1, 1):
    add_static(add_box(f'CabinWinFrameF{sx}', (0.36, 0.05, 0.4), (sx * 0.38, CAB_Y0 - 0.012, CAB_Z0 + 0.86), M['hull_d'], bevel=0.015))
    add_static(add_box(f'CabinWinGlassF{sx}', (0.27, 0.03, 0.31), (sx * 0.38, CAB_Y0 - 0.035, CAB_Z0 + 0.86), M['glass']))
    add_static(add_box(f'CabinWinMuntinV{sx}', (0.03, 0.04, 0.32), (sx * 0.38, CAB_Y0 - 0.05, CAB_Z0 + 0.86), M['wood_d']))
    # side windows
    add_static(add_box(f'CabinWinFrameS{sx}', (0.05, 0.62, 0.4), (sx * 0.712, CAB_CY, CAB_Z0 + 0.84), M['hull_d'], bevel=0.015))
    add_static(add_box(f'CabinWinGlassS{sx}', (0.03, 0.5, 0.3), (sx * 0.73, CAB_CY, CAB_Z0 + 0.84), M['glass']))
# cabin door at the front-left + brass handle
add_static(add_box('CabinDoor', (0.34, 0.04, 0.95), (-0.46, CAB_Y0 - 0.02, CAB_Z0 + 0.5), M['hull'], bevel=0.02))
add_static(add_sphere('CabinDoorKnob', 0.035, (-0.34, CAB_Y0 - 0.05, CAB_Z0 + 0.5), M['brass'], segments=8, rings=6))
# cabin stovepipe
add_static(add_cyl('StovePipe', 0.075, 0.085, 1.0, (0.36, CAB_CY + 0.15, CAB_Z0 + CAB_H + 0.55), M['metal'], 'z', 12))
add_static(add_cone('StoveCap', 0.17, 0.16, (0.36, CAB_CY + 0.15, CAB_Z0 + CAB_H + 1.08), M['metal'], 12))
add_static(add_cyl('StoveBand', 0.09, 0.09, 0.06, (0.36, CAB_CY + 0.15, CAB_Z0 + CAB_H + 0.82), M['brass'], 'z', 12))

# ship wheel on the cabin front (brass + wood spokes)
WHEEL_Y = CAB_Y0 - 0.12
add_static(add_box('HelmBox', (0.28, 0.16, 0.42), (0.28, CAB_Y0 - 0.09, CAB_Z0 + 0.36), M['wood_d'], bevel=0.03))
add_static(add_torus('WheelRim', 0.22, 0.032, (0.28, WHEEL_Y, CAB_Z0 + 0.42), M['brass'], (math.pi / 2, 0, 0), 20, 7))
add_static(add_sphere('WheelHub', 0.055, (0.28, WHEEL_Y, CAB_Z0 + 0.42), M['brass'], segments=10, rings=8))
for k in range(6):
    a = k * math.pi / 3
    add_static(add_beam(f'WheelSpoke{k}', (0.28 + math.cos(a) * 0.05, WHEEL_Y, CAB_Z0 + 0.42 + math.sin(a) * 0.05), (0.28 + math.cos(a) * 0.24, WHEEL_Y, CAB_Z0 + 0.42 + math.sin(a) * 0.24), 0.025, M['wood_l']))

# ---------------- mast, boom, furled sail, rigging ----------------
MAST_Y = -0.35
MAST_TOP = 6.15
add_static(add_cyl('Mast', 0.05, 0.1, MAST_TOP - 0.62, (0, MAST_Y, (MAST_TOP + 0.62) / 2), M['wood_l'], 'z', 14, bevel=0.012))
add_static(add_box('MastStep', (0.4, 0.5, 0.22), (0, MAST_Y, 0.82), M['wood_d'], bevel=0.035))
add_static(add_sphere('MastTruck', 0.075, (0, MAST_Y, MAST_TOP + 0.02), M['brass'], segments=10, rings=8))
for i, zz in enumerate((1.6, 3.1, 5.1)):
    add_static(add_cyl(f'MastBand{i}', 0.1 - i * 0.015, 0.11 - i * 0.015, 0.08, (0, MAST_Y, zz), M['brass'], 'z', 14))
BOOM_Z = 1.72
add_static(add_cyl('Boom', 0.05, 0.06, 3.6, (0, 1.05, BOOM_Z), M['wood_l'], 'y', 12, bevel=0.01))
add_static(add_torus('Gooseneck', 0.095, 0.028, (0, MAST_Y, BOOM_Z), M['brass'], (math.pi / 2, 0, 0), 14, 6))
# furled sail bundle lashed under the boom
add_static(add_cyl('FurledSail', 0.14, 0.16, 3.1, (0.02, 1.05, BOOM_Z - 0.2), M['sail'], 'y', 12))
for k in range(6):
    add_static(add_torus(f'SailTie{k}', 0.165, 0.022, (0.02, -0.35 + k * 0.56, BOOM_Z - 0.2), M['rope'], (math.pi / 2, 0, 0), 14, 5))
# sail cover peak / gaff pole
add_static(add_beam('Gaff', (0, MAST_Y, 3.9), (0, 2.55, 3.15), 0.06, M['wood']))
add_static(add_beam('ToppingLift', (0, MAST_Y, MAST_TOP - 0.3), (0, 2.75, BOOM_Z + 0.05), 0.022, M['rope']))
add_static(add_beam('Mainsheet', (0, 2.7, BOOM_Z), (0, 2.95, 0.85), 0.03, M['rope']))
# stays & shrouds
add_static(add_beam('Forestay', (0, -3.75, 1.05), (0, MAST_Y, MAST_TOP - 0.15), 0.025, M['metal']))
add_static(add_beam('Backstay', (0, MAST_Y, MAST_TOP - 0.08), (0, 3.35, 0.84), 0.025, M['metal']))
for sx in (-1, 1):
    for j, cy in enumerate((0.15, 0.9)):
        add_static(add_beam(f'Shroud{sx}{j}', (0, MAST_Y, MAST_TOP - 1.35 - j * 0.4), (sx * 0.85, cy, 0.84), 0.025, M['metal']))
        add_static(add_box(f'Chainplate{sx}{j}', (0.07, 0.14, 0.1), (sx * 0.87, cy, 0.78), M['brass'], bevel=0.015))
# masthead pennant (blue with white stripe)
add_static(prism('Pennant', [(-0.35, MAST_TOP + 0.08), (0.28, MAST_TOP + 0.0), (-0.35, MAST_TOP - 0.08)], 'yz', 0.02, M['hull']))
add_static(prism('PennantStripe', [(-0.35, MAST_TOP + 0.035), (0.12, MAST_TOP + 0.0), (-0.35, MAST_TOP - 0.035)], 'yz', 0.024, M['white']))

# bow post + bow lantern on the foredeck
add_static(add_box('BowPost', (0.12, 0.12, 0.78), (0, -3.1, 1.05), M['wood_l'], bevel=0.025))
add_static(add_box('BowLanternArm', (0.1, 0.36, 0.08), (0, -3.28, 1.42), M['wood_l'], bevel=0.018))
add_lantern('BowLantern', 0, -3.44, 1.27, M['lantern'], size=0.2, arm_z=1.4)
# hanging lantern by the cabin front: local Three (0.55, 1.9, -1.15) -> Blender (0.55, 1.15, 1.9)
add_static(add_box('CabinLanternArm', (0.08, 0.44, 0.06), (0.55, CAB_Y0 - 0.26, 2.16), M['brass'], bevel=0.014))
add_lantern('CabinLantern', 0.55, CAB_Y0 - 0.46, 1.9, M['lantern'], size=0.2, arm_z=2.14)

# ---------------- deck props: fishing gear ----------------
# crate of fish on the foredeck
add_static(add_box('FishCrate', (0.72, 0.5, 0.3), (0.32, -2.25, 0.9), M['wood_l'], rot=(0, 0, 0.1), bevel=0.025))
add_static(add_box('FishCrateRimA', (0.76, 0.05, 0.06), (0.32, -1.98, 1.07), M['wood_d'], rot=(0, 0, 0.1)))
add_static(add_box('FishCrateRimB', (0.76, 0.05, 0.06), (0.32, -2.5, 1.07), M['wood_d'], rot=(0, 0, 0.1)))
for k in range(5):
    add_static(add_sphere(f'Fish{k}', 0.055, (0.14 + k * 0.11, -2.3 + (k % 2) * 0.13, 1.05), M['fish'], scale=(0.7, 1.7, 0.55), segments=8, rings=6))
    add_static(add_sphere(f'FishEye{k}', 0.014, (0.14 + k * 0.11, -2.38 + (k % 2) * 0.13, 1.1), M['black'], segments=6, rings=4))
# second crate on the aft deck near cabin
add_static(add_box('AftCrate', (0.55, 0.45, 0.34), (-0.5, 0.95, 0.92), M['wood'], rot=(0, 0, -0.12), bevel=0.025))
# net heap on deck + coiled ropes
add_static(add_sphere('NetHeap', 0.36, (-0.38, -1.15, 0.88), M['net'], scale=(1.15, 1.2, 0.55), segments=12, rings=8))
add_static(add_torus('NetCoil', 0.24, 0.05, (-0.38, -1.15, 1.04), M['rope'], (0, 0, 0), 16, 5))
add_static(add_torus('RopeCoil1', 0.2, 0.05, (0.42, -0.85, 0.78), M['rope'], (0, 0, 0), 16, 5))
add_static(add_torus('RopeCoil2', 0.14, 0.045, (0.42, -0.85, 0.85), M['rope'], (0, 0, 0), 16, 5))
# barrel near mast
add_static(add_cyl('DeckBarrel', 0.16, 0.18, 0.42, (-0.46, -0.1, 0.95), M['wood'], 'z', 14, bevel=0.025))
for k, zz in enumerate((0.27, 0.72)):
    add_static(add_torus(f'DeckBarrelHoop{k}', 0.165, 0.018, (-0.46, -0.1, 0.72 + zz * 0.42), M['metal'], (0, 0, 0), 14, 5))
# life ring on the cabin side
add_static(add_torus('LifeRing', 0.25, 0.07, (0.74, CAB_CY - 0.2, CAB_Z0 + 0.72), M['cream'], (0, math.pi / 2, 0), 18, 7))
add_static(add_torus('LifeRingBand', 0.25, 0.076, (0.75, CAB_CY - 0.2, CAB_Z0 + 0.72), M['red'], (0, math.pi / 2, 0), 18, 7))
# fenders
for sx in (-1, 1):
    for fy in (-1.4, 0.6):
        add_static(add_cyl(f'Fender{sx}{fy}', 0.09, 0.11, 0.42, (sx * 1.02, fy, 0.42), M['rope'], 'z', 10, bevel=0.03))
        add_static(add_cyl(f'FenderStrap{sx}{fy}', 0.018, 0.018, 0.26, (sx * 0.98, fy, 0.72), M['metal'], 'z', 6))
# oars lying along the port side
add_static(add_beam('OarA', (-0.55, -1.8, 0.84), (-0.55, 0.4, 0.86), 0.045, M['wood_l']))
add_static(add_beam('OarB', (-0.65, -1.6, 0.84), (-0.65, 0.6, 0.86), 0.045, M['wood_l']))
add_static(add_box('OarBladeA', (0.14, 0.5, 0.03), (-0.55, -2.25, 0.85), M['wood']))
add_static(add_box('OarBladeB', (0.14, 0.5, 0.03), (-0.65, -2.05, 0.85), M['wood']))
# anchor on the foredeck
add_static(add_beam('AnchorShank', (0.05, -3.0, 0.8), (0.05, -3.0, 1.28), 0.05, M['metal']))
add_static(add_beam('AnchorStock', (-0.22, -3.0, 1.2), (0.32, -3.0, 1.2), 0.05, M['metal']))
add_static(add_beam('AnchorFlukeL', (-0.25, -2.92, 0.86), (0.05, -3.0, 1.02), 0.055, M['metal']))
add_static(add_beam('AnchorFlukeR', (0.35, -2.92, 0.86), (0.05, -3.0, 1.02), 0.055, M['metal']))
add_static(add_torus('AnchorRing', 0.075, 0.022, (0.05, -3.0, 1.34), M['metal'], (math.pi / 2, 0, 0), 12, 5))
# stern flag staff with blue-and-white pennant
add_static(add_cyl('SternStaff', 0.035, 0.045, 1.3, (0.42, 3.12, 1.38), M['wood_l'], 'z', 8))
add_static(add_sphere('SternStaffBall', 0.06, (0.42, 3.12, 2.05), M['brass'], segments=8, rings=6))
add_static(prism('SternFlag', [(0, 0), (0, 0.36), (0.56, 0.2), (0, 0.03)], 'xy', 0.025, M['hull'], loc=(0.42, 3.12, 1.72)))

obj = join_objects('CaiqueBody', static)
print('Caique parts:', len(obj.data.polygons))
export_glb(OUT)
