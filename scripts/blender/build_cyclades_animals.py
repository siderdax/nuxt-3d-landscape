"""Donkey and cats for the Cyclades village, as single organic meshes.

Each animal is a signed distance field: muscles, bones and skin folds are round cones and
ellipsoids blended with a smooth minimum, so there are no seams between body, neck, legs and
head. The field is polygonised with OpenVDB, decimated, and coloured per vertex from the same
anatomy (coat, muzzle, dorsal stripe, tabby bands). Eyes are separate glossy balls.

    blender -b --factory-startup -P scripts/blender/build_cyclades_animals.py [-- --render DIR]

Output: public/models/cyclades/cyclades-animals.glb with nodes Donkey, CatSit, CatLoaf, CatWalk.
Models face +Z in three.js space, feet on y = 0. COLOR_0.a carries a soft occlusion term.
"""
import bpy, bmesh, sys, os, math
import numpy as np
import openvdb as vdb
HERE = os.path.dirname(os.path.abspath(__file__)) + '/'
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = os.path.normpath(HERE + '../../public/models/cyclades') + '/cyclades-animals.glb'
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
A = lambda *p: np.array(p, np.float32)


def smin(a, b, k):
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * h * k / 6


class Body:
    """accumulates blended primitives; coordinates are (x right, y up, z forward)"""
    def __init__(self, lo, hi, vox):
        self.lo, self.vox = A(*lo), vox
        n = np.ceil((A(*hi) - self.lo) / vox).astype(int)
        g = [self.lo[i] + np.arange(n[i], dtype=np.float32) * vox for i in range(3)]
        self.P = np.stack(np.meshgrid(*g, indexing='ij'), -1); self.d = np.full(n, 9.0, np.float32)

    def cone(self, a, b, r1, r2, k=0.03, flat=None):
        """capsule with two radii; flat = (axis, factor) squashes it"""
        a, b = A(*a), A(*b); P = self.P
        if flat: s = np.ones(3, np.float32); s[flat[0]] = 1 / flat[1]; P = P * s; a = a * s; b = b * s
        ab = b - a; t = np.clip(((P - a) @ ab) / max(float(ab @ ab), 1e-9), 0, 1)
        d = np.linalg.norm(P - a - t[..., None] * ab, axis=-1) - (r1 + (r2 - r1) * t)
        self.d = smin(self.d, d * (min(1, flat[1]) if flat else 1), k); return self

    def chain(self, pts, rad, k=0.03, flat=None):
        for i in range(len(pts) - 1): self.cone(pts[i], pts[i + 1], rad[i], rad[i + 1], k, flat)
        return self

    def ell(self, c, r, k=0.04, rot=(0, 0, 0), cut=False):
        q = self.P - A(*c)
        for ax, an in enumerate(rot):
            if not an: continue
            cs, sn = math.cos(-an), math.sin(-an); i, j = [(1, 2), (2, 0), (0, 1)][ax]; a, b = q[..., i].copy(), q[..., j].copy(); q[..., i] = a * cs - b * sn; q[..., j] = a * sn + b * cs
        r = A(*r); k0 = np.linalg.norm(q / r, axis=-1); k1 = np.linalg.norm(q / (r * r), axis=-1); d = k0 * (k0 - 1) / np.maximum(k1, 1e-6)
        self.d = -smin(-self.d, d, k) if cut else smin(self.d, d, k); return self

    def both(self, fn):
        for s in (-1, 1): fn(s)
        return self

    def mesh(self, name, tris):
        g = vdb.FloatGrid(); g.copyFromArray(self.d); v, q = g.convertToQuads(0.0)
        v = np.asarray(v) * self.vox + self.lo; me = bpy.data.meshes.new(name); me.from_pydata([(p[0], -p[2], p[1]) for p in v], [], [tuple(int(i) for i in f) for f in q])
        bm = bmesh.new(); bm.from_mesh(me)
        vol = bm.calc_volume(signed=True)
        if vol < 0: bmesh.ops.reverse_faces(bm, faces=bm.faces)
        seen, best = set(), []   # keep the largest shell only
        for v0 in bm.verts:
            if v0 in seen: continue
            st, isl = [v0], []; seen.add(v0)
            while st:
                a = st.pop(); isl.append(a)
                for e in a.link_edges:
                    b = e.other_vert(a)
                    if b not in seen: seen.add(b); st.append(b)
            if len(isl) > len(best):
                bmesh.ops.delete(bm, geom=best, context='VERTS') if best else None; best = isl
            else: bmesh.ops.delete(bm, geom=isl, context='VERTS')
        bmesh.ops.smooth_vert(bm, verts=bm.verts, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
        bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob)
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tris / (2 * len(me.polygons)))
        me = bpy.data.meshes.new_from_object(ob.evaluated_get(bpy.context.evaluated_depsgraph_get())); ob.modifiers.clear(); ob.data = me; me.name = name; me.shade_smooth(); return ob

    def occlusion(self, P, N):
        """distance-field ambient occlusion at surface points"""
        out = np.zeros(len(P))
        for i, h in enumerate((0.02, 0.05, 0.1)):
            q = ((P + N * h - self.lo) / self.vox).round().astype(int); q = np.clip(q, 0, np.array(self.d.shape) - 1); out += np.clip(1 - self.d[q[:, 0], q[:, 1], q[:, 2]] / h, 0, 1) * (0.5, 0.35, 0.3)[i]
        return np.clip(1 - out, 0, 1)


