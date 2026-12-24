"""Reusable props. Run after kit_mesh.py: builders write into D[material] and append to LAMPS."""


class Bufs(dict):
    def __missing__(self, k): self[k] = Buf(k); return self[k]


D, LAMPS = Bufs(), []          # LAMPS: (position, watts, colour)
rnd = random.Random(21)
WOOD, WOODD, WOODG, IRON, BRASS = srgb('#94683c'), srgb('#5b3d24'), srgb('#9a8c78'), srgb('#26262a'), srgb('#b08a42')
ROPE, STRAW, WARM = srgb('#cbb58a'), srgb('#b99a63'), srgb('#ffcf8a')
def shade(c, k): return tuple(min(1, max(0, v * k)) for v in c)
def vary(c, k=.15): return shade(c, 1 + rnd.uniform(-k, k))
def smooth(a, b, x): t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)


# ---------- rock ----------
def boulder(p, r, scale=(1, 1, 1), sub=3, seed=0.0, amp=.42):
    """fractured rock as (vertices, faces), for a lightmapped surface"""
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1); v = np.array([q.co[:] for q in bm.verts]); f = [[q.index for q in g.verts] for g in bm.faces]; bm.free()
    v = v[:, [0, 2, 1]]; f = [g[::-1] for g in f]; q = v + seed * 7.7
    v = v * (1 + amp * .8 * fbm(q * .9, 2))[:, None]; g = np.random.default_rng(abs(int(seed * 10)) + 1)
    for k in range(18):   # shear facets off a lumpy sphere, then roughen: reads as fractured rock
        n = g.normal(size=3); n /= np.linalg.norm(n); over = np.maximum(v @ n - g.uniform(.62, .95), 0); v -= n * (over * .93)[:, None]
    v *= (1.12 + amp * .16 * fbm(q * 2.6 + 5, 4, ridged=True) + amp * .1 * fbm(q * 6.5, 2))[:, None]; a = g.uniform(0, 6.28); c, s = math.cos(a), math.sin(a)
    v = v * np.array(scale) * r; v = np.stack([v[:, 0] * c + v[:, 2] * s, v[:, 1], -v[:, 0] * s + v[:, 2] * c], 1); return v + np.asarray(p, float), f


def pebbles(n, at, r=(.04, .12), tint='#8d8578', buf='Stone'):
    """at() -> (x, y, z)"""
    for i in range(n):
        x, y, z = at(); q = rnd.uniform(*r); F = Frame((x, y, z)).at(0, 0, 0, ry=rnd.uniform(0, 6)); ball(D[buf], F, (0, q * .25, 0), q, vary(srgb(tint), .25), 7, 5, (1.25, .6, .9))


# ---------- timber ----------
def plank(F, c, s, tint=WOODG, r=.008, k=.16, buf='Wood'): box(D[buf], F, c, s, vary(tint, k), r)
def logend(B, G, r, tint, seg=12):
    """sawn end of a log: the grain runs around it as year rings"""
    q = [.98, .74, .5, .26, .02]; o = r * 37 % 1; V = [(math.cos(j / seg * 2 * PI) * r * k, .006 * (1 - k), math.sin(j / seg * 2 * PI) * r * k) for k in q for j in range(seg)]
    f = [[i * seg + j, (i + 1) * seg + j, (i + 1) * seg + (j + 1) % seg, i * seg + (j + 1) % seg] for i in range(4) for j in range(seg)]; U = [[(q[i + a] * r * 1.6 + o, (j + b) * .012) for a, b in ((0, 0), (1, 0), (1, 1), (0, 1))] for i in range(4) for j in range(seg)]
    B.add(G(np.array(V)), f, U, tint)
def pole(F, p, q, r, tint=WOODD, seg=12, cut=True, buf='Wood'):
    a, b = np.array(p, float), np.array(q, float); n = 7; P = [a + (b - a) * t + np.array([math.sin(t * 5 + r * 90), math.cos(t * 4 + r * 70), math.sin(t * 6)]) * r * .10 for t in np.linspace(0, 1, n)]
    tube(D[buf], F, P, [r * (1 + .06 * math.sin(i * 2.1 + r * 50)) for i in range(n)], tint, seg, False)
    if cut:
        d = (b - a) / np.linalg.norm(b - a)
        for e, s in ((P[0], -1), (P[-1], 1)): G = frame_along(F, e, d * s); logend(D[buf], G, r, srgb('#c9a677'), seg)
