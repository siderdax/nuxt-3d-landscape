"""Organic models as signed distance fields: shared by the animal builds.

Muscles, bones and skin folds are round cones and ellipsoids blended with a smooth minimum, so
there are no seams between body, limbs and head. The field is polygonised with OpenVDB, decimated
and coloured per vertex from the same anatomy. Models face +Z in three.js space, feet on y = 0;
COLOR_0.a carries a soft occlusion term.
"""
import bpy, bmesh, sys, os, math
import numpy as np
import openvdb as vdb
HERE = os.path.dirname(os.path.abspath(__file__)) + '/'
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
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


def eyes(name, items, seg=18):
    """items: (centre, radius, forward, iris colour or None, slit)"""
    bm = bmesh.new(); cols = []
    for c, r, f, iris, slit in items:
        s = bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=max(6, seg * 3 // 4), radius=1); f = A(*f) / np.linalg.norm(A(*f))
        for vert in s['verts']:
            p = A(vert.co[0], vert.co[2], -vert.co[1]); d = float(p @ f); col = np.array([.012, .009, .008])
            if iris is not None:
                side = p - f * d; pup = math.hypot(side[0] * 2.6, side[1] * .75) if slit else float(np.linalg.norm(side)) * .95; col = np.where(pup < .46, .008, iris) * (1 if d > .35 else .3)
            cols.append(col); q = A(*c) + p * r; vert.co = (q[0], -q[2], q[1])
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); me.shade_smooth()
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([np.array(cols), np.ones((len(cols), 1))], 1).astype(np.float32).ravel()); me.materials.append(WET); return ob


def join(name, parts):
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts: p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]; bpy.ops.object.join(); parts[0].name = name; return parts[0]


def strap(pts, r, col):
    cu = bpy.data.curves.new('s', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = r; cu.bevel_resolution = 2; sp = cu.splines.new('NURBS'); sp.points.add(len(pts) - 1); sp.use_endpoint_u = True; sp.order_u = 3
    for q, p in zip(sp.points, pts): q.co = (p[0], -p[2], p[1], 1)
    o = bpy.data.objects.new('s', cu); bpy.context.collection.objects.link(o); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(o); me.materials.clear(); o = bpy.data.objects.new('strap', me); bpy.context.collection.objects.link(o); me.shade_smooth()
    paint(o, None, lambda P, N: np.tile(lin(col), (len(P), 1)) * (.7 + .6 * noise(P * 160))[:, None]); return o
def raw(name, v, f, col):   # plain mesh in three.js space with one colour per vertex
    me = bpy.data.meshes.new(name); me.from_pydata([(p[0], -p[2], p[1]) for p in v], [], f); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free(); ob = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(ob); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(50))
    a = me.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([np.asarray(col), np.ones((len(v), 1))], 1).astype(np.float32).ravel()); me.materials.append(FUR); return ob


def export(out, names, views=None):
    """views: name -> (target, camera distance, [yaw, ...]) rendered to --render DIR"""
    if '--render' in argv and views:
        from mathutils import Vector
        d = argv[argv.index('--render') + 1]; sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.samples = 24; sc.cycles.use_denoising = True; sc.render.resolution_x, sc.render.resolution_y = 560, 420; sc.view_settings.view_transform = 'AgX'
        w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.55, .6, .75, 1); L = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); L.data.energy = 4; L.data.color = (1, .8, .6); L.rotation_euler = (.9, .2, .7); sc.collection.objects.link(L)
        cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.lens = 60
        for n, (t, dist, yaws) in views.items():
            for q in names: bpy.data.objects[q].hide_render = q != n
            for i, y in enumerate(yaws):
                p = Vector((t[0] + math.sin(y) * dist, -t[2] - math.cos(y) * dist, t[1] + dist * .22)); tt = Vector((t[0], -t[2], t[1])); cam.location = p; cam.rotation_euler = (tt - p).to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = f'{d}/{n}{i}.jpg'; sc.render.image_settings.file_format = 'JPEG'; bpy.ops.render.render(write_still=True)
    bpy.ops.object.select_all(action='DESELECT')
    for n in names: bpy.data.objects[n].hide_render = False; bpy.data.objects[n].select_set(True); print(n, len(bpy.data.objects[n].data.vertices), 'verts')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=out, use_selection=True, export_format='GLB', export_yup=True, export_texcoords=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_animations=False)
    print('wrote', out, os.path.getsize(out) // 1024, 'KB')