def h3(p): s = np.sin(p @ np.array([127.1, 311.7, 74.7])) * 43758.5453; return s - np.floor(s)
def noise(p):
    i = np.floor(p); f = p - i; f = f * f * (3 - 2 * f); r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): r = r + h3(i + [a, b, c]) * (f[:, 0] if a else 1 - f[:, 0]) * (f[:, 1] if b else 1 - f[:, 1]) * (f[:, 2] if c else 1 - f[:, 2])
    return r
def fbm(p): return noise(p) * .55 + noise(p * 2.1 + 3) * .3 + noise(p * 4.3 + 7) * .15
ss = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))
def mix(c, d, t): return c * (1 - t[:, None]) + np.asarray(d) * t[:, None]
def lin(h): c = np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]); return np.where(c <= .04045, c / 12.92, ((c + .055) / 1.055) ** 2.4)


def material(name, rough):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = rough
    a = m.node_tree.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Col'; m.node_tree.links.new(a.outputs[0], b.inputs['Base Color']); return m
FUR, WET = material('Fur', .85), material('Wet', .12)


def paint(ob, body, fn, mat=FUR):
    me = ob.data; n = len(me.vertices); v = np.empty(n * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); N = np.empty(n * 3); me.vertices.foreach_get('normal', N); N = N.reshape(-1, 3)
    P = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1); Q = np.stack([N[:, 0], N[:, 2], -N[:, 1]], 1); c = fn(P, Q); ao = body.occlusion(P, Q) if body else np.ones(n)
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([np.clip(c, 0, 1), ao[:, None]], 1).astype(np.float32).ravel()); me.materials.append(mat)


def eyes(name, items):
    """items: (centre, radius, forward, iris colour or None, slit)"""
    bm = bmesh.new(); cols = []
    for c, r, f, iris, slit in items:
        s = bmesh.ops.create_uvsphere(bm, u_segments=18, v_segments=14, radius=1); f = A(*f) / np.linalg.norm(A(*f))
        for vert in s['verts']:
            p = A(vert.co[0], vert.co[2], -vert.co[1]); d = float(p @ f); col = np.array([.012, .009, .008])
            if iris is not None:
                side = p - f * d; pup = math.hypot(side[0] * (2.6 if slit else 1.2), side[1] * (0.75 if slit else 1.2)); col = np.where(pup < .46, .008, iris) * (1 if d > .35 else .3)
            cols.append(col); q = A(*c) + p * r; vert.co = (q[0], -q[2], q[1])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); me.shade_smooth()
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([np.array(cols), np.ones((len(cols), 1))], 1).astype(np.float32).ravel()); me.materials.append(WET); return ob


def join(name, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); parts[0].name = name; return parts[0]