def frame_along(F, p, d):
    """frame at p whose local y axis points along d"""
    d = np.asarray(d, float); d = d / np.linalg.norm(d); a = np.array([1, 0, 0.0]) if abs(d[0]) < .9 else np.array([0, 0, 1.0]); r = np.cross(d, a); r /= np.linalg.norm(r); n = np.cross(r, d); G = Frame(F(np.array([p]))[0]); G.m = np.array([r, d, n]) @ F.m; return G
def lashing(F, c, r, tint=ROPE, turns=4, h=.10):
    for i in range(turns): y = c[1] + (i / max(1, turns - 1) - .5) * h; tube(D['Cloth'], F, [(c[0] + math.cos(t) * r, y + .006 * math.sin(t), c[2] + math.sin(t) * r) for t in np.linspace(0, 2 * PI, 13)], .011, tint, 5, False)
def rope(F, pts, r=.012, tint=ROPE, sag=0.0, n=9):
    P = np.array(pts, float)
    if len(P) == 2: P = np.array([P[0] * (1 - t) + P[1] * t - np.array([0, math.sin(t * PI) * sag, 0]) for t in np.linspace(0, 1, n)])
    tube(D['Cloth'], F, P, r, tint, 6)
def coil(F, c, r=.22, turns=4, th=.02, tint=ROPE): tube(D['Cloth'], F, [(c[0] + math.cos(t) * (r - t * .006), c[1] + th + (t / 6.283) * th * .9, c[2] + math.sin(t) * (r - t * .006)) for t in np.linspace(0, turns * 6.283, turns * 14)], th, tint, 6)


# ---------- containers and furniture ----------
def barrel(F, s=1.0, tint=WOOD):
    lathe(D['Wood'], F, [(0.24 * s, 0), (0.29 * s, 0.2 * s), (0.31 * s, 0.4 * s), (0.29 * s, 0.6 * s), (0.24 * s, 0.8 * s), (0.22 * s, 0.8 * s), (0.22 * s, 0.77 * s)], tint, 20)
    for h in (0.08, 0.26, 0.54, 0.72): r = 0.245 + 0.066 * math.sin(h / 0.8 * PI); lathe(D['Metal'], F, [(r * s, (h - .02) * s), ((r + .008) * s, h * s), (r * s, (h + .02) * s)], IRON, 20, close_bottom=False, close_top=False)
def crate(F, s=(0.5, 0.26, 0.34), fruit=None, tint=WOOD, lid=False):
    a, b, c = s; n = max(3, int(b / .09))
    for k in range(n):
        h = 0.05 + k * (b - 0.06) / (n - .7)
        for q in (-1, 1): plank(F, (0, h, q * c / 2), (a, b / n * .78, 0.014), tint, 0); plank(F, (q * a / 2, h, 0), (0.014, b / n * .78, c), tint, 0)
    for p in (-1, 1):
        for q in (-1, 1): plank(F, (p * (a / 2 - .02), b / 2, q * (c / 2 - .02)), (0.03, b, 0.03), WOODD, 0)
    plank(F, (0, 0.02, 0), (a, 0.02, c), tint, 0)
    if lid:
        for i in range(5): plank(F, ((i - 2) * a / 5, b + .008, 0), (a / 5.4, .016, c + .03), tint, 0)
    if fruit is not None:
        for i in range(5):
            for j in range(4):
                if rnd.random() < 0.9: ball(D['Ceramic'], F, ((i - 2) * a / 5.4 + rnd.uniform(-.01, .01), b - 0.03 + rnd.uniform(-.012, .025), (j - 1.5) * c / 4.6), 0.042 * rnd.uniform(.9, 1.1), vary(fruit, .12), 10, 7)
def stool(F, h=.72, tint=WOOD):
    lathe(D['Wood'], F, [(.17, h - .05), (.18, h - .03), (.175, h), (.15, h + .006)], tint, 18)
    for i in range(4): a = i * PI / 2 + PI / 4; tube(D['Wood'], F, [(math.cos(a) * .12, h - .04, math.sin(a) * .12), (math.cos(a) * .19, 0, math.sin(a) * .19)], .019, tint, 7)
    tube(D['Wood'], F, [(math.cos(t) * .165, .25, math.sin(t) * .165) for t in np.linspace(0, 2 * PI, 17)], .011, tint, 5)
