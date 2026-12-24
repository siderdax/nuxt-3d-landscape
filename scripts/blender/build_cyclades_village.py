"""Cyclades village: every static thing in the scene, plus its baked lighting.

  blender -b --factory-startup -P scripts/blender/build_cyclades_village.py -- [--samples 96] [--nobake] [--render]

Outputs  public/models/cyclades/cyclades-village.glb        geometry (quantised, one mesh per material)
         public/models/cyclades/cyclades-village-light.webp lightmap for walls, paving, rock and sand
Small joinery and props carry their baked light per vertex (_LIGHT). The runtime adds only the
direct sun, so what is baked is: sky light + lanterns + every bounce, including the sun's.
Run export_sky.mjs cyclades first when the sky changes (writes .cache/cyclades-sky.f32).
"""
import os, sys, json, struct, time
HERE = '/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/'
exec(open(HERE + 'kit_mesh.py').read())
OUT = '/home/kyi/Projects/nuxt-3d-landscape/public/models/cyclades/'
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
def opt(name, d): return type(d)(argv[argv.index(name) + 1]) if name in argv else d
SAMPLES, LM = opt('--samples', 96), opt('--lm', 2048)
T0 = time.time()
def log(*a): print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)

AZ, EL = math.radians(11), math.radians(10.5)          # keep in sync with app/models/cyclades/sky.js
SUN = np.array([math.sin(AZ) * math.cos(EL), math.sin(EL), -math.cos(AZ) * math.cos(EL)])
SEA_Y = -8.0

# ---------- palette ----------
WHITE = srgb('#f1eee6'); CREAM = srgb('#ecdcbc'); OCHRE = srgb('#dfb476'); ROSE = srgb('#dc9f86'); GREYW = srgb('#dfdfe0')
BLUE = srgb('#1f62ad'); DEEP = srgb('#174a86'); TEAL = srgb('#2b8a8f'); SAGE = srgb('#7f9d8c'); DOMEB = srgb('#2a66b0')
WOOD = srgb('#94683c'); WOODD = srgb('#5b3d24'); WOODG = srgb('#9a8c78'); IRON = srgb('#26262a'); BRASS = srgb('#b08a42')
TERRA = srgb('#b8623c'); TERRAD = srgb('#9c4f30'); MARBLE = srgb('#e6e1d6'); SOIL = srgb('#3a2a1c')

D = {k: Buf(k) for k in ('Wood', 'Metal', 'Stone', 'Ceramic', 'Cloth', 'Check', 'Glass', 'Glow', 'Thatch', 'SignTaverna', 'SignMenu')}
SAILS = {'Wood': Buf('SailWood'), 'Cloth': Buf('SailCloth')}
masses, cutters, lamps, anchors = [], [], [], []
rnd = random.Random(21)


# ================= massing =================
def grid_box(x1, x2, y0, y1, z1, z2, step=0.85, r=0.0):
    lo, hi = np.array([x1, y0, z1], float), np.array([x2, y1, z2], float); r = min(r, (hi - lo).min() * 0.45)
    def ax(a, b):
        n = max(2, int(round((b - a) / step)) + 1)
        if r <= 0: return np.linspace(a, b, n)
        return np.r_[a, a + r * 0.42, np.linspace(a + r, b - r, max(2, n)), b - r * 0.42, b]
    X, Y, Z = ax(x1, x2), ax(y0, y1), ax(z1, z2); idx = {}; V = []; F_ = []
    def vid(i, j, k):
        if (i, j, k) not in idx: idx[(i, j, k)] = len(V); V.append((X[i], Y[j], Z[k]))
        return idx[(i, j, k)]
    nx, ny, nz = len(X) - 1, len(Y) - 1, len(Z) - 1
    for j in range(ny):
        for k in range(nz):
            F_.append([vid(0, j, k), vid(0, j, k + 1), vid(0, j + 1, k + 1), vid(0, j + 1, k)])
            F_.append([vid(nx, j, k), vid(nx, j + 1, k), vid(nx, j + 1, k + 1), vid(nx, j, k + 1)])
    for i in range(nx):
        for k in range(nz):
            F_.append([vid(i, 0, k), vid(i + 1, 0, k), vid(i + 1, 0, k + 1), vid(i, 0, k + 1)])
            F_.append([vid(i, ny, k), vid(i, ny, k + 1), vid(i + 1, ny, k + 1), vid(i + 1, ny, k)])
        for j in range(ny):
            F_.append([vid(i, j, 0), vid(i, j + 1, 0), vid(i + 1, j + 1, 0), vid(i + 1, j, 0)])
            F_.append([vid(i, j, nz), vid(i + 1, j, nz), vid(i + 1, j + 1, nz), vid(i, j + 1, nz)])
    if r > 0:
        P = np.array(V); inn = np.clip(P, lo + r, hi - r); d = P - inn; L = np.linalg.norm(d, axis=1)
        k = np.where(L > 1e-9, np.minimum(r, np.abs(d).max(1) ) / np.maximum(L, 1e-9), 0); V = (inn + d * k[:, None]).tolist()
    return V, F_


def mass(x1, x2, z1, z2, h, tint=WHITE, y0=-0.3, parapet=0.32, bevel=0.09, step=0.85, box_hide=True, skipx=False):
    m = dict(bb=(x1, x2, y0, h, z1, z2), geo=grid_box(x1, x2, y0, h, z1, z2, step, bevel), tint=tint, bevel=0, hide=box_hide, skipx=skipx)
    masses.append(m)
    if parapet and min(x2 - x1, z2 - z1) > 1.2:
        t = 0.24
        cutters.append(dict(bb=(x1 + t, x2 - t, h - parapet, h + 0.5, z1 + t, z2 - t), geo=grid_box(x1 + t, x2 - t, h - parapet, h + 0.5, z1 + t, z2 - t, 50), only=m))
    return m


def prism_mass(poly, c0, c1, frame, tint=WHITE, bevel=0.05, holes_cut=True):
    """extrude a polygon (a,b) in a frame from c0 to c1"""
    n = len(poly); V = [(a, b, c0) for a, b in poly] + [(a, b, c1) for a, b in poly]
    F_ = [list(range(n))[::-1], [n + i for i in range(n)]] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    W = frame(np.array(V, float)); lo, hi = W.min(0), W.max(0)
    m = dict(bb=(lo[0], hi[0], lo[1], hi[1], lo[2], hi[2]), geo=(W.tolist(), F_), tint=tint, bevel=bevel, hide=False)
    masses.append(m); return m


def arch_poly(w, h, seg=12, flat=1.0):
    r = w / 2; b = h - r * flat
    return [(r, 0), *[(math.cos(i / seg * PI) * r, b + math.sin(i / seg * PI) * r * flat) for i in range(seg + 1)], (-r, 0)]


def cut(poly, frame, depth, out=0.2, only=None):
    n = len(poly); V = [(a, b, -depth) for a, b in poly] + [(a, b, out) for a, b in poly]
    F_ = [list(range(n))[::-1], [n + i for i in range(n)]] + [[i, (i + 1) % n, n + (i + 1) % n, n + i] for i in range(n)]
    W = frame(np.array(V, float)); lo, hi = W.min(0), W.max(0)
    cutters.append(dict(bb=(lo[0], hi[0], lo[1], hi[1], lo[2], hi[2]), geo=(W.tolist(), F_), only=only))


LATHES = []   # (x, z, radius, y0, y1) of round masonry, for cylindrical texture coordinates
def lathe_mass(c, prof, tint, seg=28):
    LATHES.append((c[0], c[2], max(r for r, _ in prof), c[1] + min(y for _, y in prof), c[1] + max(y for _, y in prof)))
    V, F_ = [], []; m = len(prof)
    for r, y in prof:
        for j in range(seg):
            a = -j / seg * 2 * PI; V.append((c[0] + math.cos(a) * r, c[1] + y, c[2] + math.sin(a) * r))
    for i in range(m - 1):
        for j in range(seg):
            k = (j + 1) % seg; F_.append([i * seg + j, i * seg + k, (i + 1) * seg + k, (i + 1) * seg + j])
    F_.append(list(range(seg))[::-1]); F_.append([(m - 1) * seg + j for j in range(seg)])
    W = np.array(V); lo, hi = W.min(0), W.max(0)
    masses.append(dict(bb=(lo[0], hi[0], lo[1], hi[1], lo[2], hi[2]), geo=(V, F_), tint=tint, bevel=0, hide=False))


def dome(c, r, tint=DOMEB, drum=0.6, cross=True):
    lathe_mass(c, [(r * 1.06, -0.3), (r * 1.06, drum - 0.06), (r * 1.13, drum - 0.05), (r * 1.13, drum + 0.06), (r * 1.0, drum + 0.07)], WHITE, 32)
    lathe_mass((c[0], c[1] + drum + 0.05, c[2]), [(math.cos(t) * r, math.sin(t) * r * 0.96) for t in np.linspace(0, PI / 2 - 0.09, 14)], tint, 40)
    if cross:
        y = c[1] + drum + r * 0.96
        lathe(D['Stone'], WORLD, [(0.16, y - 0.02), (0.14, y + 0.1), (0.05, y + 0.18), (0.05, y + 0.3)], WHITE, 10, (c[0], 0, c[2]))
        box(D['Stone'], WORLD, (c[0], y + 0.66, c[2]), (0.07, 0.8, 0.07), WHITE, 0.015)
        box(D['Stone'], WORLD, (c[0], y + 0.8, c[2]), (0.42, 0.07, 0.07), WHITE, 0.015)


# ================= joinery =================
def shutter(F, w, h, tint, louvre=True):
    """leaf hinged at local x=0, extending to +w, front toward +c"""
    B = D['Wood']; t = 0.035; s = 0.055
    box(B, F, (s / 2, h / 2, 0), (s, h, t), tint, 0.006); box(B, F, (w - s / 2, h / 2, 0), (s, h, t), tint, 0.006)
    for b in (s / 2, h * 0.5, h - s / 2): box(B, F, (w / 2, b, 0), (w - 2 * s, s, t), tint)
    if louvre:
        for lo, hi in ((s, h * 0.5 - s / 2), (h * 0.5 + s / 2, h - s)):
            n = max(3, int((hi - lo) / 0.058))
            for i in range(n):
                box(B, F.at(w / 2, lo + (i + 0.5) * (hi - lo) / n, 0, rx=0.6), (0, 0, 0), (w - 2 * s, 0.05, 0.007), tint)
    else:
        box(B, F, (w / 2, h / 2, -0.004), (w - 2 * s, h - 2 * s, 0.016), tint)


