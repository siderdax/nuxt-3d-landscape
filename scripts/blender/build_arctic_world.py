"""Polar-night fjord for the Arctic scene: glacier with an ice cave, research camp, peaks, ice.

    node scripts/blender/export_sky.mjs arctic        (once, needs the dev server)
    blender -b --factory-startup -P scripts/blender/build_arctic_world.py -- [--fast 8] [--views all --out DIR/]

Output: public/models/arctic/arctic-world.glb and the ground lightmap. The fjord runs north to
south; the glacier closes it in the north (-z) and the moon stands just west of it.
"""
import os
_here = os.path.dirname(os.path.abspath(__file__)) + '/'
for _k in ('kit_mesh.py', 'kit_bake.py', 'kit_props.py'): exec(open(_here + _k).read())
import openvdb as vdb
B = Bake('arctic', 'arctic-sky.f32', 1.0)
AZ, EL = math.radians(-17), math.radians(22)
MOON = (math.sin(AZ) * math.cos(EL), math.sin(EL), -math.cos(AZ) * math.cos(EL))
SNOW, ICE, ROCKC, LOG, LOGD = srgb('#e9eff5'), srgb('#9fd0e4'), srgb('#4b4d52'), srgb('#8a5c36'), srgb('#4a3222')
FIRE = (1, .47, .15)
E3 = lambda x, z, k, s=0.0: np.stack([np.asarray(x, float) * k + s, np.full(np.shape(x), s * 1.7), np.asarray(z, float) * k], 1)
def smn(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smx(a, b, k): return -smn(-a, -b, k)

# ================= terrain =================
CABIN, DOME, IGLOO, TENT, FIREP, SLEDGE, MAST = (29.4, 13.2), (37.2, 20.0), (24.6, 26.4), (32.2, 25.4), (27.4, 20.2), (21.4, 11.4), (39.6, 8.6)
PADS = [(*CABIN, 5.2, 5.0, 1.74), (*DOME, 5.0, 4.5, 1.86), (*IGLOO, 3.0, 4.0, 1.70), (*TENT, 2.6, 3.2, 1.74), (*FIREP, 2.8, 3.2, 1.66), (*SLEDGE, 2.4, 3.0, 1.66), (*MAST, 1.6, 3.0, 1.9)]
CAVE = np.array([(10.6, .9, -33.5), (11.0, .9, -40.0), (12.6, .95, -45.0), (16.0, 1.0, -49.5), (17.2, 1.0, -55.5)])
SHELF = (1.0, 17.0, 6.6)                    # fast ice reaching into the fjord: the seals' place
def cx(z): z = np.asarray(z, float); return np.sin(z * .055) * 3.0 + np.sin(z * .021 + 1.2) * 1.6 - smooth(60, 260, z) * 40
def hw(z): z = np.asarray(z, float); return 5.6 + np.sin(z * .08 + .5) * 1.05 + smooth(14, 58, z) * 3.4 + smooth(60, 300, z) * 90
def path_d(x, z):
    P = [[(27.4, 20.2), (22.5, 22.6), (16.5, 25.6), (12.6, 27.4), (12.4, 35.5)], [(16.5, 25.6), (13.4, 20.6), (9.6, 17.4)], [(27.4, 20.2), (22.0, 15.6), (17.5, 8.0), (14.2, -2.0), (12.2, -14.0), (10.8, -26.0), (10.8, -40.0)], [(27.4, 20.2), (29.4, 16.4)], [(27.4, 20.2), (33.4, 20.4)], [(27.4, 20.2), (25.4, 24.0)], [(27.4, 20.2), (31.0, 23.4)]]; d = np.full(np.shape(x), 99.0)
    for L in P:
        for a, b in zip(L, L[1:]): a, b = np.array(a, float), np.array(b, float); t = np.clip(((x - a[0]) * (b - a)[0] + (z - a[1]) * (b - a)[1]) / ((b - a) ** 2).sum(), 0, 1); d = np.minimum(d, np.hypot(x - a[0] - t * (b - a)[0], z - a[1] - t * (b - a)[1]))
    return d
def shore(x, z):
    """metres from the water's edge: land positive"""
    x, z = np.asarray(x, float), np.asarray(z, float); s = np.abs(x - cx(z)) - hw(z) + fbm(E3(x, z, .16, 3), 3) * 1.1 + fbm(E3(x, z, .5, 5), 2) * .25
    return s
def shelf(x, z): x, z = np.asarray(x, float), np.asarray(z, float); return SHELF[2] - np.hypot((x - 6.4) / 1.25, z - SHELF[1]) + fbm(E3(x, z, .45, 9), 3) * .9
def height(x, z):
    x, z = np.asarray(x, float), np.asarray(z, float); s = shore(x, z); east = x > cx(z); drift = fbm(E3(x * .7 + z * .3, z, .085, 11), 4)
    land = 1.15 * smooth(-.1, 1.6, s) + .55 * smooth(1.2, 7, s) + drift * .55 * smooth(2, 10, s) + fbm(E3(x, z, .33, 6), 3, ridged=True) * .16 * smooth(1, 4, s)
    hill = np.where(east, smooth(27, 62, s) * 11, smooth(5, 46, s) * 15); land = land + hill * (.75 + .5 * fbm(E3(x, z, .035, 7), 3)) + smooth(-46, -70, z) * 12 * smooth(-4, 8, s)
    for px, pz, r, b, h in PADS: w = smooth(r + b, r, np.hypot(x - px, z - pz)); land = land + (h - land) * w
    d = path_d(x, z); land = land - .10 * smooth(1.0, .45, d) + .05 * smooth(.6, 1.0, d) * smooth(1.6, 1.0, d)                       # trodden trail with soft banks
    k = smooth(4.2, 2.6, np.abs(x - np.interp(-z, -CAVE[:, 2], CAVE[:, 0]))) * smooth(-30, -36, z); land = land + (1.0 + fbm(E3(x, z, .6, 4), 3) * .10 - land) * k * smooth(-64, -58, z)
    bed = -3.6 * smooth(0, 3.4, -s) - .5 + fbm(E3(x, z, .28, 2), 3) * .5; h = np.where(s > 0, land - .3 * (1 - smooth(0, .5, s)), bed * smooth(0, .5, -s) + -.3 * (1 - smooth(0, .5, -s)))
    f = shelf(x, z); k = smooth(-.12, .16, f) * (s < 3.5); flat = .20 + smooth(.5, 0, f) * -.05 + fbm(E3(x, z, .7, 8), 3) * .045; return np.where(k > 0, np.maximum(h, h * (1 - k) + flat * k), h)
def slope(x, z): e = .15; return np.hypot(height(np.asarray(x, float) + e, z) - height(np.asarray(x, float) - e, z), height(x, np.asarray(z, float) + e) - height(x, np.asarray(z, float) - e)) / (2 * e)
H = lambda x, z: float(height(np.array([x]), np.array([z]))[0])
S = lambda x, z: float(shore(np.array([x]), np.array([z]))[0])
xs, zs = spaced(-62, 66, .36, 2.4, -14, 44), spaced(-72, 72, .36, 2.4, -58, 46)
V, F_ = grid(height, 0, 0, 0, 0, xs, zs); gx, gz = V[:, 0], V[:, 2]; s_, sl = shore(gx, gz), slope(gx, gz); nz_ = fbm(E3(gx, gz, .35, 21), 3)
rock = smooth(.75, 1.25, sl + nz_ * .35) * (s_ > .2); trod = smooth(1.15, .55, path_d(gx, gz) + nz_ * .25)
for px, pz, r in ((*FIREP, 3.4), (*IGLOO, 3.2), (*SLEDGE, 2.8)): trod = np.maximum(trod, smooth(r, r - 1.4, np.hypot(gx - px, gz - pz) + nz_ * .8))
icy = np.maximum(smooth(.0, .5, shelf(gx, gz)) * (s_ < 3) * smooth(3.0, .8, s_ + nz_), smooth(-.5, .2, s_) * smooth(1.6, .5, s_ + nz_ * .5)); icy = np.maximum(icy, smooth(3.6, 2.4, np.abs(gx - np.interp(-gz, -CAVE[:, 2], CAVE[:, 0]))) * smooth(-38, -42, gz) * .8); icy = np.maximum(icy, (s_ < 0) * (shelf(gx, gz) < 0) * 1.0)
rock *= 1 - icy; trod *= (1 - rock) * (1 - icy); W = np.stack([1 - trod - rock - icy, trod, rock, icy], 1).clip(0, 1)
pal = [SNOW, srgb('#dbe3ea'), ROCKC, srgb('#7fb2c6')]; tint = (W[:, :, None] * np.array(pal)[None]).sum(1) * np.where(V[:, 1:2] < -.05, .25, 1)
B.surface('Ground', V, F_, tint[np.concatenate(F_)], '', 'top', weighted=False, angle=80, mask=np.stack([trod, rock, icy], 1)); log('terrain', len(F_), 'quads')

# ---------- peaks: a ring around the walkable valley ----------
def peak(x, z):
    r = np.hypot(x, z); a = np.arctan2(x, -z); base = height(x, z); w = np.stack([fbm(E3(x, z, .010, 40), 3), np.zeros(len(r)), fbm(E3(x, z, .010, 47), 3)], 1) * .55; q = E3(x, z, .0036, 31) + w
    n = np.zeros(len(r)); amp_, wt = 1.0, np.ones(len(r))                                       # ridges carry finer ridges, valleys stay smooth
    for o in range(6): v = (1 - np.abs(vnoise(q * 2.07 ** o + o * 13.1))) ** 1.7 * wt; n += v * amp_; wt = np.clip(v * 1.9, 0, 1); amp_ *= .47
    m = fbm(E3(x, z, .0021, 13), 3); amp = 10 + 135 * smooth(80, 640, r) * (.62 + .75 * smooth(-.4, .5, m)); amp = amp * (1 - .58 * np.exp(-((a - AZ) / .34) ** 2)) * (1 - .35 * np.exp(-((a - .12) / .25) ** 2))
    sea = smooth(-2, 46, np.abs(x - cx(z)) - hw(z)); up = np.maximum(n - .42, 0) * amp * smooth(46, 190, r) * np.where(z > 20, sea, np.maximum(sea, smooth(-55, -90, z)))
    return np.where(r < 60, base, base * smooth(150, 60, r) + (base > 0) * 1.5 * smooth(60, 150, r) + up) - .45 * smooth(66, 52, r) - (up < .4) * (base < 0) * 3 - 14 * smooth(64, 57, np.abs(x - 2)) * smooth(71, 66, np.abs(z))
nr, na = 84, 420; R = 50 * (950 / 50) ** (np.linspace(0, 1, nr + 1) ** .92); A_ = np.linspace(0, 2 * PI, na, endpoint=False); RR, AA = np.meshgrid(R, A_, indexing='ij'); X, Z = (RR * np.sin(AA)).ravel() * 1.0, (-RR * np.cos(AA)).ravel(); X[: na] *= 1.12; Z[: na] *= 1.18
Vp = np.stack([X, peak(X, Z), Z], 1); Fp = [[i * na + j, i * na + (j + 1) % na, (i + 1) * na + (j + 1) % na, (i + 1) * na + j] for i in range(nr) for j in range(na)]; B.surface('Peaks', Vp, Fp, '#c9d4de', angle=70, weighted=False, vertex=True)

# ================= rocks along the shore =================
ROCK = []
def rk(x, z, r, sc=(1, .8, 1), sub=3, sink=.35, y=None): ROCK.append(boulder((x, (H(x, z) if y is None else y) + r * sc[1] * (.62 - sink), z), r, sc, sub, len(ROCK) * 1.37 + 2))
g = np.random.default_rng(4)
for i in range(90):
    z = g.uniform(-34, 58); e = g.random() < .62; x = float(cx(z)) + (1 if e else -1) * (float(hw(z)) + g.uniform(-.4, 1.8)); r = g.uniform(.25, 1.15) ** 1.4 + .1
    if path_d(np.array([x]), np.array([z]))[0] < 1.6 or any(math.hypot(x - a, z - b) < 5.5 for a, b in ((12.4, 27.2), (12.4, 35.4), (9.0, 17.5), (9.6, -20))) or shelf(np.array([x]), np.array([z]))[0] > -.4: continue
    rk(x, z, r, (g.uniform(.9, 1.4), g.uniform(.55, .9), 1), 3 if r > .5 else 2)
for x, z, r in ((17.8, 3.0, 1.3), (19.4, 1.2, .8), (15.6, -12.6, 1.5), (17.2, -14.2, 1.0), (36.0, 31.5, 1.5), (38.2, 30.2, .9), (20.6, 34.0, 1.2), (42.0, 14.6, 1.4), (16.6, -27.0, 2.0), (19.4, -25.2, 1.3), (5.8, -31.0, 1.4), (34.0, 4.0, 1.1)): rk(x, z, r, (1.15, .8, 1), 4 if r > 1.1 else 3)
v, f = merge(ROCK); B.surface('Rock', v, f, '#5a5d63', angle=48, vertex=True); log('rocks', len(f), 'tris')

# ================= glacier and cave: a carved volume =================
VOX = opt('--vox', .32); lo = np.array([-44, -3.2, -70.0]); hi = np.array([42, 25.0, -32.0]); n = np.ceil((hi - lo) / VOX).astype(int); ax = [lo[i] + np.arange(n[i]) * VOX for i in range(3)]; P = np.stack(np.meshgrid(*ax, indexing='ij'), -1).reshape(-1, 3); x, y, z = P.T
front = -38.6 + 3.2 * vnoise(np.stack([x * .07, x * 0, x * 0 + 3], 1)) + 1.5 * vnoise(np.stack([x * .21, y * .03, x * 0 + 8], 1)) - np.maximum(np.abs(x - 2) - 22, 0) ** 1.2 * .10 + smooth(6, 0, np.abs(x - 11)) * 1.0
top = 14.5 + 3.4 * vnoise(np.stack([x * .06, x * 0, z * .06], 1)) + .16 * (-38 - z) - np.maximum(np.abs(x) - 26, 0) * .28 + 2.2 * smooth(-44, -39, z) * fbm(np.stack([x * .32, x * 0, z * .32], 1), 2, ridged=True)
d = smx(z - front + (y - 6) * .06, y - top, 1.2); near = np.abs(d) < 3.4; Q = P[near]; qx, qy, qz = Q.T
flute = fbm(np.stack([qx * .42, qy * .07, qz * .42], 1), 3, ridged=True) * 1.15; band = np.sin(qy * 1.9 + vnoise(Q * .18) * 4) * .10; chop = np.abs(vnoise(Q * [.62, .20, .62] + 5)) * .9; crack = smooth(.16, 0, np.abs(vnoise(np.stack([qx * .26, qy * .035, qz * .26 + 11], 1)))) * 1.5 * smooth(1, 6, qy); fine = fbm(Q * 1.1, 2) * .16
dd = d[near] - flute * .8 + band + chop * .55 + crack - fine; under = smooth(1.4, -.1, np.abs(qy - .1)) * .55 * smooth(-41, -37, qz); d[near] = dd + under
for zc, wd, dep, w0 in ((-45.5, .55, 9, 1.0), (-50.5, .7, 10, 2.0), (-57, .8, 9, 3.0), (-63.5, .7, 9, 4.0)):   # crevasses across the top
    c = np.abs(z - zc - 2.2 * vnoise(np.stack([x * .12, x * 0 + w0, x * 0], 1))) - wd * (smooth(top - dep, top, y)) * smooth(28, 12, np.abs(x + 3)); d = smx(d, -c, .35) if zc < -56 else np.where(np.abs(x - 14) < 9, d, smx(d, -c, .35))
def tunnel(P):
    best = np.full(len(P), 99.0); N = len(CAVE) - 1
    for i in range(N):
        a, b = CAVE[i], CAVE[i + 1]; ab = b - a; t = np.clip(((P - a) @ ab) / (ab @ ab), 0, 1); s = (i + t) / N; r = 2.5 + 1.5 * smooth(.62, 1, s) - .35 * np.sin(s * 9); q = P - a - t[:, None] * ab; h = np.where(q[:, 1] > 0, q[:, 1] / (1.45 + .35 * smooth(.6, 1, s)), q[:, 1] / 1.2)
        best = np.minimum(best, np.sqrt(q[:, 0] ** 2 + h ** 2 + q[:, 2] ** 2) - r)
    return best
m = (np.abs(x - 13) < 11) & (y < 12) & (z < -32) & (z > -64); Q = P[m]; t_ = tunnel(Q); k = np.abs(t_) < 1.6; sc = np.zeros(len(Q)); sc[k] = (np.abs(vnoise(Q[k] * [1.0, .85, .75])) * .55 + fbm(Q[k] * 1.5 + 4, 2) * .16 - .12) ; d[m] = smx(d[m], -(t_ - sc), .5)
sh = np.hypot((x - 17.6 - (y - 4) * .10) / 1.15, z + 56.6) - (.95 + .22 * vnoise(P * [.9, .5, .9]) + .05 * np.maximum(y - 6, 0)); d = np.where(y > 3, smx(d, -sh, .5), d)   # moulin: a shaft up to the moonlight
gr = vdb.FloatGrid(); gr.copyFromArray(d.reshape(n).astype(np.float32)); v, q = gr.convertToQuads(0.0); v = np.asarray(v) * VOX + lo; q = np.asarray(q)
me = bpy.data.meshes.new('g'); me.from_pydata(to_b(v).tolist(), [], q.tolist()); bm = bmesh.new(); bm.from_mesh(me)
if bm.calc_volume(signed=True) < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=.35, use_axis_x=True, use_axis_y=True, use_axis_z=True); co = np.array([p.co[:] for p in bm.verts]); keep = (co[:, 2] > -1.6) & (co[:, 1] < 69.4) & (np.abs(co[:, 0] + 1) < 42.6); bmesh.ops.delete(bm, geom=[p for p, k in zip(bm.verts, keep) if not k], context='VERTS'); bm.to_mesh(me); bm.free()
ob = bpy.data.objects.new('g', me); bpy.context.collection.objects.link(ob); mo = ob.modifiers.new('d', 'DECIMATE'); mo.ratio = min(1, opt('--icetris', 74000) / (2 * len(me.polygons))); me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(ob)
vi = np.array([p.co[:] for p in me.vertices]); ICEV, ICEF = [np.stack([vi[:, 0], vi[:, 2], -vi[:, 1]], 1)], [[list(p.vertices) for p in me.polygons]]; log('glacier', len(me.polygons), 'faces')

