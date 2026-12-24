"""Light baking and GLB export shared by the scene builds. Run after kit_mesh.py in the same namespace.

A build script fills a Bake: lightmapped surfaces, vertex-lit detail buffers, moving nodes, lamps
and emissive materials. bake.run() lights everything with Cycles and writes

    public/models/<scene>/<scene>-world.glb        geometry, _LIGHT per vertex, anchors in extras
    public/models/<scene>/<scene>-light[-group].webp  one lightmap per group (TEXCOORD_1)

The sun's (or moon's) direct light is left out: the runtime adds it with a shadow map.
"""
import json, os, struct, sys, time
from mathutils import Matrix, Vector
from mathutils.kdtree import KDTree
HERE = os.path.dirname(os.path.abspath(__file__)) + '/'
CACHE = HERE + '.cache/'
argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
_t0 = time.time()
def log(*a): print(f'[{time.time() - _t0:6.1f}s]', *a, flush=True)
def opt(k, d):
    if k not in argv: return d
    v = argv[argv.index(k) + 1]; return type(d)(v) if not isinstance(d, str) else v


def merge(parts):
    V, F_, k = [], [], 0
    for v, f in parts: V.append(np.asarray(v, float)); F_ += [[i + k for i in g] for g in f]; k += len(v)
    return np.concatenate(V), F_


def spaced(a, b, fine, coarse, lo, hi):
    """grid lines from a to b: `fine` apart between lo and hi, growing to `coarse` outside"""
    out = [lo]; 
    while out[-1] < hi - 1e-6: out.append(min(hi, out[-1] + fine))
    for s, end in ((1, b), (-1, a)):
        p, d = (out[-1] if s > 0 else out[0]), fine
        while (end - p) * s > 1e-6: d = min(coarse, d * 1.12); p = p + s * d if (end - p) * s > d * 1.4 else end; out.append(p) if s > 0 else out.insert(0, p)
    return np.array(out)


def grid(fn, x0, x1, z0, z1, nx, nz, keep=None):
    """heightfield fn(x, z arrays) -> y; keep(x, z arrays) drops the faces nobody can see. nx, nz: cell counts, or the grid lines themselves"""
    xs, zs = (np.linspace(x0, x1, nx + 1) if np.isscalar(nx) else nx), (np.linspace(z0, z1, nz + 1) if np.isscalar(nz) else nz); nx, nz = len(xs) - 1, len(zs) - 1
    X, Z = np.meshgrid(xs, zs); X, Z = X.ravel(), Z.ravel(); Y = fn(X, Z); V = np.stack([X, Y, Z], 1)
    i = (np.arange(nz)[:, None] * (nx + 1) + np.arange(nx)[None]).ravel(); F_ = np.stack([i, i + nx + 1, i + nx + 2, i + 1], 1)
    if keep is not None: c = V[F_].mean(1); F_ = F_[keep(c[:, 0], c[:, 2])]
    used, inv = np.unique(F_, return_inverse=True); return V[used], inv.reshape(-1, 4).tolist()