def window(face, plane, u, sill, w=0.92, h=1.2, tint=BLUE, lit=False, shut='open', arched=False, trim=None, plant=None, depth=0.2, grille=False):
    F = wall_frame(face, plane, u, sill)
    poly = arch_poly(w, h, 10, 0.55) if arched else [(w / 2, 0), (w / 2, h), (-w / 2, h), (-w / 2, 0)]
    cut(poly, F, depth)
    B = D['Wood']; z = -depth + 0.05; s = 0.06
    H = h - (w / 2 * 0.55 if arched else 0)
    for a in (-w / 2 + s / 2, w / 2 - s / 2): box(B, F, (a, H / 2, z), (s, H, 0.07), tint)
    box(B, F, (0, s / 2, z), (w, s, 0.07), tint); box(B, F, (0, H - s / 2, z), (w, s, 0.07), tint)
    box(B, F, (0, H / 2, z + 0.012), (0.07, H, 0.05), tint)
    for a in (-1, 1):
        for b in (H / 3, H * 2 / 3): box(B, F, (a * w / 4, b, z), (w / 2 - s, 0.028, 0.03), tint)
    P = [(-w / 2, 0, z - 0.012), (w / 2, 0, z - 0.012), (w / 2, h, z - 0.012), (-w / 2, h, z - 0.012)]
    quad(D['Glow'] if lit else D['Glass'], F, P, srgb('#ffb35c') if lit else (1, 1, 1))
    if lit:  # half-drawn curtains
        for a in (-1, 1):
            sheet(D['Cloth'], F, lambda p, q, a=a: (a * (w / 2 - 0.02 - p * w * 0.27), 0.05 + q * (H - 0.1), z - 0.005 + 0.012 * math.sin(p * 22)), 8, 1, srgb('#f3e6cc'), flip=a > 0)
        lamps.append((F(np.array([[0, h * 0.5, 0.25]]))[0], 3.0))
    box(D['Stone'], F, (0, -0.035, 0.035 - depth / 2 + 0.03), (w + 0.2, 0.07, depth + 0.14), trim or MARBLE, 0.014)
    if trim is not None:
        for a in (-1, 1): box(D['Stone'], F, (a * (w / 2 + 0.07), h / 2, 0.01), (0.14, h + 0.02, 0.05), trim, 0.012)
        box(D['Stone'], F, (0, h + 0.07, 0.01), (w + 0.28, 0.14, 0.05), trim, 0.012)
    if shut:
        for a in (-1, 1):
            ang = {'open': 2.75, 'half': 1.9, 'closed': 0.06}[shut] + rnd.uniform(-0.18, 0.12) * (shut != 'closed')
            G = Frame(F(np.array([[a * (w / 2 - 0.005), 0.02, 0.03]]))[0]); G.m = rot(0, a * ang if a > 0 else -ang, 0) @ F.m
            if a > 0:
                G.m = np.diag([-1, 1, 1]) @ G.m
            shutter(G, w / 2 - 0.01, H - 0.03, tint)
            box(D['Metal'], F, (a * (w / 2 + 0.03), 0.2, 0.03), (0.05, 0.05, 0.03), IRON); box(D['Metal'], F, (a * (w / 2 + 0.03), H - 0.2, 0.03), (0.05, 0.05, 0.03), IRON)
    if grille:
        for i in range(5): cyl(D['Metal'], F, ((i - 2) * w / 5, 0, 0.02), ((i - 2) * w / 5, h, 0.02), 0.009, 0.009, IRON, 6)
        for b in (h * 0.28, h * 0.72): cyl(D['Metal'], F, (-w / 2, b, 0.02), (w / 2, b, 0.02), 0.009, 0.009, IRON, 6)
    if plant: trough(F.at(0, 0, 0.17), w * 0.86, plant)


def trough(F, w, plant):
    box(D['Ceramic'], F, (0, 0.09, 0), (w, 0.18, 0.2), TERRA, 0.02); box(D['Ceramic'], F, (0, 0.185, 0), (w + 0.03, 0.035, 0.23), TERRA, 0.01)
    box(D['Ceramic'], F, (0, 0.2, 0), (w - 0.04, 0.02, 0.17), SOIL)
    for a in (-0.33, 0, 0.33): anchor(plant, F(np.array([[a * w, 0.2, 0]]))[0], 0.62)


def door(face, plane, u, w=1.0, h=2.15, tint=BLUE, arched=False, y=0.0, trim=None, depth=0.24, double=False, number=None, knocker=True, step=True):
    F = wall_frame(face, plane, u, y)
    cut([(a, b - (0.02 if b == 0 else 0)) for a, b in (arch_poly(w, h, 12) if arched else [(w / 2, 0), (w / 2, h), (-w / 2, h), (-w / 2, 0)])], F, depth)
    B = D['Wood']; z = -depth + 0.05; H = h - (w / 2 if arched else 0); s = 0.07
    for a in (-1, 1): box(B, F, (a * (w / 2 - s / 2), H / 2, z), (s, H, 0.1), tint, 0.008)
    box(B, F, (0, H - s / 2, z), (w, s, 0.1), tint, 0.008)
    if arched:
        r = w / 2; quad(D['Glass'], F, [(-r, H, z - 0.02), (r, H, z - 0.02), (r, h, z - 0.02), (-r, h, z - 0.02)], (1, 1, 1))
        for i in range(1, 5):
            t = i / 5 * PI; cyl(B, F, (0, H, z), (math.cos(t) * r, H + math.sin(t) * r, z), 0.016, 0.016, tint, 5)
        tube(B, F, [(math.cos(t) * (r - 0.03), H + math.sin(t) * (r - 0.03), z) for t in np.linspace(0, PI, 14)], 0.035, tint, 6)
    iw = w - 2 * s; n = 2 if double else 1
    for k in range(n):
        lw = iw / n; cx = -iw / 2 + lw * (k + 0.5)
        m = 3 if double else 5
        for i in range(m): box(B, F, (cx - lw / 2 + (i + 0.5) * lw / m, H / 2 - 0.02, z - 0.015), (lw / m - 0.008, H - s - 0.03, 0.035), tint, 0.006)
        for b in (0.22, H * 0.5, H - 0.32): box(B, F, (cx, b, z + 0.014), (lw - 0.03, 0.11, 0.028), tint, 0.007)
        for b in (0.22, H - 0.32): box(D['Metal'], F, (cx - (lw / 2 - 0.16) * (1 if k == 0 else -1), b, z + 0.032), (0.3, 0.035, 0.01), IRON)
        kx = cx + (lw / 2 - 0.09) * (1 if k == 0 else -1)
        ball(D['Metal'], F, (kx, 1.0, z + 0.06), 0.032, BRASS, 10, 6); box(D['Metal'], F, (kx, 1.0, z + 0.03), (0.06, 0.18, 0.01), BRASS)
    if step: box(D['Stone'], F, (0, 0.035, 0.03), (w + 0.16, 0.09, depth * 2 + 0.16), MARBLE, 0.02)
    if trim is not None:
        for a in (-1, 1): box(D['Stone'], F, (a * (w / 2 + 0.09), H / 2, 0.012), (0.18, H, 0.05), trim, 0.012)
        if arched:
            r = w / 2 + 0.09
            pts = [(math.cos(t), math.sin(t)) for t in np.linspace(0, PI, 15)]
            for i in range(14):
                a0, a1 = pts[i], pts[i + 1]; mx, my = (a0[0] + a1[0]) / 2 * r, H + (a0[1] + a1[1]) / 2 * r
                box(D['Stone'], F.at(mx, my, 0.012, rz=math.atan2(my - H, mx)), (0, 0, 0), (0.18, r * 0.235, 0.05), trim)
        else: box(D['Stone'], F, (0, h + 0.09, 0.012), (w + 0.36, 0.18, 0.05), trim, 0.012)


def lantern(face, plane, u, y, power=9, arm=0.32):
    F = wall_frame(face, plane, u, y); M = D['Metal']
    box(M, F, (0, 0.12, 0.012), (0.07, 0.24, 0.024), IRON, 0.006)
    tube(M, F, [(0, 0.05, 0.02), (0, 0.17, 0.1), (0, 0.22, 0.2), (0, 0.17, arm)], 0.011, IRON, 6)
    lantern_body(F.at(0, -0.2, arm), power)


def lantern_body(F, power=9, k=1.0):
    M = D['Metal']
    for a in (-1, 1):
        for c in (-1, 1): cyl(M, F, (a * 0.062 * k, 0.03, c * 0.062 * k), (a * 0.085 * k, 0.27 * k, c * 0.085 * k), 0.007, 0.007, IRON, 5)
    box(M, F, (0, 0.02, 0), (0.16 * k, 0.025, 0.16 * k), IRON); box(M, F, (0, 0.275 * k, 0), (0.21 * k, 0.018, 0.21 * k), IRON)
    lathe(M, F, [(0.13 * k, 0.285 * k), (0.05 * k, 0.35 * k), (0.022, 0.36 * k), (0.022, 0.39 * k), (0.004, 0.4 * k)], IRON, 8)
    lathe(D['Glow'], F, [(0.012, 0.05), (0.034 * k, 0.09), (0.034 * k, 0.17 * k), (0.012, 0.22 * k)], srgb('#ffc070'), 8)
    lamps.append((F(np.array([[0, 0.14, 0]]))[0], power))


def anchor(kind, p, s=1.0, ry=0.0): anchors.append((kind, [round(float(v), 3) for v in p], round(float(s), 3), round(float(ry), 3)))


def pot(x, z, s=1.0, plant='geranium', y=0.0, style=0, tint=TERRA):
    P = [[(0.17, 0), (0.24, 0.36), (0.275, 0.365), (0.275, 0.43), (0.245, 0.435), (0.235, 0.39)],
         [(0.15, 0), (0.25, 0.1), (0.29, 0.28), (0.24, 0.46), (0.2, 0.5), (0.25, 0.56), (0.22, 0.57), (0.19, 0.5)],
         [(0.2, 0), (0.22, 0.03), (0.3, 0.42), (0.33, 0.43), (0.33, 0.48), (0.29, 0.48), (0.28, 0.44)]][style]
    lathe(D['Ceramic'], WORLD, [(r * s, h * s) for r, h in P], tint, 18, (x, y, z), close_top=False, wob=0.012)
    top = P[-1][1] * s - 0.02; lathe(D['Ceramic'], WORLD, [(P[-1][0] * s, top - 0.01), (0.01, top + 0.015)], SOIL, 12, (x, y, z), close_bottom=False)
    if plant: anchor(plant, (x, y + top, z), s, rnd.random() * 6)


def amphora(x, z, s=1.0, y=0.0, lean=0.0, tint=TERRAD):
    F = Frame((x, y, z)).at(0, 0, 0, rz=lean)
    lathe(D['Ceramic'], F, [(r * s, h * s) for r, h in [(0.07, 0), (0.12, 0.04), (0.23, 0.25), (0.27, 0.45), (0.22, 0.64), (0.11, 0.76), (0.09, 0.86), (0.13, 0.9), (0.13, 0.94), (0.1, 0.94), (0.075, 0.86)]], tint, 20, close_top=False, wob=0.01)
    for a in (-1, 1): tube(D['Ceramic'], F, [(a * 0.095 * s, 0.85 * s, 0), (a * 0.2 * s, 0.84 * s, 0), (a * 0.24 * s, 0.72 * s, 0), (a * 0.19 * s, 0.62 * s, 0)], 0.022 * s, tint, 7)