# ---------- bergs and floes ----------
def berg(x, z, r, sc, seed, y=-.25):
    v, f = boulder((x, 0, z), r, sc, 4, seed, .55); v[:, 1] = v[:, 1] * 1.0 + y + np.where(v[:, 1] < .35, -.15, 0); ICEV.append(v); ICEF.append(f)
for a in ((-1.4, -22.5, 2.6, (1.1, 1.25, .8), 5.0), (2.2, -28.5, 1.5, (1.2, .9, 1), 7.0), (-4.4, -12.0, 1.2, (1.4, .8, .9), 9.0), (-3.6, 41.0, 2.1, (1.2, 1.1, .9), 12.0), (6.8, 62.0, 4.2, (1.3, 1.0, .9), 15.0), (-10.5, 78.0, 6.0, (1.2, 1.2, 1), 17.0), (-3.2, 3.4, .8, (1.4, .8, 1), 19.0)): berg(*a)
v, f = merge(list(zip(ICEV, ICEF))); B.surface('Ice', v, f, '#8fc6dc', angle=42, vertex=True, weighted=False)
FLOES = []
def floe(x, z, r, name=None, seed=0.0, thick=.34):
    nn, rings = 30, 7; g = np.random.default_rng(int(seed * 10) + 3); ph = g.uniform(0, 6.28, 4); rad = lambda a: r * (1 + .10 * math.sin(2 * a + ph[0]) + .08 * math.sin(3 * a + ph[1]) + .05 * math.sin(5 * a + ph[2]) + .03 * math.sin(9 * a + ph[3])); F = Frame((x, 0, z)); prof = [(0.0, thick + .05), (.45, thick + .06), (.80, thick + .03), (.94, thick - .02), (1.0, thick - .12), (1.03, .02), (.97, -.25), (.80, -.55)]
    V, U = [], [];
    for q, y in prof[1:]:
        for j in range(nn): a = j / nn * 2 * PI; R = rad(a) * q; p = (math.cos(a) * R, y + (.05 * math.sin(a * 4 + ph[1]) * q if y > 0 else 0), math.sin(a) * R); V.append(p)
    V.append((0, thick + .06, 0)); f = [[i * nn + j, i * nn + (j + 1) % nn, (i + 1) * nn + (j + 1) % nn, (i + 1) * nn + j] for i in range(len(prof) - 2) for j in range(nn)] + [[len(V) - 1, (j + 1) % nn, j] for j in range(nn)]; V = np.array(V); b = Buf('Floe'); b.add(V, f, [[(V[i][0], V[i][2] + V[i][1]) for i in g_] for g_ in f], srgb('#dfe9f0'))
    ry = 0.0
    for k in range(int(3 + r)): a, q = g.uniform(0, 6.28), g.uniform(0, .75) * r; c = g.uniform(.08, .2); v2, f2 = boulder((math.cos(a) * q, thick + .05, math.sin(a) * q), c, (1.3, .8, 1), 1, k + seed); b.add(v2, f2, [[(v2[i][0], v2[i][1] + v2[i][2]) for i in g_] for g_ in f2], srgb('#cfe4ee'))
    if name: B.node(name, {'Floe': b}, (x, 0, z), ry)
    FLOES.append([x, z, round(r, 2), name or '']); return b if name is None else None
