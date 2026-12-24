"""Starfall Terminus for the Space scene: an orbital station with a glass-domed concourse around a
reactor well, an observatory, a gate promenade, a hangar with a docked star skiff, a garden dome
and a quiet window toward the deep field; outside, the habitat ring and the jump gate.

    node scripts/blender/export_sky.mjs space        (once, needs the dev server)
    blender -b --factory-startup -P scripts/blender/build_space_world.py -- [--fast 8] [--views all --out DIR/]

Output: public/models/space/space-world.glb, the lightmaps for floors and hull walls, and
space-env.webp, a panorama of the concourse for reflections. North is -z; angles run clockwise
from north toward +x. Every deck lies at y = 0 except the observatory.
"""
import os
_here = os.path.dirname(os.path.abspath(__file__)) + '/'
for _k in ('kit_mesh.py', 'kit_bake.py', 'kit_props.py', 'kit_hard.py'): exec(open(_here + _k).read())
B = Bake('space', 'space-sky.f32', 2.0)
AZ, EL = math.radians(122), math.radians(25)
SUN = (math.sin(AZ) * math.cos(EL), math.sin(EL), -math.cos(AZ) * math.cos(EL))
g = np.random.default_rng(42)
IVORY, PEARL, GRAPH, SLATE, COPPER, TEAK, CREAM, NAVY, RUST, TEAL = (srgb(c) for c in ('#e9e4d8', '#c9c8c4', '#2b2e35', '#565c66', '#b8703c', '#8a5a34', '#efe3c8', '#24365a', '#b8492c', '#2f7a78'))
CYAN, AMBER, SOFT, REDL = srgb('#7fe6ff'), srgb('#ffc27a'), srgb('#fff0d6'), srgb('#ff5a3c')
R, GC, GR_, OC, OR_, OY = 16.4, (-29.6, 0.0), 10.2, (0.0, -25.8), 7.4, .51     # hall radius, garden, observatory
HX, HZ0, HZ1, HH = 14.0, 20.6, 47.0, 11.0                                          # hangar half width, z range, height
PX1, PZ = 37.0, 4.6                                                                # promenade end, half width
SOLID = []


# ---------- lights and glass ----------
def glow(F, c, s, tint=SOFT): box(D['Glow'], F, c, s, tint)
def pane(V, nu=1): D['Glazing'].add(np.array(V, float), [[0, 1, 2, 3]], [[(0, 0), (1, 0), (1, 1), (0, 1)]], (1, 1, 1))


# ================= floors: one plan-view lightmap =================
def flat(y): return lambda x, z: np.full(np.shape(x), float(y))
hyp = np.hypot; inG = lambda x, z: hyp(x - GC[0], z - GC[1]); inO = lambda x, z: hyp(x - OC[0], z - OC[1])
V, F_ = grid(flat(0), -20, 42, -19, HZ0, 155, 99, lambda x, z: ((hyp(x, z) > 4.55) & (hyp(x, z) < R + .35)) | ((np.abs(z) < PZ + .3) & (x > 15) & (x < PX1)) | ((hyp(x - PX1, z) < PZ + .3) & (x >= PX1)) | ((np.abs(x) < 3.4) & (z > 15)) | ((np.abs(z) < 2.7) & (x < -15)) | ((np.abs(x) < 3.3) & (z < -15) & (z > -17.2)))
B.surface('Deck', V, F_, '#8f8b86', '', 'top', weighted=False)
V, F_ = grid(flat(0), -HX - .3, HX + .3, HZ0, HZ1, 48, 44); B.surface('Plates', V, F_, '#6a6e74', '', 'top', weighted=False)
V, F_ = grid(flat(OY), -8, 8, -33.8, -18.2, 40, 39, lambda x, z: (inO(x, z) < OR_ + .3) | ((np.abs(x) < 3.0) & (z > -20))); B.surface('Parquet', V, F_, '#8a5c38', '', 'top', weighted=False)
# garden: ring path, island with a pond, planted beds behind a kerb
POND = (-28.0, 1.5, 2.55); def_p = lambda x, z: hyp((x - POND[0]) / 1.12, z - POND[1]) + .28 * np.sin(np.arctan2(z - POND[1], x - POND[0]) * 3 + 1)
def gheight(x, z):
    x, z = np.asarray(x, float), np.asarray(z, float); r = inG(x, z); n = fbm(np.stack([x * .6, np.full(x.shape, 2.), z * .6], -1).reshape(-1, 3), 3).reshape(x.shape); isl = smooth(4.75, 3.2, r); bed = smooth(7.15, 8.2, r) * smooth(2.6, 3.4, np.abs(z)); h = .30 + n * .14 + isl * .55 * smooth(0, 1.6, def_p(x, z) - 2.5) * (.6 + .6 * smooth(-28, -32, x)) + bed * .28; p = def_p(x, z)
    return np.where(r < 5.6, h * smooth(2.55, 3.1, p) - .75 * smooth(2.62, 1.5, p), h)
V, F_ = grid(gheight, -40.2, -19, -10.4, 10.4, 84, 82, lambda x, z: (inG(x, z) < 4.74) | ((inG(x, z) > 6.9) & (inG(x, z) < GR_ + .1) & (np.abs(z) > 1.95))); B.surface('Soil', V, F_, '#54422f', '', 'top', weighted=False)
V, F_ = grid(flat(0), -45.4, -19.4, -7.6, 7.6, 104, 61, lambda x, z: (inG(x, z) > 4.74) & ((inG(x, z) < 6.9) | (np.abs(z) < 1.95))); B.surface('Path', V, F_, '#9a917f', '', 'top', weighted=False)
for a0, a1 in ((0, 360),): ring(D['Stone'], [(4.55, -.1), (4.95, -.1), (4.95, .34), (4.86, .40), (4.62, .40), (4.55, .34)], a0, a1, srgb('#a49a88'), GC, 0, .5)
for a0, a1 in ((106, 254), (-74, 74)): ring(D['Stone'], [(6.72, -.1), (7.05, -.1), (7.05, .40), (6.98, .46), (6.80, .46), (6.72, .40)], a0, a1, srgb('#a49a88'), GC, 0, .5)
for sx in (-1, 1):
    for sz in (-1, 1): box(D['Stone'], WORLD, (GC[0] + sx * 8.55, .16, sz * 1.93), (3.5, .56, .30), srgb('#a49a88'), .06)
log('floors')

# ================= hull walls: second lightmap =================
HV = []
def wallq(p, u, v, nu=None, nv=None):
    """panelled wall: corner p, edges u and v; the inside is on the side of v x u"""
    p, u, v = (np.array(q, float) for q in (p, u, v)); nu = nu or max(1, int(np.linalg.norm(u) / 2)); nv = nv or max(1, int(np.linalg.norm(v) / 2)); W = [p + u * i / nu + v * j / nv for j in range(nv + 1) for i in range(nu + 1)]; HV.append((np.array(W), [[j * (nu + 1) + i, (j + 1) * (nu + 1) + i, (j + 1) * (nu + 1) + i + 1, j * (nu + 1) + i + 1] for j in range(nv) for i in range(nu)]))
def vault(F, w, h, L, seg=14):
    """tunnel lining along local -z: straight walls, elliptical ceiling"""
    prof = [(w, 0), (w, h * .55)] + [(w * math.cos(t), h * .55 + h * .45 * math.sin(t)) for t in np.linspace(0, PI, seg + 1)[1:-1]] + [(-w, h * .55), (-w, 0)]; n = max(1, int(L / 1.5)); W = [(x, y, -L * j / n) for j in range(n + 1) for x, y in prof]; m = len(prof); HV.append((F(np.array(W, float)), [[j * m + i, j * m + i + 1, (j + 1) * m + i + 1, (j + 1) * m + i] for j in range(n) for i in range(m - 1)]))
    return prof
TUN = {'N': (Frame((0, 0, -R + .5)), 2.95, 4.3, 2.6), 'S': (Frame((0, 0, R - .5), (-1, 0, 0), (0, 1, 0), (0, 0, -1)), 3.05, 4.4, 4.7), 'W': (Frame((-R + .5, 0, 0), (0, 0, -1), (0, 1, 0), (1, 0, 0)), 2.35, 3.9, 4.1), 'E': (Frame((R - .5, 0, 0), (0, 0, 1), (0, 1, 0), (-1, 0, 0)), 4.25, 5.2, 2.0), 'D': (Frame((GC[0] - GR_ + .5, 0, 0), (0, 0, -1), (0, 1, 0), (1, 0, 0)), 2.0, 3.6, 5.4)}
for k, (F, w, h, L) in TUN.items():
    prof = vault(F, w, h, L); arch = [(x * 1.03, y * 1.015, 0) for x, y in prof]
    for z, wd, t, buf in ((.10, .20, IVORY, 'Paint'), (-L - .05, .20, IVORY, 'Paint'), (.22, .05, BRASS, 'Metal')): sweep(D[buf], F, [(x, y, z) for x, y, _ in arch], (0, 0, 1), rect_(-wd, wd, -.02, .26 if buf == 'Paint' else .10), t)
    for s in (-1, 1): glow(F, (s * (w - .03), .16, -L / 2), (.03, .05, L - .3), AMBER); box(D['Metal'], F, (s * (w - .02), .09, -L / 2), (.05, .18, L - .2), GRAPH, .01); LAMPS.append((F(np.array([[s * (w - .35), .3, -L / 2]]))[0], 4 * L ** .5, (1, .72, .42)))
    for z in np.arange(-.9, -L, -1.6): glow(F, (0, h - .06, z), (w * .7, .03, .10), SOFT); LAMPS.append((F(np.array([[0, h - .35, z]]))[0], 16, (1, .86, .68)))
# hangar shell with a doorway toward the hall; the north wall is in three pieces
for s in (-1, 1): wallq((s * HX, 0, HZ0 if s < 0 else HZ1), (0, 0, (HZ1 - HZ0) * (1 if s < 0 else -1)), (0, HH, 0), 14, 6)
wallq((HX, 0, HZ0), (-HX + 3.05, 0, 0), (0, HH, 0)); wallq((-3.05, 0, HZ0), (-HX + 3.05, 0, 0), (0, HH, 0)); wallq((3.05, 4.4, HZ0), (-6.1, 0, 0), (0, HH - 4.4, 0)); wallq((HX, HH, HZ0), (-2 * HX, 0, 0), (0, 0, HZ1 - HZ0), 14, 13)
def vault_prof(w, h, seg=14): return [(w * math.cos(t), h * .55 + h * .45 * math.sin(t)) for t in np.linspace(0, PI, seg + 1)]
q = vault_prof(3.05, 4.4); W = [(x, y, HZ0 - .001) for x, y in q] + [(x, 4.4, HZ0 - .001) for x, y in q]; n = len(q); HV.append((np.array(W), [[i, i + 1, n + i + 1, n + i][::-1] for i in range(n - 1)]))
V, F_ = merge(HV); B.surface('Hull', V, F_, '#b9b7b0', 'w', 'box', weighted=False, angle=30); log('hull', len(F_))

# ================= concourse =================
PROF = [(R, 0), (R, 1.6), (R, 3.2), (16.05, 4.8), (15.2, 6.5), (13.8, 8.2), (11.7, 9.9), (9.1, 11.2), (6.2, 12.1), (3.5, 12.5)]
RIBA = [11.25 + 22.5 * i for i in range(16)]
def dome(prof, angs, c, y, wide, door=(), rows=(), doorh=3.4, glaze=True):
    """glazed dome on ribs; door: bays left open below doorh"""
    sp = smoothp(prof, 4); prof = smoothp(prof, 2).tolist()
    for a in angs:
        F = face_in(0, a, y, c); pts = [(0, h, -r) for r, h in sp]; I = lambda o: [(0, h, -r + o) for r, h in sp]
        sweep(D['Paint'], F, pts, (1, 0, 0), [(-wide, -.20), (wide, -.20), (wide, .02), (wide * .45, .20), (-wide * .45, .20), (-wide, .02)] if True else None, IVORY); sweep(D['Metal'], F, pts, (1, 0, 0), rect_(-wide * .30, wide * .30, .19, .235), BRASS)
    for r, h in rows: ring(D['Paint'], [(r - .10, h - .06), (r + .12, h - .06), (r + .12, h + .06), (r - .10, h + .06)], 0, 360, IVORY, c, y, 1.2); ring(D['Metal'], rect_(r - .13, r - .10, h - .025, h + .025), 0, 360, BRASS, c, y, 1.2)
    if glaze:
        A_ = list(angs) + [angs[0] + 360]
        for i in range(len(angs)):
            for j in range(len(prof) - 1):
                (r0, h0), (r1, h1) = prof[j], prof[j + 1]
                if i in door and h1 <= doorh + .01: continue
                pane([P_(r0, A_[i], y + h0, c), P_(r0, A_[i + 1], y + h0, c), P_(r1, A_[i + 1], y + h1, c), P_(r1, A_[i], y + h1, c)])
