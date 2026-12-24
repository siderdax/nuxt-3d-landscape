"""Tropical island for the Ocean scene: terrain, reef, lighthouse headland, pier, beach bar, sloop.

    node scripts/blender/export_sky.mjs ocean         (once, needs the dev server)
    blender -b --factory-startup -P scripts/blender/build_ocean_world.py -- [--fast 8] [--views all --out DIR/]

Output: public/models/ocean/ocean-world.glb and the ground lightmap. The sun stands low in
the north-north-east (-z, +x); the crescent beach and its lagoon open toward it.
"""
import os
_here = os.path.dirname(os.path.abspath(__file__)) + '/'
for _k in ('kit_mesh.py', 'kit_bake.py', 'kit_props.py'): exec(open(_here + _k).read())
B = Bake('ocean', 'ocean-sky.f32', 2.0)
SUN = (math.sin(math.radians(34)) * math.cos(math.radians(9.5)), math.sin(math.radians(9.5)), -math.cos(math.radians(34)) * math.cos(math.radians(9.5)))
WHITE, RED, NAVY, TEAK = srgb('#e9e4da'), srgb('#b23a2a'), srgb('#1f3a5c'), srgb('#a9763f')
E3 = lambda x, z, k, s=0.0: np.stack([np.asarray(x, float) * k + s, np.full(np.shape(x), s * 1.7), np.asarray(z, float) * k], 1)
def smn(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smx(a, b, k): return -smn(-a, -b, k)

# ================= terrain =================
HX, HZ, HTOP = -23.5, -9.5, 4.6                      # lighthouse
PX, PZ0, PZ1, PW, PY = 12.4, -5.2, -27.0, 1.05, 1.02   # pier axis, landward and seaward ends, half width, deck height
SWIM = (8.0, PX - PW + .02, -20.6, -17.4)              # swim deck beside the pier
END = (PX - 2.5, PX + 2.5, -31.0, -26.9)               # pier head
HUT, HUTRY = (17.2, -2.6), PI - .30                    # beach bar, facing the lagoon
POOLS = [(27.6, 3.4, 1.15), (29.9, 5.2, .85), (26.0, 6.3, .8), (30.6, 2.3, .6), (28.3, 7.6, .65), (31.6, 7.2, .9)]
def inland(x, z):
    """metres from the waterline: land positive, sea negative"""
    x, z = np.asarray(x, float), np.asarray(z, float); wob = fbm(E3(x, z, .06), 3) * 2.6 + fbm(E3(x, z, .22, 5), 2) * .5
    e = np.sqrt((x / 33) ** 2 + ((z - 1) / 18.5) ** 2); body = (1 - e) * 19 + wob
    body = smx(body, 8.2 - np.hypot(x - HX, z - HZ) + wob * .4, 2.0)
    s = smn(body, np.hypot((x - 4) / 1.3, z + 25) - 17 + wob * .25, 3.0)
    return smn(s, np.hypot((x - 33.5) / 1.15, z + 2.2) - 6.0 + wob * .2, 2.0)
def head_d(x, z):
    a, b = (np.asarray(x, float) - HX), (np.asarray(z, float) - HZ); k = (a * 10 + b * 7) / 12.2; l = (-a * 7 + b * 10) / 12.2; return np.hypot(np.where(k > 0, k / 1.75, k * 1.05), l)
def height(x, z):
    x, z = np.asarray(x, float), np.asarray(z, float); s = inland(x, z); land = 1.55 * (1 - np.exp(-np.maximum(s, 0) / 10)) + smooth(6, 15, s) * (.55 + .5 * fbm(E3(x, z, .16, 3), 3))
    o = -np.minimum(s, 0); lag = 2.15 * (1 - np.exp(-o / 9.5)); gap = smooth(2.2, 5.5, np.abs(x - 16)) * .8 + .2
    reef = 1.55 * np.exp(-((o - 21) / 2.6) ** 2) * (.55 + .7 * fbm(E3(x, z, .3, 8), 3, ridged=True)) * gap; drop = 7.0 * smooth(23, 36, o)
    sea = -lag + reef - drop + fbm(E3(x, z, .35, 2), 3) * .12 * smooth(1, 5, o)
    h = np.where(s > 0, land, sea) + fbm(E3(x, z, .8, 1), 2) * .035 * smooth(.4, 2, np.abs(s))
    d = head_d(x, z); n = fbm(E3(x, z, .3, 12), 3, ridged=True); h = h + (HTOP - 1.0) * smooth(8.2 + n * 1.2, 3.4 + n * .5, d)
    k = smooth(3.0, 2.2, np.hypot(x - HX, z - HZ)); h = h * (1 - k) + HTOP * k                       # level ground under the tower
    c = np.hypot((x - 29.0) / 1.35, z - 5.0); k = smooth(5.2, 3.6, c + fbm(E3(x, z, .5, 4), 2) * .8); shelf = .16 + fbm(E3(x, z, .9, 6), 3, ridged=True) * .13
    for px, pz, r in POOLS: q = np.hypot(x - px, z - pz) + fbm(E3(x, z, 1.4, px), 2) * .16; shelf = np.where(q < r * 1.25, shelf - .62 * smooth(r, r * .55, q), shelf)
    h = h * (1 - k) + np.minimum(shelf, h + .4) * k
    k = smooth(4.2, 2.8, np.hypot((x - HUT[0]) / 1.2, z - HUT[1])); return h * (1 - k) + .92 * k      # level sand under the bar
def slope(x, z): e = .15; return np.hypot(height(np.asarray(x, float) + e, z) - height(np.asarray(x, float) - e, z), height(x, np.asarray(z, float) + e) - height(x, np.asarray(z, float) - e)) / (2 * e)
H = lambda x, z: float(height(np.array([x]), np.array([z]))[0])
S = lambda x, z: float(inland(np.array([x]), np.array([z]))[0])
def path_d(x, z):
    """distance to the trodden sand paths"""
    P = [[(-14.5, -2.6), (-10, -1.0), (-4.5, .6), (1.5, .8), (7, -1.2), (12.4, -3.6)], [(7, -1.2), (12.5, 2.2), (18, 3.2), (23.6, 1.4), (26, -.4)], [(-4.5, .6), (-6.4, -4), (-8, -8)], [(1.5, .8), (3, -4), (4, -8)]]; d = np.full(np.shape(x), 99.0)
    for L in P:
        for a, b in zip(L, L[1:]): a, b = np.array(a, float), np.array(b, float); t = np.clip(((x - a[0]) * (b - a)[0] + (z - a[1]) * (b - a)[1]) / ((b - a) ** 2).sum(), 0, 1); d = np.minimum(d, np.hypot(x - a[0] - t * (b - a)[0], z - a[1] - t * (b - a)[1]))
    return d
xs, zs = spaced(-52, 52, .36, 2.4, -34, 35), spaced(-54, 40, .36, 2.4, -33, 22)
V, F_ = grid(height, 0, 0, 0, 0, xs, zs); gx, gz = V[:, 0], V[:, 2]; s_, sl = inland(gx, gz), slope(gx, gz); nz_ = fbm(E3(gx, gz, .35, 21), 3)
rock = np.clip(smooth(.55, .95, sl + nz_ * .25) + smooth(.35, .75, smooth(5.8, 4.2, np.hypot((gx - 29) / 1.35, gz - 5) + nz_)) , 0, 1) * (V[:, 1] > -3)
rock = np.maximum(rock, smooth(16, 19, -s_) * smooth(-2.4, -1.4, V[:, 1])); rock = np.maximum(rock, smooth(5.0, 3.4, head_d(gx, gz) + nz_ * 2.2) * smooth(1.8, 2.6, V[:, 1]) * .8 * smooth(.9, 1.5, np.hypot(gx - HX, gz - HZ) * .4 + .2))
green = smooth(4.2, 7.5, s_ + nz_ * 2.4) * smooth(1.0, 2.0, path_d(gx, gz) + nz_ * .5) * smooth(3.6, 4.8, np.hypot((gx - HUT[0]) / 1.2, gz - HUT[1])) * (1 - rock)
green *= 1 - smooth(4.4, 3.2, np.hypot(gx + 8, gz + 5.5)); lawn = green * smooth(-.15, .3, nz_ + smooth(3, 5, V[:, 1]) * .8); soil = green - lawn
pal = [srgb(c) for c in ('#d9bf94', '#5f4a33', '#5d6a2c', '#7b6d5c')]; W = np.stack([1 - soil - lawn - rock, soil, lawn, rock], 1).clip(0, 1); tint = (W[:, :, None] * np.array(pal)[None]).sum(1) * np.where(V[:, 1:2] < 0, np.exp(V[:, 1:2] * np.array([[.75, .22, .16]])), 1)
B.surface('Ground', V, F_, tint[np.concatenate(F_)], '', 'top', weighted=False, angle=80, mask=np.stack([soil, lawn, rock], 1)); log('terrain', len(F_), 'quads')

# ================= rocks =================
ROCK = []
def rk(x, z, r, sc=(1, .8, 1), sub=3, sink=.35, y=None): ROCK.append(boulder((x, (H(x, z) if y is None else y) + r * sc[1] * (.62 - sink), z), r, sc, sub, len(ROCK) * 1.37 + 2))
for i in range(30):   # skirt of the headland, thinnest where the path comes up
    a = i / 30 * 2 * PI + rnd.uniform(-.08, .08); c, s = math.cos(a), math.sin(a)
    if c * 10 + s * 7 > 7.5: continue
    q = rnd.uniform(6.4, 8.8); x, z = HX + c * q, HZ + s * q; r = rnd.uniform(.9, 2.3); rk(x, z, r, (rnd.uniform(.9, 1.25), rnd.uniform(.65, .95), 1), 4 if r > 1.4 else 3, .42)
for x, z, r in ((-33.5, -16.5, 1.6), (-31, -19.5, 1.1), (-20, -20.5, 1.3), (-16.8, -18.0, .8), (-35.5, -8.5, 1.4)): rk(x, z, r, (1.1, .7, 1), 3, .3)
for a, q, r in ((-2.4, 8.2, 1.5), (-1.9, 7.6, 1.2), (-1.4, 8.0, 1.9), (-.95, 8.7, 1.3), (1.7, 7.8, 1.6), (1.25, 8.6, 1.1), (2.2, 6.9, .9)): rk(33.5 + math.cos(a) * q * 1.1 - 1, -2.2 + math.sin(a) * q, r, (1.1, .85, 1), 4 if r > 1.4 else 3)
for x, z, r in ((34.4, 7.8, 1.5), (31.6, 10.2, 1.2), (26.2, 9.6, 1.1), (24.4, 7.6, .7), (33.6, 4.2, .8), (24.0, 4.6, .45), (27.8, 5.6, .35), (29.4, 3.2, .3), (22.8, -6.3, .55), (24.6, -9.2, .9), (26.4, -10.6, 1.3)): rk(x, z, r, (1.1, .75, 1))
for x, z, r in ((-13.2, -11.7, .6), (-12.3, -12.9, .85), (-14.6, -13.6, 1.1), (-3.0, -9.6, .28), (1.7, -10.6, .36), (6.4, -7.0, .25), (-10.6, -10.6, .3), (20.6, -10.2, .5), (21.8, -11.8, .8)): rk(x, z, r, (1.15, .72, 1))
for i in range(26): a, q = rnd.uniform(0, 6.28), rnd.uniform(18.5, 23); x, z = 4 + math.cos(a) * q * 1.75, -25 - abs(math.sin(a)) * q * .95; rk(x, z, rnd.uniform(.5, 1.1), (1.3, .55, 1.1), 2, .3) if S(x, z) < -12 else None
# sea arch
def arch(cx, cz, R, ry, seed):
    nu, nv = 74, 38; u = np.linspace(-.18, PI + .18, nu + 1); v = np.arange(nv) / nv * 2 * PI; U, V2 = np.meshgrid(u, v, indexing='ij'); leg = np.abs(np.cos(U)); r = (2.5 + 1.5 * leg ** 2) * (1 + .28 * np.sin(U * 2.3 + 1)); X = np.cos(U) * (R + r * np.cos(V2) * .9); Y = np.sin(U) * (R * 1.12) + np.sin(np.clip(U, 0, PI)) * r * np.cos(V2) * .85 + (np.cos(V2) * 0); Zz = r * np.sin(V2) * 1.15
    P = np.stack([X.ravel(), Y.ravel() - 1.0, Zz.ravel()], 1); n = np.stack([(np.cos(U) * np.cos(V2)).ravel(), (np.sin(U) * np.cos(V2)).ravel(), np.sin(V2).ravel()], 1); q = P * .32 + seed
    P += n * (fbm(q * [1, 1.4, 1], 4, ridged=True) * 1.15 + np.sin(P[:, 1:2].ravel() * 2.1 + fbm(q * .6, 2) * 3) * .22 - np.abs(vnoise(P * [.8, .12, .8] + seed)) * .7)[:, None]
    f = [[i * nv + j, (i + 1) * nv + j, (i + 1) * nv + (j + 1) % nv, i * nv + (j + 1) % nv] for i in range(nu) for j in range(nv)]; c, s = math.cos(ry), math.sin(ry); return np.stack([P[:, 0] * c + P[:, 2] * s + cx, P[:, 1], -P[:, 0] * s + P[:, 2] * c + cz], 1), f
ARCH = arch(-11.5, -62, 7.2, .30, 3.1)
for x, z, r in ((-21.5, -61, 3.6), (-24.5, -57.5, 2.0), (-1.4, -66, 3.2), (2.6, -63, 1.7), (-12, -55, 1.0)): ROCK.append(boulder((x, -.9, z), r, (1.15, .8, 1), 4, r * 3.3, .4))
v, f = merge(ROCK); B.surface('Rock', v, f, '#7b6d5c', angle=48, vertex=True)
B.surface('Arch', ARCH[0], ARCH[1], '#7b6d5c', angle=55, vertex=True); log('rocks', len(f), 'tris')

# ================= lighthouse =================
F = Frame((HX, HTOP, HZ)); ST, MT, WD, PT = D['Stone'], D['Metal'], D['Wood'], D['Paint']
lathe(ST, F, [(2.75, -1.2), (2.7, .10), (2.55, .22), (2.35, .22)], srgb('#8f8574'), 44, close_top=False)
TH, rad = 9.4, lambda y: 1.92 - .62 * (y / 9.4) ** .8
for k in range(5):
    a, b = TH * k / 5, TH * (k + 1) / 5; ys = np.linspace(a, b, 8); lathe(ST, F, [(rad(y) + (.0 if k % 2 else .004), y + .2) for y in ys], WHITE if k % 2 == 0 else RED, 48, close_bottom=False, close_top=False)
lathe(ST, F, [(rad(TH) + .02, TH + .05), (rad(TH) + .16, TH + .2), (rad(TH) + .30, TH + .42), (rad(TH) + .72, TH + .52), (rad(TH) + .74, TH + .64), (.3, TH + .64)], WHITE, 48, close_bottom=False)
GY, GR = TH + .64, rad(TH) + .66
for i in range(24): a = i / 24 * 2 * PI; cyl(MT, F, (math.cos(a) * GR, GY, math.sin(a) * GR), (math.cos(a) * GR, GY + 1.0, math.sin(a) * GR), .016, .016, IRON, 6)
for y, r in ((1.0, .024), (.55, .014), (.12, .014)): tube(MT, F, [(math.cos(t) * GR, GY + y, math.sin(t) * GR) for t in np.linspace(0, 2 * PI, 49)], r, IRON, 6, False)
lathe(ST, F, [(1.02, GY), (1.02, GY + .62), (1.08, GY + .66), (1.08, GY + .72), (.9, GY + .72)], WHITE, 32, close_top=False)
for i in range(12): a = i / 12 * 2 * PI; cyl(MT, F, (math.cos(a) * 1.0, GY + .7, math.sin(a) * 1.0), (math.cos(a) * 1.0, GY + 2.15, math.sin(a) * 1.0), .028, .028, RED, 6)
for y in (1.2, 1.68): tube(MT, F, [(math.cos(t), GY + y, math.sin(t)) for t in np.linspace(0, 2 * PI, 37)], .016, RED, 6, False)
lathe(D['Glass'], F, [(.975, GY + .72), (.975, GY + 2.15)], (1, 1, 1), 32, close_bottom=False, close_top=False)
lathe(PT, F, [(1.30, GY + 2.10), (1.28, GY + 2.2), (1.05, GY + 2.42), (.72, GY + 2.74), (.34, GY + 2.98), (.12, GY + 3.08), (.12, GY + 3.2), (.2, GY + 3.3), (.12, GY + 3.42), (.02, GY + 3.46)], RED, 36)
cyl(MT, F, (0, GY + 3.4, 0), (0, GY + 4.3, 0), .018, .006, IRON, 6)
lathe(MT, F, [(.22, GY + .7), (.26, GY + .74), (.18, GY + .86), (.18, GY + 1.02)], BRASS, 20)
for k in range(7): y = GY + 1.04 + k * .11; r = .34 - abs(k - 3) * .035; lathe(D['Glow'], F, [(r * .82, y), (r, y + .05), (r * .82, y + .10)], srgb('#ffe2a8'), 24)
LAMPS.append(((HX, HTOP + GY + 1.4, HZ), 160, (1, .72, .38))); B.anchors.append(('beam', [HX, HTOP + GY + 1.42, HZ], 1, 0))
def on_tower(a, y): n = np.array([math.cos(a), 0, math.sin(a)]); r = rad(y); return Frame((HX + n[0] * r, HTOP + y + .2, HZ + n[2] * r), np.cross((0, 1, 0), n), (0, 1, 0), n)
DA = math.atan2(7, 10)                                              # the door looks down the path
G = on_tower(DA, 0); G.m = np.array([G.m[0], (0, 1, 0), G.m[2]])
for s in (-1, 1): box(ST, G, (s * .56, 1.05, .04), (.17, 2.1, .22), srgb('#8f8574'), .02)
box(ST, G, (0, 2.2, .04), (1.32, .22, .26), srgb('#8f8574'), .03); box(ST, G, (0, -.02, .32), (1.5, .16, .7), srgb('#8f8574'), .03)
for i in range(5): box(WD, G, (-.36 + i * .18, 1.05, .03), (.172, 2.05, .07), vary(srgb('#2f6070'), .1), .01)
for y in (.4, 1.65): box(MT, G, (-.08, y, .075), (.72, .05, .012), IRON)
ball(MT, G, (.32, 1.02, .10), .035, BRASS, 10, 7)
for a, y in ((DA + .25, 3.3), (DA - .5, 5.2), (DA + 1.9, 4.2), (DA + .1, 7.2), (DA + 2.9, 6.0)):
    G = on_tower(a, y); box(ST, G, (0, 0, .0), (.66, 1.0, .16), srgb('#8f8574'), .03); box(D['Glow'], G, (0, 0, .062), (.42, .74, .05), srgb('#ffb45e')); box(PT, G, (0, 0, .09), (.03, .76, .02), WHITE); box(PT, G, (0, .08, .09), (.44, .03, .02), WHITE); box(ST, G, (0, -.52, .08), (.78, .07, .22), srgb('#8f8574'), .02)
G = on_tower(DA - .52, 2.05); tube(MT, G, [(0, .05, 0), (0, .22, .16), (0, .16, .34)], .016, IRON, 6); lantern(G.at(0, -.28, .34), 12, 1.0)
def at_ground(x, z, ry=0.0, dy=0.0): return Frame((x, H(x, z) + dy, z)).at(0, 0, 0, ry=ry)
bench_seat(at_ground(HX + 2.2, HZ - 2.6, PI - .4), 1.5)
F = at_ground(HX - .4, HZ - 3.1)       # coin telescope
cyl(MT, F, (0, 0, 0), (0, 1.12, 0), .07, .05, srgb('#3c5a66'), 14); lathe(MT, F, [(.16, 0), (.16, .04), (.08, .07)], srgb('#3c5a66'), 16); tube(MT, F, [(0, 1.12, 0), (0, 1.2, .16), (0, 1.32, 0), (0, 1.2, -.16), (0, 1.12, 0)], .02, srgb('#3c5a66'), 6); cyl(MT, F, (.1, 1.26, .22), (-.22, 1.34, -.46), .055, .09, srgb('#4b6b76'), 14)
# sleeper steps and a rope rail up the headland
PATHUP = np.array([(-13.6, -2.7), (-15.2, -3.8), (-17.0, -5.0), (-18.8, -6.2), (-20.6, -7.4), (-21.6, -8.1)]); seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(PATHUP, axis=0), axis=1))]
for i, t in enumerate(np.arange(.5, seg[-1], .62)):
    x, z = np.interp(t, seg, PATHUP[:, 0]), np.interp(t, seg, PATHUP[:, 1]); a = math.atan2(-1.2, -1.7); pole(at_ground(x, z, 0, .02), (math.sin(a) * .72, .02, -math.cos(a) * .72), (-math.sin(a) * .72, .02, math.cos(a) * .72), .085, vary(WOODG, .15), 9)
