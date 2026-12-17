import bpy, math, os, random
from mathutils import Vector
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/ocean/ocean-arch.glb'

clear_scene()
random.seed(77)

M = {
    'rock': get_mat('ArchRock', '#8a7c6c', roughness=0.95),
    'rock_d': get_mat('ArchRockDark', '#665c52', roughness=0.96),
    'rock_l': get_mat('ArchRockLight', '#a39280', roughness=0.93),
    'moss': get_mat('ArchMoss', '#6a8a55', roughness=0.95),
}

static = []
def add_static(o):
    static.append(o)
    return o

def rock(name, loc, scale, mat, subdiv=1, jitter=0.22):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=subdiv, radius=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    # jitter vertices so each boulder reads as an irregular sea-worn chunk
    for v in obj.data.vertices:
        d = v.co.normalized()
        f = 1.0 + jitter * (math.sin(d.x * 5.1 + loc[0]) * math.cos(d.y * 4.3 + loc[2]) + 0.6 * math.sin(d.z * 6.7 + loc[1]))
        v.co *= f
    obj.scale = scale
    obj.rotation_euler = (random.random() * 0.8 - 0.4, random.random() * 0.8 - 0.4, random.random() * math.pi * 2)
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    setup_mat(obj, mat)
    return obj

# ---------------- main natural arch (circular rock arc in XZ, thickness along Y) ----------------
# angles sweep 196° -> -16° over the top (90°), giving feet at x ~ ±5.1 and apex at z ~ 7.2
ARC_R = 5.35
ARC_CZ = 1.9
N = 28
for i in range(N + 1):
    t = i / N
    ang = math.radians(196.0 - t * 212.0)
    x = ARC_R * math.cos(ang)
    z = ARC_CZ + ARC_R * math.sin(ang)
    # thicker feet, slimmer crown
    base_r = 2.05 - 0.6 * math.sin(math.pi * t)
    for layer, (yy, rmul) in enumerate(((-0.95, 0.8), (0.0, 1.0), (0.95, 0.8))):
        if layer != 1 and random.random() < 0.25:
            continue
        r = base_r * rmul * (0.84 + random.random() * 0.28)
        ox = (random.random() - 0.5) * 0.5
        oz = (random.random() - 0.5) * 0.55
        oy = yy + (random.random() - 0.5) * 0.5
        mats = [M['rock'], M['rock_d'], M['rock_l']]
        mat = mats[(i + layer) % 3]
        if z > 5.4 and random.random() < 0.28:
            mat = M['moss']
        add_static(rock(f'Arch{i}_{layer}', (x + ox, oy, z + oz), (r * 1.02, r * 0.86, r * 1.05), mat, subdiv=1, jitter=0.24))

# ---------------- buttress rocks around both feet and waterline ----------------
foot_spots = [
    (-5.4, -1.6, -0.4, 3.0), (-4.6, 1.4, -0.2, 2.6), (-6.6, 0.2, -0.6, 2.0), (-3.6, -2.2, -0.3, 1.8),
    (5.0, -1.4, -0.5, 2.8), (4.2, 1.6, -0.2, 2.5), (6.2, 0.3, -0.7, 2.0), (3.4, 2.2, -0.4, 1.7),
    (-1.2, 2.6, -0.8, 1.6), (1.4, -2.6, -0.8, 1.7), (0.4, 2.4, -1.0, 1.4), (0.8, -1.2, -1.4, 1.2),
]
for i, (x, y, z, r) in enumerate(foot_spots):
    mat = [M['rock'], M['rock_d'], M['rock_l']][i % 3]
    add_static(rock(f'Foot{i}', (x, y, z), (r * 1.05, r * 0.92, r * 0.8), mat, subdiv=2 if r > 2.2 else 1, jitter=0.2))

# scattered skerries at the waterline
for i in range(10):
    a = (i / 10) * math.pi * 2
    rr = 6.8 + random.random() * 2.6
    x, z = math.cos(a) * rr * 1.1, math.sin(a) * rr * 0.6
    r = 0.55 + random.random() * 0.8
    add_static(rock(f'Skerry{i}', (x, z, -0.55 - random.random() * 0.3), (r * 1.3, r, r * 0.7), [M['rock_d'], M['rock'], M['rock_l']][i % 3], subdiv=1, jitter=0.25))

# ---------------- side sea stack (jagged spire) ----------------
stack_pts = [(-9.2, 2.2, -0.8, 2.2), (-9.0, 2.0, 1.0, 1.75), (-8.8, 1.8, 2.7, 1.4), (-8.5, 1.6, 4.3, 1.1), (-8.1, 1.4, 5.7, 0.82), (-7.6, 1.2, 6.9, 0.55)]
for i, (x, y, z, r) in enumerate(stack_pts):
    mat = M['rock_d'] if i % 3 == 0 else (M['rock'] if i % 3 == 1 else M['rock_l'])
    if i == len(stack_pts) - 1:
        mat = M['moss']
    add_static(rock(f'Stack{i}', (x + (random.random() - 0.5) * 0.4, y + (random.random() - 0.5) * 0.4, z), (r, r * 0.95, r * 1.15), mat, subdiv=2 if r > 1.6 else 1, jitter=0.26))
add_static(rock('StackBase0', (-10.6, 1.0, -0.6), (2.1, 1.7, 1.3), M['rock_d'], subdiv=1, jitter=0.22))
add_static(rock('StackBase1', (-7.4, 2.8, -0.7), (1.5, 1.3, 1.0), M['rock'], subdiv=1, jitter=0.24))
add_static(rock('StackBase2', (-6.8, 0.4, -0.8), (1.15, 0.9, 0.75), M['rock_l'], subdiv=1, jitter=0.24))

obj = join_objects('ArchBody', static)
print('Arch parts:', len(obj.data.polygons))
export_glb(OUT)