dome(PROF, RIBA, (0, 0), 0, .20, door=(15, 3, 7, 11), rows=((R, 3.2), (15.2, 6.5), (11.7, 9.9), (6.2, 12.1)))
# oculus: brass crown with a ring of lamps
ring(D['Paint'], [(3.2, 12.25), (3.75, 12.25), (3.75, 12.75), (3.2, 12.75)], 0, 360, IVORY, step=.6); ring(D['Metal'], rect_(3.12, 3.2, 12.2, 12.8), 0, 360, BRASS, step=.6); ring(D['Glow'], rect_(3.28, 3.62, 12.215, 12.24), 0, 360, SOFT, step=.6)
for i in range(8): LAMPS.append((P_(3.4, i * 45, 11.9), 60, (1, .88, .72)))
pane([P_(3.3, a, 12.6) for a in (0, 90, 180, 270)])
# plinth with a teak bench between the doors, planters under the ribs, light under the seat
for k in range(4):
    a0, a1 = 11.25 + 90 * k, 78.75 + 90 * k
    ring(D['Panel'], rect_(15.95, 16.75, -.2, .62), a0, a1, IVORY, step=.7); ring(D['Metal'], rect_(15.90, 16.80, .62, .66), a0, a1, BRASS, step=.7)
    ring(D['Wood'], [(15.30, .40), (15.93, .40), (15.93, .46), (15.32, .46)], a0 + 3, a1 - 3, TEAK, step=.7); ring(D['Wood'], [(15.80, .70), (15.90, .70), (15.98, 1.06), (15.89, 1.06)], a0 + 3, a1 - 3, TEAK, step=.7); ring(D['Glow'], rect_(15.80, 15.86, .30, .345), a0 + 3, a1 - 3, AMBER, step=.7)
    for a in np.arange(a0 + 5.6, a1 - 3, 11.25): box(D['Metal'], face_in(15.62, a), (0, .20, 0), (.05, .40, .5), GRAPH, .01); LAMPS.append((P_(15.3, a, .22), 5, (1, .70, .38)))
for a in RIBA:
    F = face_in(15.75, a); lathe(D['Metal'], F, [(.30, 0), (.30, .06), (.22, .16), (.20, 1.15), (.26, 1.25)], BRASS, 16, (0, 0, .28)); lathe(D['Glow'], F, [(.05, 1.22), (.19, 1.235), (.05, 1.25)], SOFT, 14, (0, 0, .28)); LAMPS.append((F(np.array([[0, 1.55, .36]]))[0], 34, (1, .80, .56))); SOLID.append((*np.array(F(np.array([[0, 0, .28]]))[0])[[0, 2]], .30))
# well: kerb, glass balustrade, machinery below
ring(D['Panel'], [(4.2, -.45), (5.0, -.45), (5.0, .10), (4.92, .16), (4.28, .16), (4.2, .10)], 0, 360, IVORY, step=.45); ring(D['Glow'], rect_(5.0, 5.015, -.0, .05), 0, 360, CYAN, step=.45)
ring(D['Wood'], [(4.62, 1.04), (4.78, 1.04), (4.80, 1.08), (4.76, 1.12), (4.64, 1.12), (4.60, 1.08)], 0, 360, TEAK, step=.35)
for i in range(24): a = i * 15; F = face_in(4.70, a); box(D['Metal'], F, (0, .60, 0), (.045, .92, .06), BRASS, .01); pane([P_(4.70, a + .8, .24), P_(4.70, a + 14.2, .24), P_(4.70, a + 14.2, .98), P_(4.70, a + .8, .98)])
for i in range(9):   # shaft lining in rings, darker with depth
    y1, y0 = -.4 - i * 1.15, -.4 - (i + 1) * 1.15; r0 = 4.28 - (i % 2) * .12; ring(D['Panel'], [(r0, y0 + .08), (r0 + .5, y0 + .08), (r0 + .5, y1), (r0, y1)], 0, 360, shade(PEARL, .85 - i * .05), step=.6); ring(D['Glow'], rect_(r0 + .02, r0 + .06, y0 + .01, y0 + .06), 0, 360, shade(CYAN, .55), step=.6)
    for k in range(6): a = k * 60 + i * 23; box(D['Metal'], face_in(r0 - .06, a), (0, (y0 + y1) / 2, 0), (.5 + .3 * (i % 3), .62, .16), vary(SLATE, .3), .03)
for k in range(10): a = k * 36 + 8; tube(D['Metal'], WORLD, [P_(4.0, a, -.5), P_(3.9, a + 2, -4), P_(3.95, a - 3, -8), P_(3.3, a, -10.6)], .07 + .04 * (k % 3), (COPPER, SLATE, BRASS)[k % 3], 9)
lathe(D['Metal'], WORLD, [(1.5, -10.8), (1.5, -9.6), (1.15, -9.2), (1.0, -8.0), (1.25, -7.6), (1.25, -7.2), (.7, -6.8), (.55, -5.4), (.8, -5.0), (.8, -4.7), (.3, -4.4)], SLATE, 28); lathe(D['Glow'], WORLD, [(.62, -6.75), (.64, -6.1), (.60, -5.5)], CYAN, 24, close_bottom=False, close_top=False); lathe(D['Panel'], WORLD, [(4.6, -10.9), (1.4, -10.75)], GRAPH, 30, close_bottom=False)
for y in (-7.4, -4.85): lathe(D['Glow'], WORLD, [(1.27 if y < -6 else .82, y - .05), (1.28 if y < -6 else .83, y), (1.27 if y < -6 else .82, y + .05)], CYAN, 24, close_bottom=False, close_top=False)
LAMPS += [((0, -3.6, 0), 140, (.45, .85, 1)), ((0, -8.2, 2.6), 90, (.45, .85, 1)), ((0, -8.2, -2.6), 90, (.45, .85, 1)), ((0, 3.0, 0), 60, (.55, .88, 1))]
for x in range(4): a = 45 + 90 * x; F = face_in(4.0, a, -.3); tube(D['Metal'], F, [(0, 0, 0), (0, -1.6, 1.4), (0, -4.2, 3.1)], [.10, .09, .07], SLATE, 9); lathe(D['Metal'], face_in(4.35, a, .16), [(.17, 0), (.20, .10), (.12, .34), (.08, .40)], GRAPH, 14); lathe(D['Glow'], face_in(4.35, a, .16), [(.075, .40), (.06, .43), (.01, .44)], CYAN, 12)

# ================= observatory =================
OA = [22.5 + 45 * i for i in range(8)]
ODOME = [(OR_, 0), (OR_, 1.3), (OR_ - .15, 2.7), (OR_ - .9, 4.2), (OR_ - 2.3, 5.5), (OR_ - 4.2, 6.4), (1.3, 6.8)]
dome(ODOME, OA, OC, OY, .15, door=(3,), rows=((OR_ - .15, 2.7), (OR_ - 2.3, 5.5)), doorh=2.7)
ring(D['Paint'], rect_(1.1, 1.45, 6.65, 6.95), 0, 360, IVORY, OC, OY, .4); pane([P_(1.2, a, OY + 6.8, OC) for a in (0, 90, 180, 270)])
ring(D['Wood'], [(OR_ - .55, -.1), (OR_ + .3, -.1), (OR_ + .3, .78), (OR_ - .55, .78)], -157.5, 157.5, srgb('#6e4426'), OC, OY, .8); ring(D['Wood'], [(OR_ - .62, .78), (OR_ + .32, .78), (OR_ + .32, .83), (OR_ - .62, .83)], -157.5, 157.5, TEAK, OC, OY, .8); ring(D['Metal'], rect_(OR_ - .57, OR_ - .55, .06, .10), -157.5, 157.5, BRASS, OC, OY, .8)
for i in range(3): box(D['Panel'], WORLD, (0, .085 + .17 * i - .04, -16.9 - .33 * i - .7), (5.9, .25 - .0, 1.4), IVORY, .012); box(D['Metal'], WORLD, (0, .165 + .17 * i, -16.895 - .33 * i), (5.9, .02, .035), BRASS, .005)
for a in range(-150, 151, 12):   # books and instruments along the low shelves
    F = face_in(OR_ - .56, a, OY, OC)
    if abs(a) > 20 and rnd.random() < .72:
        x = -.62
        while x < .6: w = rnd.uniform(.025, .06); h = rnd.uniform(.19, .29); box(D['Cloth'], F.at(x + w / 2, .42 + h / 2, -.02, rz=rnd.choice((0, 0, 0, .1))), (0, 0, 0), (w * .92, h, .19), vary(rnd.choice([RUST, NAVY, TEAL, CREAM, srgb('#5d3b2a'), srgb('#7b6b3e')]), .3)); x += w + (.0 if rnd.random() < .9 else .16)
        box(D['Wood'], F, (0, .405, .01), (1.36, .02, .26), TEAK)
def telescope(F):
    """brass refractor on a teak tripod, aimed along local +z and up"""
    for i in range(3): a = i * 2.094 + .5; tube(D['Wood'], F, [(math.cos(a) * 1.02, 0, math.sin(a) * 1.02), (math.cos(a) * .15, 1.62, math.sin(a) * .15)], [.045, .055], TEAK, 9); lathe(D['Metal'], F, [(.07, 0), (.07, .03), (.03, .08)], BRASS, 12, (math.cos(a) * 1.02, 0, math.sin(a) * 1.02))
    for y in (.7,): tube(D['Metal'], F, [(math.cos(t) * .66, y, math.sin(t) * .66) for t in np.linspace(0, 6.283, 25)], .013, BRASS, 6)
    lathe(D['Metal'], F, [(.17, 1.56), (.19, 1.62), (.12, 1.70), (.10, 1.92), (.15, 1.98)], BRASS, 20); G = F.at(0, 2.12, 0, rx=-.40)
    T_ = Frame(G(np.array([[0, 0, 0]]))[0]); T_.m = np.array([G.m[0], G.m[2], -G.m[1]])     # local y along the tube
    lathe(D['Metal'], T_, [(.045, -1.62), (.075, -1.60), (.075, -1.46), (.045, -1.44), (.045, -1.22), (.085, -1.18), (.085, -.92), (.135, -.86)], BRASS, 22); lathe(D['Paint'], T_, [(.135, -.86), (.135, .9)], NAVY, 24, close_bottom=False, close_top=False)
    for y in (-.86, -.3, .28, .9): lathe(D['Metal'], T_, [(.136, y - .035), (.150, y - .02), (.150, y + .02), (.136, y + .035)], BRASS, 24, close_bottom=False, close_top=False)
    lathe(D['Metal'], T_, [(.14, .9), (.19, 1.0), (.19, 1.42), (.175, 1.42), (.170, 1.30)], BRASS, 24, close_bottom=False, close_top=False); lathe(D['Glass'], T_, [(.005, 1.335), (.10, 1.325), (.168, 1.30)], (1, 1, 1), 20); tube(D['Metal'], T_, [(.0, -.95, .20), (.0, .2, .20)], .035, BRASS, 10)
    for s in (-1, 1): lathe(D['Metal'], G.at(s * .20, 0, 0, rz=s * PI / 2), [(.10, -.03), (.10, .03), (.02, .06)], BRASS, 16); tube(D['Metal'], G, [(s * .2, 0, 0), (s * .34, 0, 0)], .02, BRASS, 8)
    tube(D['Metal'], G, [(.40 + math.cos(t) * .0, math.sin(t) * .17, math.cos(t) * .17) for t in np.linspace(0, 6.283, 21)], .012, BRASS, 6)
telescope(Frame((0, OY, -26.6)).at(0, 0, 0, ry=PI + .20)); SOLID.append((0, -26.6, 1.0))
lathe(D['Cloth'], WORLD, [(3.7, OY + .001), (3.68, OY + .018), (.01, OY + .019)], srgb('#6d2f34'), 56, (0, 0, -26.0), close_bottom=False)
for r in (3.45, 2.6, 1.7): lathe(D['Cloth'], WORLD, [(r, OY + .0195), (r - .09, OY + .0205), (r - .18, OY + .0195)], srgb('#d8b777'), 56, (0, 0, -26.0), close_bottom=False, close_top=False)
def armchair(F, tint):
    c = tint; box(D['Cloth'], F, (0, .30, .02), (.62, .22, .62), c, .07); box(D['Cloth'], F, (0, .44, .06), (.58, .14, .58), vary(c, .08), .06); box(D['Cloth'], F.at(0, .72, -.32, rx=-.16), (0, 0, 0), (.66, .82, .18), c, .08)
    for s in (-1, 1): box(D['Cloth'], F, (s * .38, .42, .0), (.16, .46, .70), c, .07); [tube(D['Wood'], F, [(s * .30, .20, z), (s * .33, 0, z * 1.1)], [.03, .018], TEAK, 8) for z in (-.24, .26)]
