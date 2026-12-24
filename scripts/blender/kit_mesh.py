"""Mesh-building helpers shared by the scene builds (numpy buffers, no per-part operators).

Everything is authored in Three.js space (x right, y up, z toward the viewer) and converted
to Blender space (x, -z, y) when the mesh is created, so numbers match the scene code.
"""
import bpy, bmesh, math, random
import numpy as np

PI = math.pi


def srgb(h):
    h = h.lstrip('#')
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4 for v in c)


# ---------- noise ----------
def _hash(ix, iy, iz):
    h = np.sin(ix * 127.1 + iy * 311.7 + iz * 74.7) * 43758.5453
    return h - np.floor(h)


def vnoise(p):
    p = np.asarray(p, float)
    i = np.floor(p); f = p - i
    f = f * f * f * (f * (f * 6 - 15) + 10)
    x, y, z = i[:, 0], i[:, 1], i[:, 2]
    fx, fy, fz = f[:, 0], f[:, 1], f[:, 2]
    def l(a, b, t): return a + (b - a) * t
    c = [_hash(x + dx, y + dy, z + dz) for dz in (0, 1) for dy in (0, 1) for dx in (0, 1)]
    return l(l(l(c[0], c[1], fx), l(c[2], c[3], fx), fy), l(l(c[4], c[5], fx), l(c[6], c[7], fx), fy), fz) * 2 - 1


def fbm(p, octaves=4, gain=0.5, ridged=False):
    p = np.asarray(p, float)
    s = np.zeros(len(p)); a = 1.0; n = 0
    for o in range(octaves):
        v = vnoise(p * (2.03 ** o) + o * 17.3)
        s += a * ((1 - 2 * np.abs(v)) if ridged else v); n += a; a *= gain
    return s / n


def wobble(p, amp=0.02, scale=0.55):
    """Shared hand-built irregularity: applied to walls and joinery alike so they stay aligned."""
    p = np.asarray(p, float)
    q = p * scale
    return p + amp * np.stack([vnoise(q + 11.1), vnoise(q + 47.7) * 0.6, vnoise(q + 83.9)], 1)


# ---------- buffers ----------
class Buf:
    def __init__(self, name):
        self.name = name; self.v = []; self.f = []; self.uv = []; self.c = []; self.n = 0

    def add(self, v, f, uv, tint):
        v = np.asarray(v, float)
        if len(tint) != 3 or isinstance(tint, str): raise ValueError(f'{self.name}: tint must be a linear rgb triple, got {tint!r}')
        self.v.append(v)
        for face, fu in zip(f, uv):
            if Frame.mirrored: face, fu = face[::-1], fu[::-1]
            self.f.append([i + self.n for i in face])
            self.uv.extend(fu)
            self.c.extend([tint] * len(face))
        self.n += len(v)


def to_b(v):
    v = np.asarray(v, float)
    return np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1)


def make_object(name, v, f, uv=None, col=None, mat=None, warp=True):
    v = np.asarray(v, float)
    if warp: v = wobble(v)
    me = bpy.data.meshes.new(name)
    me.from_pydata(to_b(v).tolist(), [], [list(x) for x in f])
    if uv is not None:
        l = me.uv_layers.new(name='UVMap'); l.data.foreach_set('uv', np.asarray(uv, float).ravel())
    if col is not None:
        a = me.color_attributes.new('Tint', 'FLOAT_COLOR', 'CORNER')
        c = np.ones((len(me.loops), 4)); c[:, :3] = np.asarray(col, float)
        a.data.foreach_set('color', c.ravel())
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    if mat: me.materials.append(mat)
    return ob


# ---------- frames ----------
class Frame:
    """origin + right/up/out axes; local coords (a, b, c) -> world"""
    def __init__(self, o=(0, 0, 0), r=(1, 0, 0), u=(0, 1, 0), n=(0, 0, 1)):
        self.o = np.array(o, float); self.m = np.array([r, u, n], float)

    mirrored = False  # handedness of the frame used last: Buf.add flips faces to match

    def __call__(self, p):
        Frame.mirrored = np.linalg.det(self.m) < 0
        return np.asarray(p, float) @ self.m + self.o

    def at(self, a, b, c=0, rz=0, ry=0, rx=0):
        f = Frame(self((np.array([[a, b, c]])))[0]); f.m = rot(rx, ry, rz) @ self.m
        return f


