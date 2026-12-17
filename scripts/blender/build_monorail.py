import bpy, math, os
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/city/monorail.glb'

clear_scene()

body_mat = get_mat('TrainBody', '#d4dfeb', metallic=0.62, roughness=0.27)
glass_mat = get_mat('GlassLit', '#081725', metallic=0.35, roughness=0.08, emission='#3fb8dd', strength=1.3)
dark_mat = get_mat('DarkMetal', '#161b23', metallic=0.7, roughness=0.32)
chrome_mat = get_mat('Chrome', '#b8c4cf', metallic=1.0, roughness=0.14)
lamp_w = get_mat('LightWhite', '#e6f6ff', metallic=0.1, roughness=0.2, emission='#c8f4ff', strength=6.0)
lamp_r = get_mat('LightRed', '#ff4053', metallic=0.1, roughness=0.2, emission='#ff2946', strength=5.0)
neon_c = get_mat('NeonCyan', '#38e8ff', metallic=0.0, roughness=0.3, emission='#2de2ff', strength=5.0)
neon_p = get_mat('NeonPink', '#ff58b8', metallic=0.0, roughness=0.3, emission='#ff35a4', strength=4.5)

static = []

# ---- streamlined capsule hull (nose toward -Y) ----
hull = loft_y('Hull', [
    (-3.15, 1.78, 0.72, 0.72, 2.2),
    (-2.86, 1.74, 1.02, 1.18, 2.5),
    (-2.35, 1.70, 1.16, 1.38, 2.9),
    (-1.20, 1.68, 1.19, 1.43, 3.2),
    (0.00, 1.68, 1.20, 1.44, 3.3),
    (1.20, 1.68, 1.19, 1.43, 3.2),
    (2.35, 1.70, 1.16, 1.38, 2.9),
    (2.86, 1.74, 1.02, 1.18, 2.5),
    (3.15, 1.78, 0.72, 0.72, 2.2),
], body_mat, seg=24, smooth_angle=55)
static.append(hull)

# ---- dark lower skirt cladding ----
skirt = loft_y('Skirt', [
    (-3.02, 0.62, 0.62, 0.24, 2.8),
    (-2.60, 0.62, 0.95, 0.34, 3.2),
    (-1.80, 0.60, 1.12, 0.37, 3.4),
    (0.00, 0.58, 1.14, 0.38, 3.5),
    (1.80, 0.60, 1.12, 0.37, 3.4),
    (2.60, 0.62, 0.95, 0.34, 3.2),
    (3.02, 0.62, 0.62, 0.24, 2.8),
], dark_mat, seg=24, smooth_angle=55)
static.append(skirt)

# ---- side windows + frames + doors ----
for sx in (-1, 1):
    # continuous dark window belt behind the individual lit panes
    static.append(add_box('WindowBelt', (0.06, 4.95, 0.80), (sx * 1.155, 0.0, 2.12), dark_mat, bevel=0.03, seg=2, smooth_angle=50))
    for i, yc in enumerate([-1.86, -0.62, 0.62, 1.86]):
        static.append(add_box(f'Window{i}', (0.075, 0.98, 0.62), (sx * 1.176, yc, 2.12), glass_mat, bevel=0.035, seg=2, smooth_angle=50))
    # door outlines / handles
    for yc in (-1.24, 1.24):
        static.append(add_box('DoorSeamTop', (0.06, 0.95, 0.045), (sx * 1.188, yc, 1.68), dark_mat, bevel=0.01))
        static.append(add_box('DoorSeamBottom', (0.06, 0.95, 0.045), (sx * 1.185, yc, 1.00), dark_mat, bevel=0.01))
        static.append(add_box('DoorHandle', (0.05, 0.26, 0.05), (sx * 1.195, yc + 0.25, 1.58), chrome_mat, bevel=0.012))
    # roof trim
    static.append(add_box('RoofNeon', (0.05, 4.95, 0.04), (sx * 1.105, 0.0, 2.78), neon_c, bevel=0.012))
    # lower skirt pink neon
    static.append(add_box('SkirtNeon', (0.035, 5.15, 0.04), (sx * 1.145, 0.0, 0.70), neon_p, bevel=0.012))
    # bogie side frames
    for yc in (-1.95, 1.95):
        static.append(add_box('BogieFrame', (0.16, 1.05, 0.34), (sx * 1.0, yc, 0.40), dark_mat, bevel=0.04, seg=2, smooth_angle=50))