prev = None
for t in np.linspace(.4, seg[-1] - .3, 7):
    x, z = np.interp(t, seg, PATHUP[:, 0]) - .55 * .98, np.interp(t, seg, PATHUP[:, 1]) + .82 * .98; y = H(x, z); cyl(WD, WORLD, (x, y - .3, z), (x, y + .92, z), .05, .045, WOODG, 9); c = (x, y + .84, z); rope(WORLD, [prev, c], .016, ROPE, .12) if prev else None; lashing(WORLD, (x, y + .84, z), .055, h=.05, turns=3); prev = c

# ================= pier =================
def deck(x1, x2, z1, z2, y0, y1=None, along='z'):
    """boards laid across the walking direction; y0 at z1, y1 at z2"""
    y1 = y0 if y1 is None else y1; n = int(abs(z2 - z1) / .165)
    for i in range(n):
        t = (i + .5) / n; plank(Frame(((x1 + x2) / 2 + rnd.uniform(-.02, .02), y0 + (y1 - y0) * t - .03, z1 + (z2 - z1) * t)).at(0, 0, 0, ry=rnd.uniform(-.008, .008)), (0, rnd.uniform(-.004, .004), 0), (x2 - x1 + rnd.uniform(-.05, .05), .045, .148), WOODG, .008, .26)
