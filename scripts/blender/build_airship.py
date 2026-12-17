import bpy, math, os
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/city/airship.glb'

clear_scene()

hull_mat = get_mat('HullPaint', '#c9d5e2', metallic=0.62, roughness=0.28)
accent_mat = get_mat('HullAccent', '#27364b', metallic=0.58, roughness=0.34)
dark_mat = get_mat('DarkMetal', '#151a21', metallic=0.72, roughness=0.3)
chrome_mat = get_mat('Chrome', '#b9c5d0', metallic=1.0, roughness=0.15)
glass_mat = get_mat('GlassLit', '#081725', metallic=0.3, roughness=0.1, emission='#42c2e6', strength=1.4)
neon_c = get_mat('NeonCyan', '#38e8ff', metallic=0.0, roughness=0.3, emission='#2de2ff', strength=5.0)
neon_p = get_mat('NeonPink', '#ff58b8', metallic=0.0, roughness=0.3, emission='#ff35a4', strength=4.5)
lamp_w = get_mat('LightWhite', '#e6f6ff', metallic=0.1, roughness=0.2, emission='#c8f4ff', strength=6.0)
lamp_r = get_mat('LightRed', '#ff4053', metallic=0.1, roughness=0.2, emission='#ff2946', strength=5.0)
thrust = get_mat('ThrusterGlow', '#bff6ff', metallic=0.0, roughness=0.2, emission='#6feaff', strength=8.0)

static = []

# ---- main envelope (nose toward -Y, tail toward +Y) ----
hull = loft_y('Hull', [
    (-9.6, 0.00, 0.35, 0.28, 2.0),
    (-9.1, 0.00, 0.90, 0.65, 2.2),
    (-8.2, 0.02, 1.55, 1.05, 2.3),
    (-6.6, 0.05, 2.15, 1.38, 2.4),
    (-4.4, 0.08, 2.50, 1.58, 2.5),
    (-1.5, 0.10, 2.62, 1.65, 2.5),
    (1.5, 0.12, 2.55, 1.62, 2.5),
    (4.2, 0.15, 2.15, 1.40, 2.4),
    (6.6, 0.19, 1.50, 1.02, 2.2),
    (8.4, 0.22, 0.80, 0.60, 2.0),
    (9.4, 0.25, 0.30, 0.24, 2.0),
], hull_mat, seg=28, smooth_angle=55)
static.append(hull)

# ---- dark keel + accent bands ----
static.append(loft_y('Keel', [
    (-6.4, -1.05, 0.62, 0.34, 2.4),
    (-4.4, -1.22, 1.34, 0.46, 2.8),
    (-1.2, -1.30, 1.56, 0.50, 3.0),
    (1.8, -1.28, 1.48, 0.48, 2.9),
    (4.6, -1.15, 1.08, 0.40, 2.6),
    (6.4, -0.95, 0.55, 0.30, 2.3),
], accent_mat, seg=24, smooth_angle=55))

for yc in (-4.4, 4.2):
    tag = 'BandF' if yc < 0 else 'BandR'
    if yc < 0:
        secs = [
            (yc - 0.24, 0.08, 2.56, 1.63, 2.5),
            (yc + 0.24, 0.10, 2.56, 1.63, 2.5),
            (yc + 0.36, 0.10, 2.57, 1.64, 2.5),
        ]
    else:
        secs = [
            (yc - 0.36, 0.14, 2.22, 1.46, 2.4),
            (yc - 0.24, 0.15, 2.22, 1.46, 2.4),
            (yc + 0.24, 0.15, 2.22, 1.46, 2.4),
        ]
    static.append(loft_y(tag, secs, accent_mat, seg=28, smooth_angle=55, cap=False))

