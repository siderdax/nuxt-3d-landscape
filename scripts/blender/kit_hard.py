"""Hard-surface builders: sweeps, turned rings, lofted hulls and plates. Run after kit_mesh.py.

Angles are degrees clockwise from north (-z) toward +x, as in the runtime layouts.
"""


def solid(B_, F, V, Fc, U, tint):
    """closed shape: turns the faces outward whatever order they came in"""
    V = np.asarray(V, float); vol = 0
    for q in Fc:
        for i in range(1, len(q) - 1): vol += np.dot(V[q[0]], np.cross(V[q[i]], V[q[i + 1]]))
    if vol < 0: Fc = [q[::-1] for q in Fc]; U = [u[::-1] for u in U]
    B_.add(F(V), Fc, U, tint)


def sweep(B_, F, P, side, prof, tint, closed=False, scale=None):
    """closed profile [(along side, along normal)...] pushed along the points P"""
    P = np.asarray(P, float); n, m = len(P), len(prof); T = np.roll(P, -1, 0) - np.roll(P, 1, 0) if closed else np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    S = np.broadcast_to(np.asarray(side, float), P.shape); N = np.cross(T, S); N /= np.linalg.norm(N, axis=1)[:, None]; L = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]); per = np.concatenate([[0], np.cumsum([math.dist(prof[i], prof[(i + 1) % m]) for i in range(m)])])
    V = np.concatenate([P[i] + sum(np.array([S[i] * a + N[i] * b]) * (1 if scale is None else scale[i]) for a, b in [q]) for i in range(n) for q in prof]); Fc, U = [], []
    for i in range(n if closed else n - 1):
        k = (i + 1) % n
        for j in range(m): l = (j + 1) % m; Fc.append([i * m + j, k * m + j, k * m + l, i * m + l]); d = L[i + 1] if i + 1 < n else L[i] + 1; U.append([(per[j], L[i]), (per[j], d), (per[j + 1], d), (per[j + 1], L[i])])
    if not closed: Fc += [list(range(m)), [(n - 1) * m + j for j in range(m)][::-1]]; U += [[tuple(q) for q in prof], [tuple(q) for q in prof][::-1]]
    solid(B_, F, V, Fc, U, tint)


def P_(r, a, y=0.0, c=(0, 0)): a = math.radians(a); return (c[0] + r * math.sin(a), y, c[1] - r * math.cos(a))


def ring(B_, prof, a0, a1, tint, c=(0, 0), y=0.0, step=1.0, F=WORLD):
    """closed profile [(radius, height)...] turned from a0 to a1 degrees"""
    full = abs(a1 - a0) >= 359.9; rm = max(p[0] for p in prof); n = max(3, int(math.radians(abs(a1 - a0)) * rm / step)); m = len(prof); A_ = np.linspace(a0, a1, n + 1)[:n if full else n + 1]; V = [P_(r, a, y + h, c) for a in A_ for r, h in prof]; Fc, U = [], []; per = np.concatenate([[0], np.cumsum([math.dist(prof[i], prof[(i + 1) % m]) for i in range(m)])]); k = len(A_)
    for i in range(k if full else k - 1):
        e = (i + 1) % k; u0, u1 = math.radians(abs(a1 - a0)) * rm * i / n, math.radians(abs(a1 - a0)) * rm * (i + 1) / n
        for j in range(m): l = (j + 1) % m; Fc.append([i * m + j, e * m + j, e * m + l, i * m + l]); U.append([(u0, per[j]), (u1, per[j]), (u1, per[j + 1]), (u0, per[j + 1])])
    if not full: Fc += [list(range(m)), [(k - 1) * m + j for j in range(m)][::-1]]; U += [[tuple(q) for q in prof], [tuple(q) for q in prof][::-1]]
    solid(B_, F, V, Fc, U, tint)


def rect_(r0, r1, y0, y1): return [(r0, y0), (r1, y0), (r1, y1), (r0, y1)]


def face_in(r, a, y=0.0, c=(0, 0)): o = P_(r, a, y, c); a = math.radians(a); n = (-math.sin(a), 0, math.cos(a)); return Frame(o, (n[2], 0, -n[0]), (0, 1, 0), n)     # local z looks at the centre


def smoothp(pr, n=3):
    """Catmull-Rom curve through the profile points"""
    q = np.array(pr, float); k = np.linspace(0, len(q) - 1, (len(q) - 1) * n + 1); i = np.clip(k.astype(int), 0, len(q) - 2); t = (k - i)[:, None]; p = lambda j: q[np.clip(j, 0, len(q) - 1)]; a, b, c, d = p(i - 1), p(i), p(i + 1), p(i + 2)
    return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3)