def side_table(F, r=.28, h=.52): lathe(D['Wood'], F, [(r, h - .03), (r + .01, h - .015), (r, h)], TEAK, 26); lathe(D['Metal'], F, [(.18, 0), (.18, .02), (.03, .05), (.025, h - .05), (.10, h - .03)], BRASS, 16)
def floor_lamp(F, h=1.55, watts=26): lathe(D['Metal'], F, [(.16, 0), (.16, .02), (.02, .05), (.016, h)], BRASS, 16); lathe(D['Shade'], F, [(.23, h - .06), (.13, h + .22)], CREAM, 26, close_bottom=False, close_top=False); ball(D['Glow'], F, (0, h + .06, 0), .05, SOFT, 10, 7); LAMPS.append((F(np.array([[0, h - .10, 0]]))[0], watts, (1, .74, .44)))
def globe(F, r=.26, tint=TEAL, h=.62):
    lathe(D['Wood'], F, [(.20, 0), (.20, .03), (.05, .07), (.035, h - r - .06), (.07, h - r - .03)], TEAK, 18); ball(D['Ceramic'], F, (0, h, 0), r, tint, 26, 18); tube(D['Metal'], F, [(math.sin(t) * (r + .03), h + math.cos(t) * (r + .03), 0) for t in np.linspace(.2, PI + .4, 20)], .010, BRASS, 6); lathe(D['Metal'], F.at(0, h, 0, rz=.4), [(r + .002, -.012), (r + .012, 0), (r + .002, .012)], BRASS, 30, close_bottom=False, close_top=False)
for x, z, ry, t in ((-4.0, -24.2, 2.2, srgb('#3f5a52')), (4.3, -23.6, -2.3, srgb('#8f4a34'))): armchair(Frame((x, OY, z)).at(0, 0, 0, ry=ry), t); SOLID.append((x, z, .5))
for x, z in ((-4.7, -25.5), (4.9, -25.0)): side_table(Frame((x, OY, z))); SOLID.append((x, z, .26)); bowl(Frame((x, OY + .52, z)), (.05, 0, .04), .055, '#e8e2d2'); box(D['Cloth'], Frame((x - .08, OY + .535, z - .08)).at(0, 0, 0, ry=.6), (0, 0, 0), (.15, .03, .21), NAVY, .004)
floor_lamp(Frame((-5.1, OY, -23.2))); floor_lamp(Frame((5.4, OY, -22.6))); globe(Frame((-4.6, OY, -28.6)), .34, srgb('#b98f63'), .86); globe(Frame((4.8, OY, -28.4)), .22, srgb('#7f9fb4'), .66); SOLID += [(-5.1, -23.2, .2), (5.4, -22.6, .2), (-4.6, -28.6, .4), (4.8, -28.4, .3)]
F = Frame((2.6, OY, -30.4)).at(0, 0, 0, ry=.42); box(D['Wood'], F, (0, .74, 0), (1.7, .05, .8), TEAK, .012)     # chart desk
for sx in (-1, 1):
    for sz in (-1, 1): tube(D['Wood'], F, [(sx * .74, 0, sz * .32), (sx * .74, .72, sz * .32)], [.022, .032], TEAK, 9)
sheet(D['Chart'], F, lambda u, v: ((u - .5) * 1.1, .771 + .02 * abs(u - .5) ** 3 * 8, (.5 - v) * .62), 10, 2, (1, 1, 1)); box(D['Metal'], F, (.62, .785, .12), (.10, .025, .10), BRASS, .01); lathe(D['Metal'], F, [(.09, .765), (.09, .78), (.012, .80), (.010, 1.10)], BRASS, 14, (-.68, 0, -.24)); lathe(D['Shade'], F, [(.14, 1.06), (.05, 1.20)], TEAL, 20, (-.68, 0, -.24), close_bottom=False); LAMPS.append((F(np.array([[-.66, 1.0, -.18]]))[0], 9, (1, .78, .5))); SOLID += [(2.6 + d * math.cos(.42), -30.4 - d * math.sin(.42), .5) for d in (-.55, 0, .55)]
stool(Frame((2.95, OY, -29.7)), .48, TEAK); SOLID.append((2.95, -29.7, .22))

# ================= gate promenade =================
def arch_pts(w, h, n=18): return [(w * math.cos(t), h * .5 + h * .5 * math.sin(t), 0) if 0 < t < PI else (w * math.cos(t), h * .5, 0) for t in np.linspace(0, PI, n)]
XS = [17.9 + 3.2 * i for i in range(7)]; WP, HP = PZ + .15, 5.4
def prom(x): return [(x, 0, WP)] + [(x, HP * .5 + HP * .5 * math.sin(t), WP * math.cos(t)) for t in np.linspace(0, PI, 33)] + [(x, 0, -WP)]
for i, x in enumerate(XS):
    sweep(D['Paint'], WORLD, prom(x), (1, 0, 0), [(-.13, -.02), (.13, -.02), (.13, .14), (.06, .26), (-.06, .26), (-.13, .14)], IVORY); sweep(D['Metal'], WORLD, [(a, b * .985, c * .985) for a, b, c in prom(x)], (1, 0, 0), rect_(-.035, .035, -.02, .02), BRASS); glow(WORLD, (x, HP - .10, 0), (.10, .03, 1.5)); LAMPS.append(((x, HP - .4, 0), 22, (1, .86, .68)))
    if i:
        a, b = prom(XS[i - 1]), prom(x)
        for j in range(1, len(a) - 2, 2): pane([a[j], b[j], b[j + 2], a[j + 2]])
for s in (-1, 1):
    box(D['Panel'], WORLD, ((XS[0] + XS[-1]) / 2, .28, s * (WP + .05)), (XS[-1] - XS[0] + .3, .8, .5), IVORY, .02); box(D['Metal'], WORLD, ((XS[0] + XS[-1]) / 2, .70, s * (WP + .05)), (XS[-1] - XS[0] + .3, .04, .54), BRASS, .01); glow(WORLD, ((XS[0] + XS[-1]) / 2, .08, s * (WP - .22)), (XS[-1] - XS[0], .035, .02), CYAN)
    for j, k in ((9, .04), (17, .03)): tube(D['Paint'], WORLD, [(x, *prom(0)[j if s > 0 else -1 - j][1:]) for x in np.linspace(XS[0], XS[-1], 12)], k + .03, IVORY, 8)
    for i in range(6): LAMPS.append(((XS[i] + 1.6, .35, s * (WP - .5)), 4, (.55, .88, 1)))
# round balcony at the end, glazed low, open view
EA = [0, 22.5, 45, 67.5, 90, 112.5, 135, 157.5, 180]; EPR = [(PZ + .15, .7), (PZ + .15, 2.7), (PZ - .5, 4.0), (PZ - 1.9, 5.0), (.35, 5.4)]
for i, a in enumerate(EA):
    F = face_in(0, a, 0, (PX1, 0)); pts = [(0, h, -r) for r, h in smoothp([(PZ + .15, 0)] + EPR, 4)]; sweep(D['Paint'], F, pts, (1, 0, 0), [(-.09, -.12), (.09, -.12), (.09, .06), (-.09, .06)], IVORY); sweep(D['Metal'], F, pts, (1, 0, 0), rect_(-.03, .03, .055, .08), BRASS)
    if i:
        ep = smoothp(EPR, 2).tolist()
        for (r0, h0), (r1, h1) in zip(ep, ep[1:]): pane([P_(r0, EA[i - 1], h0, (PX1, 0)), P_(r0, a, h0, (PX1, 0)), P_(r1, a, h1, (PX1, 0)), P_(r1, EA[i - 1], h1, (PX1, 0))])
ring(D['Panel'], rect_(PZ - .1, PZ + .4, -.2, .68), 0, 180, IVORY, (PX1, 0), 0, .6); ring(D['Metal'], rect_(PZ - .14, PZ + .44, .68, .72), 0, 180, BRASS, (PX1, 0), 0, .6); ring(D['Glow'], rect_(PZ - .115, PZ - .10, .06, .10), 0, 180, CYAN, (PX1, 0), 0, .6); ring(D['Wood'], [(PZ - .75, .40), (PZ - .12, .40), (PZ - .12, .46), (PZ - .73, .46)], 20, 160, TEAK, (PX1, 0), 0, .6)
for a in range(20, 161, 20): box(D['Metal'], face_in(PZ - .42, a, 0, (PX1, 0)), (0, .20, 0), (.05, .40, .45), GRAPH, .01); LAMPS.append((P_(PZ - .7, a, .25, (PX1, 0)), 3, (.55, .88, 1)))
def twin_bench(F, w=2.2):
    for s in (-1, 1):
        for i in range(3): plank(F, (0, .43, s * (.14 + i * .14)), (w, .035, .125), TEAK, .012, .12)
        for i in range(3): plank(F.at(0, .60 + i * .13, s * .055, rx=-s * .14), (0, 0, 0), (w, .11, .025), TEAK, .01, .12)
    for x in (-w / 2 + .15, w / 2 - .15): box(D['Metal'], F, (x, .40, 0), (.05, .04, .95), BRASS, .01); tube(D['Metal'], F, [(x, 0, -.42), (x, .40, -.30)], .022, GRAPH, 8); tube(D['Metal'], F, [(x, 0, .42), (x, .40, .30)], .022, GRAPH, 8); tube(D['Metal'], F, [(x, .40, 0), (x, .98, 0)], .02, BRASS, 8)
for x in (23.2, 27.4): twin_bench(Frame((x, 0, 0))); SOLID += [(x + d, 0, .55) for d in (-.8, 0, .8)]
def suitcase(F, s=(.62, .44, .20), tint=RUST):
    a, b, c = s; box(D['Paint'], F, (0, b / 2 + .03, 0), s, tint, .035)
    for x in (-a * .3, a * .3): box(D['Cloth'], F, (x, b / 2 + .03, 0), (.045, b + .012, c + .012), shade(TEAK, .6), .01)
    for x in (-a / 2 + .03, a / 2 - .03):
        for y in (.05, b + .01): box(D['Metal'], F, (x, y, 0), (.07, .06, c + .010), BRASS, .008)
    tube(D['Wood'], F, [(-.09, b + .03, 0), (-.07, b + .085, 0), (.07, b + .085, 0), (.09, b + .03, 0)], .012, shade(TEAK, .5), 7)
for x, z, ry, s, t in ((24.7, .75, .5, (.62, .44, .20), RUST), (25.0, .45, 1.2, (.5, .36, .18), TEAL), (21.6, -.7, .3, (.7, .5, .24), NAVY), (28.95, .5, -.4, (.6, .42, .2), srgb('#7a5a3a')), (-1.2 + 14, 8.0, 2.0, (.62, .44, .2), srgb('#d3a03a'))): suitcase(Frame((x, 0, z)).at(0, 0, 0, ry=ry), s, t); SOLID.append((x, z, .3))
# departures board over the way in, seen from the hall
F = Frame((15.2, 4.25, 0), (0, 0, 1), (0, 1, 0), (-1, 0, 0)); box(D['Metal'], F, (0, .75, -.10), (4.9, 1.72, .16), GRAPH, .03); box(D['Metal'], F, (0, 1.64, -.08), (5.0, .06, .24), BRASS, .01); box(D['Metal'], F, (0, -.13, -.08), (5.0, .06, .24), BRASS, .01); quad(D['Board'], F, [(-2.3, 0, -.012), (2.3, 0, -.012), (2.3, 1.5, -.012), (-2.3, 1.5, -.012)], (1, 1, 1)); LAMPS.append((F(np.array([[0, .7, .7]]))[0], 14, (1, .78, .45)))
for s in (-1, 1): tube(D['Metal'], F, [(s * 2.0, 1.6, -.1), (s * 2.0, 2.3, -.5)], .03, BRASS, 8)
# turnstile posts
for z in (-2.7, -.9, .9, 2.7): F = Frame((18.6, 0, z)); box(D['Paint'], F, (0, .52, 0), (1.1, 1.04, .22), IVORY, .06); box(D['Metal'], F, (0, 1.05, 0), (1.14, .04, .26), BRASS, .012); glow(F, (-.45, .86, 0), (.14, .16, .235), CYAN); glow(F, (0, .10, 0), (.9, .03, .23), CYAN); SOLID += [(18.6 + d, z, .17) for d in (-.4, 0, .4)]

