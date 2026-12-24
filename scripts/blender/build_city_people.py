"""People of the City scene as seamless signed-distance meshes (see kit_sdf.py).

    blender -b --factory-startup -P scripts/blender/build_city_people.py [-- --render DIR]

Output: public/models/city/city-people.glb with nodes Coat, Hood, Jacket (walking, one hand raised
to hold an umbrella) and Diner (seated on a 47 cm stool, elbows on a counter). They face +Z, feet on
y = 0. Garments are painted in shades of magenta: the runtime swaps that for a colour per person.
"""
import os
exec(open(os.path.dirname(os.path.abspath(__file__)) + '/kit_sdf.py').read())
OUT = os.path.normpath(HERE + '../../public/models/city') + '/city-people.glb'; os.makedirs(os.path.dirname(OUT), exist_ok=True)
LEN = lambda P, c, s=(1, 1, 1): np.linalg.norm((P - A(*c)) * A(*s), axis=1)
KEY = np.array([1., 0., 1.])


def head(B, y, z, hair):
    """y, z = centre of the skull"""
    B.cone((0, y - .19, z - .025), (0, y - .08, z - .012), .054, .050, .03); B.ell((0, y, z), (.074, .100, .090), .02); B.ell((0, y - .062, z + .034), (.050, .046, .050), .03); B.ell((0, y - .018, z + .088), (.012, .020, .014), .014); B.ell((0, y - .034, z + .092), (.015, .010, .012), .010); B.both(lambda s: B.ell((s * .075, y - .012, z - .008), (.010, .026, .017), .010)); B.both(lambda s: B.ell((s * .030, y + .010, z + .088), (.016, .010, .010), .012, (0, 0, 0), True))
    if hair == 'bob': B.ell((0, y + .030, z - .018), (.092, .092, .104), .012); B.both(lambda s: B.chain([(s * .074, y + .03, z - .01), (s * .080, y - .05, z - .012), (s * .070, y - .11, z - .004)], [.030, .032, .016], .02)); B.chain([(0, y - .02, z - .075), (0, y - .11, z - .062)], [.060, .046], .03)
    if hair == 'short': B.ell((0, y + .036, z - .014), (.084, .080, .096), .010); B.ell((.02, y + .092, z + .034), (.052, .026, .046), .02)
    if hair == 'bun': B.ell((0, y + .028, z - .018), (.084, .086, .098), .010); B.ell((0, y + .076, z - .100), (.040, .038, .038), .012)
    if hair == 'hood': B.ell((0, y + .012, z - .030), (.112, .130, .122), .02); B.ell((0, y - .008, z + .105), (.068, .092, .070), .02, (0, 0, 0), True); B.ell((0, y - .012, z + .020), (.070, .092, .078), .008)


def face(c, P, N, y, z, hairc, hooded=False, mask=None):
    """skin, features and hair above the collar"""
    X, Y, Z = P.T; on = Y > y - .125; skin = lin('#d9a27c') * (.90 + .16 * noise(P * 60))[:, None]; f = np.where(on[:, None], skin, c)
    f = mix(f, lin('#c4705c'), ss(.028, .012, LEN(P, (0, y - .055, z + .083), (1, 2.2, .6))) * on * .75); f = mix(f, lin('#cf7f68'), sum(ss(.034, .012, LEN(P, (s * .044, y - .026, z + .066))) for s in (-1, 1)) * on * .35)
    for s in (-1, 1): f = mix(f, lin('#2a1a14'), ss(.0065, .0035, np.abs(Y - (y + .031 + .10 * (np.abs(X) - .03) * -.8))) * ss(.022, .017, np.abs(X - s * .032)) * (Z > z + .05) * .85)
    if mask is not None: m = on * ss(y - .008, y - .020, Y) * ss(z - .012, z + .010, Z) * ss(.078, .070, np.abs(X)); f = mix(f, mask, m)
    if hooded:
        inner = LEN(P, (0, y - .010, z + .055), (1 / .072, 1 / .096, 1 / .100)) < 1.02; return np.where((on & ~inner)[:, None], c, f)
    d = LEN(P, (0, y - .022, z + .050), (1 / .062, 1 / .088, 1 / .072)); hair = on * np.maximum(ss(1.00, 1.10, d), ss(y + .058, y + .068, Y)); ear = ss(.030, .020, LEN(P, (np.sign(X.mean() or 1) * 0, y - .012, z - .008), (0, 1, 1))) * (np.abs(X) > .072)
    strand = .65 + .7 * noise(P * [180, 30, 180]); return np.where((hair > .5)[:, None] & ~((ear > .5) & (hairc is not HAIR['bob']))[:, None], lin(hairc) * strand[:, None], f)