class Bake:
    def __init__(self, scene, sky=None, light_scale=2.0):
        self.scene, self.E = scene, light_scale; self.out = os.path.normpath(HERE + f'../../public/models/{scene}') + '/'; os.makedirs(self.out, exist_ok=True); os.makedirs(CACHE, exist_ok=True)
        for o in list(bpy.data.objects): bpy.data.objects.remove(o)
        s = self.sc = bpy.context.scene; s.render.engine = 'CYCLES'; s.cycles.device = 'CPU'; s.cycles.use_light_tree = True; s.view_settings.view_transform = 'Standard'
        self.mat, self.lit, self.det, self.nodes, self.anchors, self.extras, self.sun_ob = {}, {}, {}, [], [], {}, None
        w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; nt = w.node_tree
        if sky and os.path.exists(CACHE + sky):
            d = np.fromfile(CACHE + sky, np.float32); im = bpy.data.images.new('sky', 512, 256, float_buffer=True); im.colorspace_settings.name = 'Linear Rec.709'; im.pixels.foreach_set(d); im.update()
            t = nt.nodes.new('ShaderNodeTexEnvironment'); t.image = im; nt.links.new(t.outputs[0], nt.nodes['Background'].inputs[0])
        else: log('!! no sky map', sky); nt.nodes['Background'].inputs[0].default_value = (.02, .025, .04, 1)

    # ---------- materials ----------
    def material(self, name, rough=.9, bounce=1.0):
        if name in self.mat: return self.mat[name]
        m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
        a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Tint'; mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = 1
        mul.inputs[7].default_value = (bounce,) * 3 + (1,); nt.links.new(a.outputs[0], mul.inputs[6]); nt.links.new(mul.outputs[2], b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = rough; b.inputs['Specular IOR Level'].default_value = 0.2; self.mat[name] = m; return m

    def emit(self, name, strength):
        """the material's own tint shines"""
        nt = self.material(name).node_tree; b = nt.nodes['Principled BSDF']; a = next(n for n in nt.nodes if n.type == 'VERTEX_COLOR'); nt.links.new(a.outputs[0], b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value = strength

    # ---------- geometry ----------
    def _finish(self, ob, angle, weighted):
        me = ob.data; me.validate(); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
        if weighted: bmesh.ops.triangulate(bm, faces=[g for g in bm.faces if len(g.verts) > 4])
        bm.to_mesh(me); bm.free(); me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(angle))
        if weighted:
            w = ob.modifiers.new('wn', 'WEIGHTED_NORMAL'); w.keep_sharp = True; w.weight = 80
            e = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); n = bpy.data.meshes.new_from_object(e, preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get()); ob.modifiers.clear(); ob.data = n

    def surface(self, name, v, f, tint='#ffffff', group='', uv='box', texel=1.0, angle=40, weighted=True, bounce=.9, warp=False, mask=None, vertex=False):
        """lightmapped surface, or lit per vertex (vertex=True: best for dense, lumpy things such as rocks). mask: rgb per vertex, exported as COLOR_0 in place of the tint (layer weights for the runtime). uv: 'box' = metric box projection, 'top' = seen from above (heightfields), or a list of uvs per corner.
        tint: one colour or one linear rgb per face corner. texel scales its share of the lightmap."""
        n = sum(map(len, f)); col = np.tile(srgb(tint), (n, 1)) if isinstance(tint, str) else np.asarray(tint, float)
        ob = make_object(name, v, f, uv if not isinstance(uv, str) else np.zeros((n, 2)), col, self.material(name, bounce=bounce), warp)
        if mask is not None: a = ob.data.color_attributes.new('Mask', 'FLOAT_COLOR', 'CORNER'); m = np.ones((n, 4)); m[:, :3] = np.asarray(mask, float)[np.concatenate(f)]; a.data.foreach_set('color', m.ravel())
        self._finish(ob, angle, weighted); me = ob.data
        if isinstance(uv, str):
            co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); vi = np.empty(len(me.loops), int); me.loops.foreach_get('vertex_index', vi); P = co[vi]
            if uv == 'top': out = np.stack([P[:, 0], -P[:, 1]], 1)
            else:
                N = np.empty(len(me.polygons) * 3); me.polygons.foreach_get('normal', N); N = np.abs(N.reshape(-1, 3)); tot = np.empty(len(me.polygons), int); me.polygons.foreach_get('loop_total', tot); k = np.repeat(N.argmax(1), tot)
                out = np.where((k == 0)[:, None], P[:, [1, 2]], np.where((k == 1)[:, None], P[:, [0, 2]], np.stack([P[:, 0], -P[:, 1]], 1)))
            me.uv_layers['UVMap'].data.foreach_set('uv', out.ravel())
        
        if vertex: self.det[name] = ob; return ob
        me.uv_layers.new(name='Light'); ob['texel'] = texel; ob['top'] = isinstance(uv, str) and uv == 'top'; self.lit[name] = (ob, group); return ob

    def detail(self, name, b, warp=False, angle=42, weighted=True):
        """vertex-lit mesh from a kit_mesh Buf"""
        if not b.n: return None
        ob = make_object('D_' + name, np.concatenate(b.v), b.f, b.uv, b.c, self.material(name), warp); self._finish(ob, angle, weighted); self.det[name] = ob; return ob

    def node(self, name, bufs, at=(0, 0, 0), ry=0.0, warp=False, angle=42):
        """a part that moves at runtime: geometry stays local, light is baked in its rest position"""
        c, s = math.cos(ry), math.sin(ry); M = Matrix(((c, -s, 0, at[0]), (s, c, 0, -at[2]), (0, 0, 1, at[1]), (0, 0, 0, 1))); kids = []
        for k, b in bufs.items():
            if not b.n: continue
            ob = make_object(f'N_{name}_{k}', np.concatenate(b.v), b.f, b.uv, b.c, self.material(k), warp); self._finish(ob, angle, True); ob.matrix_world = M; kids.append((k, ob)); self.det[f'{name}/{k}'] = ob
        self.nodes.append((name, at, ry, kids))

    def proxy(self, v, f, tint='#404a30', name='proxy', rough=.9):
        """blocks and bounces light, never exported"""
        return make_object(name, v, f, None, np.tile(srgb(tint), (sum(map(len, f)), 1)), self.material(name, rough), False)

    # ---------- lights ----------
    def sun(self, d, energy, color, angle=.012):
        l = bpy.data.lights.new('sun', 'SUN'); l.energy = energy; l.color = color; l.angle = angle; o = self.sun_ob = bpy.data.objects.new('sun', l); self.sc.collection.objects.link(o)
        o.rotation_euler = Vector((-d[0], d[2], -d[1])).to_track_quat('-Z', 'Y').to_euler()

    def lamp(self, p, watts, color=(1, .60, .27), radius=.06, aim=None, cone=None):
        l = bpy.data.lights.new('l', 'SPOT' if aim is not None else 'POINT'); l.energy = watts; l.color = color; l.shadow_soft_size = radius; o = bpy.data.objects.new('l', l); o.location = to_b([p])[0]; self.sc.collection.objects.link(o)
        if aim is not None: l.spot_size = math.radians(cone or 90); l.spot_blend = .6; o.rotation_euler = Vector(to_b([np.asarray(aim, float) - p])[0]).to_track_quat('-Z', 'Y').to_euler()

    # ---------- quick look ----------
    def render(self, views, exposure=0.0, fov=72, eye=1.66):
        """views: name -> (x, y of the ground, z, yaw in degrees, pitch in radians), as in the runtime"""
        s = self.sc; cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); s.collection.objects.link(co); s.camera = co; cam.sensor_fit = 'VERTICAL'; cam.angle = math.radians(fov); cam.clip_end = 5000
        w = opt('--w', 640); s.render.resolution_x, s.render.resolution_y = w, w * 9 // 16; s.cycles.samples = opt('--spp', 24); s.cycles.use_denoising = True; s.view_settings.view_transform = 'AgX'; s.view_settings.exposure = exposure; s.render.image_settings.file_format = 'JPEG'; only = opt('--views', 'all')
        for n, (x, y, z, yaw, pitch) in views.items():
            if only != 'all' and n not in only.split(','): continue
            a, p = math.radians(yaw), pitch; d = Vector((-math.sin(a) * math.cos(p), math.cos(a) * math.cos(p), math.sin(p)))
            co.location = (x, -z, y + eye); co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); s.render.filepath = opt('--out', '/tmp/') + n + '.jpg'; bpy.ops.render.render(write_still=True)
        log('rendered'); s.view_settings.view_transform = 'Standard'; s.view_settings.exposure = 0

    def panorama(self, at, size=(512, 256), samples=128):
        """the scene as the shiny things in it see it: equirectangular, centred on +x, stored as sqrt(light / 16) in <scene>-env.webp"""
        s = self.sc; cam = bpy.data.cameras.new('p'); co = bpy.data.objects.new('p', cam); s.collection.objects.link(co); s.camera = co; cam.type = 'PANO'; cam.panorama_type = 'EQUIRECTANGULAR'; co.location = (at[0], -at[2], at[1]); co.rotation_euler = (math.pi / 2, 0, -math.pi / 2); cam.clip_end = 5000
        s.render.resolution_x, s.render.resolution_y = size; s.cycles.samples = 24 if opt('--fast', 0) else samples; s.cycles.use_denoising = True; s.view_settings.view_transform = 'Raw'; s.render.image_settings.file_format = 'OPEN_EXR'; s.render.image_settings.color_depth = '32'; s.render.filepath = CACHE + 'env.exr'; bpy.ops.render.render(write_still=True)
        im = bpy.data.images.load(CACHE + 'env.exr', check_existing=False); q = np.empty(size[0] * size[1] * 4, np.float32); im.pixels.foreach_get(q); q[:] = np.sqrt(np.clip(q / 16, 0, 1)); q[3::4] = 1; o = bpy.data.images.new('env', *size); o.colorspace_settings.name = 'Non-Color'; o.pixels.foreach_set(q)
        o.filepath_raw = f'{self.out}{self.scene}-env.webp'; o.file_format = 'WEBP'; o.save(quality=95); s.view_settings.view_transform = 'Standard'; log('panorama', os.path.getsize(o.filepath_raw) // 1024, 'KB')

    # ---------- bake ----------
    def _light_uv(self, group, obs, lm):
        tops = [o for o in obs if o['top']]
        if tops:   # heightfields share one plan view
            P = [np.array([v.co for v in o.data.vertices]) for o in tops]; lo = np.min([p.min(0) for p in P], 0)[:2]; hi = np.max([p.max(0) for p in P], 0)[:2]; size = (hi - lo).max() * 1.004; lo = (lo + hi) / 2 - size / 2
            for o, p in zip(tops, P): vi = np.empty(len(o.data.loops), int); o.data.loops.foreach_get('vertex_index', vi); o.data.uv_layers['Light'].data.foreach_set('uv', ((p[vi][:, :2] - lo) / size).ravel()); o.data.uv_layers['Light'].active = True
            log(f'lightmap "{group}": plan view, {lm / size:.0f} texels/m'); return
        bpy.ops.object.select_all(action='DESELECT')
        for o in obs: o.select_set(True); o.data.uv_layers['Light'].active = True; bpy.context.view_layer.objects.active = o; o.scale = (o['texel'],) * 3
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.0008, area_weight=0, correct_aspect=True, scale_to_bounds=False, margin_method='FRACTION'); bpy.ops.object.mode_set(mode='OBJECT')
        for o in obs: o.scale = (1 / o['texel'],) * 3
        bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); log(f'lightmap "{group}": {sum(p.area for o in obs for p in o.data.polygons):.0f} m2')

    def _denoise(self, img, lm):
        img.filepath_raw = CACHE + 'light.exr'; img.file_format = 'OPEN_EXR'; img.save(); s2 = bpy.data.scenes.new('comp'); s2.render.resolution_x = s2.render.resolution_y = lm; s2.render.resolution_percentage = 100
        ng = bpy.data.node_groups.new('comp', 'CompositorNodeTree'); ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor'); s2.compositing_node_group = ng; src = bpy.data.images.load(CACHE + 'light.exr', check_existing=False)
        i = ng.nodes.new('CompositorNodeImage'); i.image = src; d = ng.nodes.new('CompositorNodeDenoise'); o = ng.nodes.new('NodeGroupOutput'); ng.links.new(i.outputs[0], d.inputs[0]); ng.links.new(d.outputs[0], o.inputs[0])
        s2.render.image_settings.file_format = 'OPEN_EXR'; s2.render.image_settings.color_depth = '32'; s2.render.filepath = CACHE + 'light_dn.exr'; s2.view_settings.view_transform = 'Raw'; bpy.ops.render.render(write_still=True, scene=s2.name)
        r = bpy.data.images.load(CACHE + 'light_dn.exr', check_existing=False); q = np.empty(lm * lm * 4, np.float32); r.pixels.foreach_get(q); bpy.data.scenes.remove(s2); bpy.data.images.remove(r); bpy.data.images.remove(src); return q.reshape(lm, lm, 4)[:, :, :3]

    def run(self, lm=2048, samples=64, sizes=None, clamp=6, vertex=None):
        if opt('--fast', 0): lm, samples, sizes = 1024, opt('--fast', 0), {k: 1024 for k in (sizes or {})}
        s, E = self.sc, self.E; groups = {}
        for ob, g in self.lit.values(): groups.setdefault(g, []).append(ob)
        s.cycles.samples = samples; s.cycles.max_bounces = 6; s.cycles.diffuse_bounces = 5; s.cycles.sample_clamp_indirect = clamp; s.cycles.use_denoising = False
        for ob in self.det.values(): a = ob.data.color_attributes.new('Light', 'FLOAT_COLOR', 'CORNER'); ob.data.color_attributes.active_color = a
        passes = ((True, {'INDIRECT'}), (False, {'DIRECT'})) if self.sun_ob else ((True, {'DIRECT', 'INDIRECT'}),)   # everything except the sun's direct hit
        bk = s.render.bake; bk.margin = 6
        for g, obs in groups.items():
            n = (sizes or {}).get(g, lm); self._light_uv(g, obs, n); img = bpy.data.images.new('light' + g, n, n, float_buffer=True); acc = np.zeros(n * n * 4, np.float32)
            for ob in obs: nt = ob.data.materials[0].node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.nodes.active = t; u = nt.nodes.new('ShaderNodeUVMap'); u.uv_map = 'Light'; nt.links.new(u.outputs[0], t.inputs[0])
            for on, ps in passes:
                if self.sun_ob: self.sun_ob.hide_render = not on
                bk.target = 'IMAGE_TEXTURES'; bpy.ops.object.select_all(action='DESELECT')
                for ob in obs: ob.select_set(True); bpy.context.view_layer.objects.active = ob
                bpy.ops.object.bake(type='DIFFUSE', pass_filter=ps, use_clear=True); b = np.empty(n * n * 4, np.float32); img.pixels.foreach_get(b); acc += b; log('lightmap', g, ps)
            raw = acc.reshape(n, n, 4)[:, :, :3]; img.pixels.foreach_set(np.concatenate([raw, np.ones((n, n, 1), np.float32)], 2).astype(np.float32).ravel()); img.update()
            try: den = self._denoise(img, n)
            except Exception as e: log('!! denoise failed, using the raw bake', repr(e)); den = raw
            x = np.clip(den / E, 0, 1); e8 = np.where(x <= .0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-9), 1 / 2.4) - .055); out = bpy.data.images.new('out' + g, n, n); out.pixels.foreach_set(np.concatenate([e8, np.ones((n, n, 1))], 2).astype(np.float32).ravel())
            out.filepath_raw = f'{self.out}{self.scene}-light{"-" + g if g else ""}.webp'; out.file_format = 'WEBP'; out.save(quality=93); log(f'light "{g}" p50 {np.percentile(den, 50):.3f} p99 {np.percentile(den, 99):.2f}', os.path.getsize(out.filepath_raw) // 1024, 'KB')
        vac = {k: 0 for k in self.det}; bk.target = 'VERTEX_COLORS'; s.cycles.samples = vertex if vertex and not opt('--fast', 0) else samples   # vertices are not denoised
        for on, ps in passes:
            if self.sun_ob: self.sun_ob.hide_render = not on
            for k, ob in self.det.items():
                bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob; bpy.ops.object.bake(type='DIFFUSE', pass_filter=ps)
                a = ob.data.color_attributes['Light']; c = np.empty(len(a.data) * 4, np.float32); a.data.foreach_get('color', c); vac[k] = vac[k] + c.reshape(-1, 4)[:, :3]
            log('vertex light', ps)
        lit = {k: self._uncover(self.det[k], np.asarray(c, float)) for k, c in vac.items()}; log('covered vertices filled'); self.export({k: self._lift(self.det[k], c) for k, c in lit.items()})

    def _uncover(self, ob, c, coarse=.5, reach=.3):
        """a wide panel darkens as a whole when one of its corners lies behind a beam or a sign: such
        corners take the light of the nearest open ones that face the same way"""
        me, sc, dg = ob.data, bpy.context.scene, bpy.context.evaluated_depsgraph_get(); nv = len(me.vertices); P = np.empty(nv * 3); me.vertices.foreach_get('co', P); P = P.reshape(-1, 3); M = np.array(ob.matrix_world); W = P @ M[:3, :3].T + M[:3, 3]
        ed = np.empty(len(me.edges) * 2, int); me.edges.foreach_get('vertices', ed); ed = ed.reshape(-1, 2); L = np.linalg.norm(P[ed[:, 0]] - P[ed[:, 1]], axis=1); far = np.zeros(nv); np.maximum.at(far, ed[:, 0], L); np.maximum.at(far, ed[:, 1], L)
        n = len(me.loops); vi = np.empty(n, int); me.loops.foreach_get('vertex_index', vi); N = np.empty(n * 3); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3) @ M[:3, :3].T; ax = np.abs(N).argmax(1); cls = ax * 2 + (N[np.arange(n), ax] > 0)
        wide = np.flatnonzero(far[vi] > coarse)
        if not len(wide): return c
        key = np.stack([vi[wide], cls[wide]], 1); uq, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel(); k = np.arange(16) + .5; r_, th = np.sqrt(k / 16 * .92), k * 2.399963; H = np.stack([r_ * np.cos(th), r_ * np.sin(th), np.sqrt(1 - r_ * r_)], 1); hid = np.zeros(len(uq), bool)
        for i, q in enumerate(wide[first]):
            nn = N[q] / max(1e-9, np.linalg.norm(N[q])); t = np.cross(nn, (0, 0, 1) if abs(nn[2]) < .9 else (1, 0, 0)); t /= np.linalg.norm(t); D = H @ np.stack([t, np.cross(nn, t), nn]); o = Vector(W[vi[q]] + nn * .008); miss = 0
            for d in D:
                if not sc.ray_cast(dg, o, Vector(d), distance=reach)[0]: miss += 1
                if miss > 2: break
            hid[i] = miss <= 2
        val = np.stack([np.bincount(inv, c[wide][:, j]) / np.bincount(inv) for j in range(3)], 1); out = val.copy()
        for q in np.unique(uq[:, 1]):
            op, cl = np.flatnonzero((uq[:, 1] == q) & ~hid), np.flatnonzero((uq[:, 1] == q) & hid)
            if not len(op) or not len(cl): continue
            tree = KDTree(len(op)); [tree.insert(W[uq[j, 0]], j) for j in op]; tree.balance()
            for j in cl:
                near = [(m, d) for _, m, d in tree.find_n(W[uq[j, 0]], 5) if d < 5]
                if near: w = np.array([1 / (d + .05) ** 2 for _, d in near]); out[j] = np.maximum(val[j], (val[[m for m, _ in near]] * w[:, None]).sum(0) / w.sum())
        c = c.copy(); fix = hid[inv]; c[wide[fix]] = out[inv][fix]; return c

    def _lift(self, ob, c):
        """vertices buried in a neighbour bake black: lift them to their surroundings; one value per vertex and normal"""
        me = ob.data; n = len(me.loops); P = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', P); vi = np.empty(n, int); me.loops.foreach_get('vertex_index', vi); P = P.reshape(-1, 3)[vi]
        N = np.empty(n * 3); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3); ax = np.abs(N).argmax(1); cls = ax * 2 + (N[np.arange(n), ax] > 0); lum = c.mean(1)
        key = np.concatenate([vi[:, None], np.round(N * 20).astype(int)], 1); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); cnt = np.bincount(inv); c = np.stack([np.bincount(inv, c[:, j]) / cnt for j in range(3)], 1)[inv]
        for size, extra in ((.3, cls), (.6, np.zeros(n, int))):
            g = np.concatenate([np.floor(P / size).astype(int), extra[:, None]], 1); _, inv = np.unique(g, axis=0, return_inverse=True); inv = inv.ravel(); mean = np.bincount(inv, lum) / np.bincount(inv); up = lum >= mean[inv]; w = np.bincount(inv, up)
            hi = np.stack([np.bincount(inv, c[:, j] * up) / np.maximum(w, 1) for j in range(3)], 1); c = np.maximum(c, hi[inv] * (.6 if size < .5 else .35))
        return c

    # ---------- GLB ----------
    def export(self, light, suffix='world'):
        E = self.E; BIN = bytearray(); acs, views, meshes, nodes, mats = [], [], [], [], []
        def view(data, stride=None, target=34962):
            while len(BIN) % 4: BIN.append(0)
            v = dict(buffer=0, byteOffset=len(BIN), byteLength=len(data), target=target)
            if stride: v['byteStride'] = stride
            BIN.extend(data); views.append(v); return len(views) - 1
        def accessor(data, ct, ty, n, stride=None, norm=False, target=34962, **kw): acs.append(dict(bufferView=view(data, stride, target), componentType=ct, count=n, type=ty, **(dict(normalized=True) if norm else {}), **kw)); return len(acs) - 1
        def write(ob, name, L=None, lightmap=False):
            me = ob.data; me.calc_loop_triangles(); nl = len(me.loops)
            def get(c, a, n, t=np.float32): r = np.empty(len(c) * n, t); c.foreach_get(a, r); return r.reshape(-1, n) if n > 1 else r
            vi = get(me.loops, 'vertex_index', 1, np.int32); P = get(me.vertices, 'co', 3)[vi]; N = get(me.corner_normals, 'vector', 3); U = get(me.uv_layers['UVMap'].data, 'uv', 2); C = get(me.color_attributes['Mask' if 'Mask' in me.color_attributes else 'Tint'].data, 'color', 4)[:, :3]
            tri = get(me.loop_triangles, 'loops', 3, np.int32); T = lambda q: np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1); P, N = T(P), T(N); lo, hi = P.min(0), P.max(0); ctr, half = (lo + hi) / 2, np.maximum((hi - lo) / 2, 1e-5); half[:] = half.max(); N /= np.maximum(np.linalg.norm(N, axis=1), 1e-9)[:, None]
            cols = [np.pad(np.round((P - ctr) / half * 32767).astype('<i2'), ((0, 0), (0, 1))), np.pad(np.round(N * 127).astype('i1'), ((0, 0), (0, 1))), U.astype('<f4'), np.pad(np.round(np.clip(C, 0, 1) * 65535).astype('<u2'), ((0, 0), (0, 1)), constant_values=65535)]
            fmt = [('POSITION', 5122, 'VEC3', 8, True), ('NORMAL', 5120, 'VEC3', 4, True), ('TEXCOORD_0', 5126, 'VEC2', None, False), ('COLOR_0', 5123, 'VEC4', None, True)]
            if lightmap: cols.append(np.round(np.clip(get(me.uv_layers['Light'].data, 'uv', 2), 0, 1) * 65535).astype('<u2')); fmt.append(('TEXCOORD_1', 5123, 'VEC2', None, True))
            if L is not None: cols.append(np.pad(np.round(np.sqrt(np.clip(L / E, 0, 1)) * 255).astype('u1'), ((0, 0), (0, 1)), constant_values=255)); fmt.append(('_LIGHT', 5121, 'VEC4', None, True))
            raw = np.concatenate([np.ascontiguousarray(c).view('u1').reshape(nl, -1) for c in cols], 1); key = np.ascontiguousarray(raw).view(np.dtype((np.void, raw.shape[1]))).ravel(); _, first, inv = np.unique(key, return_index=True, return_inverse=True)
            idx = inv.ravel()[tri]; idx = idx[(idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])]; order = np.full(len(first), -1); u_, fi = np.unique(idx.ravel(), return_index=True); seq = u_[np.argsort(fi)]; order[seq] = np.arange(len(seq)); idx = order[idx]; first = first[seq]; n = len(first); at = {}
            for c, (sem, ct, ty, st, nm) in zip(cols, fmt):
                kw = {}
                if sem == 'POSITION': q = c[first][:, :3]; kw = dict(min=[int(x) for x in q.min(0)], max=[int(x) for x in q.max(0)])   # raw integers, as the spec asks for normalised accessors
                at[sem] = accessor(np.ascontiguousarray(c[first]).tobytes(), ct, ty, n, st, nm, **kw)
            big = n > 65535; i_ = accessor(idx.astype('<u4' if big else '<u2').tobytes(), 5125 if big else 5123, 'SCALAR', idx.size, target=34963)
            mats.append(dict(name=name)); meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=i_, material=len(mats) - 1)])); nodes.append(dict(name=ob.name, mesh=len(meshes) - 1, translation=[float(x) for x in ctr], scale=[float(x) for x in half]))
            log(f'  {ob.name:18s} {n:7d} verts {len(idx):7d} tris'); return len(nodes) - 1
        top = [write(ob, k, None, True) for k, (ob, g) in self.lit.items()] + [write(ob, k, light.get(k)) for k, ob in self.det.items() if '/' not in k]
        for name, at, ry, kids in self.nodes:
            ids = [write(ob, k, light.get(f'{name}/{k}')) for k, ob in kids]; nodes.append(dict(name=name, children=ids, translation=[float(x) for x in at], rotation=[0, math.sin(ry / 2), 0, math.cos(ry / 2)])); top.append(len(nodes) - 1)
        js = dict(asset=dict(version='2.0', generator='kit_bake.py'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=top, extras=dict(anchors=self.anchors, lightScale=E, **self.extras))], nodes=nodes, meshes=meshes, materials=mats, accessors=acs, bufferViews=views, buffers=[dict(byteLength=0)])
        BIN.extend(b'\0' * (-len(BIN) % 4)); js['buffers'][0]['byteLength'] = len(BIN); j = json.dumps(js, separators=(',', ':'), default=float).encode(); j += b' ' * (-len(j) % 4); path = f'{self.out}{self.scene}-{suffix}.glb'
        with open(path, 'wb') as fh: fh.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(BIN)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(BIN), 0x004E4942) + BIN)
        log('GLB', os.path.getsize(path) // 1024, 'KB')
