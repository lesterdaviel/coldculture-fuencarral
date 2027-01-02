# Ropa colgada: corta los patrones, los cose, los deja caer sobre la percha con la simulación de tela y guarda la postura.
#   blender -b --factory-startup --python blender/prendas.py -- <prenda>     simula una y deja blender/salida/prendas/<prenda>.npz
#   blender -b --factory-startup --python blender/prendas.py -- --exportar   reúne todas en public/modelos/prendas.glb
# Ejes de la web: +y arriba, +z el frente. Origen en el cuello; la barra pasa 12,3 cm por encima. Todo en metros.
import math, os, sys, time
import bpy, numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SALIDA = os.path.join(RAIZ, 'blender', 'salida', 'prendas')
ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
V = lambda *a: np.array(a, float)  # un punto o una lista de puntos
suave = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
unidad = lambda v: v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-9)

# ---------------------------------------------------------------- Patrones planos

def curva(*p, n=24):
    """Catmull-Rom por los puntos dados."""
    p = np.array(p, float); e = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]]); s = []
    for i in range(len(p) - 1):
        a, b, c, d = e[i:i + 4]
        for t in np.linspace(0, 1, n, endpoint=False):
            s.append(b + .5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a))))
    return np.vstack([s, p[-1]])

def largo(p): return np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(p, axis=0), axis=1))])
def repartir(p, h=None, n=None):
    s = largo(p); n = n or max(2, round(s[-1] / h) + 1); t = np.linspace(0, s[-1], n)
    return np.stack([np.interp(t, s, p[:, k]) for k in range(p.shape[1])], 1)
def distancia(q, p):
    """De cada punto q a la polilínea p: distancia y longitud recorrida hasta el pie."""
    a, b = p[:-1], p[1:]; d = b - a; l2 = np.maximum((d * d).sum(1), 1e-12); s = largo(p)
    mejor, donde = np.full(len(q), 9e9), np.zeros(len(q))
    for i in range(len(a)):
        t = np.clip(((q - a[i]) @ d[i]) / l2[i], 0, 1); r = np.linalg.norm(q - a[i] - t[:, None] * d[i], axis=1)
        m = r < mejor; mejor[m] = r[m]; donde[m] = s[i] + t[m] * math.sqrt(l2[i])
    return mejor, donde
def dentro(q, p):
    x, y = q[:, 0], q[:, 1]; r = np.zeros(len(q), bool); a, b = p, np.roll(p, -1, 0)
    for (x0, y0), (x1, y1) in zip(a, b):
        if y0 != y1: r ^= ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
    return r
espejo = lambda p: (p * [-1, 1])[::-1]

