import bpy, math, os
from mathutils import Vector
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/ocean/ocean-buoy.glb'

clear_scene()

M = {
    'red': get_mat('BuoyRed', '#c23a2c', roughness=0.55, metallic=0.15),
    'red_d': get_mat('BuoyRedDark', '#80261d', roughness=0.65, metallic=0.2),
    'cream': get_mat('BuoyCream', '#efe2c4', roughness=0.55),
    'metal': get_mat('Metal', '#2a2e33', metallic=0.68, roughness=0.35),
    'brass': get_mat('Brass', '#c09645', metallic=0.82, roughness=0.26),
    'rope': get_mat('Rope', '#c9a76c', roughness=0.95),
    'lamp': get_mat('LanternGlow', '#fff1c8', roughness=0.3, emission='#ffd27a', strength=6.5),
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
    shade(obj, 40)
    return obj

# ---------------- buoy body (origin at waterline) ----------------
# submerged swivel + chain link
add_static(add_torus('Swivel', 0.2, 0.055, (0, 0, -0.22), M['metal'], (math.pi / 2, 0, 0), 18, 7))
add_static(add_torus('ChainLink', 0.3, 0.05, (0, 0, -0.58), M['metal'], (0, 0, 0), 18, 7))
add_static(add_cyl('SwivelStem', 0.09, 0.11, 0.36, (0, 0, -0.02), M['metal'], 'z', 12))

# float collar
add_static(add_torus('FloatCollar', 0.62, 0.2, (0, 0, 0.16), M['red_d'], (0, 0, 0), 28, 10))
add_static(add_cyl('FloatBase', 0.62, 0.55, 0.32, (0, 0, 0.18), M['red_d'], 'z', 24, bevel=0.04))

# conical body
add_static(add_cyl('Body', 0.25, 0.6, 1.18, (0, 0, 0.82), M['red'], 'z', 24, bevel=0.03))
# cream band wrapped around the cone
add_static(add_cyl('CreamBand', 0.455, 0.535, 0.26, (0, 0, 0.7), M['cream'], 'z', 24, bevel=0.015))
# rivets/straps
for a in range(8):
    ang = a * math.pi / 4 + 0.2
    x, y = math.cos(ang) * 0.52, math.sin(ang) * 0.52
    add_static(add_sphere(f'Rivet{a}', 0.035, (x, y, 0.55), M['brass'], segments=8, rings=6))
# shoulder collar
add_static(add_cyl('Shoulder', 0.3, 0.27, 0.14, (0, 0, 1.44), M['metal'], 'z', 20, bevel=0.025))
add_static(add_torus('ShoulderRing', 0.29, 0.055, (0, 0, 1.52), M['brass'], (0, 0, 0), 24, 8))

# mooring eye on the side + rope loop
add_static(add_torus('MooringEye', 0.13, 0.035, (0.42, 0, 1.38), M['brass'], (0, math.pi / 2, 0), 16, 6))
add_static(add_torus('MooringRope', 0.16, 0.045, (0.46, 0, 1.16), M['rope'], (math.pi / 2, 0, 0), 16, 6))

# bell + cage
for k in range(4):
    a = k * math.pi / 2 + math.pi / 4
    cx, cy = math.cos(a), math.sin(a)
    add_static(add_beam(f'CageLeg{k}', (cx * 0.24, cy * 0.24, 1.48), (cx * 0.17, cy * 0.17, 2.1), 0.045, M['brass']))
    add_static(add_sphere(f'CageBolt{k}', 0.04, (cx * 0.24, cy * 0.24, 1.49), M['metal'], segments=8, rings=6))
add_static(add_torus('CageRingLow', 0.25, 0.028, (0, 0, 1.7), M['brass'], (0, 0, 0), 20, 6))
add_static(add_torus('CageRingHigh', 0.2, 0.026, (0, 0, 2.0), M['brass'], (0, 0, 0), 20, 6))
add_static(add_cyl('BellCap', 0.1, 0.13, 0.06, (0, 0, 1.66), M['brass'], 'z', 16))
add_static(add_cyl('BellBody', 0.09, 0.22, 0.28, (0, 0, 1.74), M['brass'], 'z', 20))
add_static(add_cyl('BellLip', 0.24, 0.235, 0.05, (0, 0, 1.6), M['brass'], 'z', 20, bevel=0.02))
add_static(add_sphere('BellClapper', 0.06, (0, 0, 1.5), M['metal'], segments=10, rings=8))
add_static(add_cyl('BellStem', 0.025, 0.025, 0.16, (0, 0, 1.9), M['metal'], 'z', 8))

# beacon lamp on top (emissive -> bloom)
add_static(add_cyl('LampBase', 0.17, 0.2, 0.09, (0, 0, 2.14), M['brass'], 'z', 18, bevel=0.02))
add_static(add_cyl('LampGlass', 0.145, 0.145, 0.26, (0, 0, 2.31), M['lamp'], 'z', 18))
for k in range(4):
    a = k * math.pi / 2
    add_static(add_box(f'LampBar{k}', (0.028, 0.028, 0.28), (math.cos(a) * 0.16, math.sin(a) * 0.16, 2.31), M['brass']))
add_static(add_torus('LampRing', 0.16, 0.025, (0, 0, 2.18), M['brass'], (0, 0, 0), 18, 6))
add_static(add_cone('LampCap', 0.21, 0.18, (0, 0, 2.53), M['metal'], 16))
add_static(add_sphere('LampTip', 0.055, (0, 0, 2.65), M['brass'], segments=10, rings=8))
add_static(add_torus('LampCapRing', 0.17, 0.022, (0, 0, 2.45), M['brass'], (0, 0, 0), 18, 6))

obj = join_objects('BuoyBody', static)
print('Buoy parts:', len(obj.data.polygons))
export_glb(OUT)