floe(4.0 + 1.6 - 4.2, 25.2, 2.2, 'Floe0', 1.0); floe(-2.6, 13.6, 1.5, 'Floe1', 2.0, .28); floe(2.4, 32.4, 1.3, 'Floe2', 3.0, .26); floe(1.6, 6.0, 1.6, 'Floe3', 4.0, .3); floe(-1.2, -4.6, 1.9, 'Floe4', 5.0); floe(3.4, -9.6, 1.1, 'Floe5', 6.0, .25)
fl = Buf('Floe')
for i in range(46):
    zf = g.uniform(-36, 70); u = g.uniform(-1, 1); xf = float(cx(zf)) + u * float(hw(zf)) * .86; r = .25 + g.random() ** 2.2 * 1.3
    if any(math.hypot(xf - a, zf - b) < r + c + .5 for a, b, c, _ in FLOES) or (abs(u) < .55 and 18 < zf < 44) or shelf(np.array([xf]), np.array([zf]))[0] > -.8 - r: continue
    b = floe(xf, zf, r, None, i + 9.0, .10 + r * .12)
    base = fl.n; allv = np.concatenate(b.v) + np.array([xf, 0, zf]); fl.v.append(allv); fl.f += [[i_ + base for i_ in q] for q in b.f]; fl.uv += b.uv; fl.c += b.c; fl.n += len(allv)
D['Floe'] = fl

# ================= camp =================
def at_ground(x, z, ry=0.0, dy=0.0): return Frame((x, H(x, z) + dy, z)).at(0, 0, 0, ry=ry)
WD, MT, PT, CL, ST, GW = D['Wood'], D['Metal'], D['Paint'], D['Cloth'], D['Stone'], D['Glow']
def snowcap(F, w, d, h=.16, c=(0, 0, 0), nu=None, bulge=.35, seed=0.0):
    """a pillow of snow lying on a flat w x d top"""
    nu = nu or max(6, int(w / .22)); nv = max(5, int(d / .22))
    def fn(p, q):
        a, b = p * 2 - 1, q * 2 - 1; e = min(1, (1 - abs(a)) * w * .5 / (h * .9), (1 - abs(b)) * d * .5 / (h * .9)); r = math.sqrt(max(0, 1 - (1 - e) ** 2)); o = 1 + .05 * math.sin(p * 9 + seed) * math.sin(q * 7 + seed); return (c[0] + a * (w / 2 + .03 * r), c[1] + h * r * o * (1 + .12 * math.sin(p * w * 2.2 + seed * 3) * math.cos(q * d * 1.9)), c[2] + b * (d / 2 + .03 * r))
    sheet(D['Snow'], F, fn, nu, nv, SNOW, w, d, flip=True)
def icicles(F, p, q, n, L=(.08, .42)):
    p, q = np.array(p, float), np.array(q, float)
    for i in range(n): t = (i + rnd.uniform(.1, .9)) / n; c = p + (q - p) * t; l = rnd.uniform(*L) * (.5 + .5 * abs(math.sin(t * 23))); r = .010 + l * .035; tube(D['Icicle'], F, [c + [0, .02, 0], c - [0, l * .45, 0], c - [0, l, 0]], [r, r * .62, .002], ICE, 6, False)
def window(F, w, h, name='Window', cols=2, rows=2, sill=True, frame='#e8e2d4'):
    fr = srgb(frame); D[name].add(F(np.array([(-w / 2, 0, .02), (w / 2, 0, .02), (w / 2, h, .02), (-w / 2, h, .02)])), [[0, 1, 2, 3]], [[(0, 0), (1, 0), (1, 1), (0, 1)]], (1, 1, 1))
    for s in (-1, 1): box(PT, F, (s * (w / 2 + .05), h / 2, .04), (.10, h + .20, .10), fr, .012)
    for y in (-.05, h + .05): box(PT, F, (0, y, .045), (w + .30, .10, .12), fr, .012)
    for i in range(1, cols): box(PT, F, (-w / 2 + w * i / cols, h / 2, .035), (.035, h, .03), fr, .004)
    for i in range(1, rows): box(PT, F, (0, h * i / rows, .035), (w, .035, .03), fr, .004)
    if sill: snowcap(F, w + .30, .16, .07, (0, 0, .09))
# ---------- cabin ----------
CRY = .16; F = at_ground(*CABIN, CRY); CW, CD, CH, LR = 3.3, 2.5, 2.52, .135    # half width, half depth, wall height, log radius
for q in (-1, 1): box(ST, F, (0, -.06, q * CD), (CW * 2 + .5, .42, .42), srgb('#6b6964'), .04); box(ST, F, (q * CW, -.06, 0), (.42, .42, CD * 2 + .5), srgb('#6b6964'), .04)
OPEN = {('z', 1): [(-.52, .48, 0, 2.16), (-2.55, -1.35, .85, 1.95), (1.35, 2.55, .85, 1.95)], ('z', -1): [(-.6, .6, 1.0, 1.9)], ('x', -1): [(-.75, .75, .85, 1.95)], ('x', 1): [(-.6, .6, .95, 1.9)]}
for k in range(10):
    y = .24 + k * LR * 1.86
    for ax_, s in (('z', 1), ('z', -1), ('x', 1), ('x', -1)):
        half, off = (CW, CD) if ax_ == 'z' else (CD, CW); yy = y + (LR * .93 if ax_ == 'x' else 0); cuts = [(-half - .34, half + .34)]
        for a, b, y0, y1 in OPEN[(ax_, s)]:
            if y0 - .06 < yy < y1 + .06: cuts = [c for p, q in cuts for c in (((p, a), (b, q)) if p < a and q > b else ((p, q),)) if c[1] - c[0] > .15]
        for a, b in cuts: P0, P1 = ((a, yy, s * off), (b, yy, s * off)) if ax_ == 'z' else ((s * off, yy, a), (s * off, yy, b)); pole(F, P0, P1, LR * rnd.uniform(.95, 1.05), vary(LOG, .14), 12)
GH, RIDGE = CH + .16, 1.72
for s in (-1, 1):   # gables
    for k in range(6): y = GH + k * .27; w = CD * (1 - (y - GH + .1) / (RIDGE + .05)); pole(F, (s * CW, y, -w), (s * CW, y, w), LR, vary(LOG, .14), 12) if w > .25 else None
    window(Frame(F(np.array([[s * CW, GH + .32, 0]]))[0], *(np.array([(0, 0, -s), (0, 1, 0), (s, 0, 0)]) @ F.m)).at(0, 0, .14), .5, .5, 'Window', 2, 2, False)
RL = math.hypot(CD + .75, RIDGE + .42); pitch = math.atan2(RIDGE + .42, CD + .75)
for s in (-1, 1):
    G = Frame(F(np.array([[0, GH + RIDGE + .06, 0]]))[0]); u = np.array([0, math.sin(pitch), -s * math.cos(pitch)]); nn = np.array([0, math.cos(pitch), s * math.sin(pitch)]); G.m = np.array([np.cross(u, nn), u, nn]) @ F.m   # local y climbs to the ridge, z out of the roof
    for i in range(30): plank(G, (-CW - .62 + i * (2 * CW + 1.24) / 29, -RL / 2, .02), (.235, RL, .035), LOGD, .006, .2)
    for y in (-.4, -RL * .5, -RL + .25): pole(G, (-CW - .6, y, -.09), (CW + .6, y, -.09), .075, LOGD, 9)
    def roofsnow(p, q, s=s): a = p * 2 - 1; e = min(1, (1 - abs(a)) * 13, q * 11); r = math.sqrt(max(0, 1 - (1 - e) ** 2)); th = .40 * (.82 + .18 * math.sin(p * 13 + s) * math.sin(q * 5 + 1)) * (1 + .15 * math.sin(p * 31 + q * 3)); return (a * (CW + .70 + .05 * r), -RL - .10 + q * (RL + .16) + .05 * math.sin(p * 17) * (1 - q), .04 + th * r)
    sheet(D['Snow'], G, roofsnow, 60, 22, SNOW, 7.8, RL, flip=False); icicles(F, (-CW - .5, GH - .42 + .02, s * (CD + .78)), (CW + .5, GH - .42 + .02, s * (CD + .78)), 34)
lathe(ST, F, [(.40, GH + .7), (.40, GH + RIDGE + .75), (.46, GH + RIDGE + .8), (.46, GH + RIDGE + .92), (.24, GH + RIDGE + .92)], srgb('#66605a'), 4, (1.7, 0, -.7), close_top=False); lathe(D['Snow'], F, [(.47, GH + RIDGE + .92), (.44, GH + RIDGE + 1.02), (.27, GH + RIDGE + 1.05)], SNOW, 12, (1.7, 0, -.7), close_bottom=False, close_top=False)
B.anchors.append(('smoke', [float(v) for v in F(np.array([[1.7, GH + RIDGE + 1.0, -.7]]))[0]], 1, 0))
Z = CD + .02
for i in range(5): box(WD, F, (-.42 + i * .20, 1.10, Z), (.19, 2.08, .06), vary(srgb('#7d2a22'), .10), .008)
for y in (.45, 1.75): box(WD, F, (-.02, y, Z + .045), (.92, .12, .035), srgb('#6a231c'), .008)
for s, x in ((-1, -.60), (1, .56)): box(PT, F, (x, 1.10, Z + .04), (.13, 2.22, .16), srgb('#e8e2d4'), .012)
box(PT, F, (-.02, 2.24, Z + .04), (1.32, .14, .18), srgb('#e8e2d4'), .012); ball(MT, F, (.30, 1.05, Z + .10), .032, BRASS, 10, 7); box(D['Window'], F, (-.02, 1.62, Z + .034), (.34, .34, .02), (1, 1, 1))
for x in (-1.95, 1.95): window(F.at(x, .92, Z + .06), 1.10, .95, 'Window', 3, 2)
window(Frame(F(np.array([[-CW - .08, .92, 0]]))[0], *(np.array([(0, 0, 1), (0, 1, 0), (-1, 0, 0)]) @ F.m)), 1.36, .95, 'Window', 3, 2); window(Frame(F(np.array([[CW + .08, 1.0, 0]]))[0], *(np.array([(0, 0, -1), (0, 1, 0), (1, 0, 0)]) @ F.m)), 1.1, .84, 'Window', 2, 2)
# porch
for i in range(12): plank(F, (0, .06, CD + .28 + i * .145), (3.4, .045, .135), WOODG, .008, .2)
for s in (-1, 1):
    pole(F, (s * 1.6, 0, CD + 1.78), (s * 1.6, 2.32, CD + 1.78), .085, LOG, 10); pole(F, (s * 1.6, 2.36, CD - .1), (s * 1.6, 2.30, CD + 1.95), .07, LOGD, 9); pole(F, (s * 1.6, .95, CD + .2), (s * 1.6, .95, CD + 1.78), .05, LOG, 9)
    for t in np.linspace(.35, 1.6, 6): pole(F, (s * 1.6, .1, CD + t), (s * 1.6, .95, CD + t), .025, LOG, 6, False)