# ================= donkey: 1.05 m at the withers, one hind hoof resting =================
B = Body((-.42, -.02, -.98), (.42, 1.62, 1.12), .0095)
B.chain([(0, .83, -.42), (0, .80, -.12), (0, .80, .18), (0, .86, .38)], [.205, .245, .235, .18], .10, (0, .92))
B.ell((0, .70, -.06), (.215, .20, .40), .10)                              # grass belly
B.ell((0, .93, -.44), (.17, .13, .20), .10); B.ell((0, 1.0, .30), (.075, .09, .17), .09)     # croup, withers
B.cone((0, 1.0, -.30), (0, 1.02, .22), .05, .05, .09)                      # spine
B.both(lambda s: B.ell((s * .115, .80, -.46), (.115, .22, .17), .07))       # thighs
B.both(lambda s: B.ell((s * .125, .78, .33), (.085, .20, .13), .06, (.35, 0, 0)))  # shoulders
B.ell((0, .72, .44), (.13, .15, .10), .07)                                # chest
B.chain([(0, .90, .36), (0, 1.08, .56), (0, 1.23, .70)], [.165, .125, .10], .09, (0, .74))   # neck
HX, HY = .0, 1.27
B.chain([(0, 1.27, .72), (0, 1.17, .87), (0, 1.05, 1.0)], [.105, .083, .062], .05, (0, .84))   # skull to muzzle
B.ell((0, 1.23, .80), (.082, .075, .10), .05, (.75, 0, 0)); B.ell((0, 1.035, 1.005), (.062, .058, .062), .035)     # cheeks, soft muzzle
B.ell((0, 1.0, .985), (.045, .03, .045), .025)                             # lower lip
B.both(lambda s: B.ell((s * .076, 1.235, .815), (.024, .02, .034), .02))    # brow ridges
B.both(lambda s: B.ell((s * .036, 1.045, 1.062), (.012, .019, .013), .010, (.5, 0, 0), True))   # nostrils
B.ell((0, 1.012, 1.06), (.05, .004, .05), .012, (.35, 0, 0), True)         # mouth line
def ear(s, lean, yaw):
    base, tip = A(s * .055, 1.345, .665), A(s * (.055 + .12 * lean), 1.60, .60 + yaw)
    m = base * .5 + tip * .5; B.chain([base, base * .72 + tip * .28, m, base * .25 + tip * .75, tip], [.024, .040, .043, .031, .008], .02, None)
    f = A(s * .25, .1, 1); f /= np.linalg.norm(f)
    for t, r in ((.25, .026), (.45, .031), (.65, .026), (.82, .015)): c = base * (1 - t) + tip * t + f * .030; B.ell(c, (r, .05, .022), .012, (0, 0, -s * .3 * lean), True)
ear(-1, 1.0, .0); ear(1, .55, -.05)
B.chain([(0, 1.36, .64), (0, 1.30, .58), (0, 1.18, .46), (0, 1.06, .34)], [.022, .036, .036, .02], .022, (0, .6))   # upright mane
B.ell((0, 1.355, .735), (.026, .045, .035), .02)                          # forelock
def fore(s, dz): 
    x = s * .118
    B.chain([(x, .66, .33), (x, .47, .345 + dz * .4), (x, .44, .35 + dz * .5), (x, .22, .345 + dz), (x, .145, .345 + dz), (x, .07, .385 + dz)], [.088, .053, .056, .037, .046, .040], .025)
    B.cone((x, .06, .39 + dz), (x, .0, .41 + dz), .042, .054, .012)
fore(-1, 0.02); fore(1, -.03)
def hind(s, rest):
    x = s * .115; z = rest
    B.chain([(x, .74, -.45), (x, .55, -.47 + z * .3), (x, .43, -.60 + z * .5), (x, .39, -.605 + z * .55), (x, .22, -.565 + z), (x, .15, -.56 + z), (x, .075, -.525 + z)], [.128, .084, .053, .055, .040, .047, .040], .03)
    B.cone((x, .055, -.52 + z), (x, .0, -.50 + z), .038, .048, .012)