RAMP = -9.0
deck(PX - PW, PX + PW, PZ0, RAMP, H(PX, PZ0) + .06, PY); deck(PX - PW, PX + PW, RAMP, END[3], PY); deck(*SWIM[:2], SWIM[3], SWIM[2], PY - .22); deck(END[0], END[1], END[3], END[2], PY)
def post(x, z, top, r=.115, cap=True):
    y = H(x, z) - .5; tube(D['Wood'], WORLD, [(x, y, z), (x + rnd.uniform(-.03, .03), (y + top) / 2, z), (x, top, z)], [r * 1.1, r, r * .96], srgb('#6d5b48'), 12); lathe(WD, WORLD, [(r * .97, top - .002), (r * .9, top + .012), (.005, top + .02)], srgb('#a89271'), 12, (x, 0, z), close_bottom=False) if cap else None
    lathe(D['Coral'], WORLD, [(r * 1.12, -.42), (r * 1.24, -.18), (r * 1.2, .02), (r * 1.06, .1)], srgb('#4d4a3a'), 12, (x, 0, z), close_bottom=False, close_top=False, wob=.05) if y < -.4 else None
zs_ = np.arange(-7.4, END[3], -2.55)
for i, z in enumerate(zs_):
    y = PY if z < RAMP else PY - (z - RAMP) * .1
    for s in (-1, 1):
        if s < 0 and SWIM[2] < z < SWIM[3]: post(PX - PW - .08, z, y - .03, cap=False); continue
        post(PX + s * (PW + .08), z, y + .95)
    box(WD, WORLD, (PX, y - .16, z), (2 * PW + .3, .16, .12), WOODD, .01)
for s in (-1, 1):
    box(WD, WORLD, (PX + s * .8, PY - .14, (RAMP + END[3]) / 2), (.12, .18, RAMP - END[3]), WOODD, .01); P = [(PX + s * (PW + .08), (PY if z < RAMP else PY - (z - RAMP) * .1) + .84, z) for z in zs_]
    for a, b in zip(P, P[1:]):
        if s < 0 and min(a[2], b[2]) < SWIM[3] + .2 and max(a[2], b[2]) > SWIM[2]: continue
        rope(WORLD, [a, b], .018, ROPE, .16, 11); rope(WORLD, [np.array(a) - [0, .36, 0], np.array(b) - [0, .36, 0]], .014, ROPE, .10, 9)
for x in (END[0] + .15, PX, END[1] - .15):
    for z in (END[2] + .15, -28.9, END[3] - .1): post(x, z, PY + (.95 if abs(x - PX) > 1 or z < -30 else -.03), .125, abs(x - PX) > 1 or z < -30)
for z in (END[2] + .4, END[3] - .4): box(WD, WORLD, (PX, PY - .16, z), (END[1] - END[0], .18, .14), WOODD, .01)
for a, b in (((END[0] + .15, END[2] + .15), (PX, END[2] + .15)), ((PX, END[2] + .15), (END[1] - .15, END[2] + .15)), ((END[1] - .15, END[2] + .15), (END[1] - .15, -28.9)), ((END[1] - .15, -28.9), (END[1] - .15, END[3] - .1))): rope(WORLD, [(a[0], PY + .84, a[1]), (b[0], PY + .84, b[1])], .018, ROPE, .16, 11); rope(WORLD, [(a[0], PY + .46, a[1]), (b[0], PY + .46, b[1])], .014, ROPE, .1, 9)
for x in (SWIM[0] + .1, (SWIM[0] + SWIM[1]) / 2):
    for z in (SWIM[2] + .12, SWIM[3] - .12): post(x, z, PY - .25 + (.0 if x > 9 else 1.0), .10, x < 9)
for s in (-1, 1): tube(WD, WORLD, [(SWIM[0] - .22, -1.0, -19 + s * .24), (SWIM[0] - .06, PY + .55, -19 + s * .24), (SWIM[0] + .12, PY + .62, -19 + s * .24)], .03, WOODG, 8)
for i in range(6): cyl(WD, WORLD, (SWIM[0] - .20 + i * .024, -.8 + i * .27, -19.24), (SWIM[0] - .20 + i * .024, -.8 + i * .27, -18.76), .022, .022, WOODG, 7)
for x, z in ((PX + PW + .08, zs_[2]), (PX - PW - .08, zs_[4]), (PX + PW + .08, zs_[7]), (END[0] + .15, END[3] - .1), (END[1] - .15, END[2] + .15)):
    G = Frame((x, PY + .95, z)); tube(MT, G, [(0, 0, 0), (0, .46, 0), (.16 * (1 if x < PX else -1), .56, 0), (.26 * (1 if x < PX else -1), .50, 0)], .016, IRON, 6); lantern(G.at(.26 * (1 if x < PX else -1), .07, 0), 9)
barrel(Frame((END[1] - .55, PY, END[2] + .75)).at(0, 0, 0, ry=.4), 1.0); barrel(Frame((END[1] - 1.15, PY, END[2] + .55)), .85); crate(Frame((END[1] - .6, PY, END[3] - .75)).at(0, 0, 0, ry=.2), (.62, .42, .46), None, WOOD, True); crate(Frame((END[1] - .62, PY + .43, END[3] - .78)).at(0, 0, 0, ry=-.15), (.5, .26, .36), srgb('#e8892a'))
coil(Frame((END[0] + .8, PY, END[2] + .75)), (0, 0, 0), .24, 5, .022); coil(Frame((PX - .72, PY, -13.2)), (0, 0, 0), .19, 4, .018)
F = Frame((END[0] + .55, PY, -28.4)).at(0, 0, 0, ry=1.2); lathe(MT, F, [(.11, 0), (.09, .03), (.06, .12), (.10, .2), (.11, .25), (.03, .27)], IRON, 14)
F = Frame((PX + .7, PY, -29.9)); [tube(D['Cloth'], F, [(math.cos(t) * q, .02 + rnd.uniform(0, .05), math.sin(t) * q) for t in np.linspace(o, o + 5.5, 16)], .012, srgb('#3f7a72'), 5) for q, o in ((.3, 0), (.36, 1), (.25, 2), (.18, 3), (.32, 4), (.10, 5))]
for i in range(5): ball(PT, F, (.3 - i * .15, .06, .22 - .03 * i), .055, srgb('#e2622b'), 10, 7)
# lifebuoy
F = Frame((PX + PW + .02, PY + .62, zs_[5])).at(0, 0, 0, ry=-PI / 2); n = 28
for i in range(4): tube(PT, F, [(math.cos(t) * .27, math.sin(t) * .27, .03) for t in np.linspace(i * PI / 2, (i + 1) * PI / 2, 9)], .055, srgb('#e9e4da') if i % 2 else srgb('#d8451f'), 10, False)
sign('SignPier', Frame((PX - PW - .55, H(PX - 1.6, PZ0 + .3) + .95, PZ0 + .2)).at(0, 0, 0, ry=.35), .95, .52); cyl(WD, WORLD, (PX - PW - .55, H(PX - 1.6, PZ0 + .3) - .3, PZ0 + .14), (PX - PW - .55, H(PX - 1.6, PZ0 + .3) + 1.0, PZ0 + .14), .05, .05, WOODG, 9)

