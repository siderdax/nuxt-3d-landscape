import bpy, math, os, random
from mathutils import Vector
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/cyclades/cyclades-windmill.glb'

clear_scene()
random.seed(11)

M = {
    'white': get_mat('CycWhitewash', '#f2eee2', roughness=0.86),
    'white_d': get_mat('CycWhitewashWorn', '#d9d2c0', roughness=0.92),
    'trim': get_mat('CycTrim', '#fbf8ee', roughness=0.8),
    'stone': get_mat('CycStone', '#8b8478', roughness=0.95),
    'wood': get_mat('CycWood', '#a3794c', roughness=0.8),
    'wood_d': get_mat('CycWoodDark', '#4f3826', roughness=0.86),
    'thatch': get_mat('CycThatch', '#5a4433', roughness=0.93),
    'thatch_l': get_mat('CycThatchLight', '#75593f', roughness=0.9),
    'canvas': get_mat('CycSailCanvas', '#f3e5c6', roughness=0.85),
    'blue': get_mat('CycBlue', '#2a5aa8', roughness=0.58),
    'blue_d': get_mat('CycBlueDark', '#1c407c', roughness=0.6),
    'brass': get_mat('CycBrass', '#c09645', metallic=0.8, roughness=0.28),
    'metal': get_mat('CycMetal', '#2a2e33', metallic=0.65, roughness=0.4),
    'glass': get_mat('CycGlassWarm', '#ffd58a', roughness=0.32, emission='#ffb75a', strength=4.0),
    'rope': get_mat('CycRope', '#c9a76c', roughness=0.95),
    'red': get_mat('CycCoral', '#c9563a', roughness=0.7),
    'green': get_mat('CycLeaf', '#4e7a3d', roughness=0.9),
    'terra': get_mat('CycTerra', '#b56b43', roughness=0.85),
}
M['canvas'].use_backface_culling = False

static = []
sail_parts = []
def add_static(o):
    static.append(o)
    return o

def add_sail(o):
    sail_parts.append(o)
    return o

def add_cyl(name, r_top, r_bot, height, loc, mat, axis='z', segments=14, bevel=0.0):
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

def add_cone(name, radius, depth, loc, mat, vertices=12, rot=(0, 0, 0), r_top=0.0):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, radius2=r_top, depth=depth, location=loc, rotation=rot)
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
    if thick > 0.04:
        shade(obj, 40)
    return obj

# ---------------- tower body ----------------
TOWER_BASE_Z = 0.35
TOWER_TOP_Z = 4.65
R_BOT = 2.15
R_TOP = 1.52
add_static(add_cyl('BaseRing', 2.5, 2.58, 0.35, (0, 0, 0.175), M['stone'], 'z', 28, bevel=0.03))
add_static(add_cyl('BaseLip', 2.38, 2.42, 0.12, (0, 0, 0.36), M['trim'], 'z', 28, bevel=0.02))
# slightly tapered whitewashed tower
add_static(add_cyl('Tower', R_TOP, R_BOT, TOWER_TOP_Z - TOWER_BASE_Z, (0, 0, (TOWER_TOP_Z + TOWER_BASE_Z) / 2), M['white'], 'z', 28, bevel=0.04))
# worn lime band at the foot + top corbel ring
add_static(add_cyl('TowerFootBand', R_BOT + 0.02, R_BOT + 0.05, 0.32, (0, 0, 0.62), M['white_d'], 'z', 28))
add_static(add_cyl('TowerTopCorbel', R_TOP + 0.09, R_TOP + 0.03, 0.2, (0, 0, TOWER_TOP_Z - 0.02), M['trim'], 'z', 28, bevel=0.03))
# protruding beam ends under the eaves
for k in range(10):
    a = k * math.pi / 5 + 0.2
    r = R_TOP + 0.16
    add_static(add_box(f'BeamEnd{k}', (0.14, 0.3, 0.14), (math.cos(a) * r, math.sin(a) * r, TOWER_TOP_Z - 0.22), M['wood_d'], rot=(0, 0, a + math.pi / 2), bevel=0.02))