# ---- fins (tail assembly) ----
static.append(prism('TopFin', [(4.8, 1.15), (7.7, 1.08), (9.3, 3.85), (8.2, 4.05), (6.6, 2.35), (4.8, 1.6)], 'yz', 0.18, accent_mat, bevel=0.035))
static.append(prism('BottomFin', [(5.2, -0.95), (7.6, -1.08), (8.7, -2.95), (7.75, -2.85), (6.2, -1.65), (5.2, -1.35)], 'yz', 0.16, accent_mat, bevel=0.035))
right_fin = [(0.9, 4.9), (2.3, 5.25), (4.4, 7.8), (3.05, 8.55), (1.25, 6.25), (0.85, 5.05)]
static.append(prism('SideFinR', right_fin, 'xy', 0.14, accent_mat, loc=(0, 0, 0.35), bevel=0.03))
static.append(prism('SideFinL', [(-x, y) for (x, y) in right_fin], 'xy', 0.14, accent_mat, loc=(0, 0, 0.35), bevel=0.03))
# neon strips tracing the fins' roots
static.append(add_box('TopFinNeon', (0.07, 2.4, 0.05), (0, 6.1, 1.42), neon_c, rot=(math.radians(8), 0, 0), bevel=0.012))
for sx in (-1, 1):
    static.append(add_box('SideFinNeon', (2.6, 0.06, 0.05), (sx * 2.05, 5.65, 0.44), neon_c, rot=(0, 0, sx * math.radians(-32)), bevel=0.012))

# ---- gondola + connecting pylons ----
static.append(loft_y('Gondola', [
    (-4.95, -2.46, 0.62, 0.42, 2.6),
    (-4.35, -2.48, 0.92, 0.62, 2.9),
    (-2.6, -2.52, 1.10, 0.76, 3.2),
    (0.0, -2.54, 1.16, 0.80, 3.3),
    (2.6, -2.52, 1.10, 0.76, 3.2),
    (4.35, -2.48, 0.92, 0.62, 2.9),
    (4.95, -2.46, 0.62, 0.42, 2.6),
], accent_mat, seg=24, smooth_angle=55))
for sx in (-1, 1):
    static.append(add_box('GondolaWindowBelt', (0.06, 7.5, 0.60), (sx * 1.105, 0.0, -2.40), dark_mat, bevel=0.03, seg=2, smooth_angle=50))
    for i, yc in enumerate([-2.8, -1.4, 0.0, 1.4, 2.8]):
        static.append(add_box(f'GondolaWindow{i}', (0.075, 1.08, 0.44), (sx * 1.125, yc, -2.40), glass_mat, bevel=0.025, seg=2, smooth_angle=50))
    static.append(add_box('GondolaNeon', (0.035, 7.4, 0.04), (sx * 1.10, 0.0, -3.16), neon_c, bevel=0.012))
static.append(add_box('GondolaKeel', (0.55, 7.6, 0.08), (0, 0.0, -3.36), dark_mat, bevel=0.025))
static.append(add_box('GondolaUnderglow', (0.28, 6.6, 0.04), (0, 0.0, -3.42), neon_c, bevel=0.012))
# nose/tail gondola glass
static.append(add_box('GondolaFrontGlass', (0.86, 0.12, 0.48), (0, -4.86, -2.34), glass_mat, bevel=0.04, seg=2, smooth_angle=50))
static.append(add_box('GondolaRearGlass', (0.86, 0.12, 0.48), (0, 4.86, -2.34), glass_mat, bevel=0.04, seg=2, smooth_angle=50))
for yc in (-2.5, 2.5):
    static.append(add_box('Pylon', (0.62, 1.15, 0.75), (0, yc, -1.82), dark_mat, bevel=0.09, seg=2, smooth_angle=50))
    static.append(add_box('PylonNeon', (0.10, 0.85, 0.05), (0, yc, -1.50), neon_c, bevel=0.012))

# ---- side billboards frames + neon trim (ad art overlaid in Three.js) ----
for sx in (-1, 1):
    static.append(add_box('AdFrame', (0.12, 5.45, 1.58), (sx * 2.61, -0.2, 0.22), dark_mat, bevel=0.045, seg=2, smooth_angle=50))
    static.append(add_box('AdTrimTop', (0.055, 5.25, 0.055), (sx * 2.685, -0.2, 1.0), neon_c, bevel=0.015))
    static.append(add_box('AdTrimBottom', (0.055, 5.25, 0.055), (sx * 2.685, -0.2, -0.56), neon_p, bevel=0.015))