# ================= beach bar =================
HY = .92; F = Frame((HUT[0], HY, HUT[1])).at(0, 0, 0, ry=HUTRY); W2, D2 = 3.0, 2.1      # +z is the front
for i in range(36): plank(F, ((i - 17.5) * .172, .12, 0), (.16, .06, 2 * D2 + .1), WOODG, .008, .2)
for z in (-D2, D2): box(WD, F, (0, .02, z), (2 * W2 + .3, .20, .10), WOODD, .012)
box(WD, F, (0, -.06, D2 + .28), (1.6, .14, .42), WOODG, .02)
POST = [(s * W2, z) for s in (-1, 1) for z in (-D2, 0, D2)] + [(0, -D2)]
for x, z in POST: tube(D['Wood'], F, [(x, -.4, z), (x + .02, 1.3, z), (x, 2.75, z)], [.10, .088, .08], srgb('#8a6d4c'), 11); lashing(F, (x, 2.55, z), .095)
for z in (-D2, D2): pole(F, (-W2 - .4, 2.62, z), (W2 + .4, 2.62, z), .065, srgb('#8a6d4c'), 9)
for x in (-W2, 0, W2): pole(F, (x, 2.68, -D2 - .3), (x, 2.68, D2 + .3), .055, srgb('#8a6d4c'), 9)
hip_roof(F.at(0, 2.86, 0), 2 * W2, 2 * D2, 1.75, .75)
for x in np.linspace(-2.6, 2.6, 7):
    for s in (-1, 1): cyl(WD, F, (x, 2.62, s * (D2 + .4)), (x * .32, 4.5, 0), .03, .025, srgb('#8a6d4c'), 7)
for i in range(30): plank(F, (-W2 + .1 + i * .2, 1.32, -D2), (.188, 2.3, .035), srgb('#7d6248'), .006, .24)     # back wall
for i in range(9): plank(F, (-W2, .32 + i * .115, -D2 * .5), (.03, .108, D2), srgb('#7d6248'), .006, .2)
# counter: two sides, bamboo front, thick top
def counter(x1, x2, z, ry=0):
    G = F.at((x1 + x2) / 2, 0, z, ry=ry); L = abs(x2 - x1); n = int(L / .062)
    for i in range(n): x = (i + .5) / n * L - L / 2; cyl(D['Thatch'], G, (x, .15, .22), (x + rnd.uniform(-.006, .006), 1.04, .22), .029, .029, vary(srgb('#b99557'), .18), 7, False)
    for y in (.35, .85): cyl(WD, G, (-L / 2, y, .25), (L / 2, y, .25), .02, .02, WOODD, 6)
    box(WD, G, (0, 1.09, .04), (L + .16, .075, .62), srgb('#8b5a30'), .022); box(WD, G, (0, .62, -.16), (L - .05, .03, .3), WOODG); return G
C1 = counter(-1.9, 2.55, .75); C2 = counter(-.72, .72, 0, -PI / 2) if False else None
G = F.at(2.55, 0, -.05, ry=PI / 2); n = 24
for i in range(n): x = (i + .5) / n * 1.5 - .75; cyl(D['Thatch'], G, (x, .15, .22), (x, 1.04, .22), .029, .029, vary(srgb('#b99557'), .18), 7, False)
box(WD, G, (0, 1.09, .04), (1.55, .072, .60), srgb('#8b5a30'), .022)
for x in (-1.45, -.55, .35, 1.25, 2.15): stool(F.at(x + rnd.uniform(-.06, .06), .15, 1.42 + rnd.uniform(-.05, .08), ry=rnd.uniform(0, 1)), .74, srgb('#9a6a3a'))
# back shelves with bottles, glasses, coconuts
for y in (1.15, 1.6, 2.02):
    box(WD, F, (.1, y, -D2 + .17), (3.7, .04, .28), srgb('#8b5a30'), .008)
    x = -1.62
    while x < 1.85:
        k = rnd.random(); c = (x, y + .02, -D2 + .16 + rnd.uniform(-.03, .03))
        if k < .62: bottle(F, c, rnd.uniform(.22, .33), srgb(rnd.choice(['#1f5a35', '#7a3b12', '#c9a227', '#2a6f8f', '#d9d3c2', '#7c1f2b', '#b0561a'])), rnd.uniform(.03, .042)); x += rnd.uniform(.10, .15)
        elif k < .85: lathe(D['Glass'], F, [(.026, c[1]), (.034, c[1] + .11)], (1, 1, 1), 9, (c[0], 0, c[2]), close_top=False); x += .10
        else: ball(D['Stone'], F, (c[0] + .04, c[1] + .08, c[2]), .085, srgb('#6b4a2c'), 12, 8); x += .22
bowl(C1, (-1.5, 1.13, .02), .17, '#d8c7a2', 7, '#e8a02c'); bowl(C1, (.75, 1.13, .04), .15, '#5b8f8a', 6, '#cfd05a')
for x, c in ((-.7, '#e4572e'), (.1, '#f2a541'), (1.5, '#e85d75')):   # drinks: coconut or glass, straw, umbrella
    G = C1.at(x, 1.13, .1); lathe(D['Ceramic'], G, [(.04, 0), (.075, .05), (.07, .11), (.062, .11), (.055, .09)], srgb('#7a5534'), 14); tube(PT, G, [(.02, .08, 0), (.05, .24, .01)], .005, srgb(c), 5); cyl(WD, G, (-.02, .09, 0), (-.05, .24, .02), .002, .002, WOOD, 4); lathe(PT, G, [(.06, .215), (.03, .235), (.002, .25)], srgb(c), 10, (-.05, 0, .02), close_bottom=False)
lantern(C1.at(-1.95, 1.13, .02), 7, .8); lantern(F.at(0, 2.05, 1.0), 14, 1.1); lantern(F.at(-2.2, 2.05, -.6), 10, 1.0); lantern(F.at(1.9, 2.05, -.8), 10, 1.0)
for x, z in ((0, 1.0), (-2.2, -.6), (1.9, -.8)): cyl(MT, F, (x, 2.5, z), (x, 2.75, z), .005, .005, IRON, 4)
sign('SignBar', F.at(0, 2.52, D2 + .62), 2.5, .56); [rope(F, [(s * 1.1, 3.12, D2 + .6), (s * 1.1, 3.3, D2 + .5)], .012) for s in (-1, 1)]
sign('SignMenu', F.at(-W2 + .02, 1.05, D2 + .12, ry=-.06), .6, .84)
surfboard(F.at(W2 + .42, -.05, .4, rx=-.13, ry=PI / 2 - .2), 2.2, .28, '#efe7d3', '#d9482b'); surfboard(F.at(W2 + .46, -.05, -.35, rx=-.15, ry=PI / 2 - .1), 2.0, .27, '#2f8f95', '#f0c14b'); surfboard(F.at(W2 + .44, -.05, -1.1, rx=-.12, ry=PI / 2 - .25), 2.35, .29, '#f0e9da', '#27608f')
barrel(F.at(-W2 - .55, -.05, 1.3), 1.0); barrel(F.at(-W2 - .62, -.05, .55, ry=1), .9); crate(F.at(-W2 - .55, .75, 1.3, ry=.3), (.46, .22, .34), srgb('#e8c02e')); crate(F.at(-W2 - .7, -.04, -.35, ry=.1), (.6, .4, .42), srgb('#5e8c3a'))
def wpt(p): return tuple(F(np.array([p]))[0])
strand(wpt((-W2, 2.5, D2 + .5)), wpt((W2, 2.5, D2 + .5)), .22, 12, watts=2.2); strand(wpt((W2, 2.5, D2 + .5)), wpt((W2, 2.5, -D2)), .15, 8, watts=2.0)
# two high tables on the sand
for x, z in ((12.9, 1.2), (21.9, -.9)): G = at_ground(x, z); cyl(WD, G, (0, -.2, 0), (0, 1.0, 0), .07, .06, WOODD, 10); lathe(WD, G, [(.42, .99), (.44, 1.01), (.44, 1.035), (.40, 1.05)], srgb('#8b5a30'), 26); lantern(G.at(.05, 1.05, 0), 6, .75); [stool(at_ground(x + math.cos(a) * .78, z + math.sin(a) * .78), .72, srgb('#9a6a3a')) for a in (.4, 2.5, 4.4)]

