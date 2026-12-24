"""Mountain lake at golden hour for the Landscape scene: meadow, forest, boathouse, pier with a
steam launch, rose gazebo, creek with a footbridge and a small waterfall, lookout hill, far peaks.

    node scripts/blender/export_sky.mjs landscape        (once, needs the dev server)
    blender -b --factory-startup -P scripts/blender/build_landscape_world.py -- [--fast 8] [--views all --out DIR/]

Output: public/models/landscape/landscape-world.glb and the ground lightmap. The lake lies north
(-z) of the meadow; the sun stands low behind it.
"""
import os
_here = os.path.dirname(os.path.abspath(__file__)) + '/'
for _k in ('kit_mesh.py', 'kit_bake.py', 'kit_props.py'): exec(open(_here + _k).read())
B = Bake('landscape', 'landscape-sky.f32', 2.0)
AZ, EL = math.radians(20), math.radians(13)
SUN = (math.sin(AZ) * math.cos(EL), math.sin(EL), -math.cos(AZ) * math.cos(EL))
g = np.random.default_rng(77)
RED, TRIM, CEDAR, SHINGLE, MOSS, STONEC = srgb('#8d3627'), srgb('#efe6d2'), srgb('#a9743f'), srgb('#6d5a48'), srgb('#5d6b2f'), srgb('#8b857a')
def E3(x, z, k, s): x, z = np.broadcast_arrays(np.asarray(x, float), np.asarray(z, float)); return np.stack([x * k, np.full(x.shape, float(s)), z * k], -1).reshape(-1, 3)
def polyd(x, z, lines):
    x, z = np.asarray(x, float), np.asarray(z, float); d = np.full(np.broadcast(x, z).shape, 99.0)
    for L in lines:
        for a, b in zip(L, L[1:]): a, b = np.array(a, float), np.array(b, float); t = np.clip(((x - a[0]) * (b - a)[0] + (z - a[1]) * (b - a)[1]) / ((b - a) ** 2).sum(), 0, 1); d = np.minimum(d, np.hypot(x - a[0] - t * (b - a)[0], z - a[1] - t * (b - a)[1]))
    return d

# ================= terrain =================
HILL, BOAT, GAZ, PIER, CREEKX, OAK = (-6.0, 30.0), (-20.0, -12.5), (35.0, -11.0), (3.0, -5.0, -26.6), 26.0, (-12.5, 5.5)
CREEK = [(28.0, -18.0), (26.4, -8.0), (26.0, 3.0), (27.4, 10.0), (26.6, 16.6)]
PATHS = [[HILL, (-1.5, 25), (1.5, 19), (0.5, 12), (2.2, 5), (3, -3.5)], [(2.2, 5), (-5, 1.5), (-13, -0.5), (-20, -2.4), (-20, -5.4)], [(2.2, 5), (10, 3.6), (17, 4.6), (23.0, 3.0)], [(29, 3.0), (30.4, -1.5), (30.2, -6.4), (31.3, -9.3)], [(-6, 1.2), (-6.4, -4.4)], [(10, 3.6), (9.4, 0.4)]]
PADS = [(3.0, -4.6, 1.6, 2.2, .62), (-20.0, -5.0, 3.0, 3.0, .60), (GAZ[0], GAZ[1], 4.2, 3.0, .72), (22.4, 3.0, 1.3, 1.6, .74), (29.6, 3.0, 1.3, 1.6, .74), (9.4, -.6, 2.6, 2.4, .60), (OAK[0], OAK[1], 2.2, 3.0, 1.05), (HILL[0], HILL[1], 3.4, 11.0, 7.3)]
def shore(x, z):
    """metres from the water's edge: land positive"""
    x, z = np.asarray(x, float), np.asarray(z, float); s = (np.hypot((x - 2) / 46, (z + 36) / 28) - 1) * 30 + fbm(E3(x, z, .055, 3), 3) * 4.2 + fbm(E3(x, z, .26, 5), 3) * .8
    s = s - 3.2 * np.exp(-((x + 20) / 6.5) ** 2 - ((z + 12.5) / 4.5) ** 2) + 6.0 * np.exp(-((x - 35) / 7) ** 2 - ((z + 12) / 5.5) ** 2) + 2.6 * np.exp(-((x - 3) / 6) ** 2 - ((z + 6) / 3) ** 2) + 2.2 * np.exp(-((x + 6.4) / 4) ** 2 - ((z + 6.4) / 2.6) ** 2)
    c = polyd(x, z, [CREEK]) - np.interp(z, [-18, -8, 3, 14, 17], [2.6, 1.9, 1.45, 1.35, 1.7]) + fbm(E3(x, z, .5, 8), 2) * .35; k = np.clip(.5 + .5 * (s - c) / 1.2, 0, 1); s = s * (1 - k) + c * k - 1.2 * k * (1 - k)
    return np.maximum(s, 4.4 - np.hypot(x + 21, (z + 38) * 1.15) + fbm(E3(x, z, .3, 12), 2) * .9)
def height(x, z):
    x, z = np.asarray(x, float), np.asarray(z, float); s = shore(x, z); drift = fbm(E3(x, z, .07, 11), 4); fine = fbm(E3(x, z, .5, 6), 3); r = np.hypot(x - 2, z + 36)
    land = .16 + .30 * smooth(0, 1.2, s) + .42 * smooth(1.2, 9, s) + drift * .42 * smooth(3, 12, s) + fine * .05 * smooth(.6, 2, s) + smooth(18, 74, s) * 13 * (.75 + .5 * drift) + smooth(8, 0, np.hypot(x + 21, z + 38)) * .9 * smooth(0, 3, s)
    land = land + 2.5 * smooth(7.5, 1.5, np.hypot((x - 27) / 1.35, z - 22.6)) * smooth(15.4, 17.6, z)
    for px, pz, r0, b, h in PADS: w = smooth(r0 + b, r0, np.hypot(x - px, z - pz)); land = land + (h - land) * w * smooth(-.1, .8, s)
    d = polyd(x, z, PATHS); land = land - .07 * smooth(.95, .4, d) + .03 * smooth(.6, .95, d) * smooth(1.5, .95, d)
    creek = smooth(3.4, 1.4, polyd(x, z, [CREEK])) * smooth(-12, -7, z); deep = -.16 - 3.4 * smooth(0, 9, -s) * (1 - creek) - .62 * smooth(0, 1.3, -s) * creek + fbm(E3(x, z, .4, 2), 3) * .22 * smooth(0, 1.5, -s)
    return np.where(s > 0, land, .16 * smooth(-.5, 0, s) + deep * smooth(0, -.5, s))
def slope(x, z): e = .15; return np.hypot(height(np.asarray(x, float) + e, z) - height(np.asarray(x, float) - e, z), height(x, np.asarray(z, float) + e) - height(x, np.asarray(z, float) - e)) / (2 * e)
H = lambda x, z: float(height(np.array([x]), np.array([z]))[0])
S = lambda x, z: float(shore(np.array([x]), np.array([z]))[0])
PD = lambda x, z: float(polyd(np.array([x]), np.array([z]), PATHS)[0])
xs, zs = spaced(-88, 92, .40, 2.8, -34, 44), spaced(-100, 82, .40, 2.8, -20, 38)
V, F_ = grid(height, 0, 0, 0, 0, xs, zs); gx, gz = V[:, 0], V[:, 2]; s_, sl, nz_ = shore(gx, gz), slope(gx, gz), fbm(E3(gx, gz, .35, 21), 3)
path = smooth(1.05, .5, polyd(gx, gz, PATHS) + nz_ * .30); litter = smooth(12, 24, np.hypot(gx - 4, (gz - 4) * .9) + nz_ * 7) * smooth(3, 8, s_) * (.34 + .38 * smooth(-.25, .30, fbm(E3(gx, gz, .11, 33), 3))); soil = np.maximum(path, litter * (np.hypot(gx - HILL[0], gz - HILL[1]) > 9))
rock = smooth(.85, 1.3, sl + nz_ * .3) * (s_ > -1); sand = smooth(1.35, .35, s_ + nz_ * .8); rock *= 1 - sand * .5; sand *= 1 - rock; soil *= (1 - rock) * (1 - sand)
W = np.stack([1 - soil - rock - sand, soil, rock, sand], 1).clip(0, 1); pal = [srgb('#6f7f38'), srgb('#7d6446'), srgb('#7b766c'), srgb('#9d8c6e')]; tint = (W[:, :, None] * np.array(pal)[None]).sum(1) * np.where(V[:, 1:2] < -.05, .4, 1)
B.surface('Ground', V, F_, tint[np.concatenate(F_)], '', 'top', weighted=False, angle=80, mask=np.stack([soil, rock, sand], 1)); log('terrain', len(F_), 'quads')

# ---------- far country: wooded hills, then peaks with the last snow ----------
def peak(x, z):
    r = np.hypot(x - 2, z + 12); a = np.arctan2(x - 2, -(z + 12)); q = E3(x, z, .0027, 31) + np.stack([fbm(E3(x, z, .0060, 40), 3), np.zeros(len(r)), fbm(E3(x, z, .0060, 47), 3)], 1) * .55; n, amp_, wt = np.zeros(len(r)), 1.0, np.ones(len(r))
    for o in range(6): v = (1 - np.abs(vnoise(q * 2.03 ** o + o * 13.1))) ** 1.35 * wt; n += v * amp_; wt = np.clip(v * 1.3, 0, 1); amp_ *= .40
    gap = 1 - .74 * np.exp(-((a - AZ) / .34) ** 2); hills = (6 + 40 * smooth(90, 420, r) * (.42 + .42 * (vnoise(E3(x, z, .0085, 5)) * .5 + .5) + .30 * fbm(E3(x, z, .02, 9), 3))) * (.5 + .5 * gap); high = np.maximum(n - .52, 0) * 270 * smooth(330, 900, r) * gap * (.62 + .38 * smooth(-.4, .7, np.cos(a - .1)))
    return hills + high
nr, na = 80, 420; R = 60 * (1250 / 60) ** (np.linspace(0, 1, nr + 1) ** .94); A_ = np.linspace(0, 2 * PI, na, endpoint=False); RR, AA = np.meshgrid(R, A_, indexing='ij'); X, Z = 2 + (RR * np.sin(AA)).ravel() * 1.12, -10 - (RR * np.cos(AA)).ravel() * 1.12
Y = peak(X, Z); inner = (X > -87) & (X < 91) & (Z > -99) & (Z < 81); k = smooth(0, 24, np.maximum(np.abs(X - 2) - 82, np.abs(Z + 9) - 84)); base = height(X, Z); Y = np.where(inner, base - 2.5, base * (1 - k) + Y * k - .4 * (1 - k)); Vp = np.stack([X, Y, Z], 1)
Fp = [[i * na + j, i * na + (j + 1) % na, (i + 1) * na + (j + 1) % na, (i + 1) * na + j] for i in range(nr) for j in range(na)]; B.surface('Peaks', Vp, Fp, '#5d6b45', angle=70, weighted=False, vertex=True)
def far_h(x, z):
    k = float(smooth(0, 24, max(abs(x - 2) - 82, abs(z + 9) - 84))); return H(x, z) * (1 - k) + float(peak(np.array([x]), np.array([z]))[0]) * k