def balcony(face, plane, u, y, w=2.2, d=0.85, tint=BLUE):
    F = wall_frame(face, plane, u, y); B = D['Wood']
    prism_mass([(w / 2, -0.16), (w / 2, 0), (-w / 2, 0), (-w / 2, -0.16)], -0.1, d, F, WHITE, 0.03)
    for a in (-w / 2 + 0.3, w / 2 - 0.3):
        prism_mass([(d * 0.75, 0), (0, 0), (0, -0.5)], -0.08, 0.08, Frame(F(np.array([[a, -0.15, 0]]))[0], F.m[2], F.m[1], np.cross(F.m[2], F.m[1])), WHITE, 0.02)
    for a in (-w / 2 + 0.05, w / 2 - 0.05): box(B, F, (a, 0.5, d - 0.06), (0.07, 1.0, 0.07), tint, 0.012)
    box(B, F, (0, 0.98, d - 0.06), (w, 0.06, 0.09), tint, 0.015); box(B, F, (0, 0.1, d - 0.06), (w - 0.1, 0.05, 0.05), tint)
    n = int(w / 0.13)
    for i in range(1, n): box(B, F, (-w / 2 + i * w / n, 0.54, d - 0.06), (0.028, 0.86, 0.028), tint)
    for a in (-1, 1):
        box(B, F, (a * (w / 2 - 0.05), 0.98, d / 2 - 0.05), (0.07, 0.06, d), tint, 0.012); box(B, F, (a * (w / 2 - 0.05), 0.1, d / 2 - 0.05), (0.05, 0.05, d), tint)
        for i in range(1, 6): box(B, F, (a * (w / 2 - 0.05), 0.54, i * d / 6 - 0.05), (0.028, 0.86, 0.028), tint)


# ================= village =================
# left column (street side is +x at -2.7)
mass(-7.4, -2.7, -20, -16, 5.2); mass(-7.4, -2.7, -16, -12.5, 7.4)
mass(-7.0, -4.2, -15.6, -13, 8.8, GREYW)
mass(-7.4, -2.7, -8.5, -7.5, 5.0, parapet=0)
mass(-11.2, -7.4, -8.5, -4.65, 5.4)
mass(-9.4, -6.5, -4.65, 1.5, 6.2)
mass(-7.4, -2.7, 1.5, 4.8, 5.4); mass(-9.0, -7.0, 4.8, 7.8, 5.6)
mass(-7.4, -2.7, 7.8, 13, 6.2)
mass(-7.4, -2.7, 13, 19, 3.2, parapet=0.02); mass(-7.4, -4.6, 13.1, 18.9, 5.9)
mass(-7.4, -2.7, 19, 25, 6.0); mass(-7.4, -2.7, 25, 29.5, 6.9, ROSE); mass(-7.4, -2.7, 29.5, 34.6, 5.4)
# right column (street side is -x at 2.7)
mass(2.7, 7.4, -19.6, -14, 4.4, y0=-3.0); mass(2.7, 7.4, -14, -8.5, 6.6, y0=-3.0); mass(2.7, 7.4, -8.5, -3.2, 5.4)
mass(2.7, 7.4, -0.8, 6, 5.4); mass(2.7, 7.4, 6, 12, 6.8, OCHRE); mass(2.7, 7.4, 12, 18, 4.9)
mass(2.7, 7.4, 18, 24, 6.4); mass(2.7, 7.4, 24, 29, 5.0, CREAM); mass(2.7, 7.4, 29, 34.6, 7.0)
mass(3.6, 6.9, 12.8, 17, 7.4); mass(4.2, 7.0, 24.6, 28.5, 7.3)
# shore alley west wall, cliff-edge neighbours
mass(-15.4, -11.2, -20, -8.5, 5.0); mass(-15.0, -12.2, -17.5, -11, 7.6)
# bell tower
mass(-9.4, -6.5, -7.5, -4.65, 7.6, parapet=0)
# taverna and houses behind it
mass(7.4, 13.4, 2.5, 6.5, 4.3); mass(8.4, 12.6, 6.5, 11, 6.6); mass(7.4, 13.2, 11, 17, 5.2, CREAM); mass(8.2, 12, 17, 24, 7.2)
# roofscape west of the street and the clifftop hamlet seen from the cove
for x1, x2, z1, z2, h, t in [(-14.6, -9.4, -3, 2.5, 7.8, WHITE), (-15, -9.6, 4, 9, 6.6, WHITE), (-22, -16.4, -18, -12.5, 4.2, WHITE), (-20.5, -16.8, -12, -7, 6.4, CREAM),
                             (-28.5, -23.6, -17.6, -12, 3.6, WHITE), (-27, -22, -11.5, -6, 5.8, WHITE), (-35, -30, -16.5, -11, 4.4, WHITE), (-33, -28.6, -10.5, -5, 6.8, GREYW),
                             (-41, -37, -14, -9, 3.8, WHITE), (-24, -18, -5, 1, 8.4, WHITE)]:
    mass(x1, x2, z1, z2, h, t, step=1.6)
dome((-19.0, 4.2, -15.2), 1.5); dome((-21.0, 8.4, -2.0), 2.0); dome((-32.5, 4.4, -13.8), 1.35, TEAL)
for x, z, y in [(-26.8, -17.6, 1.2), (-24.9, -17.6, 1.2), (-17.8, -18.0, 1.2), (-20.6, -18.0, 1.2), (-33.6, -16.5, 1.4), (-31.2, -16.5, 1.4), (-25.5, -11.5, 3.6), (-23.2, -11.5, 3.6), (-13.8, -20, 1.3), (-12.4, -20, 2.9), (-39, -14, 1.3)]:
    window('-z', z, x, y, 0.8, 1.05, BLUE, lit=rnd.random() < 0.3, shut=None)
for x in (-6.3, -4.0): window('-z', -20, x, 1.2 if x < -5 else 2.9, 0.8, 1.05, TEAL, shut=None)
# chimneys
for x, z, h in [(-6.6, -17, 5.2), (-3.6, -15.2, 7.4), (-4.2, 12.2, 6.2), (-6.7, 20, 6.0), (-3.5, 28.6, 6.9), (6.6, -15, 4.4), (3.6, -4.2, 5.4), (6.4, 10.8, 6.8), (3.6, 23, 6.4), (12.6, 5.6, 4.3), (-12.0, -9.4, 5.0)]:
    mass(x - 0.26, x + 0.26, z - 0.26, z + 0.26, h + 0.95, parapet=0, y0=h - 0.6, bevel=0.03)
    for f, pl, u in (('+x', x + 0.26, z), ('-x', x - 0.26, z)): cut(arch_poly(0.22, 0.34, 6), wall_frame(f, pl, u, h + 0.42), 0.6)
    lathe(D['Ceramic'], WORLD, [(0.13, h + 0.93), (0.1, h + 1.2), (0.14, h + 1.24)], TERRA, 10, (x, 0, z))

# bridge house over the street
br = mass(-2.95, 2.95, 2.2, 3.9, 4.95, parapet=0.2)
cut([(a, b - (0.4 if b == 0 else 0)) for a, b in arch_poly(3.3, 3.25, 18, 0.8)], Frame((0, 0, 3.9)), 2.2, 0.3, br)
window('+z', 3.9, 0, 3.72, 0.62, 0.72, BLUE, lit=True, shut='open'); window('-z', 2.2, 0, 3.72, 0.62, 0.72, BLUE, shut='open')
# slim buttress arches
def flying(z, y, t=0.42, x1=-2.95, x2=2.95):
    r = (x2 - x1) / 2 - 0.25; mx = (x1 + x2) / 2
    prism_mass([(-r - 0.25, y + 0.85), (-r - 0.25, y - 0.7)] + [(math.cos(PI - i / 16 * PI) * r, y - 0.7 + math.sin(i / 16 * PI) * 1.1) for i in range(17)] + [(r + 0.25, y - 0.7), (r + 0.25, y + 0.85)][0:2], -t / 2, t / 2, Frame((mx, 0, z)), WHITE, 0.04)
flying(12.4, 4.2); flying(25.0, 4.0)
prism_mass([(-1.35, 4.1), (-1.35, 2.3)] + [(math.cos(PI - i / 12 * PI) * 1.1, 2.3 + math.sin(i / 12 * PI) * 0.75) for i in range(13)] + [(1.35, 2.3), (1.35, 4.1)], -0.25, 0.25, Frame((3.6, 0, -2.0), (0, 0, -1), (0, 1, 0), (1, 0, 0)), WHITE, 0.04)

# ---- street joinery, left ----
window('+x', -2.7, -18, 1.15, tint=TEAL, plant='geranium'); window('+x', -2.7, -18, 3.3, 0.8, 1.0, TEAL, shut='half')
window('+x', -2.7, -14.3, 1.2, tint=BLUE, lit=True); window('+x', -2.7, -14.3, 4.4, 0.85, 1.1, BLUE, shut='closed')
door('+x', -2.7, 9.2, tint=TEAL, trim=GREYW); window('+x', -2.7, 11.5, 1.15, tint=TEAL, plant='geranium', shut='open'); window('+x', -2.7, 9.2, 3.7, 0.85, 1.1, TEAL, lit=True); window('+x', -2.7, 11.5, 3.7, 0.85, 1.1, TEAL, shut='closed')
door('+x', -2.7, 20.4, tint=BLUE, arched=True, h=2.45, w=1.05); window('+x', -2.7, 22.9, 1.15, tint=BLUE, plant='geranium', lit=True)
balcony('+x', -2.7, 22.3, 3.15); door('+x', -2.7, 22.3, 0.95, 2.05, BLUE, y=3.15, step=False, double=True); window('+x', -2.7, 20.2, 3.7, 0.8, 1.05, BLUE, shut='closed')
window('+x', -2.7, 27.2, 1.15, tint=SAGE, trim=WHITE, plant='geranium'); window('+x', -2.7, 26.3, 4.1, 0.85, 1.15, SAGE, trim=WHITE, lit=True); window('+x', -2.7, 28.3, 4.1, 0.85, 1.15, SAGE, trim=WHITE)
door('+x', -2.7, 31, tint=DEEP); window('+x', -2.7, 33, 1.2, tint=DEEP, shut='half'); window('+x', -2.7, 32, 3.5, 0.8, 1.0, DEEP)
# roof-terrace house on top of the stair
door('+x', -4.6, 14.6, 0.95, 2.05, BLUE, y=3.2, step=False); window('+x', -4.6, 17, 3.95, 0.9, 1.1, BLUE, lit=True)
# ---- street joinery, right ----
window('-x', 2.7, -17, 1.15, tint=BLUE, plant='geranium'); window('-x', 2.7, -15, 2.9, 0.7, 0.85, BLUE, shut=None, grille=True)
door('-x', 2.7, -12.5, tint=BLUE, arched=True, h=2.45, w=1.05, trim=GREYW); window('-x', 2.7, -10.3, 1.15, tint=BLUE, lit=True); window('-x', 2.7, -12.5, 4.0, 0.85, 1.1, BLUE); window('-x', 2.7, -10.2, 4.0, 0.85, 1.1, BLUE, shut='closed')
window('-x', 2.7, -6.9, 1.15, tint=SAGE, plant='geranium'); window('-x', 2.7, -5.4, 3.4, 0.85, 1.05, SAGE, shut='half'); window('-x', 2.7, 0.7, 1.2, 0.8, 1.05, TEAL, shut='half'); window('-x', 2.7, 0.9, 3.4, 0.8, 1.05, TEAL)
window('-x', 2.7, 5.0, 3.4, 0.8, 1.0, TEAL, shut='closed')
door('-x', 2.7, 7.4, tint=DEEP, trim=WHITE, h=2.25); window('-x', 2.7, 10, 1.15, tint=DEEP, trim=WHITE, lit=True, plant='geranium')
balcony('-x', 2.7, 8.8, 3.35, 2.4, tint=DEEP); door('-x', 2.7, 8.8, 1.0, 2.1, DEEP, y=3.35, step=False, double=True, trim=WHITE); window('-x', 2.7, 11, 4.0, 0.8, 1.1, DEEP, trim=WHITE)
window('-x', 2.7, 13.6, 1.2, tint=BLUE, shut='open'); door('-x', 2.7, 16.2, tint=BLUE, arched=True, h=2.5, w=1.1); window('-x', 2.7, 14.9, 3.2, 0.7, 0.85, BLUE, shut='closed')
window('-x', 2.7, 19.6, 1.15, tint=TEAL, plant='geranium', lit=True); window('-x', 2.7, 22.4, 1.15, tint=TEAL); window('-x', 2.7, 19.6, 3.9, 0.85, 1.1, TEAL, shut='closed'); window('-x', 2.7, 22.4, 3.9, 0.85, 1.1, TEAL)
door('-x', 2.7, 25.6, tint=TEAL, trim=WHITE); window('-x', 2.7, 27.7, 1.15, tint=TEAL, trim=WHITE, plant='geranium'); window('-x', 2.7, 26.6, 3.4, 0.8, 1.0, TEAL, trim=WHITE)
window('-x', 2.7, 30.4, 1.2, tint=BLUE); window('-x', 2.7, 33, 1.2, tint=BLUE, lit=True); window('-x', 2.7, 30.4, 4.1, 0.85, 1.1, BLUE); window('-x', 2.7, 33, 4.1, 0.85, 1.1, BLUE, shut='closed')
# ---- plaza ----
door('+x', -6.5, -3.1, tint=TEAL, arched=True, h=2.5, w=1.1); window('+x', -6.5, -0.7, 1.15, tint=TEAL, plant='geranium'); window('+x', -6.5, -3.1, 3.7, 0.9, 1.15, TEAL, lit=True); window('+x', -6.5, -0.7, 3.7, 0.9, 1.15, TEAL)
window('-z', 1.5, -4.6, 1.2, 1.0, 1.25, BLUE, plant='geranium'); window('-z', 1.5, -4.6, 3.4, 0.85, 1.05, BLUE)
window('+z', -7.5, -4.3, 3.1, 0.7, 0.85, BLUE, shut=None, grille=True)
door('+x', -6.5, -6.05, 0.9, 2.2, BLUE, arched=True); cut(arch_poly(0.34, 1.0, 8), wall_frame('+x', -6.5, -6.05, 4.2), 0.25)
# belfry
for x in (-9.12, -6.78):
    for z in (-7.22, -4.93): mass(x - 0.28, x + 0.28, z - 0.28, z + 0.28, 9.6, y0=7.4, parapet=0, bevel=0.03)