pole(F, (-1.85, 2.38, CD + 1.80), (1.85, 2.38, CD + 1.80), .08, LOGD, 10); G = F.at(0, 2.52, CD + .95, rx=.10)
for i in range(16): plank(G, (-1.95 + i * .26, 0, 0), (.25, .035, 2.25), LOGD, .006, .2)
snowcap(G, 4.15, 2.35, .30, (0, .015, 0), 24); icicles(F, (-1.95, 2.36, CD + 2.06), (1.95, 2.36, CD + 2.06), 20, (.06, .30)); lantern(F.at(1.15, 1.72, CD + 1.55), 4.2, 1.15); lantern(F.at(-1.15, 1.72, CD + 1.55), 4.2, 1.15)
for i in range(2): plank(F, (0, -.05 - i * .13, CD + 2.05 + i * .26), (1.3, .06, .26), WOODG, .01)
for s, x in ((1, 2.95), (1, 3.08)): G = F.at(x, 0, CD + .32, rx=-.10, rz=.03 * (x - 3)); box(PT, G, (0, .95, 0), (.075, 1.9, .018), srgb('#c8502c'), .004); tube(PT, G, [(0, 1.88, 0), (0, 2.02, .03), (0, 2.10, .09)], [.036, .028, .006], srgb('#c8502c'), 6)
for x in (3.35, 3.45): cyl(MT, F.at(x, 0, CD + .3, rx=-.08), (0, 0, 0), (0, 1.25, 0), .009, .009, IRON, 6)
# antlers over the porch
def antler(F, s, k=1.0, tint='#c9b79a'):
    c = srgb(tint); tube(D['Stone'], F, [(s * .03 * k, 0, 0), (s * .22 * k, .10 * k, .10 * k), (s * .38 * k, .34 * k, .06 * k), (s * .34 * k, .62 * k, -.02 * k), (s * .20 * k, .80 * k, .02 * k)], [.022 * k, .02 * k, .017 * k, .013 * k, .004], c, 7)
    for t, e in (((.22, .10, .10), (.20, .20, .34)), ((.36, .28, .07), (.54, .40, .16)), ((.37, .48, .02), (.52, .66, .04)), ((.33, .64, -.02), (.42, .84, -.02))): tube(D['Stone'], F, [tuple(np.array(t) * k * [s, 1, 1]), tuple(np.array(e) * k * [s, 1, 1])], [.014 * k, .004], c, 6)
for s in (-1, 1): antler(F.at(0, 2.95, CD + .20), s, .85)
def woodstack(F, w=2.2, h=1.05, d=.42):
    r = .075; rows = int(h / (r * 1.75))
    for j in range(rows):
        for i in range(int(w / (r * 2.05))):
            x = -w / 2 + r + i * r * 2.05 + (j % 2) * r; q = r * rnd.uniform(.72, 1.0); pole(F, (x, r + j * r * 1.75, -d / 2 + rnd.uniform(-.03, .03)), (x, r + j * r * 1.75, d / 2 + rnd.uniform(-.03, .03)), q, vary(LOGD, .25), 8)
    for s in (-1, 1): pole(F, (s * (w / 2 + .08), 0, 0), (s * (w / 2 + .08), h + .12, 0), .045, LOG, 8)
    snowcap(F, w + .1, d + .08, .15, (0, h + .02, 0))
woodstack(F.at(2.0, 0, -CD - .52)); woodstack(Frame(F(np.array([[CW + .52, 0, .2]]))[0], *(np.array([(0, 0, -1), (0, 1, 0), (1, 0, 0)]) @ F.m)), 2.6, .72)
for p, w in (((-1.95, 1.3, 0), 9), ((1.95, 1.3, 0), 9), ((-1.95, 1.3, CD + 1.0), 3.2), ((1.95, 1.3, CD + 1.0), 3.2), ((-CW - .9, 1.35, 0), 4.5), ((CW + .9, 1.35, 0), 3.0)): LAMPS.append((F(np.array([p]))[0], w, (1, .58, .25)))
G = at_ground(24.4, 16.9, .5)                     # chopping block with an axe
lathe(WD, G, [(.27, 0), (.25, .3), (.25, .44), (.02, .445)], srgb('#b08d5c'), 16); tube(WD, G, [(.05, .46, 0), (.30, .82, .10), (.42, 1.02, .16)], .017, WOOD, 7); box(MT, G.at(.03, .47, -.01, rz=-.6, ry=.4), (0, 0, 0), (.20, .11, .03), srgb('#7d858c'), .006)
for i in range(9): a = rnd.uniform(0, 6.28); q = rnd.uniform(.4, .9); H_ = G.at(math.cos(a) * q, .05, math.sin(a) * q, ry=rnd.uniform(0, 6)); pole(H_, (-.18, 0, 0), (.18, .02, 0), .05, vary(LOG, .2), 7)

# ---------- glass dome ----------
F = at_ground(*DOME, -1.35); DR = 4.1; bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=3, radius=DR); bm.verts.ensure_lookup_table(); iv = np.array([p.co[:] for p in bm.verts])[:, [0, 2, 1]]; fc = [[p.index for p in q.verts][::-1] for q in bm.faces]; bm.free()
up = [q for q in fc if iv[q][:, 1].mean() > .16 and not (iv[q][:, 2].mean() > 3.0 and abs(iv[q][:, 0].mean()) < 1.25 and iv[q][:, 1].mean() < 2.3)]; iv = iv * [1, 1, 1]; iv[:, 1] = np.where(np.abs(iv[:, 1]) < .5, np.maximum(iv[:, 1], 0), iv[:, 1])
eds = {tuple(sorted((q[i], q[(i + 1) % 3]))) for q in up for i in range(3)}
for a, b in eds: tube(MT, F, [iv[a] + [0, .22, 0], iv[b] + [0, .22, 0]], .034, srgb('#d7dade'), 6, False)
for k in {i for e in eds for i in e}: ball(MT, F, tuple(iv[k] + [0, .22, 0]), .062, srgb('#8d949b'), 8, 5)
for q in up:
    c = iv[q].mean(0); w = iv[q] * .992 + [0, .22, 0]; back = c[2] < -1.2 and c[1] < 2.2; name = 'Canvas' if back else 'Pane'; m_ = w.mean(0); w = np.concatenate([w, (w - m_) * .84 + m_, (w - m_) * .42 + m_, m_[None]]) if back else w      # inner rings: the corners sit inside the frame and stay dark
    fs = [[a + i, a + (i + 1) % 3, a + 3 + (i + 1) % 3, a + 3 + i] for a in (0, 3) for i in range(3)] + [[6 + i, 6 + (i + 1) % 3, 9] for i in range(3)] if back else [[0, 1, 2]]
    D[name].add(F(w), fs, [[(w[i][0] + w[i][2] * .4, w[i][1]) for i in f_] for f_ in fs], srgb('#e4e0d6') if back else (1, 1, 1))
    if c[1] > 3.0 and c[2] < 1.4 and rnd.random() < .55: s = (iv[q] - c) * .93 + c; D['Snow'].add(F(np.concatenate([s * 1.004 + [0, .22, 0], (c * 1.022 + [0, .22, 0])[None]])), [[0, 1, 3], [1, 2, 3], [2, 0, 3]], [[(0, 0), (1, 0), (.5, .5)]] * 3, SNOW)
lathe(WD, F, [(DR + .12, 0), (DR + .12, .22), (.02, .22)], WOODG, 44); lathe(D['Snow'], F, [(DR + .85, -.12), (DR + .62, .20), (DR + .34, .40), (DR + .10, .46), (DR - .06, .40)], SNOW, 44, close_bottom=False, close_top=False, wob=.012)
for i in range(16): plank(F, (-2.2 + i * .29, .235, 0), (.28, .02, 2 * math.sqrt(max(.1, (DR - .15) ** 2 - (-2.2 + i * .29) ** 2))), srgb('#a87c4c'), .004, .12)
for s in (-1, 1): box(PT, F, (s * .78, 1.25, DR - .10), (.14, 2.3, .95), srgb('#33424d'), .02)      # entrance frame
box(PT, F, (0, 2.42, DR - .10), (1.70, .14, 1.0), srgb('#33424d'), .02); snowcap(F, 1.75, 1.05, .16, (0, 2.49, DR - .10)); box(D['Pane'], F, (0, 1.30, DR + .18), (1.30, 2.0, .02), (1, 1, 1)); box(WD, F, (0, .1, DR + .55), (1.7, .10, .7), WOODG, .01)
G = F.at(-1.55, .24, -1.35, ry=.7)     # bed with furs
box(WD, G, (0, .16, 0), (1.55, .24, 2.1), srgb('#7a5432'), .02); box(WD, G, (0, .50, -1.03), (1.6, .75, .07), srgb('#7a5432'), .03); box(CL, G, (0, .37, .02), (1.48, .20, 2.0), srgb('#e9e3d6'), .08)
def duvet(p, q): a, b = p * 2 - 1, q; return (a * .82, .50 + .06 * math.sin(p * 11) * math.sin(q * 9) - .30 * max(0, abs(a) - .82) / .18 * 1.0, -.42 + b * 1.48)
sheet(CL, G, duvet, 22, 22, srgb('#7e2f2a'), 1.6, 1.5, flip=True); [box(CL, G, (s * .36, .55, -.74), (.58, .16, .40), srgb('#f1ede4'), .07) for s in (-1, 1)]
def fur(F, w, d, tint, y=.01): sheet(CL, F, lambda p, q: (lambda a, b: (a * w / 2 * (1 + .12 * math.sin(b * 6)), y + .018 * (1 - max(abs(a), abs(b)) ** 6), b * d / 2 * (1 + .10 * math.sin(a * 5))))(p * 2 - 1, q * 2 - 1), 12, 12, tint, w, d, flip=True)
fur(F.at(.6, .25, .6, ry=.4), 2.2, 1.6, srgb('#cfc6b6')); fur(G.at(.15, .575, .55, ry=.5), 1.0, 1.2, srgb('#8a7a66'))
G = F.at(1.9, .25, -1.7); lathe(MT, G, [(.26, .22), (.29, .28), (.29, .78), (.24, .86), (.07, .88)], srgb('#2c2d31'), 18); box(GW, G, (-.10, .48, .275), (.22, .16, .02), (1, .30, .06)); [cyl(MT, G, (math.cos(a) * .2, .24, math.sin(a) * .2), (math.cos(a) * .26, 0, math.sin(a) * .26), .015, .015, IRON, 6) for a in (.6, 2.2, 3.9, 5.5)]
P1 = iv[max(range(len(iv)), key=lambda i: -np.hypot(iv[i][0] - 1.9, iv[i][2] + 1.7) if iv[i][1] > 2 else -99)]; tube(MT, G, [(0, .86, 0), (0, 3.15, 0), (.0, 3.7, 0)], .055, srgb('#3a3c42'), 12); lathe(MT, G, [(.12, 3.72), (.10, 3.85), (.01, 3.92)], IRON, 12)
G = F.at(1.35, .24, 1.35, ry=-2.2); lathe(WD, G, [(.02, .44), (.36, .44), (.36, .48), (.02, .48)], srgb('#8d6238'), 20); cyl(WD, G, (0, 0, 0), (0, .45, 0), .05, .04, LOGD, 9); lantern(G.at(.08, .48, .05), 9, .8, hang=False); [lathe(D['Ceramic'], G, [(.032, .48), (.04, .56), (.034, .56), (.028, .49)], srgb('#c8d4d8'), 12, (-.16, 0, .1 * s), close_top=False) for s in (-1, 1)]
G = F.at(-.2, .24, 1.9, ry=.3)        # telescope on a tripod
for i in range(3): a = i * 2.094; tube(WD, G, [(math.cos(a) * .42, 0, math.sin(a) * .42), (0, 1.12, 0)], [.018, .022], WOOD, 7)
ball(MT, G, (0, 1.16, 0), .06, IRON, 10, 7); T = G.at(0, 1.24, 0, rx=.62); tube(PT, T, [(0, 0, .55), (0, 0, -.62)], .072, srgb('#e6e2d8'), 16); tube(MT, T, [(0, 0, -.60), (0, 0, -.74)], .085, IRON, 16); tube(MT, T, [(0, 0, .55), (0, 0, .70)], [.035, .03], IRON, 12); tube(MT, T, [(.0, .10, .35), (0, .10, .05)], .018, IRON, 8)
LAMPS.append((F(np.array([[.2, 2.0, -.3]]))[0], 9, (1, .62, .32)))