def add_faces(B_, F, V, Fc, U, tints):
    """like Buf.add, with one tint per face"""
    B_.v.append(F(np.asarray(V, float))); mir = Frame.mirrored
    for q, u, t in zip(Fc, U, tints):
        if mir: q, u = q[::-1], u[::-1]
        B_.f.append([i + B_.n for i in q]); B_.uv.extend(u); B_.c.extend([t] * len(q))
    B_.n += len(V)


def loft(B_, F, secs, tint, seg=32, fine=4):
    """superellipse sections (z, half width, half height, centre y, exponent) along local z; tint may be fn(z, x, y)"""
    S = np.array(secs, float); k = np.linspace(0, len(S) - 1, (len(S) - 1) * fine + 1); i = np.clip(k.astype(int), 0, len(S) - 2); t = (k - i)[:, None]; p = lambda j: S[np.clip(j, 0, len(S) - 1)]; a, b, c, d = p(i - 1), p(i), p(i + 1), p(i + 2)
    S = .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t ** 2 + (3 * b - a - 3 * c + d) * t ** 3); S[:, 1:3] = np.maximum(S[:, 1:3], .004); th = np.linspace(0, 2 * PI, seg, endpoint=False); V, Fc, U, C = [], [], [], []
    for z, w, h, y, n in S: V += [(w * np.sign(math.cos(q)) * abs(math.cos(q)) ** (2 / n), y + h * np.sign(math.sin(q)) * abs(math.sin(q)) ** (2 / n), z) for q in th]
    for a in range(len(S) - 1):
        for j in range(seg):
            l = (j + 1) % seg; q = [a * seg + j, a * seg + l, (a + 1) * seg + l, (a + 1) * seg + j]; m = np.mean([V[r] for r in q], 0); Fc.append(q); w = 2 * PI * max(S[:, 1].max(), S[:, 2].max()); U.append([(j / seg * w, S[a, 0]), ((j + 1) / seg * w, S[a, 0]), ((j + 1) / seg * w, S[a + 1, 0]), (j / seg * w, S[a + 1, 0])]); C.append(tint(m[2], m[0], m[1]) if callable(tint) else tint)
    Fc += [list(range(seg))[::-1], [(len(S) - 1) * seg + j for j in range(seg)]]; U += [[(0, 0)] * seg] * 2; C += [C[0], C[-1]]; add_faces(B_, F, V, Fc, U, C)


def slab(B_, F, poly, y0, y1, tint, top=.8):
    """flat plate from an outline [(x, z)...], a little smaller on top"""
    n = len(poly); c = np.mean(poly, 0); q = [(x, y0, z) for x, z in poly] + [(c[0] + (x - c[0]) * top, y1, c[1] + (z - c[1]) * top) for x, z in poly]; Fc = [list(range(n)), list(range(n, 2 * n))[::-1]] + [[i, n + i, n + (i + 1) % n, (i + 1) % n] for i in range(n)]; solid(B_, F, q, Fc, [[(q[k][0], q[k][2]) if f_ < 2 else (q[k][0] + q[k][2], q[k][1]) for k in face] for f_, face in enumerate(Fc)], tint)


def plate(B_, F, p, u, v, tint, step=1.5):
    p, u, v = (np.array(q, float) for q in (p, u, v)); nu, nv = max(1, int(np.linalg.norm(u) / step)), max(1, int(np.linalg.norm(v) / step)); V = [p + u * i / nu + v * j / nv for j in range(nv + 1) for i in range(nu + 1)]; a, b = np.linalg.norm(u), np.linalg.norm(v)
    B_.add(F(np.array(V)), [[j * (nu + 1) + i, j * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i + 1, (j + 1) * (nu + 1) + i] for j in range(nv) for i in range(nu)], [[(a * (i + q) / nu, b * (j + r) / nv) for q, r in ((0, 0), (1, 0), (1, 1), (0, 1))] for j in range(nv) for i in range(nu)], tint)
def facets(B_, F, c, s, tint, faces='lrduf'):
    """box without the sides nobody can see: l r (x), d u (y), b f (z)"""
    c, h = np.array(c, float), np.array(s, float) / 2; V, Fc, U = [], [], []
    for k in faces:
        ax, sg = {'l': (0, -1), 'r': (0, 1), 'd': (1, -1), 'u': (1, 1), 'b': (2, -1), 'f': (2, 1)}[k]; a, b = (ax + 1) % 3, (ax + 2) % 3; Fc.append(list(range(len(V), len(V) + 4))); q = []
        for m, n in ((-1, -1), (1, -1), (1, 1), (-1, 1))[::sg]: v = np.zeros(3); v[ax], v[a], v[b] = sg * h[ax], m * h[a], n * h[b]; V.append(v + c); q.append((m * h[a], n * h[b]) if h[b] >= h[a] else (n * h[b], m * h[a]))
        U.append(q)
    B_.add(F(np.array(V)), Fc, U, tint)