# ---- engine pods ----
for sx in (-1, 1):
    # main rear thruster pods
    static.append(add_cyl('MainPod', 0.58, 3.1, (sx * 2.35, 3.05, -0.55), accent_mat, axis='y', segments=22, bevel=0.08))
    static.append(add_torus('MainPodLip', 0.56, 0.085, (sx * 2.35, 1.52, -0.55), chrome_mat, rot=(math.pi / 2, 0, 0), major_seg=28, minor_seg=8))
    static.append(add_cyl('MainPodGlow', 0.47, 0.12, (sx * 2.35, 4.64, -0.55), thrust, axis='y', segments=22))
    static.append(add_torus('MainPodNozzle', 0.49, 0.075, (sx * 2.35, 4.58, -0.55), dark_mat, rot=(math.pi / 2, 0, 0), major_seg=28, minor_seg=8))
    static.append(add_box('MainPodPylon', (1.05, 0.95, 0.26), (sx * 2.12, 2.85, -0.42), dark_mat, bevel=0.07, seg=2, smooth_angle=50))
    # forward manoeuvring pods
    static.append(add_cyl('FwdPod', 0.38, 2.0, (sx * 2.72, -2.2, -0.58), dark_mat, axis='y', segments=18, bevel=0.06))
    static.append(add_torus('FwdPodLip', 0.37, 0.06, (sx * 2.72, -3.2, -0.58), chrome_mat, rot=(math.pi / 2, 0, 0), major_seg=24, minor_seg=6))
    static.append(add_cyl('FwdPodGlow', 0.30, 0.09, (sx * 2.72, -1.2, -0.58), thrust, axis='y', segments=18))
    static.append(add_box('FwdPodPylon', (0.85, 0.85, 0.20), (sx * 2.48, -2.2, -0.38), dark_mat, bevel=0.055, seg=2, smooth_angle=50))
    # navigation light on wingtip fins
    static.append(add_sphere('NavLight', 0.095, (sx * 3.15, 8.15, 0.38), lamp_w if sx > 0 else lamp_r, segments=12, rings=8))

# ---- top deck: radar dome, antennas, beacons ----
static.append(add_sphere('RadarDome', 0.42, (0, 1.4, 1.90), hull_mat, scale=(1, 1.25, 0.75), segments=20, rings=12))
static.append(add_cyl('RadarBase', 0.5, 0.24, (0, 1.4, 1.72), accent_mat, axis='z', segments=18, bevel=0.04))
static.append(add_cyl('MastA', 0.035, 1.5, (-0.55, -2.2, 2.35), chrome_mat, axis='z', segments=8))
static.append(add_sphere('MastBeacon', 0.095, (-0.55, -2.2, 3.12), lamp_r, segments=10, rings=8))
static.append(add_cyl('MastB', 0.028, 1.1, (0.65, 2.6, 2.15), chrome_mat, axis='z', segments=8))
static.append(add_sphere('MastTip', 0.06, (0.65, 2.6, 2.72), neon_c, segments=10, rings=8))
static.append(add_box('DorsalNeon', (0.06, 4.2, 0.035), (0, -1.0, 1.71), neon_c, bevel=0.012))
static.append(add_sphere('NoseBeacon', 0.11, (0, -9.55, 0.1), lamp_w, segments=12, rings=8))

# ---- underside searchlight housings ----
for sx in (-1, 1):
    static.append(add_cyl('SpotHousing', 0.27, 0.38, (sx * 0.65, -1.6, -3.28), dark_mat, axis='z', segments=16, bevel=0.04))
    static.append(add_cyl('SpotLens', 0.21, 0.06, (sx * 0.65, -1.6, -3.48), lamp_w, axis='z', segments=16))

body = join_objects('AirshipBody', static)
print('Airship parts:', [(o.name, len(o.data.polygons)) for o in bpy.context.scene.objects])
export_glb(OUT)