# ---------------- conical thatched roof ----------------
ROOF_BASE_Z = TOWER_TOP_Z + 0.05
ROOF_H = 2.35
ROOF_R = 2.02
APEX_Z = ROOF_BASE_Z + ROOF_H
add_static(add_cone('RoofCone', ROOF_R, ROOF_H, (0, 0, ROOF_BASE_Z + ROOF_H / 2), M['thatch'], 28, r_top=0.3))
add_static(add_torus('RoofRim', ROOF_R - 0.04, 0.1, (0, 0, ROOF_BASE_Z + 0.06), M['thatch_l'], (0, 0, 0), 28, 8))
add_static(add_cyl('RoofCollar', 0.42, 0.36, 0.26, (0, 0, APEX_Z - 0.02), M['thatch_l'], 'z', 16, bevel=0.03))
# radial thatch ribs
for k in range(14):
    a = k * math.pi / 7
    p0 = (math.cos(a) * (ROOF_R - 0.05), math.sin(a) * (ROOF_R - 0.05), ROOF_BASE_Z + 0.06)
    p1 = (math.cos(a) * 0.36, math.sin(a) * 0.36, APEX_Z + 0.1)
    add_static(add_beam(f'RoofRib{k}', p0, p1, 0.055, M['thatch_l']))
# finial pole + brass ring + little star/cross
add_static(add_cyl('FinialPole', 0.035, 0.045, 0.95, (0, 0, APEX_Z + 0.45), M['wood_d'], 'z', 8))
add_static(add_sphere('FinialBall', 0.09, (0, 0, APEX_Z + 0.55), M['brass'], segments=12, rings=8))
add_static(add_torus('FinialRing', 0.12, 0.03, (0, 0, APEX_Z + 0.78), M['brass'], (math.pi / 2, 0, 0), 16, 6))
add_static(add_beam('FinialCrossA', (-0.14, 0, APEX_Z + 0.98), (0.14, 0, APEX_Z + 0.98), 0.035, M['metal']))
add_static(add_beam('FinialCrossB', (0, 0, APEX_Z + 0.86), (0, 0, APEX_Z + 1.1), 0.035, M['metal']))

# ---------------- door + windows on the front (facing -Y) ----------------
# door: blue timber door with whitewashed frame & stone step
FRONT_Y = -R_BOT + 0.06
add_static(add_box('DoorFrameTop', (1.18, 0.26, 0.16), (0, FRONT_Y - 0.02, 2.02), M['trim'], bevel=0.03))
for sx in (-1, 1):
    add_static(add_box(f'DoorFrame{sx}', (0.16, 0.26, 1.6), (sx * 0.56, FRONT_Y - 0.02, 1.25), M['trim'], bevel=0.03))
add_static(add_box('DoorPanel', (0.86, 0.13, 1.55), (0, FRONT_Y + 0.02, 1.14), M['blue'], bevel=0.03))
for k in range(3):
    add_static(add_box(f'DoorSeam{k}', (0.03, 0.02, 1.5), (-0.22 + k * 0.22, FRONT_Y - 0.048, 1.14), M['blue_d']))
add_static(add_box('DoorLintel', (1.34, 0.34, 0.12), (0, FRONT_Y - 0.03, 2.14), M['wood_d'], bevel=0.03))
add_static(add_sphere('DoorKnob', 0.05, (0.3, FRONT_Y - 0.06, 1.16), M['brass'], segments=10, rings=6))
add_static(add_box('DoorStep', (1.3, 0.6, 0.16), (0, FRONT_Y - 0.36, 0.43), M['stone'], bevel=0.04))
# front window (upper, glowing warm at dusk) with blue shutters
WIN_Y = -R_BOT + 0.34  # tower tapers inward: approximate front surface at z=3.15
add_static(add_box('FrontWinFrame', (0.62, 0.12, 0.74), (0, -1.86, 3.2), M['trim'], bevel=0.025))
add_static(add_box('FrontWinGlass', (0.42, 0.04, 0.54), (0, -1.92, 3.2), M['glass']))
add_static(add_box('FrontWinMuntinV', (0.035, 0.05, 0.56), (0, -1.94, 3.2), M['blue_d']))
add_static(add_box('FrontWinMuntinH', (0.44, 0.05, 0.035), (0, -1.94, 3.2), M['blue_d']))
for sx in (-1, 1):
    add_static(add_box(f'FrontShutter{sx}', (0.24, 0.07, 0.72), (sx * 0.45, -1.84, 3.2), M['blue'], bevel=0.02))
    add_static(add_box(f'FrontShutterSlat{sx}', (0.04, 0.03, 0.66), (sx * 0.55, -1.88, 3.2), M['blue_d']))
    # flower box under the window