# ---------- igloo ----------
F = at_ground(*IGLOO, 2.55); IR = 2.15; ROWS = 9
for k in range(ROWS):
    a0, a1 = PI / 2 * k / ROWS, PI / 2 * (k + 1) / ROWS; am = (a0 + a1) / 2; ring = 2 * PI * IR * math.cos(am); m = max(1, int(round(ring / .74))) if k < ROWS - 1 else 1
    for i in range(m):
        b0, b1 = (i + (k % 2) * .5) / m * 2 * PI, (i + 1 + (k % 2) * .5) / m * 2 * PI; bm_ = (b0 + b1) / 2
        if abs(math.atan2(math.sin(bm_ - PI / 2), math.cos(bm_ - PI / 2))) < .30 and a1 < .62: continue
        g_ = .022 / (IR * max(.2, math.cos(am))); ga = .011 / IR * 1.3; th = .28 + rnd.uniform(-.012, .012); tint = vary(SNOW, .035); V_, F2 = [], []
        N_ = 5
        for sh_, (rr, ins) in enumerate(((IR + .02, 0), (IR + th - .05, 0), (IR + th, 1))):
            for j in range(N_ + 1):
                for q_ in range(4): t = j / N_; u = q_ / 3; bb = b0 + g_ + (b1 - b0 - 2 * g_) * (t if not ins else .09 + t * .82); aa = a0 + ga + (a1 - a0 - 2 * ga) * (u if not ins else .12 + u * .76); bu = .018 * math.sin(t * PI) * math.sin(u * PI) if ins else 0; V_.append(((rr + bu) * math.cos(aa) * math.cos(bb), (rr + bu) * math.sin(aa) * .98 - .05, (rr + bu) * math.cos(aa) * math.sin(bb)))
        idx = lambda s_, j, q_: s_ * (N_ + 1) * 4 + j * 4 + q_
        for j in range(N_):
            for q_ in range(3): F2.append([idx(2, j, q_), idx(2, j, q_ + 1), idx(2, j + 1, q_ + 1), idx(2, j + 1, q_)])
        rim = [(j, 0) for j in range(N_ + 1)] + [(N_, q_) for q_ in range(1, 4)] + [(j, 3) for j in range(N_ - 1, -1, -1)] + [(0, q_) for q_ in range(2, 0, -1)]
        for s_ in (0, 1):
            for a_, b_ in zip(rim, rim[1:] + rim[:1]): F2.append([idx(s_, *a_), idx(s_ + 1, *a_), idx(s_ + 1, *b_), idx(s_, *b_)])
        V_ = np.array(V_); D['Snow'].add(F(V_), F2, [[(V_[i_][0] + V_[i_][2] * .6, V_[i_][1]) for i_ in q_] for q_ in F2], tint)
lathe(GW, F, [(IR * math.cos(t), IR * math.sin(t) * .98 - .05) for t in np.linspace(0, PI / 2 * .985, 12)], shade(srgb('#ff9a3c'), .20), 40, close_bottom=False)
for k in range(5):   # entrance tunnel: arches of blocks
    zt = IR - .05 + k * .34
    for i in range(7):
        t0, t1 = PI * i / 7, PI * (i + 1) / 7; g_ = .02; V_ = []
        for zz in (zt + .012, zt + .328):
            for rr in (.60, .86):
                for t in (t0 + g_, t1 - g_): V_.append((math.cos(t) * rr, math.sin(t) * rr * 1.12 + .02, zz))
        F2 = [[2, 3, 7, 6], [0, 4, 5, 1], [0, 1, 3, 2], [4, 6, 7, 5], [0, 2, 6, 4], [1, 5, 7, 3]]; V_ = np.array(V_); D['Snow'].add(F(V_), F2, [[(V_[i_][0], V_[i_][1] + V_[i_][2]) for i_ in q_] for q_ in F2], vary(SNOW, .04))
LAMPS.append((F(np.array([[0, .7, .3]]))[0], 7, FIRE)); LAMPS.append((F(np.array([[0, .55, IR + 1.9]]))[0], 1.6, FIRE)); fur(F.at(0, .02, .2), 2.4, 2.4, srgb('#a08a6c')); fur(F.at(0, .03, IR + 1.1), .9, 1.6, srgb('#8a7458')); lantern(F.at(.0, .04, -.6), 1.5, .8, hang=False)
box(D['Snow'], F.at(1.5, .18, IR + 1.0, ry=.5), (0, 0, 0), (.62, .36, .30), SNOW, .03); box(MT, F.at(1.55, .42, IR + 1.02, ry=.2, rx=.5), (0, .1, 0), (.03, .02, .6), srgb('#9aa3aa'), .003); box(WD, F.at(1.55, .42, IR + 1.02, ry=.2, rx=.5), (0, .1, .40), (.035, .03, .22), WOOD, .008)

# ---------- expedition tent, lit from inside ----------
F = at_ground(*TENT, 2.3); TW, TL, TH = 1.35, 1.75, 1.85
def tentwall(s, p, q): t = q; x = s * TW * (1 - t) ** 1.18; return (x, t * TH - .10 * math.sin(p * PI) * t ** 2, (p * 2 - 1) * TL * (1 - .06 * t))
for s in (-1, 1): sheet(D['Tent'], F, lambda p, q, s=s: tentwall(s, p, q), 18, 12, srgb('#d2622a'), 3.5, 2.2, flip=s < 0); sheet(D['Snow'], F, lambda p, q, s=s: (s * (TW + .30 - .38 * q), .02 + .16 * math.sin(q * PI) ** .7, (p * 2 - 1) * (TL + .25)), 16, 6, SNOW, 3.5, .5, flip=s < 0)
sheet(D['Tent'], F, lambda p, q: ((p * 2 - 1) * TW * (1 - q) ** 1.18, q * TH, -TL * (1 - .06 * q)), 12, 12, srgb('#b9531f'), 2.6, 1.9, flip=True)
for s in (-1, 1): sheet(D['Tent'], F, lambda p, q, s=s: (s * (TW * (1 - q) ** 1.18) * (1 - p * (.55 - .35 * q)), q * TH, TL * (1 - .06 * q) + .28 * p * (1 - q)), 7, 12, srgb('#c9591f'), 1.0, 1.9, flip=s < 0)
for z in (-TL, TL): tube(MT, F, [(0, 0, z * .95), (0, TH + .10, z * .94)], .02, srgb('#b8bec4'), 7)
tube(MT, F, [(0, TH + .02, -TL * .94), (0, TH - .06, 0), (0, TH + .02, TL * .94)], .017, srgb('#b8bec4'), 7)
for s in (-1, 1):
    for z in (-1, 1): e = (s * 2.35, .03, z * (TL + .75)); rope(F, [(0, TH + .08, z * TL * .94), e], .007, srgb('#e8d8a0')); cyl(WD, F, (e[0], -.1, e[2]), (e[0] * 1.02, .14, e[2] * 1.02), .018, .014, WOOD, 6)
    rope(F, [(s * TW * .55, TH * .42, 0), (s * 2.3, .03, 0)], .007, srgb('#e8d8a0'))
box(CL, F, (-.45, .12, -.1), (.66, .16, 1.9), srgb('#2f5570'), .07); box(CL, F, (.5, .12, -.1), (.66, .16, 1.9), srgb('#6a7a35'), .07); lantern(F.at(0, .02, .75), 6, .9, hang=False); LAMPS.append((F(np.array([[0, 1.1, 0]]))[0], 5, FIRE)); B.anchors.append(('tent', [float(v) for v in F(np.array([[0, .75, .1]]))[0]], 1, 0))
def pack(F, tint, h=.62): box(CL, F, (0, h / 2, 0), (.36, h, .24), srgb(tint), .09); box(CL, F, (0, h * .36, .15), (.26, h * .4, .12), shade(srgb(tint), .8), .05); tube(CL, F, [(-.20, h + .06, 0), (.20, h + .06, 0)], .085, shade(srgb(tint), .55), 12); [tube(CL, F, [(s * .1, h * .9, .14), (s * .1, h * .3, .20)], .012, IRON, 5) for s in (-1, 1)]
pack(F.at(1.35, .02, TL + .55, ry=-.5), '#c6402f'); pack(F.at(-1.55, .02, TL + .3, ry=.7), '#2f6a86', .55)