def rot(rx=0, ry=0, rz=0):
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    X = np.array([[1, 0, 0], [0, cx, sx], [0, -sx, cx]])
    Y = np.array([[cy, 0, -sy], [0, 1, 0], [sy, 0, cy]])
    Z = np.array([[cz, sz, 0], [-sz, cz, 0], [0, 0, 1]])
    return Z @ X @ Y


WORLD = Frame()


def wall_frame(face, plane, u, y):
    """frame on a wall: face in '+x','-x','+z','-z'; u is the coordinate along the wall"""
    n = {'+x': (1, 0, 0), '-x': (-1, 0, 0), '+z': (0, 0, 1), '-z': (0, 0, -1)}[face]
    r = np.cross((0, 1, 0), n)
    o = (plane, y, u) if face[1] == 'x' else (u, y, plane)
    return Frame(o, r, (0, 1, 0), n)


# ---------- primitives (local space -> frame -> buffer) ----------
_rng = random.Random(7)


def box(B, F, c, s, tint, r=0.0, taper=None):
    """box centred at c, size s. r>0 gives rounded, light-catching edges. v runs along the longest axis."""
    s = np.array(s, float); c = np.array(c, float); h = s / 2
    r = min(r, h.min() * 0.98)
    ox, oy = _rng.random() * 3, _rng.random() * 3
    long_ax = int(np.argmax(s))
    if r <= 0:
        axes = [np.array([-1, 1.0]) * h[k] for k in range(3)]
    else:
        axes = [np.array([-h[k], -h[k] + r, h[k] - r, h[k]]) for k in range(3)]
    n = len(axes[0]); idx = {}; V = []
    def vid(i, j, k):
        key = (i, j, k)
        if key not in idx:
            p = np.array([axes[0][i], axes[1][j], axes[2][k]])
            if r > 0:
                inn = np.clip(p, -(h - r), h - r); d = p - inn; L = np.linalg.norm(d)
                if L > 0: p = inn + d / L * r
            if taper is not None:
                t = (p[1] + h[1]) / s[1]; p[0] *= 1 + (taper - 1) * t; p[2] *= 1 + (taper - 1) * t
            idx[key] = len(V); V.append(p)
        return idx[key]
    Fc, U = [], []
    for ax in range(3):
        a, b = [(1, 2), (2, 0), (0, 1)][ax]
        va = long_ax if long_ax != ax else (a if s[a] > s[b] else b)
        ua = a if va == b else b
        for sgn in (0, n - 1):
            for i in range(n - 1):
                for j in range(n - 1):
                    q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                    if sgn == 0: q = q[::-1]
                    face = []; fu = []
                    for (p, t) in q:
                        k3 = [0, 0, 0]; k3[ax] = sgn; k3[a] = p; k3[b] = t
                        i3 = vid(*k3); face.append(i3)
                        fu.append((V[i3][ua] + ox + ax * 0.37, V[i3][va] + oy))
                    Fc.append(face); U.append(fu)
    B.add(F(np.array(V) + c), Fc, U, tint)


def lathe(B, F, prof, tint, seg=16, c=(0, 0, 0), close_bottom=True, close_top=True, wob=0.0, squash=1.0):
    """profile [(radius, y)...] around local Y; reversed when needed so the outside faces out"""
    q = [(0, prof[0][1])] + list(prof) + [(0, prof[-1][1])]
    if sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(q, q[1:] + q[:1])) < 0: prof = list(prof)[::-1]
    V, Fc, U = [], [], []
    m = len(prof); L = [0.0]
    for i in range(1, m): L.append(L[-1] + math.dist(prof[i], prof[i - 1]))
    R = max(p[0] for p in prof)
    for (r, y) in prof:
        for j in range(seg):
            a = j / seg * 2 * PI
            rr = r * (1 + wob * math.sin(a * 3 + y * 5) + wob * 0.6 * math.sin(a * 5 - y * 3))
            V.append((c[0] + math.cos(a) * rr, c[1] + y, c[2] + math.sin(a) * rr * squash))
    for i in range(m - 1):
        for j in range(seg):
            k = (j + 1) % seg
            Fc.append([i * seg + j, (i + 1) * seg + j, (i + 1) * seg + k, i * seg + k])
            u0, u1 = j / seg * 2 * PI * R, (j + 1) / seg * 2 * PI * R
            U.append([(u0, L[i]), (u0, L[i + 1]), (u1, L[i + 1]), (u1, L[i])])
    if close_bottom and prof[0][0] > 1e-4:
        Fc.append(list(range(seg))); U.append([(V[j][0], V[j][2]) for j in range(seg)])
    if close_top and prof[-1][0] > 1e-4:
        Fc.append([(m - 1) * seg + j for j in range(seg)][::-1]); U.append([(V[(m - 1) * seg + j][0], V[(m - 1) * seg + j][2]) for j in range(seg)][::-1])
    B.add(F(np.array(V)), Fc, U, tint)