# ================= sunset beach =================
FIRE = (-7.6, -6.4); campfire(at_ground(*FIRE)); B.anchors.append(('fire', [FIRE[0], H(*FIRE) + .1, FIRE[1]], 1, 0))
for a, L, q in ((.2, 1.9, 1.75), (2.3, 1.7, 1.8), (4.25, 1.6, 1.85)): x, z = FIRE[0] + math.cos(a) * q, FIRE[1] + math.sin(a) * q; G = at_ground(x, z, 0); d = np.array([-math.sin(a), 0, math.cos(a)]) * L / 2; pole(G, d + [0, .15, 0], -d + [0, .17, 0], .19, srgb('#a08c72'), 14)
for x, z, ry, t, st in ((-11.8, -5.4, -.55, '#efe6d2', '#d9603a'), (-10.5, -4.7, -.50, '#efe6d2', '#d9603a'), (3.4, -5.6, -.30, '#e9e2d2', '#2f8f95'), (4.7, -5.2, -.26, '#e9e2d2', '#2f8f95')): lounger(at_ground(x, z, ry + PI, .0), t, st)
for x, z in ((-11.5, -4.0), (4.0, -4.3)): umbrella(at_ground(x, z), 2.4, 1.6)
for x, z in ((-11.0, -5.4), (4.05, -5.8)): G = at_ground(x, z); lathe(WD, G, [(.20, .34), (.21, .37), (.18, .38)], WOOD, 16); cyl(WD, G, (0, -.05, 0), (0, .35, 0), .05, .04, WOODD, 8); G2 = G.at(.05, .38, 0); lathe(D['Ceramic'], G2, [(.04, 0), (.07, .05), (.062, .11), (.05, .10)], srgb('#7a5534'), 12); tube(PT, G2, [(.02, .08, 0), (.045, .22, .01)], .005, RED, 5)
TORCH = [(-9.6, -9.0), (-4.6, -8.6), (.9, -7.6), (6.1, -5.6), (-3.1, 1.9), (4.4, 2.0), (21.4, 1.3), (-12.9, -3.7)]
for x, z in TORCH: p = tiki(at_ground(x, z)); B.anchors.append(('torch', [float(v) for v in p], 1, 0))
F = at_ground(-4.0, -7.6, .5)    # sandcastle, bucket and spade
SANDC = srgb('#cdb183')
for x, z, r, h in ((0, 0, .20, .30), (-.3, -.22, .12, .24), (.32, -.2, .12, .26), (-.28, .26, .12, .22), (.3, .26, .11, .24)):
    lathe(D['Stone'], F, [(r * 1.2, -.03), (r * 1.02, h * .55), (r, h), (r * 1.08, h + .02), (r * 1.08, h + .05), (r * .8, h + .05), (r * .75, h + .02)], SANDC, 14, (x, 0, z)); [box(D['Stone'], F, (x + math.cos(a) * r * .95, h + .065, z + math.sin(a) * r * .95), (.035, .04, .035), SANDC) for a in np.arange(0, 6.2, 6.283 / 7)]
for a, b in (((-.3, -.22), (.32, -.2)), ((.32, -.2), (.3, .26)), ((-.28, .26), (-.3, -.22))): box(D['Stone'], F.at((a[0] + b[0]) / 2, .06, (a[1] + b[1]) / 2, ry=-math.atan2(b[1] - a[1], b[0] - a[0])), (0, 0, 0), (math.dist(a, b), .15, .06), SANDC, .015)
lathe(PT, F, [(.075, 0), (.10, .17), (.107, .17), (.10, .165), (.07, .02)], srgb('#2c7fb8'), 16, (.75, 0, .1), close_top=False); tube(PT, F, [(.65, .16, .1), (.70, .27, .1), (.80, .27, .1), (.85, .16, .1)], .006, WHITE, 5); box(PT, F.at(.55, .03, .45, ry=.7, rx=.1), (0, 0, 0), (.09, .012, .14), srgb('#e4572e'), .005); tube(PT, F, [(.6, .035, .50), (.76, .05, .68)], .011, srgb('#e4572e'), 6)
# signpost at the fork
F = at_ground(-2.6, 1.3, -.5); cyl(WD, F, (0, -.4, 0), (.03, 2.35, 0), .06, .05, WOODG, 10)
for i, (y, a, L) in enumerate(((2.12, .5, .95), (1.86, -2.3, .9), (1.60, -.5, .85), (1.34, 2.7, .8))): sign(f'SignArrow{i}', F.at(.02, y - .1, .0, ry=a).at(L * .42, 0, .05), L, .19, srgb('#8a6d4c'))

# ================= cove =================
rowboat(at_ground(22.7, -4.0, 1.0, .08).at(0, 0, 0, rx=.16), 3.7, 1.32, .6, '#2f8f95', '#efe6d2', '#c4553a')
for p, q, r in (((24.8, .2, 2.2), (27.3, .1, .9), .14), ((22.0, .15, 2.9), (23.0, .2, 4.1), .09), ((-14.0, .1, -9.4), (-12.4, .12, -9.9), .10), ((2.9, .1, -7.6), (4.6, .12, -7.2), .11)):   # driftwood
    a = np.array([p[0], H(p[0], p[2]) + p[1] * .6, p[2]]); b = np.array([q[0], H(q[0], q[2]) + q[1] * .6, q[2]]); d = b - a; c = srgb('#b7ab98'); tube(D['Wood'], WORLD, [a, a + d * .3 + [.05, .08, -.05], a + d * .7 + [-.04, .10, .06], b + [0, .05, 0]], [r, r * .9, r * .7, r * .3], c, 10); tube(D['Wood'], WORLD, [a + d * .45 + [0, .06, 0], a + d * .6 + [.1, .4, .22], a + d * .72 + [.12, .62, .3]], [r * .5, r * .3, r * .1], c, 7); tube(D['Wood'], WORLD, [a, a + [-.2, .22, .1], a + [-.36, .2, .26]], [r * .7, r * .35, r * .1], c, 7)
# old chest half buried in the sand
F = at_ground(23.4, 3.0, 2.5, -.10).at(0, 0, 0, rz=.10); box(WD, F, (0, .2, 0), (.8, .42, .48), srgb('#5b3d24'), .012)
for i in range(7): t0, t1 = i / 7 * PI, (i + 1) / 7 * PI; G = F.at(0, .42, -.24, rx=1.0).at(0, 0, .24); quad(WD, G, [(-.4, math.sin(t0) * .22, math.cos(t0) * .24), (.4, math.sin(t0) * .22, math.cos(t0) * .24), (.4, math.sin(t1) * .22, math.cos(t1) * .24), (-.4, math.sin(t1) * .22, math.cos(t1) * .24)], vary(srgb('#5b3d24')), [(0, i * .1), (.8, i * .1), (.8, i * .1 + .1), (0, i * .1 + .1)])
for x in (-.3, .3): box(MT, F, (x, .2, 0), (.05, .435, .50), BRASS, .006)
for i in range(60): a, q = rnd.uniform(0, 6.28), math.sqrt(rnd.random()); lathe(MT, F.at(math.cos(a) * q * .34, .40 + (1 - q) * .08 + rnd.uniform(0, .02), math.sin(a) * q * .19, rx=rnd.uniform(-.5, .5), rz=rnd.uniform(-.5, .5)), [(.026, 0), (.026, .005)], srgb('#e0b040'), 9)

# ================= shells, starfish, coconuts, pebbles =================
def shell(x, z, k=1.0):
    F = at_ground(x, z, rnd.uniform(0, 6), .01).at(0, 0, 0, rz=1.45); c = srgb(rnd.choice(['#f0dcc4', '#e9bfa4', '#f4ead9', '#d9a58a'])); prof = [(.002, .0)] + [(.006 + .034 * t * k + .0035 * math.sin(t * 34), t * .085 * k) for t in np.linspace(.05, 1, 10)] + [(.012, .098 * k)]; lathe(D['Ceramic'], F, prof, c, 8, (0, -.04 * k, 0))
def starfish(F, r, c, B_='Ceramic'):
    n, V, f = 40, [(0, r * .20, 0)], []
    for q, h in ((.35, .19), (.7, .12), (1.0, 0)): V += [(math.cos(a) * r * q * (.42 + .58 * abs(math.cos(a * 2.5)) ** 1.6), h * r * (.6 + .4 * abs(math.cos(a * 2.5))), math.sin(a) * r * q * (.42 + .58 * abs(math.cos(a * 2.5)) ** 1.6)) for a in np.arange(n) / n * 2 * PI]
    f = [[0, 1 + (j + 1) % n, 1 + j] for j in range(n)] + [[1 + i * n + j, 1 + i * n + (j + 1) % n, 1 + (i + 1) * n + (j + 1) % n, 1 + (i + 1) * n + j] for i in range(2) for j in range(n)]; V = np.array(V); D[B_].add(F(V), f, [[(V[i][0], V[i][2]) for i in g] for g in f], c)
def beach_pt(s0, s1, x0=-13, x1=24):
    for _ in range(400):
        x, z = rnd.uniform(x0, x1), rnd.uniform(-14, 4); s = S(x, z)
        if s0 < s < s1 and abs(x - PX) > 1.6: return x, z
    return x, z
for i in range(46): x, z = beach_pt(.5, 3.5); shell(x, z, rnd.uniform(.5, 1.25))
for i in range(7): x, z = beach_pt(.3, 2.0); starfish(at_ground(x, z, rnd.uniform(0, 6), .005), rnd.uniform(.08, .13), srgb(rnd.choice(['#d8632f', '#c9462f', '#e09a4a'])))
pebbles(90, lambda: (lambda p: (p[0], H(*p), p[1]))(beach_pt(-.6, 1.6)), (.02, .06), '#9a8f80')
for i in range(9): x, z = beach_pt(3, 7); G = at_ground(x, z, 0, .07); ball(D['Stone'], G, (0, 0, 0), .115, srgb('#6e5637') if i % 2 else srgb('#7c8a3c'), 14, 10, (1, 1.15, 1))