class Pieza:
    """Un patrón: contorno por tramos con nombre y líneas interiores (costuras, bolsillos) que serán aristas de la malla."""
    def __init__(s, tramos, lineas, h, az):
        s.tramos = {k: p if k == 'cose' else repartir(p, n=round(largo(p)[-1] / h) // 2 * 2 + 1) if k == 'escote' else repartir(p, h) for k, p in tramos}
        s.lineas = {k: repartir(p, h) for k, p in lineas}
        borde = np.vstack([p[:-1] for p in s.tramos.values()]); s.borde = borde
        pts, idx, ar = [], {}, set()
        def mete(q):
            k = (round(q[0] * 1e5), round(q[1] * 1e5))
            if k not in idx: idx[k] = len(pts); pts.append(q)
            return idx[k]
        for p in [*s.tramos.values(), *s.lineas.values()]:
            v = [mete(q) for q in p]
            ar |= {(min(a, b), max(a, b)) for a, b in zip(v, v[1:]) if a != b}
        lo, hi = borde.min(0), borde.max(0); g = []
        for j, y in enumerate(np.arange(lo[1], hi[1], h * .866)):
            x = np.arange(lo[0] + (j % 2) * h / 2, hi[0], h); g.append(np.stack([x, np.full(len(x), y)], 1))
        g = np.vstack(g); g += az.uniform(-.2, .2, g.shape) * h; g = g[dentro(g, borde)]
        fijos = np.array(pts); libre = np.ones(len(g), bool)
        for q in fijos: libre &= ((g - q) ** 2).sum(1) > (h * .62) ** 2
        todos = np.vstack([fijos, g[libre]])
        v, _, f, *_ = delaunay_2d_cdt([Vector(q) for q in todos], list(ar), [], 0, 1e-7)
        s.p = np.array([tuple(q) for q in v]); f = np.array(f)
        c = s.p[f].mean(1); s.f = f[dentro(c, borde)]
        a = s.p[s.f]; d, e = a[:, 1] - a[:, 0], a[:, 2] - a[:, 0]; mal = d[:, 0] * e[:, 1] < d[:, 1] * e[:, 0]; s.f[mal] = s.f[mal][:, ::-1]
        usados, inv = np.unique(s.f, return_inverse=True); s.p, s.f = s.p[usados], inv.reshape(-1, 3)  # un vértice sin cara caería al vacío
    def ids(s, linea):
        return np.array([np.argmin(((s.p - q) ** 2).sum(1)) for q in linea])

class Prenda:
    """Piezas cosidas en una sola malla."""
    def __init__(s): s.p, s.f, s.uv0, s.uv1, s.zona, s.lin, s.n, s.piezas = [], [], [], [], [], {}, 0, {}
    def pon(s, pieza, p3, uv0, uv1, zona, soldar=None, vuelta=False, pref=''):
        """`uv1` y `zona` van por cara; `soldar` lleva vértice propio -> vértice que ya existe."""
        soldar = soldar or {}; mapa = np.empty(len(pieza.p), int); nuevos = []
        for i in range(len(pieza.p)):
            if i in soldar: mapa[i] = soldar[i]
            else: mapa[i] = s.n + len(nuevos); nuevos.append(p3[i])
        s.p.append(np.array(nuevos)); s.n += len(nuevos)
        f = pieza.f[:, ::-1] if vuelta else pieza.f
        s.f.append(mapa[f]); s.uv0.append(uv0[f]); s.uv1.append(uv1(f)); s.zona.append(zona(f))
        for k, l in {**pieza.tramos, **pieza.lineas}.items(): s.lin[pref + k] = mapa[pieza.ids(l)]
        s.piezas[pref] = (pieza, mapa, vuelta)
        return mapa
    def cierra(s):
        for k in ('p', 'f', 'uv0', 'uv1', 'zona'): setattr(s, k, np.concatenate(getattr(s, k)))

# ---------------------------------------------------------------- Simulación

def objeto(nombre, p, f):
    m = bpy.data.meshes.new(nombre); m.from_pydata(p.tolist(), [], f.tolist()); m.update()
    o = bpy.data.objects.new(nombre, m); bpy.context.scene.collection.objects.link(o); return o
def leer(o):
    e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh()
    p = np.empty(len(m.vertices) * 3, np.float32); m.vertices.foreach_get('co', p); e.to_mesh_clear(); return p.reshape(-1, 3).astype(float)
def tubo(c, r, lados=12, tapas=True):
    """Tubo a lo largo de c; r puede ser (n,2): semiejes en vertical y en fondo."""
    c = np.asarray(c, float); r = np.broadcast_to(np.asarray(r, float).reshape(-1, 1) if np.ndim(r) == 1 else r, (len(c), 2))
    t = unidad(np.gradient(c, axis=0)); ref = V(0, 0, 1) if abs(t[:, 2]).mean() < .8 else V(0, 1, 0)
    a = unidad(np.cross(ref, t)); b = np.cross(t, a); w = np.linspace(0, 2 * np.pi, lados, endpoint=False)
    p = (c[:, None] + a[:, None] * (np.cos(w)[None, :, None] * r[:, None, :1]) + b[:, None] * (np.sin(w)[None, :, None] * r[:, None, 1:])).reshape(-1, 3)
    f = [(i * lados + j, i * lados + (j + 1) % lados, (i + 1) * lados + (j + 1) % lados, (i + 1) * lados + j) for i in range(len(c) - 1) for j in range(lados)]
    f = [(x[0], x[1], x[2]) for x in f] + [(x[0], x[2], x[3]) for x in f]
    if tapas:
        n = len(p); p = np.vstack([p, c[0], c[-1]]); m = (len(c) - 1) * lados
        f += [(n, (j + 1) % lados, j) for j in range(lados)] + [(n + 1, m + j, m + (j + 1) % lados) for j in range(lados)]
    return p, np.array(f)

HOMBROS = curva((-.215, -.088, 0), (-.15, -.052, 0), (-.05, -.008, 0), (0, .004, 0), (.05, -.008, 0), (.15, -.052, 0), (.215, -.088, 0), n=8)
def percha():
    s = np.abs(HOMBROS[:, 0]) / .215
    return tubo(HOMBROS, np.stack([.009 + .003 * s, .009 + .013 * s], 1), 14)

def cuerpo(ancho, fondo, y0, y1):
    """Relleno plano dentro del torso, como el papel con que se cuelga la ropa: impide que el delantero cruce la espalda."""
    y = np.linspace(y0, y1, 9); k = np.linspace(0, 1, 9); return tubo(np.column_stack([0 * y, y, 0 * y]), np.stack([ancho - .07 * suave(.3, 0, k), fondo * (.35 + .65 * suave(0, .4, k))], 1), 28)

def simular(p, f, agarre=22, cuadros=150, tension=30, flexion=.6, masa=.25, encoger=None, fijo=None, reposo=None, aire=5, propia=.004, colisiones=(), calidad=5, amortigua=8, canto=None, rigidez=0):
    e = bpy.context.scene; e.gravity = (0, -9.81, 0); e.frame_start, e.frame_end = 1, cuadros
    for i, (q, g) in enumerate(colisiones):
        c = objeto('choque', q, g); m = c.modifiers.new('c', 'COLLISION')
        c.collision.thickness_outer = .003; c.collision.thickness_inner = .01; c.collision.cloth_friction = .5 if i == 1 else agarre  # el relleno del torso no frena la tela
    o = objeto('tela', p if reposo is None else reposo, f)
    if reposo is not None:  # parte de una postura ya caída, pero los largos los manda el patrón
        b = o.shape_key_add(name='patrón'); a = o.shape_key_add(name='postura'); a.data.foreach_set('co', p.reshape(-1).astype(np.float32)); a.value = 1
    m = o.modifiers.new('tela', 'CLOTH'); t, k = m.settings, m.collision_settings
    if reposo is not None: t.rest_shape_key = b
    t.quality = calidad; t.mass = masa * 400 / len(p);  # la masa va por vértice
    t.air_damping = aire
    t.tension_stiffness = t.compression_stiffness = tension; t.shear_stiffness = tension * .35; t.bending_stiffness = flexion
    t.tension_damping = t.compression_damping = t.shear_damping = amortigua; t.bending_damping = .6
    if encoger is not None:
        g = o.vertex_groups.new(name='encoger')
        for i, w in enumerate(encoger):
            if w > 0: g.add([i], float(w), 'REPLACE')
        t.vertex_group_shrink = 'encoger'; t.shrink_min = 0; t.shrink_max = 1
    if fijo is not None:
        g = o.vertex_groups.new(name='fijo')
        for i, w in enumerate(fijo):
            if w > 0: g.add([i], float(w), 'REPLACE')
        t.vertex_group_mass = 'fijo'
    if rigidez:  # un dobladillo es tela doble cosida: no se enrolla como el resto
        g = o.vertex_groups.new(name='canto')
        for i, w in enumerate(canto):
            if w > 0: g.add([i], float(w), 'REPLACE')
        t.vertex_group_bending = 'canto'; t.bending_stiffness_max = rigidez
    k.collision_quality = 3; k.distance_min = .003; k.use_self_collision = propia > 0
    if propia: k.self_distance_min = propia; k.self_friction = 6
    m.point_cache.frame_start, m.point_cache.frame_end = 1, cuadros
    for i in range(1, cuadros + 1): e.frame_set(i)
    r = leer(o)
    for x in list(bpy.data.objects): bpy.data.objects.remove(x)
    return r

# ---------------------------------------------------------------- Cortes

def brazo(S, ang, largo_, ancho, puno):
    """Puntos de la muñeca y del arranque del puño para una manga que sale del hombro S con esa caída."""
    d = V(math.cos(ang), -math.sin(ang)); q = V(-d[1], d[0]) * -1
    fin = S + d * largo_; ini = S + d * (largo_ - puno)
    return d, q, fin, fin + q * ancho, ini, ini + q * ancho * 1.02

def superior(az, h, ancho, alto, hombro, angulo, manga, boca, sisa, cuello, puno=0., cinta=0., banda=.02, capucha=False, alzacuello=0., bolsillo=False, frente=False, canales=0., mandril=.028):
    """Prenda de arriba: delantero y espalda en una pieza con la manga, cosidos por hombro, manga y costado."""
    N = V(cuello, .008); S = V(*hombro); A = V(ancho, sisa)
    d, q, m0, m1, p0, p1 = brazo(S, angulo, manga, boca, puno or .022)
    bajo, cin = V(ancho * .985, -alto), V(ancho * .995, -alto + (cinta or .024))
    K = N + unidad(S - N) * banda
    hom = curva(K, (K * .5 + S * .5) + [0, .003], S + V(-.02, .004), S + d * .03 + V(.002, .004), n=10)
    man = lambda a, b: np.array([a, b])
    der = [('hombro', hom), ('manga', man(hom[-1], p0)), ('puno_a', man(p0, m0)), ('boca', man(m0, m1)), ('puno_b', man(m1, p1)),
           ('bajomanga', curva(p1, p1 * .45 + A * .55 + V(.004, -.004), A + V(.018, -.022), A + V(.0, -.05), n=10)), ('costado', man(A + V(0, -.05), cin)), ('cinta_a', man(cin, bajo))]
    izq = [(k + "'", espejo(p)) for k, p in reversed(der)]
    def pieza(baja, delante):
        esc = curva(N * [-1, 1], (-cuello * .72, baja * .62), (0, baja), (cuello * .72, baja * .62), N, n=12)
        n2 = curva(K * [-1, 1], (-(cuello + banda) * .74, baja * .62 - banda), (0, baja - banda), ((cuello + banda) * .74, baja * .62 - banda), K, n=12)
        tr = [('escote', esc), ('tira', man(N, K)), *der, ('bajo', man(bajo, bajo * [-1, 1])), *izq, ("tira'", man(K * [-1, 1], N * [-1, 1]))]
        sisa_ = curva(hom[-8], hom[-8] * .45 + A * .55 + V(-.022, .02), A + V(.0, -.05), n=12)
        li = [('banda', n2), ('sisa', sisa_), ("sisa'", espejo(sisa_)), ('puno', man(p0, p1)), ("puno'", espejo(man(p0, p1))), ('cinta', man(cin * [-1, 1], cin))]
        if bolsillo and delante:
            b = -alto + (cinta or .05) + .004; w, w2, a = .165, .1, .2
            li += [('bolsa', np.array([(-w2, b + a), (w2, b + a)])), ('bolsa_d', curva((w2, b + a), (w * .86, b + a * .62), (w, b + a * .3), n=8)), ('bolsa_d2', man(V(w, b + a * .3), V(w, b))),
                   ('bolsa_i', curva((-w2, b + a), (-w * .86, b + a * .62), (-w, b + a * .3), n=8)), ('bolsa_i2', man(V(-w, b + a * .3), V(-w, b))), ('bolsa_b', man(V(-w, b), V(w, b)))]
        if frente and delante: li.append(('centro', man(V(0, baja - banda), V(0, cin[1]))))
        if canales:
            for i, y in enumerate(np.arange(-alto + .035, -.075, canales)):
                x = np.interp(y, sisa_[::-1, 1], sisa_[::-1, 0], left=ancho) - .003; li.append((f'canal{i}', man(V(-x, y), V(x, y))))
            for i, t in enumerate(np.arange(.07, manga - .06, canales)):
                c = S + d * t; l = c + np.outer(np.linspace(-.05, .3, 176), q); l = l[dentro(l, np.vstack([p for _, p in der] + [sisa_[::-1]]))]
                if len(l) > 20: li += [(f'manga{i}', l[[1, -2]]), (f"manga{i}'", espejo(l[[1, -2]]))]
        return Pieza(tr, li, h, az)
    g = Prenda(); D, E = pieza(cuello * -.95 if not capucha else -.085, True), pieza(-.012, False)
    cosidos = ['hombro', 'manga', 'puno_a', 'puno_b', 'bajomanga', 'costado', 'cinta_a', 'tira']
    cosidos += [k + "'" for k in cosidos]
    fase = az.uniform(0, 6, 4)
    def volumen(P, s):
        r = np.min([distancia(P.p, P.tramos[k])[0] for k in cosidos], 0)
        en_manga = suave(ancho * .8, ancho * 1.02, np.abs(P.p[:, 0])); gordo = mandril * (1 + .55 * en_manga); lado = .075
        z = gordo * np.sqrt(np.clip(1 - (1 - np.minimum(r, lado) / lado) ** 2, 0, 1))
        z = z * (1 + .15 * np.sin(P.p[:, 0] * 23 + fase[0] + s) * np.sin(P.p[:, 1] * 9 + fase[1]))
        return np.column_stack([P.p, s * z])
    def uv1(P):
        """Metros de tela: en la manga y los puños el hilo va a lo largo del brazo; en el cuello, alrededor."""
        def cual(f):
            c = P.p[f].mean(1); u = P.p[f].copy(); lado = np.sign(c[:, 0]); t = zona(P)(f)
            m = (np.abs(c[:, 0]) > ancho * .97) | ((np.abs(c[:, 0]) > S[0] - .03) & (c[:, 1] > A[1])); m &= t != 3
            for s in (1, -1):
                k = m & (lado == s); r = P.p[f][k] * [s, 1] - S; u[k] = np.stack([r @ q, r @ -d], -1)
            k = t == 3
            if k.any():
                # El canalé corre radial desde el centro de curvatura del escote: por punto más cercano se amontona en cada quiebro
                e = P.tramos['escote']; bajo_ = e[:, 1].min(); R = (e[0, 1] - bajo_) / 2 + e[0, 0] ** 2 / (e[0, 1] - bajo_) / 2
                r = P.p[f][k].reshape(-1, 2) - [0, bajo_ + R]; u[k] = np.stack([np.arctan2(r[:, 0], -r[:, 1]) * R, np.hypot(*r.T) - R], 1).reshape(-1, 3, 2)
            return u
        return cual
    def zona(P):
        """0 tela, 1 cintura, 2 puño, 3 cuello, 4 bolsillo."""
        def cual(f):
            c = P.p[f].mean(1); z = np.zeros(len(f), int)
            if cinta: z[c[:, 1] < -alto + cinta] = 1
            a = np.abs(c[:, 0:1]); r = np.hstack([a, c[:, 1:]]) - S
            if puno: z[(r @ d > manga - puno) & (np.abs(c[:, 0]) > ancho)] = 2
            if not capucha: z[dentro(c, np.vstack([P.tramos['escote'], P.lineas['banda'][::-1]]))] = 3
            if 'bolsa' in P.lineas:
                cont = np.vstack([P.lineas['bolsa'], P.lineas['bolsa_d'], P.lineas['bolsa_d2'], P.lineas['bolsa_b'][::-1], P.lineas['bolsa_i2'][::-1], P.lineas['bolsa_i'][::-1]])
                z[dentro(c, cont)] = 4
            return z
        return cual
    a = g.pon(D, volumen(D, 1), D.p + [.45, .85], uv1(D), zona(D), pref='d.')
    clave = lambda q: (round(q[0] * 1e5), round(q[1] * 1e5))
    ya = {clave(D.p[i]): a[i] for k in cosidos for i in D.ids(D.tramos[k])}
    s = {i: ya[clave(E.p[i])] for k in cosidos for i in E.ids(E.tramos[k])}
    g.pon(E, volumen(E, -1), E.p * [-1, 1] + [3.45, .85], uv1(E), zona(E), soldar=s, vuelta=True, pref='e.')  # la espalda cae fuera del estampado
    if capucha: poner_capucha(g, h, az)
    if alzacuello: poner_cuello(g, h, az, alzacuello)
    g.cierra(); return g

def poner_capucha(g, h, az):
    """Dos paneles unidos por la coronilla y cosidos al escote. Nace de pie y vencida hacia atrás; la gravedad la dobla."""
    p = np.concatenate(g.p); de, es = g.lin['d.escote'], g.lin['e.escote']
    prof, alto, corona_ = .245, .33, None
    for s in (1, -1):
        a, b = (l[p[l, 0] * s > -1e-5] for l in (de, es))
        a = a[np.argsort(np.abs(p[a, 0]))]; b = b[np.argsort(-np.abs(p[b, 0]))]; lazo = np.concatenate([a, b[1:]])  # del centro del pecho a la nuca
        x0 = np.linspace(prof, 0, len(lazo))
        corona = curva((0, 0), (-.035, .11), (-.02, .23), (.06, alto - .02), (.16, alto), (prof - .005, alto - .035), n=12)
        cara = curva((prof - .005, alto - .035), (prof + .012, .19), (prof + .005, .08), (prof, 0), n=12)
        P = Pieza([('cose', np.stack([x0, x0 * 0], 1)), ('corona', corona), ('cara', cara)], [('jareta', np.stack([cara[:, 0] - .027, cara[:, 1] - .012 * (cara[:, 1] > .2)], 1)[1:-2])], h, az)
        r = np.minimum(distancia(P.p, P.tramos['corona'])[0], .11); ancho = .085 * np.sqrt(np.clip(1 - (1 - r / .11) ** 2, 0, 1))
        pie = np.stack([np.interp(P.p[:, 0], x0[::-1], p[lazo][::-1, j]) for j in range(3)], 1)
        sube = np.column_stack([0 * ancho, P.p[:, 1] * .82, -P.p[:, 1] * .62])
        w = suave(0, .3, P.p[:, 1] / alto)[:, None]; pos = (pie + sube) * (1 - w) + (np.column_stack([s * ancho, 0 * ancho, P.p[:, 0] - .15]) + sube) * w
        soldar = dict(zip(P.ids(P.tramos['cose']), lazo))
        if corona_ is not None: soldar = {**dict(zip(P.ids(P.tramos['corona']), corona_)), **soldar}
        zona = lambda f, P=P: np.where(distancia(P.p[f].mean(1), P.tramos['cara'])[0] < .026, 6, 5)
        m = g.pon(P, pos, P.p + [3, 2], lambda f, P=P: P.p[f].copy(), zona, soldar=soldar, vuelta=s > 0, pref='c+.' if s > 0 else 'c-.')
        corona_ = m[P.ids(P.tramos['corona'])]

def poner_cuello(g, h, az, alto):
    """Cuello alto: una tira cosida a todo el escote, abierta en el centro del pecho."""
    p = np.concatenate(g.p); de, es = g.lin['d.escote'], g.lin['e.escote']; de, es = de[np.argsort(p[de, 0])], es[np.argsort(p[es, 0])]; c = len(de) // 2
    lazo = np.concatenate([de[c:], es[::-1][1:-1], de[:c + 1]]); s = largo(p[lazo]); w = s[-1]
    P = Pieza([('cose', np.stack([s, s * 0], 1)), ('fin', V((w, 0), (w - .004, alto))), ('borde', V((w - .004, alto), (.004, alto))), ('ini', V((.004, alto), (0, 0)))], [('canal', V((.002, alto / 2), (w - .002, alto / 2)))], h, az)
    pie = np.stack([np.interp(P.p[:, 0], s, p[lazo][:, j]) for j in range(3)], 1); k = P.p[:, 1:] / alto
    arriba = pie * [.82, 0, .8] + V(0, .012, 0) + (pie - pie.mean(0)) * [0, .35, 0]; arriba[:, 1] += alto; arriba[:, 2] += np.where(pie[:, 2] < 0, -.022, .02)
    g.pon(P, pie * (1 - k) + arriba * k, P.p + [3, 2], lambda f: P.p[f].copy(), lambda f: np.full(len(f), 7), soldar=dict(zip(P.ids(P.tramos['cose']), lazo)), vuelta=False, pref='k.')

def pantalon(az, h, cintura=.2, cadera=.238, alto=1.05, bajo=.225, tiro=.3, mandril=.03):
    """Pantalón recto: delantero y espalda cosidos por fuera, por dentro y en la cruz."""
    y0 = -.026; fuera = curva((cintura, y0), (cadera * .985, y0 - .11), (cadera, y0 - .22), (cadera + .012, -.6), (cadera + .02, -alto), n=10); x1 = cadera + .02; x0 = x1 - bajo
    dentro_ = curva((x0, -alto), (x0 * .8, -.7), (.022, -tiro - .05), (0, -tiro), n=10); cin = y0 - .042
    en_x = lambda y: np.interp(-y, -fuera[:, 1], fuera[:, 0]); W = en_x(cin)
    def pieza(delante):
        tr = [('talle', V((-cintura, y0), (cintura, y0))), ('fuera', fuera), ('boca', V((x1, -alto), (x0, -alto))), ('dentro', dentro_), ("dentro'", espejo(dentro_)), ("boca'", V((-x0, -alto), (-x1, -alto))), ("fuera'", espejo(fuera))]
        li = [('cinta', V((-W, cin), (W, cin))), ('centro', V((0, cin), (0, -tiro)))]
        for s in (1, -1):
            k = '+' if s > 0 else '-'
            li.append(('dobladillo' + k, V((s * (x0 + .002), -alto + .025), (s * (x1 - .001), -alto + .025))))
            if delante: li.append(('boquilla' + k, curva((s * .105, cin), (s * .115, cin - .045), (s * .15, cin - .075), (s * en_x(cin - .082), cin - .082), n=8)))
            else:
                x, y, a, b = .035, cin - .06, .135, .145
                li += [('canesu' + k, V((0, cin - .05), (s * en_x(cin - .022), cin - .022))), ('parche' + k, V((s * x, y), (s * (x + a), y + .006), (s * (x + a - .004), y - b + .03), (s * (x + a / 2), y - b), (s * (x + .004), y - b + .03), (s * x, y)))]
        return Pieza(tr, li, h, az)
    g = Prenda(); D, E = pieza(True), pieza(False); cosidos = ['fuera', 'dentro', "fuera'", "dentro'"]; fase = az.uniform(0, 6, 3)
    def volumen(P, s):
        r = np.min([distancia(P.p, P.tramos[k])[0] for k in cosidos], 0); z = mandril * np.sqrt(np.clip(1 - (1 - np.minimum(r, .07) / .07) ** 2, 0, 1)) * suave(y0 + .01, y0 - .12, P.p[:, 1])
        return np.column_stack([P.p, s * (z * (1 + .2 * np.sin(P.p[:, 1] * 8 + fase[0] + s) * np.sin(P.p[:, 0] * 17 + fase[1])) + .003)])
    def zona(P):
        def cual(f):
            c = P.p[f].mean(1); z = np.zeros(len(f), int); z[c[:, 1] > cin] = 1
            for k in '+-':
                if 'parche' + k in P.lineas: z[dentro(c, P.lineas['parche' + k])] = 4
            return z
        return cual
    uv1 = lambda P: lambda f: P.p[f].copy()
    a = g.pon(D, volumen(D, 1), D.p + [.45, .85], uv1(D), zona(D), pref='d.')
    clave = lambda q: (round(q[0] * 1e5), round(q[1] * 1e5)); ya = {clave(D.p[i]): a[i] for k in cosidos for i in D.ids(D.tramos[k])}
    g.pon(E, volumen(E, -1), E.p * [-1, 1] + [3.45, .85], uv1(E), zona(E), soldar={i: ya[clave(E.p[i])] for k in cosidos for i in E.ids(E.tramos[k])}, vuelta=True, pref='e.')
    g.cierra(); return g

# ---------------------------------------------------------------- Catálogo

# Camiseta boxy: proporciones medidas sobre las fotos en plano de la FLAG TEE de Cold Culture (hombro caído, sisa honda y manga casi recta).
# La escala es una estimación, 59 cm de pecho: la web oficial no muestra la guía de tallas de este artículo.
CAMISETA = dict(ancho=.295, alto=.65, hombro=(.278, -.077), angulo=.344, manga=.224, boca=.194, sisa=-.34, cuello=.085, banda=.026)
HOODIE = dict(ancho=.298, alto=.7, hombro=(.27, -.052), angulo=1.05, manga=.6, boca=.112, sisa=-.285, cuello=.1, puno=.066, cinta=.066, capucha=True, bolsillo=True)
SUDADERA = dict(ancho=.292, alto=.68, hombro=(.265, -.05), angulo=1.05, manga=.6, boca=.108, sisa=-.28, cuello=.092, puno=.062, cinta=.062, banda=.024)
PLUMAS = dict(ancho=.292, alto=.62, hombro=(.262, -.05), angulo=1.15, manga=.6, boca=.125, sisa=-.28, cuello=.105, puno=.03, cinta=.03, banda=.012, frente=True, canales=.17, alzacuello=.075)
BOXY = dict(ancho=.31, alto=.69, hombro=(.285, -.065), angulo=.98, manga=.57, sisa=-.31)
ALGODON = dict(agarre=15, tension=18, flexion=.5, masa=.25, aire=1, amortigua=4, rigidez=8, cuadros=260)
FELPA = dict(tension=22, flexion=1.6, masa=.4)
NAILON, DENIM = dict(tension=30, flexion=25, masa=.3), dict(tension=80, flexion=5, masa=.3)
# corte, semilla, tela, paso de malla, grueso y hueco libre a cada lado en la barra (0: cuelga suelta)
CATALOGO = {
    'camiseta': (CAMISETA, 3, ALGODON, .0085, .0026, 0), 'camisetaC': (CAMISETA, 4, {**ALGODON, 'agarre': 12, 'flexion': .8, 'masa': .4, 'rigidez': 12}, .0085, .0026, 0),
    'camisetaB': (CAMISETA, 11, ALGODON, .0105, .0026, .026),
    'hoodie': ({**HOODIE, **BOXY}, 5, {**FELPA, 'amortigua': 6, 'cuadros': 200}, .0088, .005, 0), 'hoodieB': (HOODIE, 17, FELPA, .011, .005, .046), 'hoodieC': ({**HOODIE, 'alto': .73, 'manga': .62}, 29, FELPA, .011, .005, .046),
    'sudadera': (SUDADERA, 7, FELPA, .011, .0045, .038),
    'puffer': ({**PLUMAS, 'ancho': .3, 'alto': .65, 'cuello': .1, 'alzacuello': 0, 'capucha': True}, 13, NAILON, .0085, .01, 0), 'pufferB': (PLUMAS, 23, NAILON, .011, .01, .034),
    'vaquero': (dict(), 19, DENIM, .0105, .0032, .036), 'vaqueroB': (dict(cadera=.245, bajo=.245, alto=1.1), 31, DENIM, .0105, .0032, .036),
}

def coser(nombre, h=None):
    corte, semilla, _, fina, _, hueco = CATALOGO[nombre]; h = h or fina; az = np.random.default_rng(semilla)
    if nombre.startswith('vaquero'): return pantalon(az, h, mandril=.03, **corte)
    return superior(az, h, mandril=.026, **corte)

def normales(p, f):
    n = np.zeros_like(p); c = np.cross(p[f[:, 1]] - p[f[:, 0]], p[f[:, 2]] - p[f[:, 0]])
    for k in range(3): np.add.at(n, f[:, k], c)
    return unidad(n)
def alisar(p, f, veces, peso=1., k=.5):
    """Suaviza la malla sin mover los vértices de `peso` 0."""
    a = np.vstack([f[:, [0, 1]], f[:, [1, 2]], f[:, [2, 0]]]); a = np.unique(np.vstack([a, a[:, ::-1]]), axis=0); n = np.bincount(a[:, 0], minlength=len(p)); w = np.broadcast_to(peso, len(p))[:, None] * (n > 0)[:, None] * k
    for _ in range(veces): s = np.zeros_like(p); np.add.at(s, a[:, 0], p[a[:, 1]]); p = p + w * (s / np.maximum(n, 1)[:, None] - p)
    return p
def planchar(p, f, veces, peso=1.):
    """Alisa arrugas sin que los vértices resbalen por la tela: solo se mueven en su normal, y costuras y cantos siguen rectos."""
    for _ in range(veces): n = normales(p, f); p = p + n * ((alisar(p, f, 1, peso) - p) * n).sum(1)[:, None]
    return p
def por_vertice(g, zonas):
    r = np.zeros(g.n); r[np.unique(g.f[np.isin(g.zona, zonas)])] = 1; return r
def apretar(p, hueco):
    """Entre dos vecinas de la barra la prenda se aplasta en fondo sin que una capa llegue a cruzar a otra: nunca pasa de `hueco` a cada lado."""
    return p * [1, 1, 0] + [0, 0, 1] * (hueco * np.tanh(p / hueco)) if hueco else np.where([False, False, True] & (p < 0), .17 * np.tanh(p / .17), p)  # suelta, solo se recoge la capucha contra la espalda

def echar(g, p):
    """Capucha acolchada: la guata no la deja caer sola, así que nace ya vencida sobre la espalda, enrollada en la nuca."""
    m = por_vertice(g, [5, 6]) > 0; s = np.maximum(p[:, 1] - .005, 0); R, tope = .05, 2.75; a = np.minimum(s / R, tope); resto = s - a * R; d = .05 * np.tanh((p[:, 2] + .04) / .05)
    q = np.column_stack([p[:, 0], .005 + R * np.sin(a) + resto * np.cos(a) + d * np.sin(a), -.04 - R * (1 - np.cos(a)) - resto * np.sin(a) + d * np.cos(a)]); k = (m * suave(0, .03, s))[:, None]
    return p * (1 - k) + q * k

def caer(nombre):
    """Cae primero en malla gruesa y luego se afina: los pliegues grandes salen en segundos y los pequeños, en la segunda pasada."""
    corte, _, tela, h, _, hueco = CATALOGO[nombre]; g = coser(nombre); b = coser(nombre, .017); jean = nombre.startswith('vaquero')
    choca = apoyos(corte); tela = dict(tela); cuadros = tela.pop('cuadros', 130)
    crono = time.time(); pluma = 'canales' in corte and 'capucha' in corte; p = simular(echar(b, b.p) if pluma else b.p, b.f, reposo=b.p if pluma else None, cuadros=cuadros, propia=.003, colisiones=choca, **ajustes(b, jean, corte), **tela); n = normales(p, b.f); q = np.zeros((g.n, 3)); w = np.zeros(g.n)
    for k, (z, m, _) in g.piezas.items(): np.add.at(q, m, Superficie(b, p, n, k).en(z.p)[0]); np.add.at(w, m, 1)
    p = simular(q / w[:, None], g.f, cuadros=24 if cuadros < 200 else 30, reposo=g.p, propia=h * .18, colisiones=choca, **ajustes(g, jean, corte), **tela)
    print('caída', nombre, round(time.time() - crono), 's', flush=True); p = apretar(p, hueco)
    guardar(nombre, p, g)

def es_camiseta(corte): return 'sisa' in corte and 'puno' not in corte

def apoyos(corte):
    if 'cadera' in corte or not corte: return []
    menos, fondo, y0 = (.075, .034, -.12) if 'canales' in corte else (.048, .024, -.28) if 'puno' in corte else (.075, .02, -.2)
    r = [percha(), cuerpo(corte['ancho'] - menos, fondo, y0, -corte['alto'] + .03)]
    if 'capucha' in corte:  # la capucha se dobla sobre un relleno en la nuca y no se desploma
        y = np.linspace(-.03, .095, 8); k = np.sqrt(np.clip(1 - ((y - .02) / .08) ** 2, 0, 1)) * .9 + .1; r.append(tubo(np.column_stack([0 * y, y, 0 * y - .025]), np.stack([.085 * k, .045 * k], 1), 20))
    return r

def ajustes(g, jean, corte):
    encoger, fijo = .1 * por_vertice(g, [2]) + (.03 if jean or 'canales' in corte else .08) * por_vertice(g, [1]) + (.02 if es_camiseta(corte) else .05) * por_vertice(g, [3, 6]), None
    if jean:  # dos pinzas muerden la cinturilla
        fijo = ((np.abs(np.abs(g.p[:, 0]) - .14) < .017) & (g.p[:, 1] > -.05)).astype(float)
    elif 'canales' in corte and 'capucha' in corte: fijo = .35 * por_vertice(g, [5, 6])
    elif 'alzacuello' in corte:
        fijo = .5 * por_vertice(g, [7])
    canto = np.zeros(g.n)
    for z, m, _ in g.piezas.values(): canto[m] = np.maximum(canto[m], suave(.028, .02, np.min([distancia(z.p, l)[0] for k, l in z.tramos.items() if k.strip("'") in ('boca', 'bajo', 'escote')] or [np.ones(len(z.p))], 0)))
    return dict(encoger=encoger, fijo=fijo, canto=canto)

def guardar(nombre, p, g):
    os.makedirs(SALIDA, exist_ok=True); np.savez_compressed(os.path.join(SALIDA, nombre + '.npz'), p=p)
    a, b = p.min(0), p.max(0); print('PRENDA', nombre, len(p), 'vértices', len(g.f), 'caras', a.round(3), b.round(3), flush=True)
    assert np.isfinite(p).all() and (b - a).max() < 1.6, 'la simulación ha reventado'

# ---------------------------------------------------------------- Remate: grueso, costuras, bolsillos y herrajes

class Malla:
    def __init__(s): s.p, s.f, s.uv0, s.uv1, s.c, s.n = [], [], [], [], [], 0
    def pon(s, p, f, uv0, uv1, hilo=0., canale=0.):
        """UV por cara; `hilo` y `canale` por cara."""
        s.p.append(p); s.f.append(f + s.n); s.n += len(p); s.uv0.append(uv0); s.uv1.append(uv1)
        s.c.append(np.stack([np.broadcast_to(hilo, len(f)), np.broadcast_to(canale, len(f))], 1).astype(float))
    def cierra(s):
        for k in ('p', 'f', 'uv0', 'uv1', 'c'): setattr(s, k, np.concatenate(getattr(s, k)))
        return s

class Superficie:
    """Lleva un punto del patrón a la prenda ya caída."""
    def __init__(s, g, p, n, pref): s.z, s.m, vuelta = g.piezas[pref]; s.P, s.N, s.espalda = p, n, vuelta
    def en(s, q):
        q = np.atleast_2d(q); t = s.z.p[s.z.f]; a, u, v = t[:, 0], t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]; det = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0]; P, N = [], []
        for x in q:
            d = x - a; b = (d[:, 0] * v[:, 1] - d[:, 1] * v[:, 0]) / det; c = (u[:, 0] * d[:, 1] - u[:, 1] * d[:, 0]) / det
            i = np.argmax(np.minimum(np.minimum(b, c), 1 - b - c)); w = V(1 - b[i] - c[i], b[i], c[i]); k = s.m[s.z.f[i]]; P.append(w @ s.P[k]); N.append(w @ s.N[k])
        return np.array(P), unidad(np.array(N))