# ---------- fire place ----------
F = at_ground(*FIREP); campfire(F, .66, 14, 19); B.anchors.append(('fire', [float(v) for v in F(np.array([[0, .08, 0]]))[0]], 1, 0)); SEATS = []
for i, (a, L) in enumerate(((.35, 1.9), (2.35, 1.8), (4.35, 1.9))):
    q = 2.05; G = F.at(math.cos(a) * q, 0, math.sin(a) * q, ry=-a + PI / 2); pole(G, (-L / 2, .24, 0), (L / 2, .24, 0), .23, vary(LOG, .1), 14); fur(G.at(-.3 + i * .25, .462, 0), .75, .50, srgb(('#cfc6b6', '#8a7a66', '#b8a88c')[i])); snowcap(G, .6, .34, .07, (L / 2 - .34, .44, 0)); SEATS.append((a, L, q))
for i in range(3): a = i * 2.094 + .5; tube(MT, F, [(math.cos(a) * .92, 0, math.sin(a) * .92), (0, 1.62, 0)], .017, IRON, 7)
rope(F, [(0, 1.58, 0), (0, 1.02, 0)], .007, IRON); lathe(MT, F, [(.05, .74), (.13, .77), (.15, .86), (.11, .95), (.05, .97), (.02, 1.0)], srgb('#1d1e21'), 16); tube(MT, F, [(-.12, .93, 0), (-.08, 1.06, 0), (.08, 1.06, 0), (.12, .93, 0)], .008, IRON, 6); tube(MT, F, [(.13, .84, 0), (.21, .93, 0)], [.02, .012], IRON, 7)
for a in (1.4, 3.3): lathe(D['Ceramic'], F, [(.035, .0), (.042, .09), (.036, .09), (.03, .01)], srgb('#c94d36'), 12, (math.cos(a) * 1.5, 0, math.sin(a) * 1.5), close_top=False)

# ---------- snowmobile and sled ----------
F = at_ground(*SLEDGE, -2.35); RED, BLK, GRY = srgb('#c8321f'), srgb('#17181b'), srgb('#8d949b')
def loft(B_, F, secs, tint, seg=16, p=2.6):
    """superellipse sections (z, y centre, half width, half height)"""
    V_, f = [], []
    for z, yc, w, h in secs:
        for j in range(seg): a = j / seg * 2 * PI; c, s = math.cos(a), math.sin(a); V_.append((math.copysign(abs(c) ** (2 / p), c) * w, yc + math.copysign(abs(s) ** (2 / p), s) * h, z))
    for i in range(len(secs) - 1):
        for j in range(seg): k = (j + 1) % seg; f.append([i * seg + j, i * seg + k, (i + 1) * seg + k, (i + 1) * seg + j])
    f += [list(range(seg))[::-1], [(len(secs) - 1) * seg + j for j in range(seg)]]; V_ = np.array(V_); f = [q[::-1] for q in f] if secs[0][0] > secs[-1][0] else f; B_.add(F(V_), f, [[(V_[i][0], V_[i][2] + V_[i][1]) for i in q] for q in f], tint)
loft(PT, F, [(-1.02, .52, .06, .05), (-.96, .54, .22, .12), (-.72, .60, .36, .20), (-.36, .67, .42, .25), (-.02, .72, .40, .26), (.20, .70, .33, .22)], RED, 20); loft(PT, F, [(-.98, .40, .20, .07), (-.6, .42, .37, .12), (-.1, .42, .37, .14), (.25, .42, .32, .12)], BLK, 18)
loft(CL, F, [(.10, .74, .12, .06), (.20, .76, .17, .11), (.62, .77, .18, .10), (.98, .80, .17, .10), (1.32, .82, .15, .08), (1.42, .80, .09, .04)], BLK, 16, 3); loft(PT, F, [(.14, .54, .21, .16), (.9, .56, .22, .14), (1.40, .58, .20, .09), (1.52, .60, .14, .04)], RED, 16, 3)
for s in (-1, 1):
    G = F.at(s * .50, 0, 0); sheet(PT, G, lambda p, q: ((q - .5) * .15, .03 + .30 * max(0, (.16 - p) / .16) ** 1.7 + .02 * abs(q - .5), -1.38 + p * 1.25), 24, 4, BLK, 1.2, .15, flip=True); tube(MT, G, [(0, .06, -.72), (-s * .06, .34, -.62), (-s * .16, .46, -.55)], .022, GRY, 8); tube(MT, G, [(0, .06, -.86), (-s * .20, .42, -.42)], .016, GRY, 7); tube(MT, G, [(-s * .02, .16, -.70), (-s * .10, .44, -.60)], .034, srgb('#d8b23a'), 10); tube(MT, G, [(0, .34, -1.36), (0, .30, -1.10), (0, .10, -.98)], .012, IRON, 6)
    sheet(PT, F, lambda p, q, s=s: (s * (.24 + q * .17), .32 + .02 * q, .0 + p * 1.35), 12, 3, BLK, 1.3, .2, flip=s > 0); ball(GW, F, (s * .15, .72, -.955), .055, srgb('#fff0cc') if s > 0 else srgb('#fff0cc'), 12, 7, (1.2, .8, .5)); box(GW, F, (s * .10, .66, 1.52), (.07, .035, .02), (1, .05, .02))
for i in range(44):    # track
    t = i / 44; per = 2 * 1.25 + 2 * PI * .15; d_ = t * per
    if d_ < 1.25: y, z, a = .03, .16 + d_, 0
    elif d_ < 1.25 + PI * .15: a = (d_ - 1.25) / .15; y, z = .18 - math.cos(a) * .15, 1.41 + math.sin(a) * .15; a = -a
    elif d_ < 2.5 + PI * .15: y, z, a = .33, 1.41 - (d_ - 1.25 - PI * .15), 0
    else: a = (d_ - 2.5 - PI * .15) / .15; y, z = .18 + math.cos(a) * .15, .16 - math.sin(a) * .15; a = -a
    box(CL, F.at(0, y, z, rx=a), (0, 0, 0), (.38, .035, .062), BLK, .004)
for z in (.24, .60, .95, 1.36):
    for s in (-1, 1): tube(MT, F, [(s * .16 - .02, .15 if z not in (.24, 1.36) else .18, z), (s * .16 + .02, .15 if z not in (.24, 1.36) else .18, z)], .085, GRY, 14)
tube(MT, F, [(0, .80, .02), (0, 1.00, .12)], .025, IRON, 8); tube(MT, F, [(-.38, 1.02, .26), (-.20, 1.04, .14), (0, 1.02, .12), (.20, 1.04, .14), (.38, 1.02, .26)], .014, IRON, 8); [tube(CL, F, [(s * .28, 1.03, .20), (s * .40, 1.02, .27)], .022, BLK, 9) for s in (-1, 1)]
sheet(D['Pane'], F, lambda p, q: ((p * 2 - 1) * (.30 - .05 * q), .92 + q * .36, -.34 + q * .26 + .20 * (p * 2 - 1) ** 2), 10, 6, (1, 1, 1), flip=True); box(MT, F, (0, .93, -.02), (.24, .09, .05), IRON, .02); snowcap(F, .24, .9, .05, (0, .865, .75)); tube(MT, F, [(-.17, .62, 1.55), (-.17, .74, 1.66), (.17, .74, 1.66), (.17, .62, 1.55)], .014, IRON, 6)
G = F.at(.1, 0, 3.35, ry=.06)          # freight sled behind it
for s in (-1, 1): tube(WD, G, [(s * .34, .42, -1.32), (s * .34, .16, -1.12), (s * .34, .04, -.85), (s * .34, .03, 1.1)], .026, WOOD, 8); [tube(WD, G, [(s * .34, .03, z), (s * .30, .30, z)], .02, WOOD, 7) for z in (-.7, -.1, .5, 1.0)]; tube(WD, G, [(s * .30, .30, -1.2), (s * .30, .30, 1.1)], .022, WOOD, 7)
for z in np.arange(-1.05, 1.1, .16): plank(G, (0, .325, z), (.66, .02, .11), WOOD, .004)
crate(G.at(0, .34, -.62), (.52, .34, .40), None, srgb('#7f8f5a'), True); crate(G.at(-.04, .34, -.10, ry=.1), (.50, .30, .38), None, WOOD, True); box(CL, G, (0, .50, .62), (.58, .32, .72), srgb('#3b6076'), .09); [lathe(MT, G, [(.13, .34), (.13, .70), (.10, .74), (.03, .75)], srgb('#c23b25'), 14, (.0, 0, -1.02))]; snowcap(G, .54, .40, .06, (0, .70, -.62)); rope(G, [(-.32, .34, .3), (-.2, .70, .45), (.2, .70, .8), (.32, .34, .95)], .009); rope(G, [(-.32, .34, .95), (0, .69, .62), (.32, .34, .3)], .009); tube(MT, G, [(-.3, .36, -1.30), (0, .30, -1.75), (.3, .36, -1.30)], .012, IRON, 6)

# ---------- radio mast, weather post, power ----------
F = at_ground(*MAST, .4); MH = 13.0; legs = [np.array([math.cos(a) * .34, 0, math.sin(a) * .34]) for a in (0, 2.094, 4.189)]
at_h = lambda i, y: legs[i] * (1 - .55 * y / MH) + np.array([0, y, 0])
for i in range(3):
    for k in range(6): cyl(MT, F, at_h(i, MH * k / 6), at_h(i, MH * (k + 1) / 6), .028, .026, srgb('#c23b25') if k % 2 else srgb('#e8e6e0'), 7)
    for k in range(24): y0, y1 = MH * k / 24, MH * (k + 1) / 24; cyl(MT, F, at_h(i, y0), at_h((i + 1) % 3, y1), .011, .011, GRY, 5, False); cyl(MT, F, at_h(i, y0), at_h((i + 1) % 3, y0), .011, .011, GRY, 5, False)
    a = i * 2.094 + 1.0; e = np.array([math.cos(a) * 5.2, 0, math.sin(a) * 5.2]); wy = F(e[None])[0]; e[1] = H(wy[0], wy[2]) - wy[1]
    for h in (MH * .55, MH * .95): rope(F, [at_h(i, h) * [.6, 1, .6], e], .008, IRON)
    cyl(MT, F, e - [0, .3, 0], e + [0, .25, 0], .04, .03, IRON, 7)
