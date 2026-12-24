"""Neon Rain Avenue for the City scene: a square with a moon-shaped lamp over its fountain, a wet
avenue lined with shops, a lantern alley, an elevated monorail station, a roof terrace and the sky
deck of an art-deco tower with an airship alongside, at night in a light rain.

    node scripts/blender/export_sky.mjs city        (once, needs the dev server)
    blender -b --factory-startup -P scripts/blender/build_city_world.py -- [--fast 8] [--views all --out DIR/]

Output: public/models/city/city-world.glb, two lightmaps (streets; upper floors) and city-env.webp,
a panorama for reflections. North is -z. Streets and shop floors all lie at y = 0, so one mirror
plane serves every puddle.
"""
import os
_here = os.path.dirname(os.path.abspath(__file__)) + '/'
for _k in ('kit_mesh.py', 'kit_bake.py', 'kit_props.py', 'kit_hard.py'): exec(open(_here + _k).read())
B = Bake('city', 'city-sky.f32', 2.0)
C_ = lambda *h: [srgb(q) for q in h]
IVORY, PEARL, GRAPH, SLATE, COPPER, TEAK, CREAM, NAVY, RUST, TEAL, OCHRE = C_('#e9e4d8', '#b9b8b4', '#23262c', '#4d535d', '#a8643a', '#7a4c2c', '#e8dcc0', '#1f2f50', '#a8402a', '#2a6b69', '#c9942c')
PINK, CYAN, AMBER, RED, LIME, VIOLET, WHITE, BLUE = C_('#ff4fa0', '#4fe4ff', '#ffb45a', '#ff4630', '#8dff7a', '#a77bff', '#fff1dc', '#4f86ff')
FL, G0 = 3.4, 4.2                                   # storey height, height of the ground floor
SOLID, RECTS, SHOPS, FOOT, STEAM = [], [], [], [], []       # obstacles, shop floors, footprints, sources of steam
g = np.random.default_rng(7)


# ---------- frames, light, signs ----------
def FF(face, plane, mid=0.0, y=0.0):
    """frame on a wall seen from outside: a to the right, b up, c outward"""
    n = {'+x': (1, 0, 0), '-x': (-1, 0, 0), '+z': (0, 0, 1), '-z': (0, 0, -1)}[face]; o = (plane, y, mid) if face[1] == 'x' else (mid, y, plane); return Frame(o, np.cross((0, 1, 0), n), (0, 1, 0), n)
def W1(F, a, b=0.0, c=0.0): return tuple(float(q) for q in F(np.array([[a, b, c]], float))[0])
def glow(F, c, s, tint=WHITE, r=0.0): box(D['Glow'], F, c, s, tint, r)
def neon(F, pts, tint, r=.017, seg=6): tube(D['Neon'], F, pts, r, tint, seg)
def arc(cx, cy, r, a0, a1, n=20, z=.05, sy=1.0): return [(cx + math.cos(t) * r, cy + math.sin(t) * r * sy, z) for t in np.radians(np.linspace(a0, a1, n))]
def lamp(F, a, b, c, w, col=(1, .74, .44)): LAMPS.append((W1(F, a, b, c), w, col))
SV = ['노래방', '만화방', '당구장', '약국', '치과', '재즈', '칵테일', '영화관', '국수', '사진관', '호텔 루나', '우산', '피아노', '심야식당', '수선집', '전화']
SH = ['달빛라멘', '밤의 서점', '푸른밤 레코드', '꽃집 봄비', '커피 정류장', '별 편의점 24', '은하 오락실', '극장 은하수', '구름 목욕탕', '달빛광장역', '포장마차', '고양이 바', '빨래방 거품', '호텔 루나 ', '별빛 골목', 'SKY SPIRE']
HUE = {'노래방': PINK, '만화방': CYAN, '당구장': LIME, '약국': LIME, '치과': CYAN, '재즈': VIOLET, '칵테일': PINK, '영화관': RED, '국수': AMBER, '사진관': WHITE, '호텔 루나': VIOLET, '우산': BLUE, '피아노': WHITE, '심야식당': AMBER, '수선집': CYAN, '전화': RED,
       '달빛라멘': AMBER, '밤의 서점': WHITE, '푸른밤 레코드': BLUE, '꽃집 봄비': PINK, '커피 정류장': AMBER, '별 편의점 24': CYAN, '은하 오락실': PINK, '극장 은하수': RED, '구름 목욕탕': CYAN, '달빛광장역': WHITE, '포장마차': AMBER, '고양이 바': PINK, '빨래방 거품': CYAN, '호텔 루나 ': VIOLET, '별빛 골목': LIME, 'SKY SPIRE': AMBER}