# ---- cockpit glass + nose/tail light clusters ----
for yc, sign in [(-2.92, -1), (2.92, 1)]:
    static.append(add_box('Windscreen', (0.90, 0.16, 0.68), (0, yc, 2.10), glass_mat, bevel=0.065, seg=3, smooth_angle=50))
    static.append(add_box('FrontFascia', (1.30, 0.12, 0.48), (0, yc + sign * 0.08, 1.30), dark_mat, bevel=0.045, seg=2, smooth_angle=50))
static.append(add_box('HeadlightL', (0.34, 0.08, 0.11), (-0.44, -3.14, 1.40), lamp_w, bevel=0.03, seg=2, smooth_angle=50))
static.append(add_box('HeadlightR', (0.34, 0.08, 0.11), (0.44, -3.14, 1.40), lamp_w, bevel=0.03, seg=2, smooth_angle=50))
static.append(add_box('HeadlightBar', (0.62, 0.07, 0.05), (0, -3.14, 1.04), neon_c, bevel=0.018))
static.append(add_box('TailLightL', (0.34, 0.08, 0.11), (-0.44, 3.14, 1.40), lamp_r, bevel=0.03, seg=2, smooth_angle=50))
static.append(add_box('TailLightR', (0.34, 0.08, 0.11), (0.44, 3.14, 1.40), lamp_r, bevel=0.03, seg=2, smooth_angle=50))
static.append(add_box('TailLightBar', (0.62, 0.07, 0.05), (0, 3.14, 1.04), lamp_r, bevel=0.018))

# ---- roof pod + ribs + antenna ----
static.append(add_box('RoofPod', (1.34, 3.10, 0.26), (0, 0.0, 3.14), dark_mat, bevel=0.09, seg=3, smooth_angle=50))
for i in range(5):
    static.append(add_box(f'RoofRib{i}', (1.12, 0.09, 0.10), (0, -1.2 + i * 0.6, 3.29), chrome_mat, bevel=0.025))
static.append(add_box('RoofCapFront', (0.70, 0.55, 0.18), (0, -2.02, 3.06), dark_mat, bevel=0.06, seg=2, smooth_angle=50))
static.append(add_box('RoofCapRear', (0.70, 0.55, 0.18), (0, 2.02, 3.06), dark_mat, bevel=0.06, seg=2, smooth_angle=50))
static.append(add_cyl('RoofMast', 0.022, 0.55, (0.28, 1.35, 3.46), chrome_mat, axis='z', segments=8))
static.append(add_sphere('RoofMastTip', 0.055, (0.28, 1.35, 3.76), neon_c, segments=10, rings=8))
static.append(add_cyl('RadarDome', 0.24, 0.16, (0, -1.45, 3.36), dark_mat, axis='z', segments=16, bevel=0.04))

# ---- undercarriage + wheels (bottom at z ~ 0) ----
static.append(add_box('UnderGlow', (1.05, 4.30, 0.05), (0, 0.0, 0.18), neon_c, bevel=0.015))
for yc in (-2.20, -1.70, 1.70, 2.20):
    for sx in (-1, 1):
        static.append(add_cyl('BogieWheel', 0.25, 0.16, (sx * 0.86, yc, 0.27), chrome_mat, axis='x', segments=16, bevel=0.03))
for sx in (-1, 1):
    static.append(add_box('BogieBeam', (0.12, 3.2, 0.16), (sx * 0.82, 0.0, 0.36), dark_mat, bevel=0.03))

body = join_objects('MonorailCarBody', static)
print('Monorail parts:', [(o.name, len(o.data.polygons)) for o in bpy.context.scene.objects])
export_glb(OUT)