# ================= reef =================
CO = D['Coral']; reefc = ['#d9775f', '#e0a24a', '#b56ba0', '#7fa35a', '#c9b06a', '#d0607a', '#6f8fb5', '#e5c58a']
def rfr(x, z): return Frame((x, H(x, z) - .04, z)).at(0, 0, 0, ry=rnd.uniform(0, 6))
def brain(x, z, r, c):
    v, f = boulder((0, 0, 0), r, (1, .72, 1), 4 if r > .42 else 3, rnd.random() * 9, .10); n = v / np.linalg.norm(v, axis=1)[:, None]; g = np.sin(fbm(n * 2.6 + r, 2) * 26 + n[:, 0] * 9); v = v * (1 + .035 * g)[:, None]; F = rfr(x, z).at(0, r * .3, 0); c = vary(srgb(c), .1); T = [shade(c, .62 + .5 * max(0.0, float(q))) for q in g]
    base = CO.n; CO.v.append(F(v)); CO.n += len(v)
    for q in f: CO.f.append([i + base for i in q]); CO.uv.extend([(v[i][0], v[i][1] + v[i][2]) for i in q]); CO.c.extend([T[i] for i in q])
def staghorn(x, z, h, c):
    F = rfr(x, z)
    def br(p, d, L, r, lv):
        q = p + d * L; tube(CO, F, [p, (p + q) / 2 + np.array([rnd.uniform(-.02, .02) for _ in range(3)]), q], [r, r * .85, r * .62], vary(shade(srgb(c), .8 + .22 * (4 - lv)), .1), 5, False)
        if lv: [br(q, (lambda e: e / np.linalg.norm(e))(d + np.array([rnd.uniform(-.8, .8), rnd.uniform(-.05, .5), rnd.uniform(-.8, .8)])), L * rnd.uniform(.6, .85), r * .68, lv - 1) for _ in range(2 + (lv == 3))]
        else: ball(CO, F, q, r * .7, srgb('#f3e3cf'), 5, 3)
    for i in range(4): a = i * 1.57 + rnd.random(); br(np.array([math.cos(a) * .08, 0, math.sin(a) * .08]), (lambda e: e / np.linalg.norm(e))(np.array([math.cos(a) * .7, 1, math.sin(a) * .7])), h * .36, h * .055, 3)
def table_coral(x, z, r, c): F = rfr(x, z); lathe(CO, F, [(r * .22, 0), (r * .12, r * .3), (r * .3, r * .48), (r * .8, r * .58), (r, r * .62), (r * .97, r * .66), (r * .5, r * .60), (.02, r * .57)], srgb(c), 30, wob=.06); [ball(CO, F, (math.cos(a) * q * r, r * .625, math.sin(a) * q * r), r * .05, vary(shade(srgb(c), 1.25), .15), 5, 3) for a, q in ((rnd.uniform(0, 6.28), math.sqrt(rnd.random()) * .92) for _ in range(30))]
def sponge(x, z, h, c):
    F = rfr(x, z)
    for i in range(rnd.randint(4, 7)): a = i * 1.1; q = h * .22; H1 = h * rnd.uniform(.55, 1.1); r = h * .11; lathe(CO, F.at(math.cos(a) * q, 0, math.sin(a) * q, rx=math.sin(a) * .22, rz=-math.cos(a) * .22), [(r * .7, 0), (r, H1 * .5), (r * 1.12, H1 * .96), (r * .95, H1), (r * .7, H1 * .96), (r * .55, H1 * .6), (.01, H1 * .5)], vary(srgb(c), .12), 12, wob=.05)
def anemone(F, r, c):
    lathe(CO, F, [(r * .6, 0), (r * .55, r * .5), (r * .3, r * .55)], shade(srgb(c), .6), 12)
    for i in range(26): a = i * 2.4; q = math.sqrt(i / 26) * r * .55; d = q / r * 1.6; tube(CO, F, [(math.cos(a) * q, r * .5, math.sin(a) * q), (math.cos(a) * (q + r * .25 * d), r * .9, math.sin(a) * (q + r * .25 * d)), (math.cos(a + .3) * (q + r * .7 * d), r * 1.15 - d * r * .3, math.sin(a + .3) * (q + r * .7 * d))], [r * .08, r * .07, r * .05], vary(srgb(c), .12), 4, False)
def urchin(F, r): ball(CO, F, (0, r * .6, 0), r * .55, srgb('#241a26'), 10, 7); [cyl(CO, F, tuple(np.array(d) * r * .4 + [0, r * .6, 0]), tuple(np.array(d) * r * 1.5 + [0, r * .6, 0]), r * .045, r * .008, srgb('#2f2233'), 4, False) for d in ((lambda a, y: (math.cos(a) * math.sqrt(1 - y * y), y, math.sin(a) * math.sqrt(1 - y * y)))(i * 2.4, 1 - i / 44 * 1.3) for i in range(44))]
def clam(F, r, c):
    for s in (-1, 1): sheet(CO, F, lambda p, q, s=s: ((p - .5) * 2 * r * math.sin(q * PI * .5 + .05) ** .6, q * r * .8 + .03 * math.sin(p * 26) * q, s * (r * .5 * math.sin(q * PI) * math.sin(p * PI) ** .7 + r * .16 * q + .05 * r * math.sin(p * 26) * q)), 26, 8, srgb('#cfc3a8'), flip=s < 0)
    sheet(CO, F, lambda p, q: ((p - .5) * 1.7 * r, r * .68 + .04 * r * math.sin(p * 26), (q - .5) * r * .5 * math.sin(p * PI)), 22, 5, srgb(c), flip=True)
def patch(cx, cz, rad, n):
    for i in range(n):
        a, q = rnd.uniform(0, 6.28), math.sqrt(rnd.random()) * rad; x, z = cx + math.cos(a) * q, cz + math.sin(a) * q; y = H(x, z)
        if y > -.55 or abs(x - PX) < 1.5 and z > -32: continue
        c = rnd.choice(reefc); room = -y - .12; k = rnd.random()
        if k < .26: brain(x, z, min(rnd.uniform(.25, .6), room * .7), c)
        elif k < .56: staghorn(x, z, min(rnd.uniform(.45, .85), room), c)
        elif k < .70: table_coral(x, z, min(rnd.uniform(.35, .7), room), c)
        elif k < .88: sponge(x, z, min(rnd.uniform(.35, .7), room), rnd.choice(['#d8892e', '#b05aa0', '#e2c84c', '#d9604a']))
        elif k < .95: anemone(rfr(x, z), .17, rnd.choice(['#d8a0b8', '#a8c878', '#e6c49a']))
        else: clam(rfr(x, z), .26, rnd.choice(['#2f7fb0', '#5a4fb0', '#2f9a8a']))
patch(4.8, -18.6, 3.4, 26); patch(6.6, -23.5, 2.6, 11); patch(1.5, -14.8, 2.4, 9); patch(-3.5, -18, 3.2, 10); patch(17.2, -17.5, 2.8, 9); patch(8.0, -14.2, 1.6, 5)
for i in range(10): x, z = rnd.uniform(-6, 9), rnd.uniform(-20, -12); (starfish(rfr(x, z).at(0, .03, 0), .14, srgb('#d8632f'), 'Coral') if H(x, z) < -.4 else None)
for px, pz, r in POOLS:
    for i in range(int(5 * r) + 2):
        a, q = rnd.uniform(0, 6.28), rnd.uniform(.2, .8) * r; x, z = px + math.cos(a) * q, pz + math.sin(a) * q; G = rfr(x, z).at(0, .03, 0); k = rnd.random()
        anemone(G, .09, rnd.choice(['#c0583e', '#7fa35a', '#c77f9d'])) if k < .4 else urchin(G, .07) if k < .65 else starfish(G, .10, srgb(rnd.choice(['#d8632f', '#7a4f9a', '#c9462f'])), 'Coral')

# ================= sloop, a separate node that rides the swell =================
Q = Bufs(); L, BM = 8.6, 1.32; FP = lambda t: 1 - abs(t) ** (2.3 if t > 0 else 3.6) * (1 if t > 0 else .32)
def hull(u, v, off=0.0):
    t = u * 2 - 1; w = max(.004, FP(t)) * BM; sheer = .82 + .30 * max(t, 0) ** 2 + .06 * t * t; keel = -.62 * (1 - max(t, 0) ** 3.2) * (1 - .55 * max(-t, 0) ** 3) - .02; a = v * PI / 2; return (t * L / 2 + max(t, 0) ** 3 * .55 * v, keel + (sheer - keel) * (1 - math.cos(a) ** .9 if v < 1 else 1), max(0.0, w - off) * math.sin(a) ** .8)
F = WORLD; HB, W_ = Q['Paint'], Q['Wood']
rows = [(0, .42, srgb('#7a2a20')), (.42, .56, srgb('#7a2a20')), (.56, .62, WHITE), (.62, .80, NAVY), (.80, .93, NAVY), (.93, .965, srgb('#d9b45a')), (.965, 1, NAVY)]
for sd in (-1, 1):
    for a, b, c in rows: sheet(HB, F, lambda p, q, a=a, b=b: (lambda k: (k[0], k[1], sd * k[2]))(hull(p, a + (b - a) * q)), 40, max(2, int((b - a) * 14)), c, L, 1, flip=sd < 0)
    tube(W_, F, [(lambda k: (k[0], k[1] + .02, sd * k[2]))(hull(p, 1)) for p in np.linspace(0, .995, 34)], .035, TEAK, 7)
    for p in np.linspace(.06, .96, 9): k = hull(p, 1, .05); cyl(Q['Metal'], F, (k[0], k[1], sd * k[2]), (k[0], k[1] + .62, sd * k[2]), .011, .011, srgb('#c9c9c9'), 6)
    for y in (.60, .32): tube(Q['Metal'], F, [(lambda k: (k[0], k[1] + y, sd * k[2]))(hull(p, 1, .05)) for p in np.linspace(.06, .96, 22)], .005, srgb('#c9c9c9'), 4)