def signh(F, name, w, b, c=.12, a=0.0, watts=22):
    """lit fascia sign, four times as wide as high; b = height of its foot"""
    h = w / 4; i = SH.index(name); u, v = (i % 2) / 2, 1 - (i // 2) / 8; box(D['Metal'], F, (a, b + h / 2, c - .06), (w + .10, h + .10, .12), GRAPH, .015)
    quad(D['SignH'], F, [(a - w / 2, b, c + .005), (a + w / 2, b, c + .005), (a + w / 2, b + h, c + .005), (a - w / 2, b + h, c + .005)], HUE[name], [(u, v - .125), (u + .5, v - .125), (u + .5, v), (u, v)]); lamp(F, a, b + h / 2, c + .8, watts, HUE[name])
def signv(F, name, h, b, out=.16, side=False, watts=18):
    """blade sign standing out from the wall (side = flat on the wall)"""
    w = h / 4; i = SV.index(name); u, v = (i % 8) / 8, 1 - (i // 8) / 2; q = [(u, v - .5), (u + .125, v - .5), (u + .125, v), (u, v)]
    if side: G = [F.at(0, b, .10)]; box(D['Metal'], F, (0, b + h / 2, .04), (w + .12, h + .12, .10), GRAPH, .02)
    else:
        P = F.at(0, b, out + w / 2); G = [P.at(0, 0, 0, ry=PI / 2).at(0, 0, .085), P.at(0, 0, 0, ry=-PI / 2).at(0, 0, .085)]; box(D['Metal'], P, (0, h / 2, 0), (.15, h + .12, w + .10), GRAPH, .02); [box(D['Metal'], F, (0, b + h * t, out / 2), (.05, .05, out), GRAPH) for t in (.12, .88)]
    for K in G: quad(D['SignV'], K, [(-w / 2, 0, 0), (w / 2, 0, 0), (w / 2, h, 0), (-w / 2, h, 0)], HUE[name], q); lamp(K, 0, h / 2, .9, watts, HUE[name])


# ---------- walls ----------
def wall(buf, F, a0, a1, b0, b1, tint, step=1.7, c=0.0): plate(D[buf], F, (a0, b0, c), (a1 - a0, 0, 0), (0, b1 - b0, 0), tint, step)
def opening(buf, F, a0, a1, b0, b1, w0, w1, h0, h1, tint, depth=.16, reveal=None):
    """wall panel a0..a1 x b0..b1 with a window hole w0..w1 x h0..h1"""
    O = [(a0, b0), (a1, b0), (a1, b1), (a0, b1)]; I = [(w0, h0), (w1, h0), (w1, h1), (w0, h1)]; V = [(*p, 0) for p in O] + [(*p, 0) for p in I]; Fc = [[i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i] for i in range(4)]; D[buf].add(F(np.array(V, float)), Fc, [[V[k][:2] for k in f] for f in Fc], tint)
    V = [(*p, 0) for p in I] + [(*p, -depth) for p in I]; Fc = [[i, (i + 1) % 4, 4 + (i + 1) % 4, 4 + i] for i in range(4)]; D[buf].add(F(np.array(V, float)), Fc, [[(V[k][0] + V[k][1], V[k][2]) for k in f] for f in Fc], reveal or shade(tint, .8))
def room(F, w0, w1, h0, h1, c=-.12, seed=None): quad(D['Room'], F, [(w0, h0, c), (w1, h0, c), (w1, h1, c), (w0, h1, c)], (rnd.random() if seed is None else seed, (w1 - w0) / 8, (h1 - h0) / 8))
STY = {     # bay width, window width, sill, window height, mullions across, up
    'punch': (3.2, 1.55, .85, 1.75, 2, 1), 'grid': (2.7, 2.15, .55, 2.35, 2, 2), 'ribbon': (3.0, 2.86, .80, 1.95, 2, 1), 'tall': (2.4, 1.25, .30, 2.70, 2, 3), 'bal': (3.6, 2.5, .12, 2.35, 3, 1)}
def ac(F, a, b): box(D['Paint'], F, (a, b + .28, .24), (.82, .56, .32), vary(PEARL, .12), .03); lathe(D['Metal'], frame_along(F, (a - .12, b + .28, .405), (0, 0, 1)), [(.21, 0), (.21, .012), (.02, .02)], GRAPH, 12, close_bottom=False); [box(D['Metal'], F, (a + s * .3, b - .02, .22), (.04, .05, .42), GRAPH) for s in (-1, 1)]; tube(D['Metal'], F, [(a + .40, b + .1, .15), (a + .52, b + .05, .05), (a + .52, b - .9, .04)], .022, PEARL, 6)
def balcony(F, a, b, w, tint):
    box(D['Concrete'], F, (a, b + .02, .60), (w, .14, 1.2), tint, .02); box(D['Metal'], F, (a, b + 1.06, 1.17), (w, .05, .06), GRAPH, .01); [box(D['Metal'], F, (a + s * w / 2, b + 1.06, .6), (.05, .05, 1.2), GRAPH) for s in (-1, 1)]
    for i in range(int(w / .16)): facets(D['Metal'], F, (a - w / 2 + .08 + i * .16, b + .56, 1.17), (.018, .95, .018), GRAPH, 'lrf')
    q = rnd.random()
    if q < .4: tube(D['Metal'], F, [(a - w / 2, b + 1.9, .9), (a + w / 2, b + 1.9, .9)], .008, PEARL, 5); [box(D['Cloth'], F.at(a - w / 2 + .35 + i * .5, b + 1.55, .9, ry=rnd.uniform(-.1, .1)), (0, 0, 0), (.38, .62, .02), vary(rnd.choice([CREAM, NAVY, RUST, TEAL, IVORY]), .2), .005) for i in range(int(w / .5) - 1) if rnd.random() < .75]
    elif q < .8: [(lathe(D['Ceramic'], F, [(.09, b + .09), (.13, b + .30), (.12, b + .30)], COPPER, 10, (x, 0, .95)), B.anchors.append(('pot', W1(F, x, b + .28, .95), .42, rnd.random() * 6))) for x in (a - w * .3, a + w * .05, a + w * .33)]
def facade(F, W, n, buf, tint, style, trim, y0=G0, extras=True):
    """n storeys of windows on a face W wide, centred on F"""
    bay, ww, sill, wh, mu, mv = STY[style]; nb = max(1, round(W / bay)); bw = W / nb; ww = min(ww * bw / bay, bw - .14)
    for k in range(n):
        y = y0 + k * FL
        for i in range(nb):
            a = -W / 2 + (i + .5) * bw; w0, w1, h0, h1 = a - ww / 2, a + ww / 2, y + sill, y + sill + wh; opening(buf, F, a - bw / 2, a + bw / 2, y, y + FL, w0, w1, h0, h1, vary(tint, .05)); room(F, w0, w1, h0, h1)
            for j in range(1, mu): facets(D['Metal'], F, (w0 + ww * j / mu, (h0 + h1) / 2, -.09), (.05, wh, .05), trim, 'lrf')
            for j in range(1, mv): facets(D['Metal'], F, (a, h0 + wh * (.62 if mv == 2 else j / mv), -.09), (ww, .045, .05), trim, 'duf')
            for s in (0, 1): facets(D['Metal'], F, (w0 + s * ww, (h0 + h1) / 2, -.07), (.07, wh, .07), trim, 'lf' if s else 'rf'); facets(D['Metal'], F, (a, h0 + s * wh, -.07), (ww, .07, .07), trim, 'df' if s else 'uf')
            if style in ('punch', 'tall'): facets(D['Concrete'], F, (a, h0 - .05, .05), (ww + .24, .10, .20), shade(tint, 1.35))
            if not extras: continue
            if style == 'bal' and (i + k) % 2 == 0: balcony(F, a, y, bw - .3, shade(tint, 1.1))
            elif style in ('punch', 'grid') and rnd.random() < .22: ac(F, a + rnd.uniform(-.2, .2), y + .12)
        if style in ('ribbon', 'grid'): box(D['Concrete'], F, (0, y + .02, .05), (W, .16, .12), shade(tint, 1.25), .01)
def roof(x0, x1, z0, z1, H, tint, props=True, buf='Concrete'):
    plate(D[buf], WORLD, (x0, H - .25, z1), (x1 - x0, 0, 0), (0, 0, z0 - z1), shade(GRAPH, 1.6), 3.0); cx, cz, w, d = (x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, z1 - z0
    for c, s in (((cx, H + .15, z0 + .15), (w, .9, .3)), ((cx, H + .15, z1 - .15), (w, .9, .3)), ((x0 + .15, H + .15, cz), (.3, .9, d - .6)), ((x1 - .15, H + .15, cz), (.3, .9, d - .6))): box(D[buf], WORLD, c, s, tint, .02); box(D['Metal'], WORLD, (c[0], H + .63, c[2]), (s[0] + .08, .06, s[2] + .08), GRAPH)
    if not props: return
    for i in range(int(w * d / 60) + 1): x, z = rnd.uniform(x0 + 1.6, x1 - 1.6), rnd.uniform(z0 + 1.6, z1 - 1.6); s = rnd.uniform(.8, 1.5); box(D['Paint'], WORLD, (x, H + .35 + s * .3, z), (s * 1.3, s * .7, s), vary(PEARL, .25), .04); lathe(D['Metal'], WORLD, [(s * .36, H + .36 + s * .65), (s * .36, H + .44 + s * .65), (.04, H + .46 + s * .65)], GRAPH, 14, (x, 0, z))
    if w > 8 and d > 8:
        x, z = x0 + w * .72, z0 + d * .66; box(D[buf], WORLD, (x, H + 1.2, z), (2.8, 2.9, 2.6), shade(tint, .9), .03); glow(WORLD, (x - 1.42, H + 1.9, z), (.05, .16, .30), AMBER); T = Frame((x0 + w * .26, H, z0 + d * .40))
        [tube(D['Metal'], T, [(sx * .8, -.2, sz * .8), (sx * .75, 1.8, sz * .75)], .05, GRAPH, 6) for sx in (-1, 1) for sz in (-1, 1)]; lathe(D['Wood'], T, [(1.05, 1.8), (1.10, 1.85), (1.10, 3.7), (1.06, 3.75)], TEAK, 20); lathe(D['Metal'], T, [(1.18, 3.72), (.05, 4.4)], SLATE, 20); [lathe(D['Metal'], T, [(1.105, y - .03), (1.13, y), (1.105, y + .03)], GRAPH, 20, close_bottom=False, close_top=False) for y in (2.1, 2.75, 3.4)]
        tube(D['Metal'], WORLD, [(x, H + 2.6, z), (x, H + 6.8, z)], [.05, .02], SLATE, 6); [tube(D['Metal'], WORLD, [(x - .7 + j * .15, H + 4.2 + j * .8, z), (x + .7 - j * .15, H + 4.2 + j * .8, z)], .014, SLATE, 5) for j in range(3)]; ball(D['Glow'], WORLD, (x, H + 6.9, z), .10, RED, 8, 6)
def building(x0, x1, z0, z1, n, buf, tint, style, trim, wins='nsew', props=True, base='Concrete', roofed=True):
    """body of a building; the ground floor of its street faces is built by shop() and blank()"""
    H = G0 + n * FL; FOOT.append((x0, x1, z0, z1)); cx, cz = (x0 + x1) / 2, (z0 + z1) / 2
    for key, face, plane, mid, W in (('n', '-z', z0, cx, x1 - x0), ('s', '+z', z1, cx, x1 - x0), ('e', '+x', x1, cz, z1 - z0), ('w', '-x', x0, cz, z1 - z0)):
        F = FF(face, plane, mid)
        if key in wins: facade(F, W, n, buf, tint, style, trim)
        elif key.upper() in wins: facade(F, W, n, buf, tint, 'punch', trim, extras=True)
        else: wall(buf, F, -W / 2, W / 2, G0, H, tint, 3.0)
        box(D[base], F, (0, G0 - .02, .10), (W + .2, .30, .24), shade(tint, 1.2), .02); box(D[base], F, (0, H + .05, .12), (W + .3, .40, .30), shade(tint, 1.2), .03)
        for s in (-1, 1): box(D[buf], F, (s * (W / 2 - .15), (G0 + H) / 2, .04), (.34, H - G0, .12), shade(tint, .9), .02)
    if roofed: roof(x0, x1, z0, z1, H, tint, props)
    return H
def blank(F, a0, a1, buf, tint, door=None, H=G0 - .15):
    wall(buf, F, a0, a1, 0, H, tint, .9); box(D['Stone'], F, ((a0 + a1) / 2, .22, .03), (a1 - a0, .44, .10), shade(PEARL, .5), .015)
    if door is not None: box(D['Metal'], F, (door, 1.08, .03), (1.06, 2.16, .08), SLATE, .01); box(D['Paint'], F, (door, 1.06, .05), (.92, 2.04, .07), vary(rnd.choice([TEAL, RUST, NAVY, SLATE]), .1), .015); ball(D['Metal'], F, (door + .34, 1.0, .12), .035, COPPER, 8, 6); glow(F, (door, 2.45, .16), (.26, .12, .14), AMBER, .02); lamp(F, door, 2.3, .5, 7)
def shutter(F, a, w=2.8, tint=SLATE, k=0):
    """closed shop: roller shutter under a lamp on a bent arm, a poster or a letter box beside it"""
    wall('Metal', F, a - w / 2, a + w / 2, .06, 2.75, shade(tint, .7), .9, .06); [facets(D['Metal'], F, (a, y, .075), (w, .085, .03), tint, 'duf') for y in np.arange(.14, 2.72, .125)]
    [box(D['Metal'], F, (a + sg * (w / 2 + .05), 1.42, .09), (.12, 2.84, .18), GRAPH, .015) for sg in (-1, 1)]; box(D['Metal'], F, (a, 2.94, .16), (w + .3, .36, .34), GRAPH, .03); box(D['Metal'], F, (a, .10, .09), (w, .10, .05), PEARL, .01); box(D['Stone'], F, (a, .03, .16), (w + .3, .06, .34), shade(PEARL, .6), .01)
    tube(D['Metal'], F, [(a, 3.35, .04), (a, 3.75, .22), (a, 3.78, .62), (a, 3.52, .80)], .018, GRAPH, 6); lathe(D['Metal'], F, [(.02, 3.49), (.17, 3.33), (.18, 3.33), (.03, 3.52)], tint, 16, (a, 0, .80), close_bottom=False); ball(D['Glow'], F, (a, 3.38, .80), .06, AMBER, 10, 7); lamp(F, a, 3.15, 1.15, 135, (1, .72, .42))
    if k % 2: quad(D['Poster'], F, [(a + w / 2 + .32, 1.0, .03), (a + w / 2 + .98, 1.0, .03), (a + w / 2 + .98, 1.99, .03), (a + w / 2 + .32, 1.99, .03)], (.85, .85, .85), [(k % 4 / 4, 0), (k % 4 / 4 + .25, 0), (k % 4 / 4 + .25, 1), (k % 4 / 4, 1)])
    else: box(D['Paint'], F, (a + w / 2 + .5, 1.22, .10), (.36, .44, .18), RED, .03); box(D['Metal'], F, (a + w / 2 + .5, 1.32, .20), (.24, .03, .02), GRAPH)
def row(F, at, tints=(TEAL, RUST, SLATE, NAVY, OCHRE)): [shutter(F, a, 2.8, tints[i % len(tints)], i) for i, a in enumerate(at)]
log('kit')


# ---------- shops ----------
def shelf_row(F, a0, a1, b, c, d, kind):
    """goods along a shelf board"""
    a = a0 + .04
    while a < a1 - .08:
        if kind == 'books': w = rnd.uniform(.022, .055); h = rnd.uniform(.19, .29); facets(D['Cloth'], F.at(a + w / 2, b + h / 2, c, rz=rnd.choice((0, 0, 0, 0, .12))), (0, 0, 0), (w * .92, h, d * .7), vary(rnd.choice([RUST, NAVY, TEAL, CREAM, OCHRE, SLATE, srgb('#6b3b4a')]), .3), 'lruf'); a += w + (0 if rnd.random() < .93 else .14)
        elif kind == 'goods': w = rnd.uniform(.10, .22); h = rnd.uniform(.12, .27); t = vary(rnd.choice([PINK, CYAN, OCHRE, RED, LIME, WHITE, BLUE, VIOLET]), .2); n = rnd.randint(1, 3); [facets(D['Ceramic'], F, (a + w / 2 + j * w, b + h / 2, c), (w * .9, h, d * .75), t, 'lruf') for j in range(n)]; a += w * n + .03
        elif kind == 'bottles': r = rnd.uniform(.032, .042); h = rnd.uniform(.20, .30); t = vary(rnd.choice([srgb('#2f6b3a'), srgb('#8a5a20'), srgb('#7fb7c9'), srgb('#c23b4a'), OCHRE, IVORY]), .2); lathe(D['Paint'], F, [(r, b), (r, b + h * .6), (r * .4, b + h * .78), (r * .4, b + h)], t, 7, (a + r, 0, c), close_bottom=False); a += r * 2.3
def shelves(F, a0, a1, c, d, levels, kind, tint=TEAK, back=True, H=None):
    H = H or levels[-1] + .36; w = a1 - a0
    if back: box(D['Wood'], F, ((a0 + a1) / 2, H / 2, c - d / 2), (w, H, .03), shade(tint, .8))
    for a in np.linspace(a0, a1, max(2, int(w / 1.1) + 1)): box(D['Wood'], F, (a, H / 2, c), (.035, H, d), tint, .004)
    for b in levels: box(D['Wood'], F, ((a0 + a1) / 2, b, c), (w, .03, d), tint, .004); shelf_row(F, a0, a1, b + .016, c + d * .08, d, kind)
def cafe_table(F, r=.34, chairs=2):
    lathe(D['Wood'], F, [(r, .71), (r + .01, .725), (r, .74)], TEAK, 22); lathe(D['Metal'], F, [(.20, 0), (.20, .015), (.03, .04), (.025, .70), (.10, .71)], GRAPH, 14); [lathe(D['Ceramic'], F, [(.026, .745), (.04, .80), (.034, .80), (.02, .76)], rnd.choice([CREAM, TEAL, RUST]), 12, (x, 0, z)) for x, z in ((.12, .05), (-.10, -.10))]
    for i in range(chairs):
        G = F.at(0, 0, 0, ry=i * 2 * PI / chairs + .3).at(0, 0, r + .32); lathe(D['Wood'], G, [(.19, .43), (.20, .45), (.18, .465)], TEAK, 18); [tube(D['Metal'], G, [(x, 0, z), (x * .7, .43, z * .7)], .011, GRAPH, 6) for x in (-.18, .18) for z in (-.18, .18)]; tube(D['Metal'], G, [(-.16, .45, .15), (-.18, .84, .20), (0, .90, .22), (.18, .84, .20), (.16, .45, .15)], .012, GRAPH, 7)
def counter(F, a0, a1, c, h=1.02, d=.6, tint=TEAK, top=IVORY): box(D['Wood'], F, ((a0 + a1) / 2, h / 2, c), (a1 - a0, h, d - .06), tint, .01); box(D['Stone'], F, ((a0 + a1) / 2, h + .02, c), (a1 - a0 + .06, .05, d), top, .012)
def pendant(F, a, b, c, tint=GRAPH, w=22, col=(1, .74, .44)): tube(D['Metal'], F, [(a, 3.55, c), (a, b + .2, c)], .007, GRAPH, 5); lathe(D['Metal'], F, [(.01, b + .185), (.062, b + .135), (.162, b), (.17, b), (.07, b + .14), (.02, b + .20)], tint, 18, (a, 0, c), close_bottom=False); ball(D['Glow'], F, (a, b + .02, c), .05, AMBER, 10, 7); lamp(F, a, b - .12, c, w, col)
def lp(F, tint, s=.31):
    box(D['Paint'], F, (0, 0, 0), (s, s, .006), tint); lathe(D['Paint'], frame_along(F, (0, 0, .005), (0, 0, 1)), [(s * .36, 0), (s * .34, .002), (.01, .002)], vary(rnd.choice([CREAM, NAVY, RUST, OCHRE, PINK, CYAN]), .3), 18, close_bottom=False)
def inside(kind, F, W, d):
    """fittings of a shop W wide and d deep; F: front centre, c < 0 goes in; door on the right (a > 0)"""
    a0, a1 = -W / 2, W / 2; L = Frame(W1(F, a0 + .02, 0, -d / 2), -F.m[2], F.m[1], F.m[0]); R_ = Frame(W1(F, a1 - .02, 0, -d / 2), F.m[2], F.m[1], -F.m[0]); K = F.at(0, 0, -d + .02)     # left, right and back wall
    lv = [.12, .50, .88, 1.26, 1.64, 2.02]
    if kind == 'book':
        shelves(K, a0 + .1, a1 - .1, .17, .30, lv + [2.4], 'books'); shelves(L, -d / 2 + .1, d / 2 - .3, .17, .30, lv + [2.4], 'books'); shelves(R_, -d / 2 + .3, d / 2 - 1.5, .17, .30, lv, 'books'); T = F.at(-.5, 0, -d * .52); box(D['Wood'], T, (0, .72, 0), (2.0, .05, .9), TEAK, .01); [box(D['Wood'], T, (x, .35, z), (.06, .70, .06), TEAK) for x in (-.9, .9) for z in (-.38, .38)]
        for i in range(14): x, z = -.85 + (i % 7) * .28, (-.2, .2)[i // 7]; [box(D['Cloth'], T.at(x, .76 + j * .032, z, ry=rnd.uniform(-.1, .1)), (0, 0, 0), (.20, .03, .27), vary(rnd.choice([RUST, NAVY, TEAL, CREAM, OCHRE]), .3), .003) for j in range(rnd.randint(1, 7))]
        SOLID.append((*W1(F, -1.05, 0, -d * .52)[::2], .55)); SOLID.append((*W1(F, .05, 0, -d * .52)[::2], .55)); [pendant(F, x, 2.35, -d * .52, TEAL) for x in (-1.2, .2)]; [tube(D['Wood'], K, [(x, 0, .95), (x, 2.8, .36)], .025, TEAK, 7) for x in (.9, 1.3)]; [tube(D['Wood'], K, [(.9, y, .95 - y * .21), (1.3, y, .95 - y * .21)], .018, TEAK, 6) for y in np.arange(.3, 2.7, .3)]
    elif kind == 'record':
        for x in (-W * .24, W * .10):
            T = F.at(x, 0, -d * .55); box(D['Wood'], T, (0, .42, 0), (1.0, .84, 2.3), TEAK, .015); SOLID.extend([(*W1(T, 0, 0, z)[::2], .52) for z in (-.75, 0, .75)])
            for s in (-1, 1):
                for i in range(6): [box(D['Paint'], T.at(s * .24, .98, -1.0 + i * .38 + j * .05, rx=-.28), (0, 0, 0), (.32, .32, .012), vary(rnd.choice([PINK, CYAN, NAVY, OCHRE, RED, CREAM, VIOLET, GRAPH]), .35)) for j in range(6)]
        for i in range(int((d - 1.2) / .42)): [lp(L.at(-d / 2 + .5 + i * .42, 1.25 + j * .42, .03), vary(rnd.choice([NAVY, OCHRE, RED, CREAM, VIOLET, TEAL, PINK]), .3), .34) for j in range(4)]
        for i in range(int((W - 1) / .42)): [lp(K.at(a0 + .5 + i * .42, 1.7 + j * .42, .03), vary(rnd.choice([NAVY, OCHRE, RED, CREAM, VIOLET, TEAL, PINK]), .3), .34) for j in range(3)]
        counter(K, a0 + .3, a1 - .9, .75, 1.0, .6, NAVY); SOLID.extend([(*W1(K, x, 0, .7)[::2], .42) for x in np.arange(a0 + .5, a1 - .9, .6)]); T = K.at(-.4, 1.05, .75); box(D['Wood'], T, (0, .06, 0), (.46, .11, .36), TEAK, .01); lathe(D['Paint'], T, [(.15, .125), (.15, .135), (.01, .138)], GRAPH, 26, (-.04, 0, 0)); tube(D['Metal'], T, [(.17, .15, -.12), (.15, .17, .02), (.05, .15, .08)], .006, PEARL, 6)
        neon(K, arc(1.0, 2.9, .36, 0, 360, 34), PINK); neon(K, arc(1.0, 2.9, .12, 0, 360, 18), CYAN); neon(K, [(1.55, 3.12, .05), (1.75, 2.9, .05), (1.62, 2.55, .05), (1.42, 2.46, .05)], AMBER); lamp(K, 1.0, 2.8, .5, 26, (1, .35, .65))
    elif kind == 'flower':
        for i, (h, z) in enumerate(((.25, -1.0), (.55, -1.45), (.85, -1.9))): box(D['Wood'], F, (-W * .16, h - .03, z), (W * .55, .05, .42), TEAK, .008); [(lathe(D['Metal'], F, [(.10, h), (.13, h + .26), (.12, h + .26), (.09, h + .02)], rnd.choice([PEARL, TEAL, SLATE]), 14, (x, 0, z)), B.anchors.append(('bunch', W1(F, x, h + .20, z), rnd.uniform(.40, .56), rnd.random() * 6))) for x in np.arange(-W * .42, W * .10, .31)]; RECTS.append(sorted_rect(F, -W * .46, W * .13, -2.15, -.75))
        counter(K, a0 + .2, a1 - 1.0, .8, 1.0, .6, TEAL); [B.anchors.append(('bunch', W1(K, x, 1.0, .8), .5, x)) for x in (a0 + .6, -.2)]; [(lathe(D['Ceramic'], F, [(.09, 2.55), (.14, 2.72), (.13, 2.72)], COPPER, 12, (x, 0, z)), tube(D['Metal'], F, [(x, 3.6, z), (x, 2.75, z)], .006, GRAPH, 4), B.anchors.append(('hang', W1(F, x, 2.72, z), .62, x))) for x, z in ((-W * .3, -2.6), (.2, -3.2), (W * .3, -2.4), (W * .32, -3.8))]; [pendant(F, x, 2.45, -1.4, CREAM, 26) for x in (-W * .3, .1)]; RECTS.append(sorted_rect(K, a0, a1 - .8, 0, 1.15))
    elif kind == 'cafe':
        counter(K, a0 + .2, a1 - 1.4, 1.25, 1.05, .65, srgb('#3a4a48')); RECTS.append(sorted_rect(K, a0, a1 - 1.3, 0, 1.62)); T = K.at(-.6, 1.09, 1.2); box(D['Metal'], T, (0, .24, 0), (.78, .36, .42), PEARL, .05); box(D['Metal'], T, (0, .46, 0), (.84, .05, .46), COPPER, .02); [tube(D['Metal'], T, [(x, .14, .20), (x, .10, .28), (x, .05, .29)], .016, GRAPH, 7) for x in (-.2, .2)]; STEAM.append(W1(T, 0, .6, 0)); shelves(K, a0 + .3, a1 - 1.5, .17, .26, [1.35, 1.78, 2.2], 'bottles', TEAK, True, 2.5)
        box(D['Glass'], K, (a1 - 2.1, 1.28, 1.2), (.8, .42, .5), (1, 1, 1), .02); [lathe(D['Ceramic'], K, [(.09, 1.13 + .0), (.10, 1.17), (.02, 1.20)], rnd.choice([OCHRE, RUST, CREAM]), 12, (a1 - 2.3 + i * .22, 0, 1.2)) for i in range(3)]
        for x, z in ((-W * .30, -1.3), (W * .02, -1.7), (-W * .28, -2.9)): cafe_table(F.at(x, 0, z, ry=x)); SOLID.append((*W1(F, x, 0, z)[::2], .62)); pendant(F, x, 2.25, z, COPPER, 20)
        neon(K, [(-.5, 2.95, .06), (-.44, 2.70, .06), (-.1, 2.70, .06), (-.04, 2.95, .06), (-.5, 2.95, .06)], AMBER); neon(K, arc(-.02, 2.84, .09, -80, 80, 10, .06), AMBER); [neon(K, [(x, 3.0, .06), (x + .05, 3.08, .06), (x - .02, 3.16, .06), (x + .03, 3.24, .06)], WHITE, .011) for x in (-.38, -.24)]
    elif kind == 'store':
        for i, x in enumerate((-W * .22, W * .13)):
            for s in (-1, 1): G = F.at(x, 0, -d * .52, ry=s * PI / 2); shelves(G, -1.25, 1.25, .19, .30, [.10, .48, .86, 1.20], 'goods', PEARL, True, 1.50)
            RECTS.append(sorted_rect(F, x - .38, x + .38, -d * .52 - 1.3, -d * .52 + 1.3))
        for i in range(int((W - .3) / .82)):   # fridges
            a = a0 + .55 + i * .82; box(D['Paint'], K, (a, 1.1, .34), (.80, 2.2, .64), PEARL, .02); quad(D['Glow'], K, [(a - .34, .22, .665), (a + .34, .22, .665), (a + .34, 2.0, .665), (a - .34, 2.0, .665)], srgb('#9fd8e8')); [(box(D['Metal'], K, (a, b, .69), (.70, .02, .05), PEARL), shelf_row(K, a - .33, a + .33, b + .012, .72, .10, 'bottles')) for b in (.30, .72, 1.14, 1.56)]; box(D['Metal'], K, (a + .36, 1.1, .80), (.03, .8, .03), SLATE); box(D['Metal'], K, (a - .40, 1.1, .74), (.04, 2.0, .16), PEARL)
        RECTS.append(sorted_rect(K, a0, a1, 0, .95)); counter(R_, -d / 2 + 1.3, -.1, 1.15, 1.0, .55, PEARL, IVORY); RECTS.append(sorted_rect(R_, -d / 2 + 1.2, 0, 0, 1.45)); T = R_.at(-.9, 1.05, 1.15); box(D['Paint'], T, (0, .13, 0), (.34, .24, .30), GRAPH, .02); quad(D['Screen'], T, [(-.14, .14, .152), (.14, .14, .152), (.14, .24, .152), (-.14, .24, .152)], (.3, .3, 0))
    elif kind == 'arcade':
        for r_, z in enumerate((-1.7, -3.9)):
            for i in range(int((W - 2.4) / .95)):
                T = F.at(a0 + .75 + i * .95, 0, z); t = rnd.choice([NAVY, RUST, TEAL, VIOLET, PINK, GRAPH]); solid(D['Paint'], T, [(s * .34, y, c) for s in (-1, 1) for y, c in ((0, -.35), (0, .30), (.92, .34), (1.02, .10), (1.62, -.06), (1.82, .12), (1.98, .10), (1.98, -.35))], [list(range(8)), list(range(8, 16))[::-1]] + [[j, 8 + j, 8 + (j + 1) % 8, (j + 1) % 8] for j in range(8)], [[(0, 0)] * 8] * 2 + [[(0, 0)] * 4] * 8, vary(t, .2))
                k = rnd.random(); quad(D['Screen'], T, [(-.27, 1.08, .092), (.27, 1.08, .092), (.27, 1.58, -.035), (-.27, 1.58, -.035)], (k, .3, 0)); quad(D['Glow'], T, [(-.30, 1.84, .126), (.30, 1.84, .126), (.30, 1.96, .112), (-.30, 1.96, .112)], rnd.choice([PINK, CYAN, AMBER, LIME])); [ball(D['Paint'], T, (-.16 + j * .11, .985, .22), .022, (RED, CYAN, LIME, OCHRE)[j], 8, 6) for j in range(4)]; lathe(D['Metal'], T, [(.16, .40), (.17, .44), (.15, .46)], GRAPH, 14, (0, 0, .78)); lathe(D['Metal'], T, [(.12, 0), (.02, .03), (.02, .4)], SLATE, 10, (0, 0, .78)); lamp(T, 0, 1.4, .5, 5, rnd.choice([(1, .3, .6), (.3, .85, 1), (.6, .4, 1)]))
            RECTS.append(sorted_rect(F, a0 + .3, a0 + .8 + int((W - 2.4) / .95) * .95, z - .4, z + .95))
        for x in np.arange(a0 + .5, a1, 1.3): neon(F, [(x, 3.5, -.6), (x, 3.5, -d + .4)], CYAN if int(x * 7) % 2 else PINK, .025)
        [lamp(F, x, 3.0, -d * .5, 34, c) for x, c in ((-W * .3, (1, .3, .65)), (W * .25, (.3, .8, 1)))]
    elif kind == 'wash':
        for G, n in ((K, int((W - .6) / .78)), (L, int((d - 1.2) / .78))):
            for i in range(n):
                a = (-(n - 1) / 2 + i) * .78
                for b in (.0, .98): box(D['Paint'], G, (a, b + .48, .36), (.74, .94, .68), IVORY, .03); q = frame_along(G, (a, b + .44, .71), (0, 0, 1)); lathe(D['Metal'], q, [(.27, 0), (.27, .05), (.21, .06), (.20, .0)], PEARL, 24, close_bottom=False, close_top=False); lathe(D['Glass'], q, [(.20, .01), (.12, .035), (.01, .045)], (1, 1, 1), 20); box(D['Glow'], G, (a + .18, b + .83, .705), (.22, .06, .01), rnd.choice([CYAN, LIME]))
        RECTS.append(sorted_rect(K, a0, a1, 0, .74)); RECTS.append(sorted_rect(L, -d / 2, d / 2 - .6, 0, .74)); bench_seat(F.at(.3, 0, -d * .45), 1.8, TEAK, False, GRAPH); SOLID.extend([(*W1(F, .3 + x, 0, -d * .45)[::2], .3) for x in (-.6, 0, .6)])
def sorted_rect(F, a0, a1, c0, c1): p, q = W1(F, a0, 0, c0), W1(F, a1, 0, c1); return [round(min(p[0], q[0]), 2), round(max(p[0], q[0]), 2), round(min(p[2], q[2]), 2), round(max(p[2], q[2]), 2)]
LOOK = {'book': ('Wood', '#5a3a26', '#e8d7b8', '#6b4a30', 70, (1, .78, .52)), 'record': ('Tile', '#23324f', '#c9c2d6', '#3b3f55', 46, (.85, .75, 1)), 'flower': ('Wood', '#e2d8c4', '#eef0e4', '#8f9a86', 62, (1, .90, .76)), 'cafe': ('Tile', '#2f5148', '#dcd0ba', '#7a6a58', 46, (1, .76, .48)), 'store': ('Tile', '#dfe6ea', '#eef2f4', '#c9d0d4', 92, (.90, .97, 1)), 'arcade': ('Tile', '#2a2140', '#4a3a78', '#30284e', 0, (1, 1, 1)), 'wash': ('Tile', '#9fd0d8', '#e8f2f2', '#a9c4c8', 90, (.85, .97, 1))}
def shop(F, a0, a1, kind, name, d=6.0, door=1.5, awning=None):
    """walk-in shop between a0 and a1 on a street face: glass front, open door on its right"""
    buf, tf, tw, fl, watts, col = LOOK[kind]; mid, W = (a0 + a1) / 2, a1 - a0; G = F.at(mid, 0, 0); w2 = W / 2; tf, tw = srgb(tf), srgb(tw); H = G0 - .15
    for s in (-1, 1): plate(D['Plaster'], G, *(((-w2, 0, 0), (0, 0, -d), (0, 3.6, 0)) if s < 0 else ((w2, 0, -d), (0, 0, d), (0, 3.6, 0))), tw, .8)
    plate(D['Plaster'], G, (-w2, 0, -d), (W, 0, 0), (0, 3.6, 0), tw, .8); plate(D['Plaster'], G, (-w2, 3.6, -d), (W, 0, 0), (0, 0, d), shade(tw, .8), 1.0); SHOPS.append((*sorted_rect(G, -w2, w2, -d, 0), fl))
    dr0, dr1 = w2 - .25 - door, w2 - .25; [box(D[buf], G, (s * (w2 - .12), H / 2, .06), (.30, H, .34), tf, .02) for s in (-1, 1)]; box(D[buf], G, ((-w2 + dr0) / 2, .24, .03), (dr0 + w2, .48, .22), tf, .02); box(D[buf], G, (0, 3.62, .06), (W, 1.0, .30), tf, .02); box(D['Metal'], G, (0, 3.06, .10), (W - .4, .10, .30), GRAPH, .01)
    n = max(1, round((dr0 + w2) / 1.5)); xs = np.linspace(-w2 + .2, dr0, n + 1)
    for x in xs: box(D['Metal'], G, (x, 1.75, 0), (.06, 2.6, .09), GRAPH, .008)
    box(D['Metal'], G, (dr1, 1.52, 0), (.06, 3.04, .09), GRAPH, .008); box(D['Metal'], G, ((dr0 + dr1) / 2, 2.35, 0), (door, .06, .09), GRAPH, .008); D['Glazing'].add(G(np.array([(xs[0], .48, 0), (dr0, .48, 0), (dr0, 3.02, 0), (xs[0], 3.02, 0)], float)), [[0, 1, 2, 3]], [[(0, 0), (1, 0), (1, 1), (0, 1)]], (1, 1, 1)); D['Glazing'].add(G(np.array([(dr0, 2.38, 0), (dr1, 2.38, 0), (dr1, 3.02, 0), (dr0, 3.02, 0)], float)), [[0, 1, 2, 3]], [[(0, 0), (1, 0), (1, 1), (0, 1)]], (1, 1, 1))
    Q = G.at(dr1, 0, 0, ry=1.95); [box(D['Metal'], Q, (x, 1.16, 0), (.06, 2.28, .045), GRAPH, .008) for x in (.03, door - .06)]; [box(D['Metal'], Q, (door / 2, y, 0), (door, .08, .045), GRAPH, .008) for y in (.05, 2.28)]; tube(D['Metal'], Q, [(door - .12, .9, .06), (door - .12, 1.4, .06)], .012, COPPER, 7)
    signh(G, name, min(3.5, W - .8), 3.18, .24); RECTS.append(sorted_rect(G, -w2 - .1, dr0, -.12, .16)); RECTS.append(sorted_rect(G, dr1 + .02, w2 + .1, -.12, .16))
    nx = max(1, round(W / 2.6)); [(glow(G, (-w2 + W * (i + .5) / nx, 3.57, -d * t), (1.1, .03, .16), WHITE), lamp(G, -w2 + W * (i + .5) / nx, 3.3, -d * t, watts * .5, col)) for i in range(nx) for t in (.28, .72) if watts]
    if awning is not None:
        for i in range(int(W / .4)): x0, x1 = -w2 + i * W / int(W / .4), -w2 + (i + 1) * W / int(W / .4); D['Cloth'].add(G(np.array([(x0, 3.10, .22), (x1, 3.10, .22), (x1, 2.72, 1.35), (x0, 2.72, 1.35), (x1, 2.54, 1.37), (x0, 2.54, 1.37)], float)), [[0, 3, 2, 1], [3, 5, 4, 2]], [[(x0, 0), (x0, 1.2), (x1, 1.2), (x1, 0)], [(x0, 1.2), (x0, 1.4), (x1, 1.4), (x1, 1.2)]], awning if i % 2 else CREAM)
        [tube(D['Metal'], G, [(s * (w2 - .1), 3.05, .18), (s * (w2 - .1), 2.72, 1.33)], .018, GRAPH, 6) for s in (-1, 1)]
    inside(kind, G, W, d)
log('shops')


# ================= layout =================
PLAZA, CROSS, AVE, ALLEY = (-18, 18, -20, 16), (-62, 62, 16, 29), (-11, 11, 29, 100), (-40, -11, 41, 45.6)
TX, TZ, TB = 24.6, 22.5, 4.70                        # monorail: station track, street track, top of the beam
PF, TERR, DECK, SC = 5.1, 11.12, 76.0, (0.0, -33.0)  # heights of platform, roof terrace and sky deck; centre of the tower
FT = (0.0, -2.0)                                     # fountain
BRICK, SAND, SLATEB, MINT, PLUM, INK, ROSE, OLIVE = C_('#7d3f31', '#b7a587', '#5b6670', '#6d8c84', '#56364a', '#2c3342', '#a3675c', '#6b6a48')

# ---------- streets: flat quads that share one plan-view lightmap ----------
def flat(name, rects, y=0.0, mask=None, group='', step=4.0):
    V, Fc, M = [], [], []
    for i, (x0, x1, z0, z1) in enumerate(rects):
        nx, nz = max(1, int((x1 - x0) / step)), max(1, int((z1 - z0) / step)); o = len(V); V += [(x0 + (x1 - x0) * a / nx, y, z0 + (z1 - z0) * b / nz) for b in range(nz + 1) for a in range(nx + 1)]; M += [(mask[i] if mask else (1, 1, 1))] * ((nx + 1) * (nz + 1))
        Fc += [[o + b * (nx + 1) + a, o + (b + 1) * (nx + 1) + a, o + (b + 1) * (nx + 1) + a + 1, o + b * (nx + 1) + a + 1] for b in range(nz) for a in range(nx)]
    B.surface(name, V, Fc, uv='top', group=group, mask=M if mask else None, tint='#6a6a6a', bounce=.5, weighted=False)
def shops_and_buildings():
    E, W_ = FF('-x', 11), FF('+x', -11); PE, PW = FF('-x', 18.5), FF('+x', -18)
    # --- east side of the avenue (a = z)
    building(11, 27, 29, 46, 7, 'Brick', BRICK, 'punch', IVORY, 'nw'); shop(E, 29.4, 37.4, 'record', '푸른밤 레코드', 6.4); shop(E, 37.8, 45.6, 'book', '밤의 서점', 6.4, awning=TEAL); [blank(E, a, b, 'Brick', BRICK) for a, b in ((29, 29.4), (37.4, 37.8), (45.6, 46))]
    building(11, 27, 46, 64, 10, 'Plaster', SAND, 'bal', GRAPH, 'nw'); shop(E, 46.6, 55.4, 'store', '별 편의점 24', 6.4); shop(E, 56.2, 63.6, 'wash', '빨래방 거품', 6.0); [blank(E, a, b, 'Plaster', SAND) for a, b in ((46, 46.6), (55.4, 56.2), (63.6, 64))]
    building(11, 27, 64, 100, 8, 'Plaster', SLATEB, 'ribbon', PEARL, 'w', base='Stone'); blank(E, 64, 100, 'Plaster', SLATEB, 70); row(E, (66.6, 74.6, 80.4, 86.2, 92)); [vending(ground(10.6, z, '-x'), k) for z, k in ((77.4, 3), (78.5, 0))]
    # --- west side (a = -z)
    building(-27, -11, 29, 41, 6, 'Plaster', IVORY, 'tall', TEAL, 'nse'); shop(W_, -40.4, -30.2, 'arcade', '은하 오락실', 7.0); [blank(W_, a, b, 'Plaster', SAND) for a, b in ((-41, -40.4), (-30.2, -29))]
    building(-27, -11, 45.6, 62, 9, 'Brick', OLIVE, 'punch', GRAPH, 'ne'); shop(W_, -53.6, -46.4, 'flower', '꽃집 봄비', 5.6, awning=ROSE); shop(W_, -61.6, -54.2, 'cafe', '커피 정류장', 6.0, awning=RUST); [blank(W_, a, b, 'Brick', OLIVE) for a, b in ((-46.4, -45.6), (-54.2, -53.6), (-62, -61.6))]
    building(-27, -11, 62, 100, 12, 'Plaster', PLUM, 'grid', GRAPH, 'e', base='Stone'); blank(W_, -100, -62, 'Plaster', PLUM, -66); row(W_, (-91.6, -85.4, -79.2, -73, -69), (RUST, TEAL, OCHRE, SLATE, NAVY))
    # --- alley and its back yard
    building(-40, -27, 29, 41, 3, 'Brick', SLATEB, 'punch', IVORY, 'NS'); building(-40, -27, 45.6, 60, 3, 'Plaster', ROSE, 'punch', TEAL, 'N'); building(-52, -40, 37, 50, 4, 'Brick', INK, 'punch', PEARL, 'E')
    AN, AS = FF('+z', 41), FF('-z', 45.6); blank(AN, -27, -11, 'Plaster', SAND, -13.4); blank(AN, -40, -27, 'Brick', SLATEB, -29.5); blank(AS, 11, 27, 'Brick', OLIVE, 20.6); blank(AS, 27, 29, 'Plaster', ROSE); blank(AS, 36.6, 40, 'Plaster', ROSE, 38.4); blank(FF('+x', -40), -45.6, -41, 'Brick', INK, -43.3)
    N = FF('-z', 29); blank(N, -27, -11, 'Brick', BRICK, -20); blank(N, 11, 27, 'Plaster', SAND, 16); blank(N, 27, 40, 'Brick', SLATEB, 33); row(N, (-23.6, -14.4, 20.4, 24.8, 29.4, 36.6))
    # --- west side of the square: hotel, cinema
    building(-34, -18, -20, -1, 11, 'Brick', PLUM, 'tall', OCHRE, 'nse', base='Stone'); building(-34, -18, -1, 16, 2, 'Plaster', TEAL, 'grid', COPPER, 's', props=False); hotel(PW); cinema(PW)
    S = FF('+z', 16); blank(S, -34, -18, 'Plaster', TEAL, -30); row(S, (-21.6,), (RUST,)); K = FF('+z', 14); blank(K, 30.5, 46, 'Brick', SLATEB, 38.6); row(K, (33.4, 43.0), (OCHRE, TEAL)); blank(FF('-x', 30.5), -15, 14, 'Brick', SLATEB); blank(FF('-x', 29.8), -46, -17, 'Plaster', INK); wall('Brick', FF('+x', 27), -46, -29, 0, G0, BRICK, 3.0); wall('Tile', FF('+x', 27.65), -13, 15, 0, PF + 3.1, IVORY, 3.0)
    # --- north-east, and behind the station
    building(29.8, 45, -46, -17, 13, 'Plaster', INK, 'ribbon', PEARL, 'w'); building(30.5, 46, -15, 14, 9, 'Brick', SLATEB, 'grid', GRAPH, 'ws')
    for x0, x1, z0, z1, n, t in ((-34, -19.5, -48, -23, 15, INK), (-62, -35.5, -6, 15.4, 14, SLATEB), (47.5, 62, -12, 15.4, 12, PLUM), (28.5, 62, 29.6, 47, 15, INK), (-62, -41, 29.6, 36, 11, ROSE), (28.5, 46, 49, 100, 9, SLATEB), (-46, -28.5, 62, 100, 7, INK)): cheap(x0, x1, z0, z1, n, t)


# ---------- far buildings: windows are drawn by the runtime ----------
def tower_box(x0, x1, z0, z1, y0, y1, tint, kind=0.0):
    """four faces for the Far material: uv in metres, tint = (seed, colour, kind)"""
    sd = rnd.random()
    for face, plane, mid, w in (('-z', z0, (x0 + x1) / 2, x1 - x0), ('+z', z1, (x0 + x1) / 2, x1 - x0), ('+x', x1, (z0 + z1) / 2, z1 - z0), ('-x', x0, (z0 + z1) / 2, z1 - z0)):
        quad(D['Far'], FF(face, plane, mid), [(-w / 2, y0, 0), (w / 2, y0, 0), (w / 2, y1, 0), (-w / 2, y1, 0)], (sd, tint, kind), [(0, y0), (w, y0), (w, y1), (0, y1)])
    quad(D['Far'], WORLD, [(x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0)], (sd, tint, 1.0), [(0, 0)] * 4)
def cheap(x0, x1, z0, z1, n, tint):
    H = G0 + n * FL; FOOT.append((x0, x1, z0, z1)); tower_box(x0, x1, z0, z1, 0, H, rnd.random()); [box(D['Concrete'], WORLD, ((x0 + x1) / 2, y, (z0 + z1) / 2), (x1 - x0 + .5, .5, z1 - z0 + .5), shade(tint, 1.2), .03) for y in (G0, H)]
    if rnd.random() < .7: a, b = x0 + (x1 - x0) * .2, x0 + (x1 - x0) * .8; tower_box(a, b, z0 + (z1 - z0) * .2, z0 + (z1 - z0) * .8, H, H + rnd.uniform(4, 10), rnd.random())
def track_dist(x, z):
    dx, dz = max(-95 - x, 0, x - TX), max(-62 - z, 0, z - TZ); return math.hypot(dx, dz) if dx or dz else min(x + 95, TX - x, z + 62, TZ - z)
def skyline():
    n = 0
    while n < 150:
        a, r = rnd.uniform(0, 2 * PI), 74 + 330 * rnd.random() ** 1.35; x, z = r * math.cos(a), 12 + r * math.sin(a); w, d = rnd.uniform(11, 25), rnd.uniform(11, 25)
        if abs(x) < 12 + w / 2 and z > 0 or track_dist(x, z) < 6 + max(w, d) / 2 or 9 < z < 36 and abs(x) > 40 or any(x + w / 2 + 3 > f[0] and x - w / 2 - 3 < f[1] and z + d / 2 + 3 > f[2] and z - d / 2 - 3 < f[3] for f in FOOT): continue
        h = rnd.uniform(20, 58) + (rnd.random() < .34) * rnd.uniform(25, 95) + (r > 170) * rnd.uniform(0, 45); FOOT.append((x - w / 2, x + w / 2, z - d / 2, z + d / 2)); t = rnd.random(); n += 1; tower_box(x - w / 2, x + w / 2, z - d / 2, z + d / 2, 0, h, t)
        if h > 60: tower_box(x - w * .32, x + w * .32, z - d * .32, z + d * .32, h, h * 1.16, t); tube(D['Metal'], WORLD, [(x, h * 1.16, z), (x, h * 1.16 + 13, z)], [.22, .05], SLATE, 5); ball(D['Glow'], WORLD, (x, h * 1.16 + 13, z), .42, RED, 6, 5)


# ---------- Sky Spire ----------
STONE_, GOLD = srgb('#8d8474'), srgb('#c08a3a')
def spire():
    cx, cz = SC; FOOT.append((-13, 13, -46, -20)); T = [(13.0, 0, 26.0, 11), (11.0, 26.0, 53.0, 9), (9.0, 53.0, DECK, 7)]
    for k, (h, y0, y1, nb) in enumerate(T):
        for face, plane, mid in (('+z', cz + h, cx), ('-z', cz - h, cx), ('+x', cx + h, cz), ('-x', cx - h, cz)):
            F = FF(face, plane, mid); b0 = 7.4 if k == 0 else y0; cw = 1.5; bw = (2 * h - 2 * cw) / nb; quad(D['Far'], F, [(-h, b0, -.35), (h, b0, -.35), (h, y1, -.35), (-h, y1, -.35)], (.137 * (k + 1), .12, .5), [(0, b0), (2 * h, b0), (2 * h, y1), (0, y1)])
            for s in (-1, 1): box(D['Stone'], F, (s * (h - cw / 2), (b0 + y1) / 2, -.30), (cw, y1 - b0, .8), STONE_, .04)
            for i in range(nb + 1): a = -h + cw + i * bw; e = 1.2 if k < 2 and i in (nb // 2, nb - nb // 2) else 0; plate(D['Stone'], F, (a - .28, b0, .22), (.56, 0, 0), (0, y1 - b0 + e, 0), STONE_, 3.0); [plate(D['Stone'], F, *(((a - .28, b0, -.35), (0, 0, .57)) if s < 0 else ((a + .28, b0, .22), (0, 0, -.57))), (0, y1 - b0 + e, 0), shade(STONE_, .8), 3.0) for s in (-1, 1)]; box(D['Metal'], F, (a, y1 + e + .25, .0), (.62, .9, .9), GOLD, .03) if k < 2 else None
            for y in np.arange(b0 + 3.3, y1 - 1, 3.3): facets(D['Metal'], F, (0, y, -.20), (2 * h - 2 * cw, .55, .16), shade(GOLD, .45), 'duf')
            box(D['Stone'], F, (0, y1 + .10, -.5), (2 * h + .3, .9, 1.6), shade(STONE_, 1.15), .05); glow(F, (0, y1 - .42, .30), (2 * h - .4, .07, .07), AMBER); [lamp(F, a, y1 - 2.2, 1.6, 60, (1, .72, .40)) for a in (-h * .6, 0, h * .6)] if y1 < 60 else None
            if k: [lamp(F, a, y0 + 1.6, 1.5, 150, (1, .70, .38)) for a in (-h * .7, -h * .25, h * .25, h * .7)]; [glow(F, (a, y0 + .72, 1.4), (.5, .1, .3), AMBER) for a in (-h * .7, -h * .25, h * .25, h * .7)]
        quad(D['Concrete'], WORLD, [(cx - h, y1 + .02, cz + h), (cx + h, y1 + .02, cz + h), (cx + h, y1 + .02, cz - h), (cx - h, y1 + .02, cz - h)], SLATE) if k < 2 else None
    for face, plane, mid in (('+z', cz + 13, cx), ('-z', cz - 13, cx), ('+x', cx + 13, cz), ('-x', cx - 13, cz)):   # stone base
        F = FF(face, plane, mid); front = face == '+z'
        for a0, a1 in (((-13, -6.4), (6.4, 13)) if front else ((-13, 13),)): plate(D['Stone'], F, (a0, 0, .1), (a1 - a0, 0, 0), (0, 7.4, 0), STONE_, 1.2); [box(D['Stone'], F, ((a0 + a1) / 2, y, .14), (a1 - a0, .09, .14), shade(STONE_, .6)) for y in (1.0, 2.2, 3.4, 4.6, 5.8)]
        box(D['Stone'], F, (0, 7.35, .05), (26.6, .6, 1.0), shade(STONE_, 1.2), .05)
    F = FF('+z', cz + 13, cx); plate(D['Stone'], F, (-6.5, 0, -.24), (13, 0, 0), (0, 7.4, 0), shade(STONE_, .5), 1.6); box(D['Stone'], F, (0, 6.9, .3), (13.4, 1.0, 1.4), shade(STONE_, 1.2), .06); signh(F, 'SKY SPIRE', 6.4, 5.35, 1.06, watts=120)
    for i in range(5): a = -5.2 + i * 2.6; [box(D['Stone'], F, (a, 2.7, .35), (.9, 5.4, 1.1), STONE_, .05), box(D['Metal'], F, (a, 5.1, .95), (.96, .22, .16), GOLD, .02), box(D['Metal'], F, (a, .3, .95), (.96, .6, .10), GOLD, .02)]
    for i in range(4):
        a = -3.9 + i * 2.6; quad(D['Lobby'], F, [(a - .85, .05, -.2), (a + .85, .05, -.2), (a + .85, 5.2, -.2), (a - .85, 5.2, -.2)], (i / 4, 0, 0), [(i / 4, 0), (i / 4 + .25, 0), (i / 4 + .25, 1), (i / 4, 1)]); [box(D['Metal'], F, (a + s, 2.6, -.12), (.07, 5.2, .1), GOLD) for s in (-.85, 0, .85)]; [box(D['Metal'], F, (a, y, -.12), (1.7, .07, .1), GOLD) for y in (.1, 2.4, 3.9, 5.15)]; [tube(D['Metal'], F, [(a + s * .10, .9, -.02), (a + s * .10, 1.6, -.02)], .02, GOLD, 7) for s in (-1, 1)]; lamp(F, a, 3.2, 1.2, 60, (1, .76, .46)); lamp(F, a, 1.0, .9, 30, (1, .76, .46))
    for s in (-1, 1):
        for k in range(3): r = 1.9 - k * .5; tube(D['Metal'], F, [(s * 9.7 + math.cos(t) * r, 3.9 + math.sin(t) * r, .22) for t in np.linspace(0, 2 * PI, 33)], .045, GOLD, 6)
        for t in np.linspace(0, 2 * PI, 17)[:-1]: tube(D['Metal'], F, [(s * 9.7 + math.cos(t) * .5, 3.9 + math.sin(t) * .5, .20), (s * 9.7 + math.cos(t) * 1.9, 3.9 + math.sin(t) * 1.9, .20)], .025, GOLD, 5)
        glow(F, (s * 9.7, .55, .9), (1.6, .10, .3), AMBER); lamp(F, s * 9.7, .9, 1.1, 60)
    # sky deck and crown
    for face, plane, mid in (('+z', cz + 9, cx), ('-z', cz - 9, cx), ('+x', cx + 9, cz), ('-x', cx - 9, cz)):
        F = FF(face, plane, mid); box(D['Stone'], F, (0, DECK + .22, -.12), (18.2, .60, .34), STONE_, .04); D['Glazing'].add(F(np.array([(-8.8, DECK + .5, -.12), (8.8, DECK + .5, -.12), (8.8, DECK + 1.06, -.12), (-8.8, DECK + 1.06, -.12)], float)), [[0, 1, 2, 3]], [[(0, 0), (1, 0), (1, 1), (0, 1)]], (1, 1, 1)); box(D['Metal'], F, (0, DECK + 1.08, -.12), (18, .05, .08), GOLD, .015); [box(D['Metal'], F, (a, DECK + .78, -.12), (.05, .58, .06), GOLD) for a in np.linspace(-8.8, 8.8, 9)]; glow(F, (0, DECK + .10, -.33), (17.2, .035, .03), AMBER); [lamp(F, a, DECK + .45, -1.0, 34) for a in (-6.5, -2.2, 2.2, 6.5)]
        C = FF(face, plane, mid).at(0, DECK, -5.0); plate(D['Stone'], C, (-4, 0, 0), (8, 0, 0), (0, 4.2, 0), STONE_, 1.2); [box(D['Stone'], C, (a, 3.6, .15), (.5, 7.2, .5), STONE_, .04) for a in (-3.75, -1.5, 1.5, 3.75)]; [box(D['Metal'], C, (a, 7.4, .15), (.56, .5, .6), GOLD, .03) for a in (-3.75, -1.5, 1.5, 3.75)]; box(D['Stone'], C, (0, 4.4, .25), (8.6, .4, .9), shade(STONE_, 1.2), .05); [glow(C, (a, 4.16, .45), (1.2, .04, .12), AMBER) for a in (-2.6, 0, 2.6)]; [lamp(C, a, 3.7, 1.3, 75) for a in (-2.6, 0, 2.6)]
        quad(D['Lobby'], C, [(-1.2, .06, .03), (1.2, .06, .03), (1.2, 2.9, .03), (-1.2, 2.9, .03)], (.6, 0, 0), [(.25, 0), (.5, 0), (.5, .6), (.25, .6)]); [box(D['Metal'], C, (a, 1.5, .08), (.08, 3.0, .12), GOLD, .01) for a in (-1.24, 0, 1.24)]; box(D['Metal'], C, (0, 3.0, .08), (2.6, .12, .14), GOLD, .01); [quad(D['Far'], C, [(a - .9, 4.8, .02), (a + .9, 4.8, .02), (a + .9, 9.6, .02), (a - .9, 9.6, .02)], (.4, .12, .5), [(0, 0), (1.8, 0), (1.8, 4.8), (0, 4.8)]) for a in (-2.6, 0, 2.6)]
    U = Frame((cx, DECK, cz)); y = 4.2; box(D['Stone'], U, (0, 7.1, 0), (7.95, 5.4, 7.95), shade(STONE_, .9))
    for h, w in ((2.4, 6.6), (2.2, 5.2), (2.0, 3.9), (1.8, 2.7)): y0 = 9.8 if h == 2.4 else y; box(D['Metal'], U, (0, y0 + h / 2, 0), (w, h, w), shade(GOLD, .55), .05); [glow(U, c, sz, AMBER) for c, sz in (((0, y0 + .06, w / 2 + .10), (w, .09, .09)), ((0, y0 + .06, -w / 2 - .10), (w, .09, .09)), ((w / 2 + .10, y0 + .06, 0), (.09, .09, w)), ((-w / 2 - .10, y0 + .06, 0), (.09, .09, w)))]; [LAMPS.append((U(np.array([[sx * (w / 2 + .7), y0 + .7, sz * (w / 2 + .7)]]))[0], 60, (1, .70, .36))) for sx in (-1, 1) for sz in (-1, 1)]; y = y0 + h
    lathe(D['Metal'], U, [(1.0, y), (.8, y + 1.4), (.34, y + 3), (.20, y + 9), (.05, y + 17)], GOLD, 14); ball(D['Glow'], U, (0, y + 17.1, 0), .22, RED, 10, 7); lathe(D['Neon'], U, [(1.9, y + 1.0), (2.0, y + 1.08), (1.9, y + 1.16)], CYAN, 40, close_bottom=False, close_top=False); lathe(D['Neon'], U, [(1.3, y + 3.0), (1.4, y + 3.08), (1.3, y + 3.16)], CYAN, 32, close_bottom=False, close_top=False); B.extras['crown'] = [cx, DECK + y, cz]


# ---------- hotel, cinema ----------
def glassdoor(F, a, w=1.9, h=2.9, cell=0, n=2, frame=GOLD):
    quad(D['Lobby'], F, [(a - w / 2, .04, .02), (a + w / 2, .04, .02), (a + w / 2, h, .02), (a - w / 2, h, .02)], (cell / 4, 0, 0), [(cell / 4, 0), (cell / 4 + .25, 0), (cell / 4 + .25, h / 5.2), (cell / 4, h / 5.2)])
    [box(D['Metal'], F, (a - w / 2 + w * i / n, h / 2, .07), (.07, h, .10), frame, .008) for i in range(n + 1)]; [box(D['Metal'], F, (a, y, .07), (w, .08, .10), frame, .008) for y in (.05, 2.25, h)]; [tube(D['Metal'], F, [(a + sx * .12, .95, .16), (a + sx * .12, 1.5, .16)], .018, frame, 7) for sx in (-1, 1)]; lamp(F, a, h * .6, .9, 34, (1, .76, .46))
def bulbs(F, pts, tint=AMBER, r=.045):
    """marquee lights: tint.r = place in the chase"""
    for i, q in enumerate(pts): ball(D['Bulb'], F, q, r, ((i % 6) / 6, .5, 0), 6, 4)
def hotel(F):
    for a0, a1 in ((1, 7.2), (13.8, 20)): plate(D['Stone'], F, (a0, 0, 0), (a1 - a0, 0, 0), (0, G0 - .15, 0), shade(STONE_, .8), 1.3); [box(D['Stone'], F, ((a0 + a1) / 2, y, .03), (a1 - a0, .06, .08), shade(STONE_, .5)) for y in (.6, 1.5, 2.4, 3.3)]
    for a0, a1, k in ((2.0, 6.2, 1), (14.8, 19.0, 2)): room(F, a0, a1, .7, 3.2, .02, .31 * k); [box(D['Metal'], F, (a, 1.95, .07), (.08, 2.5, .1), GOLD) for a in np.linspace(a0, a1, 5)]; [box(D['Metal'], F, ((a0 + a1) / 2, y, .07), (a1 - a0 + .1, .09, .12), GOLD) for y in (.7, 3.2)]; lamp(F, (a0 + a1) / 2, 2, 1.0, 30)
    plate(D['Stone'], F, (7.2, 3.3, 0), (6.6, 0, 0), (0, .8, 0), STONE_, 1.3); [glassdoor(F, a, 2.0, 3.2, k) for a, k in ((8.3, 1), (10.5, 2), (12.7, 1))]; [box(D['Stone'], F, (a, 1.65, .10), (.34, 3.3, .4), STONE_, .03) for a in (7.2, 9.4, 11.6, 13.8)]
    box(D['Metal'], F, (10.5, 3.72, 1.7), (7.4, .34, 3.4), shade(GOLD, .5), .06); glow(F, (10.5, 3.54, 1.7), (6.6, .02, 2.8), AMBER); [lamp(F, a, 3.3, c, 40, (1, .76, .46)) for a in (8.6, 12.4) for c in (.9, 2.6)]; bulbs(F, [(6.9 + i * .3, 3.72, 3.43) for i in range(25)]); [tube(D['Metal'], F, [(a, 3.85, 3.2), (a, 6.6, .1)], .025, GOLD, 6) for a in (7.6, 13.4)]
    signh(F, '호텔 루나 ', 5.6, 3.98, 3.2, 10.5, 60); signv(F.at(18.6, 0, 0), '호텔 루나', 13, 13.5, .25, watts=60); T = F.at(10.5, 0, 0)
    for sx in (-1, 1): lathe(D['Ceramic'], T, [(.30, 0), (.42, .10), (.40, .62), (.46, .70), (.38, .70)], shade(CREAM, .6), 18, (sx * 3.6, 0, 1.0)); B.anchors.append(('shrub', W1(T, sx * 3.6, .68, 1.0), 1.0, sx + 2.)); SOLID.append((*W1(T, sx * 3.6, 0, 1.0)[::2], .5))
def cinema(F):
    C = F.at(-7.5, 0, 0); wall('Plaster', C, -8.5, 8.5, 0, G0, TEAL, 1.2); box(D['Stone'], C, (0, .3, .05), (17, .6, .12), shade(PEARL, .5), .02); [glassdoor(C, a, 2.1, 3.0, 3) for a in (-3.3, -1.1, 1.1, 3.3)]
    box(D['Paint'], C, (0, 4.55, 1.55), (11.6, 1.10, 3.1), RUST, .06); quad(D['Marquee'], C, [(-5.6, 4.12, 3.12), (5.6, 4.12, 3.12), (5.6, 5.0, 3.12), (-5.6, 5.0, 3.12)], WHITE); lamp(C, 0, 4.5, 4.2, 60); lamp(C, -3.5, 4.5, 4.0, 40); lamp(C, 3.5, 4.5, 4.0, 40)
    bulbs(C, [(-5.75 + i * .25, y, 3.13) for y in (4.02, 5.09) for i in range(47)]); bulbs(C, [(-5.4 + i * .6, 3.97, .4 + j * .6) for j in range(5) for i in range(19)], r=.055); [lamp(C, a, 3.6, c, 34, (1, .72, .42)) for a in (-4, 0, 4) for c in (.9, 2.4)]; signh(C, '극장 은하수', 10.0, 6.0, .35, watts=140)
    for sg in (-1, 1): signv(C.at(sg * 7.0, 0, 0), '영화관', 4.8, 5.6, .1, side=True, watts=40); [neon(C, [(sg * (6.0 + k * .16), 5.3, .1), (sg * (6.0 + k * .16), 10.6 - k * .3, .1)], (PINK, AMBER, CYAN)[k], .03) for k in range(3)]; lamp(C, sg * 6.2, 8, 1.2, 70, PINK)
    for i, a in enumerate((-7.0, -5.3, 5.3, 7.0)): quad(D['Poster'], C, [(a - .62, .85, .06), (a + .62, .85, .06), (a + .62, 2.71, .06), (a - .62, 2.71, .06)], WHITE, [(i / 4, 0), (i / 4 + .25, 0), (i / 4 + .25, 1), (i / 4, 1)]); [box(D['Metal'], C, (a + sx * .66, 1.78, .06), (.07, 2.0, .10), GOLD, .01) for sx in (-1, 1)]; [box(D['Metal'], C, (a, y, .06), (1.4, .07, .10), GOLD, .01) for y in (.81, 2.75)]; glow(C, (a, 2.86, .20), (1.0, .04, .08), WHITE); lamp(C, a, 2.7, .6, 12, (1, .9, .75))
    T = C.at(-6.1, 0, 2.0); box(D['Wood'], T, (0, .55, 0), (1.4, 1.1, .9), TEAK, .02); [tube(D['Metal'], T, [(sx * .62, 1.1, sz * .38), (sx * .62, 2.2, sz * .38)], .025, GOLD, 6) for sx in (-1, 1) for sz in (-1, 1)]; box(D['Cloth'], T, (0, 2.32, 0), (1.6, .28, 1.1), RED, .03); box(D['Glow'], T, (0, 1.42, 0), (1.0, .52, .56), srgb('#ffcf8a'), .05); lamp(T, 0, 1.5, .9, 24); SOLID.append((*W1(T, 0, 0, 0)[::2], .85))     # popcorn cart


# ---------- monorail ----------
def track_pts(step=1.0, r=10.0):
    x0, x1, z0, z1 = -95.0, TX, -62.0, TZ; P = []
    def line(a, b): n = int(math.dist(a, b) / step); P.extend([(a[0] + (b[0] - a[0]) * i / n, 0, a[1] + (b[1] - a[1]) * i / n) for i in range(n)])
    def turn(cx, cz, a): n = int(r * PI / 2 / step); P.extend([(cx + r * math.cos(a + i / n * PI / 2), 0, cz + r * math.sin(a + i / n * PI / 2)) for i in range(n)])
    line((x1, z0 + r), (x1, z1 - r)); turn(x1 - r, z1 - r, 0); line((x1 - r, z1), (x0 + r, z1)); turn(x0 + r, z1 - r, PI / 2); line((x0, z1 - r), (x0, z0 + r)); turn(x0 + r, z0 + r, PI); line((x0 + r, z0), (x1 - r, z0)); turn(x1 - r, z0 + r, 1.5 * PI); return np.array(P)
def monorail():
    P = track_pts(); T = np.roll(P, -1, 0) - np.roll(P, 1, 0); T /= np.linalg.norm(T, axis=1)[:, None]; S = np.stack([T[:, 2], T[:, 1] * 0, -T[:, 0]], 1); U = P + [0, TB, 0]; near = (P[:, 0] > -70) & (P[:, 2] > -30) & ((P[:, 2] > 10) | (P[:, 0] > 0)); i0 = np.flatnonzero(near)[0]; i1 = np.flatnonzero(near)[-1]
    sweep(D['Concrete'], WORLD, U, S, [(-.42, 0), (-.42, -.42), (-.30, -.52), (-.30, -.92), (-.42, -1.02), (-.42, -1.35), (.42, -1.35), (.42, -1.02), (.30, -.92), (.30, -.52), (.42, -.42), (.42, 0)], shade(PEARL, .8), closed=True)
    for sg in (-1, 1): sweep(D['Neon'], WORLD, U, S, [(sg * .425, -1.10), (sg * .425, -1.17), (sg * .455, -1.17), (sg * .455, -1.10)], CYAN, closed=True)
    for q in range(0, len(P), 5):
        if near[q] and not (-15 < P[q, 2] < 13 and P[q, 0] > 20): LAMPS.append((U[q] + [0, -1.9, 0], 16, (.31, .88, 1)))
    def pier(x, z, ax):
        a, b = (0, 1) if ax else (1, 0); box(D['Concrete'], WORLD, (x, 1.45, z), (1.0, 2.9, 1.0), shade(PEARL, .7), .06); box(D['Concrete'], WORLD, (x, 3.12, z), (1.0 + a * 1.2, .5, 1.0 + b * 1.2), shade(PEARL, .7), .06); [box(D['Paint'], WORLD, (x, y, z), (1.04, .16, 1.04), OCHRE if k % 2 else GRAPH, .01) for k, y in enumerate((.35, .55, .75, .95))]; SOLID.append((x, z, .72)) if abs(x) < 45 and z > 0 else None
    for x in (13, -13, -27, -41, -55): pier(x, TZ, False)
    for z in (-28, -42): pier(TX, z, True)
    for x in (10, -6, -22, -38, -54, -70): pier(x, -62, False)
    B.extras['track'] = dict(x0=-95, x1=TX, z0=-62, z1=TZ, r=10, y=TB)
def station():
    W_ = FF('-x', 18.5); E = FF('-x', 27.6); wall('Tile', W_, -15, 13, 0, 4.9, srgb('#8fb0b4'), 1.2); [plate(D['Tile'], FF(f, z), (*(sorted((x0 * k, 27.6 * k))[:1]), 0, 0), (27.6 - x0, 0, 0), (0, 4.9 if f == '-z' else 4.9, 0), srgb('#8fb0b4'), 1.4) for f, z, k, x0 in (('-z', -15, -1, 18.5), ('+z', 13, 1, 18.5))]
    box(D['Concrete'], WORLD, (20.8, PF - .16, -1), (4.6, .30, 28), shade(PEARL, .7)); box(D['Paint'], W_, (-1, PF - .02, .06), (28, .34, .20), NAVY, .02); glow(W_, (-1, PF - .26, .12), (27.6, .05, .05), CYAN); [lamp(W_, a, PF - .5, .7, 30, (.5, .9, 1)) for a in np.arange(-13, 13, 3.7)]
    signh(W_, '달빛광장역', 5.8, 3.05, .16, -5.5, 70)
    for a, w in ((-12.4, 3.4), (2.6, 3.0), (6.6, 2.2)): room(W_, a - w / 2, a + w / 2, .6, 2.7, .03, rnd.random()); [box(D['Metal'], W_, (a + q * w / 2, 1.65, .08), (.09, 2.2, .14), GRAPH) for q in (-1, 0, 1)]; [box(D['Metal'], W_, (a, y, .08), (w + .1, .09, .14), GRAPH) for y in (.6, 2.7)]; lamp(W_, a, 1.8, 1.0, 26)
    [vending(W_.at(a, 0, .45), k) for k, a in enumerate((-9.6, -8.5, -2.6, -1.5))]; [phone(W_.at(a, 0, .55)) for a in (.1,)]
    # stairs from the square: 30 steps, glass sides, lit handrails
    n = 30; rs, tr = PF / n, 9.5 / n
    for i in range(n): x = 9 + tr * i; box(D['StoneT'], WORLD, (x + tr / 2 + .02, rs * (i + .5), 10.25), (tr + .05, rs, 3.5), shade(PEARL, .62)); box(D['Metal'], WORLD, (x + .025, rs * (i + 1) + .003, 10.25), (.05, .012, 3.4), GOLD); glow(WORLD, (x - .004, rs * (i + .80), 10.25), (.008, .022, 3.2), WHITE) if i % 3 == 1 else None
    for z, sg in ((8.42, -1), (12.08, 1)):
        solid(D['Concrete'], WORLD, [(x, y, z + e) for e in (-.09, .09) for x, y in ((8.9, 0), (18.5, 0), (18.5, PF + .05), (8.9, .05))], [[0, 1, 2, 3], [7, 6, 5, 4]] + [[i, 4 + i, 4 + (i + 1) % 4, (i + 1) % 4] for i in range(4)], [[(0, 0), (9, 0), (9, 5), (0, 0)]] * 2 + [[(0, 0)] * 4] * 4, shade(PEARL, .7))
        tube(D['Metal'], WORLD, [(8.7, .9, z), (9.0, 1.0, z), (18.5, PF + 1.02, z)], .03, GOLD, 8); [tube(D['Metal'], WORLD, [(x, (x - 9) / 9.5 * PF, z), (x, (x - 9) / 9.5 * PF + 1.0, z)], .02, GRAPH, 6) for x in np.linspace(9.05, 18.4, 9)]; D['Glazing'].add(np.array([(9.05, .12, z), (18.4, PF + .12, z), (18.4, PF + .92, z), (9.05, .92, z)], float), [[0, 1, 2, 3]], [[(0, 0), (1, 0), (1, 1), (0, 1)]], (1, 1, 1)); RECTS.append([8.9, 18.6, z - .1, z + .1])
        for x in (11, 13.5, 16): lamp(WORLD, x, (x - 9) / 9.5 * PF + .5, z - sg * .4, 9)
    # platform
    G = 18.62
    for z0, z1 in ((-14.8, 8.4), (12.1, 12.9)): m = max(1, round((z1 - z0) / 1.6)); [box(D['Metal'], WORLD, (G, PF + .55, z), (.05, 1.1, .05), GRAPH) for z in np.linspace(z0, z1, m + 1)]; box(D['Metal'], WORLD, (G, PF + 1.1, (z0 + z1) / 2), (.08, .05, z1 - z0), GOLD); D['Glazing'].add(np.array([(G, PF + .06, z0), (G, PF + .06, z1), (G, PF + 1.06, z1), (G, PF + 1.06, z0)], float), [[0, 1, 2, 3]], [[(0, 0), (1, 0), (1, 1), (0, 1)]], (1, 1, 1))
    for z in np.arange(-14.6, 12.8, 1.7):   # half-height screen along the track, gaps where the doors stop
        if min(abs(z + .85 - q) for q in (-10, -4, 2, 8)) < 1.0: continue
        box(D['Metal'], WORLD, (23.0, PF + .6, z + .8), (.09, 1.2, 1.55), PEARL, .02); quad(D['Glow'], WORLD, [(22.95, PF + 1.02, z + .1), (22.95, PF + 1.02, z + 1.5), (22.95, PF + 1.07, z + 1.5), (22.95, PF + 1.07, z + .1)], CYAN)
    for z in np.arange(-14.6, 13.2, 3.44):   # roof ribs
        tube(D['Metal'], WORLD, [(23 - 4.9 * math.cos(t), PF + 2.7 + 2.75 * math.sin(t), z) for t in np.linspace(0, PI, 21)], .10, PEARL, 8); [tube(D['Metal'], WORLD, [(x, PF, z), (x, PF + 2.7, z)], .09, PEARL, 8) for x in (18.1 + .5,)]; tube(D['Metal'], WORLD, [(27.8, 0, z), (27.8, PF + 2.8, z)], .12, PEARL, 8)
    sheet(D['Glazing'], WORLD, lambda u, v: (23 - 4.85 * math.cos(PI * u), PF + 2.72 + 2.72 * math.sin(PI * u), -14.6 + 27.5 * v), 16, 8, (1, 1, 1)); [tube(D['Metal'], WORLD, [(23 - 4.86 * math.cos(t), PF + 2.7 + 2.73 * math.sin(t), z) for z in (-14.6, 12.9)], .045, PEARL, 6) for t in np.linspace(0, PI, 9)]
    for x in (21.0, 25.4): glow(WORLD, (x, PF + 4.72 + (.12 if x < 23 else 0), -.8), (.16, .05, 26), WHITE); [lamp(WORLD, x, PF + 4.3, z, 60, (.95, .95, 1)) for z in np.arange(-12.5, 12.5, 4.2)]
    wall('Tile', E, -15, 13, 0, PF + 3.1, IVORY, 1.3); box(D['Paint'], E, (-1, PF + 1.1, .02), (28, .14, .05), NAVY); [(quad(D['Poster'], E, [(a - .9, PF + .5, .05), (a + .9, PF + .5, .05), (a + .9, PF + 2.9, .05), (a - .9, PF + 2.9, .05)], WHITE, [(k / 4, 0), (k / 4 + .25, 0), (k / 4 + .25, 1), (k / 4, 1)]), lamp(E, a, PF + 2.9, .6, 10)) for a, k in ((-11.5, 2), (-6.5, 0), (4.5, 3), (9.5, 1))]; signh(E, '달빛광장역', 4.4, PF + 1.5, .12, -1, 24)
    for z in (-9.0, -3.2, 4.4): bench_seat(Frame((19.5, PF, z), (0, 0, -1), (0, 1, 0), (1, 0, 0)), 1.7, TEAK, True, GRAPH); [SOLID.append((19.45, z + q, .36)) for q in (-.6, 0, .6)]
    vending(Frame((19.2, PF, -12.6), (0, 0, -1), (0, 1, 0), (1, 0, 0)), 1); vending(Frame((19.2, PF, -13.7), (0, 0, -1), (0, 1, 0), (1, 0, 0)), 2); T = Frame((20.9, PF + 3.0, 1.0)); box(D['Metal'], T, (0, .28, 0), (.34, .62, 2.3), GRAPH, .03); [quad(D['Next'], Frame(W1(T, sx * .18, .28, 0), (0, 0, -sx), (0, 1, 0), (sx, 0, 0)), [(-1.05, -.25, 0), (1.05, -.25, 0), (1.05, .25, 0), (-1.05, .25, 0)], WHITE) for sx in (-1, 1)]; [tube(D['Metal'], T, [(0, .6, z), (0, 2.1, z)], .02, GRAPH, 6) for z in (-.8, .8)]; lamp(T, -.7, .2, 0, 8, (.6, .9, 1)); lamp(T, .7, .2, 0, 8, (.6, .9, 1))
    C = Frame((20.9, PF + 3.25, -6.2)); lathe(D['Metal'], frame_along(C, (-.10, 0, 0), (1, 0, 0)), [(.36, 0), (.38, .03), (.38, .17), (.36, .20)], GOLD, 30); [quad(D['Dial'], Frame(W1(C, sx * .105, 0, 0), (0, 0, -sx), (0, 1, 0), (sx, 0, 0)), [(-.33, -.33, 0), (.33, -.33, 0), (.33, .33, 0), (-.33, .33, 0)], WHITE) for sx in (-1, 1)]; tube(D['Metal'], C, [(0, .36, 0), (0, 1.75, 0)], .025, GOLD, 6)


# ---------- street furniture ----------
def ground(x, z, face='+z', y=0.0): return Frame((x, y, z), FF(face, 0).m[0], (0, 1, 0), FF(face, 0).m[2])
def solid_at(F, a=0, c=0, r=.4): p = W1(F, a, 0, c); SOLID.append((p[0], p[2], r))
def vending(F, kind=0):
    t = (RED, NAVY, IVORY, TEAL)[kind % 4]; box(D['Paint'], F, (0, .95, 0), (1.0, 1.86, .72), vary(t, .1), .035); box(D['Glow'], F, (0, 1.32, .345), (.86, .86, .05), srgb('#cfe9f2'), .01)
    for j in range(3): box(D['Metal'], F, (0, 1.0 + j * .27, .385), (.84, .018, .05), SLATE); [lathe(D['Ceramic'], F, [(.032, 1.012 + j * .27), (.034, 1.03 + j * .27), (.034, 1.16 + j * .27)], rnd.choice([RED, OCHRE, LIME, CYAN, IVORY, PINK, NAVY]), 8, (-.36 + i * .103, 0, .405)) for i in range(8)]; [box(D['Glow'], F, (-.36 + i * .103, .985 + j * .27, .415), (.05, .018, .008), rnd.choice([LIME, LIME, RED])) for i in range(8)]
    box(D['Metal'], F, (-.05, .32, .37), (.62, .22, .03), GRAPH, .01); box(D['Metal'], F, (.38, .70, .37), (.10, .22, .03), PEARL, .01); quad(D['Glow'], F, [(-.45, 1.785, .372), (.45, 1.785, .372), (.45, 1.86, .372), (-.45, 1.86, .372)], t); lamp(F, 0, 1.3, .85, 22, (.85, .95, 1)); solid_at(F, 0, 0, .58)
def phone(F):
    box(D['Paint'], F, (0, 2.32, 0), (.98, .26, .98), RED, .04); glow(F, (0, 2.32, .50), (.72, .14, .02), WHITE); [box(D['Paint'], F, (sx * .45, 1.1, sz * .45), (.07, 2.2, .07), RED, .01) for sx in (-1, 1) for sz in (-1, 1)]; [box(D['Paint'], F, (sx * .45, y, 0), (.05, .04, .86), RED) for sx in (-1, 1) for y in (.1, .8, 1.5, 2.15)]; [box(D['Paint'], F, (0, y, -.45), (.86, .04, .05), RED) for y in (.1, .8, 1.5, 2.15)]
    [D['Glazing'].add(F(np.array(q, float)), [[0, 1, 2, 3]], [[(0, 0), (1, 0), (1, 1), (0, 1)]], (1, 1, 1)) for q in ([(-.45, .1, -.43), (-.45, .1, .43), (-.45, 2.15, .43), (-.45, 2.15, -.43)], [(.45, .1, -.43), (.45, .1, .43), (.45, 2.15, .43), (.45, 2.15, -.43)])]; box(D['Paint'], F, (0, 1.25, -.32), (.40, .56, .20), GRAPH, .03); tube(D['Paint'], F, [(-.24, 1.42, -.2), (-.27, 1.28, -.18), (-.24, 1.14, -.2)], [.035, .02, .035], IVORY, 8); box(D['Metal'], F, (.05, 1.28, -.21), (.17, .2, .02), PEARL); lamp(F, 0, 2.1, 0, 14); solid_at(F, 0, 0, .66)
def post(x, z, h=4.7, arms=2, ax=0, w=85):
    """deco street lamp: fluted column, twin globes"""
    F = Frame((x, 0, z)); lathe(D['Metal'], F, [(.24, 0), (.24, .10), (.17, .16), (.15, .62), (.19, .68), (.09, .80), (.065, h - .5), (.11, h - .42), (.06, h - .30), (.045, h)], srgb('#2c3a38'), 14); a = (math.cos(ax), math.sin(ax))
    for s_ in ((-1, 1) if arms == 2 else (1,)):
        q = lambda r, y: (s_ * r * a[0], y, s_ * r * a[1]); tube(D['Metal'], F, [q(0, h - .1), q(.22, h + .20), q(.50, h + .22), q(.62, h + .02)], .028, srgb('#2c3a38'), 7); lathe(D['Metal'], F, [(.05, h + .06), (.19, h - .02), (.17, h - .05)], srgb('#2c3a38'), 14, q(.62, 0)); ball(D['Glow'], F, q(.62, h - .20), .19, srgb('#ffd9a0'), 14, 9); LAMPS.append((W1(F, *q(.62, h - .55)), w, (1, .72, .42)))
    SOLID.append((x, z, .28))
def planter(x, z, w=1.7, kind='hedge'):
    F = Frame((x, 0, z)); box(D['Stone'], F, (0, .24, 0), (w, .48, w), shade(STONE_, .9), .05); box(D['Soil'], F, (0, .46, 0), (w - .22, .06, w - .22), srgb('#33261b')); [box(D['Wood'], F, (0, .52, sg * (w / 2 + .02)), (w, .06, .36), TEAK, .012) for sg in (-1, 1)]; glow(F, (0, .05, 0), (w - .1, .03, w - .1), AMBER); SOLID.append((x, z, w * .62)); [B.anchors.append(('shrub', (x + (w * .27) * a, .46, z + (w * .27) * b), .58, rnd.random() * 6)) for a in (-1, 1) for b in (-1, 1)]
def tree(x, z, h=6.0, kind='cherry', seed=1, y=.45, spread=1.0):
    """trunk and boughs; leaves are cards placed at the anchors"""
    q = random.Random(seed); tint = srgb('#4a3a34' if kind == 'cherry' else '#5d5346')
    def grow(p, d, L, r, n):
        P_l = [p]; dd = np.array(d, float)
        for i in range(3): dd = dd + np.array([q.uniform(-.22, .22), .10, q.uniform(-.22, .22)]); dd /= np.linalg.norm(dd); P_l.append(P_l[-1] + dd * L / 3)
        tube(D['Bark'], WORLD, P_l, [r, r * .86, r * .74, r * .6], tint, 9 if n > 1 else 6, False); e = P_l[-1]
        if n == 0: B.anchors.append((kind, [float(v) for v in e], float(q.uniform(.95, 1.3) * spread), float(q.random() * 6))); return
        k = q.choice((2, 3)) if n > 1 else 3
        for i in range(k): a = 2 * PI * i / k + q.uniform(-.5, .5); o = q.uniform(.55, .95); v = dd * math.cos(o) + np.array([math.cos(a) * spread, .12, math.sin(a) * spread]) * math.sin(o); grow(e, v / np.linalg.norm(v), L * q.uniform(.62, .80), r * .6, n - 1)
        if n == 1: B.anchors.append((kind, [float(v) for v in e], float(1.05 * spread), float(q.random() * 6)))
    grow(np.array([x, y - .1, z], float), (q.uniform(-.1, .1), 1, q.uniform(-.1, .1)), h * .36, h * .030, 3)
def bench(x, z, face, w=1.7): F = ground(x, z, face); bench_seat(F, w, TEAK, True, GRAPH); [solid_at(F, q, 0, .32) for q in np.arange(-w / 2 + .25, w / 2, .4)]
def signal(x, z, face, arm=3.4):
    F = ground(x, z, face); tube(D['Metal'], F, [(0, 0, 0), (0, 5.2, 0)], [.10, .07], GRAPH, 10); tube(D['Metal'], F, [(0, 4.9, 0), (-arm, 5.1, 0)], .055, GRAPH, 8); SOLID.append((x, z, .2))
    for a, b in ((-arm + .2, 4.62), (-arm * .45, 4.62)): box(D['Paint'], F, (a, b, .02), (1.12, .38, .22), GRAPH, .05); [(lathe(D['Metal'], frame_along(F, (a - .34 + k * .34, b, .12), (0, 0, 1)), [(.14, 0), (.15, .12), (.143, .12), (.133, 0)], GRAPH, 14, close_bottom=False, close_top=False), quad(D['Signal'], F, [(a - .46 + k * .34, b - .12, .135), (a - .22 + k * .34, b - .12, .135), (a - .22 + k * .34, b + .12, .135), (a - .46 + k * .34, b + .12, .135)], ((k + .5) / 4, 0 if face[1] == 'x' else 1, 0))) for k in range(3)]
    box(D['Paint'], F, (.16, 2.5, 0), (.26, .54, .2), GRAPH, .03); [quad(D['Signal'], F, [(.06, b, .105), (.26, b, .105), (.26, b + .2, .105), (.06, b + .2, .105)], (c, 0 if face[1] == 'x' else 1, 1)) for b, c in ((2.52, .125), (2.28, .625))]
def bollards(pts): [(lathe(D['Metal'], WORLD, [(.09, 0), (.08, .06), (.07, .80), (.085, .84), (.05, .93)], GRAPH, 12, (x, 0, z)), lathe(D['Glow'], WORLD, [(.074, .68), (.078, .70), (.078, .74), (.074, .76)], AMBER, 12, (x, 0, z), close_bottom=False, close_top=False), SOLID.append((x, z, .14))) for x, z in pts]
def aboard(F, tint=TEAK): [box(D['Wood'], F.at(0, .5, sg * .16, rx=sg * .30), (0, 0, 0), (.56, 1.0, .03), tint, .006) for sg in (-1, 1)]; quad(D['Menu'], F.at(0, .52, .178, rx=.30), [(-.23, -.40, 0), (.23, -.40, 0), (.23, .40, 0), (-.23, .40, 0)], WHITE); solid_at(F, 0, 0, .36)
def bike(F, tint=TEAL):
    for z in (-.52, .52): lathe(D['Paint'], frame_along(F, (-.02, .34, z), (1, 0, 0)), [(.30, 0), (.34, .0), (.345, .02), (.34, .04), (.30, .04), (.30, .0)], GRAPH, 24, close_bottom=False, close_top=False); [tube(D['Metal'], F, [(0, .34, z), (0, .34 + math.sin(a) * .30, z + math.cos(a) * .30)], .003, PEARL, 3, False) for a in np.linspace(0, 2 * PI, 13)[:-1]]
    [tube(D['Paint'], F, q, .017, tint, 7) for q in ([(0, .34, -.52), (0, .44, -.06), (0, .80, .36)], [(0, .44, -.06), (0, .84, -.20)], [(0, .78, -.18), (0, .82, .34)], [(0, .34, -.52), (0, .76, -.18)], [(0, .34, .52), (0, .92, .34)])]; tube(D['Metal'], F, [(-.27, .98, .24), (-.12, 1.0, .33), (.12, 1.0, .33), (.27, .98, .24)], .013, PEARL, 7); box(D['Cloth'], F, (0, .90, -.21), (.15, .06, .25), GRAPH, .025); box(D['Wood'], F, (0, .92, .56), (.34, .20, .24), srgb('#a9814f'), .02); solid_at(F, 0, 0, .42)
def cone_(x, z): lathe(D['Paint'], WORLD, [(.19, 0), (.19, .03), (.13, .04), (.03, .62)], srgb('#e4602a'), 14, (x, 0, z)); lathe(D['Paint'], WORLD, [(.095, .26), (.075, .38)], IVORY, 14, (x, 0, z), close_bottom=False, close_top=False)
def busstop(x, z, face):
    F = ground(x, z, face); [tube(D['Metal'], F, [(a, 0, -.6), (a, 2.55, -.6)], .045, GRAPH, 8) for a in (-1.9, 1.9)]; box(D['Metal'], F, (0, 2.62, .05), (4.2, .10, 1.7), GRAPH, .03); glow(F, (0, 2.555, .05), (3.6, .02, .10), WHITE); lamp(F, -1, 2.3, .1, 34, (.9, .96, 1)); lamp(F, 1, 2.3, .1, 34, (.9, .96, 1)); D['Glazing'].add(F(np.array([(-1.85, .3, -.6), (1.0, .3, -.6), (1.0, 2.4, -.6), (-1.85, 2.4, -.6)], float)), [[0, 1, 2, 3]], [[(0, 0), (1, 0), (1, 1), (0, 1)]], (1, 1, 1))
    box(D['Metal'], F, (1.45, 1.35, -.58), (.95, 2.1, .16), GRAPH, .02); [quad(D['Poster'], Frame(W1(F, 1.45, 1.35, -.58 + sg * .085), F.m[0] * sg, F.m[1], F.m[2] * sg), [(-.42, -.96, 0), (.42, -.96, 0), (.42, .96, 0), (-.42, .96, 0)], WHITE, [(.5, 0), (.75, 0), (.75, 1), (.5, 1)]) for sg in (-1, 1)]; lamp(F, 1.45, 1.4, .3, 18); bench_seat(F.at(-.5, 0, -.25), 1.9, TEAK, False, GRAPH); [solid_at(F, a, c, .3) for a, c in ((-1.2, -.3), (-.6, -.3), (0, -.3), (1.45, -.55), (-1.9, -.6))]


# ---------- fountain with the moon ----------
def fountain():
    F = Frame((FT[0], 0, FT[1])); lathe(D['Stone'], F, [(5.2, 0), (5.25, .06), (5.05, .12), (5.05, .40), (5.30, .46), (5.30, .56), (4.62, .56), (4.62, .06)], shade(STONE_, 1.1), 72, close_bottom=False, close_top=False); lathe(D['Tile'], F, [(4.62, .06), (.01, .05)], srgb('#1c5a6e'), 72, close_bottom=False, close_top=False); lathe(D['Neon'], F, [(5.07, .385), (5.10, .40), (5.07, .415)], CYAN, 72, close_bottom=False, close_top=False); lathe(D['Neon'], F, [(4.60, .30), (4.57, .315), (4.60, .33)], CYAN, 72, close_bottom=False, close_top=False)
    lathe(D['Pool'], F, [(4.615, .42), (.01, .42)], WHITE, 48, close_bottom=False, close_top=False); lathe(D['Stone'], F, [(1.5, .06), (1.45, .5), (.62, .72), (.46, 1.2), (1.35, 1.52), (1.95, 1.60), (1.98, 1.70), (1.80, 1.70), (.9, 1.56), (.01, 1.55)], shade(STONE_, 1.1), 48, close_bottom=False); lathe(D['Pool'], F, [(1.84, 1.655), (.01, 1.660)], WHITE, 32, close_bottom=False, close_top=False); lathe(D['Neon'], F, [(1.90, 1.545), (1.93, 1.56), (1.90, 1.575)], CYAN, 48, close_bottom=False, close_top=False)
    [LAMPS.append((W1(F, math.cos(a) * 3.6, .9, math.sin(a) * 3.6), 46, (.30, .86, 1))) for a in np.linspace(0, 2 * PI, 9)[:-1]]; [LAMPS.append((W1(F, math.cos(a) * 5.7, .35, math.sin(a) * 5.7), 13, (.30, .86, 1))) for a in np.linspace(0, 2 * PI, 17)[:-1]]
    ball(D['Moon'], F, (0, 5.9, 0), 1.5, WHITE, 40, 26); LAMPS.extend([(W1(F, 1.9 * math.cos(a), 5.9 + e, 1.9 * math.sin(a)), 105, (1, .88, .68)) for a in np.linspace(.4, .4 + 2 * PI, 5)[:-1] for e in (-1.0, .9)])
    P_l = [(3.0 * math.sin(t), 5.6 - 3.55 * math.cos(t), 0) for t in np.linspace(-.15, 3.7, 44)]; r_ = [.05 + .20 * math.sin(PI * i / 43) ** .8 for i in range(44)]; tube(D['Metal'], F, P_l, r_, GOLD, 12); tube(D['Metal'], F, [(0, 7.36, 0), (-.2, 9.0, 0), (-1.55, 8.65, 0)], .018, GOLD, 5); box(D['Metal'], F, (-.4, 1.95, 0), (.5, .7, .5), GOLD, .06)
    SOLID.append((FT[0], FT[1], 5.3)); B.extras['fountain'] = [FT[0], .42, FT[1]]


# ---------- alley ----------
def paper_lantern(p, r=.17, tint=RED, hgt=1.25): lathe(D['Lantern'], Frame(p), [(r * .45, -r * hgt), (r * .85, -r * .8), (r, 0), (r * .85, r * .8), (r * .45, r * hgt)], tint, 14); [lathe(D['Metal'], Frame(p), [(r * .47, sg * r * hgt - .015), (r * .47, sg * r * hgt + .015)], GRAPH, 12) for sg in (-1, 1)]; tube(D['Metal'], Frame(p), [(0, r * hgt, 0), (0, r * hgt + .16, 0)], .006, GRAPH, 4)
def stoolr(F, tint=RED): lathe(D['Paint'], F, [(.17, .44), (.18, .47), (.16, .49)], tint, 16); [tube(D['Metal'], F, [(x, 0, z), (x * .7, .45, z * .7)], .011, PEARL, 5) for x in (-.15, .15) for z in (-.15, .15)]
def steamer(F, c): x, y, z = c; [lathe(D['Wood'], F, [(.20, y + i * .11), (.205, y + .02 + i * .11), (.20, y + .10 + i * .11)], srgb('#c39a5e'), 18, (x, 0, z)) for i in range(3)]; lathe(D['Wood'], F, [(.20, y + .33), (.14, y + .37), (.02, y + .38)], srgb('#a97f48'), 18, (x, 0, z)); STEAM.append(W1(F, x, y + .42, z))
def bowlr(F, c): x, y, z = c; lathe(D['Ceramic'], F, [(.05, y), (.09, y + .05), (.105, y + .08), (.098, y + .08)], rnd.choice([IVORY, NAVY, RUST]), 14, (x, 0, z)); lathe(D['Paint'], F, [(.095, y + .068), (.01, y + .072)], srgb('#b06a2a'), 12, (x, 0, z), close_bottom=False)
def stall(x, z, face, tint=srgb('#d4572a')):
    """pojangmacha: a tarpaulin tent over a cart, steam, stools"""
    F = ground(x, z, face); W, Dp = 4.2, 2.6; [tube(D['Metal'], F, [(a, 0, c), (a, 2.2 if c > 0 else 2.45, c)], .025, PEARL, 6) for a in (-W / 2, W / 2) for c in (-Dp / 2, Dp / 2)]
    sheet(D['Tarp'], F, lambda u, v: ((u - .5) * (W + .3), 2.22 + .55 * math.sin(PI * v) ** .7 - .05 * abs(math.sin(u * PI * 4)), (v - .5) * -(Dp + .3)), 16, 10, tint, 4, 3); [sheet(D['Tarp'], F, lambda u, v, a=a, sg=sg: (a + sg * .03 * math.sin(v * 22), .55 + u * 1.72, (v - .5) * Dp * sg), 4, 14, tint, 2, 3) for a, sg in ((-W / 2 - .05, 1), (W / 2 + .05, -1))]; sheet(D['Tarp'], F, lambda u, v: ((u - .5) * W, .1 + v * 2.3, -Dp / 2 - .04 + .03 * math.sin(u * 30)), 22, 4, tint, 4, 3)
    sheet(D['Tarp'], F, lambda u, v: ((u - .5) * (W + .3), 2.24 - v * (.30 + .05 * abs(math.sin(u * PI * 7))), Dp / 2 + .17 + .02 * math.sin(u * 40)), 42, 2, vary(CREAM, .05), 4, .4, True)
    box(D['Wood'], F, (0, .46, -.10), (3.5, .92, .75), TEAK, .02); box(D['Metal'], F, (0, .94, -.12), (3.7, .05, 1.0), PEARL, .012); box(D['Wood'], F, (0, .80, .50), (3.7, .05, .34), srgb('#a9814f'), .01); steamer(F, (-1.35, .97, -.25)); steamer(F, (-.85, .97, -.32)); box(D['Metal'], F, (.25, 1.03, -.2), (1.0, .13, .60), GRAPH, .01); box(D['Glow'], F, (.25, 1.10, -.2), (.90, .02, .50), srgb('#c23c10'))
    [tube(D['Wood'], F, [(-.15 + i * .1, 1.12, -.45), (-.15 + i * .1, 1.12, .12)], .012, srgb('#8a4a24'), 5) for i in range(9)]; [bowlr(F, (a, .83, .50)) for a in (-1.4, -.6, .3, 1.2)]; lathe(D['Metal'], F, [(.24, .97), (.25, 1.18), (.23, 1.18), (.01, 1.12)], PEARL, 20, (1.35, 0, -.2)); STEAM.append(W1(F, 1.35, 1.2, -.2)); STEAM.append(W1(F, .25, 1.15, -.2)); [stoolr(F.at(a, 0, 1.0)) for a in (-1.4, -.6, .3, 1.2)]; [solid_at(F, a, 1.0, .2) for a in (-1.4, -.6, .3, 1.2)]
    [(ball(D['Glow'], F, (a, 2.02, .1), .06, AMBER, 10, 7), tube(D['Metal'], F, [(a, 2.08, .1), (a, 2.6, .1)], .006, GRAPH, 4), lamp(F, a, 1.88, .1, 46, (1, .66, .34))) for a in (-1.2, .1, 1.3)]; [paper_lantern(W1(F, a, 1.80, Dp / 2 + .34), .15) for a in (-1.7, -.85, .85, 1.7)]; [lamp(F, a, 1.7, Dp / 2 + .7, 12, (1, .32, .18)) for a in (-1.3, 1.3)]; signh(F, '포장마차', 1.9, 2.42, Dp / 2 + .30, watts=14); RECTS.append(sorted_rect(F, -W / 2 - .1, W / 2 + .1, -Dp / 2 - .1, .70))
def ramen(F, a0, a1):
    """open counter in the alley wall; F faces the alley"""
    G = F.at((a0 + a1) / 2, 0, 0); w = a1 - a0; d = 3.0; plate(D['Wood'], G, (-w / 2, 0, 0), (w, 0, 0), (0, .98, 0), TEAK, 1.0); plate(D['Plaster'], G, (-w / 2, 2.55, 0), (w, 0, 0), (0, G0 - 2.70, 0), shade(CREAM, .7), 1.0); [box(D['Wood'], G, (sg * (w / 2 - .1), 1.5, .04), (.22, 3.0, .24), shade(TEAK, .6), .02) for sg in (-1, 1)]; plate(D['Wood'], G, (-w / 2, 0, -d), (w, 0, 0), (0, 3.4, 0), srgb('#a9814f'), 1.0)
    for sg in (-1, 1): plate(D['Wood'], G, *(((-w / 2, 0, 0), (0, 0, -d), (0, 3.4, 0)) if sg < 0 else ((w / 2, 0, -d), (0, 0, d), (0, 3.4, 0))), srgb('#a9814f'), 1.0)
    plate(D['Plaster'], G, (-w / 2, 3.2, -d), (w, 0, 0), (0, 0, d), shade(CREAM, .5), 1.2); box(D['Wood'], G, (0, 1.0, .18), (w - .1, .07, .62), srgb('#c39a5e'), .015); box(D['Metal'], G, (0, .82, -1.15), (w - .8, .10, .8), PEARL, .01); box(D['Metal'], G, (0, .41, -1.15), (w - .9, .80, .7), SLATE, .01)
    for a in (-1.9, -1.1, 1.0): lathe(D['Metal'], G, [(.27, .87), (.28, 1.25), (.26, 1.25), (.02, 1.18)], PEARL, 22, (a, 0, -1.15)); STEAM.append(W1(G, a, 1.28, -1.15))
    shelves(G, -w / 2 + .2, w / 2 - .2, -d + .18, .28, [1.5, 1.95, 2.4], 'bottles', TEAK, False, 2.75); [bowlr(G, (a, .87, -.95)) for a in (-.4, -.1, .2)]; [bowlr(G, (a, 1.035, .2)) for a in (-2.2, -.2, 1.5)]; [(lathe(D['Metal'], G, [(.02, 1.035), (.035, 1.13), (.03, 1.13)], RED, 10, (a, 0, .02))) for a in (-1.2, .6, 2.2)]
    for i in range(6): a = -w / 2 + .5 + i * (w - 1) / 5; sheet(D['Cloth'], G, lambda u, v, a=a: (a + (u - .5) * .84, 2.62 - v * .55, .10 + .03 * math.sin(u * 6 + a * 3) * v), 5, 3, NAVY if i % 2 else shade(NAVY, .8), 1, .6, True); tube(D['Wood'], G, [(-w / 2, 2.62, .1), (w / 2, 2.62, .1)], .018, TEAK, 6)
    [(paper_lantern(W1(G, a, 2.28, -.6), .15, WHITE), lamp(G, a, 2.0, -.6, 40, (1, .72, .42))) for a in (-1.8, 0, 1.8)]; [(paper_lantern(W1(G, a, 2.75, .55), .24, RED), lamp(G, a, 2.6, .95, 20, (1, .30, .18))) for a in (-w / 2 + .1, w / 2 - .1)]; signh(G, '달빛라멘', 3.6, 3.0, .22, watts=34); [(stoolr(G.at(a, 0, .85), RUST), solid_at(G, a, .85, .2)) for a in (-2.2, -1.3, -.3, .6, 1.5, 2.4)]
def alley():
    M = FF('+x', -11); X = lambda z: -z     # gateway on the avenue
    for z in (41.12, 45.48): box(D['Wood'], M, (X(z), 2.6, .30), (.24, 5.2, .24), RUST, .03); box(D['Stone'], M, (X(z), .2, .30), (.42, .4, .42), PEARL, .03)
    box(D['Wood'], M, (-43.3, 5.05, .30), (5.6, .22, .32), RUST, .03); box(D['Wood'], M, (-43.3, 5.42, .30), (6.0, .14, .60), shade(RUST, .5), .03); signh(M, '별빛 골목', 3.4, 3.98, .46, -43.3, 34); [(paper_lantern(W1(M, a, 4.42, .42), .24, AMBER), lamp(M, a, 4.2, .9, 16)) for a in (-45.4, -41.2)]
    W2_, W1_ = FF('-z', 45.6), FF('+z', 41); neon(W2_, [(12.2, 3.1, .07), (14.6, 3.1, .07), (14.3, 3.4, .07)], CYAN); neon(W2_, [(14.6, 3.1, .07), (14.3, 2.8, .07)], CYAN); [neon(W2_, arc(16.4 + i * .55, 2.9, .2, 0, 360, 18, .07), (PINK, AMBER, LIME)[i]) for i in range(3)]; lamp(W2_, 13.5, 3, .6, 14, (.3, .9, 1)); lamp(W2_, 17, 2.9, .6, 14, (1, .5, .6))
    neon(W1_, [(-18.2 + math.cos(t) * .42 * (1 + .0 * t), 2.9 + math.sin(t) * .34, .07) for t in np.linspace(0, 2 * PI, 25)], PINK); [neon(W1_, [(-18.2 + sg * .38, 3.05, .07), (-18.2 + sg * .34, 3.42, .07), (-18.2 + sg * .12, 3.22, .07)], PINK) for sg in (-1, 1)]; [neon(W1_, [(-18.2 + sg * .10, 2.86, .07), (-18.2 + sg * .52, 2.90 + e, .07)], CYAN, .010) for sg in (-1, 1) for e in (-.06, .06)]; lamp(W1_, -18.2, 2.9, .7, 18, (1, .4, .7))
    for F, a, k in ((W1_, -12.4, 0), (W1_, -20.8, 2), (W1_, -26.0, 1), (W2_, 12.2, 3), (W2_, 19.6, 1), (W2_, 26.2, 0)): quad(D['Poster'], F, [(a - .33, 1.0, .015), (a + .33, 1.0, .015), (a + .33, 1.99, .015), (a - .33, 1.99, .015)], (.8, .8, .8), [(k / 4, 0), (k / 4 + .25, 0), (k / 4 + .25, 1), (k / 4, 1)])
    AN, AS = FF('+z', 41), FF('-z', 45.6); ramen(AS, 29.4, 36.2); blank(AS, 29, 29.4, 'Plaster', ROSE); blank(AS, 36.2, 36.6, 'Plaster', ROSE); stall(-34.6, 42.4, '+z')
    for F, a, nm, h, b in ((AN, -14.2, '재즈', 2.2, 4.6), (AN, -19.6, '만화방', 3.0, 5.0), (AN, -25.4, '칵테일', 2.6, 4.7), (AN, -30.8, '노래방', 3.2, 4.8), (AS, 13.2, '당구장', 3.0, 4.9), (AS, 18.6, '심야식당', 3.2, 4.6), (AS, 24.8, '국수', 2.4, 4.5), (AS, 38.0, '수선집', 2.4, 4.6)): signv(F.at(a, 0, 0), nm, h, b, .22, watts=26)
    for i, x in enumerate(np.arange(-14, -38, -4.2)):   # strings of lanterns
        P_l = [np.array((x + .5 * math.sin(i), 4.9, 41.1)) * (1 - t) + np.array((x - .5, 4.7, 45.5)) * t - np.array((0, math.sin(t * PI) * .55, 0)) for t in np.linspace(0, 1, 13)]; tube(D['Metal'], WORLD, P_l, .008, GRAPH, 4)
        for k in (2, 5, 7, 10): q = P_l[k] - np.array((0, .42, 0)); t = (RED, AMBER, RED, WHITE)[(k + i) % 4]; paper_lantern(tuple(q), .19, t); LAMPS.append((q - [0, .5, 0], 17, (1, .36, .20) if t is RED else (1, .74, .44)))
    [vending(ground(x, 41.42, '+z'), k) for x, k in ((-16.6, 0), (-17.7, 3), (-22.4, 1))]; [vending(ground(-39.55, z, '+x'), k) for z, k in ((42.0, 2),)]
    for x, z, r in ((-12.6, 45.1, 0), (-22.2, 45.1, 1), (-27.6, 41.5, 2)): [crate(ground(x + i * .56, z, '-z').at(0, j * .28, 0), (.5, .26, .34), None, vary(rnd.choice([RED, OCHRE, TEAL]), .1)) for i in range(2) for j in range(2 - i + r % 2)]; SOLID.append((x + .28, z, .52))
    [(lathe(D['Metal'], WORLD, [(.19, 0), (.20, .05), (.20, .55), (.14, .62), (.05, .64)], PEARL, 16, (x, 0, 45.2)), SOLID.append((x, 45.2, .24))) for x in (-15.0, -15.45, -23.9)]; [bike(ground(x, 41.8, '+x').at(0, 0, 0, ry=.25), t) for x, t in ((-23.9, TEAL),)]; [ac(AN, a, b) for a, b in ((-15.6, 2.9), (-21.2, 3.2), (-28.6, 3.0))]; [ac(AS, a, b) for a, b in ((15.6, 3.0), (22.0, 3.1))]
    for a, F in ((-12.0, AN), (-24.0, AN), (16.8, AS), (28.7, AS)): tube(D['Metal'], F, [(a, .1, .08), (a, 12, .08)], .05, SLATE, 8); [box(D['Metal'], F, (a, y, .05), (.16, .05, .12), GRAPH) for y in (1.2, 3.4, 5.6, 7.8)]
    [B.anchors.append(('shrub', (x, .02, 45.25), .7, x)) for x in (-26.0, -26.5)]; [lathe(D['Ceramic'], WORLD, [(.13, 0), (.19, .24), (.17, .24)], COPPER, 12, (x, 0, 45.25)) for x in (-26.0, -26.5)]


# ---------- roof terrace: the cat bar ----------
def terrace():
    y = TERR - .02; T = Frame((-26, y, 7.5)); [D['Glazing'].add(np.array(q, float), [[0, 1, 2, 3]], [[(0, 0), (1, 0), (1, 1), (0, 1)]], (1, 1, 1)) for q in ([(-18.3, y + .5, -.7), (-18.3, y + .5, 15.7), (-18.3, y + 1.25, 15.7), (-18.3, y + 1.25, -.7)],)]; box(D['Metal'], WORLD, (-18.3, y + 1.28, 7.5), (.10, .05, 16.4), GOLD, .01); [box(D['Metal'], WORLD, (-18.3, y + .9, z), (.05, .75, .06), GOLD) for z in np.linspace(-.6, 15.6, 12)]
    K = Frame((-31.6, y, 7.5), (0, 0, -1), (0, 1, 0), (1, 0, 0)); box(D['Wood'], K, (0, 1.6, -1.0), (7.6, 3.2, .14), TEAK, .02); shelves(K, -3.4, 3.4, -.76, .28, [1.15, 1.6, 2.05, 2.5], 'bottles', TEAK, False, 2.9); [glow(K, (0, b, -.88), (6.8, .02, .03), PINK) for b in (1.13, 1.58, 2.03, 2.48)]; [lamp(K, a, 2.0, -.2, 30, (1, .42, .70)) for a in (-2.4, 0, 2.4)]
    box(D['Wood'], K, (0, .52, .75), (6.6, 1.04, .55), shade(TEAK, .7), .02); box(D['Stone'], K, (0, 1.08, .78), (6.9, .06, .78), IVORY, .015); glow(K, (0, .96, 1.05), (6.5, .03, .03), AMBER); [lamp(K, a, .8, 1.4, 12, (1, .7, .4)) for a in (-2.2, 0, 2.2)]; RECTS.append(sorted_rect(K, -3.8, 3.8, -1.2, 1.16)); [(lathe(D['Metal'], K, [(.20, 0), (.20, .02), (.03, .05), (.03, .70)], GOLD, 16, (a, 0, 1.55)), lathe(D['Cloth'], K, [(.19, .70), (.20, .75), (.17, .79)], ROSE, 16, (a, 0, 1.55)), solid_at(K, a, 1.55, .22)) for a in (-2.6, -1.7, -.8, .8, 1.7, 2.6)]
    box(D['Wood'], K, (0, 3.24, .1), (8.0, .10, 2.7), TEAK, .02); [tube(D['Wood'], K, [(a, 0, 1.3), (a, 3.2, 1.3)], .05, TEAK, 8) for a in (-3.8, 3.8)]; signh(K, '고양이 바', 3.8, 3.36, 1.36, watts=50); [(ball(D['Glow'], K, (a, 2.45, .8), .07, AMBER, 10, 7), tube(D['Metal'], K, [(a, 2.5, .8), (a, 3.2, .8)], .006, GRAPH, 4), lamp(K, a, 2.2, .8, 22)) for a in (-2.7, -1.35, 0, 1.35, 2.7)]; [lathe(D['Glass'], K, [(.03, 1.11), (.006, 1.16), (.006, 1.22), (.05, 1.30), (.045, 1.38)], WHITE, 12, (a, 0, .9)) for a in (-2.4, -1.9, .4, 1.6)]
    for x, z, a in ((-23.2, 3.4, .5), (-22.6, 11.8, 2.4)):   # sofas around low tables
        S = Frame((x, y, z)).at(0, 0, 0, ry=a); [(box(D['Cloth'], S.at(0, 0, 0, ry=q).at(0, .24, -1.35), (0, 0, 0), (1.9, .34, .80), t, .09), box(D['Cloth'], S.at(0, 0, 0, ry=q).at(0, .58, -1.70), (0, 0, 0), (1.9, .50, .22), t, .09), [box(D['Cloth'], S.at(0, 0, 0, ry=q).at(sg * .62, .56, -1.48, rx=-.3), (0, 0, 0), (.42, .40, .13), vary(rnd.choice([OCHRE, TEAL, ROSE]), .1), .05) for sg in (-1, 1)], [solid_at(S.at(0, 0, 0, ry=q), e, -1.4, .45) for e in (-.6, 0, .6)]) for q, t in ((0, shade(RUST, .55)), (PI / 2, shade(TEAL, .8)))]; box(D['Wood'], S, (0, .34, 0), (1.1, .06, .8), TEAK, .02); [box(D['Wood'], S, (sx * .46, .16, sz * .3), (.05, .32, .05), TEAK) for sx in (-1, 1) for sz in (-1, 1)]; solid_at(S, 0, 0, .55); lantern(S.at(.2, .37, 0), 14, .8, hang=False)
    [strand((x0, y + 3.5, z0), (x1, y + 3.4, z1), 0.5, 12, watts=18) for x0, z0, x1, z1 in ((-29.8, 1.0, -18.9, .2), (-29.8, 5.0, -18.9, 5.2), (-29.8, 10.0, -18.9, 10.2), (-29.8, 14.4, -18.9, 15.2))]; [tube(D['Metal'], WORLD, [(-18.8, y, z), (-18.8, y + 3.5, z)], .035, GRAPH, 7) for z in (.2, 5.2, 10.2, 15.2)]; [tube(D['Metal'], WORLD, [(-29.8, y, z), (-29.8, y + 3.6, z)], .035, GRAPH, 7) for z in (1.0, 14.4)]
    for x, z in ((-19.6, 1.0), (-19.6, 7.6), (-19.6, 14.3), (-25.6, .6), (-25.8, 14.6), (-31.6, .8), (-31.8, 14.4)): box(D['Wood'], WORLD, (x, y + .28, z), (.95, .56, .95), TEAK, .02); box(D['Soil'], WORLD, (x, y + .55, z), (.84, .04, .84), srgb('#33261b')); SOLID.append((x, z, .56)); B.anchors.append(('bamboo' if x < -19.7 else 'shrub', (x, y + .55, z), 1.0, x + z))
    box(D['Concrete'], WORLD, (-32.0, y + 1.3, 15.0), (3.2, 2.6, 1.6), shade(TEAL, .8), .03); glow(WORLD, (-31, y + 2.2, 14.18), (.3, .12, .06), AMBER)
log('layout')


# ================= things that move =================
def car(D_, kind='sedan', tint=NAVY):
    """+z is forward; the wheels are a node of their own"""
    P_, M_, G_ = D_['Paint'], D_['Metal'], D_['Glow']; F = WORLD
    if kind == 'bus':
        loft(P_, F, [(-4.9, 1.10, 1.20, 1.72, 9), (-4.75, 1.22, 1.32, 1.72, 9), (0, 1.25, 1.34, 1.72, 10), (4.6, 1.23, 1.32, 1.72, 9), (4.9, 1.10, 1.18, 1.68, 8)], lambda z, x, y: tint if y < 1.25 or y > 2.72 else IVORY, 32, 3)
        for sg in (-1, 1): quad(D_['Cabin'], F, [(sg * 1.262, 1.42, -4.3 * sg * -1), (sg * 1.262, 1.42, 4.3 * sg * -1), (sg * 1.262, 2.62, 4.3 * sg * -1), (sg * 1.262, 2.62, -4.3 * sg * -1)], WHITE, [(0, 0), (1, 0), (1, 1), (0, 1)]); [box(M_, F, (sg * 1.265, 2.02, z), (.03, 1.24, .08), GRAPH) for z in np.linspace(-4.3, 4.3, 8)]; box(P_, F, (sg * 1.26, .66, 0), (.02, .06, 9.2), shade(tint, .5))
        quad(D_['Glass'], F, [(-1.06, 1.35, 4.91), (1.06, 1.35, 4.91), (1.06, 2.60, 4.90), (-1.06, 2.60, 4.90)], WHITE); quad(D_['Next'], F, [(-.8, 2.66, 4.90), (.8, 2.66, 4.90), (.8, 2.94, 4.86), (-.8, 2.94, 4.86)], WHITE); quad(D_['Glass'], F, [(1.0, 1.55, -4.915), (-1.0, 1.55, -4.915), (-1.0, 2.55, -4.905), (1.0, 2.55, -4.905)], WHITE); box(P_, F, (0, 1.02, -4.90), (1.5, .44, .06), shade(tint, .6), .02); [box(M_, F, (0, y, -4.94), (1.3, .02, .02), GRAPH) for y in (.90, .97, 1.04, 1.11)]; box(M_, F, (0, .66, -4.90), (2.0, .16, .14), GRAPH, .03); box(P_, F, (0, .66, -4.98), (.50, .13, .02), IVORY); box(D_['Tail'], F, (0, 2.74, -4.89), (.7, .05, .03), RED); lights = (.86, .74, 4.86, .30, .16); tail = (.92, 1.0, -4.90, .20, .42); ax, wx, wr = 3.1, 1.06, .46
    else:
        van = kind == 'van'; L = .1 if van else 0
        loft(P_, F, [(-2.30, .74, .20, .64, 5), (-2.16, .87, .30, .63, 5), (-1.4, .92, .335, .63, 5), (0, .93, .325, .61, 5), (1.3, .92, .30, .59, 5), (2.02, .87, .25, .56, 5), (2.32, .74, .16, .50, 4)], tint, 28, 4); box(P_, F, (0, .33, 0), (1.78, .12, 3.9), GRAPH, .04)
        cab = [(-2.2, .74, .30, 1.10, 5), (-2.05, .80, .56, 1.32, 6), (0, .82, .60, 1.36, 6), (.75, .78, .50, 1.30, 5), (1.45, .70, .06, .90, 4)] if van else [(-1.78, .62, .05, .92, 4), (-1.05, .72, .36, 1.02, 4), (-.2, .74, .44, 1.04, 4), (.35, .72, .40, 1.03, 4), (1.12, .66, .05, .88, 4)]
        loft(D_['Glass'], F, cab, WHITE, 28, 4); h, z0, z1 = (1.93, -2.0, .65) if van else (1.455, -.98, .26); loft(P_, F, [(z0, .50, .02, h - .05, 5), (z0 + .12, .70 if not van else .79, .045, h - .03, 5), ((z0 + z1) / 2, .71 if not van else .80, .05, h, 5), (z1 - .12, .69 if not van else .76, .045, h - .03, 5), (z1, .50, .02, h - .06, 5)], tint, 24, 3)
        for sg in (-1, 1):
            tube(P_, F, [(sg * .70, .90, 1.10), (sg * .69, h - .06, z1 - .03)], .035, tint, 6); tube(P_, F, [(sg * .64, .92, -1.72 if not van else -2.12), (sg * .67, h - .06, z0 + .03)], .05, tint, 6); box(P_, F, (sg * .745 if not van else sg * .80, 1.16, -.30), (.03, .56 if not van else 1.0, .07), tint, .01); box(M_, F, (sg * .90, .90, -.30), (.03, .03, 2.4), PEARL, .008); box(P_, F, (sg * .99, 1.02, .78), (.17, .13, .10), tint, .035); [box(M_, F, (sg * .925, .78, z), (.03, .03, .17), PEARL, .008) for z in (-.95, .12)]; [box(P_, F, (sg * .931, .62, z), (.006, .50, .012), GRAPH) for z in (-1.2, -.28, .74)]
            for z in (-1.42, 1.42): lathe(P_, frame_along(F, (sg * .905, .335, z), (sg, 0, 0)), [(.415, 0), (.40, .025), (.02, .026)], (.004, .004, .005), 24, close_bottom=False)
        box(M_, F, (0, .50, 2.30), (.86, .16, .05), GRAPH, .02); [box(M_, F, (0, y, 2.325), (.84, .014, .02), PEARL) for y in (.45, .50, .55)]; box(M_, F, (0, .34, 2.26), (1.5, .08, .12), PEARL, .02); box(M_, F, (0, .36, -2.27), (1.5, .08, .10), PEARL, .02); [box(P_, F, (0, .60 if z < 0 else .40, z), (.44, .10, .02), IVORY) for z in (-2.315, 2.34)]
        lights = (.62, .60, 2.23, .26, .12); tail = (.62, .74, -2.25, .30, .10); ax, wx, wr = 1.42, .82, .335
        if kind == 'taxi': box(D_['SignT'], F, (0, h + .14, -.36), (.56, .19, .15), WHITE, .03); box(M_, F, (0, h + .03, -.36), (.62, .04, .20), GRAPH, .01); [box(P_, F, (sg * .934, .74, -.3), (.004, .10, 3.0), CREAM) for sg in (-1, 1)]
    for sg in (-1, 1): box(G_, F, (sg * lights[0], lights[1], lights[2]), (lights[3], lights[4], .10), WHITE, .03); box(D_['Tail'], F, (sg * tail[0], tail[1], tail[2]), (tail[3], tail[4], .06), RED, .015)
    return ax, wx, wr
def wheel(D_, r=.335): W = frame_along(WORLD, (-.11, 0, 0), (1, 0, 0)); lathe(D_['Tyre'], W, [(r * .62, .0), (r * .95, .01), (r, .05), (r, .17), (r * .95, .21), (r * .62, .22)], (.012, .012, .014), 28, close_bottom=False, close_top=False); [lathe(D_['Metal'], W, [(r * .64, y), (r * .58, y + e), (r * .20, y + e * 1.4), (.02, y + e)], PEARL, 20) for y, e in ((.19, .02), (.03, -.02))]; [box(D_['Metal'], W.at(0, .20, 0, ry=a).at(0, 0, r * .36), (0, 0, 0), (.045, .03, r * .44), PEARL, .008) for a in np.linspace(0, 2 * PI, 6)[:-1]]
def train(D_, nose):
    """one carriage, 9.6 m; y = 0 is the top of the beam"""
    base = lambda z, x, y: (NAVY if y < .25 else IVORY) if z < 3.7 or y < 1.05 or y > 2.72 else (.006, .008, .012); e = 7
    loft(D_['Paint'], WORLD, [(-4.72, 1.38, 1.95, 1.25, e), (-4.6, 1.45, 2.05, 1.27, e), (0, 1.46, 2.06, 1.28, e)] + ([(3.2, 1.46, 2.05, 1.27, 6), (4.4, 1.36, 1.84, 1.10, 4), (5.4, 1.12, 1.40, .80, 3), (6.1, .60, .75, .45, 2.6)] if nose else [(4.6, 1.45, 2.05, 1.27, e), (4.72, 1.38, 1.95, 1.25, e)]), base, 44, 4)
    for sg in (-1, 1):
        x = sg * 1.468; z0, z1 = -4.3, (3.3 if nose else 4.3); quad(D_['Cabin'], WORLD, [(x, 1.15, z0 if sg < 0 else z1), (x, 1.15, z1 if sg < 0 else z0), (x, 2.65, z1 if sg < 0 else z0), (x, 2.65, z0 if sg < 0 else z1)], WHITE, [(0, 0), (1, 0), (1, 1), (0, 1)]); [box(D_['Paint'], WORLD, (x, 1.9, z), (.04, 1.7, .16), IVORY, .015) for z in np.linspace(z0, z1, 6)]; [box(D_['Paint'], WORLD, (x, y, (z0 + z1) / 2), (.04, .10, z1 - z0 + .16), IVORY, .015) for y in (1.12, 2.68)]
        for d in (-2.0, 1.8): box(D_['Metal'], WORLD, (x + sg * .008, 1.55, d), (.03, 2.3, 1.36), PEARL, .01); quad(D_['Cabin'], WORLD, [(x + sg * .03, 1.25, d + sg * .52), (x + sg * .03, 1.25, d - sg * .52), (x + sg * .03, 2.5, d - sg * .52), (x + sg * .03, 2.5, d + sg * .52)], WHITE, [(.4, 0), (.52, 0), (.52, 1), (.4, 1)]); box(D_['Metal'], WORLD, (x + sg * .026, 1.55, d), (.012, 2.3, .03), GRAPH)
        for y, t in ((.62, PINK), (.44, CYAN)): box(D_['Neon'], WORLD, (sg * 1.462, y, -.4 if nose else 0), (.03, .06, 8.0 if nose else 9.0), t)
    box(D_['Metal'], WORLD, (0, 3.36, -.5), (1.7, .16, 5.0), PEARL, .05); box(D_['Metal'], WORLD, (0, 1.3, -4.78), (1.5, 2.4, .20), GRAPH, .04)
    if nose: [(box(D_['Glow'], WORLD, (sg * .78, .62, 5.42), (.34, .10, .16), WHITE, .03), box(D_['Tail'], WORLD, (sg * .50, .40, 5.80), (.22, .06, .12), RED, .02)) for sg in (-1, 1)]; quad(D_['Next'], WORLD, [(-.62, 2.60, 4.56), (.62, 2.60, 4.56), (.62, 2.86, 4.34), (-.62, 2.86, 4.34)], WHITE)
    else: box(D_['Metal'], WORLD, (0, 1.3, 4.78), (1.5, 2.4, .20), GRAPH, .04)
def airship(D_):
    R_ = 5.0; prof = [(-19, .3), (-18, 1.5), (-15, 3.0), (-10, 4.4), (-4, 5.0), (3, 5.0), (9, 4.5), (14, 3.3), (17.5, 1.7), (19, .3)]
    loft(D_['Hull'], WORLD, [(z, r, r, 0, 2) for z, r in prof], lambda z, x, y: ROSE if abs(math.atan2(y, abs(x))) > 1.02 and y > 0 else NAVY if math.atan2(y, abs(x)) < -.66 else CREAM, 48, 4)
    for z, r in ((-13.5, 3.52), (-6.5, 4.86), (0, 5.04), (6.5, 4.80), (13, 3.66)): lathe(D_['Metal'], frame_along(WORLD, (0, 0, z - .05), (0, 0, 1)), [(r, 0), (r + .05, .05), (r, .10)], GOLD, 60, close_bottom=False, close_top=False)
    for a in (PI / 4, 3 * PI / 4, 5 * PI / 4, 7 * PI / 4):
        F = Frame(); F.m = rot(0, 0, a) @ F.m; V = [(1.7, t, -17.6) for t in (-.12, .12)] + [(5.6, t * .5, -19.0) for t in (-.12, .12)] + [(5.6, t * .5, -15.6) for t in (-.12, .12)] + [(2.6, t, -12.4) for t in (-.12, .12)]; solid(D_['Hull'], F, V, [[0, 2, 4, 6], [1, 7, 5, 3], [0, 1, 3, 2], [2, 3, 5, 4], [4, 5, 7, 6], [6, 7, 1, 0]], [[(0, 0)] * 4] * 6, ROSE); ball(D_['Glow'], F, (5.62, 0, -17.2), .13, RED if a < PI else CYAN, 8, 6)
    for sg in (-1, 1): sheet(D_['Ad'], WORLD, lambda u, v: (sg * (5.0 * math.sqrt(max(0, 1 - ((abs(.5 - u) * 14.6) / 26) ** 2)) + .07) * math.cos((v - .5) * .92), 5.1 * math.sin((v - .5) * .92), (u - .5) * -14.6 * sg - .5), 24, 8, WHITE)
    loft(D_['Paint'], WORLD, [(-4.4, .5, .5, -5.9, 4), (-3.8, 1.1, 1.0, -5.9, 5), (0, 1.25, 1.1, -5.9, 6), (3.6, 1.15, 1.05, -5.9, 5), (4.9, .7, .6, -5.8, 3)], lambda z, x, y: NAVY if y < -6.2 else CREAM, 28, 4)
    for sg in (-1, 1): quad(D_['Cabin'], WORLD, [(sg * 1.27, -6.1, 3.4 * sg), (sg * 1.27, -6.1, -3.4 * sg), (sg * 1.24, -5.2, -3.4 * sg), (sg * 1.24, -5.2, 3.4 * sg)], WHITE); tube(D_['Metal'], WORLD, [(sg * 1.0, -5.6, -2.6), (sg * 3.9, -4.9, -3.2)], .10, SLATE, 7); lathe(D_['Paint'], frame_along(WORLD, (sg * 4.0, -4.9, -4.5), (0, 0, 1)), [(.10, 0), (.55, .5), (.62, 1.4), (.40, 2.2), (.05, 2.5)], NAVY, 18); lathe(D_['Metal'], frame_along(WORLD, (sg * 4.0, -4.9, -4.0), (0, 0, 1)), [(1.10, 0), (1.18, .3), (1.10, .6)], GOLD, 32, close_bottom=False, close_top=False)
    ball(D_['Glow'], WORLD, (0, 0, 19.1), .16, WHITE, 8, 6); ball(D_['Glow'], WORLD, (0, -7.1, 0), .18, RED, 8, 6)
log('movers')


# ================= assembly =================
def street():
    for x, z in ((-14, -13), (14, -13), (-14, 11), (6.8, 13.2)): post(x, z, 5.0, 2, .6, 110)
    for x in (-36, -21, 29.5, 38): post(x, 17.1, 5.4, 1, PI / 2)
    for x in (-34, -18, 18, 34): post(x, 27.9, 5.4, 1, -PI / 2)
    for i, z in enumerate((34.5, 48, 60, 72, 84, 96)): post(7.45, z, 5.4, 1, PI); post(-7.45, z + (4 if i else 2.5), 5.4, 1, 0)
    for i, (x, z) in enumerate(((-12.6, -8.6), (-12.6, 4.6), (12.6, -8.6), (12.6, 2.2))): planter(x, z, 2.3); tree(x, z, 5.6, 'cherry', 11 + i)
    for i, z in enumerate((39.6, 53, 65.5, 78, 90)):
        for sg in (-1, 1):
            if sg < 0 and i == 0: continue
            x = sg * 8.0; tree(x, z + sg * 1.2, 6.4, 'ginkgo', 40 + i * 2 + sg, .05); lathe(D['Metal'], WORLD, [(.95, .0), (.95, .02), (.28, .02)], GRAPH, 28, (x, 0, z + sg * 1.2), close_bottom=False, close_top=False); SOLID.append((x, z + sg * 1.2, .30)); LAMPS.append(((x, .25, z + sg * 1.2 + .6), 16, (1, .74, .44))); glow(WORLD, (x, .03, z + sg * 1.2 + .62), (.18, .03, .18), AMBER)
    for x, z, f in ((-7.6, -2, '+x'), (7.6, -2, '-x'), (-4.2, -10.6, '+z'), (4.2, -10.6, '+z'), (-9.6, 13.2, '-z')): bench(x, z, f)
    signal(7.5, 17.2, '+z'); signal(8.0, 27.6, '-x'); signal(-8.0, 17.6, '+x'); bollards([(x, 15.7) for x in np.arange(-6.4, 6.6, 1.6)] + [(sg * 7.15, z) for sg in (-1, 1) for z in (29.6, 36.4)]); busstop(-27.0, 17.0, '+z')
    for i, z in enumerate((48.6, 49.4, 50.2, 51.0)): bike(ground(8.3, z, '-x'), (TEAL, RUST, IVORY, NAVY)[i])
    for x, z, f in ((9.9, 35.4, '-x'), (-9.9, 53.6, '+x'), (9.9, 43.4, '-x'), (-9.9, 59.6, '+x')): aboard(ground(x, z, f))
    for x, z in ((-15.6, -18.6), (15.7, -18.6)): planter(x, z, 2.2)
    for x in (-17.4, -13.9, 14.0, 17.4): B.anchors.append(('shrub', (x, .02, -19.2), .9, x))
    for x, z in ((8.6, 72.0), (-9.4, 47.0), (-13.2, 14.6), (10.2, -17.4)): F = Frame((x, 0, z)); lathe(D['Metal'], F, [(.24, 0), (.25, .04), (.25, .86), (.28, .88), (.28, .94), (.14, 1.0)], srgb('#2c3a38'), 18); SOLID.append((x, z, .32))
    for x, z in ((-10.4, 45.9), (10.3, 56.0)): F = Frame((x, 0, z)); lathe(D['Metal'], F, [(.18, 0), (.19, .5), (.17, .5)], PEARL, 14); [tube(D['Cloth'], F, [(math.cos(a) * .08, .1, math.sin(a) * .08), (math.cos(a) * .13, .74, math.sin(a) * .13), (math.cos(a) * .10, .86, math.sin(a) * .10)], [.035, .025, .012], vary(rnd.choice([RED, NAVY, TEAL, OCHRE, PINK]), .2), 7) for a in np.linspace(0, 2 * PI, 6)[:-1]]; SOLID.append((x, z, .25))
    for z in (36.5, 51, 62, 75, 88): strand((-10.9, 7.2, z), (10.9, 7.2, z + 2.2), 1.1, 13, watts=5, every=3)
    for x, z in ((-2.6, 38.0), (3.0, 55.0), (-3.4, 71.0), (12.6, 24.2), (-20, 20.2)): lathe(D['Metal'], WORLD, [(.36, 0), (.36, .008), (.01, .010)], GRAPH, 28, (x, 0, z), close_bottom=False); STEAM.append((x, .05, z))
    for x, z in ((-1.1, 98.6), (1.4, 98.2), (4.0, 98.7), (-4.2, 98.4)): cone_(x, z)
    def ad(F, a, b, w, h, ch, col, W=170): box(D['Metal'], F, (a, b, .20), (w + .5, h + .5, .40), GRAPH, .05); quad(D['Ad'], F, [(a - w / 2, b - h / 2, .42), (a + w / 2, b - h / 2, .42), (a + w / 2, b + h / 2, .42), (a - w / 2, b + h / 2, .42)], (ch, w / h / 4, 0)); [lamp(F, a + e * w, b, 2.4, W / 2, col) for e in (-.25, .25)]; [box(D['Metal'], F, (a + e * w, b - h / 2 - .5, .2), (.12, .9, .12), GRAPH) for e in (-.4, .4)]
    ad(FF('-z', 29), -19, 16.5, 11.5, 5.8, .1, (1, .45, .75)); ad(FF('-z', 29), 19, 14.0, 10.0, 7.4, .35, (.40, .85, 1)); ad(FF('-x', 29.8), -30, 19.5, 19, 10, .6, (.7, .6, 1), 420); ad(FF('-x', 11), 81, 16, 13, 6.5, .85, (1, .6, .35))
    for F, a, nm, h, b in ((FF('-x', 11), 29.6, '피아노', 4.4, 6.4), (FF('-x', 11), 46.0, '사진관', 4.4, 6.0), (FF('-x', 11), 55.8, '약국', 3.2, 5.6), (FF('-x', 11), 64.0, '당구장', 5.0, 6.2), (FF('-x', 11), 72.0, '치과', 3.4, 5.8), (FF('+x', -11), -29.6, '전화', 3.6, 6.2), (FF('+x', -11), -45.9, '재즈', 3.8, 6.0), (FF('+x', -11), -54.0, '우산', 3.2, 5.8), (FF('+x', -11), -62.1, '칵테일', 5.0, 6.4), (FF('+x', -11), -70.0, '노래방', 5.0, 6.0), (FF('-x', 11), 84.0, '심야식당', 5.4, 6.2), (FF('+x', -11), -80.0, '만화방', 4.6, 6.0)): signv(F.at(a, 0, 0), nm, h, b, .3, watts=46)
    for x, z in ((-8.75, -28.5), (8.75, -37.5)):   # viewers on the sky deck
        T = Frame((x * .93, DECK, z)); lathe(D['Metal'], T, [(.24, 0), (.24, .04), (.06, .09), (.05, 1.06), (.09, 1.10)], srgb('#2f5f5c'), 16); sg = 1 if x > 0 else -1; lathe(D['Metal'], frame_along(T, (-.22 * sg, 1.22, 0), (sg, .05, 0)), [(.10, 0), (.13, .08), (.13, .34), (.10, .46), (.085, .50)], srgb('#2f5f5c'), 18); SOLID.append((x * .93, z, .3))
    for f, a in (('+z', -3), ('+z', 3), ('+x', 0), ('-x', 0)): C = FF(f, {'+z': SC[1] + 4.9, '+x': 4.9, '-x': -4.9}[f], SC[1] if f[1] == 'x' else 0).at(a, DECK, .15); bench_seat(C, 1.6, TEAK, False, GOLD); [solid_at(C, q, 0, .34) for q in (-.5, 0, .5)]
def surfaces():
    flat('Road', [(-62, 62, 18.5, 26.5), (-7, 7, 26.5, 100)]); flat('Walk', [(-62, 62, 16, 18.5), (-62, -7, 26.5, 29), (7, 62, 26.5, 29), (-11, -7, 29, 100), (7, 11, 29, 100)]); flat('Plaza', [(-18, 18.5, -20, 16)]); flat('Setts', [(-40, -11, 41, 45.6)])
    flat('Shop', [q[:4] for q in SHOPS], mask=[srgb(q[4]) for q in SHOPS]); flat('Platform', [(18.5, 23.1, -14.9, 13)], PF, group='u', step=2); flat('Terrace', [(-33.7, -18.3, -.7, 15.7)], TERR, group='u', step=2); cx, cz = SC
    flat('Deck', [(cx - 8.8, cx + 8.8, cz + 4, cz + 8.8), (cx - 8.8, cx + 8.8, cz - 8.8, cz - 4), (cx - 8.8, cx - 4, cz - 4, cz + 4), (cx + 4, cx + 8.8, cz - 4, cz + 4)], DECK + .03, group='u', step=2); quad(D['FarGround'], WORLD, [(-520, -.04, 520), (520, -.04, 520), (520, -.04, -520), (-520, -.04, -520)], (.2, .2, .2), [(-520, 520), (520, 520), (520, -520), (-520, -520)])
FOOT += [(18, 30, -62, 14), (-18, 18, -20, 16)]
shops_and_buildings(); spire(); monorail(); station(); fountain(); alley(); terrace(); street(); surfaces(); log('built'); skyline()
for nm, kind, t, at in (('Taxi', 'taxi', srgb('#d9671c'), (-4.8, 0, 57)), ('Sedan', 'sedan', srgb('#7e1420'), (4.8, 0, 43)), ('Coupe', 'sedan', srgb('#16324e'), (-30, 0, 24.8)), ('Van', 'van', srgb('#c9ccc8'), (30, 0, 20.2)), ('Bus', 'bus', srgb('#1f6a5e'), (-22, 0, 20.4))):
    q = Bufs(); dims = car(q, kind, t); B.node(nm, q, at, 0 if abs(at[0]) < 10 else (PI / 2 if at[2] > 22 else -PI / 2)); B.extras.setdefault('cars', {})[nm] = dims
q = Bufs(); wheel(q); B.node('Wheel', q, (5.6, .335, 44.4)); q = Bufs(); train(q, True); B.node('TrainNose', q, (TX, TB, 7.2)); q = Bufs(); train(q, False); B.node('TrainCar', q, (TX, TB, -3.4)); q = Bufs(); airship(q); B.node('Airship', q, (30, 84, -30), .0)

[LAMPS.append(((30 + x, 84 - y, -30 + z), 900, c)) for x, y, z, c in ((-7.5, 5.5, 0, (1, .55, .72)), (-6.5, 5, 12, (.50, .85, 1)), (-6.5, 5, -12, (1, .72, .42)), (7.5, 5.5, 6, (1, .70, .45)), (7.5, 5.5, -8, (.7, .6, 1)))]
E_ = dict(Glow=2.2, Neon=3.5, Bulb=2.5, Lantern=1.6, Moon=2.6, SignH=1.0, SignV=1.0, SignT=1.5, Marquee=1.2, Lobby=.5, Cabin=.6, Ad=.6, Far=0, Tail=1.5)
for k, v in E_.items(): B.emit(k, v)
for k, a in (('Glazing', .05), ('Tarp', .92)): B.material(k).node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = a
for k, r in (('Metal', .35), ('Paint', .3), ('Glass', .1), ('Glazing', .05)): B.material(k, r).node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = r
for k, b in D.items(): B.detail(k, b, angle=60 if k in ('Cloth', 'Tarp') else 38)
for p, w, c in LAMPS: B.lamp(tuple(p), w, c, .08)
walk = [[-18, 18.5, -20, 16], [-32, 32, 16, 29], [-11, 11, 29, 86], [-40, -11, 41, 45.6]]
B.extras['layout'] = dict(walk=walk, shops=[[round(float(v), 2) for v in q[:4]] for q in SHOPS], solid=[[round(float(v), 2) for v in q] for q in SOLID], rects=[[float(v) for v in q] for q in RECTS], steam=[[round(float(v), 2) for v in q] for q in STEAM], platform=PF, terrace=TERR, deck=DECK, tower=list(SC))
log('anchors', len(B.anchors), 'lamps', len(LAMPS), 'solids', len(SOLID), 'faces', {k: len(b.f) for k, b in D.items() if len(b.f) > 6000})
VIEWS = {'plaza': (-6.5, 0, 14.6, -14, .16), 'fountain': (9, 0, 6.5, 50, .10), 'avenue': (3.2, 0, 34, 180, .10), 'avenue2': (-9, 0, 80, -12, .08), 'alley': (-12.4, 0, 43.2, 90, .06), 'alley2': (-36.5, 0, 44.6, -78, .06), 'station': (20.4, PF, 11.6, 6, .04), 'stairs': (3, 0, 11, -78, .1), 'roof': (-28.4, TERR, 12.6, -58, .0), 'deck': (-5.0, DECK, -27.4, 196, -.26), 'crown': (-7.6, DECK, -25, -40, .5), 'airship': (6.0, DECK, -36, -72, .10), 'cross': (-34, 0, 27.4, -70, .08), 'cinema': (-7, 0, 6, 76, .1), 'book': (12.2, 0, 44.6, -140, .0), 'record': (12.2, 0, 36.4, -140, .0), 'arcade': (-12.4, 0, 31, 120, 0), 'cafe': (-12.2, 0, 55, 140, .0), 'store': (12.4, 0, 54.6, -140, 0), 'flower': (-12.2, 0, 47.0, 140, 0), 'wash': (12.4, 0, 62.6, -130, 0), 'over': (0, 46, 70, 0, -.55), 'spire': (0, 0, 12, 0, .75), 'ramen': (-31, 0, 42.4, 200, .0), 'stall': (-31.4, 0, 45, 55, -.02), 'taxi': (-1.6, 0, 61.6, 38, -.1), 'car': (1.4, 0, 47.5, -38, -.1)}
if '--views' in argv:
    want = opt('--views', 'all').split(','); B.render(VIEWS if want == ['all'] else {k: VIEWS[k] for k in want}, opt('--ev', .0))
else:
    if '--nopano' not in argv: B.panorama((3.0, 2.2, 14.0))
    if '--nobake' not in argv: B.run(3072, 64, {'u': 1536}, vertex=160)