def bench_seat(F, w=1.5, tint=WOODG, back=True, leg=IRON):
    for i in range(4): plank(F, (0, .44, -.17 + i * .115), (w, .035, .10), tint, .01)
    if back:
        for i in range(3): plank(F.at(0, .60 + i * .125, -.24 - i * .035, rx=-.24), (0, 0, 0), (w, .10, .03), tint, .01)
    for s in (-1, 1):
        x = s * (w / 2 - .14); tube(D['Metal'], F, [(x, 0, .20), (x, .41, .17), (x, .41, -.19), (x, 0, -.24)], .02, leg, 7)
        if back: tube(D['Metal'], F, [(x, .40, -.19), (x, .92, -.33)], .018, leg, 7)
def bottle(F, c, h=.26, tint=(.05, .16, .08), r=.035): x, y, z = c; lathe(D['Paint'], F, [(r, y), (r * 1.03, y + h * .55), (r * .42, y + h * .72), (r * .36, y + h * .98), (r * .44, y + h)], tint, 10, (x, 0, z))
def bowl(F, c, r=.14, tint='#efe6d4', n=0, fruit='#e8a02c'):
    x, y, z = c; lathe(D['Ceramic'], F, [(r * .4, y), (r * .85, y + r * .28), (r, y + r * .6), (r * .94, y + r * .6), (r * .3, y + r * .12), (.004, y + r * .1)], srgb(tint), 18, (x, 0, z), close_top=False)
    for i in range(n): a = i * 2.4; ball(D['Ceramic'], F, (x + math.cos(a) * r * .45, y + r * .55, z + math.sin(a) * r * .45), r * .3, vary(srgb(fruit)), 9, 6)


# ---------- light ----------
def lantern(F, watts=8, k=1.0, color=(1, .60, .27), hang=True):
    """storm lantern, 34 cm tall; origin at its foot"""
    M, G = D['Metal'], D['Glow']
    lathe(M, F, [(.085 * k, 0), (.085 * k, .025 * k), (.06 * k, .04 * k)], IRON, 12); lathe(M, F, [(.075 * k, .235 * k), (.085 * k, .245 * k), (.05 * k, .29 * k), (.02 * k, .33 * k)], IRON, 12)
    for i in range(4): a = i * PI / 2 + .4; tube(M, F, [(math.cos(a) * .072 * k, .03 * k, math.sin(a) * .072 * k), (math.cos(a) * .078 * k, .14 * k, math.sin(a) * .078 * k), (math.cos(a) * .072 * k, .24 * k, math.sin(a) * .072 * k)], .0055 * k, IRON, 5)
    lathe(G, F, [(.018 * k, .05 * k), (.040 * k, .10 * k), (.036 * k, .16 * k), (.008 * k, .215 * k)], WARM, 10)
    if hang: tube(M, F, [(.05 * k, .27 * k, 0), (.055 * k, .38 * k, 0), (0, .42 * k, 0), (-.055 * k, .38 * k, 0), (-.05 * k, .27 * k, 0)], .005 * k, IRON, 5)
    LAMPS.append((F(np.array([[0, .13 * k, 0]]))[0], watts, color))