def tira(M, S, linea, ancho, alto, base=0., trozo=None, hilo=0.):
    """Cinta con relieve pegada a la prenda. `trozo` = (puntada, hueco) la corta en pespunte."""
    if trozo:
        L = largo(linea)[-1]; t0 = np.arange(0, L - trozo[0], sum(trozo)); s = largo(linea); t = np.stack([t0, t0 + trozo[0]], 1).ravel()
        q = np.stack([np.interp(t, s, linea[:, k]) for k in (0, 1)], 1)
    else: q = linea
    p, n = S.en(q)
    tg = np.repeat(p[1::2] - p[::2], 2, 0) if trozo else np.gradient(p, axis=0)
    l = unidad(np.cross(n, tg)) * ancho / 2; b = p + n * base; a = b + n * alto
    if trozo:
        m = len(q) // 2; v = np.stack([a - l, a + l], 1).reshape(-1, 3); i = np.arange(m)[:, None] * 4; f = np.concatenate([i + [0, 2, 1], i + [1, 2, 3]])
    else:
        m = len(q); v = np.stack([b - l * 1.25, a - l * .8, a + l * .8, b + l * 1.25], 1).reshape(-1, 3); f = []
        for i in range(m - 1):
            for j in range(3): x, y = i * 4 + j, i * 4 + j + 4; f += [(x, y, x + 1), (x + 1, y, y + 1)]
        for i in (0, (m - 1) * 4): f += [(i, i + 1, i + 2), (i, i + 2, i + 3)] if i == 0 else [(i, i + 2, i + 1), (i, i + 3, i + 2)]
        f = np.array(f)
    u = np.repeat(q, 2 if trozo else 4, 0); u1 = u + np.tile(np.array([[-.5], [.5]] if trozo else [[-.6], [-.4], [.4], [.6]]) * [ancho, 0], (len(q), 1))
    M.pon(v, f, (u * ([-1, 1] if S.espalda else [1, 1]) + [3.45 if S.espalda else .45, .85])[f], u1[f], hilo)

