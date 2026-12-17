import bpy, math, os
from mathutils import Vector
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/ocean/ocean-dock.glb'

clear_scene()

M = {
    'wood': get_mat('DockWood', '#8e6039', roughness=0.84),
    'wood_l': get_mat('DockWoodLight', '#b78a57', roughness=0.8),
    'wood_d': get_mat('DockWoodDark', '#523722', roughness=0.88),
    'wood_g': get_mat('DockWoodGrey', '#7c766c', roughness=0.92),
    'post': get_mat('DockPost', '#4a3625', roughness=0.9),
    'rope': get_mat('Rope', '#c9a76c', roughness=0.95),
    'metal': get_mat('Metal', '#2a2e33', metallic=0.68, roughness=0.35),
    'brass': get_mat('Brass', '#c09645', metallic=0.82, roughness=0.26),
    'rust': get_mat('Rust', '#7a4630', metallic=0.35, roughness=0.7),
    'lantern': get_mat('LanternGlow', '#ffd58a', roughness=0.3, emission='#ffb75a', strength=5.6),
    'cream': get_mat('Cream', '#efe2c4', roughness=0.6),
    'red': get_mat('BuoyRed', '#c23a2c', roughness=0.6),
    'net': get_mat('Net', '#3d5a52', roughness=0.95),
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
    if max(thick, thick_y or 0) > 0.05:
        shade(obj, 40)
    return obj

def add_lantern(name, x, y, arm_z, M):
    # decorative hanging lantern: corner frame + emissive core + cap
    lz = arm_z - 0.36
    add_static(add_cyl(f'{name}Chain', 0.016, 0.016, 0.2, (x, y, arm_z - 0.14), M['metal'], 'z', 6))
    s = 0.27
    add_static(add_box(f'{name}Base', (s, s, 0.045), (x, y, lz - s * 0.56), M['metal'], bevel=0.012))
    add_static(add_box(f'{name}Top', (s, s, 0.045), (x, y, lz + s * 0.56), M['metal'], bevel=0.012))
    for dx in (-1, 1):
        for dy in (-1, 1):
            add_static(add_box(f'{name}Bar{dx}{dy}', (0.028, 0.028, s * 1.12), (x + dx * s * 0.42, y + dy * s * 0.42, lz), M['metal']))
    add_static(add_box(f'{name}Glow', (s * 0.68, s * 0.68, s * 0.86), (x, y, lz), M['lantern'], bevel=0.03, smooth_angle=50))
    add_static(add_cone(f'{name}Cap', s * 0.82, 0.2, (x, y, lz + s * 0.56 + 0.12), M['metal'], 4, rot=(0, 0, math.pi / 4)))
    add_static(add_sphere(f'{name}Finial', 0.045, (x, y, lz + s * 0.56 + 0.25), M['brass'], segments=10, rings=6))

# ---------------- main deck along -Y (shore at y = +1.55, sea end at y = -9.65) ----------------
DECK_TOP = 0.56
PLANK_H = 0.08
PLANK_Z = DECK_TOP - PLANK_H / 2
N_PLANKS = 26
START_Y = 0.89
PITCH = 0.42
for i in range(N_PLANKS):
    y = START_Y - i * PITCH
    mat = M['wood_l'] if i % 4 == 0 else (M['wood'] if i % 4 != 2 else M['wood_g'])
    plank = add_box(f'Plank{i}', (2.3, 0.385, PLANK_H), (0.0, y, PLANK_Z), mat, rot=(0, 0, 0.006 * (1 if i % 2 else -1)))
    add_static(plank)

# edge curbs
for sx in (-1, 1):
    add_static(add_box(f'Curb{sx}', (0.085, 10.55, 0.1), (sx * 1.13, -4.55, DECK_TOP + 0.03), M['wood_d'], bevel=0.02))

# steps/ramp at the shore end
add_static(add_box('StepTop', (2.05, 0.52, 0.09), (0, 1.32, 0.36), M['wood_g'], bevel=0.018))
add_static(add_box('StepLow', (2.2, 0.5, 0.1), (0, 1.72, 0.15), M['wood'], bevel=0.02))
add_static(add_box('StepSideL', (0.12, 1.0, 0.34), (-1.02, 1.35, 0.2), M['wood_d'], bevel=0.02))
add_static(add_box('StepSideR', (0.12, 1.0, 0.34), (1.02, 1.35, 0.2), M['wood_d'], bevel=0.02))

# ---------------- substructure ----------------
bents = [0.35, -2.3, -4.95, -7.6, -9.55]
for bi, by in enumerate(bents):
    # cross beam under deck
    add_static(add_box(f'BentBeam{bi}', (2.62, 0.16, 0.2), (0, by, 0.34), M['wood_d'], bevel=0.025))
    for sx in (-1, 1):
        # tall bollard posts at the sea end, regular pilings elsewhere
        if bi == len(bents) - 1:
            top = 1.62
        elif bi == 0:
            top = 1.02
        else:
            top = 1.16
        bottom = -2.75
        h = top - bottom
        px = sx * 0.99
        add_static(add_cyl(f'Piling{bi}{sx}', 0.125, 0.155, h, (px, by, (top + bottom) / 2), M['post'], 'z', 12, bevel=0.015))
        # barnacle/rope collar just above the waterline
        add_static(add_cyl(f'PilingCollar{bi}{sx}', 0.165, 0.175, 0.16, (px, by, 0.42), M['wood_d'], 'z', 12))
        if bi == len(bents) - 1:
            add_static(add_sphere(f'BollardCap{bi}{sx}', 0.16, (px, by, top + 0.02), M['wood_d'], segments=12, rings=8))
            add_static(add_torus(f'BollardRope{bi}{sx}', 0.165, 0.045, (px, by, top - 0.28), M['rope'], (0, 0, 0), 16, 6))
        elif bi in (1, 2):
            add_static(add_torus(f'PilingRope{bi}{sx}', 0.16, 0.04, (px, by, 0.95), M['rope'], (0, 0, 0), 16, 6))

# longitudinal stringers
for sx in (-1, 1):
    add_static(add_box(f'Stringer{sx}', (0.14, 10.6, 0.2), (sx * 0.86, -4.55, 0.35), M['wood_d']))
    add_static(add_box(f'SideWood{sx}', (0.1, 10.45, 0.26), (sx * 1.06, -4.55, 0.4), M['wood']))

# diagonal braces at the sea end
for sx in (-1, 1):
    add_static(add_beam(f'BraceEndA{sx}', (sx * 0.99, -9.55, -1.4), (sx * 0.99, -8.1, 0.3), 0.1, M['wood_d']))
    add_static(add_beam(f'BraceEndB{sx}', (sx * 0.99, -9.55, 0.3), (sx * 0.99, -8.1, -1.4), 0.1, M['wood_d']))

# ---------------- partial railings (left side) ----------------
rail_ys = [-1.3, -3.2, -5.1]
for ri, ry in enumerate(rail_ys):
    add_static(add_box(f'RailPostL{ri}', (0.11, 0.11, 1.02), (-1.05, ry, DECK_TOP + 0.51), M['wood'], bevel=0.02))
    add_static(add_box(f'RailCapL{ri}', (0.15, 0.15, 0.06), (-1.05, ry, DECK_TOP + 1.05), M['wood_d'], bevel=0.018))
for ri in range(len(rail_ys) - 1):
    y1, y2 = rail_ys[ri], rail_ys[ri + 1]
    add_static(add_beam(f'RailTopL{ri}', (-1.05, y1, DECK_TOP + 0.94), (-1.05, y2, DECK_TOP + 0.94), 0.085, M['wood_l']))
    add_static(add_beam(f'RailMidL{ri}', (-1.05, y1, DECK_TOP + 0.5), (-1.05, y2, DECK_TOP + 0.5), 0.05, M['wood_d']))
    add_static(add_box(f'RailPicket{ri}A', (0.035, 0.035, 0.42), (-1.05, y1 - 0.62, DECK_TOP + 0.72), M['wood']))
    add_static(add_box(f'RailPicket{ri}B', (0.035, 0.035, 0.42), (-1.05, y2 + 0.62, DECK_TOP + 0.72), M['wood']))

# short right-side rail near the sea end
for ri, ry in enumerate([-7.4, -8.5]):
    add_static(add_box(f'RailPostR{ri}', (0.1, 0.1, 0.92), (1.03, ry, DECK_TOP + 0.46), M['wood'], bevel=0.02))
add_static(add_beam('RailTopR', (1.03, -7.4, DECK_TOP + 0.86), (1.03, -8.5, DECK_TOP + 0.86), 0.075, M['wood_l']))

# ---------------- lantern posts ----------------
# local lantern centers exposed for runtime lights: (-0.55,-2.0,1.84), (-0.55,-7.35,1.84), (0.55,-8.55,1.84)
def lantern_post(tag, side, y, arm_z=2.2):
    px = side * 1.03
    add_static(add_box(f'{tag}Post', (0.13, 0.13, 1.68), (px, y, DECK_TOP + 0.84), M['wood'], bevel=0.025))
    add_static(add_box(f'{tag}Base', (0.2, 0.2, 0.12), (px, y, DECK_TOP + 0.06), M['wood_d'], bevel=0.025))
    arm_cx = px - side * 0.27
    add_static(add_box(f'{tag}Arm', (0.6, 0.085, 0.085), (arm_cx, y, arm_z), M['wood_l'], bevel=0.02))
    add_static(add_box(f'{tag}ArmTip', (0.06, 0.12, 0.16), (px - side * 0.56, y, arm_z - 0.05), M['wood_d'], bevel=0.015))
    add_static(add_beam(f'{tag}Brace', (px, y, arm_z - 0.36), (px - side * 0.42, y, arm_z - 0.02), 0.055, M['wood_d']))
    lx = px - side * 0.48
    add_lantern(f'{tag}Lantern', lx, y, arm_z, M)
    # little pocket of warm glow below the arm
    add_static(add_sphere(f'{tag}Finial', 0.055, (px, y, DECK_TOP + 1.72), M['brass'], segments=10, rings=6))

lantern_post('LanternA', -1, -2.0)
lantern_post('LanternB', -1, -7.35)
lantern_post('LanternC', 1, -8.55)

# ---------------- props: crates, barrels, pots, rope, life ring ----------------
# crate stack near the left rail
crate_tex_mat = M['wood_l']
add_static(add_box('Crate1', (0.64, 0.62, 0.48), (-0.52, -6.45, DECK_TOP + 0.24), M['wood_l'], rot=(0, 0, 0.08), bevel=0.03))
add_static(add_box('Crate1BandX', (0.68, 0.07, 0.06), (-0.52, -6.45, DECK_TOP + 0.34), M['wood_d'], rot=(0, 0, 0.08)))
add_static(add_box('Crate1BandZ', (0.07, 0.66, 0.06), (-0.52, -6.45, DECK_TOP + 0.15), M['wood_d'], rot=(0, 0, 0.08)))
add_static(add_box('Crate2', (0.42, 0.42, 0.34), (-0.5, -6.42, DECK_TOP + 0.48 + 0.17), M['wood'], rot=(0, 0, -0.22), bevel=0.025))
add_static(add_box('Crate3', (0.6, 0.56, 0.44), (0.6, -4.75, DECK_TOP + 0.22), M['wood_g'], rot=(0, 0, -0.12), bevel=0.03))
add_static(add_box('Crate3Slat', (0.64, 0.08, 0.05), (0.6, -4.75, DECK_TOP + 0.36), M['wood_d'], rot=(0, 0, -0.12)))

# barrel with metal hoops
def barrel(name, x, y, r_top=0.25, r_bot=0.275, h=0.66):
    add_static(add_cyl(name, r_top, r_bot, h, (x, y, DECK_TOP + h / 2), M['wood'], 'z', 14, bevel=0.03))
    add_static(add_cyl(name + 'Stave', r_top + 0.012, r_top + 0.012, 0.06, (x, y, DECK_TOP + h - 0.02), M['wood_d'], 'z', 14))
    for k, zz in enumerate((0.16, 0.5)):
        add_static(add_torus(name + f'Hoop{k}', (r_top + r_bot) / 2 - 0.012, 0.024, (x, y, DECK_TOP + zz * h), M['metal'], (0, 0, 0), 18, 6))
barrel('Barrel1', 0.56, -6.75)
barrel('Barrel2', 0.18, -7.35, r_top=0.22, r_bot=0.24, h=0.56)

# lobster pots (slatted wooden/wire traps)
def lobster_pot(name, x, y, rot):
    # two rounded runners + arched slats + netting sides
    w, l, h = 0.62, 0.44, 0.34
    for sx in (-1, 1):
        add_static(add_box(f'{name}Skid{sx}', (w + 0.1, 0.08, 0.06), (x, y + sx * l * 0.42, DECK_TOP + 0.05), M['wood_d']))
        add_static(add_beam(f'{name}Arch{sx}', (x - 0.26, y + sx * l * 0.42, DECK_TOP + 0.06), (x, y + sx * l * 0.42, DECK_TOP + h + 0.12), 0.055, M['wood']))
        add_static(add_beam(f'{name}ArchB{sx}', (x + 0.26, y + sx * l * 0.42, DECK_TOP + 0.06), (x, y + sx * l * 0.42, DECK_TOP + h + 0.12), 0.055, M['wood']))
    for i in range(4):
        xx = -0.2 + i * 0.133
        add_static(add_box(f'{name}Top{i}', (0.035, l * 0.9, 0.035), (x + xx, y, DECK_TOP + h - 0.05 + abs(xx) * 0.35), M['net']))
    for sy in (-1, 1):
        add_static(add_box(f'{name}Side{sy}', (w, 0.035, 0.035), (x, y + sy * l * 0.42, DECK_TOP + h * 0.55), M['net']))
        add_static(add_box(f'{name}SideLow{sy}', (w, 0.035, 0.035), (x, y + sy * l * 0.42, DECK_TOP + h * 0.25), M['net']))
    add_static(add_box(f'{name}Rope', (0.3, 0.02, 0.055), (x, y - l * 0.42, DECK_TOP + h * 0.78), M['rope'], rot=(0, 0, 0.05)))
lobster_pot('Pot1', 0.54, -1.75, 0.1)
lobster_pot('Pot2', 0.5, -2.35, -0.12)

# rope coils
add_static(add_torus('RopeCoil1', 0.2, 0.055, (0.42, -3.55, DECK_TOP + 0.055), M['rope'], (0, 0, 0), 18, 6))
add_static(add_torus('RopeCoil2', 0.15, 0.05, (0.42, -3.55, DECK_TOP + 0.13), M['rope'], (0, 0, 0), 18, 6))
add_static(add_torus('RopeCoil3', 0.11, 0.04, (0.42, -3.55, DECK_TOP + 0.19), M['rope'], (0, 0, 0), 16, 6))

# life ring hanging on the left railing post
add_static(add_torus('LifeRing', 0.27, 0.075, (-1.13, -3.2, DECK_TOP + 0.6), M['cream'], (0, math.pi / 2, 0), 18, 7))
add_static(add_torus('LifeRingBandA', 0.27, 0.082, (-1.14, -3.2, DECK_TOP + 0.6), M['red'], (0, math.pi / 2, 0), 18, 7))
add_static(add_torus('LifeRingBandB', 0.235, 0.015, (-1.13, -3.2, DECK_TOP + 0.6), M['metal'], (0, math.pi / 2, 0), 18, 6))

# hanging net bundle on the right bollard
add_static(add_sphere('NetBundle', 0.28, (1.04, -7.6, DECK_TOP + 0.55), M['net'], scale=(1.0, 0.8, 1.25), segments=12, rings=8))
add_static(add_torus('NetTie', 0.16, 0.03, (1.04, -7.6, DECK_TOP + 0.88), M['rope'], (0, 0, 0), 14, 5))

# brass bollard cleats near the sea end
for sx in (-1, 1):
    add_static(add_box(f'Cleat{sx}', (0.46, 0.09, 0.07), (sx * 0.55, -9.28, DECK_TOP + 0.07), M['metal'], bevel=0.018))
    add_static(add_cyl(f'CleatPost{sx}', 0.035, 0.045, 0.14, (sx * 0.55, -9.28, DECK_TOP + 0.03), M['metal'], 'z', 8))
    add_static(add_torus(f'CleatRope{sx}', 0.24, 0.045, (sx * 0.55 + 0.1, -9.05, DECK_TOP + 0.09), M['rope'], (0, 0, 0), 16, 5))

# small lantern on the shore-end rail post for foreground glow
add_static(add_box('ShorePost', (0.16, 0.16, 1.3), (1.04, 0.45, DECK_TOP + 0.65), M['wood'], bevel=0.025))
add_lantern('ShoreLantern', 1.04, 0.45, DECK_TOP + 1.62, M)
add_static(add_beam('ShoreArm', (1.04, 0.45, DECK_TOP + 1.52), (0.72, 0.45, DECK_TOP + 1.52), 0.075, M['wood_l']))

obj = join_objects('DockBody', static)
print('Dock parts:', len(obj.data.polygons))
export_glb(OUT)