def strand(p, q, sag, n, tint=WARM, watts=1.6, every=2, color=(1, .60, .27)):
    """string lights between two points in world space"""
    P = [np.array(p, float) * (1 - t) + np.array(q, float) * t - np.array([0, math.sin(t * PI) * sag, 0]) for t in np.linspace(0, 1, n * 2 + 1)]
    tube(D['Metal'], WORLD, P, .007, IRON, 4)
    for i in range(1, n * 2, 2):
        c = P[i]; cyl(D['Metal'], WORLD, c, c - np.array([0, .06, 0]), .014, .017, IRON, 6); lathe(D['Glow'], WORLD, [(.003, -.152), (.02, -.145), (.033, -.115), (.03, -.09), (.012, -.055)], tint, 8, tuple(c))
        if (i // 2) % every == 0: LAMPS.append((c - np.array([0, .2, 0]), watts, color))


# ---------- fire ----------
def campfire(F, r=.62, stones=13, power=60):
    for i in range(stones): a = i / stones * 2 * PI; q = rnd.uniform(.12, .17); v, f = boulder((0, 0, 0), q, (1.1, .8, .9), 2, i + r * 10); G = F.at(math.cos(a) * r, q * .35, math.sin(a) * r); D['Stone'].add(G(v), f, [[(p[0], p[1] + p[2]) for p in v[g]] for g in f], vary(srgb('#6b6560'), .2))
    for i in range(6): a = i * 1.05 + .3; tube(D['Wood'], F, [(math.cos(a) * .42, .05, math.sin(a) * .42), (math.cos(a) * .2, .24, math.sin(a) * .2), (math.cos(a + 2) * .04, .46, math.sin(a + 2) * .04)], [.055, .05, .04], srgb('#2c211a'), 8)
    lathe(D['Stone'], F, [(r * .85, .0), (r * .5, .035), (.01, .05)], srgb('#1a1716'), 16, close_bottom=False)
    for i in range(16): a = rnd.uniform(0, 6.28); q = rnd.uniform(0, .26); ball(D['Glow'], F, (math.cos(a) * q, .06, math.sin(a) * q), rnd.uniform(.02, .04), (1, .16, .02), 6, 4)
    LAMPS.append((F(np.array([[0, .55, 0]]))[0], power, (1, .42, .12)))


# ---------- roofs ----------
def thatch_plane(F, w0, w1, L, rows=7, tint=STRAW, blades=46):
    """one roof plane: local x along the eave, y up the slope from the eave (length L, width w0 -> w1), z out"""
    for k in range(rows):
        y0, y1 = L * k / rows - .10, L * (k + 1.35) / rows; m = lambda y: (w0 + (w1 - w0) * min(1, max(0, y / L))) / 2; th = .05
        def fn(p, q, y0=y0, y1=min(y1, L * 1.01), k=k): y = y0 + (y1 - y0) * q; x = (p * 2 - 1) * m(y); return (x, y, th * (1 - q) + .02 + .016 * math.sin(x * 9 + k * 2.1) * (1 - q))
        sheet(D['Thatch'], F, fn, max(6, int(w0 * 3)), 3, vary(tint, .10), w0, L / rows)
        n = int(blades * m(y0) * 2 / w0 * w0 / 3)
        for i in range(n):   # ragged fringe
            x = rnd.uniform(-1, 1) * m(y0); y = y0 + rnd.uniform(-.13, .05); wd = rnd.uniform(.012, .028); s = rnd.uniform(-.05, .05); D['Thatch'].add(F(np.array([(x - wd, y + .22, th + .04), (x + wd, y + .22, th + .04), (x + wd * .4 + s, y - .06, th + .015), (x - wd * .4 + s, y - .06, th + .015)])), [[0, 3, 2, 1]], [[(x, 0), (x, .3), (x + .04, .3), (x + .04, 0)]], vary(tint, .28))
def hip_roof(F, w, d, h, over=.55, tint=STRAW, rows=7):
    """thatched hip roof over a w x d rectangle, eaves at local y = 0"""
    a, b = w / 2 + over, d / 2 + over; ridge = max(0, a - b) ; e = -over * h / (d / 2) * .55
    for s in (-1, 1):
        for (o, r, half, top, run) in (((0, e, s * b), (s, 0, 0), a, ridge, b), ((s * a, e, 0), (0, 0, -s), b, 0.05, a - ridge)):
            rise = h - e; L = math.hypot(run, rise); n = np.array([0, 0, s]) if o[0] == 0 else np.array([s, 0, 0]); u = (np.array([0, rise, 0]) - n * run) / L; r = np.array(r, float); nn = np.cross(r, u); G = Frame(F(np.array([o]))[0]); G.m = np.array([r, u, nn]) @ F.m; thatch_plane(G, half * 2, top * 2, L, rows, tint)
    pole(F, (-ridge - .15, h + .05, 0), (ridge + .15, h + .05, 0), .10, shade(tint, .8), 10, False, 'Thatch')
    for x in np.linspace(-ridge, ridge, 4): lashing(F, (x, h + .05, 0), .13, h=.05)


# ---------- beach ----------
def umbrella(F, h=2.35, r=1.45, tint=STRAW):
    tube(D['Wood'], F, [(0, -.4, 0), (0, h * .5, 0), (0, h + .1, 0)], .045, WOODG, 9)
    for k in range(4):
        r0 = r * (1 - k * .24); y0 = h - .52 + k * .155; lathe(D['Thatch'], F, [(r0, y0), (r0 * .66, y0 + .19), (max(.03, r0 * .3), y0 + .30)], vary(tint, .08), 26, close_bottom=False, close_top=False, wob=.02)
        for i in range(int(60 * r0)): a = rnd.uniform(0, 6.28); q = r0 * rnd.uniform(.92, 1.02); c, s = math.cos(a), math.sin(a); w = rnd.uniform(.012, .026); D['Thatch'].add(F(np.array([(c * q - s * w, y0 + .05, s * q + c * w), (c * q + s * w, y0 + .05, s * q - c * w), (c * (q + .09), y0 - rnd.uniform(.08, .2), s * (q + .09))])), [[0, 1, 2]], [[(0, 0), (.03, 0), (.015, .3)]], vary(tint, .25))
    for i in range(8): a = i * PI / 4; tube(D['Wood'], F, [(0, h - .02, 0), (math.cos(a) * r * .9, h - .5, math.sin(a) * r * .9)], .012, WOOD, 5)
def lounger(F, tint='#e9e2d2', stripe=None, wood=WOOD):
    for s in (-1, 1): plank(F, (s * .30, .27, 0), (.05, .06, 1.9), wood, .012, .05)
    for z in (-.8, -.1, .8):
        for s in (-1, 1): plank(F, (s * .30, .13, z), (.05, .26, .05), wood, .01, .05)
        plank(F, (0, .24, z), (.6, .04, .05), wood, .008, .05)
    c = srgb(tint)
    def cushion(p, q):
        z = .92 - q * 1.86; up = max(0, q - .62) / .38; x = (p - .5) * .56; edge = min(p, 1 - p, q * 1.0, (1 - q) * 1.0); return (x, .315 + .055 * min(1, edge * 14) + up * .52 - .008 * math.sin(q * 40), z + up * .16)
    sheet(D['Cloth'], F, cushion, 10, 34, c, .56, 1.9, flip=False)
    if stripe:
        for x in (-.14, .14): sheet(D['Cloth'], F, lambda p, q, x=x: (lambda a: (x + (p - .5) * .05, a[1] + .004, a[2]))(cushion(.5 + x / .56, q)), 1, 34, srgb(stripe), .05, 1.9)
def surfboard(F, L=2.1, w=.27, c1='#f2ede0', c2='#e4572e'):
    """standing on its tail, deck toward +z"""
    n, m = 26, 12
    for side in (1, -1):
        def fn(p, q, side=side): t = q; W = w * (math.sin(PI * min(1, t * .93 + .07) ** .85) ** .62); a = (p * 2 - 1); return (a * W, t * L, side * .032 * math.sqrt(max(0, 1 - a * a)) * (math.sin(PI * min(.999, max(.001, t))) ** .4) + .10 * max(0, t - .7) ** 2 * 3)
        B = Buf('t'); sheet(B, WORLD, fn, m, n, (1, 1, 1), flip=side < 0)
        P = np.concatenate(B.v)
        for i, f in enumerate(B.f):
            v, u = P[f], B.uv[i * 4:i * 4 + 4]; c = v.mean(0); k = abs(c[0]) < .035 or .30 < c[1] / L < .36 or c[1] / L > .82; D['Paint'].add(F(v), [list(range(len(f)))], [u], srgb(c2 if k else c1))
    tube(D['Paint'], F, [(0, .10, -.03), (0, .06, -.14), (0, .16, -.10)], [.02, .008, .004], IRON, 6)
def hammock(p, q, sag=.75, w=1.25, tint='#e8dcc2', stripe='#c4553a'):
    """between two trunks, world space"""
    p, q = np.array(p, float), np.array(q, float); d = q - p; L = np.linalg.norm(d); side = np.cross(d / L, (0, 1, 0)); a0, a1 = .2, .8
    def fn(u, v): t = a0 + (a1 - a0) * u; c = p + d * t; e = math.sin(u * PI) ** .5; x = (v * 2 - 1); return tuple(c + side * x * w / 2 * (.18 + .82 * e) + np.array([0, -math.sin(t * PI) * sag + abs(x) ** 2.4 * .30 * e, 0]))
    for k in range(9): lo, hi = k / 9, (k + 1) / 9; sheet(D['Cloth'], WORLD, lambda u, v, lo=lo, hi=hi: fn(u, lo + (hi - lo) * v), 24, 2, srgb(stripe if k in (1, 4, 7) else tint), L, .14)
    for e, u in ((p, 0), (q, 1)):
        for v in np.linspace(0, 1, 7): tube(D['Cloth'], WORLD, [tuple(e), fn(u, v)], .006, ROPE, 4)
def tiki(F, h=1.7, watts=12):
    tube(D['Wood'], F, [(0, -.3, 0), (.01, h * .5, 0), (0, h, 0)], .028, srgb('#b08c54'), 8)
    for y in np.arange(.2, h, .3): lathe(D['Wood'], F, [(.031, y), (.036, y + .012), (.031, y + .024)], srgb('#7d6238'), 9, close_bottom=False, close_top=False)
    lathe(D['Thatch'], F, [(.035, h - .02), (.085, h + .10), (.10, h + .22), (.085, h + .22), (.03, h + .16)], STRAW, 14); LAMPS.append((F(np.array([[0, h + .42, 0]]))[0], watts, (1, .45, .14)))
    return F(np.array([[0, h + .18, 0]]))[0]


# ---------- boats ----------
def rowboat(F, L=3.9, W=1.35, Hh=.62, c1='#2a6fb0', c2='#f0ece0', c3='#b5432e', oars=True):
    B = D['Paint']; c1, c2, c3 = srgb(c1), srgb(c2), srgb(c3)
    def hull(u, v, off=0.0):  # u 0..1 stern->bow, v 0..1 keel->gunwale
        t = u * 2 - 1; w = (1 - abs(t) ** 2.6 * (.55 if t < 0 else 1)) * W / 2; sheer = Hh * (1 + .28 * t * t + .12 * max(t, 0)); kz = .05 * t * t * 3 + (max(t, 0) ** 3) * .3
        a = v * PI / 2 * .96; return (t * L / 2 + (max(t, 0) ** 2) * .12 * v, kz + (sheer - kz) * (1 - math.cos(a)) ** .85, (math.sin(a) ** .75) * (w - off))
    for sd in (-1, 1):
        for k in range(7):
            v0, v1 = k / 7, (k + 1) / 7; tint = c3 if k < 2 else (c2 if k < 5 else c1)
            sheet(B, F, lambda p, q: (lambda a: (a[0], a[1], sd * (a[2] + .012 * (1 - q))))(hull(p, v0 + (v1 - v0) * q)), 22, 2, tint, L, .15, flip=sd < 0)
            sheet(D['Wood'], F, lambda p, q: (lambda a: (a[0], a[1] + .02, sd * a[2]))(hull(p, v0 + (v1 - v0) * q, .03)), 16, 1, srgb('#c9b48c'), L, .15, flip=sd > 0)
        tube(B, F, [tuple(np.array(hull(p, 1)) * [1, 1, sd] + [0, .01, 0]) for p in np.linspace(0, 1, 20)], .032, c1, 6)
        for p in np.linspace(.1, .88, 9): tube(D['Wood'], F, [tuple(np.array(hull(p, v, .04)) * [1, 1, sd] + [0, .02, 0]) for v in np.linspace(.05, .98, 7)], .017, WOOD, 5)
    for p in (.3, .52, .74): a = hull(p, .8, .02); box(D['Wood'], F, (a[0], a[1], 0), (.24, .035, a[2] * 2), WOOD, .008)
    sheet(B, F, lambda p, q: (-L / 2 + .005, hull(0, 1)[1] * p + .1 * (1 - p), (q * 2 - 1) * hull(0, max(p, .05))[2]), 6, 6, c1, flip=True)
    if oars:
        for s in (-1, 1): tube(D['Wood'], F, [(-1.2, Hh, s * .22), (.9, Hh * .94, s * .3)], .02, WOOD, 6); box(D['Wood'], F.at(1.25, Hh * .925, s * .32), (0, 0, 0), (.7, .014, .13), WOOD, .005)


# ---------- lettered signs: the picture is painted at runtime ----------
def sign(name, F, w, h, frame=WOODD):
    if frame is not None: box(D['Wood'], F, (0, h / 2, 0), (w + .10, h + .10, .05), frame, .012)
    quad(D[name], F, [(-w / 2, 0, .029), (w / 2, 0, .029), (w / 2, h, .029), (-w / 2, h, .029)], (1, 1, 1))


def ground_extra(fn, x0, x1, z0, z1, step=.25):
    """floor heights for the runtime (app/models/kit/ground.js)"""
    import base64
    nx, nz = int(round((x1 - x0) / step)) + 1, int(round((z1 - z0) / step)) + 1; X, Z = np.meshgrid(np.linspace(x0, x1, nx), np.linspace(z0, z1, nz)); Y = fn(X.ravel(), Z.ravel()); lo, hi = float(Y.min()), float(Y.max()) + 1e-6
    return dict(x0=x0, x1=x1, z0=z0, z1=z1, nx=nx, nz=nz, y0=lo, y1=hi, data=base64.b64encode(np.round((Y - lo) / (hi - lo) * 65535).astype('<u2').tobytes()).decode())
