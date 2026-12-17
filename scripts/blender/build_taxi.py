import bpy, math, os
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/city/taxi.glb'

clear_scene()

body_mat = get_mat('BodyPaint', '#ffb52a', metallic=0.55, roughness=0.32)
glass_mat = get_mat('Glass', '#08111d', metallic=0.35, roughness=0.08, emission='#1a4b66', strength=0.7)
tire_mat = get_mat('Tire', '#090a0c', metallic=0.0, roughness=0.86)
rim_mat = get_mat('Rim', '#c9d3de', metallic=0.9, roughness=0.2)
trim_mat = get_mat('DarkTrim', '#14171c', metallic=0.65, roughness=0.32)
chrome_mat = get_mat('Chrome', '#b8c4cf', metallic=1.0, roughness=0.12)
lamp_w = get_mat('LightWhite', '#e6f6ff', metallic=0.1, roughness=0.2, emission='#b8f4ff', strength=5.5)
lamp_r = get_mat('LightRed', '#ff4053', metallic=0.1, roughness=0.2, emission='#ff2946', strength=5.0)
sign_mat = get_mat('RoofSign', '#ffc24a', metallic=0.0, roughness=0.3, emission='#ffb12a', strength=5.5)
neon_c = get_mat('NeonCyan', '#38e8ff', metallic=0.0, roughness=0.3, emission='#2de2ff', strength=4.0)

static = []

# ---- boxy van/taxi lower hull ----
hull = loft_y('Hull', [
    (-2.20, 0.62, 0.62, 0.24, 2.8),
    (-2.05, 0.68, 0.84, 0.32, 3.2),
    (-1.60, 0.72, 0.94, 0.37, 3.5),
    (-0.90, 0.75, 0.96, 0.40, 3.7),
    (0.20, 0.76, 0.97, 0.41, 3.8),
    (1.20, 0.75, 0.95, 0.40, 3.6),
    (1.90, 0.72, 0.88, 0.36, 3.3),
    (2.25, 0.68, 0.72, 0.29, 2.8),
    (2.35, 0.66, 0.48, 0.18, 2.4),
], body_mat, seg=24, smooth_angle=55)
static.append(hull)

# ---- tall glass greenhouse ----
canopy = loft_y('Canopy', [
    (-1.27, 1.02, 0.56, 0.08, 2.8),
    (-0.98, 1.25, 0.76, 0.30, 3.2),
    (-0.60, 1.39, 0.83, 0.36, 3.4),
    (0.15, 1.42, 0.84, 0.38, 3.5),
    (0.95, 1.38, 0.82, 0.36, 3.4),
    (1.42, 1.22, 0.74, 0.26, 3.0),
    (1.55, 1.05, 0.60, 0.08, 2.6),
], glass_mat, seg=24, smooth_angle=55)
static.append(canopy)

# body-colour roof cap + pillars
static.append(add_box('RoofCap', (1.42, 1.64, 0.075), (0, 0.28, 1.795), body_mat, bevel=0.035, seg=3, smooth_angle=50))
for sx in (-1, 1):
    static.append(add_box('BPillar', (0.065, 0.15, 0.68), (sx * 0.815, 0.28, 1.40), body_mat, bevel=0.02))
    static.append(add_box('CPillar', (0.075, 0.22, 0.64), (sx * 0.80, 1.10, 1.36), body_mat, rot=(math.radians(-16), 0, 0), bevel=0.02))
    static.append(add_box('MirrorArm', (0.16, 0.07, 0.05), (sx * 0.96, -0.86, 1.12), trim_mat, bevel=0.01))
    static.append(add_box('Mirror', (0.22, 0.12, 0.16), (sx * 1.10, -0.88, 1.17), body_mat, bevel=0.035, seg=3, smooth_angle=50))
    static.append(add_box('MirrorGlass', (0.03, 0.08, 0.11), (sx * 1.215, -0.88, 1.17), glass_mat, bevel=0.01))

# roof taxi sign + antenna
static.append(add_box('SignBase', (0.94, 0.40, 0.10), (0, -0.14, 1.86), trim_mat, bevel=0.025, seg=2))
static.append(add_box('TaxiSign', (0.74, 0.30, 0.16), (0, -0.14, 1.98), sign_mat, bevel=0.045, seg=3, smooth_angle=50))
static.append(add_box('TaxiSignTop', (0.50, 0.22, 0.035), (0, -0.14, 2.075), trim_mat, bevel=0.012))
static.append(add_cyl('TaxiAntenna', 0.018, 0.55, (0.52, 1.05, 2.10), trim_mat, axis='z', segments=8))
static.append(add_sphere('TaxiAntennaTip', 0.045, (0.52, 1.05, 2.39), sign_mat, segments=10, rings=8))

# checker / livery side stripe (dark band + amber squares)
for sx in (-1, 1):
    static.append(add_box('LiveryBand', (0.035, 3.55, 0.15), (sx * 0.962, 0.02, 0.76), trim_mat, bevel=0.012))
    for i in range(5):
        static.append(add_box(f'LiveryCheck{i}', (0.04, 0.24, 0.115), (sx * 0.985, -1.35 + i * 0.68, 0.76), sign_mat, bevel=0.01))
    static.append(add_box('SideNeon', (0.035, 2.75, 0.03), (sx * 0.962, 0.05, 0.36), neon_c, bevel=0.008))

# bumpers, grille, lights
static.append(add_box('FrontBumper', (1.86, 0.22, 0.16), (0, -2.16, 0.40), trim_mat, bevel=0.045, seg=2, smooth_angle=50))
static.append(add_box('RearBumper', (1.88, 0.20, 0.16), (0, 2.30, 0.42), trim_mat, bevel=0.045, seg=2, smooth_angle=50))
static.append(add_box('Grille', (0.72, 0.08, 0.20), (0, -2.225, 0.74), trim_mat, bevel=0.025))
for i in range(3):
    static.append(add_box(f'GrilleBar{i}', (0.68, 0.04, 0.03), (0, -2.265, 0.68 + i * 0.06), chrome_mat, bevel=0.008))
for sx in (-1, 1):
    static.append(add_box('Headlight', (0.36, 0.08, 0.17), (sx * 0.58, -2.14, 0.83), lamp_w, bevel=0.035, seg=3, smooth_angle=50))
    static.append(add_box('Indicator', (0.13, 0.08, 0.08), (sx * 0.82, -2.10, 0.80), sign_mat, bevel=0.025))
    static.append(add_box('TailLight', (0.26, 0.07, 0.24), (sx * 0.66, 2.325, 0.88), lamp_r, bevel=0.03, seg=2, smooth_angle=50))
    static.append(add_cyl('Exhaust', 0.05, 0.2, (sx * 0.45, 2.36, 0.33), chrome_mat, axis='y', segments=12))
static.append(add_box('RearPlate', (0.48, 0.04, 0.16), (0, 2.365, 0.62), chrome_mat, bevel=0.012))

body = join_objects('TaxiBody', static)

hub_z = 0.35
wheels = []
for name, hub in [
    ('wheel_FL', (-0.86, -1.34, hub_z)),
    ('wheel_FR', (0.86, -1.34, hub_z)),
    ('wheel_RL', (-0.86, 1.40, hub_z)),
    ('wheel_RR', (0.86, 1.40, hub_z)),
]:
    wheels.append(make_wheel(name, hub, 0.35, 0.26, tire_mat, rim_mat))

print('Taxi parts:', [(o.name, len(o.data.polygons)) for o in bpy.context.scene.objects])
export_glb(OUT)