def cyl(B, F, p, q, r0, r1, tint, seg=8, caps=True):
    tube(B, F, [p, q], [r0, r1], tint, seg, caps)


def tube(B, F, pts, rad, tint, seg=8, caps=True, flat=1.0):
    P = np.array(pts, float); n = len(P)
    if np.isscalar(rad): rad = [rad] * n
    T = np.gradient(P, axis=0) if n > 2 else np.repeat((P[-1] - P[0])[None], n, 0)
    T /= np.linalg.norm(T, axis=1)[:, None] + 1e-9
    up = np.array([0, 1, 0.0]) if abs(T[0][1]) < 0.9 else np.array([1.0, 0, 0])
    V, Fc, U = [], [], []; L = 0; o = _rng.random() * 3
    N = np.cross(T[0], up); N /= np.linalg.norm(N)
    for i in range(n):
        N = N - T[i] * N.dot(T[i]); N /= np.linalg.norm(N) + 1e-9
        Bn = np.cross(T[i], N)
        if i: L += np.linalg.norm(P[i] - P[i - 1])
        for j in range(seg):
            a = j / seg * 2 * PI
            V.append(P[i] + (N * math.cos(a) + Bn * math.sin(a) * flat) * rad[i])
        if i:
            l0 = L - np.linalg.norm(P[i] - P[i - 1])
            for j in range(seg):
                k = (j + 1) % seg
                Fc.append([(i - 1) * seg + j, (i - 1) * seg + k, i * seg + k, i * seg + j])
                w = 2 * PI * max(rad)
                u0, u1 = j / seg * w + o, (j + 1) / seg * w + o
                U.append([(u0, l0), (u1, l0), (u1, L), (u0, L)])
    if caps:
        Fc.append(list(range(seg))[::-1]); U.append([(0.02 * math.cos(j), 0.02 * math.sin(j)) for j in range(seg)])
        Fc.append([(n - 1) * seg + j for j in range(seg)]); U.append([(0.02 * math.cos(j), 0.02 * math.sin(j)) for j in range(seg)])
    B.add(F(np.array(V)), Fc, U, tint)


def ball(B, F, c, r, tint, seg=10, rings=7, scale=(1, 1, 1)):
    prof = [(math.sin(PI * i / rings) * r + (1e-3 if i in (0, rings) else 0), -math.cos(PI * i / rings) * r) for i in range(rings + 1)]
    G = Frame(F(np.array([c]))[0]); G.m = np.diag(scale) @ F.m
    lathe(B, G, prof, tint, seg)


def quad(B, F, pts, tint, uv=None):
    B.add(F(np.array(pts, float)), [[0, 1, 2, 3]], [uv or [(0, 0), (1, 0), (1, 1), (0, 1)]], tint)


def sheet(B, F, fn, nu, nv, tint, su=1.0, sv=1.0, flip=False):
    """parametric surface fn(u,v)->xyz, u,v in 0..1"""
    V = [fn(i / nu, j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    Fc, U = [], []
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            Fc.append([a, a + 1, a + nu + 2, a + nu + 1])
            U.append([(i / nu * su, j / nv * sv), ((i + 1) / nu * su, j / nv * sv), ((i + 1) / nu * su, (j + 1) / nv * sv), (i / nu * su, (j + 1) / nv * sv)])
            if flip: Fc[-1] = Fc[-1][::-1]; U[-1] = U[-1][::-1]
    B.add(F(np.array(V, float)), Fc, U, tint)