cyl(MT, F, (0, MH - .1, 0), (0, MH + 1.2, 0), .02, .008, IRON, 6); ball(D['Beacon'], F, (0, MH + .12, 0), .10, (1, .06, .03), 12, 8); B.anchors.append(('beacon', [float(v) for v in F(np.array([[0, MH + .12, 0]]))[0]], 1, 0)); LAMPS.append((F(np.array([[.4, MH + .1, 0]]))[0], .6, (1, .1, .05)))
def dish(F, r, tint='#dfe3e6'): lathe(PT, F, [(.02, 0), (r * .5, r * .10), (r * .85, r * .30), (r, r * .42), (r * 1.02, r * .42), (r * .86, r * .27), (r * .5, r * .06), (.02, -.03)], srgb(tint), 26); tube(MT, F, [(0, 0, 0), (0, r * .75, 0)], .012, IRON, 6); [tube(MT, F, [(math.cos(a) * r * .95, r * .40, math.sin(a) * r * .95), (0, r * .74, 0)], .006, IRON, 5) for a in (0, 2.1, 4.2)]; lathe(MT, F, [(.04, r * .70), (.05, r * .80), (.02, r * .84)], IRON, 10)
dish(F.at(.25, 5.2, .30, rx=1.25, ry=.5), .62); dish(F.at(-.35, 7.4, .15, rx=1.35, ry=-.8), .42)
for h, a in ((9.4, .4), (10.6, 2.2)): G = F.at(0, h, 0, ry=a); tube(MT, G, [(0, 0, 0), (0, 0, 1.35)], .012, GRY, 6); [tube(MT, G, [(-.32 + k * .03, 0, .25 + k * .22), (.32 - k * .03, 0, .25 + k * .22)], .006, GRY, 5) for k in range(5)]
G = at_ground(41.4, 11.6, -.5); box(PT, G, (0, .75, 0), (.9, 1.1, .6), srgb('#d8dcdf'), .03); box(PT, G, (0, .75, .31), (.78, .96, .02), srgb('#b9c0c5'), .01); [box(MT, G, (0, .9 - k * .09, .325), (.5, .02, .012), IRON) for k in range(5)]; ball(GW, G, (.32, 1.18, .325), .018, (.1, 1, .25), 8, 6); [cyl(MT, G, (sx * .4, 0, sz * .25), (sx * .4, .22, sz * .25), .03, .03, IRON, 7) for sx in (-1, 1) for sz in (-1, 1)]; snowcap(G, .95, .65, .14, (0, 1.30, 0))
rope(WORLD, [F(np.array([[0, .3, 0]]))[0], G(np.array([[0, .5, 0]]))[0]], .015, IRON, .25)
for i in range(3):     # solar panels
    G = at_ground(42.6 - i * .15, 15.0 + i * 1.75, -1.75); [cyl(MT, G, (s * .5, 0, .15), (s * .5, .95 - .0, .05), .022, .022, GRY, 6) for s in (-1, 1)]; T = G.at(0, 1.0, .1, rx=-.75); box(MT, T, (0, 0, 0), (1.55, .98, .035), GRY, .006); [box(D['Glass'], T, (-.57 + a * .38, -.24 + b * .48, .02), (.36, .455, .006), (1, 1, 1)) for a in range(4) for b in range(2)]
G = at_ground(35.6, 9.8, .3); cyl(MT, G, (0, 0, 0), (0, 2.5, 0), .03, .025, GRY, 9); tube(MT, G, [(-.5, 2.3, 0), (.5, 2.3, 0)], .014, GRY, 7); [lathe(PT, G, [(.10, 1.45 + k * .045), (.115, 1.46 + k * .045), (.10, 1.475 + k * .045)], srgb('#f1f1ee'), 16) for k in range(6)]; box(PT, G, (0, 1.05, .10), (.24, .32, .14), srgb('#d8dcdf'), .015)
cups = Bufs(); cc = Frame(); [tube(cups['Metal'], cc, [(0, 0, 0), (math.cos(a) * .16, 0, math.sin(a) * .16)], .006, IRON, 5) or ball(cups['Metal'], cc, (math.cos(a) * .18, 0, math.sin(a) * .18), .042, IRON, 9, 6) for a in (0, 2.094, 4.189)]; pc = G(np.array([[-.5, 2.38, 0]]))[0]; B.node('Cups', cups, tuple(pc)); cyl(MT, G, (-.5, 2.3, 0), (-.5, 2.39, 0), .01, .01, IRON, 6)
vn_ = Bufs(); box(vn_['Metal'], cc, (0, 0, -.02), (.012, .02, .42), IRON); box(vn_['Metal'], cc, (0, .02, .20), (.008, .14, .14), srgb('#c23b25')); pc = G(np.array([[.5, 2.40, 0]]))[0]; B.node('Vane', vn_, tuple(pc)); cyl(MT, G, (.5, 2.3, 0), (.5, 2.4, 0), .01, .01, IRON, 6)

# ---------- things around the camp ----------
def drum(F, tint, h=.88): lathe(MT, F, [(.27, 0), (.285, .02), (.285, h * .32), (.297, h * .34), (.285, h * .36), (.285, h * .64), (.297, h * .66), (.285, h * .68), (.285, h - .02), (.27, h), (.26, h - .02), (.02, h - .02)], srgb(tint), 22)
for x, z, t in ((33.9, 11.2, '#2c5f7c'), (34.5, 10.7, '#b8442c'), (34.6, 11.5, '#2c5f7c'), (34.05, 10.3, '#4a6a3c')): G = at_ground(x, z, x * 3); drum(G, t); lathe(D['Snow'], G, [(.27, .86), (.25, .95), (.14, 1.0), (.01, 1.01)], SNOW, 18, close_bottom=False)
G = at_ground(34.2, 12.4, .5); crate(G, (.8, .5, .55), None, WOOD, True); crate(G.at(.05, .52, 0, ry=.25), (.6, .36, .42), None, srgb('#7f8f5a'), True); snowcap(G.at(.05, .89, 0, ry=.25), .6, .42, .1)
F = at_ground(16.6, 21.6, -.95)       # two kayaks on a rack
for s in (-1, 1): [pole(F, (s * 1.35, 0, q * .5), (s * 1.35, 1.0, q * .12), .045, LOG, 8) for q in (-1, 1)]; pole(F, (s * 1.35, .55, -.55), (s * 1.35, .55, .55), .04, LOG, 8)
for zz, t1, t2 in ((-.28, '#c8502c', '#e8e2d4'), (.34, '#2f6f8c', '#e8e2d4')):
    def ky(u, v, zz=zz): t = u * 2 - 1; w = .27 * max(0, 1 - abs(t) ** 2.3); a = v * 2 * PI; return (t * 2.35, .80 + .13 * abs(t) ** 3 + math.sin(a) * (.05 + .10 * max(0, 1 - abs(t) ** 3)) * (1 if math.sin(a) > 0 else 1.15), zz + math.cos(a) * w)
    sheet(PT, F, lambda p, q: ky(p, q / 2), 34, 9, srgb(t1), flip=True); sheet(PT, F, lambda p, q: ky(p, .5 + q / 2), 34, 9, srgb(t2), flip=True); tube(PT, F, [(math.cos(a) * .40, .955, zz + math.sin(a) * .19) for a in np.linspace(0, 2 * PI, 25)], .022, BLK, 6, False); lathe(CL, F.at(0, .945, zz), [(.36, 0), (.02, .006)], BLK, 20, squash=.5); snowcap(F, 1.0, .22, .05, (1.35, .94, zz))
def signpost(F, names):
    pole(F, (0, -.3, 0), (0, 2.55, 0), .075, WOODG, 11); lathe(D['Snow'], F, [(.10, 2.54), (.09, 2.62), (.01, 2.68)], SNOW, 12)
    for (nm, y, a, w) in names: G = F.at(0, y, 0, ry=a); sign(nm, G.at(w / 2 - .10, 0, .085), w, .24, LOGD); snowcap(G, w + .08, .06, .04, (w / 2 - .10, .30, .085))
signpost(at_ground(18.0, 22.4), [('SignA', 2.12, 1.45, 1.35), ('SignB', 1.78, .35, 1.2), ('SignC', 1.44, 2.75, 1.25), ('SignD', 1.10, -1.0, 1.3)])
F = Frame(at_ground(*CABIN, CRY)(np.array([[0, 2.02, CD + 1.93]]))[0]); F.m = at_ground(*CABIN, CRY).m; sign('SignCamp', F, 1.6, .30, LOGD); [rope(F, [(s * .7, .34, 0), (s * .7, .52, -.08)], .008, IRON) for s in (-1, 1)]
# lantern posts along the trails
POSTS = [(24.0, 18.2), (20.2, 13.6), (17.6, 5.4), (13.0, .4), (15.0, -7.0), (11.2, -15.4), (12.6, -23.0), (8.6, -30.0), (19.6, 24.8), (14.0, 24.6), (11.0, 20.6), (13.9, 32.0), (33.0, 21.9)]
for i, (x, z) in enumerate(POSTS):
    G = at_ground(x, z, i * 1.9); pole(G, (0, -.3, 0), (0, 1.85, 0), .055, WOODG, 9); pole(G, (-.04, 1.72, 0), (.46, 1.80, 0), .03, WOODG, 7); lantern(G.at(.36, 1.32, 0), 3.4, 1.0); lathe(D['Snow'], G, [(.085, 1.85), (.07, 1.92), (.01, 1.96)], SNOW, 10); lathe(D['Snow'], G, [(.36, -.10), (.2, .06), (.07, .12)], SNOW, 14, close_bottom=False, close_top=False)
C0 = at_ground(*CABIN, CRY)(np.array([[-1.9, 2.5, CD + 1.9]]))[0]; pq = at_ground(24.0, 18.2)(np.array([[0, 1.85, 0]]))[0]; pr = at_ground(33.0, 21.9)(np.array([[0, 1.85, 0]]))[0]; C1 = at_ground(*CABIN, CRY)(np.array([[1.9, 2.5, CD + 1.9]]))[0]; strand(C0, pq, .35, 9, WARM, .55, 2); strand(C1, pr, .40, 9, WARM, .55, 2)
rowboat(at_ground(9.6, 13.0, 1.25).at(0, .06, 0, rx=.12), 3.7, 1.3, .6, '#a23a2c', '#e6e2d8', '#33424d'); G = at_ground(9.6, 13.0, 1.25); snowcap(G, 2.0, .7, .12, (-.2, .22, 0))
# in the cave: lanterns, a rope hand line, ladder and boxes
def cave_at(t, off=0.0): z = -34 - t; x = float(np.interp(-z, -CAVE[:, 2], CAVE[:, 0])); return x + off, z
prev = None
for t in np.arange(1.0, 19, 2.6):
    x, z = cave_at(t, -1.55); y = H(x, z); cyl(MT, WORLD, (x, y - .3, z), (x, y + .95, z), .022, .02, srgb('#c8502c'), 8); c = (x, y + .88, z); rope(WORLD, [prev, c], .011, srgb('#d8b23a'), .10) if prev else None; prev = c