HAIR = {'bob': '#1d1512', 'short': '#241a15', 'bun': '#4a2c1c'}


def folds(P, k=1.0): return np.clip(.80 + .32 * noise(P * [16, 5, 16]) - .22 * ss(.55, .8, noise(P * [34, 9, 34] + 4)) * k, 0, 1)


def walker(name, kind, tris):
    B = Body((-.40, -.02, -.32), (.40, 1.84, .38), .0088); y, z = 1.625, .015
    B.both(lambda s: B.chain([(s * .088, .92, 0), (s * .090, .50, .012), (s * .090, .11, -.012)], [.088, .060, .046 if kind != 'Hood' else .058], .03)); B.both(lambda s: B.chain([(s * .092, .044, -.055), (s * .096, .040, .06), (s * .098, .036, .135)], [.044, .044, .034], .02)); B.ell((0, .95, -.01), (.158, .13, .118), .06)
    B.chain([(0, 1.02, 0), (0, 1.22, .005), (0, 1.385, -.008)], [.142, .150, .136], .05, (2, .74)); B.both(lambda s: B.chain([(s * .09, 1.405, -.005), (s * .178, 1.380, -.005)], [.072, .064], .04))
    B.chain([(-.195, 1.375, -.005), (-.232, 1.13, -.02), (-.238, .92, .035)], [.062, .052, .042], .025); B.ell((-.240, .845, .055), (.024, .052, .036), .012); B.chain([(.195, 1.375, -.005), (.238, 1.13, .0), (.170, 1.165, .205)], [.062, .053, .040], .025); B.ell((.152, 1.180, .245), (.032, .040, .030), .012)
    if kind == 'Coat': B.chain([(0, 1.25, 0), (0, 1.02, 0), (0, .80, -.005), (0, .56, -.01)], [.158, .160, .188, .222], .04, (2, .76)); B.chain([(0, 1.03, 0), (0, 1.055, 0)], [.166, .166], .01, (2, .80)); head(B, y, z, 'bob'); [B.chain([(.085 * math.cos(a), 1.465 + .02 * math.sin(a * 2), -.012 + .078 * math.sin(a)), (.085 * math.cos(a + .5), 1.465, -.012 + .078 * math.sin(a + .5))], [.036, .036], .02) for a in np.arange(0, 6.28, .5)]; B.chain([(.03, 1.45, .085), (.05, 1.28, .135), (.055, 1.14, .140)], [.034, .036, .030], .014, (2, .5))
    if kind == 'Hood': B.chain([(0, 1.25, 0), (0, .98, 0), (0, .74, -.005)], [.165, .185, .228], .04, (2, .78)); head(B, y, z, 'hood'); B.chain([(0, 1.44, -.03), (0, 1.50, -.03)], [.095, .10], .04)
    if kind == 'Jacket': B.chain([(0, 1.25, 0), (0, 1.0, 0), (0, .90, 0)], [.156, .160, .166], .03, (2, .78)); head(B, y, z, 'short'); B.both(lambda s: B.chain([(s * .020, 1.30, .100), (s * .066, 1.44, .055), (s * .050, 1.485, -.03)], [.018, .024, .022], .014)); B.ell((0, 1.22, -.175), (.135, .185, .078), .02); B.ell((0, 1.15, -.245), (.095, .085, .030), .02)
    B.d[...] = np.maximum(B.d, -B.P[..., 1])
    def cloth(P, N):
        X, Y, Z = P.T; f = folds(P); legs = {'Coat': '#1d2026', 'Hood': '#2d3b52', 'Jacket': '#2b2a30'}[kind]; hem = {'Coat': .50, 'Hood': .67, 'Jacket': .845}[kind]; c = np.where((Y < hem)[:, None], lin(legs) * f[:, None], KEY * (f * .9)[:, None]); arm = (np.abs(X) > .205) & (Y > .80); c = np.where(arm[:, None], KEY * (f * .9)[:, None], c)
        c = mix(c, c * .35, ss(.006, .003, np.abs(X)) * (Z > .06) * (Y > hem) * (Y < 1.34) * .8)
        if kind == 'Coat': c = np.where(((np.abs(Y - 1.043) < .024) & (np.abs(X) < .205))[:, None], KEY * .42, c); sc = np.maximum(((Y > 1.425) & (Y < 1.52) & (np.abs(X) < .135)) * 1., (LEN(P, (.048, 1.28, .152), (1, .30, .7)) < .052) * 1.); c = np.where((sc > .5)[:, None], np.where((np.sin(Y * 150 + X * 30) > .2)[:, None], lin('#d8c4a0'), lin('#a8482f')) * (.8 + .3 * f)[:, None], c)
        if kind == 'Jacket': pack = (Z < -.118) & (Y > 1.02) & (np.abs(X) < .165); c = np.where(pack[:, None], lin('#3a3128') * (.7 + .5 * f)[:, None], c); strap = (np.abs(np.abs(X) - .115) < .017) & (Y > 1.12) & (Y < 1.45); c = np.where(strap[:, None], lin('#2a231c'), c); sh = (np.abs(X) < .055 - (1.46 - Y) * .28) & (Y > 1.27) & (Y < 1.50) & (Z > .04); c = np.where(sh[:, None], lin('#d9d6cc'), c)
        if kind == 'Hood': c = np.where((Y < .34)[:, None], lin('#b9352a') * (.75 + .3 * f)[:, None], c)
        else: c = np.where((Y < .085)[:, None], lin('#15120f' if kind == 'Jacket' else '#3d2418'), c)
        hand = np.minimum(LEN(P, (-.240, .845, .055), (1, .6, 1)), LEN(P, (.152, 1.180, .245), (1, .85, 1))); c = mix(c, lin('#d9a27c'), ss(.040, .034, hand)); return face(c, P, N, y, z, HAIR.get({'Coat': 'bob', 'Jacket': 'short'}.get(kind), '#1d1512'), kind == 'Hood', lin('#e8ecee') if kind != 'Coat' else None)
    m = B.mesh(name, tris); paint(m, B, cloth); join(name, [m, eyes(name + 'e', [((s * .0305, y + .008, z + .0745), .0125, (s * .12, 0, 1), np.array([.10, .055, .03]), False) for s in (-1, 1)], 12)])
