"""Second half of build_cyclades_village.py: booleans, lightmap UVs, Cycles bake, GLB writer."""
CACHE = HERE + '.cache/'
sc = bpy.context.scene
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'
sc.view_settings.view_transform = 'Standard'


def material(name, rough=0.9, scale=1.0, alpha=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
    a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = 'Tint'
    mul = nt.nodes.new('ShaderNodeMix'); mul.data_type = 'RGBA'; mul.blend_type = 'MULTIPLY'; mul.inputs[0].default_value = 1
    mul.inputs[7].default_value = (scale, scale, scale, 1); nt.links.new(a.outputs[0], mul.inputs[6]); nt.links.new(mul.outputs[2], b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = rough; b.inputs['Specular IOR Level'].default_value = 0.2
    return m


def triangulated(v, f):
    bm = bmesh.new(); vs = [bm.verts.new(p) for p in to_b(v)]
    for g in f:
        try: bm.faces.new([vs[i] for i in g])
        except ValueError: pass
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.triangulate(bm, faces=[g for g in bm.faces if len(g.verts) > 4])
    me = bpy.data.meshes.new('m'); bm.to_mesh(me); bm.free(); return me


# ---------- plaster masses ----------
cc = bpy.data.collections.new('cutters'); sc.collection.children.link(cc)
objs = []
for n, m in enumerate(masses):
    ob = bpy.data.objects.new(f'mass{n}', triangulated(*m['geo'])); sc.collection.objects.link(ob); objs.append(ob)
    a = m['bb']; hit = []
    for c in cutters:
        b = c['bb']
        if c.get('only') not in (None, m): continue
        if c.get('only') is None and (a[1] < b[0] or b[1] < a[0] or a[3] < b[2] or b[3] < a[2] or a[5] < b[4] or b[5] < a[4]): continue
        hit.append(c)
    if m['bevel']:
        b = ob.modifiers.new('b', 'BEVEL'); b.width = m['bevel']; b.segments = 2; b.limit_method = 'ANGLE'; b.angle_limit = math.radians(30)
    if hit:
        V, F_ = [], []
        for c in hit:
            k = len(V); V += [list(p) for p in c['geo'][0]]; F_ += [[i + k for i in g] for g in c['geo'][1]]
        co = bpy.data.objects.new(f'cut{n}', triangulated(V, F_)); cc.objects.link(co)
        b = ob.modifiers.new('bool', 'BOOLEAN'); b.operation = 'DIFFERENCE'; b.solver = 'EXACT'; b.object = co; b.use_self = True
dg = bpy.context.evaluated_depsgraph_get(); dg.update()
allV, allF, allC, nv = [], [], [], 0
solid = np.array([m['bb'] for m in masses if m['hide']]); owner = [i for i, m in enumerate(masses) if m['hide']]
def buried(q, n3, me_):
    """every corner of the face lies inside one other building, clear of its rounded edges"""
    k = int(np.argmax(np.abs(n3))); ok = np.ones(len(solid), bool)
    for ax, (lo, hi) in enumerate(((0, 1), (2, 3), (4, 5))):
        pad = .005 if ax == k else .10; top = .33 if ax == 1 else 0
        ok &= (solid[:, lo] + pad < q[:, ax].min()) & (solid[:, hi] - pad - top > q[:, ax].max())
    ok[[i for i, o in enumerate(owner) if o == me_]] = False; return ok.any()
for no, (ob, m) in enumerate(zip(objs, masses)):
    ev = ob.evaluated_get(dg); me = ev.to_mesh()
    v = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3); w = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
    if len(me.polygons) < 4: log('!! empty mass', m['bb'])
    for p in me.polygons:
        c = p.center; nb = p.normal; c3 = np.array([c[0], c[2], -c[1]]); n3 = np.array([nb[0], nb[2], -nb[1]])
        if n3[1] < -0.9 and c3[1] < 0.2 and c3[1] > -1: continue
        if m.get('skipx') and abs(n3[0]) > 0.9: continue
        if (n3[0] < -.8 and -7.5 < c3[0] < -7.3 and c3[2] > 7.8) or (n3[0] > .8 and 7.3 < c3[0] < 7.5 and c3[2] > 6): continue   # backs no visitor can see
        if buried(w[list(p.vertices)] + n3 * .03, n3, no): continue
        allF.append([i + nv for i in p.vertices]); allC += [m['tint']] * len(p.vertices)
    allV.append(w); nv += len(w); ev.to_mesh_clear()
for o in objs + list(cc.objects): bpy.data.objects.remove(o)
log('plaster faces', len(allF))


def finish(ob, angle=40, weighted=True):
    me = ob.data; me.validate()
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context='VERTS')
    if weighted: bmesh.ops.triangulate(bm, faces=[g for g in bm.faces if len(g.verts) > 4])
    bm.to_mesh(me); bm.free()
    me.shade_smooth(); me.set_sharp_from_angle(angle=math.radians(angle))
    if weighted:
        w = ob.modifiers.new('wn', 'WEIGHTED_NORMAL'); w.keep_sharp = True; w.weight = 80