hind(-1, 0); hind(1, .10)
B.chain([(0, .98, -.63), (0, .90, -.71), (0, .70, -.735), (0, .52, -.73)], [.040, .026, .019, .019], .03)
B.chain([(0, .53, -.73), (0, .42, -.73), (0, .30, -.725)], [.022, .040, .014], .02)              # tail tuft
B.d[..., :] = np.maximum(B.d, -(B.P[..., 1] - .0))
def donkey_coat(P, N):
    x, y, z = P.T; t = fbm(P * 9); streak = fbm(P * [70, 22, 40])
    c = np.tile(lin('#86786c'), (len(P), 1)) * (.78 + .5 * t)[:, None]; c = mix(c, lin('#a08e7c'), ss(.4, .8, fbm(P * 3 + 5)) * .5)
    pale = np.maximum(ss(.70, .56, y) * ss(.17, .05, abs(x)) * (abs(z) < .45), ss(.35, .9, -N[:, 1]) * (y > .5) * .8); c = mix(c, lin('#cdbfaa'), pale * .85)
    muz = ss(.155, .085, np.linalg.norm((P - [0, 1.03, 1.02]) * [1, 1, 1], axis=1)); c = mix(c, lin('#ddd2c0'), muz)
    c = mix(c, lin('#3a322e'), ss(.055, .02, np.linalg.norm((P - [0, 1.03, 1.075]) * [.8, 1, 1], axis=1)) * .7)     # dark nose
    for s in (-1, 1): d = np.linalg.norm((P - [s * .088, 1.225, .835]) * [.8, 1, .8], axis=1); c = mix(c, lin('#e2d8c8'), ss(.052, .034, d)); c = mix(c, lin('#1b1512'), ss(.027, .018, d))
    dark = ss(.028, .012, abs(x)) * (N[:, 1] > .2) * (z < .4) * (z > -.7) * (y > .85)                              # dorsal stripe
    dark = np.maximum(dark, ss(.022, .010, abs(z - .27 - (y - 1.0) * .12)) * (y > .72) * (y < 1.12) * (abs(x) > .02) * .85)   # shoulder cross
    dark = np.maximum(dark, ss(.045, .03, abs(x)) * (y > 1.02) * ss(.02, .05, (z - .28) * -.72 + (y - 1.02) * .72 + .0) * (z < .68) * (y < 1.42) * (z > .28))         # mane
    dark = np.maximum(dark, ss(.5, .4, y) * (z < -.66) * (y > .28)); dark = np.maximum(dark, (np.sin(y * 95 + x * 8) > .55) * ss(.52, .40, y) * ss(.16, .22, y) * .4)   # tail tuft, leg bars
    c = mix(c, lin('#2c2420'), np.clip(dark, 0, 1) * .85)
    ear_ = y > 1.37; c = np.where(ear_[:, None], mix(c, lin('#d8ccb9'), ss(.2, .8, N[:, 2]) * .75), c); c = mix(c, lin('#241c18'), ss(1.55, 1.60, y))
    c = mix(c, lin('#2f2a27') * 1.0, ss(.062, .05, y)); return c * (.72 + .56 * streak)[:, None]
donkey = B.mesh('Donkey', 15000); paint(donkey, B, donkey_coat)
e = eyes('de', [((s * .083, 1.222, .836), .0215, (s * .9, .05, .45), None, False) for s in (-1, 1)])
# woven halter
def strap(pts, r, col):
    cu = bpy.data.curves.new('s', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 2; sp = cu.splines.new('NURBS'); sp.points.add(len(pts) - 1); sp.use_endpoint_u = True; sp.order_u = 3
    for q, p in zip(sp.points, pts): q.co = (p[0], -p[2], p[1], 1)
    o = bpy.data.objects.new('s', cu); bpy.context.collection.objects.link(o); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); me.materials.clear(); o = bpy.data.objects.new('strap', me); bpy.context.collection.objects.link(o); me.shade_smooth()
    paint(o, None, lambda P, N: np.tile(lin(col), (len(P), 1)) * (.7 + .6 * noise(P * 160))[:, None]); return o
def ring(c, rx, ry, tilt, n=22): return [(math.cos(t) * rx, c[1] + math.sin(t) * ry * math.cos(tilt), c[2] + math.sin(t) * ry * math.sin(tilt)) for t in np.linspace(0, 2 * math.pi, n)]
halter = [strap(ring((0, 1.112, .930), .074, .080, .85), .0075, '#a8322c'), strap(ring((0, 1.262, .742), .097, .106, .12), .0075, '#a8322c')] + [strap([(s * .074, 1.112, .930), (s * .089, 1.18, .86), (s * .096, 1.26, .745)], .0065, '#2f6a9c') for s in (-1, 1)] + [strap([(0, 1.060, .872), (.03, .8, .80), (.10, .55, .78), (.13, .25, .82), (.2, .02, .74), (.32, .012, .62)], .009, '#c9b48a')]