# ================= rocks =================
ROCK, SOLID = [], []
def rk(x, z, r, sc=(1, .75, 1), sub=3, sink=.36, y=None): ROCK.append(boulder((x, (H(x, z) if y is None else y) + r * sc[1] * (.62 - sink), z), r, sc, sub, len(ROCK) * 1.37 + 2))
for a in ((-8.6, -6.6, 1.25, (1.3, .7, 1)), (-10.2, -7.3, .8), (-4.0, -7.7, .7), (-7.6, -8.4, .55), (8.6, -7.9, .95, (1.2, .7, 1)), (12.4, -9.0, 1.3, (1.1, .75, 1)), (14.0, -8.4, .7), (18.8, -9.6, .9), (24.2, -2.2, .7), (28.3, -1.0, .9), (24.0, 7.4, .8), (29.4, 7.2, 1.0), (40.6, -13.4, 1.2, (1.2, .7, 1)), (39.6, -15.6, .8), (31.0, -14.8, .9), (-27.4, -9.6, 1.0), (-14.2, -9.2, .8), (-30.0, -13.0, 1.4),
          (24.6, 16.4, 1.35, (1, .95, 1)), (24.2, 18.6, 1.7, (1, 1.0, 1)), (28.9, 16.6, 1.3, (1, 1.0, 1)), (29.4, 18.8, 1.8, (1.1, 1.0, 1)), (25.6, 15.2, .7), (28.2, 14.6, .8), (26.9, 19.0, 1.5, (1.2, .8, 1)), (25.5, 17.5, .75), (27.9, 17.5, .75),
          (-9.4, 33.0, 1.3), (-11.0, 31.0, .8), (-2.6, 33.4, .9), (-21.6, -36.2, 1.3), (-18.8, -39.6, 1.1), (-23.6, -39.2, .9), (-19.4, -36.4, .6), (-15.6, 12.2, 1.0), (15.4, 11.6, 1.2, (1.3, .7, 1)), (7.6, 14.2, .7)): rk(*a)
for i in range(44):
    a = g.uniform(0, 6.28); x, z = 2 + math.cos(a) * 46 * g.uniform(.94, 1.06), -36 + math.sin(a) * 28 * g.uniform(.94, 1.08); s = S(x, z)
    if -1.6 < s < 1.2 and PD(x, z) > 2.5 and math.hypot(x - 3, z + 8) > 6 and math.hypot(x - BOAT[0], z - BOAT[1]) > 8 and math.hypot(x - GAZ[0], z - GAZ[1]) > 6: rk(x, z, g.uniform(.35, 1.25), (g.uniform(1, 1.4), g.uniform(.6, .85), 1), 2 if z < -40 else 3)
v, f = merge(ROCK); B.surface('Rock', v, f, '#7b766c', angle=48, vertex=True); log('rocks', len(f), 'tris')
def at_ground(x, z, ry=0.0, dy=0.0): return Frame((x, H(x, z) + dy, z)).at(0, 0, 0, ry=ry)
def wf(o, ry, a, b): c, s = math.cos(ry), math.sin(ry); return o[0] + a * c + b * s, o[1] - a * s + b * c
WD, MT, PT, CL, ST, CE = D['Wood'], D['Metal'], D['Paint'], D['Cloth'], D['Stone'], D['Ceramic']
pebbles(420, lambda: (lambda p: (p[0], H(*p), p[1]))(next((x, z) for x, z in iter(lambda: (g.uniform(-34, 42), g.uniform(-16, 14)), None) if -.7 < S(x, z) < .8)), (.03, .11), '#8f877a')

# ---------- roofs of split shingles ----------
def shingles(G, w0, w1, L, rows, tint=SHINGLE, wd=.17, buf='Wood'):
    """plane with local x along the eave, y up the slope, z out"""
    b = D[buf]; vs, fs, us, n0 = [], [], [], 0
    for k in range(rows):
        y0, y1 = L * k / rows, min(L, L * (k + 1.9) / rows); hw_ = (w0 + (w1 - w0) * k / rows) / 2; n = max(2, int(hw_ * 2 / wd)); cut = np.sort(np.linspace(-hw_, hw_, n + 1) + np.r_[0, [rnd.uniform(-.25, .25) * wd for _ in range(n - 1)], 0]); top = (w0 + (w1 - w0) * min(1, (k + 1.9) / rows)) / 2 / max(hw_, 1e-3)
        for i in range(n):
            a, c = cut[i] + .004, cut[i + 1] - .004; z0 = .030 + rnd.uniform(0, .012); yb = y0 + rnd.uniform(-.02, .02); q = np.array([(a, yb, z0), (c, yb, z0), (c * top, y1, .004), (a * top, y1, .004), (a, yb, z0 - .024), (c, yb, z0 - .024)]); o = rnd.random() * 4
            b.add(G(q), [[0, 1, 2, 3], [4, 5, 1, 0]], [[(a + o, yb), (c + o, yb), (c + o, y1), (a + o, y1)], [(a + o, 0), (c + o, 0), (c + o, .03), (a + o, .03)]], vary(tint, .20))
def plane(F, o, r, u): G = Frame(F(np.array([o], float))[0]); r, u = np.array(r, float), np.array(u, float); r /= np.linalg.norm(r); u /= np.linalg.norm(u); G.m = np.array([r, u, np.cross(r, u)]) @ F.m; return G
def boards(F, w, top, openings=(), tint=RED, wd=.21, y0=0.0, t=.035):
    """board and batten wall in the local xy plane, x from -w/2; top(x) gives its height"""
    n = max(1, round(w / wd)); q = w / n
    for i in range(n):
        x = -w / 2 + (i + .5) * q; cuts = [(y0, top(x))]
        for a, b, c, d in openings:
            if a - q * .5 < x < b + q * .5: cuts = [p for lo, hi in cuts for p in ((lo, min(hi, c)), (max(lo, d), hi)) if p[1] - p[0] > .03]
        for lo, hi in cuts: box(WD, F, (x, (lo + hi) / 2, 0), (q - .006, hi - lo, t), vary(tint, .13), .004); box(WD, F, (x + q / 2, (lo + hi) / 2, t * .7), (.045, hi - lo, .022), vary(tint, .10), .003)
def trim(F, a, b, c, d, sill=True, tint=TRIM, z=.04, w=.10):
    for x in (a - w / 2, b + w / 2): box(PT, F, (x, (c + d) / 2, z), (w, d - c + (w * 2 if sill else w), .05), tint, .008)
    box(PT, F, ((a + b) / 2, d + w / 2, z), (b - a + w * 2.6, w, .06), tint, .008)
    if sill: box(PT, F, ((a + b) / 2, c - w / 2, z + .015), (b - a + w * 2.8, w * .8, .09), tint, .008)
def sash(F, a, b, c, d, cols=2, rows=3, name='Pane'):
    for i in range(1, cols): box(PT, F, (a + (b - a) * i / cols, (c + d) / 2, .01), (.028, d - c, .03), TRIM, .003)
    for i in range(1, rows): box(PT, F, ((a + b) / 2, c + (d - c) * i / rows, .01), (b - a, .028, .03), TRIM, .003)
    quad(D[name], F, [(a, c, .012), (b, c, .012), (b, d, .012), (a, d, .012)], (1, 1, 1))
def railing(F, p, q, h=.95, tint=WOODG, gap=.16, posts=True):
    p, q = np.array(p, float), np.array(q, float); L = np.linalg.norm(q - p); up = np.array([0, 1, 0]); mid = lambda y: (tuple(p + up * y), tuple(q + up * y))
    tube(WD, F, mid(h), .038, tint, 7); tube(WD, F, mid(.14), .026, tint, 6)
    for i in range(1, max(2, int(L / gap))): c = p + (q - p) * i / max(2, int(L / gap)); tube(WD, F, [tuple(c + up * .14), tuple(c + up * h)], .014, tint, 5, False)
    if posts:
        for c in (p, q): box(WD, F, tuple(c + up * (h + .05) / 2), (.09, h + .05, .09), tint, .01)

# ================= boathouse: a slip under the roof, decks on piles =================
BRY = 0.0; BF = Frame((BOAT[0], 0, BOAT[1])); F = BF; FY, BW, BD, WH, RH = .80, 3.1, 4.3, 2.75, 2.15
for x in (-5.0, -3.0, -1.45, 1.45, 3.0):
    for z in (-4.2, -2.1, 0, 2.1, 4.2): pole(F, (x, -2.6, z), (x, FY - .05, z), .11, srgb('#6a5a48'), 9, False)
for i in range(47):      # floor boards run across, leaving the slip open
    z = -4.55 + i * .195
    for a, b in (((-3.15, -1.4), (1.4, 3.15)) if z < 1.55 else ((-3.15, 3.15),)): plank(F, ((a + b) / 2, FY - .025, z), (b - a, .05, .185), WOODG, .007, .15)
for i in range(38): z = -3.6 + i * .195; plank(F, (-4.25, FY - .025, z), (2.15, .05, .185), WOODG, .007, .17)       # west deck
for i in range(13): plank(F, (0, FY - .025, 4.56 + i * .195), (4.4, .05, .185), WOODG, .007, .15)                      # landing
for i in range(2): plank(F, (0, FY - .17 - i * .15, 7.15 + i * .28), (2.4, .06, .30), WOODG, .01)
for x in (-1.36, 1.36): box(WD, F, (x, FY - .16, -1.5), (.10, .30, 6.1), WOODD, .01)
box(WD, F, (0, FY - .16, 1.5), (2.8, .30, .10), WOODD, .01)
side = lambda s: Frame(F(np.array([[s * BW, FY, 0]]))[0], (0, 0, -s), (0, 1, 0), (s, 0, 0)); wins = [(-2.9, -1.9, .95, 2.05), (-.5, .5, .95, 2.05), (1.9, 2.9, .95, 2.05)]
for s in (-1, 1):
    G = side(s); ops = list(wins) + ([(.80, 1.70, 0, 2.1)] if s < 0 else []); ops = [o for o in ops if not (s < 0 and o[0] == 1.9)]; boards(G, BD * 2, lambda x: WH, ops)
    for a, b, c, d in ops: trim(G, a, b, c, d, c > 0); (sash(G, a, b, c, d) if c > 0 else None)
    for x in (-BD, BD): box(PT, G, (x, WH / 2, .03), (.16, WH, .16), TRIM, .012)
    box(PT, G, (0, WH - .05, .04), (BD * 2, .16, .05), TRIM, .01)