m = mass(-9.4, -6.5, -7.5, -4.65, 10.15, y0=9.0, parapet=0)
for f, pl, u in (('+x', -6.5, -6.05), ('+z', -4.65, -7.95)): cut([(a, b - (0.3 if b == 0 else 0)) for a, b in arch_poly(1.75, 1.0, 14, 1.0)], wall_frame(f, pl, u, 8.8), 3.2, 0.3, m)
dome((-7.95, 10.1, -6.05), 1.12, drum=0.35)
lathe(D['Metal'], WORLD, [(0.02, 9.25), (0.1, 9.24), (0.17, 9.14), (0.2, 8.9), (0.3, 8.68), (0.36, 8.6), (0.33, 8.6), (0.24, 8.72), (0.02, 8.9)], BRASS, 20, (-7.95, 0, -6.05)); cyl(D['Metal'], WORLD, (-7.95, 9.2, -6.05), (-7.95, 9.7, -6.05), 0.02, 0.02, IRON, 6)
# left alley dead end
door('+x', -7.0, 6.3, tint=BLUE, arched=True, h=2.6, w=1.15); window('+x', -7.0, 6.3, 3.6, 0.9, 1.1, BLUE, lit=True); window('+z', 4.8, -4.9, 1.3, 0.8, 1.0, BLUE); window('-z', 7.8, -5.2, 3.4, 0.8, 1.0, TEAL, shut='closed')
# right alley
door('-z', -0.8, 5.2, tint=WOOD); window('+z', -3.2, 5.6, 1.3, 0.85, 1.1, SAGE, plant='geranium'); window('-z', -0.8, 6.5, 3.2, 0.8, 1.0, TEAL)
# shore alley
door('+z', -12.5, -5.2, tint=TEAL); window('+z', -12.5, -5.2, 3.6, 0.8, 1.05, TEAL, shut='closed'); window('-z', -8.5, -4.6, 1.3, 0.85, 1.1, BLUE, plant='geranium'); window('-z', -8.5, -9.4, 1.3, 0.85, 1.1, BLUE, lit=True)
door('+x', -11.2, -10.4, tint=BLUE, arched=True, h=2.45); window('+x', -11.2, -14.2, 1.2, tint=BLUE, plant='geranium'); window('+x', -11.2, -17.6, 1.2, tint=BLUE, shut='half'); window('+x', -11.2, -12.4, 3.4, 0.8, 1.0, BLUE)
door('-x', -7.4, -15.4, tint=DEEP); window('-x', -7.4, -18.2, 1.3, tint=DEEP, lit=True); window('-x', -7.4, -15.4, 3.6, 0.8, 1.05, DEEP)
# terrace walls
door('-z', 2.5, 8.35, 1.25, 2.25, BLUE, double=True, trim=GREYW); window('-z', 2.5, 10.4, 1.05, 1.05, 1.25, BLUE, lit=True, shut='open'); window('-z', 2.5, 12.5, 1.05, 0.85, 1.25, BLUE, lit=True, shut='open')
window('+x', 7.4, -5.6, 1.2, 0.95, 1.2, SAGE, plant='geranium'); window('+x', 7.4, -5.6, 3.3, 0.8, 1.0, SAGE); window('+x', 7.4, 0.9, 1.3, 0.85, 1.1, TEAL, shut='half')
window('-z', 6.5, 10.5, 4.9, 0.8, 1.0, BLUE); window('-z', 6.5, 9.2, 4.9, 0.8, 1.0, BLUE, shut='closed')

# ---- exterior stair up to the roof terrace (left, z 18.7 -> 14.4) ----
N = 16
for i in range(N):
    z1 = 18.7 - i * 4.3 / N; mass(-2.75, -1.82, z1 - 4.3 / N - (0.02 if i < N - 1 else 0), z1, 3.2 * (i + 1) / N, parapet=0, bevel=0.022, step=0.6)
mass(-2.75, -1.82, 13.1, 14.42, 3.2, parapet=0, bevel=0.03)
cut([(a, b - (0.3 if b == 0 else 0)) for a, b in arch_poly(0.86, 1.95, 10)], wall_frame('+x', -1.82, 13.72, 0), 0.75)
F = Frame((-1.88, 0, 0), (0, 0, -1), (0, 1, 0), (1, 0, 0))  # iron handrail
for i in range(0, N + 1, 3): cyl(D['Metal'], WORLD, (-1.9, 3.2 * min(i + 1, N) / N - 0.05, 18.6 - i * 4.3 / N), (-1.9, 3.2 * min(i + 1, N) / N + 0.88, 18.6 - i * 4.3 / N), 0.014, 0.014, DEEP, 6)
tube(D['Metal'], WORLD, [(-1.9, 1.08, 18.65), (-1.9, 4.08, 14.35), (-1.9, 4.08, 13.2), (-2.6, 4.08, 13.15)], 0.02, DEEP, 7); tube(D['Metal'], WORLD, [(-1.9, 0.65, 18.65), (-1.9, 3.65, 14.35), (-1.9, 3.65, 13.2)], 0.012, DEEP, 6)
cyl(D['Metal'], WORLD, (-1.9, 3.2, 13.2), (-1.9, 4.1, 13.2), 0.014, 0.014, DEEP, 6)
for i, k in ((2, 'geranium'), (6, 'geranium'), (10, 'basil')): pot(-2.5, 18.7 - (i + 0.5) * 4.3 / N, 0.5, k, 3.2 * (i + 1) / N, i % 3)
for z in np.arange(14.9, 19, 0.5): box(D['Wood'], WORLD, (-3.65, 3.2 + 2.25, z), (2.2, 0.05, 0.07), WOODG)
for z in (15.0, 18.7): box(D['Wood'], WORLD, (-2.95, 3.2 + 1.1, z), (0.09, 2.2, 0.09), WOODG, 0.01)
box(D['Wood'], WORLD, (-2.95, 3.2 + 2.2, 16.9), (0.09, 0.09, 4.0), WOODG)
pot(-3.0, 16.0, 0.9, 'geranium', 3.2, 1); pot(-3.0, 17.6, 0.8, 'basil', 3.2, 0); anchor('vine', (-2.95, 5.4, 16.9), 1.0)

# ---- church closing the street ----
mass(-4.2, 4.2, 34.6, 42, 6.0, parapet=0.2)
prism_mass([(3.6, 0), (3.6, 5.4), (2.9, 6.2), (1.8, 6.6), (1.3, 7.4), (-1.3, 7.4), (-1.8, 6.6), (-2.9, 6.2), (-3.6, 5.4), (-3.6, 0)][::1], 0, 0.7, Frame((0, 0, 34.75), (-1, 0, 0), (0, 1, 0), (0, 0, -1)), WHITE, 0.05)
prism_mass([(1.35, 7.3), (1.35, 8.9), (0.7, 9.5), (0, 9.8), (-0.7, 9.5), (-1.35, 8.9), (-1.35, 7.3)], 0.1, 0.6, Frame((0, 0, 34.75), (-1, 0, 0), (0, 1, 0), (0, 0, -1)), WHITE, 0.04)
CF = Frame((0, 0, 34.05), (-1, 0, 0), (0, 1, 0), (0, 0, -1))
for a in (-0.68, 0.68): cut([(p + a, q) for p, q in arch_poly(0.8, 1.15, 12)], CF.at(0, 7.65, 0), 1.2, 0.3)
for a in (-0.68, 0.68): lathe(D['Metal'], CF.at(a, 0, -0.35), [(0.02, 8.5), (0.09, 8.46), (0.13, 8.25), (0.21, 8.06), (0.19, 8.06), (0.02, 8.2)], BRASS, 14)
box(D['Stone'], CF, (0, 10.2, -0.35), (0.07, 0.85, 0.07), WHITE, 0.01); box(D['Stone'], CF, (0, 10.33, -0.35), (0.45, 0.07, 0.07), WHITE, 0.01)
door('-z', 34.05, 0, 1.4, 2.7, BLUE, arched=True, trim=GREYW, double=True, depth=0.3)
cut([(math.cos(t) * 0.42, 4.6 + math.sin(t) * 0.42) for t in np.linspace(0, 2 * PI, 25)[:-1]], CF, 0.22); lathe(D['Glow'], Frame(CF(np.array([[0, 4.6, -0.18]]))[0], (1, 0, 0), (0, 0, -1), (0, 1, 0)), [(0.42, 0), (0.41, 0.004)], srgb('#ff9a4a'), 20)
for i in range(4): t = i * PI / 4; box(D['Wood'], CF.at(0, 4.6, -0.15, rz=t), (0, 0, 0), (0.84, 0.035, 0.03), BLUE)
dome((0, 5.9, 38.6), 2.1, drum=1.1)
mass(-2.6, 2.6, 33.5, 34.1, 0.16, parapet=0, bevel=0.03)