def raw(name, v, f, col):   # plain mesh in three.js space with one colour per vertex
    me = bpy.data.meshes.new(name); me.from_pydata([(p[0], -p[2], p[1]) for p in v], [], f); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(50))
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([np.asarray(col), np.ones((len(v), 1))], 1).astype(np.float32).ravel()); me.materials.append(FUR); return ob
# woven saddle blanket: a thin shell offset from the donkey's own field, so it drapes exactly
def shell(z0, z1, y0, off, th):
    S = Body.__new__(Body); S.lo, S.vox, S.P = B.lo, B.vox, B.P; x, y, z = B.P[..., 0], B.P[..., 1], B.P[..., 2]
    S.d = np.maximum.reduce([B.d - off - th, off - B.d, z0 - z, z - z1, y0 + .02 * np.sin(z * 40) - y]).astype(np.float32); return S
def rug(P, N):   # broad stripes: vertex colours cannot carry anything finer than about 2 cm
    z = P[:, 2]; k = np.arctan2(np.abs(P[:, 0]), P[:, 1] - .55) * 11; f = k % 5.5; c = np.tile(lin('#9c2f27'), (len(P), 1))
    band = lambda a, b: ss(a - .22, a + .22, f) * ss(b + .22, b - .22, f)
    c = mix(c, lin('#e6d9bc'), band(.2, 1.1)); c = mix(c, lin('#27568c'), band(1.5, 2.5)); dia = np.abs(((z * 11) % 1) - .5) * 2 + np.abs(f - 3.9) / .8; c = mix(c, lin('#e0a640'), ss(.95, .55, dia))
    edge = np.minimum(z + .27, .19 - z); c = mix(c, lin('#e6d9bc'), ss(.024, .008, edge)); return c * (.74 + .46 * noise(P * [220, 220, 90]))[:, None]