add_static(add_box('WinFlowerBox', (0.78, 0.26, 0.2), (0, -1.98, 2.72), M['terra'], bevel=0.03))
for k in range(4):
    add_static(add_sphere(f'WinLeaf{k}', 0.1, (-0.27 + k * 0.18, -2.0, 2.84), M['green'], scale=(1, 1, 0.8), segments=8, rings=6))
    add_static(add_sphere(f'WinBloom{k}', 0.055, (-0.25 + k * 0.17, -2.06, 2.9), M['red'] if k % 2 == 0 else M['trim'], segments=8, rings=6))
# side windows (blue framed) on left/right at mid height
for sx in (-1, 1):
    add_static(add_box(f'SideWinFrame{sx}', (0.12, 0.6, 0.7), (sx * 1.82, 0.25, 3.0), M['trim'], bevel=0.02))
    add_static(add_box(f'SideWinGlass{sx}', (0.04, 0.42, 0.52), (sx * 1.87, 0.25, 3.0), M['glass']))
    add_static(add_box(f'SideWinShutter{sx}', (0.07, 0.24, 0.7), (sx * 1.8, 0.85, 3.0), M['blue'], bevel=0.02))

# ---------------- hub shaft + hub cap (static) ----------------
HUB_Y = -2.72
HUB_Z = 5.35
add_static(add_cyl('HubShaft', 0.16, 0.2, 1.8, (0, -1.95, HUB_Z), M['wood_d'], 'y', 12, bevel=0.02))
add_static(add_cyl('HubHousing', 0.38, 0.42, 0.46, (0, -2.5, HUB_Z), M['wood_d'], 'y', 16, bevel=0.03))
add_static(add_sphere('HubCap', 0.32, (0, -2.73, HUB_Z), M['brass'], scale=(1, 0.55, 1), segments=16, rings=10))

# ---------------- rotating sail assembly (local origin = hub center) ----------------
# built in the XZ plane around origin, then moved to the hub and exported as a separate node
add_sail(add_cyl('SailHub', 0.3, 0.34, 0.42, (0, 0, 0), M['wood_d'], 'y', 16, bevel=0.03))
add_sail(add_sphere('SailHubCap', 0.26, (0, -0.24, 0), M['brass'], scale=(1, 0.5, 1), segments=14, rings=8))
N_ARMS = 8
ARM_LEN = 3.55
for k in range(N_ARMS):
    a = k * 2 * math.pi / N_ARMS
    ca, sa = math.cos(a), math.sin(a)
    def rot2(x, z):
        return (x * ca - z * sa, x * sa + z * ca)
    # main spar hub -> tip
    tx, tz = rot2(ARM_LEN, 0)
    add_sail(add_beam(f'Spar{k}', (ca * 0.28, 0, sa * 0.28), (tx, 0, tz), 0.115, M['wood']))
    # outer tip cap
    add_sail(add_sphere(f'SparTip{k}', 0.08, (tx, 0, tz), M['brass'], segments=8, rings=6))
    # sail cloth: triangular canvas panel trailing behind the spar
    poly = [rot2(0.62, 0.12), rot2(ARM_LEN - 0.15, 0.12), rot2(1.05, 1.28)]
    add_sail(prism(f'SailCloth{k}', poly, 'xz', 0.03, M['canvas']))
    # wooden laths framing the cloth
    p_a = rot2(0.62, 0.12)
    p_b = rot2(1.05, 1.28)
    p_c = rot2(ARM_LEN - 0.15, 0.12)
    add_sail(add_beam(f'SailLathA{k}', (p_a[0], 0, p_a[1]), (p_b[0], 0, p_b[1]), 0.06, M['wood_d']))
    add_sail(add_beam(f'SailLathB{k}', (p_b[0], 0, p_b[1]), (p_c[0], 0, p_c[1]), 0.06, M['wood_d']))
    # a couple of cross battens
    for j in range(2):
        f = 0.35 + j * 0.35
        x0, z0 = 0.62 + (ARM_LEN - 0.15 - 0.62) * f, 0.12
        x1, z1 = 1.05 + (ARM_LEN - 0.15 - 0.62) * f * 0.35, 1.28 * (1 - f) + 0.12 * f
        q0 = rot2(x0, z0)
        q1 = rot2(x1, min(1.28, z1))
        add_sail(add_beam(f'SailBatten{k}{j}', (q0[0], -0.035, q0[1]), (q1[0], -0.035, q1[1]), 0.035, M['rope']))

# move sail assembly to the hub and join separately
sails_obj = join_objects('WindmillSails', sail_parts)
sails_obj.location = (0, HUB_Y, HUB_Z)

body_obj = join_objects('WindmillBody', static)
print('Windmill body parts:', len(body_obj.data.polygons), 'sails:', len(sails_obj.data.polygons))
export_glb(OUT)