walker('Coat', 'Coat', 7000); walker('Hood', 'Hood', 7000); walker('Jacket', 'Jacket', 7000)

# ================= at the counter =================
B = Body((-.40, -.02, -.34), (.40, 1.42, .58), .0092); y, z = 1.20, .115
B.both(lambda s: B.chain([(s * .095, .555, -.02), (s * .125, .560, .36), (s * .115, .32, .385), (s * .110, .15, .33)], [.095, .068, .052, .044], .03)); B.both(lambda s: B.chain([(s * .112, .125, .28), (s * .118, .115, .45)], [.044, .034], .02)); B.ell((0, .575, -.04), (.170, .115, .135), .05)
B.chain([(0, .62, -.04), (0, .82, .0), (0, .985, .045)], [.150, .152, .138], .05, (2, .76)); B.both(lambda s: B.chain([(s * .09, 1.00, .05), (s * .180, .965, .055)], [.072, .064], .04)); B.both(lambda s: (B.chain([(s * .195, .960, .055), (s * .245, .775, .18), (s * .120, .835, .380)], [.062, .052, .038], .025), B.ell((s * .098, .850, .415), (.030, .030, .040), .012))); head(B, y, z, 'bun'); B.d[...] = np.maximum(B.d, -B.P[..., 1])
def seated(P, N):
    X, Y, Z = P.T; f = folds(P); leg = ((Y < .64) & (Z > .06)) | (Y < .50); c = np.where(leg[:, None], lin('#23262e') * f[:, None], KEY * (f * .9)[:, None]); c = np.where((Y < .175)[:, None], lin('#1a1613'), c); hand = np.minimum(LEN(P, (-.098, .850, .415)), LEN(P, (.098, .850, .415))); c = mix(c, lin('#d9a27c'), ss(.046, .040, hand)); return face(c, P, N, y, z, HAIR['bun'])
m = B.mesh('Diner', 7000); paint(m, B, seated); join('Diner', [m, eyes('dne', [((s * .0305, y + .008, z + .0745), .0125, (s * .12, -.1, 1), np.array([.10, .055, .03]), False) for s in (-1, 1)], 12)])

export(OUT, ['Coat', 'Hood', 'Jacket', 'Diner'], {k: ((0, .95, 0), 3.4, [.5, 1.3]) for k in ('Coat', 'Hood', 'Jacket')} | {'Diner': ((0, .75, .1), 2.8, [.5, 1.3])})