# ---- benches and planters built into the walls ----
def bench(x1, x2, z1, z2, h=0.44): mass(x1, x2, z1, z2, h, parapet=0, bevel=0.05, step=0.7)
bench(-6.6, -6.05, -1.7, 1.4); bench(2.25, 2.8, 11.0, 12.9); bench(-2.8, -2.28, 32.0, 34.0); bench(2.28, 2.8, -9.6, -8.0)
bench(7.3, 7.85, -4.6, -3.4)
lathe_mass((-4.5, 0, -5.2), [(1.08, -0.2), (1.02, 0.5), (0.98, 0.58), (0.74, 0.58), (0.7, 0.42)], WHITE, 36); lathe(D['Ceramic'], WORLD, [(0.72, 0.42), (0.02, 0.5)], SOIL, 20, (-4.5, 0, -5.2), close_bottom=False); anchor('olive', (-4.5, 0.44, -5.2), 1.0)
# well head with a pulley frame
lathe_mass((1.7, 0, -6.2), [(0.62, -0.1), (0.6, 0.72), (0.64, 0.74), (0.64, 0.86), (0.44, 0.86), (0.42, 0.3)], WHITE, 30); lathe(D['Glass'], WORLD, [(0.43, 0.42), (0.01, 0.42)], (1, 1, 1), 16, (1.7, 0, -6.2), close_bottom=False)
for a in (-1, 1): box(D['Wood'], WORLD, (1.7 + a * 0.52, 1.35, -6.2), (0.08, 1.15, 0.08), WOODD, 0.012)
cyl(D['Wood'], WORLD, (1.1, 1.85, -6.2), (2.3, 1.85, -6.2), 0.05, 0.05, WOODD, 10); lathe(D['Metal'], Frame((1.7, 1.72, -6.2), (0, 0, 1), (1, 0, 0), (0, 1, 0)), [(0.09, -0.03), (0.06, 0), (0.09, 0.03)], IRON, 14)
cyl(D['Cloth'], WORLD, (1.7, 1.75, -6.12), (1.72, 1.12, -6.05), 0.012, 0.012, srgb('#cbb58a'), 5)
lathe(D['Metal'], WORLD, [(0.11, 0.87), (0.15, 1.1), (0.16, 1.1), (0.14, 1.09), (0.105, 0.89)], srgb('#8b9298'), 16, (1.72, 0, -6.02), close_top=False)

# ---- parapets ----
for a in [(-12.1, -11.15, -19.9, -19.5, 0.86), (-7.45, 2.8, -19.9, -19.5, 0.86), (13.1, 13.5, -8.3, 2.6, 0.86), (7.3, 13.5, -8.4, -8.0, 0.86)]:
    mass(*a, parapet=0, y0=-3.0 if a[0] > 5 else -0.5, bevel=0.07, step=0.7)
mass(7.4, 13.5, -8.35, -7.6, -0.1, y0=-3.2, parapet=0)
bench(12.62, 13.2, -5.4, -3.2); bench(-1.6, 1.4, -19.6, -19.02)

# ---- lower church below the terrace, blue dome against the sea ----
mass(8.0, 12.8, -18.6, -10.9, 0.15, y0=-3.4, parapet=0.18); dome((10.3, 0.1, -14.4), 1.75, drum=0.75)
prism_mass(arch_poly(2.6, 1.15, 14, 0.75), -1.6, 1.6, Frame((10.3, 0.0, -17.2)), WHITE, 0.04)
prism_mass([(-0.75, 0), (0.75, 0), (0.75, 1.5), (0.4, 1.95), (0, 2.1), (-0.4, 1.95), (-0.75, 1.5)], -0.2, 0.2, Frame((8.9, 0.0, -11.2)), WHITE, 0.04)
cut(arch_poly(0.62, 1.05, 10), Frame((8.9, 0.42, -11.0)), 0.8, 0.3); lathe(D['Metal'], WORLD, [(0.02, 1.18), (0.07, 1.14), (0.1, 0.98), (0.16, 0.84), (0.14, 0.84), (0.02, 0.92)], BRASS, 14, (8.9, 0.08, -11.2))

# ================= taverna terrace =================
W_ = D['Wood']
PX = (7.75, 10.35, 12.95); PZ0, PZ1 = -0.75, 2.35
for x in PX: box(W_, WORLD, (x, 1.25, PZ0), (0.11, 2.5, 0.11), WOODG, 0.014)
box(W_, WORLD, (10.35, 2.52, PZ0), (5.7, 0.12, 0.1), WOODG, 0.012); box(W_, WORLD, (10.35, 2.62, PZ1), (5.7, 0.12, 0.08), WOODG, 0.012)
for i in range(12): box(W_, WORLD.at(7.75 + i * 5.2 / 11, 2.66, 0.65, rx=0.03), (0, 0, 0), (0.06, 0.09, 3.7), WOODG, 0.008)
for i in range(74):   # reed cover, thinned toward the sea so light falls through
    z = -0.95 + i * 0.045 + rnd.uniform(-0.01, 0.01)
    if rnd.random() < 0.12 + 0.4 * (i < 26): continue
    tube(D['Thatch'], WORLD, [(7.6 + rnd.uniform(-.1, .1), 2.735 + 0.014 * (i % 2), z), (10.3, 2.725 + 0.014 * (i % 2), z + rnd.uniform(-.02, .02)), (13.1 + rnd.uniform(-.1, .1), 2.735, z)], 0.014, srgb('#b99a63'), 5)
anchor('pergola', (10.35, 2.72, 0.6), 1.0)

def chair(x, z, ry, tint=BLUE):
    F = Frame((x, 0, z)).at(0, 0, 0, ry=ry); B = D['Wood']; s = 0.2
    for a in (-1, 1):
        box(B, F, (a * s, 0.225, s), (0.038, 0.45, 0.038), tint, 0.007); tube(B, F, [(a * s, 0, -s), (a * s, 0.46, -s), (a * s * 0.98, 0.94, -s - 0.085)], 0.021, tint, 6)
        for b in (0.14, 0.26): box(B, F, (a * s, b, 0), (0.022, 0.022, 2 * s), tint)
        box(B, F, (a * s, 0.44, 0), (0.035, 0.035, 2 * s), tint)
    for b in (0.18, 0.32): box(B, F, (0, b, s), (2 * s, 0.022, 0.022), tint)
    box(B, F, (0, 0.44, s), (2 * s, 0.035, 0.035), tint)
    for b, c in ((0.6, 0.028), (0.73, 0.05), (0.87, 0.075)): box(B, F, (0, b, -s - c), (2 * s, 0.065, 0.02), tint, 0.006)
    sheet(D['Thatch'], F, lambda p, q: ((p - .5) * 0.39, 0.462 - 0.018 * math.sin(p * PI) * math.sin(q * PI), (q - .5) * 0.39), 6, 6, srgb('#cdb37c'), 0.39, 0.39, flip=True)
    box(D['Thatch'], F, (0, 0.422, 0), (0.37, 0.02, 0.37), srgb('#b79a62'))

def table(x, z, ry=0, cloth=True, r=0.37):
    F = Frame((x, 0, z)).at(0, 0, 0, ry=ry)
    for a in (-1, 1):
        for c in (-1, 1): box(D['Wood'], F, (a * 0.3, 0.36, c * 0.3), (0.05, 0.72, 0.05), WHITE, 0.008)
    box(D['Wood'], F, (0, 0.725, 0), (0.76, 0.035, 0.76), WHITE, 0.008)
    if cloth:
        def f(p, q):
            a, c = (p - .5) * 2, (q - .5) * 2; m = max(abs(a), abs(c)); e = 0.72
            if m <= e: return (a / e * 0.39, 0.75, c / e * 0.39)
            d = (m - e) / (1 - e); k = 0.4 + 0.03 * d + 0.018 * d * math.sin((a - c) * 14)
            aa, cc = max(-1, min(1, a / e)), max(-1, min(1, c / e))
            return (aa * k, 0.75 - 0.2 * d, cc * k)
        sheet(D['Check'], F, f, 20, 20, (1, 1, 1), 1.0, 1.0, flip=True)
    G = srgb('#dfe9e6')
    lathe(D['Glass'], F, [(0.036, 0.755), (0.04, 0.9), (0.016, 0.97), (0.017, 1.02)], (0.5, 0.9, 0.7), 12, (0.1, 0, -0.08))
    for a, c in ((-0.17, 0.05), (0.02, 0.2)): lathe(D['Glass'], F, [(0.02, 0.755), (0.028, 0.86)], (1, 1, 1), 10, (a, 0, c), close_top=False)
    for a, c, k in ((-0.2, -0.2, 0), (0.22, 0.12, 1)):
        lathe(D['Ceramic'], F, [(0.05, 0.756), (0.1, 0.77), (0.105, 0.775), (0.06, 0.764), (0.005, 0.763)], srgb('#f2f0ea') if k else srgb('#5b8fc0'), 18, (a, 0, c), close_top=False)
        for j in range(6): t = j * 1.05; ball(D['Ceramic'], F, (a + math.cos(t) * 0.035, 0.782, c + math.sin(t) * 0.035), 0.013, srgb('#4c5a2a') if k else srgb('#e8e2d0'), 7, 5, (1.3, 1, 1))
    lathe(D['Ceramic'], F, [(0.035, 0.756), (0.045, 0.8), (0.04, 0.81)], TERRA, 10, (-0.02, 0, -0.02), close_top=True); lathe(D['Glow'], F, [(0.006, 0.81), (0.011, 0.825), (0.001, 0.86)], srgb('#ffcf80'), 7, (-0.02, 0, -0.02))
    lamps.append((F(np.array([[0, 0.95, 0]]))[0], 0.7))
for x, z, ry in ((8.75, 0.35, 0.1), (10.75, 0.6, -0.06), (12.2, -0.15, 0.2), (11.0, -5.6, 0.5)): table(x, z, ry)
for x, z, ry in ((8.05, 0.4, PI / 2 + .1), (9.45, 0.25, -PI / 2 + .15), (8.8, 1.1, PI + .1), (10.05, 0.7, PI / 2 - .1), (11.45, 0.55, -PI / 2 - .2), (10.7, 1.3, PI - .15), (12.15, 0.62, PI + .2), (12.25, -0.9, 0.15), (10.35, -5.3, PI / 2 + .5), (11.65, -5.95, -PI / 2 + .4)): chair(x, z, ry + 0, BLUE if (x * 7) % 3 > 1 else TEAL)
# octopus drying on a line, the taverna's calling card
tube(D['Metal'], WORLD, [(7.75, 2.0, PZ0), (9.05, 1.95, PZ0), (10.35, 2.0, PZ0)], 0.006, IRON, 5)
for x in (8.5, 9.1, 9.65):
    c = srgb('#a8584e'); F = Frame((x, 1.95, PZ0)); lathe(D['Ceramic'], F, [(0.01, -0.02), (0.05, -0.05), (0.065, -0.12), (0.05, -0.19), (0.03, -0.22)][::-1], c, 10)
    for j in range(8):
        a = j * PI / 4 + x; L = rnd.uniform(0.38, 0.55)
        tube(D['Ceramic'], F, [(math.cos(a) * 0.03, -0.2, math.sin(a) * 0.03), (math.cos(a) * 0.07, -0.2 - L * .4, math.sin(a) * 0.07), (math.cos(a) * 0.05, -0.2 - L * .8, math.sin(a) * 0.05), (math.cos(a + .6) * 0.08, -0.2 - L, math.sin(a + .6) * 0.08)], [0.016, 0.012, 0.007, 0.003], c, 6)