gable = lambda x: WH + RH * (1 - abs(x) / BW)
for s, ops in ((1, [(-.95, .95, 0, 2.2)]), (-1, [(-1.75, 1.75, 0, 2.55)])):
    G = Frame(F(np.array([[0, FY, s * BD]]))[0], (s, 0, 0), (0, 1, 0), (0, 0, s)); boards(G, BW * 2, gable, ops + [(-.42, .42, 3.05, 3.95)])
    for a, b, c, d in ops: trim(G, a, b, c, d, False, w=.13)
    trim(G, -.42, .42, 3.05, 3.95); sash(G, -.42, .42, 3.05, 3.95, 2, 2, 'Window')
    for q in (-1, 1): tube(PT, G, [(q * (BW + .42), WH - .30, .16), (0, WH + RH + .02, .16)], .075, TRIM, 4)
for q in (-1, 1):     # landward doors, folded open; lake doors swung wide
    G = Frame(F(np.array([[q * .97, FY, BD + .06]]))[0]).at(0, 0, 0, ry=-q * 1.9 + (PI if q > 0 else 0) * 0); boards(G.at(q * .46, 0, 0), .92, lambda x: 2.15, tint=srgb('#3f5f58'), wd=.18); [box(WD, G.at(q * .46, 0, .04), (0, y, 0), (.90, .10, .03), srgb('#35514b'), .005) for y in (.35, 1.75)]
    G = Frame(F(np.array([[q * 1.80, FY, -BD - .06]]))[0]).at(0, 0, 0, ry=q * 1.75); boards(G.at(q * .85, 0, 0), 1.70, lambda x: 2.45, tint=srgb('#3f5f58'), wd=.21); [box(WD, G.at(q * .85, 0, .04), (0, y, 0), (1.66, .12, .03), srgb('#35514b'), .005) for y in (.3, 2.1)]
RL = math.hypot(BW + .5, RH * (BW + .5) / BW)
for s in (-1, 1):
    G = plane(F, (s * (BW + .5), FY + WH - RH * .5 / BW, 0), (0, 0, -s), (-s, RH / BW, 0)); shingles(G, BD * 2 + 1.3, BD * 2 + 1.3, RL, 21); sheet(WD, G, lambda p, q: ((p * 2 - 1) * (BD + .62), q * RL, -.02), 10, 6, srgb('#7a5f45'), BD * 2, RL, flip=True)
    for i in range(9): z = -BD - .3 + i * (BD * 2 + .6) / 8; pole(F, (s * (BW + .35), FY + WH - .33, z), (0, FY + WH + RH - .09, z), .05, WOODD, 7, False)
for z in np.linspace(-BD - .6, BD + .6, 24): box(WD, F, (0, FY + WH + RH + .07, z), (.24, .05, .40), vary(SHINGLE, .15), .01)
for z in (-2.1, 0, 2.1): pole(F, (-BW, FY + WH - .06, z), (BW, FY + WH - .06, z), .085, WOODD, 9); pole(F, (0, FY + WH, z), (0, FY + WH + RH - .1, z), .06, WOODD, 8)
G = F.at(0, FY + WH + RH - .15, .6)      # cupola and weathervane
box(PT, G, (0, .55, 0), (1.05, 1.0, 1.05), TRIM, .02); [box(WD, G.at(0, 0, 0, ry=a), (0, .32 + i * .12, .535), (.74, .085, .03), srgb('#5b4a3a'), .004) for a in (0, PI / 2, PI, -PI / 2) for i in range(5)]
for a in range(4): b = a * PI / 2; shingles(plane(G, (math.sin(b) * .78, 1.02, math.cos(b) * .78), (math.cos(b), 0, -math.sin(b)), (-math.sin(b) * .78, .72, -math.cos(b) * .78)), 1.56, .06, 1.06, 6)
cyl(MT, G, (0, 1.7, 0), (0, 2.6, 0), .02, .014, IRON, 7); ball(MT, G, (0, 1.95, 0), .06, BRASS, 10, 7)
vn_ = Bufs(); cc = Frame(); tube(vn_['Metal'], cc, [(0, 0, -.45), (0, 0, .45)], .012, IRON, 6); [box(vn_['Metal'], cc, (0, y, z), (.012, h, w), IRON) for y, z, h, w in ((.0, -.42, .16, .16), (.13, -.02, .16, .30), (.24, .13, .12, .10), (.24, -.17, .18, .08), (.0, .44, .06, .10))]; B.node('Vane', vn_, tuple(G(np.array([[0, 2.52, 0]]))[0]))
for x, z in ((-2.2, -2.1), (2.2, 0), (0, 2.1)): lantern(F.at(x, FY + 1.92, z), 11, 1.25)
for x in (-1.35, 1.35): lantern(F.at(x, FY + 1.9, BD + .22), 5, 1.2)
box(WD, F, (2.55, FY + .86, 2.9), (.80, .06, 2.4), WOOD, .01); [box(WD, F, (2.55 + a, FY + .42, 2.9 + b), (.08, .84, .08), WOODD, .01) for a in (-.32, .32) for b in (-1.1, 1.1)]       # workbench with tools, tins, a vice
for i, (z, r, h, c) in enumerate(((2.0, .07, .14, '#c8452e'), (2.2, .06, .12, '#e7dfca'), (2.42, .07, .13, '#2f6a78'), (3.7, .09, .2, '#7a6a52'))): lathe(PT, F, [(r, FY + .89), (r, FY + .89 + h), (r * .9, FY + .89 + h)], srgb(c), 14, (2.68, 0, z))
box(MT, F, (2.36, FY + .95, 3.2), (.16, .14, .24), srgb('#39434a'), .015); [box(MT, F, (3.02, FY + 1.55, 2.0 + i * .24), (.02, .34, .05), srgb('#8b8f92'), .004) for i in range(7)]; box(WD, F, (3.0, FY + 1.55, 2.75), (.03, .62, 2.0), srgb('#8a6a44'), .005)
for i in range(4): G = F.at(-2.95, FY + 1.5, 2.2 + i * .30, rz=.03 * (i - 1.5)); tube(WD, G, [(0, -1.3, 0), (0, .9, 0)], .02, WOOD, 7); box(WD, G, (0, 1.12, 0), (.025, .52, .15), vary(WOOD), .01)      # oars along the wall
for z in (-3.4, -1.2): lathe(PT, F.at(-2.99, FY + 1.95, z, rz=-PI / 2), [(.24, 0), (.36, .04), (.36, .08), (.24, .11), (.22, .055)], srgb('#e9e2d2'), 24, close_bottom=False, close_top=False); [box(PT, F.at(-2.93, FY + 1.95, z, rx=a), (0, .30, 0), (.09, .15, .11), srgb('#c8402c'), .01) for a in np.arange(4) * PI / 2 + PI / 4]
barrel(F.at(2.5, FY, .9), 1.0); crate(F.at(2.45, FY, -.3, ry=.2), (.6, .4, .45), None, WOOD, True); coil(F, (2.45, FY + .42, -.3), .2, 5, .018); coil(F, (-2.4, FY, 3.4), .28, 5, .02); crate(F.at(-2.5, FY, 2.7, ry=-.1), (.6, .34, .42), None, WOODG); rowboat(F.at(0, -.10, -2.0, ry=PI / 2), 3.9, 1.3, .60, '#35606a', '#efe6d2', '#8d3627')
def canoe(F, L=4.8, W=.86, Hh=.36, tint='#b0713a'):
    def hull(u, v, o=0.0): t = u * 2 - 1; w = max(0, 1 - abs(t) ** 2.7) * W / 2; sh = Hh * (1 + .55 * abs(t) ** 4); a = v * PI / 2; return (t * L / 2, .02 + abs(t) ** 6 * .10 + (sh - .02) * (1 - math.cos(a)) ** .8, math.sin(a) ** .62 * max(0, w - o))
    for s in (-1, 1):
        for k in range(6): sheet(WD, F, lambda p, q: (lambda a: (a[0], a[1], s * a[2]))(hull(p, (k + q) / 6)), 26, 2, vary(srgb(tint), .10), L, .12, flip=s < 0); sheet(WD, F, lambda p, q: (lambda a: (a[0], a[1] + .012, s * a[2]))(hull(p, (k + q) / 6, .012)), 26, 1, vary(srgb('#c9935a'), .08), L, .12, flip=s > 0)
        tube(WD, F, [tuple(np.array(hull(p, 1)) * [1, 1, s]) for p in np.linspace(.004, .996, 26)], .016, WOODD, 6)
        for p in np.linspace(.12, .88, 13): tube(WD, F, [tuple(np.array(hull(p, v_, .018)) * [1, 1, s] + [0, .014, 0]) for v_ in np.linspace(.03, .97, 6)], .009, srgb('#d8a868'), 4)
    for p, w_ in ((.24, .28), (.76, .28), (.5, .06)): a = hull(p, .92); box(WD, F, (a[0], a[1] - .02, 0), (w_, .02, a[2] * 2), WOOD, .005)
for y, c in ((.55, '#b0713a'), (1.35, '#4f7a4a')):      # canoes on the outside rack
    [tube(WD, F, [(BW + .05, FY + y - .06, z), (BW + 1.0, FY + y - .06, z), (BW + 1.04, FY + y + .06, z)], .035, WOODD, 7) for z in (-1.4, 1.4)]; canoe(F.at(BW + .55, FY + y - .02, 0, ry=PI / 2), 4.6, .80, .34, c)
def armchair(F, tint='#e9e1cf'):
    t = srgb(tint)
    for i in range(5): plank(F.at((i - 2) * .115, .36, -.18, rx=-.38), (0, .36, 0), (.105, .86 - abs(i - 2) * .05, .02), t, .006, .05, 'Paint')
    for i in range(5): plank(F.at(0, .34 - i * .018, .24 - i * .11, rx=.12), (0, 0, 0), (.56, .02, .10), t, .005, .05, 'Paint')
    for s in (-1, 1): plank(F, (s * .36, .56, .02), (.13, .025, .72), t, .008, .05, 'Paint'); plank(F, (s * .33, .28, .30), (.04, .55, .09), t, .005, .05, 'Paint'); plank(F.at(s * .30, .20, -.12, rx=.32), (0, 0, 0), (.035, .10, .95), t, .005, .05, 'Paint')