# ================= garden dome and deep-field window =================
GA = [15 + 30 * i for i in range(12)]; GDOME = [(GR_, 0), (GR_, 1.4), (GR_ - .1, 3.0), (GR_ - 1.0, 5.0), (GR_ - 2.9, 6.8), (GR_ - 5.6, 8.0), (1.6, 8.5)]
dome(GDOME, GA, GC, 0, .14, door=(2, 8), rows=((GR_ - .1, 3.0), (GR_ - 2.9, 6.8)), doorh=3.0); ring(D['Paint'], rect_(1.4, 1.8, 8.35, 8.65), 0, 360, IVORY, GC, 0, .4); ring(D['Glow'], rect_(1.5, 1.7, 8.32, 8.34), 0, 360, SOFT, GC, 0, .4); LAMPS.append(((GC[0], 7.9, GC[1]), 190, (1, .90, .74)))
for a0, a1 in ((105, 255), (-75, 75)): ring(D['Panel'], rect_(GR_ - .12, GR_ + .3, -.3, .85), a0, a1, IVORY, GC, 0, .7); ring(D['Metal'], rect_(GR_ - .16, GR_ + .34, .85, .89), a0, a1, BRASS, GC, 0, .7)
def post_lamp(F, h=2.5, watts=26): lathe(D['Metal'], F, [(.10, 0), (.10, .05), (.05, .12), (.032, .3), (.028, h - .2), (.05, h - .12)], GRAPH, 12); lathe(D['Metal'], F, [(.17, h + .25), (.05, h + .34), (.01, h + .40)], BRASS, 16); lathe(D['Glow'], F, [(.05, h - .10), (.11, h + .02), (.12, h + .14), (.07, h + .24)], AMBER, 14); LAMPS.append((F(np.array([[0, h + .05, .22]]))[0], watts, (1, .74, .42)))
for a in (40, 140, 220, 320): p = P_(7.0, a, 0, GC); post_lamp(Frame((p[0], .3, p[2]))); 
for a in (0, 180): F = face_in(6.45, a, 0, GC); bench_seat(F, 1.7, TEAK, True, BRASS); SOLID += [(*np.array(F(np.array([[d, 0, 0]]))[0])[[0, 2]], .36) for d in (-.6, 0, .6)]
# deep-field niche: a round window, cushions, a blanket, tea
NX = -45.0; F = Frame((NX, 0, 0), (0, 0, -1), (0, 1, 0), (1, 0, 0)); W2, H2 = 2.0, 3.6
MW = [(1.42 * math.cos(t), 1.95 + 1.42 * math.sin(t)) for t in np.linspace(0, 2 * PI, 49)]
def rimpt(t): c, s = math.cos(t), math.sin(t); k = min(3.0 / max(abs(c), 1e-6), (2.4 if s > 0 else 2.0) / max(abs(s), 1e-6)); return (c * k, 1.95 + s * k)
T_ = np.linspace(0, 2 * PI, 49); V = [(*rimpt(t), 0) for t in T_] + [(*q, 0) for q in MW]; D['Panel'].add(F(np.array(V, float)), [[i, i + 1, 50 + i - 0, 49 + i] for i in range(48)], [[(V[k][0], V[k][1]) for k in (i, i + 1, 50 + i, 49 + i)] for i in range(48)], IVORY)
G = Frame(F(np.array([[0, 1.95, 0]]))[0]); G.m = np.array([F.m[0], F.m[2], -F.m[1]]); lathe(D['Metal'], G, [(1.40, -.30), (1.40, .06), (1.50, .10), (1.56, .04), (1.56, 0)], BRASS, 56, close_bottom=False, close_top=False); lathe(D['Glow'], G, [(1.585, .005), (1.60, .02), (1.615, .005)], AMBER, 56, close_bottom=False, close_top=False)
W = F(np.array([(1.42 * math.cos(t), 1.95 + 1.42 * math.sin(t), -.18) for t in np.linspace(0, 2 * PI, 25)[:-1]])); D['Glazing'].add(W, [list(range(24))], [[(.5, .5)] * 24], (1, 1, 1))
for k in range(8): t = k * PI / 4; lathe(D['Metal'], G, [(.035, .05), (.035, .115), (.01, .125)], BRASS, 8, (1.48 * math.cos(t), 0, 1.48 * math.sin(t)))
box(D['Wood'], F, (0, .20, .62), (3.7, .40, 1.2), TEAK, .02); box(D['Cloth'], F, (0, .46, .62), (3.55, .16, 1.12), srgb('#3b4d6b'), .06)
for x, z, t, r in ((-1.3, .30, RUST, .3), (-.75, .24, CREAM, -.2), (1.25, .28, srgb('#c78a3a'), .2), (.75, .36, TEAL, -.4)): box(D['Cloth'], F.at(x, .74, z, rx=-.35, ry=r * .5), (0, 0, 0), (.48, .42, .15), t, .07)
sheet(D['Cloth'], F, lambda u, v: (.15 - (u - .5) * 1.1, .555 + .012 * math.sin(u * 17) - max(0, v - .75) * 1.5, .15 + min(v, .75) * 1.35 + max(0, v - .75) * .10), 16, 14, srgb('#a34b3a'), 1.1, 1.2)
box(D['Wood'], F, (-.35, .575, .80), (.42, .025, .28), TEAK, .008); bowl(F, (-.42, .59, .80), .045, '#e8e2d2'); lathe(D['Ceramic'], F, [(.05, .59), (.085, .63), (.08, .69), (.03, .725), (.012, .75)], TEAL, 16, (-.24, 0, .80)); floor_lamp(Frame((NX + 1.7, 0, -1.55)), 1.4, 20); SOLID += [(NX + 1.7, -1.55, .2)]; LAMPS.append(((NX + .8, 3.2, 0), 14, (1, .80, .55)))
log('halls')


