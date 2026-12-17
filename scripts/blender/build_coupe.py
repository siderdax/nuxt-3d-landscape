import bpy, math, os
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/city/coupe.glb'

clear_scene()

body_mat = get_mat('BodyPaint', '#3da6ff', metallic=0.72, roughness=0.26)
glass_mat = get_mat('Glass', '#08111d', metallic=0.35, roughness=0.08, emission='#1a4b66', strength=0.7)
tire_mat = get_mat('Tire', '#090a0c', metallic=0.0, roughness=0.86)
rim_mat = get_mat('Rim', '#c9d3de', metallic=0.9, roughness=0.2)
trim_mat = get_mat('DarkTrim', '#14171c', metallic=0.65, roughness=0.32)
chrome_mat = get_mat('Chrome', '#b8c4cf', metallic=1.0, roughness=0.12)
lamp_w = get_mat('LightWhite', '#e6f6ff', metallic=0.1, roughness=0.2, emission='#b8f4ff', strength=6.0)
lamp_r = get_mat('LightRed', '#ff4053', metallic=0.1, roughness=0.2, emission='#ff2946', strength=5.0)
neon_c = get_mat('NeonCyan', '#38e8ff', metallic=0.0, roughness=0.3, emission='#2de2ff', strength=4.5)

static = []

# ---- sculpted lower hull (nose at -Y, tail at +Y) ----
hull = loft_y('Hull', [
    (-2.10, 0.56, 0.58, 0.20, 2.4),
    (-1.94, 0.61, 0.80, 0.27, 2.8),
    (-1.55, 0.65, 0.90, 0.31, 3.1),
    (-0.95, 0.67, 0.93, 0.34, 3.4),
    (-0.25, 0.68, 0.94, 0.35, 3.5),
    (0.50, 0.68, 0.94, 0.35, 3.5),
    (1.20, 0.67, 0.92, 0.34, 3.2),
    (1.72, 0.65, 0.85, 0.31, 2.9),
    (2.05, 0.63, 0.68, 0.25, 2.5),
    (2.16, 0.62, 0.42, 0.15, 2.2),
], body_mat, seg=24, smooth_angle=55)
static.append(hull)

# ---- glass canopy ----
canopy = loft_y('Canopy', [
    (-1.02, 0.91, 0.52, 0.07, 2.4),
    (-0.62, 1.03, 0.66, 0.19, 2.6),
    (-0.12, 1.12, 0.72, 0.25, 2.9),
    (0.42, 1.13, 0.72, 0.25, 2.9),
    (0.84, 1.03, 0.63, 0.16, 2.5),
    (1.04, 0.91, 0.48, 0.06, 2.2),
], glass_mat, seg=24, smooth_angle=55)
static.append(canopy)

# roof spine in body colour
static.append(add_box('RoofSpine', (0.86, 1.02, 0.06), (0, 0.13, 1.395), body_mat, bevel=0.025, seg=2, smooth_angle=50))
# thin body-colour B-pillars hugging the canopy sides
for sx in (-1, 1):
    static.append(prism('Pillar', [(0.02, 0.93), (0.28, 0.93), (0.2, 1.34), (-0.02, 1.34)], 'yz', 0.06, body_mat,
                        loc=(sx * 0.705, 0, 0), bevel=0.012))
    # side mirrors
    static.append(add_box('MirrorArm', (0.16, 0.07, 0.045), (sx * 0.94, -0.58, 1.015), trim_mat, bevel=0.01))
    static.append(add_box('Mirror', (0.23, 0.11, 0.12), (sx * 1.045, -0.6, 1.06), body_mat, bevel=0.035, seg=3, smooth_angle=50))
    static.append(add_box('MirrorGlass', (0.03, 0.075, 0.085), (sx * 1.165, -0.6, 1.06), glass_mat, bevel=0.01))

# hood vents
for i in range(3):
    static.append(add_box(f'HoodVent{i}', (0.64, 0.055, 0.022), (0, -1.66 + i * 0.12, 0.965 - i * 0.004), trim_mat, bevel=0.008))

# front splitter, side skirts, rear diffuser
static.append(add_box('FrontSplitter', (1.78, 0.26, 0.06), (0, -2.02, 0.275), trim_mat, bevel=0.02))
for sx in (-1, 1):
    static.append(add_box('SplitterWing', (0.07, 0.34, 0.10), (sx * 0.89, -1.92, 0.30), trim_mat, bevel=0.015))
    static.append(add_box('SideSkirt', (0.085, 2.62, 0.10), (sx * 0.925, 0.02, 0.30), trim_mat, bevel=0.02))
    static.append(add_box('SideNeon', (0.035, 2.38, 0.032), (sx * 0.973, 0.02, 0.355), neon_c, bevel=0.008))
static.append(add_box('RearDiffuser', (1.62, 0.26, 0.10), (0, 2.04, 0.30), trim_mat, bevel=0.02))
for i in range(4):
    static.append(add_box(f'DiffuserFin{i}', (0.05, 0.28, 0.15), (-0.5 + i * 0.33, 2.05, 0.34), trim_mat, bevel=0.01))

# rear wing
for sx in (-1, 1):
    static.append(add_box('WingStay', (0.07, 0.20, 0.27), (sx * 0.56, 1.91, 1.06), trim_mat, rot=(math.radians(8), 0, 0), bevel=0.015))
    static.append(add_box('WingEndPlate', (0.055, 0.40, 0.20), (sx * 0.83, 1.96, 1.20), body_mat, bevel=0.02, seg=2))
static.append(add_box('WingBlade', (1.66, 0.34, 0.06), (0, 1.96, 1.20), body_mat, rot=(math.radians(-7), 0, 0), bevel=0.028, seg=3, smooth_angle=50))

# lights
static.append(add_box('HeadlightBar', (1.10, 0.07, 0.065), (0, -2.085, 0.625), lamp_w, bevel=0.022, seg=3))
for sx in (-1, 1):
    static.append(add_box('HeadlightSlash', (0.055, 0.08, 0.22), (sx * 0.62, -2.03, 0.60), lamp_w, rot=(0, 0, sx * math.radians(-18)), bevel=0.018))
static.append(add_box('TailLightBar', (1.42, 0.06, 0.07), (0, 2.165, 0.70), lamp_r, bevel=0.022, seg=3))
for sx in (-1, 1):
    static.append(add_box('TailLightCorner', (0.055, 0.09, 0.19), (sx * 0.70, 2.11, 0.66), lamp_r, bevel=0.018))
    static.append(add_cyl('Exhaust', 0.065, 0.26, (sx * 0.43, 2.17, 0.34), chrome_mat, axis='y', segments=14))

# join all static parts into one multi-material mesh
body = join_objects('CoupeBody', static)

# ---- wheels (separate, origin at hub centre, spin around local X) ----
hub_z = 0.36
wheels = []
wheel_defs = [
    ('wheel_FL', (-0.84, -1.32, hub_z)),
    ('wheel_FR', (0.84, -1.32, hub_z)),
    ('wheel_RL', (-0.84, 1.36, hub_z)),
    ('wheel_RR', (0.84, 1.36, hub_z)),
]
for name, hub in wheel_defs:
    w = make_wheel(name, hub, 0.36, 0.26, tire_mat, rim_mat)
    wheels.append(w)

# make sure every mesh has a clean origin at world zero except wheels
bpy.context.scene.cursor.location = (0, 0, 0)
print('Coupe parts:', [(o.name, len(o.data.polygons)) for o in bpy.context.scene.objects])
export_glb(OUT)