# signs, menu easel, barrel, crates
F = wall_frame('-z', 2.5, 10.35, 3.15); box(W_, F, (0, 0.25, 0.03), (2.5, 0.56, 0.05), WOODD, 0.012); quad(D['SignTaverna'], F, [(-1.2, 0.02, 0.058), (1.2, 0.02, 0.058), (1.2, 0.48, 0.058), (-1.2, 0.48, 0.058)], (1, 1, 1))
F = Frame((7.95, 0, -1.55)).at(0, 0, 0, ry=2.5)
for s_ in (-1, 1):
    G = F.at(0, 0, s_ * 0.16, rx=-s_ * 0.17); box(W_, G, (0, 0.5, 0), (0.6, 1.0, 0.03), WOODD, 0.008)
    quad(D['SignMenu'], G, [(-s_ * 0.26, 0.12, s_ * 0.018), (s_ * 0.26, 0.12, s_ * 0.018), (s_ * 0.26, 0.95, s_ * 0.018), (-s_ * 0.26, 0.95, s_ * 0.018)], (1, 1, 1))
def barrel(x, z, s=1.0, y=0):
    lathe(W_, WORLD, [(0.24 * s, 0), (0.29 * s, 0.2 * s), (0.31 * s, 0.4 * s), (0.29 * s, 0.6 * s), (0.24 * s, 0.8 * s), (0.22 * s, 0.8 * s), (0.22 * s, 0.77 * s)], WOOD, 20, (x, y, z))
    for h in (0.08, 0.26, 0.54, 0.72): r = 0.245 + 0.066 * math.sin(h / 0.8 * PI) ; lathe(D['Metal'], WORLD, [(r * s, (h - .02) * s), ((r + .008) * s, h * s), (r * s, (h + .02) * s)], IRON, 20, (x, y, z), False, False)
def crate(x, y, z, ry, fruit=None, s=(0.5, 0.26, 0.34)):
    F = Frame((x, y, z)).at(0, 0, 0, ry=ry); a, b, c = s
    for k in range(3):
        h = 0.05 + k * (b - 0.06) / 2.3
        for q in (-1, 1): box(W_, F, (0, h, q * c / 2), (a, 0.065, 0.014), WOOD); box(W_, F, (q * a / 2, h, 0), (0.014, 0.065, c), WOOD)
    for p in (-1, 1):
        for q in (-1, 1): box(W_, F, (p * (a / 2 - .02), b / 2, q * (c / 2 - .02)), (0.03, b, 0.03), WOODD)
    box(W_, F, (0, 0.02, 0), (a, 0.02, c), WOOD)
    if fruit:
        for i in range(5):
            for j in range(4):
                if rnd.random() < 0.9: ball(D['Ceramic'], F, ((i - 2) * a / 5.4 + rnd.uniform(-.01, .01), b - 0.03 + rnd.uniform(-.012, .025), (j - 1.5) * c / 4.6), 0.042 * rnd.uniform(.9, 1.1), fruit, 10, 7)
barrel(12.85, 1.95); crate(12.75, 0.8, 1.95, 0.2, srgb('#e8c02e')); crate(9.55, 0, 2.2, 0.05, srgb('#e27d1c')); crate(9.55, 0.27, 2.2, -0.1, srgb('#e8c02e'))
# string lights
def strand(p, q, sag, n, tint=srgb('#ffcf8a'), pw=0.9):
    P = [np.array(p) * (1 - t) + np.array(q) * t - np.array([0, math.sin(t * PI) * sag, 0]) for t in np.linspace(0, 1, n * 2 + 1)]
    tube(D['Metal'], WORLD, P, 0.007, IRON, 4)
    for i in range(1, n * 2, 2):
        c = P[i]; cyl(D['Metal'], WORLD, c, c - np.array([0, 0.06, 0]), 0.014, 0.017, IRON, 6); lathe(D['Glow'], WORLD, [(0.012, -0.055), (0.03, -0.09), (0.033, -0.115), (0.02, -0.145), (0.003, -0.152)][::-1], tint, 8, tuple(c))
        if i % 4 == 1: lamps.append((c - np.array([0, 0.2, 0]), pw * 2))
strand((7.5, 2.45, -0.9), (13.2, 2.45, -0.9), 0.16, 11); strand((-6.5, 4.6, 1.2), (2.7, 4.7, -4.4), 0.8, 13); strand((-6.5, 4.9, -4.2), (2.7, 4.5, 0.4), 0.85, 13)
strand((-2.7, 4.6, 13.2), (2.7, 4.7, 11.8), 0.5, 7)

# ================= street props =================
lantern('+x', -2.7, 8.2, 2.35); lantern('-x', 2.7, 17.3, 2.45); lantern('+x', -2.7, 24.4, 2.4); lantern('-x', 2.7, 28.9, 2.4); lantern('+x', -6.5, -1.95, 2.6, 10); lantern('-x', 2.7, -7.9, 2.4); lantern('+x', -2.7, -16.7, 2.3); lantern('+x', -7.0, 5.3, 2.4); lantern('-z', -0.8, 4.2, 2.4); lantern('+x', -11.2, -11.7, 2.4); lantern('-x', -7.4, -16.7, 2.4); lantern('-z', 34.05, -1.45, 2.6); lantern('-z', 34.05, 1.45, 2.6); lantern('-z', 2.5, 9.4, 2.35, 7); lantern('+x', -6.5, -5.2, 2.6)
lantern_body(Frame((0, 2.72, 3.05)), 12); cyl(D['Metal'], WORLD, (0, 3.1, 3.05), (0, 3.3, 3.05), 0.006, 0.006, IRON, 5)
for x, z, s, k, st in [(-2.35, 7.95, .95, 'geranium', 1), (-2.4, 10.35, 1.0, 'lemon', 2), (-2.4, 12.5, .8, 'lavender', 0), (2.4, 9.0, 1.0, 'geranium', 0), (2.42, 15.2, 1.05, 'lemon', 2), (2.42, 17.15, .8, 'geranium', 1), (2.42, 21.1, .95, 'agave', 2), (-2.4, 21.6, .9, 'geranium', 0), (-2.42, 24.2, .75, 'lavender', 1), (-2.42, 25.8, 1.0, 'geranium', 1), (2.42, 24.6, .9, 'lavender', 0), (2.42, 26.6, 1.05, 'lemon', 2), (-2.4, 30.1, .85, 'geranium', 0), (2.4, 31.8, .9, 'agave', 2), (-1.75, 33.75, .95, 'lemon', 2), (1.75, 33.75, .95, 'lemon', 2),
                       (-6.1, -2.2, .8, 'geranium', 1), (-6.15, -4.1, .9, 'lavender', 0), (-3.1, 1.15, 1.0, 'geranium', 2), (-5.95, 1.15, .8, 'basil', 0), (2.4, -13.6, .9, 'geranium', 1), (2.4, -11.6, .85, 'lavender', 0), (-2.4, -15.6, .9, 'agave', 2), (-6.75, 7.4, .9, 'geranium', 1), (-6.75, 5.1, .8, 'lavender', 0),
                       (7.8, -7.55, 1.0, 'agave', 2), (9.0, -7.6, .8, 'lavender', 0), (12.7, -7.55, 1.05, 'lemon', 2), (7.75, -2.95, .9, 'geranium', 1), (7.75, 2.1, .8, 'basil', 0), (12.8, -1.9, .8, 'geranium', 0), (-10.8, -9.1, .9, 'geranium', 1), (-7.8, -13.0, .9, 'lemon', 2), (-10.85, -15.6, .85, 'lavender', 0), (-10.85, -19.0, 1.0, 'agave', 2)]: pot(x, z, s, k, 0, st, TERRA if rnd.random() < .7 else (WHITE if rnd.random() < .5 else TERRAD))
amphora(-2.32, 5.25, 1.15); amphora(-2.42, 13.55, .8, 0, .1); amphora(6.9, -1.15, 1.1); amphora(-3.05, -7.1, 1.2); amphora(2.35, 1.75, .95); amphora(-7.85, -19.0, 1.0)
barrel(2.35, 5.3, .95); crate(2.3, 0, 4.55, 1.5, srgb('#e27d1c')); crate(-6.32, 0.44, -1.3, 1.6, srgb('#e8c02e'))
# cloth: laundry lines are animated at runtime; anchors only
anchor('laundry', (0, 4.35, 14.3), 1); anchor('laundry', (0, 4.5, 20.0), 1); anchor('laundry', (0, 4.15, -11.3), 1)
for z, y in ((14.3, 4.35), (20.0, 4.5), (-11.3, 4.15)): tube(D['Metal'], WORLD, [(-2.75, y + .12, z), (-1.3, y - .02, z), (0, y - .06, z), (1.3, y - .02, z), (2.75, y + .1, z)], 0.006, IRON, 4)
for z1, z2 in ((8, 12.9), (19.2, 28)): tube(D['Metal'], WORLD, [(-2.67, 3.3 + .1 * math.sin(z), z) for z in np.linspace(z1, z2, 9)], 0.009, IRON, 4)
for z1, z2 in ((6, 12), (18, 29)): tube(D['Metal'], WORLD, [(2.67, 3.05 + .08 * math.sin(z * 1.3), z) for z in np.linspace(z1, z2, 9)], 0.009, IRON, 4)

# ================= stairs to the cove =================
Y0, Y1, ZT, ZB, NS = 0.0, -7.42, -20.0, -30.4, 36
for i in range(NS):
    z1 = ZT - i * (ZT - ZB) / NS; top = Y0 + (Y1 - Y0) * (i + 1) / NS; mass(-11.3, -7.3, z1 - (ZT - ZB) / NS - 0.03, z1 + 0.05, top, y0=top - 0.9, parapet=0, bevel=0.02, step=1.4, skipx=True)
mass(-11.3, -7.3, -20.1, -19.3, 0.0, y0=-1.4, parapet=0, bevel=0.03, box_hide=False)
for x1, x2 in ((-11.65, -11.2), (-7.4, -6.95)):   # sloping parapets follow the flight so the sea stays in view
    zs = np.linspace(-19.75, -30.7, 9); tp = [Y0 + (Y1 - Y0) * min(1, max(0, (ZT - z) / (ZT - ZB))) + 0.92 for z in zs]
    prism_mass([(-z, t) for z, t in zip(zs, tp)] + [(30.7, -9.0), (19.75, -9.0)], x1, x2, Frame((0, 0, 0), (0, 0, -1), (0, 1, 0), (1, 0, 0)), WHITE, 0.06)