MAT = {}
def surface(name, v, f, col, scale=1.0, warp=True, angle=40, weighted=True):
    """lightmapped surface: UV0 is a metric box projection"""
    MAT[name] = material(name, scale=scale)
    ob = make_object(name, v, f, None, col, MAT[name], warp); finish(ob, angle, weighted)
    me = ob.data; uv = me.uv_layers.new(name='UVMap'); co = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    out = np.zeros((len(me.loops), 2))
    for p in me.polygons:
        n = np.abs(p.normal); k = int(np.argmax(n * [1, 1, 1.0]))
        for l in p.loop_indices:
            x, y, z = co[me.loops[l].vertex_index]; out[l] = (y, z) if k == 0 else ((x, z) if k == 1 else (x, -y))
        c = p.center
        for X, Z, R, y0, y1 in LATHES if name == 'Plaster' and k < 2 else ():   # round things wrap the texture instead of switching planes
            if not (y0 - .1 < c[2] < y1 + .1 and math.hypot(c[0] - X, -c[1] - Z) < R + .1): continue
            a0 = math.atan2(-c[1] - Z, c[0] - X); wrap = max(1, round(2 * math.pi * R / 2.6)) * 2.6 / (2 * math.pi)
            for l in p.loop_indices: x, y, z = co[me.loops[l].vertex_index]; a = math.atan2(-y - Z, x - X); a = a0 + (a - a0 + math.pi) % (2 * math.pi) - math.pi; out[l] = (a * wrap, z)
    uv.data.foreach_set('uv', out.ravel()); me.uv_layers.new(name='Light'); return ob


def merge(parts):
    V, F_, k = [], [], 0
    for v, f in parts: V.append(np.asarray(v)); F_ += [[i + k for i in g] for g in f]; k += len(v)
    return np.concatenate(V), F_

lit = {}
lit['Plaster'] = surface('Plaster', np.concatenate(allV), allF, np.array(allC))
v, f = merge(PAVE); lit['Paving'] = surface('Paving', v, f, np.tile(srgb('#cfc6b4'), (sum(map(len, f)), 1)), .8, False, 180, False)
v, f = merge(ROCK); lit['Rock'] = surface('Rock', v, f, np.tile(srgb('#a8957a'), (sum(map(len, f)), 1)), .8, False, 28, False)
v, f = merge(SAND); lit['Sand'] = surface('Sand', v, f, np.tile(srgb('#dcc7a0'), (sum(map(len, f)), 1)), .85, False, 180, False)
detail = {}
def detail_obj(name, b, warp=True):
    if not b.n: return None
    MAT[name] = MAT.get(name) or material(name)
    ob = make_object('D_' + name, np.concatenate(b.v), b.f, b.uv, b.c, MAT[name], warp); finish(ob, 42, name not in ('Thatch', 'Cloth', 'Check')); return ob
for k, b in D.items(): detail[k] = detail_obj(k, b)
sails = [detail_obj(k, b, False) for k, b in SAILS.items()]
for k, o in zip(SAILS, sails):
    o.name = 'S_' + k; Mx = np.eye(4); R_ = np.stack([WF.m[0], WF.m[1], WF.m[2]], 1)  # columns = local axes in three space
    A = np.array([[1, 0, 0], [0, 0, -1], [0, 1, 0]]); Mx[:3, :3] = A @ R_ @ A.T; Mx[:3, 3] = to_b(HUB[None])[0]
    from mathutils import Matrix; o.matrix_world = Matrix(Mx.tolist())
detail = {k: o for k, o in detail.items() if o}
g = MAT['Glow'].node_tree; b = g.nodes['Principled BSDF']; b.inputs['Emission Color'].default_value = (1, .55, .22, 1); b.inputs['Emission Strength'].default_value = 4
b = MAT['Glass'].node_tree.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = .08
for l in list(MAT['Glass'].node_tree.links):
    if l.to_socket.name == 'Base Color': MAT['Glass'].node_tree.links.remove(l)