sheet(HB, F, lambda p, q: (hull(0, max(.02, p))[0] - .001, hull(0, max(.02, p))[1], (q * 2 - 1) * hull(0, max(.02, p))[2]), 12, 10, NAVY, flip=False)
for i in range(15):    # teak deck in planks
    a, b = -1 + i * 2 / 15, -1 + (i + 1) * 2 / 15; sheet(W_, F, lambda p, q, a=a, b=b: (lambda k: (k[0], k[1] - .05 + .05 * (1 - ((a + (b - a) * q)) ** 2), (a + (b - a) * q) * k[2]))(hull(p, 1, .03)), 30, 1, vary(TEAK, .16), L, .16, flip=True)
def cabin(u, v):  # rounded trunk
    x = -.55 + u * 2.75; w = .78 * (1 - .28 * u * u); a = (v * 2 - 1); return (x + (.18 * (1 - abs(a)) if u > .99 else 0), .86 + .46 * (1 - abs(a) ** 6) ** .5 * (1 - .28 * u), a * w)
sheet(HB, F, cabin, 14, 26, WHITE, 2.7, 1.8, flip=True); quad(HB, F, [(-.55, .86, -.78), (-.55, .86, .78), (-.55, 1.32, .7), (-.55, 1.32, -.7)], WHITE); quad(HB, F, [(2.2, .84, .56), (2.2, .84, -.56), (2.2, 1.16, -.5), (2.2, 1.16, .5)], WHITE); box(W_, F, (-.57, 1.08, 0), (.05, .44, .52), TEAK, .01); box(W_, F, (-.1, 1.34, 0), (.9, .05, .62), TEAK, .015)
for s in (-1, 1):
    tube(W_, F, [(.1, 1.36, s * .52), (1.0, 1.36, s * .48), (1.9, 1.24, s * .40)], .02, TEAK, 6)
    for x, r in ((-.05, .10), (.65, .10), (1.3, .085)): G = Frame((x, 1.06, s * (.772 * (1 - .28 * ((x + .55) / 2.75) ** 2) + .012)), (s, 0, 0), (0, 1, 0), (0, 0, s)); lathe(Q['Glow'], Frame(G.o, G.m[0], G.m[2], G.m[1]), [(r, 0), (r * .96, .012)], srgb('#ffb45e'), 14); tube(Q['Metal'], G, [(math.cos(t) * r, math.sin(t) * r, .01) for t in np.linspace(0, 2 * PI, 17)], .014, BRASS, 6, False)
    box(W_, F, (-1.85, 1.02, s * .72), (2.1, .28, .06), TEAK, .015); box(W_, F, (-1.85, .97, s * .50), (1.9, .05, .40), TEAK, .012)
    for x in (-2.4, 0.4, 2.0): k = hull((x / L) + .5, .82); lathe(HB, F, [(.02, -.42), (.09, -.34), (.10, 0), (.09, .22), (.03, .30)], WHITE, 12, (x, .30, s * (k[2] + .11))); cyl(Q['Cloth'], F, (x, .58, s * (k[2] + .11)), (x, 1.35, s * (k[2] + .03)), .008, .008, ROPE, 4)
tube(W_, F, [(-3.55, 1.05, 0), (-3.2, 1.35, .02), (-2.3, 1.42, .08)], [.03, .026, .022], TEAK, 7)     # tiller
MX = .95; tube(W_, F, [(MX, .9, 0), (MX, 5, 0), (MX - .04, 10.2, 0)], [.085, .075, .045], srgb('#b98a52'), 12); tube(W_, F, [(MX - .1, 1.95, 0), (-2.9, 2.02, 0)], [.055, .045], srgb('#b98a52'), 10)
for i in range(3): k = [(MX - .2, 2.09, 0), (-.4, 2.16, 0), (-1.6, 2.14, 0), (-2.75, 2.10, 0)]; tube(Q['Cloth'], F, [(x, y + .07 * i, .03 * math.sin(i * 2)) for x, y, _ in k], [.12 - .02 * i, .15 - .02 * i, .13 - .02 * i, .07], srgb('#efe6d2'), 12)
for x in np.linspace(.5, -2.6, 8): lashing(F, (x, 2.16, 0), .17, turns=2, h=.02) if False else tube(Q['Cloth'], F, [(x, 2.16 + math.cos(t) * .18, math.sin(t) * .16) for t in np.linspace(0, 2 * PI, 13)], .009, ROPE, 5, False)
MT2 = Q['Metal']; top = (MX - .04, 10.1, 0)
for p in ((L / 2 + .45, 1.1, 0), (-L / 2, .92, 0), (MX - .1, .9, 1.22), (MX - .1, .9, -1.22)): tube(MT2, F, [p, top], .008, srgb('#8d8d8d'), 4)
for s in (-1, 1): cyl(W_, F, (MX - .02, 6.2, 0), (MX - .02, 6.25, s * .72), .025, .018, TEAK, 7); tube(MT2, F, [(MX - .1, .9, s * 1.22), (MX - .02, 6.25, s * .72), (MX - .04, 9.4, 0)], .006, srgb('#8d8d8d'), 4)
tube(Q['Cloth'], F, [(L / 2 + .28, 1.45, 0), (2.7, 5.1, 0), (MX + .22, 9.3, 0)], [.075, .06, .03], srgb('#d9603a'), 10)      # furled jib
tube(W_, F, [(L / 2 - .3, 1.08, 0), (L / 2 + .95, 1.28, 0)], [.05, .035], srgb('#b98a52'), 9)
tube(HB, F, [(math.cos(t) * .24 - 2.95, 1.55 + math.sin(t) * .24, 1.05) for t in np.linspace(0, 2 * PI, 25)], .05, srgb('#d8451f'), 8, False); cyl(W_, F, (-4.05, .9, .3), (-4.35, 2.0, .3), .014, .012, TEAK, 6)
_l = D; D = Q; lantern(Frame((-1.6, 1.62, 0)), 0, .9); lantern(Frame((MX - .3, 2.6, .0)), 0, .7); D = _l; LAMPS = [l for l in LAMPS if l[1] > 0]
SL = (8.2, 0.0, -28.2); SRY = PI / 2 - .10
B.node('Sloop', Q, SL, SRY); LAMPS += [((SL[0], 1.7, SL[2] + 1.6), 9, (1, .60, .27))]
def boatpt(p): c, s = math.cos(SRY), math.sin(SRY); return (SL[0] + p[0] * c + p[2] * s, SL[1] + p[1], SL[2] - p[0] * s + p[2] * c)
rope(WORLD, [boatpt((3.6, 1.15, -1.0)), (END[0] + .15, PY + .6, END[2] + .15)], .016, ROPE, .35, 12); rope(WORLD, [boatpt((-3.9, 1.0, -.9)), (END[0] + .15, PY + .5, END[3] - .1)], .016, ROPE, .3, 12)

# ================= palms: trunks here, fronds at runtime =================
PALMS = [(-6.4, -1.6, 7.6, -1.9, 2.2), (-5.2, -.6, 8.8, -1.5, 1.8), (2.6, -1.6, 6.9, -1.2, 3.0), (4.6, -.6, 8.4, -.9, 2.0), (-13.6, -6.4, 7.0, -1.0, 3.4), (-14.2, -4.9, 8.6, -1.9, 2.0), (9.6, -4.4, 7.4, -1.9, 2.8), (21.6, -5.2, 7.8, -1.2, 2.6), (22.6, -2.4, 9.0, -.6, 1.6), (13.6, .9, 8.6, 1.3, 1.0), (-3.7, 3.4, 8.2, 1.6, .9), (3.8, 3.6, 9.4, 1.2, 1.2), (-8.6, 2.0, 9.0, 2.2, 1.0), (-13.0, 1.4, 8.0, 2.6, 1.6), (-17.6, .6, 7.2, 2.8, 1.8), (8.8, 2.9, 9.2, .9, .8), (15.4, 5.6, 8.4, .5, 1.2), (20.6, 5.8, 9.0, .3, 1.6), (24.0, 4.0, 6.6, -.3, 2.4), (24.6, 9.6, 7.8, .2, 1.9), (0.6, 7.8, 9.8, 1.6, .8), (-6.0, 7.4, 9.4, 2.0, 1.0), (-11.6, 6.4, 8.8, 2.4, 1.2), (6.0, 8.6, 9.6, 1.0, 1.0), (11.6, 8.2, 9.0, .8, 1.4), (-17.4, 5.0, 8.0, 2.6, 1.8), (17.4, 10.2, 8.6, .9, 1.8), (-1.6, 12.6, 8.2, 1.5, 2.2), (-9.0, 12.0, 8.4, 1.9, 2.0), (6.4, 13.6, 7.8, 1.3, 2.2), (12.0, 13.0, 8.0, 1.0, 1.8), (-22.6, 1.8, 7.0, 3.0, 2.0), (-15.6, 10.2, 7.6, 2.2, 1.9), (-19.4, -2.8, 6.4, -2.6, 1.8)]
def frond_proxy(p, d, L):
    side = np.cross(d, (0, 1, 0)); side /= np.linalg.norm(side); n = 6; V, F2 = [], []
    for i in range(n + 1): t = i / n; c = p + d * L * t * (1 - .12 * t) + np.array([0, -L * .42 * t * t, 0]); w = .42 * math.sin(PI * min(1, t * .9 + .12)); V += [c + side * w + [0, -w * .4, 0], c, c - side * w + [0, -w * .4, 0]]
    for i in range(n): F2 += [[i * 3, i * 3 + 3, i * 3 + 4, i * 3 + 1], [i * 3 + 1, i * 3 + 4, i * 3 + 5, i * 3 + 2]]
    return np.array(V), F2