pot(-10.9, -31.3, 1.0, 'agave', -7.5, 2)

# ================= rock, sand, islet =================
ROCK, SAND, PAVE = [], [], []
def rock_sheet(path, off, ybot=-10.2, name='cliff', res=0.42, rough=1.0):
    P = np.array(path, float); seg = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P[:, [0, 1]], axis=0), axis=1))]
    s = np.arange(0, seg[-1], res); Q = np.stack([np.interp(s, seg, P[:, k]) for k in range(3)], 1)
    k = np.ones(5) / 5; 
    for c in (0, 1): Q[2:-2, c] = np.convolve(Q[:, c], k, 'valid')
    T = np.gradient(Q[:, :2], axis=0); T /= np.linalg.norm(T, axis=1)[:, None]; O = np.stack([T[:, 1], -T[:, 0]], 1)
    nt = 26; V = []
    for j in range(nt + 1):
        t = j / nt; y = Q[:, 2] * (1 - t) + ybot * t; depth = np.clip((Q[:, 2] - y), 0, 99)
        o = off * (t ** 0.8) * np.clip((Q[:, 2] - ybot) / 9, .15, 1)
        p = np.stack([Q[:, 0] + O[:, 0] * o, y, Q[:, 1] + O[:, 1] * o], 1)
        big = fbm(p * [.22, .3, .22], 3) * 1.3 + fbm(p * [.6, .9, .6] + 9, 4, ridged=True) * 0.75
        big -= np.abs(vnoise(np.stack([p[:, 0] * .75 + p[:, 2] * .75, y * .12, p[:, 2] * .1], 1))) * .9 - .4   # vertical fractures
        strata = np.sin(y * 3.1 + fbm(p * .3, 2) * 3) * 0.14 + (np.floor(y * .9 + fbm(p * .25 + 4, 2) * 1.6) % 2) * 0.22
        e = np.clip(depth / 1.4, 0, 1) * rough * np.clip((Q[:, 2] - ybot) / 6, .25, 1)
        d = (big + strata) * e; p[:, 0] += O[:, 0] * d; p[:, 2] += O[:, 1] * d; p[:, 1] += fbm(p * .8 + 3, 2) * .25 * e; V.append(p)
    n = len(s); V = np.concatenate(V); F_ = [[j * n + i, j * n + i + 1, (j + 1) * n + i + 1, (j + 1) * n + i] for j in range(nt) for i in range(n - 1)]
    ROCK.append((V, F_))
rock_sheet([(-46, -9, .1), (-41, -14.6, .1), (-34, -17.2, .1), (-28, -18.4, .1), (-20, -20.3, .05), (-12.2, -20.4, .0), (-11.95, -21.5, -.9), (-11.95, -25, -3.4), (-11.9, -29, -6.3), (-11.8, -31, -7.6)], 2.0)
rock_sheet([(-6.75, -31, -7.6), (-6.7, -29, -6.3), (-6.65, -25, -3.4), (-6.65, -21.5, -.9), (-6.3, -20.2, .0), (0, -20.1, .0), (6.6, -20.2, .0), (7.6, -20.4, -2.5), (14.0, -20.0, -2.6), (15.2, -18.4, -2.6), (15.0, -9.6, -2.6), (14.4, -7.6, -.3), (13.9, 0, -.05), (14.2, 14, .0), (15.2, 30, .0), (15, 46, .0)], 1.7)
def patch(x1, x2, z1, z2, y, step, dst, fn=None):
    nx, nz = max(2, int((x2 - x1) / step) + 1), max(2, int((z2 - z1) / step) + 1); X, Z = np.meshgrid(np.linspace(x1, x2, nx), np.linspace(z1, z2, nz)); p = np.stack([X.ravel(), np.full(X.size, float(y)), Z.ravel()], 1)
    p[:, 1] += fn(p) if fn else 0; dst.append((p, [[j * nx + i, (j + 1) * nx + i, (j + 1) * nx + i + 1, j * nx + i + 1] for j in range(nz - 1) for i in range(nx - 1)]))
patch(7.4, 15.3, -20.6, -8.2, -2.55, .7, ROCK, lambda p: fbm(p * .5, 3) * .18); patch(-46, -11.6, -21, 6, -.05, 1.8, ROCK, lambda p: fbm(p * .2, 3) * .3 - .15); patch(6.8, 15.4, 5, 46, -.1, 2.5, ROCK)
def boulder(x, y, z, r, scale=(1, 1, 1), sub=3, seed=0.0, amp=.42):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1); v = np.array([q.co[:] for q in bm.verts]); f = [[q.index for q in g.verts][::1] for g in bm.faces]; bm.free()
    v = v[:, [0, 2, 1]]; f = [g[::-1] for g in f]; q = v + seed * 7.7
    v = v * (1 + amp * .8 * fbm(q * .9, 2))[:, None]; g = np.random.default_rng(int(seed * 10))
    for k in range(18):   # shear facets off a lumpy sphere, then roughen: reads as fractured rock
        n = g.normal(size=3); n /= np.linalg.norm(n); over = np.maximum(v @ n - g.uniform(.62, .95), 0); v -= n * (over * .93)[:, None]
    v *= (1.12 + amp * .16 * fbm(q * 2.6 + 5, 4, ridged=True) + amp * .1 * fbm(q * 6.5, 2))[:, None]
    ROCK.append((v * np.array(scale) * r + np.array([x, y, z]), f))
for i, (x, z, r, sc) in enumerate([(-28.6, -26, 2.6, (1, 1, 1.1)), (-30.4, -30.5, 3.0, (1.1, .9, 1)), (-29, -35, 2.3, (1, .8, 1.2)), (-30.5, -39.5, 2.2, (1.1, .7, 1)), (-26.6, -23, 1.8, (1, 1, 1)), (4.6, -23.4, 2.0, (1, 1.1, 1)), (5.4, -27.8, 2.6, (1, 1, 1.1)), (5.0, -32.6, 2.2, (1, .8, 1)), (6.2, -37, 2.0, (1.1, .7, 1)), (3.6, -39.8, 1.2, (1, .6, 1)),
                                   (-14.6, -22.2, 1.1, (1, .8, 1)), (-5.2, -22.4, 1.3, (1, .9, 1)), (-1, -22.3, .9, (1, .8, 1)), (-20, -22.4, 1.0, (1.2, .8, 1)), (16.5, -14, 1.7, (1, .8, 1)), (17, -5, 1.5, (1, .7, 1.2)), (16.2, 3, 1.3, (1, .8, 1)), (18.4, -20.6, 1.4, (1, .7, 1)), (9, -24.0, 1.5, (1.2, .7, 1)), (-34, -44, 1.5, (1, .6, 1))]): boulder(x, -8.0 + r * sc[1] * .32 if abs(x) > 3 or z > -23 else -7.4, z, r, sc, 4 if r > 1.7 else 3, i + 1.0)
for i, (x, z, r) in enumerate([(-15.4, -36.0, .5), (-19.8, -27.0, .42), (.6, -31, .55), (-5.7, -34.4, .34), (-24.6, -29.4, .5), (-13.0, -30.4, .3), (1.2, -34.6, .36), (-22.6, -37.6, .4)]): boulder(x, -7.62 + r * .2 + (-.25 if z < -34 else 0), z, r, (1.2, .75, 1), 3, 40.0 + i)
# windmill islet
IX, IZ = 27.0, -19.2
for i, (dx, dy, dz, r, sc) in enumerate([(0, -5.6, 0, 4.9, (1.15, .95, 1.05)), (-4.2, -7.2, 2.0, 2.9, (1, .8, 1)), (4.2, -7.3, 1.4, 3.0, (1, .75, 1.1)), (2.6, -7.2, -3.8, 2.8, (1, .8, 1)), (-3.6, -7.4, -3.2, 2.6, (1.1, .75, 1)), (-7.6, -8.1, -.8, 1.4, (1, .7, 1)), (7.4, -8.1, -2, 1.6, (1.2, .6, 1)), (.8, -7.8, 5.0, 2.0, (1.3, .6, 1))]): boulder(IX + dx, dy, IZ + dz, r, sc, 5 if r > 4 else 4, 60.0 + i, .3)
lathe_mass((IX, 0, IZ), [(3.5, -3.6), (3.35, -1.35), (3.25, -1.25), (0.5, -1.22)], WHITE, 40)
lathe_mass((IX, 0, IZ), [(2.25, -1.4), (2.2, -.6), (2.0, 2.2), (1.84, 4.1), (1.9, 4.16), (1.9, 4.3), (1.7, 4.34)], WHITE, 40)
nrm = np.array([-.5, 0, .866]); WF = Frame((IX, 0, IZ), np.cross((0, 1, 0), nrm), (0, 1, 0), nrm)
cap = [(2.12, 4.22), (2.1, 4.34), (1.72, 4.72), (1.3, 5.14), (.8, 5.6), (.3, 6.0), (.05, 6.12)]
lathe(D['Thatch'], WORLD, cap, srgb('#a08a60'), 40, (IX, 0, IZ), wob=.012)
for i in range(120): a = i / 120 * 2 * PI; tube(D['Thatch'], WORLD, [(IX + math.cos(a) * 1.7, 4.78, IZ + math.sin(a) * 1.7), (IX + math.cos(a + rnd.uniform(-.02, .02)) * 2.2, 4.26 - rnd.random() * .16, IZ + math.sin(a) * 2.2)], [.03, .012], srgb('#8d7850'), 4)
G = WF.at(0, -1.25, 2.17)
box(D['Wood'], G, (0, .98, .02), (.95, 1.95, .1), BLUE, .01); box(D['Stone'], G, (0, 2.03, .03), (1.25, .16, .16), MARBLE, .015); box(D['Stone'], G, (0, .02, .2), (1.4, .1, .6), MARBLE, .02)
for y, r, a in ((1.7, 2.02, .0), (3.0, 1.93, .75), (3.0, 1.93, -.75)):
    n2 = rot(0, 0, 0); d = WF.m.T @ np.array([math.sin(a), 0, math.cos(a)]); H_ = Frame(np.array([IX, y, IZ]) + d * r, np.cross((0, 1, 0), d), (0, 1, 0), d); box(D['Wood'], H_, (0, 0, .02), (.56, .7, .08), BLUE, .01); quad(D['Glow'] if a == 0 else D['Glass'], H_, [(-.2, -.27, .064), (.2, -.27, .064), (.2, .27, .064), (-.2, .27, .064)], srgb('#ffb35c')); box(D['Wood'], H_, (0, 0, .07), (.03, .56, .02), BLUE); box(D['Wood'], H_, (0, 0, .07), (.42, .03, .02), BLUE)