# ================= concourse furniture =================
CAFE, TREEC, CLOCK = (8.3, -7.2), P_(10.4, -52)[::2], P_(10.2, 226)[::2]
def cafe(cx, cz):
    a = math.degrees(math.atan2(cx, -cz)) + 180; C = (cx, cz)     # opens away from the hall's centre
    ring(D['Wood'], rect_(1.62, 1.95, .10, 1.02), a - 118, a + 118, srgb('#6b4227'), C, 0, .3); ring(D['Metal'], rect_(1.60, 1.97, 0, .10), a - 118, a + 118, BRASS, C, 0, .3); ring(D['Stone'], [(1.45, 1.02), (2.12, 1.02), (2.14, 1.05), (2.12, 1.08), (1.45, 1.08)], a - 120, a + 120, srgb('#e6e0d4'), C, 0, .3)
    for k in range(-8, 9): box(D['Metal'], face_in(1.96, a + k * 14, 0, C), (0, .56, 0), (.02, .86, .02), BRASS, .004)
    ring(D['Glow'], rect_(1.955, 1.97, .96, .985), a - 117, a + 117, AMBER, C, 0, .3)
    for k in (-2, -1, 0, 1, 2): p = P_(2.62, a + k * 30, 0, C); stool(Frame(p), .70, TEAK); lathe(D['Cloth'], Frame(p), [(.165, .70), (.175, .73), (.12, .755), (.01, .76)], RUST, 18); SOLID.append((p[0], p[2], .2))
    for k in (-118, -40, 40, 118): p = P_(1.78, a + k, 0, C); tube(D['Metal'], WORLD, [(p[0], 1.05, p[2]), (p[0], 2.62, p[2])], .025, BRASS, 10)
    for k in range(24):     # striped canopy
        a0, a1 = k * 15, k * 15 + 15; V = [P_(r, q, h, C) for r, h in ((2.75, 2.42), (2.75, 2.60), (1.4, 3.0), (.12, 3.25)) for q in (a0, (a0 + a1) / 2, a1)]; D['Cloth'].add(np.array(V), [[j * 3 + i, j * 3 + i + 1, j * 3 + i + 4, j * 3 + i + 3] for j in range(3) for i in range(2)], [[(i * .3, j * .5), (i * .3 + .3, j * .5), (i * .3 + .3, j * .5 + .5), (i * .3, j * .5 + .5)] for j in range(3) for i in range(2)], CREAM if k % 2 else srgb('#a8452f'))
    lathe(D['Metal'], WORLD, [(.16, 3.18), (.10, 3.32), (.03, 3.40), (.05, 3.46), (.005, 3.52)], BRASS, 14, (cx, 0, cz))
    for k in (-70, 0, 70): p = P_(1.75, a + k, 0, C); tube(D['Metal'], WORLD, [(p[0], 2.6, p[2]), (p[0], 2.12, p[2])], .008, GRAPH, 6); lathe(D['Metal'], WORLD, [(.13, 1.98), (.05, 2.10), (.02, 2.14)], BRASS, 18, (p[0], 0, p[2]), close_bottom=False); ball(D['Glow'], WORLD, (p[0], 2.0, p[2]), .05, SOFT, 10, 7); LAMPS.append(((p[0], 1.86, p[2]), 16, (1, .74, .44)))
    F = face_in(1.75, a + 32, 1.08, C); box(D['Metal'], F, (0, .20, -.03), (.62, .30, .36), BRASS, .05); lathe(D['Metal'], F, [(.17, .34), (.17, .52), (.12, .60), (.03, .66), (.05, .72), (.005, .76)], BRASS, 20, (0, 0, -.03)); [tube(D['Metal'], F, [(x, .12, .15), (x, .10, .24), (x, .05, .26)], .016, GRAPH, 8) for x in (-.16, .16)]; [lathe(D['Ceramic'], F, [(.03, .0), (.042, .05), (.038, .055)], CREAM, 12, (x + .08 * (i % 2), .37 + .055 * (i // 2), -.12 + .05 * (i % 3))) for i in range(5) for x in (-.22, .2)]
    F = face_in(1.75, a - 34, 1.08, C); lathe(D['Ceramic'], F, [(.05, 0), (.03, .06), (.17, .09), (.18, .10)], CREAM, 24); lathe(D['Ceramic'], F, [(.13, .10), (.13, .19), (.01, .20)], srgb('#7a4628'), 24); [ball(D['Ceramic'], F, (math.cos(i) * .09, .215, math.sin(i) * .09), .018, srgb('#c22f3a'), 8, 6) for i in np.arange(0, 6.2, .9)]
    for k, n in ((-10, 3), (12, 2), (-62, 3), (66, 1)): F = face_in(1.88, a + k, 1.08, C); [(lathe(D['Ceramic'], F, [(.055, .0), (.06, .008)], CREAM, 16, (i * .20 - .2, 0, 0)), lathe(D['Ceramic'], F, [(.026, .01), (.04, .06), (.036, .06), (.02, .02)], TEAL if i % 2 else CREAM, 14, (i * .20 - .2, 0, 0))) for i in range(n)]
    F = face_in(1.72, a, 1.08, C); sign('MenuCafe', F.at(0, .02, 0, ry=PI, rx=.12), .46, .32, TEAK); SOLID.extend([(*P_(1.78, a + k * 16, 0, C)[::2], .38) for k in range(-7, 8)])
cafe(*CAFE)
def planter(c, r=1.55):
    ring(D['Stone'], [(r - .16, 0), (r, 0), (r + .03, .30), (r, .52), (r - .16, .52)], 0, 360, srgb('#cfc7b6'), c, 0, .3); ring(D['Metal'], rect_(r - .18, r + .035, .52, .545), 0, 360, BRASS, c, 0, .3); ring(D['Wood'], [(r + .02, .40), (r + .52, .40), (r + .52, .45), (r + .02, .45)], 0, 360, TEAK, c, 0, .3); ring(D['Glow'], rect_(r + .10, r + .14, .33, .36), 0, 360, AMBER, c, 0, .3); [box(D['Metal'], face_in(r + .30, a, 0, c), (0, .20, 0), (.04, .40, .40), GRAPH, .01) for a in range(0, 360, 40)]
    lathe(D['Stone'], WORLD, [(r - .15, .40), (r * .5, .50), (.01, .54)], srgb('#4a3a2a'), 30, (c[0], 0, c[1]), close_bottom=False); SOLID.append((*c, r + .32)); [LAMPS.append((P_(r + .7, a, .25, c), 3, (1, .72, .42))) for a in range(0, 360, 60)]
planter(TREEC); planter(P_(10.6, 128)[::2], 1.2)
def clock(c):
    F = Frame((c[0], 0, c[1])); lathe(D['Metal'], F, [(.36, 0), (.36, .08), (.22, .16), (.13, .34), (.10, .5), (.085, 2.7), (.14, 2.8), (.10, 2.9)], BRASS, 22); box(D['Metal'], F, (0, 3.32, 0), (.86, .86, .86), BRASS, .06); lathe(D['Metal'], F, [(.40, 3.75), (.16, 3.92), (.04, 4.0), (.06, 4.08), (.004, 4.16)], BRASS, 20)
    for i in range(4): G = F.at(0, 3.32, 0, ry=i * PI / 2); lathe(D['Metal'], Frame(G(np.array([[0, 0, .43]]))[0]).at(0, 0, 0) if False else (lambda Q: Q)(frame_along(G, (0, 0, .43), (0, 0, 1))), [(.33, 0), (.37, .0), (.37, .03), (.33, .03)], IVORY, 32, close_bottom=False, close_top=False); quad(D['Dial'], G, [(-.33, -.33, .440), (.33, -.33, .440), (.33, .33, .440), (-.33, .33, .440)], (1, 1, 1)); LAMPS.append((G(np.array([[0, 0, .9]]))[0], 4, (1, .86, .62)))
    SOLID.append((*c, .34))
clock(CLOCK)
for a, nm, w in ((0, 'SignN', 3.3), (90, 'SignE', 2.6), (180, 'SignS', 2.6), (270, 'SignW', 2.4)):
    if a != 90: h = {0: 4.3, 180: 4.4, 270: 3.9}[a]; F = face_in(R - .60, a, h + .42); box(D['Metal'], F, (0, .24, -.03), (w + .16, .62, .06), GRAPH, .015); box(D['Metal'], F, (0, -.09, 0), (w + .2, .035, .10), BRASS, .008); box(D['Metal'], F, (0, .57, 0), (w + .2, .035, .10), BRASS, .008); quad(D[nm], F, [(-w / 2, -.02, .006), (w / 2, -.02, .006), (w / 2, .50, .006), (-w / 2, .50, .006)], (1, 1, 1))
def poster(nm, F): box(D['Metal'], F, (0, .75, -.01), (1.10, 1.60, .05), BRASS, .015); quad(D[nm], F, [(-.5, 0, .017), (.5, 0, .017), (.5, 1.5, .017), (-.5, 1.5, .017)], (1, 1, 1)); LAMPS.append((F(np.array([[0, 1.9, .5]]))[0], 5, (1, .82, .58)))
for nm, k, s, z in (('PosterA', 'S', 1, -2.3), ('PosterB', 'S', -1, -2.3), ('PosterC', 'W', 1, -2.0), ('PosterD', 'W', -1, -2.0)): F, w, h, L = TUN[k]; q = F(np.array([[s * (w - .035), .55, z]]))[0]; n = F.m[0] * -s; poster(nm, Frame(q, np.cross((0, 1, 0), n), (0, 1, 0), n))
tw = Frame((-6.6, 0, 10.6)).at(0, 0, 0, ry=2.4)     # luggage cart
box(D['Metal'], tw, (0, .22, 0), (.72, .04, 1.25), BRASS, .015); [lathe(D['Metal'], frame_along(tw, (x, .10, z), (1, 0, 0)), [(.10, -.02), (.10, .02)], GRAPH, 16) for x in (-.33, .33) for z in (-.48, .48)]
for x in (-.32, .32): tube(D['Metal'], tw, [(x, .22, -.58), (x, 1.35, -.60), (x * .8, 1.62, -.40), (x * .8, 1.62, .40), (x, 1.35, .60), (x, .22, .58)], .018, BRASS, 9)
tube(D['Metal'], tw, [(-.26, 1.62, 0), (.26, 1.62, 0)], .016, BRASS, 8); suitcase(tw.at(0, .23, -.22, ry=.1), (.62, .44, .24), srgb('#7a3b2a')); suitcase(tw.at(.02, .23, .20, ry=-.06), (.66, .40, .26), NAVY); suitcase(tw.at(0, .68, -.05, ry=.3), (.50, .30, .20), srgb('#c99a45')); box(D['Paint'], tw, (.05, 1.06, -.02), (.34, .16, .34), CREAM, .08); SOLID += [(-6.6 + d * math.sin(2.4), 10.6 + d * math.cos(2.4), .42) for d in (-.35, .35)]

# ================= star skiff =================
def skiff(D_, F, gear=True):
    def paint(z, x, y): s = abs(x); return GRAPH if y < -.52 else (RUST if -.12 < y < .10 and z < 3.9 or 4.25 < z < 4.7 else (NAVY if y > .74 else IVORY))
    loft(D_['Ship'], F, [(-4.7, .62, .50, .10, 3.2), (-3.9, 1.05, .78, .06, 3.0), (-2.0, 1.38, .98, .02, 2.7), (.4, 1.36, 1.0, 0, 2.5), (2.2, 1.12, .86, -.04, 2.4), (3.8, .74, .60, -.10, 2.3), (5.0, .36, .32, -.16, 2.1), (5.7, .04, .05, -.20, 2.0)], paint, 40, 5)
    loft(D_['Glass'], F, [(.9, .10, .10, .86, 2), (1.5, .62, .52, .78, 2.2), (2.5, .66, .56, .62, 2.2), (3.4, .46, .40, .40, 2.1), (4.1, .10, .10, .22, 2)], (1, 1, 1), 28, 4)
    for z, w, h, y in ((1.5, .64, .54, .78), (2.5, .68, .58, .62)): tube(D_['Metal'], F, [(w * math.cos(t), y + h * math.sin(t), z) for t in np.linspace(.05, PI - .05, 17)], .022, BRASS, 7)
    tube(D_['Metal'], F, [(0, 1.02, 1.0), (0, 1.33, 1.5), (0, 1.22, 2.5), (0, .82, 3.4), (0, .34, 4.1)], .022, BRASS, 7)
    for s in (-1, 1):
        slab(D_['Ship'], F, [(s * 1.1, 1.2), (s * 1.1, -3.4), (s * 3.2, -4.0), (s * 4.9, -3.9), (s * 4.95, -2.9)], -.16, .10, IVORY, .93); slab(D_['Ship'], F, [(s * 4.0, -3.95), (s * 4.93, -3.92), (s * 4.97, -2.85), (s * 4.1, -2.15)], -.17, .115, RUST, .95)
        G = F.at(s * 4.95, 0, -3.35, rz=-s * .28); slab_ = [(0, -.6), (0, .55), (.0, .55)]; loft(D_['Ship'], G, [(-.75, .03, .5, .62, 2), (-.3, .055, .72, .55, 2), (.3, .05, .5, .32, 2), (.75, .02, .1, .02, 2)], NAVY, 14, 3); ball(D_['Glow'], G, (0, 1.30, -.42), .05, REDL if s < 0 else srgb('#5dff9a'), 9, 6)
        E_ = frame_along(F, (s * 2.35, .10, -3.0), (0, 0, 1)); lathe(D_['Ship'], E_, [(.40, -1.55), (.50, -1.35), (.58, -.4), (.58, .6), (.50, 1.35), (.40, 1.55)], IVORY, 30, close_bottom=False, close_top=False); lathe(D_['Metal'], E_, [(.40, 1.55), (.46, 1.62), (.36, 1.62), (.30, 1.2), (.10, 1.0), (.01, 1.45)], COPPER, 30, close_bottom=False, close_top=False); lathe(D_['Metal'], E_, [(.46, -1.90), (.42, -1.5), (.34, -1.45), (.38, -1.88)], GRAPH, 30, close_bottom=False, close_top=False); lathe(D_['Thrust'], E_, [(.36, -1.56), (.15, -1.52), (.01, -1.50)], CYAN, 26, close_top=False)
        for k in range(12): a = k * PI / 6; box(D_['Metal'], E_, (math.cos(a) * .25, 1.30, math.sin(a) * .25), (.02, .30, .02), BRASS)
        for y in (-.75, .85): lathe(D_['Metal'], E_, [(.585, y - .03), (.60, y), (.585, y + .03)], BRASS, 30, close_bottom=False, close_top=False)
        for z in (-2.9, -2.2, -1.5): lathe(D_['Metal'], frame_along(F, (s * 1.33, .36, z), (s, .18, 0)), [(.17, -.02), (.19, .03), (.13, .05)], BRASS, 20, close_bottom=False, close_top=False); lathe(D_['Porthole'], frame_along(F, (s * 1.33, .36, z), (s, .18, 0)), [(.14, .025), (.01, .035)], SOFT, 16, close_bottom=False)
        tube(D_['Metal'], F, [(s * .55, -.80, -2.6), (s * .75, -.95, -1.2), (s * .6, -.92, .4)], .05, COPPER, 8)
        quad(D_['ShipName'], F, [(s * 1.415, .10, -s * .95 - .2), (s * 1.415, .10, s * .95 - .2), (s * 1.30, .52, s * .95 - .2), (s * 1.30, .52, -s * .95 - .2)][::1], (1, 1, 1)) if False else None
    loft(D_['Ship'], F, [(-4.6, .05, .85, 1.35, 2), (-3.8, .09, .95, 1.10, 2), (-2.6, .07, .45, .95, 2), (-1.6, .02, .08, .90, 2)], RUST, 16, 4); lathe(D_['Thrust'], frame_along(F, (0, .10, -4.72), (0, 0, -1)), [(.42, .0), (.2, -.02), (.01, -.03)], CYAN, 22, close_bottom=False); tube(D_['Metal'], F, [(.35, .95, -.6), (.38, 1.75, -.9)], [.015, .006], BRASS, 6); ball(D_['Glow'], F, (0, -.98, 2.0), .05, SOFT, 8, 6)
    if gear:
        for x, z in ((0, 3.0), (-1.9, -2.7), (1.9, -2.7)): tube(D_['Metal'], F, [(x, -.45, z), (x * 1.04, -1.30, z + .12)], [.075, .055], PEARL, 10); tube(D_['Metal'], F, [(x, -.35, z - .6), (x * 1.02, -.95, z)], .035, GRAPH, 8); lathe(D_['Metal'], F, [(.30, -1.44), (.30, -1.40), (.10, -1.30)], GRAPH, 20, (x * 1.04, 0, z + .12))
        for i in range(6): t = i / 5; box(D_['Metal'], F, (-1.55 - t * 1.35, -.42 - t * .88, .35), (.27, .035, .95), PEARL, .01)
        for q in (-.13, .83): tube(D_['Metal'], F, [(-1.30, -.30, q), (-3.05, -1.40, q)], .03, BRASS, 8); tube(D_['Metal'], F, [(-1.35, .55, q), (-3.0, -.42, q), (-3.0, -1.36, q)], .016, BRASS, 7)
        box(D_['Porthole'], F, (-1.352, .15, .35), (.05, 1.15, .78), AMBER, .02); tube(D_['Metal'], F, [(-1.38, -.46, -.08), (-1.40, .72, -.08), (-1.36, .80, .35), (-1.40, .72, .78), (-1.38, -.46, .78)], .03, BRASS, 8)
SK = (0.6, 33.4); FS = Frame((SK[0], 1.44, SK[1])).at(0, 0, 0, ry=PI - .62); skiff(D, FS); SOLID += [(*FS(np.array([[x, 0, z]]))[0][[0, 2]], r) for x, z, r in ((0, 3.0, .9), (0, 4.4, .6), (0, 1.4, 1.35), (0, -.4, 1.4), (0, -2.2, 1.5), (0, -3.8, 1.3), (-2.3, -3, 1.1), (2.3, -3, 1.1), (-4, -3.3, 1.0), (4, -3.3, 1.0), (-3.3, -1.7, .8), (3.3, -1.7, .8), (-2.2, .35, .62), (-2.9, .35, .55))]

# ================= hangar =================
# end wall with the open bay, held by a force field at run time
for s in (-1, 1): wallq((s * HX, 0, HZ1), (-s * 2.4, 0, 0), (0, HH, 0)) if False else None; plate(D['Panel'], WORLD, *(((-HX, 0, HZ1), (0, HH, 0), (2.4, 0, 0)) if s < 0 else ((HX - 2.4, 0, HZ1), (0, HH, 0), (2.4, 0, 0))), PEARL)
plate(D['Panel'], WORLD, (-HX, HH - 1.5, HZ1), (0, 1.5, 0), (2 * HX, 0, 0), PEARL); BAY = [(-11.6, .02), (-11.6, 8.3), (-10.3, 9.5), (10.3, 9.5), (11.6, 8.3), (11.6, .02)]
sweep(D['Paint'], WORLD, [(x, y, HZ1 - .15) for x, y in BAY], (0, 0, 1), rect_(-.35, .30, -.28, .22), srgb('#d8a02c')); sweep(D['Glow'], WORLD, [(x * .978, y * .978 + .0, HZ1 - .42) for x, y in BAY], (0, 0, 1), rect_(-.03, .03, -.03, .03), CYAN); box(D['Metal'], WORLD, (0, .02, HZ1 - .2), (23.2, .06, .7), GRAPH, .01)
for z in np.arange(HZ0 + 2, HZ1, 4.1):   # portal frames, roof trusses, high-bay lamps
    for s in (-1, 1): box(D['Paint'], WORLD, (s * (HX - .18), HH / 2 - .2, z), (.36, HH - .4, .42), PEARL, .03); box(D['Metal'], WORLD, (s * (HX - .40), 1.0, z), (.05, 2.0, .46), srgb('#d8a02c'), .01); tube(D['Paint'], WORLD, [(s * (HX - .3), HH - 3, z), (s * (HX - 3), HH - .5, z)], .09, PEARL, 8)
    for y in (HH - .25, HH - 1.35): box(D['Paint'], WORLD, (0, y, z), (2 * HX - .4, .14, .20), PEARL, .02)
    for i in range(20): x = -HX + .7 + i * 1.40; tube(D['Paint'], WORLD, [(x, HH - .3, z), (x + .7, HH - 1.3, z)], .035, PEARL, 6, False); tube(D['Paint'], WORLD, [(x + .7, HH - 1.3, z), (x + 1.4, HH - .3, z)], .035, PEARL, 6, False)
    for x in (-7.5, 0, 7.5): lathe(D['Metal'], WORLD, [(.50, HH - 1.95), (.42, HH - 1.72), (.12, HH - 1.55), (.05, HH - 1.35)], GRAPH, 20, (x, 0, z), close_bottom=False); lathe(D['Glow'], WORLD, [(.44, HH - 1.90), (.01, HH - 1.88)], SOFT, 20, (x, 0, z)); LAMPS.append(((x, HH - 2.2, z), 120, (1, .88, .70)))
for s in (-1, 1): box(D['Metal'], WORLD, (s * (HX - .85), HH - 2.35, (HZ0 + HZ1) / 2), (.30, .34, HZ1 - HZ0 - .4), srgb('#c9942c'), .02); [tube(D['Metal'], WORLD, [(s * (HX - .32), y, HZ0 + .3), (s * (HX - .32), y, HZ1 - .4)], q, t, 9) for y, q, t in ((3.6, .10, COPPER), (3.9, .07, SLATE), (4.12, .05, BRASS))]
def shelf(F, w=3.2, h=2.5):
    for x in np.linspace(-w / 2, w / 2, 3):
        for z in (-.28, .28): box(D['Metal'], F, (x, h / 2, z), (.05, h, .05), SLATE, .006)
    for y in (.14, .92, 1.68, 2.42):
        box(D['Metal'], F, (0, y, 0), (w, .035, .62), SLATE, .006); x = -w / 2 + .25
        while x < w / 2 - .25 and y < 2.4:
            q = rnd.random(); s = rnd.uniform(.28, .5)
            if q < .5: box(D['Panel'], F, (x + s / 2, y + .02 + s * .4, 0), (s, s * .8, .46), vary(rnd.choice([PEARL, RUST, TEAL, NAVY, srgb('#c9942c')]), .2), .02); box(D['Metal'], F, (x + s / 2, y + .02 + s * .4, .235), (s * .3, .05, .01), IVORY)
            elif q < .75: lathe(D['Paint'], F, [(.12, y + .02), (.13, y + .05), (.13, y + .36), (.06, y + .42)], vary(rnd.choice([RUST, TEAL, IVORY]), .2), 14, (x + .14, 0, 0)); s = .30
            elif q < .9: crate(F.at(x + .22, y + .02, 0), (.42, .22, .4), None, TEAK); s = .46
            x += s + .08
for x, z, ry in ((-13.2, 24.8, PI / 2), (-13.2, 28.9, PI / 2), (13.2, 37.6, -PI / 2), (13.2, 41.7, -PI / 2)): shelf(Frame((x, 0, z)).at(0, 0, 0, ry=ry)); SOLID += [(x, z + d, .55) for d in (-1.3, -.45, .45, 1.3)]
def bench_work(F):
    box(D['Wood'], F, (0, .90, 0), (3.0, .07, .80), TEAK, .012); [box(D['Metal'], F, (x, .44, z), (.07, .88, .07), GRAPH, .01) for x in (-1.4, 1.4) for z in (-.33, .33)]; box(D['Paint'], F, (.95, .55, 0), (.72, .60, .70), RUST, .02); [box(D['Metal'], F, (.95, .36 + i * .19, .355), (.5, .02, .02), PEARL, .004) for i in range(3)]
    box(D['Wood'], F, (0, 1.75, -.40), (3.0, 1.2, .04), srgb('#7f8a86'), .01)
    for i in range(13): x = -1.35 + i * .22; q = rnd.uniform(.2, .42); box(D['Metal'], F, (x, 1.9 - q / 2 + .2, -.365), (rnd.uniform(.025, .05), q, .018), rnd.choice([PEARL, SLATE, BRASS]), .004); box(D['Paint'], F, (x, 1.78 - q / 2, -.362), (.045, .14, .03), rnd.choice([RUST, NAVY, srgb('#c9942c')]), .008)
    box(D['Metal'], F, (-.9, 1.02, -.05), (.30, .16, .22), TEAL, .02); lathe(D['Metal'], F, [(.05, .94), (.02, 1.0), (.10, 1.14), (.10, 1.18)], BRASS, 14, (-.35, 0, .1)); tube(D['Metal'], F, [(.35, .94, -.25), (.30, 1.35, -.2), (.15, 1.45, .10)], .014, BRASS, 7); lathe(D['Metal'], F, [(.11, 1.38), (.04, 1.47)], RUST, 14, (.13, 0, .12), close_bottom=False); LAMPS.append((F(np.array([[.13, 1.32, .15]]))[0], 9, (1, .78, .5)))
bench_work(Frame((13.0, 0, 26.4)).at(0, 0, 0, ry=-PI / 2)); SOLID += [(13.0, 26.4 + d, .62) for d in (-1.1, -.4, .4, 1.1)]
for x, z, s, t in ((-11.6, 41.6, 1.0, RUST), (-11.5, 43.9, 1.0, TEAL), (-9.4, 42.9, .8, srgb('#c9942c')), (9.6, 23.2, .8, NAVY), (-11.6, 41.7, 1.0, PEARL)):     # cargo pods
    F = Frame((x, 2.0 if t is PEARL else 0, z)).at(0, 0, 0, ry=.05 * x); box(D['Panel'], F, (0, 1.0 * s, 0), (2.0 * s, 1.9 * s, 2.0 * s), t, .10); [box(D['Metal'], F, (a * .98 * s, 1.0 * s, b * .98 * s), (.12, 1.96 * s, .12), GRAPH, .02) for a in (-1, 1) for b in (-1, 1)]; box(D['Paint'], F, (0, 1.25 * s, 1.005 * s), (1.2 * s, .26 * s, .02), IVORY, .005); SOLID.append((x, z, 1.25 * s))
for i, (x, z) in enumerate(((-12.4, 34.0), (-12.4, 35.8), (-12.4, 37.6))):   # propellant tanks
    lathe(D['Paint'], WORLD, [(.10, .25), (.55, .38), (.72, .75), (.72, 2.5), (.55, 2.86), (.10, 3.0)], (IVORY, IVORY, srgb('#d3a03a'))[i], 28, (x, 0, z)); [lathe(D['Metal'], WORLD, [(.725, y - .04), (.745, y), (.725, y + .04)], BRASS, 28, (x, 0, z), close_bottom=False, close_top=False) for y in (.85, 1.65, 2.4)]; [tube(D['Metal'], WORLD, [(x + math.cos(a) * .55, 0, z + math.sin(a) * .55), (x + math.cos(a) * .6, .7, z + math.sin(a) * .6)], .05, GRAPH, 8) for a in (.8, 2.4, 3.9, 5.5)]; SOLID.append((x, z, .85))
rope(WORLD, [(-11.7, .8, 35.8), (-9.8, .05, 36.0), (-7.4, .035, 35.0), (-5.2, .035, 35.9), (-3.4, .4, 35.4), (-2.6, .95, 35.2)], .045, GRAPH); coil(Frame((-10.9, 0, 33.2)), (0, 0, 0), .42, 4, .045, GRAPH)
for c, s in (((8.6, 0, 28.0), 1.0), ((9.4, 0, 28.6), .9)): barrel(Frame(c), s * 1.1, TEAL); SOLID.append((c[0], c[2], .4))
crate(Frame((7.6, 0, 28.9)).at(0, 0, 0, ry=.4), (.9, .6, .7), None, TEAK, True); SOLID.append((7.6, 28.9, .6)); suitcase(Frame((-3.4, 0, 28.8)).at(0, 0, 0, ry=1.2), (.6, .42, .22), RUST); SOLID.append((-3.4, 28.8, .3))
# control booth over the hall door and wall numerals
box(D['Panel'], WORLD, (8.4, 6.7, HZ0 + .7), (6.4, 2.6, 1.4), IVORY, .06); box(D['Window'], WORLD, (8.4, 6.95, HZ0 + 1.405), (5.7, 1.35, .03), SOFT, .01); [box(D['Metal'], WORLD, (8.4 + x, 6.95, HZ0 + 1.43), (.07, 1.4, .05), GRAPH, .01) for x in (-2.86, -1.43, 0, 1.43, 2.86)]; box(D['Metal'], WORLD, (8.4, 5.5, HZ0 + .8), (6.8, .10, 1.9), GRAPH, .02); LAMPS.append(((8.4, 6.5, HZ0 + 2.4), 40, (1, .78, .5)))
quad(D['Seven'], WORLD, [(-5.2, 5.2, HZ0 + .02), (-9.8, 5.2, HZ0 + .02), (-9.8, 9.2, HZ0 + .02), (-5.2, 9.2, HZ0 + .02)][::-1] if False else [(-9.8, 5.2, HZ0 + .02), (-5.2, 5.2, HZ0 + .02), (-5.2, 9.2, HZ0 + .02), (-9.8, 9.2, HZ0 + .02)], (1, 1, 1))
log('hangar')

# ================= garden =================
Gh = lambda x, z: float(gheight(np.array([x]), np.array([z]))[0]); TREE = (-32.4, -1.7); g2 = np.random.default_rng(5)
for i, (x, z, r, sc) in enumerate(((-29.4, 4.05, .62, (1.2, .9, 1)), (-28.3, 4.35, .55, (1, 1.1, .9)), (-27.2, 4.0, .48, (1.1, .8, 1)), (-28.6, 3.95, .42, (1, 1.5, .8)), (-30.6, 3.2, .42, (1.2, .7, 1)), (-26.0, -.9, .36, (1.2, .7, 1)), (-25.7, 2.7, .30, (1, .7, 1.1)), (-29.9, -.9, .34, (1.3, .6, 1)), (-34.6, 6.9, .6, (1.2, .8, 1)), (-24.6, -7.4, .55, (1.1, .8, 1)), (-36.6, -5.6, .5, (1, .9, 1)), (-23.2, 6.4, .45, (1.2, .8, 1)))):
    v, f = boulder((x, Gh(x, z) + r * .22, z), r, sc, 3, i + 2.3); B.surface(f'Rock{i}', v, f, '#8d8678', '', [(0, 0)] * sum(map(len, f)), vertex=True, angle=45) if False else D['Stone'].add(v, f, [[(p[0] + p[2] * .6, p[1] + p[2] * .3) for p in v[q]] for q in f], vary(srgb('#8f887a'), .12))
sheet(D['Fall'], WORLD, lambda u, v: (-28.75 + (u - .5) * .62 * (1 + .25 * v), .98 - (max(0, v - .12) * 1.10), 3.72 - .10 * min(1, v * 6) - .36 * v), 8, 16, (1, 1, 1), 1, 1)
FO = []; tr = np.array([TREE[0], Gh(*TREE) - .1, TREE[1]]); T = [tr + np.array([math.sin(t * 4) * .22 + t * .35, t * 2.4, math.cos(t * 3.2) * .16 - .16]) for t in np.linspace(0, 1, 8)]; tube(D['Bark'], WORLD, T, [.30 * (1 + .8 * math.exp(-t * 7)) * (1 - .42 * t) for t in np.linspace(0, 1, 8)], srgb('#6b5a50'), 13, False); SOLID.append((*TREE, .5))
def twig(p, d, L, r, depth):
    q = p + d * L * .5 + np.array([0, .10 * L, 0]) + g2.normal(size=3) * .05 * L; e = p + d * L + np.array([0, .16 * L, 0]); tube(D['Bark'], WORLD, [p, q, e], [r, r * .8, r * .55], srgb('#6b5a50'), 8 if r > .06 else 5, False)
    if depth == 0: FO.append(e); return
    if depth == 1: FO.append(q)
    for k in range(3 if depth > 1 else 2): a = g2.uniform(0, 6.28); n = d * .75 + np.array([math.cos(a), g2.uniform(-.1, .75), math.sin(a)]) * .62; twig(e, n / np.linalg.norm(n), L * g2.uniform(.62, .8), r * .55, depth - 1)
for k in range(5): a = k * 1.257 + .4; d = np.array([math.cos(a), g2.uniform(.45, .95), math.sin(a)]); twig(T[-1] if k > 1 else T[-2], d / np.linalg.norm(d), g2.uniform(1.0, 1.35), .13, 2)
B.anchors += [('blossom', p.tolist(), float(g2.uniform(.75, 1.05)), float(i)) for i, p in enumerate(FO)]
def ficus(c, h=3.2, n=6):
    y0 = .5; P = [np.array([c[0] + math.sin(t * 5) * .06, y0 + t * h * .55, c[1] + math.cos(t * 4) * .05]) for t in np.linspace(0, 1, 6)]; tube(D['Bark'], WORLD, P, [.11 * (1 - .4 * t) for t in np.linspace(0, 1, 6)], srgb('#85705c'), 10, False)
    for i in range(n): a = i * 2.4; d = np.array([math.cos(a) * .55, .55 + .25 * (i % 2), math.sin(a) * .55]); e = P[-1] + d * h * .30; tube(D['Bark'], WORLD, [P[-1 - (i % 2)], P[-1] + d * h * .14, e], [.05, .035, .02], srgb('#85705c'), 6, False); B.anchors.append(('ficus', e.tolist(), h * .22, float(i)))
    B.anchors.append(('ficus', (P[-1] + [0, h * .30, 0]).tolist(), h * .24, 9.))
ficus(TREEC, 4.2, 8); ficus(P_(10.6, 128)[::2], 3.0, 6)
for c, r in ((TREEC, 1.3), (P_(10.6, 128)[::2], .95)): B.anchors += [(rnd.choice(('fern', 'hydrangea', 'orchid', 'fern')), [c[0] + math.cos(a) * r * .72, .52, c[1] + math.sin(a) * r * .72], float(rnd.uniform(.7, 1.0)), float(a)) for a in np.arange(0, 6.2, 6.28 / (9 * r))]
KIN = ('fern', 'monstera', 'hydrangea', 'orchid', 'grass', 'lavender', 'palm')
for i in range(1700):
    a, r = g2.uniform(0, 6.28), math.sqrt(g2.uniform(0, 1)) * GR_; x, z = GC[0] + r * math.cos(a), GC[1] + r * math.sin(a); isl = r < 4.4; bed = 7.35 < r < GR_ - .35 and abs(z) > 2.9
    if not (isl or bed) or isl and (float(def_p(x, z)) < 3.0 or math.hypot(x - TREE[0], z - TREE[1]) < .6): continue
    q = float(vnoise(np.array([[x * .45, 4, z * .45]]))[0]); k = 'monstera' if q < -.32 else 'fern' if q < -.1 else 'hydrangea' if q < .12 else 'grass' if q < .28 else 'lavender' if q < .42 else 'orchid'
    if bed and r > 8.9 and g2.random() < .25: k = 'palm'
    if g2.random() < (.34 if k in ('monstera', 'palm') else .85 if k == 'grass' else .50): B.anchors.append((k, [x, Gh(x, z), z], float(g2.uniform(.75, 1.15) * (1 if isl else 1.12)), float(g2.uniform(0, 6.28))))
for i in range(34): a = g2.uniform(0, 6.28); q = 2.62 + .1 * g2.random(); x, z = POND[0] + math.cos(a) * q * 1.12, POND[1] + math.sin(a) * q; ball(D['Stone'], Frame((x, Gh(x, z) + .02, z)).at(0, 0, 0, ry=a), (0, 0, 0), g2.uniform(.10, .22), vary(srgb('#a29a8a'), .2), 9, 6, (1.2, .6, .9))
for i in range(9): a = g2.uniform(0, 6.28); q = math.sqrt(g2.random()) * 1.7; B.anchors.append(('lily', [POND[0] + math.cos(a) * q, .0, POND[1] + math.sin(a) * q], float(g2.uniform(.28, .44)), float(a)))
for a in GA[::1]:
    if 75 < a < 105 or 255 < a < 285: continue
    B.anchors.append(('ivy', list(P_(GR_ - .3, a, .5, GC)), float(g2.uniform(2.4, 4.2)), math.radians(a)))
butter = [(-26.6, .9, -5.8)]
log('garden', len(B.anchors))

# ================= outside the glass =================
X_ = Bufs()
ring(D['Panel'], [(R + .4, -.05), (R + 1.4, -1.2), (R + .4, -3.2), (9.5, -6.4), (5.4, -6.6), (5.4, -5.9), (9.2, -5.6), (R - .6, -2.6), (R - .2, -.05)], 0, 360, PEARL, step=1.4)
HRR = 66.0; HP_ = [(HRR + 3.4 * math.cos(t), -8 + 2.5 * math.sin(t)) for t in np.linspace(0, 2 * PI, 13)[:-1]]; ring(D['Panel'], HP_, 0, 360, IVORY, step=2.2)
for q in (HRR - 3.55, HRR + 3.35): ring(D['Metal'], rect_(q, q + .2, -8.35, -7.65), 0, 360, BRASS, step=2.5)
for i in range(300):
    a = i * 1.2 + (i // 7) * .35
    if rnd.random() < .72: box(D['Window'], face_in(HRR - 2.62, a, -6.42), (0, 0, 0), (.62, .34, .5), rnd.choice([SOFT, SOFT, AMBER, CREAM]), .0); 
    if rnd.random() < .5: box(D['Window'], face_in(HRR - 3.38, a + .5, -7.55), (0, 0, 0), (.5, .26, .2), rnd.choice([SOFT, AMBER]), .0)
for a in (45, 135, 225, 315):
    for dx in (-1.1, 1.1): F = face_in(0, a, 0); tube(D['Paint'], F, [(dx, -4.2, -R + 1), (dx, -7.0, -40), (dx, -8.0, -HRR + 3)], .30, PEARL, 9)
    for q in np.arange(R, HRR - 4, 3.0): y = -4.2 - 3.2 * (q - R) / 46; tube(D['Paint'], face_in(0, a), [(-1.1, y, -q), (1.1, y - .2, -q - 1.5)], .09, PEARL, 6, False); tube(D['Paint'], face_in(0, a), [(1.1, y - .2, -q - 1.5), (-1.1, y - .4, -q - 3.0)], .09, PEARL, 6, False)
for a in range(0, 360, 30): F = face_in(HRR, a, -5.4); tube(D['Metal'], F, [(0, 0, 0), (0, 2.6, 0)], [.06, .03], SLATE, 6); ball(D['Glow'], F, (0, 2.7, 0), .16, REDL if a % 60 else SOFT, 8, 6)
for s in (-1, 1):   # solar wings
    F = Frame((-34, -9, s * 58)).at(0, 0, 0, ry=.35 * s, rx=-.30 * s); box(D['Metal'], F, (0, 0, 0), (52, .5, .5), PEARL, .05)
    for i in range(-4, 5):
        if i:
            for q in (-1, 1): plate(D['Solar'], F, (i * 5.4 - 2.4, .1, q * 1.0 if q > 0 else -11.0), (0, 0, 10.0), (4.8, 0, 0), srgb('#16244c'), 1.3)
F = WORLD   # hangar and tunnel shells seen from the hall
plate(D['Panel'], F, (-HX - .5, HH + .5, HZ0 - .5), (0, 0, HZ1 - HZ0 + 1), (2 * HX + 1, 0, 0), PEARL); plate(D['Panel'], F, (-HX - .5, -1, HZ0 - .5), (0, HH + 1.5, 0), (2 * HX + 1, 0, 0), PEARL) if False else None
for x0, x1, y0, y1 in ((-HX - .5, -3.4, -1, HH + .5), (3.4, HX + .5, -1, HH + .5), (-3.4, 3.4, 4.9, HH + .5)): plate(D['Panel'], F, (x0, y0, HZ0 - .5), (0, y1 - y0, 0), (x1 - x0, 0, 0), PEARL)
for s in (-1, 1): plate(D['Panel'], F, *(((-HX - .5, -1, HZ0 - .5), (0, 0, HZ1 - HZ0 + 1), (0, HH + 1.5, 0)) if s < 0 else ((HX + .5, -1, HZ0 - .5), (0, HH + 1.5, 0), (0, 0, HZ1 - HZ0 + 1))), PEARL)
for x in np.arange(-12, 13, 4): box(D['Panel'], F, (x, HH + .8, HZ0 + 10), (1.8, .6, 16), IVORY, .1)
for x in np.arange(-13.2, 13.3, 2.4):     # pilasters and lit cabin windows on the wall the concourse looks at
    if abs(x) > 3.6: box(D['Panel'], F, (x, HH / 2 - .4, HZ0 - .66), (.42, HH + .6, .36), IVORY, .05)
    else: box(D['Panel'], F, (x, (HH + 5.2) / 2, HZ0 - .66), (.42, HH - 5.0, .36), IVORY, .05)
    for y in (6.3, 8.1):
        if x < 12: box(D['Metal'], F, (x + 1.2, y, HZ0 - .53), (1.42, .86, .10), BRASS, .03); box(D['Window'], F, (x + 1.2, y, HZ0 - .59), (1.24, .68, .04), rnd.choice([SOFT, AMBER, SOFT, CREAM]), .0)
for y in (5.3, 9.3): box(D['Metal'], F, (0, y, HZ0 - .62), (2 * HX + .8, .14, .34), BRASS, .02)
box(D['Paint'], F, (0, HH + .4, HZ0 - .5), (2 * HX + 1.2, .5, .5), srgb('#d8a02c'), .04); tube(D['Metal'], F, [(-9, HH + .5, 26), (-9, HH + 6, 26)], [.12, .06], SLATE, 8); G = Frame((-9, HH + 5.2, 26)).at(0, 0, 0, rx=-.5); lathe(D['Paint'], G, [(.10, .0), (1.0, .35), (1.55, .95), (1.50, .95), (.95, .42), (.05, .08)], IVORY, 26, close_top=False); tube(D['Metal'], G, [(0, .1, 0), (0, 1.3, 0)], .03, BRASS, 6); ball(D['Glow'], F, (-9, HH + 6.1, 26), .10, REDL, 8, 6)
for k, (F, w, h, L) in TUN.items():
    if k == 'E': continue
    ov = [(x * 1.12, y * 1.06 + .05) for x, y in [(w, -.4)] + vault_prof(w, h) + [(-w, -.4)]]; n = max(2, int(L / 1.5)); V = [(x, y, -.25 - (L - .4) * j / n) for j in range(n + 1) for x, y in ov]; m = len(ov); D['Panel'].add(F(np.array(V)), [[j * m + i, (j + 1) * m + i, (j + 1) * m + i + 1, j * m + i + 1] for j in range(n) for i in range(m - 1)], [[(i * .5, j * 1.4), (i * .5, j * 1.4 + 1.4), (i * .5 + .5, j * 1.4 + 1.4), (i * .5 + .5, j * 1.4)] for j in range(n) for i in range(m - 1)], PEARL)

# ================= jump gate =================
GATE, GATER = (118.0, 8.0, -16.0), 27.0
GF_ = Frame(GATE).at(0, 0, 0, ry=-PI / 2 - .10)      # local z looks at the promenade
def zring(D_, buf, F, prof, a0, a1, tint, step): ring(D_[buf], prof, a0, a1, tint, (0, 0), 0, step, frame_along(F, (0, 0, 0), (0, 0, 1)))
def gate_body(D_, F):
    zring(D_, 'Panel', F, [(GATER, -2.2), (GATER + 3.2, -2.6), (GATER + 4.6, -1.4), (GATER + 4.6, 1.4), (GATER + 3.2, 2.6), (GATER, 2.2), (GATER - .5, 1.2), (GATER - .5, -1.2)], 0, 360, srgb('#8f939b'), 2.0); zring(D_, 'Glow', F, rect_(GATER - .62, GATER - .5, -.35, .35), 0, 360, CYAN, 1.6)
    for q in (GATER + 3.35,): zring(D_, 'Metal', F, rect_(q, q + .35, 2.3, 2.75), 0, 360, BRASS, 2.0)
    for i in range(24):
        a = i * 15 * PI / 180; G = F.at(0, 0, 0, rz=a); box(D_['Panel'], G, (0, GATER + 2.4, 0), (3.6 if i % 3 else 2.2, 3.4, 6.2), (IVORY, srgb('#a7abb3'), srgb('#a7abb3'))[i % 3], .25); box(D_['Metal'], G, (0, GATER + 4.7, 0), (1.5, 1.2, 3.0), GRAPH, .1); box(D_['Glow'], G, (0, GATER + 1.6, 3.12), (1.1 if i % 3 else .5, .22, .06), CYAN if i % 3 else AMBER)
        for s in (-1, 1): tube(D_['Metal'], G, [(s * .9, GATER + 3.9, 2.9), (s * 1.6 + 1, GATER + 4.9, 1.5), (s * 1.9 + 2, GATER + 4.7, -1.5)], .16, COPPER, 7)
        for k in range(3): box(D_['Metal'], G, (rnd.uniform(-1.4, 1.4), GATER + rnd.uniform(3.2, 4.3), rnd.choice((-1, 1)) * 3.05), (rnd.uniform(.4, 1.1), rnd.uniform(.3, .8), rnd.uniform(.3, .7)), vary(SLATE, .3), .05)
    for i in range(4):
        G = F.at(0, 0, 0, rz=i * PI / 2 + PI / 4); loft(D_['Panel'], frame_along(G, (0, GATER + 4.5, 0), (0, 1, 0)).at(0, 0, 0, rx=-PI / 2), [(0, 2.2, 2.6, 0, 3), (3, 1.8, 2.2, 0, 3), (7, .9, 1.1, 0, 3), (10, .25, .3, 0, 3)], IVORY, 16, 2); ball(D_['Glow'], G, (0, GATER + 14.8, 0), .55, REDL, 10, 7); box(D_['Window'], G, (0, GATER + 8.0, 2.05), (1.4, 1.0, .1), SOFT, .02)
gate_body(D, GF_)
def spin(k):
    d = Bufs(); r = GATER - (2.4 if k == 0 else 4.3); zring(d, 'Panel', WORLD, rect_(r - .55, r + .55, -.6, .6), 0, 360, (PEARL, GRAPH)[k], 1.8); zring(d, 'Glow', WORLD, rect_(r - .60, r - .55, -.12, .12), 0, 360, (AMBER, CYAN)[k], 1.8)
    for i in range((9, 12)[k]): G = WORLD.at(0, 0, 0, rz=i * 2 * PI / (9, 12)[k]); box(d['Metal'], G, (0, r, 0), (2.2, 1.7, 1.7), (BRASS, COPPER)[k], .12); box(d['Glow'], G, (0, r - .2, .88), (.9, .5, .05), CYAN)
    return d
GO = GF_(np.zeros((1, 3)))[0]; GRY = -PI / 2 - .10; B.node('GateSpinA', spin(0), tuple(GO), GRY); B.node('GateSpinB', spin(1), tuple(GO), GRY)

# ================= craft and robots: nodes =================
s1 = Bufs(); skiff(s1, WORLD, False); B.node('Skiff', s1, (60, 34, 60), 0)
def freighter(D_, F):
    box(D_['Metal'], F, (0, 0, -1), (1.0, 1.0, 24), SLATE, .1); loft(D_['Ship'], F, [(10.6, 2.1, 1.9, .3, 4), (13.0, 2.2, 1.9, .3, 4), (15.4, 1.7, 1.4, 0, 3.4), (17.2, .7, .5, -.4, 3)], lambda z, x, y: RUST if .1 < y < .6 else IVORY, 30, 3); box(D_['Porthole'], F, (0, 1.35, 15.2), (2.2, .42, 1.0), SOFT, .1); [ball(D_['Glow'], F, (x, 2.3, 11.4), .14, q, 8, 6) for x, q in ((-1.5, REDL), (1.5, srgb('#5dff9a')))]
    cs = [RUST, TEAL, srgb('#c9942c'), NAVY, PEARL, srgb('#8a4a5c')]
    for i in range(5):
        for x, y in ((-2.05, 1.15), (2.05, 1.15), (-2.05, -1.55), (2.05, -1.55)): t = rnd.choice(cs); box(D_['Panel'], F, (x, y, 7.6 - i * 3.9), (2.9, 2.5, 3.5), vary(t, .15), .12); box(D_['Paint'], F, (x + (1.46 if x > 0 else -1.46), y + .4, 7.6 - i * 3.9), (.03, .5, 1.6), IVORY)
    loft(D_['Ship'], F, [(-15.6, 2.4, 2.1, 0, 4), (-13, 2.9, 2.5, 0, 4), (-11.4, 2.4, 2.0, 0, 4)], IVORY, 30, 3)
    for x, y in ((-1.4, 0), (1.4, 0), (0, 1.35), (0, -1.35)): E_ = frame_along(F, (x, y, -16.2), (0, 0, 1)); lathe(D_['Metal'], E_, [(.95, -1.1), (.75, .0), (.60, .8), (.5, .8), (.62, 0), (.85, -1.08)], GRAPH, 22, close_bottom=False, close_top=False); lathe(D_['Thrust'], E_, [(.80, -.7), (.3, -.5), (.01, -.45)], CYAN, 20, close_top=False)
s2 = Bufs(); freighter(s2, WORLD); B.node('Freighter', s2, (90, 40, 40), 0)
def shuttle(D_, F):
    loft(D_['Ship'], F, [(-3.6, 1.0, .95, 0, 4), (-3.0, 1.35, 1.25, 0, 4), (0, 1.42, 1.32, 0, 3.8), (2.6, 1.35, 1.22, 0, 3.6), (3.8, .95, .85, -.12, 3), (4.4, .4, .35, -.25, 2.5)], lambda z, x, y: srgb('#d3a03a') if y < -.55 else (GRAPH if y < -.40 else IVORY), 32, 4)
    for s in (-1, 1): [box(D_['Porthole'], F, (s * 1.40, .34, -2.3 + i * .92), (.05, .56, .66), SOFT, .02) for i in range(5)]; loft(D_['Ship'], F.at(s * 1.75, -.55, -1.6), [(-1.6, .26, .26, 0, 2), (-1, .38, .38, 0, 2), (.8, .36, .36, 0, 2), (1.5, .10, .10, 0, 2)], GRAPH, 18, 3); lathe(D_['Thrust'], frame_along(F, (s * 1.75, -.55, -3.22), (0, 0, -1)), [(.24, 0), (.01, -.02)], CYAN, 16, close_bottom=False)
    loft(D_['Glass'], F, [(2.7, .9, .3, .55, 3), (3.4, .95, .34, .42, 3), (4.05, .5, .16, .20, 3)], (1, 1, 1), 20, 3); ball(D_['Glow'], F, (0, 1.40, -2.4), .08, REDL, 8, 6)
s3 = Bufs(); shuttle(s3, WORLD); B.node('Shuttle', s3, (70, 30, 20), 0)
def porter(D_, F):
    lathe(D_['Paint'], F, [(.26, .10), (.31, .16), (.31, .30), (.24, .40), (.22, .78), (.27, .92), (.27, 1.06), (.18, 1.14)], IVORY, 28); lathe(D_['Metal'], F, [(.315, .20), (.325, .23), (.315, .26)], BRASS, 28, close_bottom=False, close_top=False); lathe(D_['Metal'], F, [(.275, .97), (.285, .99), (.275, 1.01)], BRASS, 28, close_bottom=False, close_top=False); lathe(D_['Metal'], F, [(.09, 1.12), (.07, 1.20)], GRAPH, 14)
    loft(D_['Paint'], F.at(0, 1.36, 0), [(-.17, .16, .13, 0, 2.6), (-.08, .24, .18, 0, 2.6), (.10, .24, .18, 0, 2.6), (.19, .17, .12, 0, 2.6)], IVORY, 26, 3); loft(D_['Glass'], F.at(0, 1.36, .10), [(0, .20, .135, 0, 2.8), (.085, .19, .125, 0, 2.8), (.105, .12, .07, 0, 2.8)], (1, 1, 1), 22, 2); [ball(D_['Glow'], F, (x, 1.375, .200), .030, CYAN, 12, 8, (1, 1.25, .35)) for x in (-.075, .075)]; tube(D_['Metal'], F, [(0, 1.53, -.02), (0, 1.68, -.04)], .008, BRASS, 6); ball(D_['Glow'], F, (0, 1.695, -.04), .022, AMBER, 8, 6)
    for s in (-1, 1): tube(D_['Metal'], F, [(s * .26, .98, 0), (s * .37, .84, .06), (s * .34, .70, .26)], [.035, .030, .026], SLATE, 9); ball(D_['Paint'], F, (s * .34, .69, .28), .045, RUST, 10, 7); lathe(D_['Metal'], frame_along(F, (s * .24, .10, 0), (1, 0, 0)), [(.10, -.03), (.10, .03)], GRAPH, 18)
    box(D_['Metal'], F, (0, .70, .42), (.62, .025, .36), BRASS, .01); suitcase_(D_, F.at(-.08, .715, .42), (.36, .25, .20), TEAL); lathe(D_['Cloth'], F, [(.14, 1.53), (.135, 1.58), (.10, 1.60), (.01, 1.605)], RUST, 20, (0, 0, .0))
def suitcase_(D_, F, s, t): box(D_['Paint'], F, (0, s[1] / 2, 0), s, t, .03); [box(D_['Cloth'], F, (x * s[0] * .3, s[1] / 2, 0), (.035, s[1] + .01, s[2] + .01), shade(TEAK, .6), .008) for x in (-1, 1)]
s4 = Bufs(); porter(s4, WORLD); B.node('Porter', s4, (2.2, 0, 11.4), .6)
s5 = Bufs(); lathe(s5['Paint'], WORLD, [(.24, .02), (.27, .05), (.27, .10), (.24, .13), (.02, .135)], IVORY, 32); lathe(s5['Metal'], WORLD, [(.272, .06), (.282, .075), (.272, .09)], BRASS, 32, close_bottom=False, close_top=False); ball(s5['Glow'], WORLD, (0, .085, .27), .018, CYAN, 8, 6); B.node('Sweeper', s5, (-3.5, 0, 9.5), 0)
s6 = Bufs(); lathe(s6['Paint'], WORLD, [(.02, -.16), (.12, -.13), (.19, -.04), (.19, .04), (.12, .12), (.02, .15)], IVORY, 26); lathe(s6['Metal'], WORLD, [(.192, -.012), (.24, -.006), (.24, .006), (.192, .012)], BRASS, 26, close_bottom=False, close_top=False); [lathe(s6['Metal'], WORLD, [(.085, -.012), (.10, 0), (.085, .012)], GRAPH, 18, (math.cos(a) * .33, 0, math.sin(a) * .33), close_bottom=False, close_top=False) for a in (.785, 2.356, 3.927, 5.498)]; lathe(s6['Glass'], frame_along(WORLD, (0, 0, .15), (0, 0, 1)), [(.10, 0), (.09, .035), (.01, .055)], (1, 1, 1), 18); ball(s6['Glow'], WORLD, (0, 0, .185), .032, AMBER, 12, 8); B.node('Drone', s6, (-5, 3.0, 5), 0)
s7 = Bufs(); box(s7['Paint'], WORLD, (0, 0, 0), (2 * HX - 1.5, .55, .75), srgb('#c9942c'), .04); [box(s7['Metal'], WORLD, (x, .02, 0), (.5, .34, 1.5), GRAPH, .03) for x in (-HX + .85, HX - .85)]; box(s7['Metal'], WORLD, (-6, -.45, 0), (1.3, .5, 1.1), SLATE, .04); [tube(s7['Metal'], WORLD, [(-6 + x, -.6, 0), (-6 + x * .4, -3.1, 0)], .014, GRAPH, 5) for x in (-.3, .3)]; lathe(s7['Metal'], WORLD, [(.10, -3.4), (.17, -3.3), (.17, -3.1), (.06, -2.98)], srgb('#d8a02c'), 14, (-6, 0, 0)); tube(s7['Metal'], WORLD, [(-6, -3.35, 0), (-6, -3.6, 0), (-5.86, -3.78, 0), (-5.98, -3.92, 0), (-6.14, -3.82, 0)], .035, SLATE, 8); B.node('Crane', s7, (0, HH - 1.95, 41.0), 0)
log('craft')

# ================= light and bake =================
for n_, c, r_, col, e in (('giant', (-300, 330, -900), 300, (1, .72, .50), .55), ('home', (420, -640, 1250), 800, (.35, .55, 1), .35)):   # planet shine
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=4, radius=r_); v = np.array([(q.co[0], q.co[2], -q.co[1]) for q in bm.verts]) + c; f = [[q.index for q in w.verts] for w in bm.faces]; bm.free(); ob = B.proxy(v, f, '#000000', n_); nt = ob.data.materials[0].node_tree; b_ = nt.nodes['Principled BSDF']; b_.inputs['Emission Color'].default_value = (*col, 1); b_.inputs['Emission Strength'].default_value = e
SOLID = [[round(float(v), 2) for v in s] for s in SOLID]; B.anchors[:] = [(k, [round(float(v), 3) for v in p], round(float(s), 3), round(float(r), 3)) for k, p, s, r in B.anchors]
B.extras.update(layout=dict(solid=SOLID, hall=[R, 5.0], garden=[*GC, GR_], pond=list(POND), obs=[*OC, OR_, OY], hangar=[HX, HZ0, HZ1, HH], prom=[PX1, PZ], niche=NX, tree=list(TREE), gate=[*[float(v) for v in GO], GATER, GRY], skiff=[*SK, 1.44, PI - .62], cafe=list(CAFE), clock=list(CLOCK), planters=[list(TREEC), list(P_(10.6, 128)[::2])]))
B.sun(SUN, 4.6, (1, .93, .82), .009); B.emit('Glow', 4.0); B.emit('Window', 2.5); B.emit('Porthole', 1.6); B.emit('Thrust', 3.0)
for k, a in (('Glazing', .04), ('Shade', .75), ('Seven', 0.)): B.material(k).node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = a
for k, b in D.items(): B.detail(k, b, angle=60 if k in ('Fall', 'Cloth') else 38)
for p, w, c in LAMPS: B.lamp(p, w, c, .07)
log('anchors', len(B.anchors), 'lamps', len(LAMPS), 'solids', len(SOLID))
VIEWS = {'arrival': (.0, 0, 14.6, 0, .10), 'core': (5.6, 0, 7.6, 35, .02), 'hall': (-10, 0, 9, -50, .06), 'cafe': (3.4, 0, -10.8, -70, .02), 'observatory': (2.6, OY, -20.6, 16, .10), 'gate': (30.6, 0, 1.0, -90, .08), 'board': (6.0, 0, 1.5, -90, .10), 'docking': (-7.6, 0, 23.4, -146, .04), 'hangar': (9.5, 0, 44, 32, .04), 'garden': (-20.6, 0, 1.0, 84, .05), 'garden2': (-34.6, 0, 4.9, -50, .0), 'deepfield': (-41.6, 0, .9, 84, .04), 'east': (12, 0, 5, 160, .1), 'up': (0, 0, 9, 0, .8), 'skiff': (-5.5, 0, 28.5, -140, .02)}
if '--views' in argv:
    want = opt('--views', 'all').split(','); B.render(VIEWS if want == ['all'] else {k: VIEWS[k] for k in want}, opt('--ev', .0))
else:
    if '--nopano' not in argv: B.panorama((4, 2.0, 9.5))      # the concourse as its own metal sees it
    if '--nobake' not in argv: B.run(3072, 72, {'w': 2048})