armchair(F.at(-4.5, FY, 1.0, ry=-2.5)); armchair(F.at(-4.4, FY, -.6, ry=-2.0), '#7fa39a'); stool(F.at(-4.75, FY, .25), .46); lantern(F.at(-4.75, FY + .47, .25), 4, .8, hang=False); railing(F, (-5.28, FY, -3.65), (-5.28, FY, 3.75)); railing(F, (-5.28, FY, 3.75), (-3.3, FY, 3.75)); railing(F, (-5.28, FY, -3.65), (-3.3, FY, -3.65)); railing(F, (-2.15, FY, 4.65), (-2.15, FY, 6.9)); railing(F, (2.15, FY, 4.65), (2.15, FY, 6.9))
def flowerbox(F, w): box(WD, F, (0, 0, .12), (w, .18, .20), srgb('#7a5636'), .01); [B.anchors.append(('bed', [float(v) for v in F(np.array([[x, .12, .13]]))[0]], .30, 0.0)) for x in np.linspace(-w / 2 + .12, w / 2 - .12, max(2, int(w / .22)))]
for s in (-1, 1): G = side(s); [flowerbox(G.at((a + b) / 2, c - .26, .03), b - a) for a, b, c, d in wins if not (s < 0 and a == 1.9)]
G = Frame(F(np.array([[0, FY + 2.52, BD + .06]]))[0]); sign('SignBoat', G, 1.9, .36, WOODD)

# ================= pier with a T-head =================
PX, PZ0, PZ1 = PIER; PY, PW = .74, 1.05; F = WORLD
for i in range(int((PZ0 - PZ1 + 3.0) / .195)): z = PZ0 - .1 - i * .195; w = 8.2 if z < PZ1 + .2 else PW * 2; (plank(F, (PX - (.0 if w < 3 else 0), PY - .03 if z < -6.3 else PY - .03 - (PY - H(PX, PZ0) - .04) * smooth(-6.3, PZ0, z), z), (w + rnd.uniform(-.05, .05), .055, .183), WOODG, .007, .17) if z > PZ1 - 3.0 else None)
for z in np.arange(-6.6, PZ1 - 3.0, -2.95):
    xs_ = (PX - PW + .08, PX + PW - .08) if z > PZ1 else (PX - 3.9, PX - 1.3, PX + 1.3, PX + 3.9)
    for x in xs_: pole(F, (x, min(-.4, H(x, z)) - .5, z), (x, PY + (.36 if z > PZ1 else -.02), z), .095, srgb('#6e5f4c'), 9)
    box(WD, F, (PX, PY - .16, z), (xs_[-1] - xs_[0] + .3, .16, .12), WOODD, .01)
for x in (PX - 3.95, PX, PX + 3.95): pole(F, (x, -2.4, PZ1 - 2.75), (x, PY + .42, PZ1 - 2.75), .11, srgb('#6e5f4c'), 10); lashing(F, (x, PY + .2, PZ1 - 2.75), .125)
PIERLAMP = [(PX - PW + .08, -9.55), (PX + PW - .08, -15.45), (PX - PW + .08, -21.35), (PX + 3.9, PZ1 - .3), (PX - 3.9, PZ1 - .3)]
for i, (x, z) in enumerate(PIERLAMP): s = 1 if x > PX else -1; pole(F, (x, PY, z), (x, PY + 2.15, z), .055, WOODD, 8); tube(MT, F, [(x, PY + 1.9, z), (x - s * .10, PY + 2.12, z), (x - s * .30, PY + 2.10, z)], .013, IRON, 6); lantern(Frame((x - s * .30, PY + 1.66, z)), 5, 1.1)
bench_seat(Frame((PX - 2.5, PY, PZ1 - .35)).at(0, 0, 0, ry=PI), 1.6, WOODG); barrel(Frame((PX + 3.2, PY, PZ1 - .6)), .85); crate(Frame((PX + 2.5, PY, PZ1 - .4)).at(0, 0, 0, ry=.3), (.55, .3, .4), None, srgb('#b8452f')); coil(F, (PX - .3, PY, PZ1 - 2.3), .26, 5, .02)
G = Frame((PX + PW - .12, PY, -18.6)); tube(WD, G, [(0, .10, 0), (.9, 1.15, .1), (1.9, 2.05, .2)], [.018, .011, .004], srgb('#6b4a2a'), 6); rope(G, [(1.9, 2.05, .2), (2.5, -.75, .3)], .0035, srgb('#e8e4d8'), .1); lathe(MT, G.at(-.35, 0, .2), [(.13, 0), (.16, .26), (.165, .27), (.15, .26), (.12, .02)], srgb('#9aa3a6'), 16, close_top=False); tube(MT, G.at(-.35, 0, .2), [(math.cos(t) * .16, .26 + math.sin(t) * .15, 0) for t in np.linspace(0, PI, 9)], .006, IRON, 5)
for z in (-12.4, -20.0): lathe(MT, Frame((PX - PW + .16, PY, z)), [(.07, 0), (.055, .10), (.09, .16), (.09, .19), (.02, .20)], srgb('#3a3d40'), 12)
rowboat(Frame((PX - PW - 1.05, -.12, -12.8)).at(0, 0, 0, ry=PI / 2 + .06), 3.9, 1.35, .62, '#8d3627', '#efe6d2', '#33454d'); rope(F, [(PX - PW + .16, PY + .14, -12.4), (PX - PW - 1.0, .55, -11.1)], .012, ROPE, .16); canoe(Frame((PX + PW + .72, -.08, -11.6)).at(0, 0, 0, ry=PI / 2 - .05), 4.7, .84, .35); rope(F, [(PX + PW - .08, PY + .3, -9.55), (PX + PW + .7, .34, -9.7)], .010, ROPE, .10)

# ================= gazebo =================
GRY = -PI / 8 + .02; GY = H(*GAZ); F = Frame((GAZ[0], GY, GAZ[1])).at(0, 0, 0, ry=GRY); GR, GF = 2.85, .50; oct_ = lambda r, i: (math.cos(i * PI / 4 + PI / 8) * r, math.sin(i * PI / 4 + PI / 8) * r)
for ring, (r, y0, y1) in enumerate(((3.55, -.5, .16), (3.25, .10, GF - .04))):
    for i in range(8):
        a, b = oct_(r, i), oct_(r, i + 1); n = 7
        for lay in range(max(1, int((y1 - y0) / .16))):
            for j in range(n): t0, t1 = (j + (lay % 2) * .5) / n, (j + 1 + (lay % 2) * .5) / n; t1 = min(1, t1); m = ((a[0] + (b[0] - a[0]) * (t0 + t1) / 2), (a[1] + (b[1] - a[1]) * (t0 + t1) / 2)); G = F.at(m[0], y0 + .08 + lay * .16, m[1], ry=-math.atan2(b[1] - a[1], b[0] - a[0])); box(ST, G, (0, 0, 0), (math.hypot(b[0] - a[0], b[1] - a[1]) * (t1 - t0) - .015, .15, .34), vary(STONEC, .22), .025)
    lathe(ST, F.at(0, 0, 0, ry=0), [(r, y1 - .10), (r + .05, y1 - .06), (r + .05, y1), (.02, y1)], shade(STONEC, 1.06), 8, wob=.004) if ring == 0 else None
apo = math.cos(PI / 8)
for i in range(31):
    z = -GR * 1.12 + i * GR * 2.24 / 30; half = min(GR * 1.12 * math.tan(PI / 8) + (GR * 1.12 - abs(z)), GR * 1.12) if abs(z) <= GR * 1.12 else 0; box(WD, F, (0, GF - .02, z), (half * 2 * .985, .05, GR * 2.24 / 30 - .008), vary(CEDAR, .14), .006)