blanket = shell(-.27, .19, .62, .006, .016); bl = blanket.mesh('blanket', 9000); paint(bl, None, rug)
parts = [bl]
# wooden pack saddle: two yokes and four rails
def bar(a, b, w, h, col):
    a, b = A(*a), A(*b); d = (b - a) / np.linalg.norm(b - a); u = np.cross(d, A(0, 0, 1) if abs(d[2]) < .9 else A(1, 0, 0)); u /= np.linalg.norm(u); q = np.cross(d, u); v = [p + u * i * w / 2 + q * j * h / 2 for p in (a, b) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
    parts.append(raw('bar', v, [(3, 2, 1, 0), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], [lin(col) * (.8 + .3 * ((i * 7) % 3) / 2) for i in range(8)]))
for z in (-.19, .11):
    for s in (-1, 1): bar((s * .265, .86, z + s * .012), (s * -.05, 1.175, z + s * .012), .035, .05, '#8a6238')
for x, y in ((.235, .895), (.13, 1.0)):
    for s in (-1, 1): bar((s * x, y + .012, -.25), (s * x, y + .012, .17), .03, .045, '#9a7044')
# panniers woven from cane, with a rolled rim
def basket(s, fill):
    n, m, v, f, c = 44, 17, [], [], []; cx, cz = s * .385, -.04
    for i in range(m + 1):
        t = i / m; y = .60 + t * .30; rr = .118 + .035 * t
        for j in range(n):
            a = j / n * 2 * math.pi; weave = .0045 * (1 if (i + j // 2) % 2 else -1) if 0 < i < m else (.010 if i == m else 0); r = rr + weave
            v.append((cx + math.cos(a) * r * .86, y, cz + math.sin(a) * r * 1.28)); c.append(lin('#b98d4f' if weave > 0 else '#7d5a2e') * (.85 + .3 * h3(np.array([[i, j, s]]))[0]))
    for i in range(m):
        for j in range(n): k = (j + 1) % n; f.append((i * n + j, (i + 1) * n + j, (i + 1) * n + k, i * n + k))
    b = len(v); v += [(cx + math.cos(j / n * 2 * math.pi) * .10, .862, cz + math.sin(j / n * 2 * math.pi) * .15) for j in range(n)]; c += [lin('#3a2a18')] * n; f += [(m * n + j, b + j, b + (j + 1) % n, m * n + (j + 1) % n) for j in range(n)]; f.append(tuple(b + j for j in range(n))[::-1])
    parts.append(raw('basket', v, f, c)); g = np.random.default_rng(5 + s); bm = bmesh.new(); cols = []
    for q in range(26 if fill == 'orange' else 60):
        a, d = g.random() * 6.28, math.sqrt(g.random()); r = .036 if fill == 'orange' else g.uniform(.014, .026); p = (cx + math.cos(a) * d * .092, .885 + (1 - d) * .045 + g.random() * .012, cz + math.sin(a) * d * .145)
        hue = lin('#e07a14') if fill == 'orange' else lin(['#d8307a', '#f2e8ee', '#5f8a3a', '#e8b93a', '#4e7a34'][q % 5]); vs = bmesh.ops.create_icosphere(bm, subdivisions=2 if fill == 'orange' else 1, radius=r)['verts']
        for w in vs: w.co = (w.co[0] + p[0], w.co[1] - p[2], w.co[2] + p[1] + (.0 if fill == 'orange' else .012)); cols.append(hue * (.75 + .5 * g.random() if fill != 'orange' else .9 + .2 * (w.co[2] - p[1]) / r))
    me = bpy.data.meshes.new('fill'); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new('fill', me); bpy.context.collection.objects.link(ob); me.shade_smooth(); a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([np.array(cols), np.ones((len(cols), 1))], 1).astype(np.float32).ravel()); me.materials.append(FUR); parts.append(ob)
    for z in (-.15, .07): parts.append(strap([(cx + s * .02, .905, z), (cx - s * .06, .97, z), (s * .22, .93, z), (s * .12, 1.02, z)], .008, '#c9b48a'))
basket(-1, 'orange'); basket(1, 'flower')
parts.append(strap([(-.25, .74, .10), (-.215, .60, .10), (0, .512, .10), (.215, .60, .10), (.25, .74, .10)], .011, '#6b4a2c'))   # girth
join('Donkey', [donkey, e] + halter + parts)


# ================= cats =================
def cat_head(B, c, yaw=0.0, pitch=0.0, k=1.0):
    """returns a function mapping head-local points to body space"""
    cy, sy, cp, sp = math.cos(yaw), math.sin(yaw), math.cos(pitch), math.sin(pitch)
    def T(p): x, y, z = [q * k for q in p]; y, z = y * cp - z * sp, y * sp + z * cp; x, z = x * cy + z * sy, -x * sy + z * cy; return (c[0] + x, c[1] + y, c[2] + z)
    r = (-pitch * 0 + pitch, yaw, 0)
    B.ell(T((0, 0, 0)), (.048 * k, .043 * k, .050 * k), .02, r)
    B.both(lambda s: B.ell(T((s * .025, -.012, .012)), (.024 * k, .021 * k, .027 * k), .014, r))    # cheeks
    B.ell(T((0, -.012, .043)), (.021 * k, .016 * k, .021 * k), .012, r); B.both(lambda s: B.ell(T((s * .009, -.016, .053)), (.0115 * k, .0095 * k, .0115 * k), .005, r))   # muzzle pads
    B.ell(T((0, .004, .043)), (.010 * k, .012 * k, .018 * k), .009, r); B.ell(T((0, -.026, .045)), (.011 * k, .007 * k, .011 * k), .006, r)
    for s in (-1, 1):
        a, b = A(*T((s * .029, .026, -.006))), A(*T((s * .040, .073, -.012))); B.chain([a, a * .55 + b * .45, b], [.019 * k, .0125 * k, .003 * k], .008)
        B.ell(T((s * .034, .045, .006)), (.0095 * k, .018 * k, .0075 * k), .004, (pitch, yaw, -s * .2), True)
        B.ell(T((s * .019, .006, .040)), (.0095 * k, .0066 * k, .008 * k), .004, r, True)             # eye sockets
    return T

def cat_coat(style, T, k=1.0):
    base, dark, white = {'ginger': (lin('#c98142'), lin('#8a4417'), lin('#f0e2cf')), 'tabby': (lin('#8d8172'), lin('#2b2520'), lin('#e6ddcf')), 'tux': (lin('#1d1b1c'), lin('#0e0d0e'), lin('#efeae2'))}[style]
    c0 = A(*T((0, 0, 0))); F = A(*T((0, 0, 1))) - c0; F /= np.linalg.norm(F); U = A(*T((0, 1, 0))) - c0; U /= np.linalg.norm(U); R = np.cross(U, F)
    def fn(P, N):
        q = (P - c0) / k; hx, hy, hz = q @ R, q @ U, q @ F; head = ss(.085, .06, np.linalg.norm(q, axis=1)); t = fbm(P * 30)
        c = np.tile(base, (len(P), 1)) * (.75 + .5 * t)[:, None]
        w = P + (np.stack([fbm(P * 14), fbm(P * 14 + 9), fbm(P * 14 + 17)], 1) - .5) * .05
        band = ss(.1, .75, np.sin(w[:, 2] * 118 + np.abs(w[:, 0]) * 26 + w[:, 1] * 22)) * (1 - head); c = mix(c, dark, band * (.75 if style != 'tux' else .2) * ss(-.75, -.1, N[:, 1]))
        m = (ss(.35, .85, np.sin(hx * 330)) * ss(.008, .024, hy) * (hz > -.03) + ss(.5, .9, np.sin(hy * 260 + np.abs(hx) * 160)) * ss(.024, .036, np.abs(hx))) * head; c = mix(c, dark, np.clip(m, 0, 1) * .7)
        belly = np.clip(ss(.1, .85, -N[:, 1] + N[:, 2] * .35) * (1 - head) + head * ss(.004, -.010, hy) * ss(.030, .046, hz) + head * ss(.0, -.03, hy) * .8 * (hz > .0), 0, 1); c = mix(c, white, belly * (.9 if style != 'tabby' else .75))
        if style == 'tux': c = mix(c, white, ss(.045, .030, P[:, 1]) * (P[:, 2] > .04) * .95); c = mix(c, white, head * ss(.012, .006, np.abs(hx)) * (hy < .028) * (hz > .02))
        for s in (-1, 1): inner = np.linalg.norm((np.stack([hx, hy, hz], 1) - [s * .034, .046, .003]) * [1, .55, 1], axis=1); c = mix(c, lin('#c98f80'), ss(.013, .008, inner) * .8); d = np.linalg.norm((np.stack([hx, hy, hz], 1) - [s * .019, .006, .044]) * [.8, 1.1, .7], axis=1); c = mix(c, dark * .5, ss(.0125, .0095, d))
        nose = np.linalg.norm(np.stack([hx * .8, hy + .0045, hz - .0635], 1), axis=1); c = mix(c, lin('#c4766a') if style != 'tux' else lin('#3a2a2a'), ss(.0062, .0040, nose))
        mouth = ss(.0016, .0006, np.abs(hx)) * (hy < -.010) * (hy > -.021) * (hz > .05); c = mix(c, dark * .4, mouth * .8); return c * (.72 + .56 * fbm(P * [170, 90, 90]))[:, None]
    return fn

def cat_eyes(T, iris, k=1.0):
    c = A(*T((0, 0, 0))); f = lambda v: A(*T(v)) - c; return eyes('ce', [(T((s * .0186, .0054, .0352)), .0094 * k, f((s * .30, .02, 1)), iris, True) for s in (-1, 1)])

GOLD, GREEN = np.array([.42, .22, .02]), np.array([.15, .22, .05])
# sitting, tail wrapped round the feet
B = Body((-.17, -.01, -.24), (.17, .42, .20), .0036)
B.chain([(0, .085, -.085), (0, .15, -.055), (0, .215, .01), (0, .255, .035)], [.080, .074, .056, .042], .04); B.ell((0, .14, .01), (.058, .085, .055), .03); B.both(lambda s: B.ell((s * .060, .062, -.055), (.040, .062, .072), .02))
B.both(lambda s: B.chain([(s * .032, .17, .035), (s * .030, .09, .062), (s * .028, .025, .068)], [.030, .0175, .0145], .012).ell((s * .028, .014, .082), (.0165, .0145, .024), .008).ell((s * .058, .014, .028), (.0185, .0145, .040), .010))
B.chain([(.02, .03, -.150), (.085, .022, -.135), (.125, .02, -.06), (.115, .02, .03), (.06, .019, .105), (.0, .018, .118)], [.020, .019, .018, .017, .0155, .011], .010); T = cat_head(B, (0, .303, .062), .25, -.08)
o = B.mesh('CatSit', 9000); paint(o, B, cat_coat('ginger', T)); join('CatSit', [o, cat_eyes(T, GREEN)])
# loaf, paws tucked
B = Body((-.17, -.01, -.25), (.17, .27, .26), .0036)
B.chain([(0, .083, -.12), (0, .088, -.02), (0, .092, .07)], [.078, .083, .066], .04); B.ell((0, .05, -.03), (.092, .05, .15), .03); B.both(lambda s: B.ell((s * .058, .055, -.09), (.045, .052, .070), .02).ell((s * .046, .05, .075), (.034, .042, .045), .02).ell((s * .024, .016, .118), (.021, .0155, .032), .010))
B.chain([(0, .11, .09), (0, .145, .115)], [.052, .043], .03); B.chain([(.03, .03, -.19), (.095, .022, -.17), (.128, .021, -.08), (.122, .02, .02), (.105, .019, .09)], [.021, .019, .018, .017, .012], .010); T = cat_head(B, (0, .168, .142), -.35, .04)
o = B.mesh('CatLoaf', 9000); paint(o, B, cat_coat('tux', T)); join('CatLoaf', [o, cat_eyes(T, GOLD)])
# strolling, tail up
B = Body((-.12, -.01, -.34), (.12, .52, .34), .0038)
B.chain([(0, .205, -.15), (0, .195, -.03), (0, .205, .10)], [.055, .058, .052], .04, (0, .86)); B.ell((0, .175, -.03), (.046, .045, .12), .03); B.chain([(0, .215, .11), (0, .25, .165)], [.044, .036], .03)
def leg(s, z, dz, hind): 
    x = s * .034
    if hind: B.chain([(x, .175, z), (x, .115, z + .01 + dz * .3), (x, .072, z - .03 + dz * .7), (x, .018, z - .008 + dz)], [.043, .025, .0135, .0120], .014)
    else: B.chain([(x, .175, z), (x, .10, z - .004 + dz * .5), (x, .018, z + dz)], [.034, .0175, .0125], .014)
    B.ell((x, .0135, z + dz + (.006 if hind else .012)), (.0155, .0135, .023), .008)
leg(-1, .105, .055, False); leg(1, .105, -.045, False); leg(-1, -.165, -.05, True); leg(1, -.165, .055, True)
B.chain([(0, .225, -.19), (0, .27, -.225), (.004, .345, -.235), (.012, .415, -.225), (.02, .452, -.195)], [.022, .017, .0155, .015, .011], .014); T = cat_head(B, (0, .275, .205), .12, .02)
o = B.mesh('CatWalk', 9500); paint(o, B, cat_coat('tabby', T)); join('CatWalk', [o, cat_eyes(T, GREEN)])

if '--render' in argv:
    from mathutils import Vector
    d = argv[argv.index('--render') + 1]; sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True; sc.render.resolution_x, sc.render.resolution_y = 560, 480; sc.view_settings.view_transform = 'AgX'
    w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .6, .75, 1); L = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); L.data.energy = 4; L.data.color = (1, .8, .6); L.rotation_euler = (.9, .2, .7); sc.collection.objects.link(L)
    fl = bpy.data.meshes.new('f'); fl.from_pydata([(-9, -9, 0), (9, -9, 0), (9, 9, 0), (-9, 9, 0)], [], [(0, 1, 2, 3)]); sc.collection.objects.link(bpy.data.objects.new('f', fl)); cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 60
    for n, t, dist in (('Donkey', (0, .78, .1), 3.6), ('CatSit', (0, .19, 0), 1.05), ('CatLoaf', (0, .11, 0), 1.0), ('CatWalk', (0, .23, 0), 1.25)):
        for q in ('Donkey', 'CatSit', 'CatLoaf', 'CatWalk'): bpy.data.objects[q].hide_render = q != n
        for i, a in enumerate((.65, 1.55) if n == 'Donkey' else (.45,)):
            p = Vector((math.sin(a) * dist, -math.cos(a) * dist - 0, t[1] + dist * .16)); tt = Vector((t[0], -t[2], t[1])); cam.location = p; cam.rotation_euler = (tt - p).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = f'{d}/{n}{i}.jpg'; sc.render.image_settings.file_format = 'JPEG'; bpy.ops.render.render(write_still=True)
bpy.ops.object.select_all(action='DESELECT')
for n in ('Donkey', 'CatSit', 'CatLoaf', 'CatWalk'): bpy.data.objects[n].hide_render = False; bpy.data.objects[n].select_set(True); print(n, len(bpy.data.objects[n].data.vertices), 'verts')
bpy.ops.export_scene.gltf(filepath=OUT, use_selection=True, export_format='GLB', export_yup=True, export_texcoords=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False)
print('wrote', OUT, os.path.getsize(OUT) // 1024, 'KB')