crowns = []
for i, (x, z, h, a, lean) in enumerate(PALMS):
    y = H(x, z); d = np.array([math.cos(a), 0, math.sin(a)]); P = [np.array([x, y - .4, z]) + d * lean * (t ** 1.7) + np.array([0, (h + .4) * t, 0]) for t in np.linspace(0, 1, 26)]; r = [(.125 + .13 * math.exp(-t * 14) + .012 * (k % 2)) * (1 - .32 * t) for k, t in enumerate(np.linspace(0, 1, 26))]
    tube(D['Bark'], WORLD, P, r, vary(srgb('#9b8871'), .12), 14); top = P[-1]; B.anchors.append(('palm', [float(v) for v in top], round(rnd.uniform(.9, 1.12), 3), float(a)))
    for k in range(6): q = k * 1.05 + i; ball(D['Stone'], WORLD, tuple(top + np.array([math.cos(q) * .2, -.16 - .06 * (k % 2), math.sin(q) * .2])), .11, srgb('#7c8a3c') if k % 3 else srgb('#8a6a35'), 8, 6, (1, 1.2, 1))
    lathe(D['Thatch'], WORLD, [(.13, -.42), (.19, -.2), (.17, .05), (.06, .22)], srgb('#8a6b42'), 10, tuple(top), wob=.12)
    for k in range(18): q, e = k * 2.4 + i, .75 - k / 18 * 1.25; crowns.append(frond_proxy(top, np.array([math.cos(q) * math.cos(e), math.sin(e), math.sin(q) * math.cos(e)]), 3.1))
v, f = merge(crowns); B.proxy(v, f, '#5c6b2a', 'fronds')
a, b = PALMS[4], PALMS[5]; hammock((-13.45, H(-13.6, -6.4) + 1.55, -6.55), (-9.95, H(-9.6, -7.9) + 1.5, -8.0), .85) ; cyl(D['Wood'], WORLD, (-9.85, H(-9.8, -8.0) - .4, -8.05), (-9.95, H(-9.8, -8.0) + 1.75, -8.02), .085, .07, srgb('#8a6d4c'), 12)
strand((PALMS[0][0], H(PALMS[0][0], PALMS[0][1]) + 3.3, PALMS[0][1]), (PALMS[1][0], H(PALMS[1][0], PALMS[1][1]) + 3.5, PALMS[1][1]), .5, 9, watts=2.4); strand((PALMS[2][0], H(PALMS[2][0], PALMS[2][1]) + 3.3, PALMS[2][1]), (PALMS[3][0], H(PALMS[3][0], PALMS[3][1]) + 3.4, PALMS[3][1]), .4, 6, watts=2.4)

# ================= undergrowth: anchors for the runtime, blobs for the bake =================
blobs, taken = [], [(x, z, .5) for x, z, *_ in PALMS] + [(HUT[0], HUT[1], 5.0), (FIRE[0], FIRE[1], 3.4), (12.9, 1.2, 1.4), (21.9, -.9, 1.4), (-2.6, 1.3, .7), (23.4, 3.0, 1.0)] + [(x, z, .5) for x, z in TORCH] + [(-2.6, .2, 2.4), (-3.6, -2.6, 2.2), (-13.2, -2.4, 2.2), (-15.4, -3.9, 1.8), (-18.4, -5.9, 1.6), (-9.6, -2.9, 2.0), (23.4, .4, 2.2), (25.6, -.4, 2.0)]
def plant(kind, n, smin_, smax_, gap, size, blob=0, pd=1.35, x0=-27, x1=29, z0=-11, z1=18, ymax=3.4):
    k = 0
    for _ in range(n * 60):
        x, z = rnd.uniform(x0, x1), rnd.uniform(z0, z1); s = S(x, z)
        if not smin_ < s < smax_ or float(path_d(np.array([x]), np.array([z]))[0]) < pd + size * .35 or any((x - a) ** 2 + (z - b) ** 2 < (gap + r) ** 2 for a, b, r in taken): continue
        y = H(x, z)
        if y > ymax or head_d(x, z) < 3.2: continue
        q = size * rnd.uniform(.8, 1.25); B.anchors.append((kind, [round(x, 2), round(y, 3), round(z, 2)], round(q, 2), round(rnd.uniform(0, 6.28), 2))); taken.append((x, z, gap)); k += 1
        if blob: blobs.append(boulder((x, y + q * blob * .5, z), q * .55, (1, blob, 1), 2, x * z, .2))
        if k == n: return
plant('banana', 16, 6.5, 30, .9, 1.25, 0, 1.6); plant('hibiscus', 26, 6, 30, .7, 1.1, .9, 1.3); plant('seagrape', 26, 4.4, 9, .7, 1.2, .8, 1.5); plant('monstera', 34, 7, 30, .5, 1.0, .6, 1.2); plant('fern', 70, 6, 30, .32, .8, .4, 1.1); plant('grass', 150, 3.2, 12, .18, .62, 0, .9); plant('grass', 40, 1.0, 20, .2, .6, 0, 0, HX - 7, HX + 8, HZ - 5, HZ + 8, 9)
plant('ginger', 14, 8, 30, .5, .95, .6, 1.8)
v, f = merge(blobs); B.proxy(v, f, '#3e4d22', 'bushes')

# ================= what the visitor cannot walk through: x, z, radius =================
hx = lambda a, b: tuple(Frame((HUT[0], 0, HUT[1])).at(0, 0, 0, ry=HUTRY)(np.array([[a, 0, b]]))[0][[0, 2]])
SOLID = [(x, z, .26) for x, z, *_ in PALMS] + [(*hx(x, z), .12) for x, z in POST] + [(*hx(x, .80), .36) for x in np.arange(-1.7, 2.6, .5)] + [(*hx(2.6, z), .36) for z in np.arange(-.7, .8, .45)] + [(*hx(x, -D2 + .05), .22) for x in np.arange(-W2, W2 + .1, .36)] + [(*hx(-W2, z), .16) for z in np.arange(-D2, 0, .3)] + [(*hx(x, 1.44), .2) for x in (-1.45, -.55, .35, 1.25, 2.15)]
SOLID += [(*hx(W2 + .55, z), .3) for z in (.4, -.35, -1.1)] + [(*hx(-W2 - .6, z), .36) for z in (1.3, .55, -.35)] + [(HX, HZ, 2.8), (HX + 2.2, HZ - 2.6, .6), (HX - .4, HZ - 3.1, .3), (*FIRE, .8), (-2.6, 1.3, .1), (23.4, 3.0, .5), (-9.85, -8.05, .12)] + [(x, z, .08) for x, z in TORCH] + [(x, z, .08) for x, z in ((-11.5, -4.0), (4.0, -4.3))] + [(12.9, 1.2, .5), (21.9, -.9, .5)]
for a, L_, q in ((.2, 1.9, 1.75), (2.3, 1.7, 1.8), (4.25, 1.6, 1.85)): SOLID += [(FIRE[0] + math.cos(a) * q - math.sin(a) * t, FIRE[1] + math.sin(a) * q + math.cos(a) * t, .22) for t in (-.7, 0, .7)]
for x, z, ry in ((-11.8, -5.4, -.55), (-10.5, -4.7, -.50), (3.4, -5.6, -.30), (4.7, -5.2, -.26)): SOLID += [(x + math.sin(ry) * t, z + math.cos(ry) * t, .34) for t in (-.65, 0, .65)]
SOLID += [(22.7 + math.cos(1.0) * t, -4.0 - math.sin(1.0) * t, .6) for t in (-1.2, -.4, .4, 1.2)] + [(END[1] - .55, END[2] + .75, .34), (END[1] - 1.15, END[2] + .55, .3), (END[1] - .6, END[3] - .75, .4)]
SOLID = [[round(float(v), 2) for v in s] for s in SOLID]

# ================= light and bake =================
B.sun(SUN, 5.6, (1, .56, .27)); B.emit('Glow', 5)
for p, w, c in LAMPS: B.lamp(tuple(float(v) for v in p), w, c)
for x, z in TORCH: pass
for k, b in D.items(): B.detail(k, b, angle=82 if k == 'Coral' else 42)
B.extras['ground'] = ground_extra(height, -36, 36, -34, 20, .3); B.extras['layout'] = dict(pier=[PX, PZ0, RAMP, PZ1, PW, PY], swim=list(SWIM), end=list(END), hut=[HUT[0], HUT[1], HUTRY, W2, D2, HY + .15], rocks=[[round(float(v[:, 0].mean()), 2), round(float(v[:, 2].mean()), 2), round(float(np.hypot(v[:, 0] - v[:, 0].mean(), v[:, 2] - v[:, 2].mean()).max() * .82), 2)] for v, _ in ROCK if abs(v[:, 0].mean()) < 37 and v[:, 2].mean() > -22], sloop=list(SL) + [SRY], solid=SOLID, pools=[list(p) for p in POOLS])
log('anchors', len(B.anchors), 'lamps', len(LAMPS))
if '--views' in argv: B.render({'arrival': (-3.4, H(-3.4, -.6), -.6, -22, .02), 'harbor': (12.4, PY, -15, -8, 0), 'lighthouse': (-13, H(-13, -1.6), -1.6, 55, .22), 'lagoon': (8.9, PY - .22, -18.6, 62, -.3), 'sunset': (-9.8, H(-9.8, -3.0), -3.0, -30, 0), 'cove': (23.4, H(23.4, .6), .6, -78, -.05), 'bar': (13.4, H(13.4, -6.2), -6.2, -125, .02), 'boat': (PX - 1.5, PY, -24.5, 40, .1), 'top': (4, 46, -4, 0, -1.45)}, 1.0)
else: B.run(2048, 72)