def disco(M, c, n, r, h, lados=14):
    n = unidad(n); a = unidad(np.cross(n, V(.3, 1, .1))); b = np.cross(n, a); w = np.linspace(0, 2 * np.pi, lados, endpoint=False); an = np.cos(w)[:, None] * a + np.sin(w)[:, None] * b
    p = np.vstack([c + an * r, c + an * r + n * h * .7, c + an * r * .8 + n * h, [c + n * h]]); f = []
    for k in range(2):
        for j in range(lados): x, y = k * lados + j, k * lados + (j + 1) % lados; f += [(x, y, x + lados), (y, y + lados, x + lados)]
    f += [(2 * lados + j, 2 * lados + (j + 1) % lados, 3 * lados) for j in range(lados)]; f = np.array(f); M.pon(p, f, p[f][:, :, :2], p[f][:, :, :2])

def capa(M, p, f, uv0, uv1, t, canale, forro=None, hilo=0.):
    """Tela con dos caras y canto redondo en cada borde libre. `forro`: hasta dónde llega la cara interior desde el borde."""
    us, inv = np.unique(f, return_inverse=True); p, t, f = p[us], np.broadcast_to(t, len(p))[us][:, None], inv.reshape(-1, 3)
    n = normales(p, f); fu, de = p + n * t / 2, p - n * t / 2; N = len(p)
    ar = {}
    for i, (a, b, c) in enumerate(f):
        for k, (x, y) in enumerate(((a, b), (b, c), (c, a))): ar[(x, y)] = (i, k)
    libres = [(e, v) for e, v in ar.items() if (e[1], e[0]) not in ar]
    canto = np.zeros_like(p)
    for (a, b), (i, k) in libres: d = p[f[i][(k + 2) % 3]] - p[a]; e = unidad(p[b] - p[a]); d = -unidad(d - e * (d @ e)); canto[a] += d; canto[b] += d
    medio = p + unidad(canto) * t * .55
    bordes = np.unique([e for e, _ in libres]) if libres else np.array([], int)
    if forro is None or not len(bordes): dentro_ = np.ones(len(f), bool)
    else:
        cerca = np.zeros(N, bool)
        for tr in np.array_split(np.arange(N), max(1, N // 2000)): cerca[tr] = (((p[tr][:, None] - p[bordes][None]) ** 2).sum(-1).min(1) < forro ** 2)
        dentro_ = cerca[f].all(1)
    fs, u0, u1, ca = [f, f[dentro_][:, ::-1] + N], [uv0, uv0[dentro_][:, ::-1]], [uv1, uv1[dentro_][:, ::-1]], [canale, canale[dentro_]]
    q, qa, qb, qc = [], [], [], []
    for (a, b), (i, k) in libres:
        A, B = (uv0[i][k], uv1[i][k]), (uv0[i][(k + 1) % 3], uv1[i][(k + 1) % 3])
        for x, y in ((0, 2 * N), (2 * N, N)):
            q += [(b + x, a + x, a + y), (b + x, a + y, b + y)]
            for j, l in ((0, qa), (1, qb)): l += [(B[j], A[j], A[j]), (B[j], A[j], B[j])]
            qc += [canale[i]] * 2
    if q: fs.append(np.array(q)); u0.append(np.array(qa)); u1.append(np.array(qb)); ca.append(np.array(qc))
    M.pon(np.vstack([fu, de, medio]), np.concatenate(fs), np.concatenate(u0), np.concatenate(u1), hilo, np.concatenate(ca))

def inflar(g, p, alto, canal, az):
    """Hincha cada cámara entre sus costuras. Todas pierden aire a su manera, la tela frunce junto al hilo y la guata cae hacia la costura de abajo."""
    n = normales(p, g.f)
    for _ in range(3): n = unidad(alisar(n, g.f, 3))
    d = np.full(g.n, 9.); s = np.zeros(g.n); quien = np.zeros(g.n); sube = np.zeros(g.n); q = np.zeros((g.n, 2)); k = 0
    for pref, (z, m, _) in g.piezas.items():
        for nombre, l in {**z.tramos, **z.lineas}.items():
            if nombre.strip("'") in ('banda', 'cinta', 'puno', 'bajomanga', 'costado', 'puno_a', 'puno_b', 'cinta_a'): continue
            k += 1; r, a = distancia(z.p, l); mejor = r < d[m]; e = m[mejor]; d[e] = r[mejor]; s[e] = a[mejor]; quien[e] = k; q[e] = z.p[mejor]
            sube[e] = (z.p[mejor] - np.stack([np.interp(a[mejor], largo(l), l[:, c]) for c in (0, 1)], 1))[:, 1]
    w = canal / 2; u = np.minimum(d, w) / w; f = az.uniform(0, 6.28, 6); azar = np.sin(quien * 12.9898 + f[0]) * 43758.5; azar -= np.floor(azar)
    onda = np.sin(q[:, 0] * 13 + q[:, 1] * 31 + f[1]) * np.sin(q[:, 0] * 29 - q[:, 1] * 17 + f[2])
    panza = np.sqrt(np.clip(1 - (1 - u) ** 2, 0, 1)) * (.86 + .2 * azar + .16 * onda) * (1 + .1 * np.sign(sube) * u)
    frunce = np.sin(s * 6.28 / (.03 + .012 * azar) + 5 * azar + 1.6 * np.sin(s * 40 + f[3])) * np.exp(-((u - .32) / .3) ** 2)
    raja = 1 - 2 * np.abs(np.sin(q[:, 0] * 47 + q[:, 1] * 21 + 2.4 * np.sin(q[:, 1] * 33 + f[4]) + 1.7 * np.sin(q[:, 0] * 19 + f[5]))) ** .6
    return p + n * (alto * panza + .0017 * frunce + .0009 * raja * u)[:, None]

def rematar(nombre):
    """Devuelve la tela y los herrajes metálicos de una prenda ya simulada."""
    corte, _, _, h, t, hueco = CATALOGO[nombre]; g = coser(nombre); p = np.load(os.path.join(SALIDA, nombre + '.npz'))['p'].copy(); jean, pluma = nombre.startswith('vaquero'), 'canales' in corte
    hilos = np.zeros(g.n); mueve = np.zeros_like(p)
    for k, v in g.lin.items():
        if k.split('.')[1].strip("'") in ('hombro', 'manga', 'bajomanga', 'costado', 'fuera', 'dentro', 'puno_a', 'puno_b', 'cinta_a', 'corona'):
            v = np.asarray(v); q = p[v].copy(); hilos[v] = 1  # la costura corre lisa a lo largo del hilo
            for _ in range(60 if es_camiseta(corte) else 14): q[1:-1] += .5 * ((q[:-2] + q[2:]) / 2 - q[1:-1])
            mueve[v] = q - p[v]
    # El canto libre (bajo, mangas, escote) también corre liso: es un dobladillo doble, no papel
    a = np.vstack([g.f[:, [0, 1]], g.f[:, [1, 2]], g.f[:, [2, 0]]]); o, veces = np.unique(np.sort(a, 1), axis=0, return_counts=True); a = o[veces == 1]; a = np.vstack([a, a[:, ::-1]]); v = np.unique(a); q = p.copy()
    for _ in range(12): s = np.zeros_like(p); np.add.at(s, a[:, 0], q[a[:, 1]]); q[v] += .5 * (s[v] / np.bincount(a[:, 0], minlength=g.n)[v, None] - q[v])
    v = v[por_vertice(g, [5, 6])[v] == 0]  # el pico de la capucha se respeta
    if not jean: mueve[v] = q[v] - p[v]; hilos[v] = 1
    fija = mueve[hilos > 0]
    for _ in range(5): mueve = alisar(mueve, g.f, 1, k=.9); mueve[hilos > 0] = fija
    p = p + mueve
    if es_camiseta(corte): p = alisar(p, g.f, 7, np.clip(2.5 * alisar(np.repeat(hilos[:, None], 3, 1), g.f, 3)[:, 0], 0, 1))  # costura planchada
    p = planchar(p, g.f, 3, 1 - hilos); p = planchar(p, g.f, 14, por_vertice(g, [1]) * (1 - hilos)) if jean else alisar(p, g.f, 14, por_vertice(g, [1, 2, 3]))  # el canalé queda terso
    if pluma: p = inflar(g, planchar(p, g.f, 8, 1 - hilos), .021 if hueco else .029, corte['canales'], np.random.default_rng(CATALOGO[nombre][1]))
    M, H = Malla(), Malla(); n = normales(p, g.f)
    # Cada costura hunde la tela y el canelé abulta un poco
    hundir = np.zeros(g.n)
    for k, v in g.lin.items():
        l = k.split('.')[1].strip("'+-")
        if l in ('banda', 'sisa', 'puno', 'cinta', 'hombro', 'costado', 'manga', 'bajomanga', 'corona', 'fuera', 'canesu', 'centro', 'cose'): hundir[v] = .0022 if not jean else .001
    if not pluma: p = p - n * hundir[:, None]
    n = normales(p, g.f)
    canale = np.isin(g.zona, [] if jean or pluma else [1, 2, 3]).astype(float); gr = np.full(g.n, t); gr[por_vertice(g, [1, 2, 3, 6]) > 0] = t * 1.5
    if not hueco: gr[por_vertice(g, [5]) > 0] = t * 1.8  # capucha de doble tela
    capa(M, p, g.f, g.uv0, g.uv1, gr, canale, forro=.17)
    D, E = Superficie(g, p, n, 'd.'), Superficie(g, p, n, 'e.'); fino = t / 2 + .0004; L = lambda S, k: S.z.lineas.get(k, S.z.tramos.get(k))
    des = lambda l, x, y: l + [x, y]
    hilvan = lambda S, l, a=.0011: tira(M, S, l, a, .0005, fino, (.0034, .0016), 1.)
    par = lambda l, d: l + d * np.stack([-np.gradient(l[:, 1]), np.gradient(l[:, 0])], 1) / np.maximum(np.linalg.norm(np.gradient(l, axis=0), axis=1), 1e-9)[:, None]
    if jean:
        for S in (D, E):
            for k in ('fuera', "fuera'"):
                for d in (.004, .0095): hilvan(S, par(L(S, k), (d if k == 'fuera' else d) * (-1 if S.z is None else -1))[2:-1])
            for k in ('dobladillo+', 'dobladillo-'): hilvan(S, L(S, k))
            for d in (-.004, .037): hilvan(S, des(L(S, 'cinta'), 0, d)[1:-1])
            hilvan(S, des(L(S, 'centro'), .004, 0)); hilvan(S, des(L(S, 'centro'), .0095, 0))
        for k in '+-':
            for d in (.003, .009): hilvan(D, par(L(D, 'boquilla' + k), d if k == '+' else -d)); hilvan(E, par(L(E, 'canesu' + k), d if k == '-' else -d))
            # Bolsillo trasero: un parche aparte, cosido por tres lados y abierto arriba
            z, m, _ = g.piezas['e.']; f = g.f[len(g.piezas['d.'][0].f):]; u0, u1 = (x[len(g.piezas['d.'][0].f):] for x in (g.uv0, g.uv1)); q = z.lineas['parche' + k]; c = z.p[z.f].mean(1); si = dentro(c, q)
            alza = np.zeros(g.n); alza[m] = .0012 + .0035 * suave(-.02, 0, z.p[:, 1] - q[0, 1]) * suave(0, .03, distancia(z.p, np.vstack([q[-2:], q[:-3]]))[0])
            capa(M, p + n * (t + alza)[:, None], f[si], u0[si], u1[si], .002, np.zeros(si.sum()))
            for d in (.004, .009):
                c0 = q.mean(0); r = c0 + (q - c0) * (1 - d / .06); tira(M, E, r, .0011, .0005, fino + t + .0022, (.0034, .0016), 1.)
        hilvan(D, np.vstack([[.034, L(D, 'cinta')[0, 1]], [.034, -.16], [.026, -.185], [.004, -.2]]))
        y = L(D, 'cinta')[0, 1]
        for S, xs in ((D, (-.1, .1)), (E, (-.11, 0, .11))):
            for x in xs: tira(M, S, np.stack([np.full(9, x), np.linspace(y - .008, y + .0405, 9)], 1), .012, .0045, t / 2)
        for q, r in [((0, y + .021), .0085)] + [((s * .108, y - .008), .004) for s in (1, -1)] + [((s * .19, y - .074), .004) for s in (1, -1)]:
            c, nn = D.en(q); disco(H, c[0] + nn[0] * t / 2, nn[0], r, .003)
    elif pluma:
        z = L(D, 'centro'); z = z[np.argsort(-z[:, 1])]; z = np.vstack([L(D, 'escote')[len(L(D, 'escote')) // 2] - [0, .002], z, [0, -corte['alto'] + .004]])
        tira(M, D, repartir(z, .01), .026, .0035, t / 2 - .002); tira(H, D, repartir(z, .01), .0075, .0022, t / 2 + .0012)
        c, nn = D.en(z[0] - [0, .02]); disco(H, c[0] + nn[0] * (t / 2 + .003), nn[0], .0055, .004)
        tira(H, D, repartir(np.stack([np.zeros(2), z[0, 1] - V(.024, .054)], 1), .006), .0055, .002, t / 2 + .005)
    else:
        for S in (D, E):
            for k in ('sisa', "sisa'"): hilvan(S, par(L(S, k), .005 if k == 'sisa' else -.005))
            b = L(S, 'banda'); hilvan(S, par(b, -.005)[1:-1])
            if 'cinta' in corte:
                hilvan(S, des(L(S, 'cinta'), 0, .005)[1:-1])
                for k in ('puno', "puno'"): hilvan(S, par(L(S, k), .005 if k == 'puno' else -.005)[1:-1])
            else:
                for d in (0, .005): hilvan(S, des(L(S, 'cinta'), 0, d)[1:-1])
                w = corte['manga'] - .022; hilvan(S, L(S, 'puno')[1:-1]); hilvan(S, L(S, "puno'")[1:-1])
        if corte.get('bolsillo'):
            # Bolsillo canguro: segunda capa cosida arriba, abajo y a los lados; las dos bocas en diagonal quedan abiertas
            z, m, _ = g.piezas['d.']; si = g.zona[:len(z.f)] == 4; bocas = np.min([distancia(z.p, z.lineas[k])[0] for k in ('bolsa_d', 'bolsa_i')], 0)
            cosido = np.min([distancia(z.p, z.lineas[k])[0] for k in ('bolsa', 'bolsa_b', 'bolsa_d2', 'bolsa_i2')], 0)
            alza = np.zeros(g.n); alza[m] = .001 + .011 * suave(0, .05, cosido) * suave(.1, 0, bocas) + .004 * suave(0, .04, cosido)
            f = g.f[:len(z.f)][si]; pp = alisar(p, f, 60, alza > .0012); nb = unidad(alisar(n, f, 25))  # el parche es una tela aparte: no copia cada arruga del cuerpo
            pp = p + nb * (((pp - p) * nb).sum(1).clip(0) + t + alza)[:, None]; capa(M, pp, f, g.uv0[:len(z.f)][si], g.uv1[:len(z.f)][si], t * .9, np.zeros(si.sum()))
            B = Superficie(g, pp, nb, 'd.')
            for k, s in (('bolsa', (0, -.004)), ('bolsa_b', (0, .004)), ('bolsa_d2', (-.004, 0)), ('bolsa_i2', (.004, 0))): hilvan(B, des(z.lineas[k], *s)[1:-1])
            for k, s in (('bolsa_d', -1), ('bolsa_i', 1)):
                for d in (.006, .017): hilvan(B, z.lineas[k][1:-1] + V(s * d * .8, -d * .55))
        if corte.get('capucha'):
            for k, s in (('c+.', 1), ('c-.', -1)): S = Superficie(g, p, n, k); hilvan(S, S.z.lineas['jareta'][1:-1])
            y = -.085 - corte.get('banda', .02) - .012; M.cuerpo = sum(len(f) for f in M.f)  # los cordones no manchan la oclusión: a un vértice por centímetro saldría en zigzag
            for s in (1, -1):
                c, nn = D.en((s * .03, y)); disco(H, c[0] + nn[0] * t / 2, nn[0], .0062, .0016)
                y1 = y - .2 - .018 * s; q = curva((s * .03, y), (s * .034, y - .05), (s * .037, y - .13), (s * .035, y1), n=9); c, nn = D.en(q)
                c = c + nn * (t / 2 + .0035); v, f = tubo(c, np.full(len(c), .0027), 7); M.pon(v, f, np.repeat([[[3.45, .1]]], len(f), 0).repeat(3, 1), v[f][:, :, :2] * 2)
                v, f = tubo(np.linspace(c[-1] + V(0, .004, 0), c[-1] - V(0, .017, 0), 4), np.full(4, .0034), 10); H.pon(v, f, v[f][:, :, :2], v[f][:, :, :2])
    M.cierra()
    if H.n: H.cierra()
    return M, H, hueco

def sombra(p, n, arbol, hueco, rayos=28, lejos=.16):
    """Oclusión trazada; una vecina apretada a cada lado tapa la mitad de la luz que se escaparía por ahí."""
    i = np.arange(rayos) + .5; phi, r = i * 2.39996, np.sqrt(i / rayos); o = np.empty(len(p))
    for k in range(len(p)):
        a = unidad(np.cross(n[k], V(0, 1, 0) if abs(n[k][1]) < .9 else V(1, 0, 0))); b = np.cross(n[k], a); q = Vector(p[k] + n[k] * .0025); s = 0.
        for x, y, z in zip(r * np.cos(phi), r * np.sin(phi), np.sqrt(1 - r * r)):
            d = a * x + b * y + n[k] * z; hit = arbol.ray_cast(q, Vector(d), lejos)[3]
            if hit is not None: s += min(1, hit / lejos) ** .8
            else: s += .5 if hueco and abs(d[2]) > .35 and abs(p[k][0]) < .3 else 1.
        o[k] = s / rayos
    return o

# ---------------------------------------------------------------- Ropa doblada

def doblar(nx=72, ns=78, capas=4, hondo=.25, paso=.0142):
    """Camiseta doblada por la mitad y otra vez por la mitad: delante queda un solo lomo redondo que envuelve a las vueltas de dentro. Se
    modela, no se simula: tan apretadas, las ocho telas se expulsan entre sí. El centro se hunde y cada vuelta queda un poco movida."""
    r = paso / 2; R = 1.5 * paso; a0, a1 = -hondo / 2 + r, hondo / 2 - R; y = [.012 + i * paso for i in range(capas)]
    recta = lambda a, b, h: [(z, h) for z in np.linspace(a, b, 24)]
    vuelta_ = lambda z, h, radio, lado, baja: [(z + lado * radio * np.cos(q), h + (-1 if baja else 1) * radio * np.sin(q)) for q in np.linspace(-np.pi / 2, np.pi / 2, 12)[1:-1]]
    c = recta(a0 + .004, a1, y[0]) + vuelta_(a1, (y[0] + y[3]) / 2, R, 1, False) + recta(a1, a0, y[3]) + vuelta_(a0, (y[2] + y[3]) / 2, r, -1, True) + recta(a0, a1, y[2]) + vuelta_(a1, (y[1] + y[2]) / 2, r, 1, True) + recta(a1, a0 + .007, y[1])
    c = repartir(np.array(c), n=ns); tg = unidad(np.gradient(c, axis=0)); nr = np.stack([-tg[:, 1], tg[:, 0]], 1); th = np.arange(nx) / nx * 2 * np.pi; az = np.random.default_rng(6)
    x = .158 * np.sign(np.cos(th)) * np.abs(np.cos(th)) ** .35; d = .0062 * np.sign(np.sin(th)) * np.abs(np.sin(th)) ** .6; p = np.zeros((len(c), nx, 3)); S = largo(c)
    for i in range(len(c)): q = c[i] + nr[i] * d[:, None]; p[i] = np.column_stack([x * (1 + .012 * np.sin(S[i] * 9)) + .004 * np.sin(S[i] * 14 + 1), q[:, 1], q[:, 0]])
    n = len(c); capa_ = S / S[-1] * capas; X, Y, Z = p[:, :, 0], p[:, :, 1], p[:, :, 2]; fase = az.uniform(0, 6, 4)
    Y *= .8 + .2 * np.abs(Z / (hondo / 2)) ** 3; Y += (Y / Y.max()) * (.0024 * np.sin(X * 23 + fase[0]) * np.sin(Z * 15 + fase[1]) + .0019 * np.sin(X * 47 + Z * 31 + 2 * np.sin(Z * 26) + fase[2]) + .001 * np.sin(X * 31 - Z * 83 + 1.6 * np.sin(X * 38) + fase[3])) - .011 * (Y / Y.max()) * np.abs(X / .16) ** 4  # los lados, sin nada dentro, ceden más que el centro
    X += .0045 * np.sin(capa_ * 2.3 + fase[3])[:, None] + .0016 * np.sin(Z * 60 + capa_[:, None] * 4); Z += .005 * np.sin(capa_ * 1.9 + 1)[:, None] * np.cos(X * 9) + .0016 * np.sin(X * 41 + capa_[:, None] * 5); i, j = np.meshgrid(np.arange(n - 1), np.arange(nx), indexing='ij'); i, j = i.ravel(), j.ravel(); k = (j + 1) % nx
    f = np.concatenate([np.stack([i * nx + j, i * nx + k, (i + 1) * nx + k], 1), np.stack([i * nx + j, (i + 1) * nx + k, (i + 1) * nx + j], 1)])
    p = p.reshape(-1, 3)
    p = alisar(p, f, 2); a, b = p.min(0), p.max(0); p = (p - (a + b) / 2) * [1, .054 / (b[1] - a[1]), 1]
    u = np.stack([np.repeat(np.arange(nx)[None], n, 0) / nx * .632, np.repeat(S[:, None], nx, 1)], -1).reshape(-1, 2)[f]; vuelta = (j == nx - 1); u[np.concatenate([vuelta, vuelta]), 1, 0] += .632; u[np.concatenate([vuelta, 0 * vuelta > 0]), 2, 0] += .632
    if (p[f[:, 0]] * np.cross(p[f[:, 1]], p[f[:, 2]])).sum() < 0: f, u = f[:, ::-1], u[:, ::-1]
    M = Malla(); M.pon(p, f, u + [3.45, 1.5], u); return M.cierra()

# ---------------------------------------------------------------- Exportar

def a_blender(nombre, M, col=None):
    m = bpy.data.meshes.new(nombre); m.from_pydata(M.p.tolist(), [], M.f.tolist())
    for k, u in (('uv0', M.uv0), ('uv1', M.uv1)): m.uv_layers.new(name=k).data.foreach_set('uv', u.reshape(-1).astype(np.float32))
    if col is not None: m.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER').data.foreach_set('color', col.reshape(-1).astype(np.float32))
    m.polygons.foreach_set('use_smooth', np.ones(len(M.f), bool)); m.update(); o = bpy.data.objects.new(nombre, m); bpy.context.scene.collection.objects.link(o); return o

CARAS = (10_000, 1_300)  # versión de percha y versión lejana; las que cuelgan sueltas llevan además la completa
def exportar(ruta, nombres):
    for x in list(bpy.data.objects): bpy.data.objects.remove(x)
    todo, plegada = [], ruta and doblar()
    for nombre in nombres:
        M, H, hueco = rematar(nombre); n = normales(M.p, M.f); arbol = BVHTree.FromPolygons(M.p.tolist(), M.f.tolist()); luz = os.path.join(SALIDA, nombre + '.luz.npz')
        # Trazar es lo lento: `--sombra` lo adelanta por prendas, en paralelo, y aquí solo se repite si la malla ha cambiado
        z = np.load(luz) if os.path.exists(luz) else None
        if z is not None and np.array_equal(z['p'], M.p): o = z['o']
        else: o = sombra(M.p, n, BVHTree.FromPolygons(M.p.tolist(), M.f[:getattr(M, 'cuerpo', None)].tolist()), hueco); np.savez_compressed(luz, p=M.p, o=o)
        if not ruta: continue
        hilo = np.repeat(M.c[:, 0], 3); col = np.stack([np.repeat(o[M.f.reshape(-1)], 1), hilo, 0 * hilo, np.repeat(M.c[:, 1], 3)], 1)
        base = a_blender(nombre + '_0', M, col); kd = arbol
        for k, caras in enumerate((18_000, 2_000) if nombre.startswith('puffer') else CARAS, 1):
            r = base.copy(); r.data = base.data.copy(); r.name = f'{nombre}_{k}'; bpy.context.scene.collection.objects.link(r)
            d = r.modifiers.new('d', 'DECIMATE'); d.ratio = min(1, caras / len(M.f)); d.use_collapse_triangulate = True
            e = bpy.data.meshes.new_from_object(r.evaluated_get(bpy.context.evaluated_depsgraph_get())); r.modifiers.clear(); r.data = e
            # Las normales vienen de la malla completa: el pliegue se sigue viendo con diez veces menos triángulos
            q = np.empty(len(e.vertices) * 3, np.float32); e.vertices.foreach_get('co', q); q = q.reshape(-1, 3); propias = np.empty(len(q) * 3, np.float32); e.vertices.foreach_get('normal', propias); propias = propias.reshape(-1, 3); nn = []
            for a, b in zip(q, propias):
                _, _, i, _ = arbol.find_nearest(Vector(a)); w = n[M.f[i]]; j = np.argmin(((M.p[M.f[i]] - a) ** 2).sum(1)); nn.append(w[j] if w[j] @ b > 0 else b)
            e.normals_split_custom_set_from_vertices(np.array(nn).tolist()); todo.append(r)
        if hueco: bpy.data.objects.remove(base)
        else: todo.append(base)
        if H.n: todo.append(a_blender(nombre + '_m', H))
        print('REMATE', nombre, len(M.f), 'caras', flush=True)
    if not ruta: return
    M = plegada; n = normales(M.p, M.f); arbol = BVHTree.FromPolygons(M.p.tolist(), M.f.tolist()); o = sombra(M.p, n, arbol, 0); col = np.stack([o[M.f.reshape(-1)], 0 * M.f.reshape(-1), 0 * M.f.reshape(-1), 0 * M.f.reshape(-1)], 1)
    for k, caras in ((1, 6000), (2, 700)):
        b = a_blender('doblada_base', M, col); d = b.modifiers.new('d', 'DECIMATE'); d.ratio = caras / len(M.f); d.use_collapse_triangulate = True; e = bpy.data.meshes.new_from_object(b.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(b); b = bpy.data.objects.new(f'doblada_{k}', e); bpy.context.scene.collection.objects.link(b); todo.append(b)
    for o in bpy.context.scene.objects: o.select_set(o in todo)
    bpy.ops.export_scene.gltf(filepath=ruta, export_format='GLB', use_selection=True, export_yup=False, export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=True, export_active_vertex_color_when_no_material=True,
        export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=7, export_draco_position_quantization=14, export_draco_normal_quantization=9, export_draco_texcoord_quantization=14, export_draco_color_quantization=8)
    print('GLB', round(os.path.getsize(ruta) / 1e6, 2), 'MB', {o.name: len(o.data.polygons) for o in todo}, flush=True)

if __name__ == '__main__':
    if '--sombra' in ARGS: exportar(None, [a for a in ARGS if a in CATALOGO])
    elif '--exportar' in ARGS: exportar(os.path.join(RAIZ, 'public', 'modelos', 'prendas.glb'), list(CATALOGO))
    else:
        for x in list(bpy.data.objects): bpy.data.objects.remove(x)
        for a in ARGS: caer(a)