CAVEL = []
for t, o in ((3.5, 1.7), (9.5, -1.9), (14.5, 2.0), (19.0, -2.2), (21.5, 1.6)): x, z = cave_at(t, o); lantern(Frame((x, H(x, z), z)), 3.6, 1.1, hang=False); CAVEL.append((x, z))
x, z = cave_at(18.5, 2.2); G = Frame((x, H(x, z), z)).at(0, 0, 0, ry=.5); crate(G, (.7, .4, .5), None, srgb('#7f8f5a'), True); pack(G.at(-.7, 0, .2, ry=.6), '#c6402f'); coil(G, (.0, .43, 0), .2, 4, .016, srgb('#d8b23a'))
for t, y, w in ((-1, 7, 2.2), (4, 4.2, 5), (8.5, 4.0, 7), (13, 4.4, 8), (17.5, 4.8, 10), (22, 4.6, 12)): x, z = cave_at(t); LAMPS.append(((x + .3, H(x, z) + y, z), w, (.16, .56, 1)))
LAMPS.append(((17.4, 9.5, -56.4), 60, (.55, .8, 1)))

# ================= trees =================
def blocked(x, z, r):
    if S(x, z) < 1.8 or path_d(np.array([x]), np.array([z]))[0] < 1.3 + r * .6: return True
    if any(math.hypot(x - p[0], z - p[1]) < p[2] + 1.0 + r for p in PADS): return True
    if any(math.hypot(x - q[0], z - q[1]) < q[2] + r for q in ((12.6, 27.4, 5), (22.0, 23.6, 3.0), (12.4, 35.5, 5), (16.6, 21.6, 3), (18, 22.4, 1.5), (11.8, -10, 4), (41, 14, 3.4), (42, 17, 3), (14, 8, 3))): return True
    return z < -31 and -30 < x < 30
TREES = []
def try_tree(x, z, h):
    if blocked(x, z, h * .16) or any(math.hypot(x - a, z - b) < (h + c) * .15 for a, b, c in TREES): return
    TREES.append((x, z, h))
for x, z, h in ((34.8, 7.2, 8.5), (24.6, 7.6, 7.2), (22.9, 4.9, 5.2), (44.6, 23.6, 8.0), (41.4, 27.6, 7.4), (36.8, 28.6, 6.4), (28.6, 31.6, 8.4), (24.2, 32.6, 5.4), (20.6, 29.8, 6.8), (19.0, 17.8, 5.6), (16.6, 14.6, 4.2), (20.2, -3.6, 7.0), (18.4, -9.4, 5.6), (21.8, -14.8, 7.8), (17.4, -19.8, 6.2), (31.0, 6.0, 6.0), (15.8, 31.2, 4.8)): try_tree(x, z, h)
for i in range(900):
    x, z = (g.uniform(22, 60), g.uniform(-30, 66)) if g.random() < .56 else (g.uniform(-58, -11), g.uniform(-30, 66)); q = vnoise(np.array([[x * .06, 3, z * .06]]))[0]
    if g.random() < .30 + q * .9 and len(TREES) < 190: try_tree(x, z, g.uniform(4.2, 9.2) * (1 - .25 * (g.random() < .3)))
for i, (x, z, h) in enumerate(TREES):
    y = H(x, z); lean = np.array([g.uniform(-.02, .02), 0, g.uniform(-.02, .02)]) * h; tube(D['Bark'], WORLD, [(x, y - .3, z), (x + lean[0] * .4, y + h * .4, z + lean[2] * .4), (x + lean[0], y + h * .97, z + lean[2])], [h * .021 + .03, h * .014 + .015, .01], srgb('#5c4a3c'), 8 if h > 5 else 6, False); B.anchors.append(('spruce', [x, y, z], h, float(g.uniform(0, 6.28)))); lathe(D['Snow'], WORLD, [(.42 + h * .05, -.10), (.26 + h * .02, .08), (.05, .13)], SNOW, 12, (x, y, z), close_bottom=False, close_top=False)
    R_ = h * .17; vv, ff = [], []; [vv.append((x + math.cos(a) * r_, y + yy, z + math.sin(a) * r_)) for r_, yy in ((R_, h * .16), (.05, h * .98)) for a in np.linspace(0, 2 * PI, 8, endpoint=False)]; [ff.append([j, (j + 1) % 8, 8 + (j + 1) % 8, 8 + j][::-1]) for j in range(8)]; B.proxy(vv, ff, '#56655c', 'treeproxy')
far = 0
for i in range(5200):
    r, a = 62 + 330 * g.random() ** 1.5, g.uniform(0, 6.28); x, z = r * math.sin(a), -r * math.cos(a); y = float(peak(np.array([x]), np.array([z]))[0]); y2 = float(peak(np.array([x + 3]), np.array([z + 3]))[0])
    if y < 1.4 or y > 46 or abs(y2 - y) > 4.2 or g.random() > .35 + .9 * vnoise(np.array([[x * .02, 1, z * .02]]))[0] or (-32 < x < 32 and z < -30) or far > 760: continue
    B.anchors.append(('far', [x, y - .4, z], float(g.uniform(6, 11)), float(g.uniform(0, 6.28)))); far += 1
for i in range(420):     # frosted grass and dwarf birch poking through
    x, z = g.uniform(8, 46), g.uniform(-28, 44)
    if S(x, z) < .8 or path_d(np.array([x]), np.array([z]))[0] < .9 or any(math.hypot(x - p[0], z - p[1]) < p[2] + .4 for p in PADS): continue
    k = 'birch' if g.random() < .22 else 'sedge'; B.anchors.append((k, [x, H(x, z) - .03, z], float(g.uniform(.7, 1.25)), float(g.uniform(0, 6.28))))
log('trees', len(TREES), 'far', far)

# ================= obstacles =================
SOLID = [(x, z, .32) for x, z, h in TREES if -14 < x < 48] + [(x, z, .12) for x, z in POSTS] + [(*IGLOO, 2.6), (*FIREP, .95), (*MAST, .6), (16.6, 21.6, 1.0), (18.0, 22.4, .12), (24.4, 16.9, .32), (41.4, 11.6, .7), (34.2, 10.9, .75), (34.2, 12.4, .55), (35.6, 9.8, .2)] + [(42.6 - i * .15, 15.0 + i * 1.75, .8) for i in range(3)] + [(x, z, .2) for x, z in CAVEL]
wf = lambda c, ry, a, b: tuple(Frame((c[0], 0, c[1])).at(0, 0, 0, ry=ry)(np.array([[a, 0, b]]))[0][[0, 2]])
SOLID += [(*wf(CABIN, CRY, a, b), .55) for a in np.arange(-3.1, 3.2, .62) for b in (-2.3, 2.15)] + [(*wf(CABIN, CRY, a, b), .55) for b in np.arange(-1.7, 1.8, .62) for a in (-3.1, 3.1)] + [(*wf(CABIN, CRY, s * 1.6, CD + t), .16) for s in (-1, 1) for t in np.arange(.2, 1.9, .3)]
SOLID += [(*wf(DOME, -1.35, math.cos(a) * 4.15, math.sin(a) * 4.15), .42) for a in np.linspace(PI / 2 + .24, PI / 2 + 2 * PI - .24, 34)] + [(*wf(DOME, -1.35, -1.55 + dx, -1.35 + dz), .55) for dx, dz in ((0, 0), (.5, .6), (-.5, -.6))] + [(*wf(DOME, -1.35, 1.9, -1.7), .42), (*wf(DOME, -1.35, 1.35, 1.35), .4), (*wf(DOME, -1.35, -.2, 1.9), .42)]
SOLID += [(*wf(IGLOO, 2.55, 0, 2.15 + t), .85) for t in (.4, 1.0, 1.5)] + [(*wf(TENT, 2.3, 0, t), 1.3) for t in (-1.1, 0, 1.1)] + [(*wf(SLEDGE, -2.35, 0, t), .55) for t in (-.8, 0, .8, 1.4)] + [(*wf(SLEDGE, -2.35, .1, t), .45) for t in (2.4, 3.0, 3.6, 4.3)]
SOLID += [(FIREP[0] + math.cos(a) * q - math.sin(a) * t, FIREP[1] + math.sin(a) * q + math.cos(a) * t, .24) for a, L, q in SEATS for t in (-.7, -.2, .3, .7)] + [(9.6 + math.cos(1.25) * t, 13.0 - math.sin(1.25) * t, .6) for t in (-1.2, -.4, .4, 1.2)] + [(*cave_at(18.5, 2.2), .55)]
SOLID = [[round(float(v), 2) for v in s] for s in SOLID]

# ================= light and bake =================
B.anchors[:] = [(k, [round(float(v), 3) for v in p], round(float(s), 3), round(float(r), 3)) for k, p, s, r in B.anchors]
B.extras.update(ground=ground_extra(height, -20, 50, -62, 50, .3), layout=dict(rocks=[[round(float(r[0][:, 0].mean()), 2), round(float(r[0][:, 2].mean()), 2), round(float(np.ptp(r[0][:, 0]) * .46), 2)] for r in ROCK if np.ptp(r[0][:, 1]) > .55], solid=SOLID, floes=FLOES, cave=CAVE.tolist(), dome=[*DOME, -1.35, 4.0], cabin=[*CABIN, CRY, CW, CD], shelf=list(SHELF), camp=[list(p) for p in (FIREP, IGLOO, TENT, SLEDGE, MAST)]))
B.sun(MOON, 1.25, (.60, .76, 1.0), .010)
for k in ('Pane',): B.material(k).node_tree.nodes['Principled BSDF'].inputs['Alpha'].default_value = .10
for k in ('Glow', 'Window', 'Beacon'): B.emit(k, 3.0 if k == 'Glow' else 1.2)
for k, b in D.items(): B.detail(k, b, angle=60 if k in ('Snow', 'Floe') else 42)
for p, w, c in LAMPS: B.lamp(p, w, c, .07)
log('anchors', len(B.anchors), 'lamps', len(LAMPS))
if '--views' in argv:
    B.render({'overlook': (12.4, H(12.4, 27.2), 27.2, 12, .06), 'camp': (22.2, H(22.2, 23.4), 23.4, -52, .06), 'cabin': (26.0, H(26, 18.4), 18.4, -32, .05), 'dome': (31.6, H(31.6, 20.6), 20.6, -88, .08), 'igloo': (22.6, H(22.6, 30.2), 30.2, -28, -.04), 'glacier': (9.6, H(9.6, -20), -20, 6, .14), 'cavein': (10.8, H(10.8, -36), -36, -4, .05), 'cave': (15.2, H(15.2, -48.5), -48.5, -28, .16), 'fjord': (9.0, H(9, 17.5), 17.5, 28, -.02), 'south': (12.4, H(12.4, 33), 33, 160, .02), 'west': (9.5, H(9.5, 6), 6, 90, .04)}, opt('--ev', 1.6))
if '--nobake' not in argv: B.run(2048, 72)