b.inputs['Base Color'].default_value = (.03, .04, .05, 1)

# ---------- light ----------
sky = np.fromfile(CACHE + 'cyclades-sky.f32', np.float32); im = bpy.data.images.new('sky', 512, 256, float_buffer=True); im.colorspace_settings.name = 'Linear Rec.709'; im.pixels.foreach_set(sky); im.update()
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; nt = w.node_tree
tx = nt.nodes.new('ShaderNodeTexEnvironment'); tx.image = im; nt.links.new(tx.outputs[0], nt.nodes['Background'].inputs[0])
sd = bpy.data.lights.new('sun', 'SUN'); sd.energy = 5.0; sd.color = (1, .62, .31); sd.angle = .012; so = bpy.data.objects.new('sun', sd); sc.collection.objects.link(so)
from mathutils import Vector
so.rotation_euler = Vector((-SUN[0], SUN[2], -SUN[1])).to_track_quat('-Z', 'Y').to_euler()
for p, pw in lamps:
    L = bpy.data.lights.new('l', 'POINT'); L.energy = pw * 2.7; L.color = (1, .60, .27); L.shadow_soft_size = .06
    o = bpy.data.objects.new('l', L); o.location = to_b(np.array([p]))[0]; sc.collection.objects.link(o)
seabed = make_object('sea', np.array([[-300, SEA_Y, -300], [300, SEA_Y, -300], [300, SEA_Y, 300], [-300, SEA_Y, 300]]), [[0, 3, 2, 1]], None, np.tile((.05, .1, .13), (4, 1)), material('sea', .15), False)

if '--render' in argv:
    cam = bpy.data.cameras.new('c'); co = bpy.data.objects.new('c', cam); sc.collection.objects.link(co); sc.camera = co; cam.sensor_fit = 'VERTICAL'; cam.angle = math.radians(72)
    W_px = opt('--w', 640); sc.render.resolution_x, sc.render.resolution_y = W_px, W_px * 9 // 16; sc.cycles.samples = opt('--spp', 24); sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'AgX'; sc.view_settings.exposure = -.3
    views = dict(street=(0, 1.66, 28, 0, 0), street2=(-1.2, 1.66, 19.5, -8, 2), church=(0, 1.66, 24, 180, 8), plaza=(-.8, 1.66, 0, 54, 14), plazas=(-2.5, 1.66, -6.5, 170, 8), taverna=(10.3, 1.66, -4.2, 180, 4), terrace=(11.6, 1.66, -4.4, 10, -4), east=(11.4, 1.66, -2.1, -52, 0), overlook=(.4, 1.66, -17.6, 14, 0), stairs=(-9.3, 1.66, -18, 2, -12), cove=(-13.5, -5.9, -31.5, -4, 2), back=(-12, -6.1, -37, 185, 12), alley=(-3.2, 1.66, 6.3, 90, 4), shore=(-4, 1.66, -10.5, 80, 2), top=(0, 75, -2, 0, -89), side=(48, 22, -48, 135, -18))
    only = opt('--views', 'all')
    for n, (x, y, z, yaw, pitch) in views.items():
        if only != 'all' and n not in only.split(','): continue
        a, p = math.radians(yaw), math.radians(pitch); d = Vector((-math.sin(a) * math.cos(p), math.cos(a) * math.cos(p), math.sin(p)))
        co.location = (x, -z, y); co.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler(); sc.render.filepath = opt('--out', '/tmp/') + n + '.jpg'; sc.render.image_settings.file_format = 'JPEG'; bpy.ops.render.render(write_still=True)
    log('rendered')


def evaluated(ob):
    dg = bpy.context.evaluated_depsgraph_get(); e = ob.evaluated_get(dg); me = bpy.data.meshes.new_from_object(e, preserve_all_data_layers=True, depsgraph=dg); return me