HUB = WF(np.array([[0, 4.55, 2.35]]))[0]; cyl(D['Wood'], WF, (0, 4.55, .5), (0, 4.55, 2.3), .12, .1, WOODD, 10)
SB, SC = SAILS['Wood'], SAILS['Cloth']; cyl(SB, WORLD, (0, 0, -.1), (0, 0, 1.0), .11, .05, WOODD, 10); NSP, R = 10, 3.5
for i in range(NSP):
    a = i / NSP * 2 * PI; c, s_ = math.cos(a), math.sin(a); a2 = (i + 1) / NSP * 2 * PI; tip = np.array([c * R, s_ * R, 0]); tip2 = np.array([math.cos(a2) * R, math.sin(a2) * R, 0])
    cyl(SB, WORLD, (0, 0, 0), tip, .045, .025, WOODD, 6); cyl(SC, WORLD, tip, tip2, .009, .009, srgb('#c9b58c'), 4); cyl(SC, WORLD, tip, (0, 0, .95), .007, .007, srgb('#c9b58c'), 4)
    A, B_, C_ = np.array([c, s_, 0]) * .55, tip * .97, tip * .35 + tip2 * .55
    sheet(SC, WORLD, lambda p, q, A=A, B_=B_, C_=C_: (A * (1 - p) + B_ * p) * (1 - q) + (A * (1 - p) * .55 + C_ * (1 - (1 - p) * .55)) * q + np.array([0, 0, .28 * math.sin(q * PI * .8) * math.sin(p * PI * .9)]), 8, 6, srgb('#f3ead6'))

# paving (one continuous surface)
und = lambda p: fbm(p * [.35, 0, .35], 2) * .022 - .008
for r in ((-2.95, 2.95, -20, 34.8), (-6.8, -2.95, -7.8, 1.8), (-7.3, -2.95, 4.5, 8.1), (-11.5, -2.95, -12.8, -8.2), (-11.5, -7.1, -20, -12.8), (2.95, 7.7, -3.5, -.5), (7.7, 13.4, -8.2, 2.8)): patch(*r, 0, .5, PAVE, und)
# sand: same profile as beachHeight() in useCycladesScene.js
def beach_h(x, z):
    d = (-37.6 + 1.2 * np.sin(x * .21 + 1)) - z; y = np.where(d < 0, SEA_Y + .8 * (1 - np.exp(np.minimum(d, 0) * .16)), SEA_Y - (.12 * d + .01 * d * d)); y = np.maximum(y, -14)
    st = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1)); e = np.maximum(st(3, 9, x), st(-28, -34, x)); return y * (1 - e) - 13 * e
patch(-36, 10, -58, -20, 0, .5, SAND, lambda p: beach_h(p[:, 0], p[:, 2]) + (fbm(p * [.7, 0, .7], 3) * .05 + fbm(p * [2.6, 0, 2.6] + 3, 2) * .016) * (p[:, 2] > -40))

# ---- cove props ----
def boat(x, y, z, ry, roll, L=3.9, W=1.35, Hh=.62, c1=srgb('#2a6fb0'), c2=srgb('#f0ece0'), c3=srgb('#b5432e')):
    F = Frame((x, y, z)); F.m = rot(roll, ry, .03) @ F.m; B = D['Wood']
    def hull(u, v, off=0.0):  # u 0..1 stern->bow, v 0..1 keel->gunwale
        t = u * 2 - 1; w = (1 - abs(t) ** 2.6 * (.55 if t < 0 else 1)) * W / 2; sheer = Hh * (1 + .28 * t * t + .12 * max(t, 0)); kz = .05 * t * t * 3 + (max(t, 0) ** 3) * .3
        a = v * PI / 2 * .96; return (t * L / 2 + (max(t, 0) ** 2) * .12 * v, kz + (sheer - kz) * (1 - math.cos(a)) ** .85 , (math.sin(a) ** .75) * (w - off) )
    strakes = 7
    for sd in (-1, 1):
        for k in range(strakes):
            v0, v1 = k / strakes, (k + 1) / strakes; tint = c3 if k < 2 else (c2 if k < 5 else c1)
            def fn(p, q, sd=sd, v0=v0, v1=v1): a = hull(p, v0 + (v1 - v0) * q); return (a[0], a[1], sd * (a[2] + .012 * (1 - q)))
            sheet(B, F, fn, 22, 2, tint, L, .15, flip=sd < 0)
            def fi(p, q, sd=sd, v0=v0, v1=v1): a = hull(p, v0 + (v1 - v0) * q, .03); return (a[0], a[1] + .02, sd * a[2])
            sheet(B, F, fi, 16, 1, srgb('#c9b48c'), L, .15, flip=sd > 0)
        tube(B, F, [tuple(np.array(hull(p, 1)) * [1, 1, sd] + [0, .01, 0]) for p in np.linspace(0, 1, 20)], .032, c1, 6)
        for p in np.linspace(.1, .88, 9): tube(B, F, [tuple(np.array(hull(p, v, .04)) * [1, 1, sd] + [0, .02, 0]) for v in np.linspace(.05, .98, 7)], .017, WOOD, 5)
    for p in (.3, .52, .74): a = hull(p, .8, .02); box(B, F, (a[0], a[1], 0), (.24, .035, a[2] * 2), WOOD, .008)
    a = hull(0, 1); sheet(B, F, lambda p, q: (-L / 2 + .005, hull(0, 1)[1] * p + .1 * (1 - p), (q * 2 - 1) * hull(0, max(p, .05))[2]), 6, 6, c1, flip=True)
    for s_ in (-1, 1): tube(B, F, [(-1.2, .62, s_ * .22), (.9, .58, s_ * .3)], .02, WOOD, 6); box(B, F.at(1.25, .575, s_ * .32), (0, 0, 0), (.7, .014, .13), WOOD, .005)
boat(-9.2, -7.72, -35.4, .75, .13); boat(-25.0, -7.62, -34.4, -1.0, -.1, 3.4, 1.2, .56, srgb('#2b8a8f'), srgb('#f0ece0'), srgb('#d9a23c'))
def umbrella(x, z, tilt=.04):
    y = float(beach_h(np.array([x]), np.array([z]))[0]); F = Frame((x, y, z)).at(0, 0, 0, rz=tilt); cyl(D['Wood'], F, (0, -.2, 0), (0, 2.45, 0), .045, .035, WOODG, 8)
    for k, (r, h, h2) in enumerate(((1.5, 1.92, 2.38), (1.05, 2.16, 2.52), (.6, 2.36, 2.64))):
        lathe(D['Thatch'], F, [(r, h), (r * .55, (h + h2) / 2 + .05), (.04, h2)], srgb('#b7985f'), 26, wob=.02, close_bottom=False, close_top=False)
        for i in range(int(70 * r)): a = i / int(70 * r) * 2 * PI; rr = r * rnd.uniform(1.0, 1.09); tube(D['Thatch'], F, [(math.cos(a) * r * .8, h + (h2 - h) * .22, math.sin(a) * r * .8), (math.cos(a) * rr, h - rnd.uniform(.03, .15), math.sin(a) * rr)], [.016, .006], srgb('#c6a96f') if i % 3 else srgb('#927747'), 3)
def lounger(x, z, ry, tint):
    y = float(beach_h(np.array([x]), np.array([z]))[0]); F = Frame((x, y, z)).at(0, 0, 0, ry=ry)
    for a in (-1, 1):
        box(D['Wood'], F, (a * .33, .28, .1), (.05, .07, 1.9), WOOD, .01)
        for c in (-.7, .85): box(D['Wood'], F, (a * .33, .13, c), (.05, .3, .06), WOOD, .008)
    for i in range(9): box(D['Wood'], F, (0, .3, -.05 + i * .12), (.62, .02, .08), WOOD)
    sheet(D['Cloth'], F, lambda p, q: ((p - .5) * .6, .355 + (0 if q < .62 else (q - .62) * 1.05) + .035 * math.sin(p * PI) , 1.0 - q * 1.85 + (0 if q < .62 else (q - .62) * .45)), 6, 14, tint, .6, 1.8)
    sheet(D['Cloth'], F, lambda p, q: ((p - .5) * .6, .31 + (0 if q < .62 else (q - .62) * 1.05), 1.0 - q * 1.85 + (0 if q < .62 else (q - .62) * .45)), 2, 14, tint, .6, 1.8)
    ball(D['Cloth'], F, (0, .74, -.72), .13, srgb('#f4efe2'), 12, 8, (1.8, .55, .8))
for x, z in ((-20.9, -32.2), (-16.8, -32.6), (-3.2, -32.8)): umbrella(x, z, rnd.uniform(-.05, .05))
for x, z, ry, t in ((-21.7, -32.6, PI + .08, srgb('#f1e8d6')), (-20.0, -32.7, PI - .06, srgb('#3a86b0')), (-17.6, -33.0, PI + .05, srgb('#f1e8d6')), (-15.9, -33.1, PI - .1, srgb('#3a86b0')), (-4.0, -33.2, PI + .1, srgb('#f1e8d6')), (-2.4, -33.1, PI - .05, srgb('#3a86b0'))): lounger(x, z, ry, t)
FX, FZ = -13.2, -35.0; fy = float(beach_h(np.array([FX]), np.array([FZ]))[0]); anchor('fire', (FX, fy, FZ))
for i in range(11): a = i / 11 * 2 * PI; boulder(FX + math.cos(a) * .52, fy + .05, FZ + math.sin(a) * .52, .13 + .03 * (i % 3), (1.1, .8, 1), 2, 80.0 + i)
for i in range(6): a = i * 1.05 + .2; tube(D['Wood'], WORLD, [(FX + math.cos(a) * .38, fy + .05, FZ + math.sin(a) * .38), (FX - math.cos(a) * .05, fy + .42, FZ - math.sin(a) * .05)], [.05, .035], srgb('#33261c'), 7)
for a, L in ((2.3, 1.7), (-.4, 1.5)): c, s_ = math.cos(a), math.sin(a); tube(D['Wood'], WORLD, [(FX + c * 1.35 - s_ * L / 2, fy + .16, FZ + s_ * 1.35 + c * L / 2), (FX + c * 1.4, fy + .17, FZ + s_ * 1.4), (FX + c * 1.35 + s_ * L / 2, fy + .15, FZ + s_ * 1.35 - c * L / 2)], [.15, .17, .14], WOODG, 10)
lamps.append(((FX, fy + .6, FZ), 45))
for pts, r in (([(-6.4, -33.2), (-5.4, -32.6), (-4.6, -32.75), (-3.9, -32.2)], .09), ([(-24.4, -31.2), (-23.6, -30.6), (-22.9, -30.7)], .075), ([(-.6, -34.6), (.2, -34.2), (1.0, -34.4)], .07)): tube(D['Wood'], WORLD, [(x, float(beach_h(np.array([x]), np.array([z]))[0]) + r * .7 + .08 * (i % 2), z) for i, (x, z) in enumerate(pts)], [r, r * .9, r * .75, r * .4][:len(pts)], srgb('#a89c8a'), 9)
for x, z, s_ in ((-6.9, -31.8, 1), (-6.7, -32.3, .8)): y = float(beach_h(np.array([x]), np.array([z]))[0]); crate(x, y, z, s_ * .4, None)
for i in range(7): x, z = -7.6 + rnd.random() * .8, -31.9 + rnd.random() * .6; y = float(beach_h(np.array([x]), np.array([z]))[0]); ball(D['Ceramic'], WORLD, (x, y + .07, z), .085, srgb('#d8622c') if i % 2 else srgb('#e6e0d0'), 10, 7)
log('authored', len(masses), 'masses', len(cutters), 'cutters', len(lamps), 'lamps', len(anchors), 'anchors', {k: len(b.f) for k, b in D.items()})
exec(open(HERE + 'cyclades_bake.py').read())