ENTRY = 2; RAILS = [i for i in range(8) if i not in (ENTRY, 6)]
for i in range(8):
    x, z = oct_(GR, i); G = F.at(x, GF, z, ry=-(i * PI / 4 + PI / 8)); lathe(PT, G, [(.10, 0), (.10, .16), (.065, .20), (.058, .9), (.075, 1.0), (.058, 1.1), (.052, 2.1), (.09, 2.22), (.09, 2.40)], TRIM, 12); a, b = oct_(GR, i), oct_(GR, i + 1); mid = np.array([(a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2]); A3, B3 = np.array([a[0], 0, a[1]]), np.array([b[0], 0, b[1]])
    tube(PT, F, [tuple(A3 + [0, GF + 2.42, 0]), tuple(B3 + [0, GF + 2.42, 0])], .075, TRIM, 4); tube(PT, F, [tuple(A3 + [0, GF + 2.14, 0]), tuple(B3 + [0, GF + 2.14, 0])], .028, TRIM, 6)
    for k in range(1, 11): t = k / 11; p = A3 + (B3 - A3) * t; tube(PT, F, [tuple(p + [0, GF + 2.14, 0]), tuple(p + [0, GF + 2.40, 0])], .011, TRIM, 5, False)
    for e, s in ((A3, 1), (B3, -1)): d = (B3 - A3) * s / np.linalg.norm(B3 - A3); tube(PT, F, [tuple(e + d * .05 + [0, GF + 1.62, 0]), tuple(e + d * .20 + [0, GF + 1.98, 0]), tuple(e + d * .55 + [0, GF + 2.14, 0])], .022, TRIM, 6)
    if i in RAILS:
        railing(F, tuple(A3 * .985 + [0, GF, 0]), tuple(B3 * .985 + [0, GF, 0]), .82, TRIM, .13, False); u = mid / np.linalg.norm(mid); L_ = np.linalg.norm(B3 - A3) * .80
        G = Frame(F(np.array([mid - u * .30 + [0, GF, 0]]))[0]); r_ = np.cross([0, 1, 0], -u); G.m = np.array([r_, [0, 1, 0], -u]) @ F.m; [plank(G, (0, .44, -.14 + q * .11), (L_ - q * .07, .03, .10), CEDAR, .008) for q in range(4)]; [box(WD, G, (s * L_ * .38, .22, -.02), (.05, .42, .34), CEDAR, .01) for s in (-1, 1)]; sheet(CL, G, lambda p, q: ((p - .5) * L_ * .94, .465 + .05 * min(1, min(p, 1 - p) * 16) * min(1, min(q, 1 - q) * 7), -.18 + q * .38), 12, 6, srgb('#c9675a') if i % 2 else srgb('#e6dcc4'), L_, .4, flip=True)
def octroof(F, r0, y0, r1, y1, rows, under=True):
    for i in range(8):
        a = i * PI / 4 + PI / 4; w0, w1 = 2 * r0 * math.sin(PI / 8), 2 * r1 * math.sin(PI / 8); c0, c1 = r0 * apo, r1 * apo; o = (math.cos(a) * c0, y0, math.sin(a) * c0); u = (math.cos(a) * (c1 - c0), y1 - y0, math.sin(a) * (c1 - c0)); L = math.hypot(c1 - c0, y1 - y0); G = plane(F, o, (math.sin(a), 0, -math.cos(a)), u); shingles(G, w0, max(w1, .02), L, rows, srgb('#76604c'), .15)
        if under: sheet(WD, G, lambda p, q: ((p * 2 - 1) * (w0 + (w1 - w0) * q) / 2, q * L, -.02), 4, 6, srgb('#a07a52'), w0, L, flip=True)
        x0, z0 = oct_(r0 + .02, i); x1, z1 = oct_(r1, i); tube(WD, F, [(x0, y0 + .03, z0), (x1, y1 + .03, z1)], .045, srgb('#5d4a3a'), 6)
octroof(F, 3.55, GF + 2.36, 1.15, GF + 3.62, 11); octroof(F, 1.45, GF + 3.92, .06, GF + 4.86, 8, False)
for i in range(8): a, b = oct_(1.05, i), oct_(1.05, i + 1); tube(PT, F, [(a[0], GF + 3.55, a[1]), (a[0], GF + 3.98, a[1])], .035, TRIM, 6); tube(PT, F, [(a[0], GF + 3.95, a[1]), (b[0], GF + 3.95, b[1])], .04, TRIM, 4)
lathe(MT, F, [(.05, GF + 4.82), (.11, GF + 4.92), (.05, GF + 5.02), (.03, GF + 5.2), (.002, GF + 5.45)], BRASS, 12)
tube(MT, F, [(0, GF + 3.5, 0), (0, GF + 2.35, 0)], .008, IRON, 5); lantern(F.at(0, GF + 1.80, 0), 16, 1.7)
c8 = [F(np.array([[oct_(GR - .12, i)[0], GF + 2.32, oct_(GR - .12, i)[1]]]))[0] for i in range(8)]
for i in range(8): strand(c8[i], c8[(i + 1) % 8], .16, 3, WARM, 1.1, 2)
lathe(WD, F, [(.05, GF), (.06, GF + .66), (.42, GF + .68), (.42, GF + .72), (.02, GF + .72)], CEDAR, 22); bowl(F, (.12, GF + .72, .05), .15, '#dfe7e4', 5, '#c8402c'); lathe(CE, F, [(.05, GF + .72), (.085, GF + .80), (.075, GF + .90), (.05, GF + .92), (.065, GF + .96)], srgb('#4d7f8c'), 14, (-.16, 0, -.10), close_top=False); B.anchors.append(('bunch', [float(v) for v in F(np.array([[-.16, GF + .95, -.10]]))[0]], .30, 0.0))
ex, ez = [(oct_(1, ENTRY)[k] + oct_(1, ENTRY + 1)[k]) / 2 / apo for k in (0, 1)]; ea = math.atan2(ex, ez)
for k in range(2): G = F.at(ex * (3.45 + k * .36), 0, ez * (3.45 + k * .36), ry=ea); box(ST, G, (0, .27 - k * .19, 0), (1.9 + k * .3, .20, .42), vary(STONEC, .1), .03)
for i in (0, 1, 4, 5, 7): x, z = oct_(GR + .30, i); B.anchors.append(('rose', [float(v) for v in F(np.array([[x, -.02, z]]))[0]], 2.7, float(math.atan2(*(F(np.array([[x, 0, z]]))[0] - F(np.array([[0, 0, 0]]))[0])[[0, 2]]))))

# ================= footbridge and waterfall =================
BL, BRX = 3.15, CREEKX; by = lambda t: .76 + .72 * (1 - t * t)
for i in range(33): t = -1 + i / 16; a = math.atan(-2 * .72 * t / BL); box(WD, Frame((BRX + t * BL, by(t), 3.0)).at(0, 0, 0, rz=a), (0, 0, 0), (.182, .055, 1.72), vary(WOODG, .16), .008)
for s in (-1, 1):
    z = 3.0 + s * .80; tube(WD, WORLD, [(BRX + t * BL, by(t) - .13, z) for t in np.linspace(-1.02, 1.02, 21)], .085, WOODD, 7); tube(WD, WORLD, [(BRX + t * BL, by(t) + .96, z) for t in np.linspace(-1, 1, 21)], .045, WOODG, 8); tube(WD, WORLD, [(BRX + t * BL, by(t) + .52, z) for t in np.linspace(-1, 1, 21)], .025, WOODG, 6)
    for t in np.linspace(-1, 1, 6): x = BRX + t * BL; box(WD, WORLD, (x, by(t) + .46, z), (.09, 1.10, .09), WOODG, .012); ball(WD, WORLD, (x, by(t) + 1.06, z), .055, WOODG, 9, 6)
    for x in (BRX - BL * .55, BRX + BL * .55): pole(WORLD, (x, -.9, z), (x, by(.55) - .15, z), .085, srgb('#6e5f4c'), 9, False)
    lantern(Frame((BRX - s * BL, by(1) + 1.10, z)), 4, 1.0, hang=False)
def fall(p, q): x = (p * 2 - 1) * (.95 + .25 * q); u = q * q; return (26.75 + x + .12 * math.sin(p * 9), 2.42 - 2.50 * u, 17.75 - 1.45 * q ** .8 + .10 * math.sin(p * 7 + 2))
sheet(D['Fall'], WORLD, fall, 14, 16, (1, 1, 1), 1, 1, flip=True)
def brook(p, q): return (26.75 + (p * 2 - 1) * 1.0, 2.44 + .05 * q, 17.75 + q * 3.2)
sheet(D['Fall'], WORLD, brook, 8, 6, (1, 1, 1), 1, 1, flip=True)

# ================= steam launch: origin amidships on the waterline, bow toward +z =================
L_ = Bufs(); KEEP = dict(D); HL, HB = 8.4, 2.15; GREEN, CREAM, BOOT, VARN = srgb('#1f4c3f'), srgb('#efe6d0'), srgb('#8d2f22'), srgb('#a4652f'); LF = Frame()
def hull(u, v, o=0.0):
    t = u * 2 - 1; w = max(0.0, 1 - abs(t) ** (2.3 if t > 0 else 3.4) * (1 if t > 0 else .42)) * HB / 2; sh = .70 + .34 * max(t, 0) ** 2 + .10 * t * t; ky = -.48 + max(t, 0) ** 4 * .55 + max(-t, 0) ** 5 * .30; a = v * PI / 2
    return (math.sin(a) ** .62 * max(0, w - o), ky + (sh - ky) * (1 - math.cos(a)) ** .78, t * HL / 2 + max(t, 0) ** 2 * .22 * v)
for s in (-1, 1):
    for k in range(10):
        c = BOOT if k < 4 else (CREAM if k in (4, 9) else GREEN); sheet(L_['Paint'], LF, lambda p, q: (lambda a: (s * a[0], a[1], a[2]))(hull(p, (k + q) / 10)), 30, 2, c, HL, .12, flip=s > 0); sheet(L_['Wood'], LF, lambda p, q: (lambda a: (s * a[0], a[1], a[2]))(hull(p, (k + q) / 10, .04)), 24, 1, vary(srgb('#c39a62'), .06), HL, .12, flip=s < 0)
    tube(L_['Wood'], LF, [tuple(np.array(hull(p, 1)) * [s, 1, 1] + [0, .015, 0]) for p in np.linspace(0, 1, 30)], .045, VARN, 7)
sheet(L_['Paint'], LF, lambda p, q: (lambda a: ((q * 2 - 1) * a[0], a[1], -HL / 2 + .004))(hull(0, max(p, .02))), 8, 8, GREEN)
for i in range(20):       # fore and aft decks, sole boards
    for z0, z1 in ((2.35, 4.15), (-4.15, -3.35), (-3.35, 2.35)):
        x = -1.0 + (i + .5) * .1; zs_ = [z for z in np.linspace(z0, z1, 24) if hull((z / (HL / 2) + 1) / 2, 1)[0] > abs(x) + .06]
        if len(zs_) > 1: low = z0 == -3.35; y = .06 if low else hull((np.mean(zs_) / (HL / 2) + 1) / 2, 1)[1] - .03; (box(L_['Wood'], LF, (x, y, (zs_[0] + zs_[-1]) / 2), (.094, .03, zs_[-1] - zs_[0]), vary(VARN if not low else srgb('#b58a55'), .10), .004) if not low or abs(x) < .8 else None)
for z in (2.35, -3.35): w = hull((z / (HL / 2) + 1) / 2, 1)[0]; box(L_['Wood'], LF, (0, .36, z), (w * 1.9, .62, .05), VARN, .01)
for s in (-1, 1):      # side benches with cushions
    box(L_['Wood'], LF, (s * .74, .30, -1.9), (.36, .46, 2.5), VARN, .015); sheet(L_['Cloth'], LF, lambda p, q: (s * (.55 + q * .38), .54 + .06 * min(1, min(p, 1 - p) * 20) * min(1, min(q, 1 - q) * 6), -3.1 + p * 2.4), 20, 6, srgb('#8d2f3a'), 2.4, .4, flip=s > 0)
for z in (-3.0, -1.2, .6, 2.2):
    for s in (-1, 1): w = hull((z / (HL / 2) + 1) / 2, 1)[0] - .06; tube(L_['Metal'], LF, [(s * w, .72, z), (s * w, 2.06, z)], .022, BRASS, 8)
def canopy(p, q): a = p * 2 - 1; return (a * 1.12, 2.30 - .20 * a * a, -3.35 + q * 5.95)
sheet(L_['Paint'], LF, canopy, 14, 20, CREAM, 2.3, 6, flip=True); sheet(L_['Wood'], LF, lambda p, q: tuple(np.array(canopy(p, q)) - [0, .03, 0]), 14, 20, srgb('#c39a62'), 2.3, 6)
for s in (-1, 1):
    tube(L_['Wood'], LF, [(s * 1.12, 2.09, -3.35), (s * 1.12, 2.09, 2.6)], .03, VARN, 6)
    for i in range(34): z = -3.35 + i * .175; c = srgb('#b5402f') if i % 2 else CREAM; L_['Cloth'].add(np.array([(s * 1.14, 2.08, z), (s * 1.14, 2.08, z + .175), (s * 1.15, 1.90, z + .165), (s * 1.15, 1.855, z + .0875), (s * 1.15, 1.90, z + .01)]), [[0, 1, 2, 3, 4]], [[(0, 0), (.175, 0), (.17, .18), (.09, .22), (0, .18)]], c)
lathe(L_['Metal'], LF, [(.40, .08), (.42, .14), (.40, .20), (.40, 1.02), (.43, 1.06), (.36, 1.20), (.17, 1.32), (.13, 1.38), (.125, 2.95), (.17, 2.98), (.17, 3.08), (.14, 3.12), (.10, 3.10)], srgb('#1d2124'), 24, (0, 0, .95)); [lathe(L_['Metal'], LF, [(r, y - .03), (r + .015, y), (r, y + .03)], BRASS, 24, (0, 0, .95), close_bottom=False, close_top=False) for r, y in ((.405, .34), (.405, .66), (.405, .98), (.128, 1.7), (.128, 2.6), (.172, 3.03))]
box(L_['Glow'], LF, (0, .36, .545), (.24, .14, .02), (1, .42, .10)); box(L_['Metal'], LF, (0, .36, .555), (.32, .22, .02), srgb('#33383b'), .01); [cyl(L_['Metal'], LF, (x, .92, .55), (x, .92, .52), .07, .07, BRASS, 12) for x in (-.12, .12)]; tube(L_['Metal'], LF, [(.18, 1.2, .8), (.30, 1.45, .5), (.30, .85, -.1), (.20, .55, -.25)], .022, srgb('#b56a3a'), 7)
box(L_['Metal'], LF, (0, .32, -.45), (.46, .50, .55), srgb('#2f4a44'), .03); [cyl(L_['Metal'], LF, (x, .55, -.45), (x, .98, -.45), .10, .10, srgb('#2f4a44'), 12) for x in (-.11, .11)]; lathe(L_['Metal'], Frame((.34, .46, -.45), (0, 1, 0), (1, 0, 0), (0, 0, -1)), [(.30, 0), (.34, .02), (.34, .06), (.30, .08), (.28, .04)], srgb('#8d2f22'), 26, close_bottom=False, close_top=False); [tube(L_['Metal'], LF, [(.38, .46, -.45), (.38, .46 + math.sin(a) * .30, -.45 + math.cos(a) * .30)], .014, srgb('#8d2f22'), 5) for a in np.arange(6) * PI / 3]
tube(L_['Metal'], LF, [(0, .06, 1.95), (0, .92, 1.85)], .03, BRASS, 8); tube(L_['Wood'], LF, [(math.cos(t) * .26, .98 + math.sin(t) * .26, 1.72) for t in np.linspace(0, 2 * PI, 25)], .02, VARN, 7); [tube(L_['Wood'], LF, [(0, .98, 1.72), (math.cos(a) * .35, .98 + math.sin(a) * .35, 1.72)], .012, VARN, 5) for a in np.arange(8) * PI / 4]
for s in (-1, 1): lathe(L_['Paint'], LF.at(s * 1.05, 1.35, -2.2, rz=-PI / 2 * s), [(.20, 0), (.30, .03), (.30, .07), (.20, .10), (.18, .05)], CREAM, 22, close_bottom=False, close_top=False)
tube(L_['Wood'], LF, [(0, .95, 4.1), (0, 1.02, 4.6), (0, 1.10, 5.15)], [.05, .035, .015], VARN, 8); tube(L_['Wood'], LF, [(0, .80, -4.12), (0, 1.75, -4.45)], .018, VARN, 7)
_sv = D.copy(); D.clear(); n0 = len(LAMPS); lantern(Frame((0, 1.30, 3.55)), 0, 1.1, hang=False); tube(MT if False else D['Metal'], WORLD, [(0, 1.02, 3.55), (0, 1.32, 3.55)], .02, BRASS, 7); lantern(Frame((0, 1.68, -1.6)), 0, 1.0); lantern(Frame((0, 1.68, 1.4)), 0, .9)
for k_, b_ in D.items(): L_[k_].v += b_.v; L_[k_].f += [[i + L_[k_].n for i in q] for q in b_.f]; L_[k_].uv += b_.uv; L_[k_].c += b_.c; L_[k_].n += b_.n
D.clear(); D.update(_sv); del LAMPS[n0:]
for s in (-1, 1): G = Frame((s * (hull(.86, .9)[0] + .012), .52, 2.95), (0, 0, -s), (0, 1, 0), (s, 0, 0)).at(0, 0, 0, ry=.20 * s * 0); quad(L_['SignLaunch'], G, [(-.62, 0, .02), (.62, 0, .02), (.62, .17, .02), (-.62, .17, .02)], (1, 1, 1))
DOCK = (PX, -30.9); B.node('Launch', L_, (DOCK[0], 0, DOCK[1]), PI / 2)
fl = Bufs(); sheet(fl['Flag'], LF, lambda p, q: (0, -.55 * q, -p * .85), 14, 6, (1, 1, 1), 1, 1); q_ = Frame((DOCK[0], 0, DOCK[1])).at(0, 0, 0, ry=PI / 2)(np.array([[0, 1.72, -4.44]]))[0]; B.node('Flag', fl, tuple(q_), PI / 2)
for z, y in ((-1.6, 1.8), (1.4, 1.8), (3.55, 1.45)): LAMPS.append((Frame((DOCK[0], 0, DOCK[1])).at(0, 0, 0, ry=PI / 2)(np.array([[0, y, z]]))[0], 3.0, (1, .60, .27)))

# ================= meadow furniture =================
def signpost(F, names):
    pole(F, (0, -.3, 0), (0, 2.45, 0), .07, WOODD, 11); lathe(WD, F, [(.10, 2.44), (.02, 2.56)], WOODD, 10, close_bottom=False)
    for (nm, y, a, w) in names: G = F.at(0, y, 0, ry=a); sign(nm, G.at(w / 2 - .10, 0, .08), w, .23, WOODD)
signpost(at_ground(4.2, 6.4), [('SignA', 2.05, 1.45, 1.15), ('SignB', 1.72, 2.85, 1.3), ('SignC', 1.40, .10, 1.3), ('SignD', 1.08, -1.75, 1.25)])
def railfence(P):
    for a, b in zip(P, P[1:]):
        for y in (.42, .82): pole(WORLD, (a[0], H(*a) + y + rnd.uniform(-.04, .04), a[1]), (b[0], H(*b) + y + rnd.uniform(-.04, .04), b[1]), .045, vary(srgb('#8f8069'), .12), 7)
    for a in P: pole(WORLD, (a[0], H(*a) - .3, a[1]), (a[0] + rnd.uniform(-.03, .03), H(*a) + 1.02, a[1]), .065, srgb('#7d6e5a'), 8); SOLID.append((a[0], a[1], .14))
railfence([(3.2, 21.5), (3.4, 18.8), (3.0, 16.0), (2.3, 13.2), (2.6, 10.6), (4.4, 8.6)]); railfence([(-11, 26.5), (-8.2, 25.2), (-5.4, 23.6), (-2.6, 21.4)])
G = at_ground(HILL[0] - 1.6, HILL[1] - 1.7, PI + .1); bench_seat(G, 1.7, WOODG); v, f = boulder((0, 0, 0), .5, (1, .8, .8), 2, 3.3)
for i, (r, y) in enumerate(((.42, .16), (.34, .44), (.27, .66), (.20, .84), (.13, .98))): v, f = boulder((HILL[0] + 2.4 + rnd.uniform(-.03, .03), H(HILL[0] + 2.4, HILL[1] - 1.6) + y, HILL[1] - 1.6), r, (1, .42, .9), 2, i + 4.4); ST.add(v, f, [[(p[0], p[1] + p[2]) for p in v[q]] for q in f], vary(STONEC, .15))
G = at_ground(9.4, -1.0, .35); cells = 9       # picnic
for i in range(cells):
    for j in range(7): c = srgb('#b5402f') if (i + j) % 2 else srgb('#efe6d2'); sheet(CL, G, lambda p, q: (lambda a, b: (a, .035 + .012 * math.sin(a * 5) * math.cos(b * 4), b))((i + p) / cells * 2.1 - 1.05, (j + q) / 7 * 1.65 - .82), 2, 2, c if i % 2 == j % 2 or i % 2 != j % 2 else c, .23, .23, flip=True)
def basket(F, w=.46, d=.30, h=.24): sheet(D['Weave'], F, lambda p, q: (math.copysign(abs(math.cos(p * 2 * PI)) ** .5, math.cos(p * 2 * PI)) * w / 2 * (.86 + .14 * q), q * h, math.copysign(abs(math.sin(p * 2 * PI)) ** .5, math.sin(p * 2 * PI)) * d / 2 * (.86 + .14 * q)), 28, 5, srgb('#b98a4e'), 1.5, h); tube(D['Weave'], F, [(math.cos(t) * w * .46, h + math.sin(t) * .20, 0) for t in np.linspace(0, PI, 13)], .014, srgb('#9a6c38'), 6); box(D['Weave'], F.at(-w * .02, h + .03, d * .12, rx=-.35), (0, 0, 0), (w * .96, .025, d * .5), srgb('#c39a5e'), .008)
basket(G.at(-.55, .04, -.35, ry=.3)); bottle(G, (.10, .05, -.45), .30, (.04, .10, .05)); bowl(G, (.45, .05, -.1), .15, '#e6e2d2', 5, '#c8402c'); lathe(PT, G, [(.035, .05), (.04, .16), (.03, .17)], srgb('#d8e4e0'), 12, (-.05, 0, .1), close_top=False); lathe(PT, G, [(.035, .05), (.04, .16), (.03, .17)], srgb('#d8e4e0'), 12, (.18, 0, .22), close_top=False); box(CL, G, (.70, .07, .42), (.30, .045, .21), srgb('#33566a'), .01); box(PT, G, (.70, .10, .42), (.28, .016, .19), srgb('#efe8d8'), .003)
def bicycle(F, tint='#5f8f87'):
    t = srgb(tint); w = lambda z: [tube(MT, F, [(0, .34 + math.sin(a) * .33, z + math.cos(a) * .33) for a in np.linspace(0, 2 * PI, 29)], .018, srgb('#22211f'), 7), tube(MT, F, [(0, .34 + math.sin(a) * .305, z + math.cos(a) * .305) for a in np.linspace(0, 2 * PI, 29)], .010, srgb('#b9bdbd'), 6)] + [tube(MT, F, [(0, .34, z), (0, .34 + math.sin(a) * .30, z + math.cos(a) * .30)], .0022, srgb('#b9bdbd'), 3, False) for a in np.arange(18) * PI / 9]
    w(-.54); w(.54); Q = dict(bb=(0, .30, -.06), seat=(0, .82, -.22), head=(0, .84, .33), hl=(0, .70, .37), rw=(0, .34, -.54), fw=(0, .34, .54))
    for a, b, r in (('bb', 'seat', .017), ('bb', 'hl', .02), ('hl', 'head', .02), ('bb', 'rw', .012), ('seat', 'rw', .011), ('hl', 'fw', .014)): tube(PT, F, [Q[a], Q[b]], r, t, 8)
    tube(PT, F, [Q['seat'], (0, .62, .05), Q['hl']], .017, t, 8); tube(MT, F, [Q['seat'], (0, .93, -.26)], .012, srgb('#b9bdbd'), 7); ball(WD, F, (0, .95, -.28), .13, srgb('#6b4426'), 12, 7, (.75, .36, 1.15)); tube(MT, F, [Q['head'], (0, .98, .30)], .012, srgb('#b9bdbd'), 7); tube(MT, F, [(-.27, 1.02, .08), (-.20, 1.03, .22), (0, .98, .30), (.20, 1.03, .22), (.27, 1.02, .08)], .011, srgb('#b9bdbd'), 7)
    lathe(MT, F.at(.03, .30, -.06, rz=-PI / 2), [(.09, 0), (.09, .006), (.01, .006)], srgb('#b9bdbd'), 18); basket(F.at(0, .84, .52), .34, .26, .22)
G = at_ground(12.6, .9, 1.25, .01); bicycle(G.at(0, 0, 0, rz=.13)); B.anchors.append(('bunch', [float(v) for v in G.at(0, 0, 0, rz=.13)(np.array([[0, 1.06, .52]]))[0]], .30, 0.0))
def log_(x, z, a, L, r):
    G = at_ground(x, z, a); pole(G, (-L / 2, r * .78, 0), (L / 2, r * .86, .1), r, srgb('#6b5a48'), 13, True, 'Bark'); [B.anchors.append(('moss', [float(v) for v in G(np.array([[q, r * 1.72, .02]]))[0]], float(r * 1.5), 0.0)) for q in np.arange(-L / 2 + .3, L / 2 - .2, .34)]; SOLID.extend([(*wf((x, z), a, q, 0), r + .05) for q in np.arange(-L / 2, L / 2 + .1, r * 1.3)])
log_(-15.5, 9.8, .5, 3.6, .30); log_(13.6, 7.8, -.35, 2.9, .26); log_(31.8, 5.4, 1.1, 2.6, .24)
def shroom(F, h, r, tint='#c02a1c'):
    lathe(CE, F, [(r * .26, 0), (r * .20, h * .5), (r * .17, h * .82)], srgb('#efe8d8'), 9, close_top=False); lathe(CE, F, [(r * .25, h * .62), (r * .42, h * .58), (r * .22, h * .70)], srgb('#f2ecdf'), 10, close_bottom=False, close_top=False); lathe(CE, F, [(r * .15, h * .80), (r * .98, h * .84), (r, h * .90), (r * .82, h * 1.05), (r * .45, h * 1.16), (.002, h * 1.20)], srgb(tint), 14, close_bottom=False)
    for i in range(9): a = i * 2.4; q = (i / 9) ** .6 * r * .82; ball(CE, F, (math.cos(a) * q, h * (1.19 - .26 * (q / r) ** 2.1), math.sin(a) * q), r * .075, srgb('#f4efe2'), 6, 4, (1, .5, 1))
for x, z, n in ((-14.6, 10.9, 4), (14.4, 9.2, 5), (-2.8, 13.4, 3), (31.0, 6.6, 3), (18.2, 9.6, 4), (-17.8, 5.2, 4)):
    for i in range(n): a = rnd.uniform(0, 6.28); q = rnd.uniform(0, .34); k = rnd.uniform(.6, 1.3); shroom(at_ground(x + math.cos(a) * q, z + math.sin(a) * q, a, -.01).at(0, 0, 0, rz=rnd.uniform(-.12, .12)), .13 * k, .075 * k)
STEPS = []
for i, t in enumerate(np.linspace(0, 1, 17)):     # stepping stones down to the shore by the big rocks
    x, z = -6.0 - .4 * t + rnd.uniform(-.1, .1), 1.0 - 5.6 * t; v, f = boulder((x, H(x, z) + .015, z), .26, (1.2, .20, 1), 2, i * 1.7 + .3); ST.add(v, f, [[(p[0], p[2]) for p in v[q]] for q in f], vary(STONEC, .15))
for p, w in (((PX - 1.5, 5.0), 0),): pass

# ================= trees =================
TREES = []
KEEPOUT = [(0, -2, 5.0), (-6.3, -4, 3.4), (-20, -6, 6.4), (*BOAT, 7.4), (*GAZ, 5.0), (26, 3, 4.6), (26.6, 14, 4.2), (9.6, -.6, 3.6), (HILL[0], HILL[1] - 3, 7.0), (4.2, 6.4, 1.6), (30.4, -4, 2.4), (30.6, -8.6, 2.2), (12.6, .9, 1.6), (HILL[0] + 2, HILL[1] - 10, 4.0)]
def free(x, z, r): return S(x, z) > 1.2 + r * .5 and PD(x, z) > 1.1 + r * .55 and all(math.hypot(x - a, z - b) > c + r for a, b, c in KEEPOUT) and all(math.hypot(x - a, z - b) > (r + c) * .82 for a, b, c in TREES)
def proxy(c, r, tint): B.proxy(*(lambda q: ((q[0] * r + np.array(c)).tolist(), q[1]))(boulder((0, 0, 0), 1, (1, 1, 1), 2, c[0] * .1 + 3, .3)), tint, 'leafproxy')
def limb(P, r0, r1, buf, tint, seg): tube(D[buf], WORLD, P, [r0 + (r1 - r0) * (i / (len(P) - 1)) ** .8 for i in range(len(P))], tint, seg, False)
def broad(x, z, h, kind):
    y = H(x, z); birch = kind == 'birch'; r0 = h * (.017 if birch else .034); buf = 'Birch' if birch else 'Bark'; tint = (1, 1, 1) if birch else srgb('#7a6753'); lean = np.array([g.uniform(-.06, .06), 0, g.uniform(-.06, .06)]) * h; fork = h * (.86 if birch else .46)
    T = [np.array([x, y - .4, z]) + lean * t ** 1.6 + np.array([math.sin(t * 5 + x) * .012 * h * t, (fork + .4) * t, math.cos(t * 4 + z) * .012 * h * t]) for t in np.linspace(0, 1, 8)]; rad = [r0 * (1.0 + .9 * math.exp(-t * 7)) * (1 - (.72 if birch else .36) * t) for t in np.linspace(0, 1, 8)]; tube(D[buf], WORLD, T, rad, tint, 11 if h > 7 else 8, False)
    ends = []; n = (9 if birch else 6) if h > 6 else 5; a0 = g.uniform(0, 6.28)
    for i in range(n):
        t = (.40 + .55 * i / n) if birch else (.72 + .28 * i / n); k = min(6.99, t * 7); j = int(k); o = T[j] + (T[j + 1] - T[j]) * (k - j); a = a0 + i * 2.4; out = h * ((.17 * (1.15 - t * .75)) if birch else g.uniform(.24, .33) * (1 - .22 * i / n)); rise = h * ((.10 + .10 * t) if birch else g.uniform(.14, .40) * (.55 + .65 * i / n)); d = np.array([math.cos(a), 0, math.sin(a)]); e = o + d * out + [0, rise, 0]; m = o + d * out * .55 + np.array([0, rise * (.62 if birch else .35), 0]) + g.normal(size=3) * .02 * h; limb([o, o + (m - o) * .5 + [0, .01 * h, 0], m, e], r0 * (.34 if birch else .52), r0 * .10, buf, tint, 6); ends.append((e, out))
        for s in ((-1, 1) if not birch and h > 7 else ()): d2 = np.array([math.cos(a + s * .85), .35, math.sin(a + s * .85)]); e2 = m + d2 * out * .62 + [0, h * .05, 0]; limb([m, m + (e2 - m) * .5 + [0, .012 * h, 0], e2], r0 * .24, r0 * .07, buf, tint, 5); ends.append((e2, out * .8))
    ends.append((T[-1] + [0, h * (.09 if birch else .34), 0], h * .2)); id_ = float(len(TREES))
    for e, q in ends: B.anchors.append((kind, [float(v) for v in e], float(h * (.095 if birch else .135) * g.uniform(.85, 1.2)), id_))
    c = np.mean([e for e, _ in ends], 0); proxy(c, (h * .17, h * .30, h * .17) if birch else (h * .30, h * .24, h * .30), '#6d7a34' if kind != 'maple' else '#a5672c'); TREES.append((x, z, h * (.13 if birch else .24))); SOLID.append((x, z, r0 * 1.7 + .08)); return T
def pine(x, z, h):
    y = H(x, z); tube(D['Bark'], WORLD, [(x, y - .4, z), (x + .01 * h * math.sin(x), y + h * .5, z), (x, y + h * .98, z)], [h * .023 + .05, h * .015 + .02, .012], srgb('#7a5a44'), 9, False); B.anchors.append(('pine', [x, y, z], h, float(g.uniform(0, 6.28)))); R_ = h * .15
    vv = [(x + math.cos(a) * r_, y + yy, z + math.sin(a) * r_) for r_, yy in ((R_, h * .14), (.05, h * .98)) for a in np.linspace(0, 2 * PI, 8, endpoint=False)]; B.proxy(vv, [[j, (j + 1) % 8, 8 + (j + 1) % 8, 8 + j][::-1] for j in range(8)], '#3f4a26', 'treeproxy'); TREES.append((x, z, h * .15)); SOLID.append((x, z, .32))
OT = broad(OAK[0], OAK[1], 11.5, 'oak')
for x, z, h, k in ((-28.6, -4.4, 8.6, 'birch'), (-27.2, -2.6, 7.4, 'birch'), (-29.8, -2.0, 9.2, 'birch'), (-13.6, -5.6, 7.8, 'birch'), (-12.4, -4.2, 6.6, 'birch'), (15.2, -4.8, 8.2, 'birch'), (16.6, -3.4, 7.2, 'birch'), (14.0, -2.6, 6.4, 'birch'), (41.4, -8.6, 7.8, 'birch'), (40.4, -5.4, 8.8, 'birch'), (14.2, 1.9, 9.0, 'maple'), (20.8, 8.6, 9.6, 'maple'), (31.0, 9.6, 9.0, 'oak'), (-7.6, 11.6, 9.4, 'maple'), (7.6, 11.0, 8.6, 'oak'), (-24.4, 4.6, 10.2, 'oak'), (33.4, 13.4, 10.0, 'maple'), (21.0, 14.4, 8.4, 'birch'), (12.8, 18.0, 10.2, 'oak'), (-16.8, 17.0, 10.4, 'maple')):
    if free(x, z, .4): broad(x, z, h, k)
for x, z, h in ((-20.6, -38.6, 6.8), (-22.4, -37.4, 4.6), (23.4, 21.4, 11), (30.6, 21.8, 12), (27.4, 25.4, 13), (-14.4, 33.6, 9.5), (1.8, 35.0, 10), (4.6, 31.6, 8.4), (37.6, -.6, 9.4), (36.6, 7.2, 11.4)): pine(x, z, h)
for i in range(2600):
    if len(TREES) > 178: break
    a = g.uniform(0, 6.28); x, z = g.uniform(-44, 52), g.uniform(-6, 54); q = float(vnoise(np.array([[x * .05, 3, z * .05]]))[0]); dens = smooth(13, 27, math.hypot(x - 4, (z - 4) * .95)); h = g.uniform(7.5, 13)
    if g.random() > dens * (.55 + .6 * q) or not free(x, z, h * .15) or math.hypot(x - HILL[0], z - HILL[1] + 12) < 9: continue
    (pine(x, z, h) if g.random() < .52 + q * .3 else broad(x, z, h * .86, g.choice(['birch', 'birch', 'maple', 'oak'])))
log('trees', len(TREES)); far = 0; FAR = []
for i in range(16000):
    r, a = 34 + 420 * g.random() ** 1.7, g.uniform(0, 6.28); x, z = 2 + r * math.sin(a), -12 - r * math.cos(a)
    if far > 1700: break
    if -42 < x < 51 and -8 < z < 47 or S(x, z) < 1.0: continue
    y, y2 = far_h(x, z), far_h(x + 3, z + 3); q = float(vnoise(np.array([[x * .018, 1, z * .018]]))[0])
    if abs(y2 - y) > 4.4 or y > 75 or g.random() > .30 + q: continue
    FAR.append((x, z)); B.anchors.append(('far', [x, y - .4, z], float(g.uniform(7.5, 13.5)), float(g.random()))); far += 1
P_ = OT[5]; br = np.array([OAK[0] + 3.4, H(*OAK) + 4.3, OAK[1] + .9]); limb([OT[6], (OT[6] + br) / 2 + [0, .35, 0], br + [0, .05, 0], br + [1.0, .15, .2]], .17, .05, 'Bark', srgb('#7a6753'), 9); B.anchors += [('oak', [float(v) for v in br + np.array(o)], q, 0.) for o, q in (((1.15, .25, .2), 1.15), ((.5, .75, -.3), .95))]      # swing from the big oak
sw = Bufs(); [tube(sw['Cloth'], cc, [(s * .27, 0, 0), (s * .27, -3.15, 0)], .012, ROPE, 6) for s in (-1, 1)]; box(sw['Wood'], cc, (0, -3.17, 0), (.66, .035, .24), WOOD, .01); B.node('Swing', sw, tuple(br + [.05, .0, 0]), .3); SW = (float(br[0] + .05), float(br[2]))
hy = lambda x, z: H(x, z) + 1.45
hammock((-12.4, hy(-12.4, -4.2), -4.2), (-13.6 - 1.9, hy(-13.6, -5.6), -5.6 + 2.9), .5, 1.0, '#e6dcc4', '#5f8f87') if False else None

# ---------- undergrowth: compact list, planted at runtime ----------
KIND = dict(grass=0, tall=1, daisy=2, lupin=3, poppy=4, fern=5, reed=6, cattail=7, lily=8, heather=9); U_ = []
def sow(k, x, z, s): U_.append((round(x * 100), round(z * 100), KIND[k] * 1000 + int(s * 100)))
INSIDE = lambda x, z: math.hypot(x - GAZ[0], z - GAZ[1]) < 3.9 or abs(x - PX) < 1.2 and z < -4.6 or abs(x - BOAT[0]) < 4.4 and z < -4.4 or abs(z - 3) < 1.2 and abs(x - 26) < 4.2 or math.hypot(x - 9.4, z + 1) < 1.3
def scatter(n, x0, x1, z0, z1):
    X, Z = g.uniform(x0, x1, n), g.uniform(z0, z1, n); return X, Z, shore(X, Z), polyd(X, Z, PATHS), g.random(n)
vn = lambda X, Z, k, s: vnoise(np.stack([X * k, np.full(len(X), float(s)), Z * k], 1))
TX = np.array([[a, b] for a, b, c in TREES]); clear_ = lambda x, z: float(np.min(np.hypot(TX[:, 0] - x, TX[:, 1] - z))) > .4
X, Z, S1, D1, R1 = scatter(26000, -34, 44, -14, 40); Q1 = vn(X, Z, .22, 5); SH = smooth(12, 26, np.hypot(X - 4, (Z - 4) * .9))
for x, z, s, d, u, q, sh in zip(X, Z, S1, D1, R1, Q1, SH):
    if s < .75 or d < .62 + .3 * q or u > .16 + .84 * math.exp(-max(0, d - 1) / 6.5) or INSIDE(x, z) or not clear_(x, z): continue
    if g.random() < sh * .55: (sow('fern', x, z, g.uniform(.7, 1.3)) if g.random() < .35 else None); continue
    sow('tall' if g.random() < .15 + q * .22 and d > 1.2 else 'grass', x, z, g.uniform(.7, 1.3))
X, Z, S1, D1, R1 = scatter(4200, -30, 42, -12, 34); Q3 = np.stack([vn(X, Z, .16, 9 + k * 5) for k in range(3)])
for i, (x, z, s, d) in enumerate(zip(X, Z, S1, D1)):
    k = int(np.argmax(Q3[:, i]))
    if s < 1.2 or d < .8 or INSIDE(x, z) or Q3[k, i] < .54 or math.hypot(x - 4, (z - 4) * .9) > 27: continue
    sow(('daisy', 'lupin', 'poppy')[k], x, z, g.uniform(.75, 1.25))
X, Z, S1, D1, R1 = scatter(6000, -44, 50, -60, 4); Q1 = vn(X, Z, .13, 21)
for x, z, s, q, u in zip(X, Z, S1, Q1, R1):
    if INSIDE(x, z) or math.hypot(x - PX, z + 8) < 5 or math.hypot(x + 6.3, z + 6) < 4.2 or math.hypot(x - BOAT[0], z - BOAT[1]) < 7 or (abs(x - 26) < 4 and abs(z - 3) < 3): continue
    if -1.1 < s < .35 and q > -.05: sow('cattail' if u < .4 else 'reed', x, z, g.uniform(.8, 1.3))
    elif -5.5 < s < -1.6 and q > .22 and z > -34 and u < .5: sow('lily', x, z, g.uniform(.7, 1.3))
import base64, collections; log('undergrowth', len(U_), collections.Counter(u[2] // 1000 for u in U_))

# ================= obstacles =================
SOLID += [(PX - 2.5 + t, PZ1 - .35, .32) for t in (-.55, 0, .55)] + [(PX + 3.2, PZ1 - .6, .36), (PX + 2.5, PZ1 - .4, .34)] + [(*wf(HILL, 0, -1.6 + t, -1.7), .32) for t in (-.55, 0, .55)] + [(HILL[0] + 2.4, HILL[1] - 1.6, .46), (4.2, 6.4, .16), (12.6, .9, .4), (13.0, .8, .4), (12.2, 1.0, .4)] + [(9.4 + a, -1.0 + b, .5) for a in (-.6, 0, .6) for b in (-.4, .4)]
SOLID += [(BOAT[0] + a, BOAT[1] + b, r) for a, b, r in ((2.55, 2.0, .45), (2.55, 2.9, .45), (2.55, 3.8, .45), (2.5, .9, .36), (2.45, -.3, .40), (-2.5, 2.7, .38), (-2.4, 3.4, .3), (-4.5, 1.0, .5), (-4.4, -.6, .5), (-4.75, .25, .25))] + [(GAZ[0], GAZ[1], .46)]
gw = lambda a, b: tuple(F0(np.array([[a, 0, b]]))[0][[0, 2]]); F0 = Frame((GAZ[0], 0, GAZ[1])).at(0, 0, 0, ry=GRY)
for i in range(8):
    a, b = np.array(oct_(GR, i)), np.array(oct_(GR, i + 1)); SOLID.append((*gw(*a), .16))
    if i in RAILS: SOLID += [(*gw(*((a + (b - a) * t) * .90)), .34) for t in (.15, .38, .62, .85)]
SOLID = [[round(float(v), 2) for v in s] for s in SOLID]

# ================= light and bake =================
B.anchors[:] = [(k, [round(float(v), 3) for v in p], round(float(s), 3), round(float(r), 3)) for k, p, s, r in B.anchors]
B.extras.update(ground=ground_extra(height, -46, 54, -34, 46, .3), layout=dict(rocks=[[round(float(r[0][:, 0].mean()), 2), round(float(r[0][:, 2].mean()), 2), round(float(np.ptp(r[0][:, 0]) * .44), 2)] for r in ROCK if np.ptp(r[0][:, 1]) > .5], solid=SOLID, pier=[PX, PZ0, PZ1, PW, PY, 4.1], boathouse=[*BOAT, BW, BD, FY], gazebo=[*GAZ, GF + GY, GR], entry=[float(v) for v in (F0(np.array([[ex, 0, ez]])) - F0(np.array([[0, 0, 0]])))[0][[0, 2]]], bridge=[BRX, 3.0, BL, .80, .76, .72], dock=list(DOCK), islet=[-21, -38, 5.2], swing=list(SW), sow=base64.b64encode(np.array(U_, '<i2').tobytes()).decode()))
B.sun(SUN, 5.0, (1, .66, .36), .012)
B.emit('Glow', 5.0); B.emit('Window', 1.6)
for k in ('Pane',): B.material(k).node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .08
for k, b in D.items(): B.detail(k, b, angle=60 if k in ('Fall', 'Cloth', 'Weave') else 42)
for p, w, c in LAMPS: B.lamp(p, w, c, .06)
log('anchors', len(B.anchors), 'lamps', len(LAMPS))
if '--views' in argv:
    vw = lambda x, z, yaw, pitch, y=None: (x, H(x, z) if y is None else y, z, yaw, pitch); ALL = {'overview': vw(HILL[0], HILL[1] - .4, -10, -.10), 'lake': vw(-6.2, -4.2, -16, .02), 'pier': vw(3, -6.0, 0, .02, PY), 'boathouse': vw(-15.5, -1.6, 28, .05), 'inside': vw(-20, -8.9, 2, .02, FY), 'gazebo': vw(31.0, -3.4, -26, .08), 'bridge': vw(21.0, 6.2, -58, .02), 'fall': vw(26, 4.0, 180, .02, 1.4), 'launch': vw(1.2, -25.6, -20, -.05, PY), 'oak': vw(-5.0, 7.4, 80, .10), 'picnic': vw(6.4, 2.6, -48, -.05), 'south': vw(2.4, 6, 180, .08), 'top': (4, 70, 2, 0, -1.5)}
    want = opt('--views', 'all').split(','); B.render(ALL if want == ['all'] else {k: ALL[k] for k in want}, opt('--ev', .0))
elif '--nobake' not in argv: B.run(2048, 72)