# ---------- lightmap ----------
E_SCALE = 2.0   # brightest baked radiance kept
if '--nobake' not in argv:
    for ob in lit.values(): me = evaluated(ob); ob.modifiers.clear(); ob.data = me
    for ob in list(detail.values()): me = evaluated(ob); ob.modifiers.clear(); ob.data = me
    bpy.ops.object.select_all(action='DESELECT')
    for ob in lit.values(): ob.select_set(True); ob.data.uv_layers['Light'].active = True; bpy.context.view_layer.objects.active = ob
    for ob in (lit['Sand'], lit['Rock']): ob.scale = (.55,) * 3   # coarser texels where nobody looks closely
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.0008, area_weight=0, correct_aspect=True, scale_to_bounds=False, margin_method='FRACTION')
    bpy.ops.object.mode_set(mode='OBJECT')
    for ob in (lit['Sand'], lit['Rock']): ob.scale = (1 / .55,) * 3
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    area = sum(p.area for ob in lit.values() for p in ob.data.polygons); uva = 0
    for ob in lit.values():
        me = ob.data; u = np.empty(len(me.loops) * 2); me.uv_layers['Light'].data.foreach_get('uv', u); u = u.reshape(-1, 2)
        for p in me.polygons: q = u[list(p.loop_indices)]; uva += abs(sum(q[i][0] * q[i - 1][1] - q[i - 1][0] * q[i][1] for i in range(len(q)))) / 2
    log(f'lightmap uv: {area:.0f} m2, coverage {uva:.2f}, ~{math.sqrt(uva * LM * LM / area):.0f} texels/m')
    sc.cycles.samples = SAMPLES; sc.cycles.max_bounces = 6; sc.cycles.diffuse_bounces = 5; sc.cycles.sample_clamp_indirect = 6; sc.cycles.use_denoising = False
    img = bpy.data.images.new('light', LM, LM, float_buffer=True)
    for ob in lit.values():
        nt = ob.data.materials[0].node_tree; t = nt.nodes.new('ShaderNodeTexImage'); t.image = img; nt.nodes.active = t; u = nt.nodes.new('ShaderNodeUVMap'); u.uv_map = 'Light'; nt.links.new(u.outputs[0], t.inputs[0])
    for ob in detail.values(): a = ob.data.color_attributes.new('Light', 'FLOAT_COLOR', 'CORNER'); ob.data.color_attributes.active_color = a
    bk = sc.render.bake; bk.margin = 6; acc = np.zeros(LM * LM * 4, np.float32); vac = {k: 0 for k in detail}
    for sun_on, passes in ((True, {'INDIRECT'}), (False, {'DIRECT'})):   # everything except the sun's direct hit
        so.hide_render = not sun_on
        bk.target = 'IMAGE_TEXTURES'; bpy.ops.object.select_all(action='DESELECT')
        for ob in lit.values(): ob.select_set(True); bpy.context.view_layer.objects.active = ob
        bpy.ops.object.bake(type='DIFFUSE', pass_filter=passes, use_clear=True); b = np.empty(LM * LM * 4, np.float32); img.pixels.foreach_get(b); acc += b; log('lightmap', passes)
        bk.target = 'VERTEX_COLORS'
        for k, ob in detail.items():
            bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active = ob
            bpy.ops.object.bake(type='DIFFUSE', pass_filter=passes); a = ob.data.color_attributes['Light']; c = np.empty(len(a.data) * 4, np.float32); a.data.foreach_get('color', c); vac[k] = vac[k] + c.reshape(-1, 4)[:, :3]
        log('vertex light', passes)
    np.save(CACHE + 'light.npy', acc.reshape(LM, LM, 4)[:, :, :3])
    for k, ob in detail.items():   # vertices buried in a neighbour bake black (both ends of a baluster): lift them to their surroundings
        me = ob.data; n = len(me.loops); c = np.asarray(vac[k], float); P = np.empty(len(me.vertices) * 3); me.vertices.foreach_get('co', P); vi = np.empty(n, int); me.loops.foreach_get('vertex_index', vi); P = P.reshape(-1, 3)[vi]
        N = np.empty(n * 3); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3); ax = np.abs(N).argmax(1); cls = ax * 2 + (N[np.arange(n), ax] > 0); lum = c.mean(1)
        # one light value per vertex and normal, so corners can be welded in the GLB
        key = np.concatenate([vi[:, None], np.round(N * 20).astype(int)], 1); _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel(); cnt = np.bincount(inv); c = np.stack([np.bincount(inv, c[:, j]) / cnt for j in range(3)], 1)[inv]
        for size, extra in ((.3, cls), (.6, np.zeros(n, int))):
            g = np.concatenate([np.floor(P / size).astype(int), extra[:, None]], 1); _, inv = np.unique(g, axis=0, return_inverse=True); inv = inv.ravel(); mean = np.bincount(inv, lum) / np.bincount(inv); up = lum >= mean[inv]; w = np.bincount(inv, up); hi = np.stack([np.bincount(inv, c[:, j] * up) / np.maximum(w, 1) for j in range(3)], 1); c = np.maximum(c, hi[inv] * (.6 if size < .5 else .35))
        vac[k] = c
    img.pixels.foreach_set(np.r_[acc.reshape(-1, 4)[:, :3].ravel()[:0], np.concatenate([acc.reshape(-1, 4)[:, :3], np.ones((LM * LM, 1), np.float32)], 1).ravel()]); img.update()
    den = acc.reshape(LM, LM, 4)[:, :, :3]
    try:   # OpenImageDenoise through the compositor
        img.filepath_raw = CACHE + 'light.exr'; img.file_format = 'OPEN_EXR'; img.save()
        s2 = bpy.data.scenes.new('comp'); s2.render.resolution_x = s2.render.resolution_y = LM; s2.render.resolution_percentage = 100
        ng = bpy.data.node_groups.new('comp', 'CompositorNodeTree'); ng.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor'); s2.compositing_node_group = ng
        i = ng.nodes.new('CompositorNodeImage'); i.image = bpy.data.images.load(CACHE + 'light.exr'); d_ = ng.nodes.new('CompositorNodeDenoise'); o = ng.nodes.new('NodeGroupOutput'); ng.links.new(i.outputs[0], d_.inputs[0]); ng.links.new(d_.outputs[0], o.inputs[0])
        s2.render.image_settings.file_format = 'OPEN_EXR'; s2.render.image_settings.color_depth = '32'; s2.render.filepath = CACHE + 'light_dn.exr'; s2.view_settings.view_transform = 'Raw'
        bpy.ops.render.render(write_still=True, scene='comp'); r = bpy.data.images.load(CACHE + 'light_dn.exr'); q = np.empty(LM * LM * 4, np.float32); r.pixels.foreach_get(q); den = q.reshape(LM, LM, 4)[:, :, :3]; log('denoised', float(den.mean()), float(acc.reshape(-1, 4)[:, :3].mean()))
    except Exception as e: log('!! denoise failed, using the raw bake', repr(e))
    oetf = lambda x: np.where(x <= .0031308, x * 12.92, 1.055 * np.power(np.maximum(x, 1e-9), 1 / 2.4) - .055)
    e8 = oetf(np.clip(den / E_SCALE, 0, 1)); out = bpy.data.images.new('out', LM, LM); out.pixels.foreach_set(np.concatenate([e8, np.ones((LM, LM, 1))], 2).astype(np.float32).ravel())
    out.filepath_raw = OUT + 'cyclades-village-light.webp'; out.file_format = 'WEBP'; out.save(quality=93)
    log('p50/p99 light', np.percentile(den, 50), np.percentile(den, 99))

    # ---------- GLB ----------
    BIN = bytearray(); acs, views_, meshes, nodes, mats = [], [], [], [], []
    def view(data, stride=None, target=34962):
        while len(BIN) % 4: BIN.append(0)
        v = dict(buffer=0, byteOffset=len(BIN), byteLength=len(data), target=target)
        if stride: v['byteStride'] = stride
        BIN.extend(data); views_.append(v); return len(views_) - 1
    def acc_(data, ct, ty, n, stride=None, norm=False, target=34962, **kw):
        acs.append(dict(bufferView=view(data, stride, target), componentType=ct, count=n, type=ty, **(dict(normalized=True) if norm else {}), **kw)); return len(acs) - 1
    def write_mesh(ob, name, light=None, local=False):
        me = ob.data if light is not None or name in lit else evaluated(ob); me.calc_loop_triangles(); nl = len(me.loops)
        def get(c, a, n, t=np.float32): r = np.empty(len(c) * n, t); c.foreach_get(a, r); return r.reshape(-1, n) if n > 1 else r
        vi = get(me.loops, 'vertex_index', 1, np.int32); P = get(me.vertices, 'co', 3)[vi]; N = get(me.corner_normals, 'vector', 3); U = get(me.uv_layers['UVMap'].data, 'uv', 2); C = get(me.color_attributes['Tint'].data, 'color', 4)[:, :3]
        tri = get(me.loop_triangles, 'loops', 3, np.int32); T = lambda q: np.stack([q[:, 0], q[:, 2], -q[:, 1]], 1); P, N = T(P), T(N); U = U - np.floor(U.min(0)) if name not in ('SignTaverna', 'SignMenu', 'Check') else U
        lo, hi = P.min(0), P.max(0); ctr, half = (lo + hi) / 2, np.maximum((hi - lo) / 2, 1e-5); half[:] = half.max()
        cols = [np.pad(np.round((P - ctr) / half * 32767).astype('<i2'), ((0, 0), (0, 1))), np.pad(np.round(N * 127).astype('i1'), ((0, 0), (0, 1))), U.astype('<f4'), np.pad(np.round(np.clip(C, 0, 1) * 255).astype('u1'), ((0, 0), (0, 1)), constant_values=255)]
        fmt = [('POSITION', 5122, 'VEC3', 8, True), ('NORMAL', 5120, 'VEC3', 4, True), ('TEXCOORD_0', 5126, 'VEC2', None, False), ('COLOR_0', 5121, 'VEC4', None, True)]
        if name in lit: cols.append(np.round(np.clip(get(me.uv_layers['Light'].data, 'uv', 2), 0, 1) * 65535).astype('<u2')); fmt.append(('TEXCOORD_1', 5123, 'VEC2', None, True))
        if light is not None: cols.append(np.pad(np.round(np.sqrt(np.clip(light / E_SCALE, 0, 1)) * 255).astype('u1'), ((0, 0), (0, 1)), constant_values=255)); fmt.append(('_LIGHT', 5121, 'VEC4', None, True))
        raw = np.concatenate([c.view('u1').reshape(nl, -1) for c in cols], 1); key = np.ascontiguousarray(raw).view(np.dtype((np.void, raw.shape[1]))).ravel(); _, first, inv = np.unique(key, return_index=True, return_inverse=True)
        idx = inv.ravel()[tri]; idx = idx[(idx[:, 0] != idx[:, 1]) & (idx[:, 1] != idx[:, 2]) & (idx[:, 0] != idx[:, 2])]; order = np.full(len(first), -1); fl = idx.ravel(); u_, fi = np.unique(fl, return_index=True); seq = u_[np.argsort(fi)]; order[seq] = np.arange(len(seq)); idx = order[idx]; first = first[seq]; n = len(first)
        at = {}
        for c, (sem, ct, ty, st, nm) in zip(cols, fmt):
            kw = {}
            if sem == 'POSITION': q = c[first][:, :3]; kw = dict(min=[int(x) for x in q.min(0)], max=[int(x) for x in q.max(0)])   # raw integers, as the spec asks for normalised accessors
            at[sem] = acc_(np.ascontiguousarray(c[first]).tobytes(), ct, ty, n, st, nm, **kw)
        big = n > 65535; i_ = acc_(idx.astype('<u4' if big else '<u2').tobytes(), 5125 if big else 5123, 'SCALAR', idx.size, target=34963)
        mats.append(dict(name=name)); meshes.append(dict(name=name, primitives=[dict(attributes=at, indices=i_, material=len(mats) - 1)])); nodes.append(dict(name=ob.name, mesh=len(meshes) - 1, translation=[float(x) for x in ctr], scale=[float(x) for x in half]))
        log(f'  {ob.name:14s} {n:7d} verts {len(idx):7d} tris'); return len(nodes) - 1
    top = [write_mesh(ob, k) for k, ob in lit.items()] + [write_mesh(ob, k, np.asarray(vac[k])) for k, ob in detail.items()]
    kids = [write_mesh(o, n) for o, n in zip(sails, SAILS)]; q = Matrix(np.stack([WF.m[0], WF.m[1], WF.m[2]], 1).tolist()).to_quaternion()
    nodes.append(dict(name='Sails', children=kids, translation=[float(x) for x in HUB], rotation=[q.x, q.y, q.z, q.w])); top.append(len(nodes) - 1)
    js = dict(asset=dict(version='2.0', generator='build_cyclades_village.py'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'], scene=0, scenes=[dict(nodes=top, extras=dict(anchors=anchors, lightScale=E_SCALE))], nodes=nodes, meshes=meshes, materials=mats, accessors=acs, bufferViews=views_, buffers=[dict(byteLength=len(BIN))])
    j = json.dumps(js, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); BIN.extend(b'\0' * (-len(BIN) % 4)); js['buffers'][0]['byteLength'] = len(BIN)
    with open(OUT + 'cyclades-village.glb', 'wb') as fh: fh.write(struct.pack('<III', 0x46546C67, 2, 28 + len(j) + len(BIN)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(BIN), 0x004E4942) + BIN)
    log('GLB', os.path.getsize(OUT + 'cyclades-village.glb') // 1024, 'KB; lightmap', os.path.getsize(OUT + 'cyclades-village-light.webp') // 1024, 'KB')
