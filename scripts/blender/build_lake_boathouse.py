import bpy, math, os
COMMON = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/city_common.py'
exec(open(COMMON).read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/lake/lake-boathouse.glb'

clear_scene()

M = {
    'wood': get_mat('WoodWarm', '#8a5a33', roughness=0.82),
    'wood_d': get_mat('WoodDark', '#4d3422', roughness=0.85),
    'wood_l': get_mat('WoodLight', '#c49a62', roughness=0.8),
    'roof': get_mat('RoofDark', '#3c3330', roughness=0.88),
    'roof_t': get_mat('RoofTrim', '#57463a', roughness=0.85),
    'stone': get_mat('Stone', '#6b665e', roughness=0.95),
    'metal': get_mat('Metal', '#2a2e33', metallic=0.65, roughness=0.38),
    'brass': get_mat('Brass', '#b88a3e', metallic=0.8, roughness=0.28),
    'win': get_mat('WindowLit', '#ffd58a', roughness=0.35, emission='#ffb75a', strength=4.2),
    'bulb': get_mat('Bulb', '#fff1c8', roughness=0.3, emission='#ffd27a', strength=6.0),
    'red': get_mat('RedPaint', '#b23a2e', roughness=0.55),
    'cream': get_mat('Cream', '#e6d4b2', roughness=0.8),
    'shutter': get_mat('ShutterGreen', '#37503f', roughness=0.75),
    'glass_d': get_mat('GlassDark', '#0c1a24', metallic=0.3, roughness=0.12),
    'rope': get_mat('Rope', '#c9a76c', roughness=0.95),
    'leaf': get_mat('Leaf', '#4f7d3a', roughness=0.9),
    'flower': get_mat('Flower', '#e26a86', roughness=0.7),
}

static = []

def add_static(obj):
    static.append(obj)
    return obj


def add_cone(name, radius, depth, loc, mat, vertices=12, rot=(0, 0, 0)):
    bpy.ops.mesh.primitive_cone_add(vertices=vertices, radius1=radius, radius2=0, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    setup_mat(obj, mat)
    shade(obj, 45)
    return obj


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

# ---------------- pilings + under-deck frame ----------------
piling_xy = [(-4.6, -4.2), (4.6, -4.2), (-4.6, 0.2), (4.6, 0.2), (-4.6, 4.2), (4.6, 4.2),
             (-1.7, 4.2), (1.7, 4.2), (-2.9, -4.2), (2.9, -4.2)]
for i, (x, y) in enumerate(piling_xy):
    add_static(add_cyl(f'Piling{i}', 0.26, 0.3, 7.1, (x, y, -1.75), M['wood_d'], 'z', 10, bevel=0.035))
    add_static(add_torus(f'PileBand{i}', 0.29, 0.055, (x, y, 1.25), M['rope'], (0, 0, 0), 14, 6))
    add_static(add_cyl(f'PileCap{i}', 0.31, 0.31, 0.1, (x, y, 1.86), M['metal'], 'z', 10))

for y in (-3.7, -1.6, 0.6, 2.6, 3.9):
    add_static(add_box(f'Joist{y}', (10.4, 0.24, 0.3), (0, y, 1.28), M['wood_d'], bevel=0.025))
for x in (-4.3, -1.5, 1.5, 4.3):
    add_static(add_box(f'LongBeam{x}', (0.26, 9.2, 0.3), (x, 0, 1.3), M['wood_d'], bevel=0.025))

# deck planks (run along X, 7 courses)
for i in range(7):
    y = -3.78 + i * 1.255
    mat = M['wood_l'] if i % 3 == 1 else M['wood']
    add_static(add_box(f'DeckPlank{i}', (9.95, 1.21, 0.24), (0, y, 1.52), mat, rot=(0, 0, math.radians((i % 3 - 1) * 0.35)), bevel=0.018))
add_static(add_box('DeckEdgeF', (10.15, 0.2, 0.32), (0, -4.46, 1.47), M['wood_d'], bevel=0.03))
add_static(add_box('DeckEdgeB', (10.15, 0.2, 0.32), (0, 4.46, 1.47), M['wood_d'], bevel=0.03))
for sx in (-1, 1):
    add_static(add_box(f'DeckEdgeS{sx}', (0.2, 8.95, 0.32), (sx * 5.0, 0, 1.47), M['wood_d'], bevel=0.03))

# ---------------- cabin shell ----------------
DECK = 1.64
CW, CD, CH = 6.2, 5.0, 2.72
CY = 1.45
add_static(add_box('CabinWalls', (CW, CD, CH), (0, CY, DECK + CH / 2), M['wood'], bevel=0.04))
add_static(add_box('CabinSkirt', (CW + 0.16, CD + 0.16, 0.28), (0, CY, DECK + 0.14), M['wood_d'], bevel=0.035))
add_static(add_box('TopPlate', (CW + 0.2, CD + 0.2, 0.2), (0, CY, DECK + CH + 0.02), M['wood_l'], bevel=0.03))
for sx in (-1, 1):
    for sy in (-1, 1):
        add_static(add_box(f'CornerPost{sx}{sy}', (0.24, 0.24, CH + 0.1), (sx * (CW / 2), CY + sy * (CD / 2), DECK + CH / 2), M['wood_l'], bevel=0.035))
# horizontal lap siding lines on side/back walls
for k in range(5):
    z = DECK + 0.45 + k * 0.5
    for sx in (-1, 1):
        add_static(add_box(f'SidingS{sx}{k}', (0.05, CD + 0.04, 0.035), (sx * (CW / 2 + 0.012), CY, z), M['wood_d']))
    add_static(add_box(f'SidingB{k}', (CW + 0.04, 0.05, 0.035), (0, CY + CD / 2 + 0.012, z), M['wood_d']))

# gable ends + roof
WALL_TOP = DECK + CH
RIDGE_Z = WALL_TOP + 2.25
SPAN = CD / 2 + 0.85
RISE = 2.25
SLOPE = math.hypot(SPAN, RISE)
ANG = math.atan2(RISE, SPAN)
for sx in (-1, 1):
    gable = prism(f'Gable{sx}', [(-CD / 2 - 0.05, 0), (CD / 2 + 0.05, 0), (0, RISE)], 'yz', 0.22, M['wood'])
    gable.location = (sx * (CW / 2 - 0.11), CY, WALL_TOP)
    add_static(gable)
    add_static(add_box(f'GableBeamV{sx}', (0.14, 0.14, RISE * 0.9), (sx * (CW / 2 + 0.02), CY, WALL_TOP + RISE * 0.45), M['wood_l'], bevel=0.025))
    add_static(add_box(f'GableBeamH{sx}', (0.14, CD * 0.72, 0.14), (sx * (CW / 2 + 0.02), CY, WALL_TOP + RISE * 0.42), M['wood_l'], bevel=0.025))
for s in (1, -1):
    add_static(add_box(f'RoofSlab{s}', (CW + 1.5, SLOPE + 0.2, 0.18), (0, CY + s * SPAN / 2, (RIDGE_Z + WALL_TOP) / 2), M['roof'], rot=(s * ANG, 0, 0), bevel=0.04))
    # shingle courses
    for k in range(4):
        f = (k + 0.7) / 4.6
        yy = CY + s * (SPAN * (1 - f) + 0.12)
        zz = WALL_TOP + RISE * f + 0.11
        add_static(add_box(f'RoofCourse{s}{k}', (CW + 1.62, 0.09, 0.055), (0, yy, zz), M['roof_t'], rot=(s * ANG, 0, 0), bevel=0.015))
    add_static(add_box(f'EaveFascia{s}', (CW + 1.62, 0.16, 0.24), (0, CY + s * (SPAN + 0.05), WALL_TOP - 0.1), M['wood_l'], bevel=0.03))
add_static(add_cyl('RidgeBeam', 0.15, 0.15, CW + 1.8, (0, CY, RIDGE_Z + 0.12), M['wood_d'], 'x', 10, bevel=0.03))

# cupola + weather vane
add_static(add_box('CupolaBase', (1.35, 1.15, 0.82), (0, CY, RIDGE_Z + 0.55), M['wood'], bevel=0.05))
for sx in (-1, 1):
    add_static(add_box(f'CupolaLouver{sx}', (0.05, 0.72, 0.48), (sx * 0.7, CY, RIDGE_Z + 0.55), M['wood_d'], bevel=0.02))
    for k in range(3):
        add_static(add_box(f'CupolaLouverBar{sx}{k}', (0.05, 0.66, 0.045), (sx * 0.735, CY, RIDGE_Z + 0.38 + k * 0.16), M['wood_l']))
add_static(add_box('CupolaWinF', (0.78, 0.05, 0.42), (0, CY - 0.6, RIDGE_Z + 0.55), M['win'], bevel=0.03))
add_static(add_box('CupolaWinB', (0.78, 0.05, 0.42), (0, CY + 0.6, RIDGE_Z + 0.55), M['win'], bevel=0.03))
add_static(add_box('CupolaCap', (1.75, 1.5, 0.14), (0, CY, RIDGE_Z + 1.0), M['roof_t'], bevel=0.04))
add_static(add_cone('CupolaRoof', 1.25, 0.8, (0, CY, RIDGE_Z + 1.44), M['roof'], 4, rot=(0, 0, math.pi / 4)))
add_static(add_cyl('VaneRod', 0.035, 0.035, 1.35, (0, CY, RIDGE_Z + 2.25), M['metal'], 'z', 8))
add_static(add_box('VaneArrow', (0.95, 0.05, 0.05), (0.15, CY, RIDGE_Z + 2.7), M['brass'], bevel=0.015))
add_static(add_cone('VaneHead', 0.12, 0.3, (0.65, CY, RIDGE_Z + 2.7), M['brass'], 8, rot=(0, math.pi / 2, 0)))
add_static(add_box('VaneTail', (0.06, 0.34, 0.22), (-0.36, CY, RIDGE_Z + 2.7), M['brass'], rot=(0, 0.5, 0), bevel=0.015))
add_static(add_torus('VaneCoil', 0.2, 0.035, (0, CY, RIDGE_Z + 2.16), M['brass'], (0, 0, 0), 16, 6))
add_static(add_sphere('VaneBall', 0.11, (0, CY, RIDGE_Z + 2.95), M['brass'], segments=12, rings=8))

# stovepipe chimney
add_static(add_cyl('StovePipe', 0.2, 0.2, 2.9, (1.75, CY + 1.4, RIDGE_Z + 1.15), M['metal'], 'z', 12, bevel=0.02))
add_static(add_cyl('StovePipeBand', 0.24, 0.24, 0.12, (1.75, CY + 1.4, RIDGE_Z + 1.85), M['brass'], 'z', 12))
add_static(add_cone('StoveRainCap', 0.44, 0.28, (1.75, CY + 1.4, RIDGE_Z + 2.72), M['metal'], 12))
add_static(add_cyl('StoveCapPost', 0.045, 0.045, 0.26, (1.75, CY + 1.4, RIDGE_Z + 2.55), M['metal'], 'z', 8))

# ---------------- windows & door helper ----------------
def add_window(center, rot_z, width=1.22, height=1.28, shutters=True, box=True):
    from mathutils import Matrix
    cx, cy, cz = center
    # frame built facing -Y (front of cabin) in local coords, then rotated about Z
    frame = []

    def fb(name, size, loc, mat, bevel=0.0):
        o = add_box(name, size, loc, mat, bevel=bevel)
        frame.append(o)
        return o

    fb('WinGlass', (width - 0.18, 0.06, height - 0.18), (0, -0.02, 0), M['win'])
    fb('WinTop', (width + 0.24, 0.16, 0.14), (0, -0.06, height / 2 + 0.05), M['wood_l'], 0.025)
    fb('WinBottom', (width + 0.34, 0.22, 0.16), (0, -0.1, -height / 2 - 0.06), M['wood_l'], 0.025)
    fb('WinLeft', (0.14, 0.16, height + 0.16), (-width / 2 - 0.02, -0.06, 0), M['wood_l'], 0.025)
    fb('WinRight', (0.14, 0.16, height + 0.16), (width / 2 + 0.02, -0.06, 0), M['wood_l'], 0.025)
    fb('WinMullionV', (0.055, 0.1, height - 0.18), (0, -0.07, 0), M['wood_d'])
    fb('WinMullionH', (width - 0.18, 0.1, 0.055), (0, -0.07, 0), M['wood_d'])
    if shutters:
        for sx in (-1, 1):
            fb(f'Shutter{sx}', (width * 0.43, 0.07, height + 0.05), (sx * (width / 2 + 0.02 + width * 0.215), -0.04, 0), M['shutter'], 0.025)
            for k in range(4):
                fb(f'ShutterSlat{sx}{k}', (width * 0.35, 0.035, 0.045), (sx * (width / 2 + 0.02 + width * 0.215), -0.085, -height * 0.32 + k * height * 0.21), M['wood_d'])
    if box:
        fb('FlowerBox', (width + 0.12, 0.3, 0.26), (0, -0.3, -height / 2 - 0.3), M['wood_d'], 0.03)
        for k in range(5):
            bx = -width / 2 + 0.1 + k * (width - 0.2) / 4
            fb(f'FlowerLeaf{k}', (0.24, 0.22, 0.18), (bx, -0.32, -height / 2 - 0.11), M['leaf'])
            fb(f'FlowerBloom{k}', (0.12, 0.12, 0.12), (bx, -0.36, -height / 2 + 0.02), M['flower'] if k % 2 else M['cream'])
    for o in frame:
        local = o.location.copy()
        o.location = (0, 0, 0)
        o.data.transform(Matrix.Translation((local.x, local.y, local.z)))
        o.data.transform(Matrix.Rotation(rot_z, 4, 'Z'))
        o.data.transform(Matrix.Translation((cx, cy, cz)))
        add_static(o)

FRONT_Y = CY - CD / 2
# front wall faces -Y, rot_z=0
add_window((-1.95, FRONT_Y - 0.02, DECK + 1.55), 0)
add_window((1.95, FRONT_Y - 0.02, DECK + 1.55), 0)
# side windows (wall planes at x = ±CW/2, facing ±X)
add_window((CW / 2 + 0.02, CY - 0.55, DECK + 1.55), math.pi / 2, 1.05, 1.15, False, False)
add_window((-CW / 2 - 0.02, CY - 0.55, DECK + 1.55), -math.pi / 2, 1.05, 1.15, False, False)
# rear small window
add_window((0, CY + CD / 2 + 0.02, DECK + 1.6), math.pi, 1.15, 1.1, False, False)

# front door
door_y = FRONT_Y - 0.03
add_static(add_box('DoorSlab', (1.04, 0.09, 2.08), (0, door_y, DECK + 1.06), M['wood_d'], bevel=0.035))
add_static(add_box('DoorFrameTop', (1.34, 0.16, 0.16), (0, door_y - 0.03, DECK + 2.16), M['wood_l'], bevel=0.03))
for sx in (-1, 1):
    add_static(add_box(f'DoorJamb{sx}', (0.16, 0.16, 2.24), (sx * 0.62, door_y - 0.03, DECK + 1.08), M['wood_l'], bevel=0.03))
    add_static(add_box(f'DoorPanel{sx}', (0.36, 0.04, 0.66), (sx * 0.22, door_y - 0.065, DECK + 0.55), M['wood'], bevel=0.02))
    add_static(add_box(f'DoorPanelTop{sx}', (0.36, 0.04, 0.44), (sx * 0.22, door_y - 0.065, DECK + 1.64), M['wood'], bevel=0.02))
add_static(add_box('DoorGlass', (0.42, 0.035, 0.42), (0, door_y - 0.07, DECK + 1.72), M['win'], bevel=0.025))
add_static(add_sphere('DoorKnob', 0.055, (0.38, door_y - 0.12, DECK + 1.05), M['brass'], segments=12, rings=8))

# ---------------- porch canopy + lantern + string bulbs ----------------
CANOPY_Z = DECK + CH - 0.05
add_static(add_box('PorchCanopy', (3.1, 1.95, 0.13), (0, FRONT_Y - 0.85, CANOPY_Z + 0.24), M['roof_t'], rot=(math.radians(-14), 0, 0), bevel=0.035))
for sx in (-1, 1):
    add_static(add_cyl(f'PorchPost{sx}', 0.09, 0.11, 2.35, (sx * 1.38, FRONT_Y - 1.7, DECK + 1.175), M['wood_l'], 'z', 8, bevel=0.02))
    add_static(add_box(f'PorchBracket{sx}', (0.09, 0.75, 0.1), (sx * 0.78, FRONT_Y - 0.35, CANOPY_Z - 0.02), M['wood_d'], rot=(math.radians(28), 0, 0), bevel=0.02))
    add_static(add_box(f'PorchRailSide{sx}', (0.08, 0.85, 0.08), (sx * 1.38, FRONT_Y - 1.25, DECK + 2.27), M['wood_d']))
# hanging lantern under canopy
add_static(add_cyl('LanternChain', 0.018, 0.018, 0.42, (0, FRONT_Y - 0.82, CANOPY_Z - 0.2), M['metal'], 'z', 6))
add_static(add_box('LanternCage', (0.3, 0.3, 0.42), (0, FRONT_Y - 0.82, CANOPY_Z - 0.58), M['metal'], bevel=0.03))
add_static(add_box('LanternGlow', (0.22, 0.22, 0.32), (0, FRONT_Y - 0.82, CANOPY_Z - 0.58), M['bulb'], bevel=0.04))
add_static(add_cone('LanternCap', 0.26, 0.18, (0, FRONT_Y - 0.82, CANOPY_Z - 0.3), M['metal'], 4, rot=(0, 0, math.pi / 4)))

# string of warm bulbs across porch edge
bulb_count = 9
for i in range(bulb_count):
    t = i / (bulb_count - 1)
    bx = -4.55 + t * 9.1
    bz = DECK + CH - 0.42 - math.sin(t * math.pi) * 0.18
    by = FRONT_Y - 0.35
    add_static(add_sphere(f'Bulb{i}', 0.075, (bx, by, bz), M['bulb'], segments=10, rings=8))
    add_static(add_cyl(f'BulbSocket{i}', 0.05, 0.065, 0.12, (bx, by, bz + 0.11), M['metal'], 'z', 8))
    add_static(add_box(f'BulbCable{i}', (0.92, 0.024, 0.024), (bx, by, bz + 0.2), M['metal']))

# ---------------- front porch railing, steps ----------------
DECK_TOP = 1.64
# steps descending toward -Y
for i in range(4):
    sy = FRONT_Y - 0.9 - i * 0.48
    sz = DECK_TOP - 0.34 * (i + 1)
    add_static(add_box(f'Step{i}', (1.9, 0.46, 0.1), (0, sy, sz), M['wood'] if i % 2 else M['wood_l'], bevel=0.02))
    add_static(add_box(f'StepRiser{i}', (1.9, 0.08, 0.26), (0, sy + 0.22, sz - 0.2), M['wood_d']))
    for sx in (-1, 1):
        add_static(add_box(f'StepStr{sx}{i}', (0.12, 0.56, 0.58), (sx * 0.98, sy + 0.06, sz - 0.26), M['wood_d'], rot=(math.radians(-32), 0, 0), bevel=0.02))
for sx in (-1, 1):
    add_static(add_cyl(f'StepRailPost{sx}', 0.07, 0.085, 1.0, (sx * 0.98, FRONT_Y - 0.25, DECK_TOP + 0.5), M['wood_l'], 'z', 8))
    add_static(add_cyl(f'StepRailPostLow{sx}', 0.07, 0.085, 1.6, (sx * 0.98, FRONT_Y - 2.3, 0.85), M['wood_d'], 'z', 8))
    add_static(add_box(f'StepHandrail{sx}', (0.075, 2.65, 0.08), (sx * 0.98, FRONT_Y - 1.2, DECK_TOP + 0.24), M['wood_l'], rot=(math.radians(-24), 0, 0), bevel=0.02))

# guard rail along front left & right of stairs
for sx in (-1, 1):
    x0 = sx * 1.22
    x1 = sx * 4.82
    add_static(add_box(f'FrontRail{sx}', (abs(x1 - x0), 0.085, 0.085), ((x0 + x1) / 2, FRONT_Y + 0.08, DECK_TOP + 0.92), M['wood_l'], bevel=0.02))
    add_static(add_box(f'FrontMidRail{sx}', (abs(x1 - x0), 0.065, 0.065), ((x0 + x1) / 2, FRONT_Y + 0.08, DECK_TOP + 0.5), M['wood_d'], bevel=0.018))
    for k in range(5):
        px = x0 + sx * 0.12 + sx * k * (abs(x1 - x0) - 0.24) / 4
        add_static(add_box(f'FrontBaluster{sx}{k}', (0.07, 0.07, 0.9), (px, FRONT_Y + 0.08, DECK_TOP + 0.47), M['wood'], bevel=0.015))
# side porch railings
for sx in (-1, 1):
    px = sx * 4.86
    add_static(add_box(f'SideRail{sx}', (0.08, 3.2, 0.085), (px, -2.7, DECK_TOP + 0.92), M['wood_l'], bevel=0.02))
    add_static(add_box(f'SideMidRail{sx}', (0.065, 3.2, 0.065), (px, -2.7, DECK_TOP + 0.5), M['wood_d'], bevel=0.018))
    for k in range(4):
        py = -4.25 + k * 1.02
        add_static(add_box(f'SideBaluster{sx}{k}', (0.07, 0.07, 0.9), (px, py, DECK_TOP + 0.47), M['wood'], bevel=0.015))

# front corner lantern posts flanking steps
for sx in (-1, 1):
    px, py = sx * 1.5, FRONT_Y - 0.08
    add_static(add_box(f'PorchLampPost{sx}', (0.11, 0.11, 1.64), (px, py, DECK_TOP + 0.82), M['wood_l'], bevel=0.02))
    add_static(add_box(f'PorchLampHead{sx}', (0.3, 0.3, 0.36), (px, py, DECK_TOP + 1.8), M['metal'], bevel=0.035))
    add_static(add_box(f'PorchLampGlow{sx}', (0.2, 0.2, 0.24), (px, py, DECK_TOP + 1.8), M['bulb'], bevel=0.03))
    add_static(add_cone(f'PorchLampCap{sx}', 0.26, 0.2, (px, py, DECK_TOP + 2.08), M['metal'], 4, rot=(0, 0, math.pi / 4)))

# ---------------- porch props ----------------
# bench against left front wall
add_static(add_box('BenchSeat', (1.5, 0.46, 0.09), (-2.1, FRONT_Y - 0.45, DECK_TOP + 0.5), M['wood_l'], bevel=0.025))
add_static(add_box('BenchBack', (1.5, 0.08, 0.55), (-2.1, FRONT_Y - 0.2, DECK_TOP + 0.94), M['wood'], rot=(math.radians(-12), 0, 0), bevel=0.025))
for sx in (-1, 1):
    add_static(add_box(f'BenchLeg{sx}', (0.1, 0.42, 0.5), (-2.1 + sx * 0.62, FRONT_Y - 0.45, DECK_TOP + 0.25), M['wood_d'], bevel=0.02))

# crates & barrel on the right porch
add_static(add_box('CrateA', (0.78, 0.7, 0.62), (3.35, FRONT_Y - 0.5, DECK_TOP + 0.35), M['wood_l'], rot=(0, 0, 0.12), bevel=0.035))
add_static(add_box('CrateB', (0.6, 0.56, 0.5), (3.3, FRONT_Y - 0.48, DECK_TOP + 0.93), M['wood_d'], rot=(0, 0, -0.2), bevel=0.035))
add_static(add_box('CrateC', (0.66, 0.6, 0.55), (4.15, FRONT_Y - 1.0, DECK_TOP + 0.32), M['wood'], rot=(0, 0, 0.35), bevel=0.035))
add_static(add_box('CrateCStrap', (0.7, 0.08, 0.06), (4.15, FRONT_Y - 1.0, DECK_TOP + 0.58), M['metal'], rot=(0, 0, 0.35)))
add_static(add_cyl('Barrel', 0.34, 0.38, 0.9, (2.35, FRONT_Y - 1.45, DECK_TOP + 0.45), M['wood_d'], 'z', 14, bevel=0.04))
for zz in (DECK_TOP + 0.24, DECK_TOP + 0.66):
    add_static(add_cyl('BarrelBand', 0.365, 0.365, 0.07, (2.35, FRONT_Y - 1.45, zz), M['metal'], 'z', 14))

# coiled rope, bucket, oars, life ring
add_static(add_torus('RopeCoilA', 0.34, 0.085, (-0.55, FRONT_Y - 1.45, DECK_TOP + 0.1), M['rope'], (0, 0, 0), 18, 7))
add_static(add_torus('RopeCoilB', 0.23, 0.075, (-0.55, FRONT_Y - 1.45, DECK_TOP + 0.23), M['rope'], (0, 0, 0), 16, 7))
add_static(add_cyl('Bucket', 0.24, 0.2, 0.42, (1.55, FRONT_Y - 0.7, DECK_TOP + 0.21), M['metal'], 'z', 14, bevel=0.02))
for k in range(2):
    sx = -1 - k * 0.22
    add_static(add_cyl(f'OarShaft{k}', 0.035, 0.04, 2.5, (sx * 5.35, -2.3 - k * 0.16, DECK_TOP + 1.2), M['wood_l'], 'z', 8))
    add_static(add_box(f'OarBlade{k}', (0.24, 0.055, 0.62), (-5.35 - k * 0.22, -2.32 - k * 0.16, DECK_TOP + 2.42), M['wood_l'], rot=(math.radians(-6), 0, 0), bevel=0.025))
# life ring hanging on wall right side
add_static(add_torus('LifeRing', 0.36, 0.1, (2.45, FRONT_Y - 0.14, DECK_TOP + 1.28), M['red'], (math.pi / 2, 0, 0), 20, 8))
for a in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
    add_static(add_box('LifeBand', (0.18, 0.055, 0.2), (2.45 + math.cos(a) * 0.36, FRONT_Y - 0.16, DECK_TOP + 1.28 + math.sin(a) * 0.36), M['cream'], rot=(0, -a, 0), bevel=0.015))

# fishing rod leaning + tackle bucket optional
add_static(add_cyl('Rod', 0.022, 0.032, 2.9, (-3.1, FRONT_Y - 0.95, DECK_TOP + 1.3), M['wood_d'], 'z', 6))

# ---------------- exterior stone chimney on left gable ----------------
add_static(add_box('Chimney', (0.75, 0.65, 3.2), (-CW / 2 - 0.38, CY + 0.6, DECK + 1.9), M['stone'], bevel=0.08, seg=2))
add_static(add_box('ChimneyCap', (0.95, 0.85, 0.16), (-CW / 2 - 0.38, CY + 0.6, DECK + 3.52), M['stone'], bevel=0.04))
add_static(add_cyl('ChimneyPot', 0.18, 0.2, 0.45, (-CW / 2 - 0.38, CY + 0.6, DECK + 3.8), M['metal'], 'z', 10))

# under-deck storage: spare planks + small barrels on a low float
add_static(add_box('SparePlankA', (6.8, 0.28, 0.1), (-0.4, -3.0, 1.12), M['wood_l'], rot=(0, 0.04, 0), bevel=0.02))
add_static(add_box('SparePlankB', (6.4, 0.24, 0.1), (0.2, -2.7, 1.02), M['wood'], rot=(0, -0.03, 0), bevel=0.02))

# watermark-level float / rowboat bumper line near steps
for sx in (-1, 1):
    add_static(add_cyl(f'WaterPost{sx}', 0.16, 0.2, 3.2, (sx * 1.45, FRONT_Y - 2.7, 0.6), M['wood_d'], 'z', 10, bevel=0.03))
    add_static(add_sphere(f'WaterPostCap{sx}', 0.22, (sx * 1.45, FRONT_Y - 2.7, 2.2), M['wood_l'], segments=12, rings=8))

# join static meshes
obj = join_objects('BoathouseBody', static)
print('Boathouse parts:', len(obj.data.polygons), 'tris-ish')
export_glb(OUT)
