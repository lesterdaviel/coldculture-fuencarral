"""Hornea la maqueta en Cycles y la exporta a public/modelos/exterior.glb.

    blender -b --factory-startup --python blender/hornear.py -- [--lado 4096] [--salida 2048] [--muestras 12]

Entrada (la escribe la web con `await cc.exportar()`): blender/entrada/geometria.glb, superficies.json y *.png
Salida: mapas maestros en blender/salida/, escena en blender/salida/exterior.blend y el GLB para la web.

Pasos: 1 importar  2 materiales de Cycles  3 desplegar en atlas  4 luces de noche  5 hornear  6 exportar
"""
import argparse
import json
import math
import sys
import time
from pathlib import Path

import bpy
import numpy as np

AQUI = Path(__file__).resolve().parent
ENTRADA, SALIDA = AQUI / "entrada", AQUI / "salida"
GLB = AQUI.parent / "public" / "modelos" / "exterior.glb"

p = argparse.ArgumentParser()
p.add_argument("--lado", type=int, default=4096, help="lado de los mapas maestros")
p.add_argument("--salida", type=int, default=2048, help="lado de los atlas del GLB")
p.add_argument("--muestras", type=int, default=12)
ARG = p.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])

# Un atlas por zona. El subsuelo se ve de lejos: va a media resolución
GRUPOS = {
    "fachada": (["granito", "sillar", "ladrillo", "moldura"], 1),
    "cubierta": (["revoco", "teja"], 1),
    "firme": (["losas", "adoquin", "bordillo"], 1),
    "subsuelo": (["estratos", "hormigon", "azulejo"], 2),
}
# material -> (textura base, tipo de envejecido, tinte)
MATERIALES = {
    "granito": ("granito", "muro", (1, 1, 1)), "sillar": ("sillar", "muro", (1, 1, 1)),
    "ladrillo": ("ladrillo", "muro", (1, 1, 1)), "moldura": ("caliza", "muro", (1, 1, 1)),
    "revoco": ("revoco", "muro", (1, 1, 1)), "teja": ("arcilla", "teja", (1, 1, 1)),
    "losas": ("losas", "suelo", (1, 1, 1)), "adoquin": ("adoquin", "suelo", (1, 1, 1)),
    "bordillo": ("cal", "suelo", (0.376, 0.361, 0.337)),
    "estratos": ("estratos", "tierra", (1, 1, 1)), "hormigon": ("hormigon", "tierra", (1, 1, 1)),
    "azulejo": ("azulejo", "tierra", (1, 1, 1)),
}
METROS = json.loads((ENTRADA / "superficies.json").read_text())


def aviso(texto):
    print(f"[hornear {time.strftime('%H:%M:%S')}] {texto}", flush=True)


def lugar(x, y, z):
    """Coordenadas de Three.js (Y arriba) a Blender (Z arriba)."""
    return (x, -z, y)


# ---------- 1. Escena ----------
def preparar():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=str(ENTRADA / "geometria.glb"))
    for o in bpy.context.scene.objects:
        if o.type != "MESH":
            continue
        # El importador invierte V; se devuelve a su sitio para que casen texturas y normales
        uv = o.data.uv_layers[0]
        uv.name = "metros"
        v = np.empty(len(uv.data) * 2, np.float32)
        uv.data.foreach_get("uv", v)
        v[1::2] = 1 - v[1::2]
        uv.data.foreach_set("uv", v)

    esc = bpy.context.scene
    esc.render.engine = "CYCLES"
    cy = esc.cycles
    cy.samples, cy.use_denoising, cy.max_bounces = ARG.muestras, False, 5
    cy.sample_clamp_indirect = 4
    pref = bpy.context.preferences.addons["cycles"].preferences
    for tipo in ("OPTIX", "HIP", "CUDA", "METAL", "ONEAPI"):
        try:
            pref.compute_device_type = tipo
        except TypeError:
            continue
        pref.refresh_devices()
        gpus = [d for d in pref.devices if d.type == tipo]
        if gpus:
            for d in pref.devices:
                d.use = d.type == tipo
            cy.device = "GPU"
            aviso(f"GPU: {gpus[0].name} ({tipo})")
            break
    esc.world = bpy.data.worlds.new("noche")
    esc.world.use_nodes = True
    esc.world.node_tree.nodes["Background"].inputs[1].default_value = 0


# ---------- 2. Materiales ----------
class Nodos:
    """Azúcar mínimo para escribir nodos como si fueran expresiones."""

    def __init__(self, mat):
        self.a = mat.node_tree
        self.a.nodes.clear()

    def n(self, tipo, entradas=None, **props):
        nodo = self.a.nodes.new(tipo)
        for k, v in props.items():
            setattr(nodo, k, v)
        for k, v in (entradas or {}).items():
            if isinstance(v, bpy.types.NodeSocket):
                self.a.links.new(v, nodo.inputs[k])
            else:
                nodo.inputs[k].default_value = v
        return nodo

    def op(self, operacion, a, b=0.0, c=0.0):
        return self.n("ShaderNodeMath", {0: a, 1: b, 2: c}, operation=operacion).outputs[0]

    def rampa(self, x, a, b):
        """smoothstep(a, b, x); con a > b sale invertida."""
        if a > b:
            return self.op("SUBTRACT", 1.0, self.rampa(x, b, a))
        return self.n("ShaderNodeMapRange", {"Value": x, "From Min": a, "From Max": b}, interpolation_type="SMOOTHSTEP").outputs[0]

    def mezcla(self, k, a, b, modo="MIX"):
        m = self.n("ShaderNodeMix", data_type="RGBA", blend_type=modo)
        for i, v in ((0, k), (6, a), (7, b)):
            if isinstance(v, bpy.types.NodeSocket):
                self.a.links.new(v, m.inputs[i])
            else:
                m.inputs[i].default_value = v if i == 0 else (*v, 1)
        return m.outputs[2]

    def ruido(self, coord, escala, detalle=5):
        mapa = self.n("ShaderNodeMapping", {"Vector": coord, "Scale": escala}).outputs[0]
        return self.n("ShaderNodeTexNoise", {"Vector": mapa, "Scale": 1.0, "Detail": detalle}).outputs[0]


def material(nombre):
    base, tipo, tinte = MATERIALES[nombre]
    mat = bpy.data.materials.new(nombre)
    mat.use_nodes = True
    N = Nodos(mat)

    # Grano base: los mismos mapas que usa la web
    uv = N.n("ShaderNodeUVMap", uv_map="metros").outputs[0]
    m = METROS[base]
    esc = N.n("ShaderNodeMapping", {"Vector": uv, "Scale": (1 / m[0], 1 / m[1], 1)}).outputs[0]

    def mapa(cual, dato=True):
        im = bpy.data.images.load(str(ENTRADA / f"{base}_{cual}.png"), check_existing=True)
        im.colorspace_settings.name = "Non-Color" if dato else "sRGB"
        return N.n("ShaderNodeTexImage", {"Vector": esc}, image=im).outputs[0]

    color = N.mezcla(1.0, mapa("color", False), tinte, "MULTIPLY")
    color = N.mezcla(1.0, color, N.n("ShaderNodeVertexColor", layer_name="Color").outputs[0], "MULTIPLY")
    orm = N.n("ShaderNodeSeparateColor", {0: mapa("orm")})
    rugo, poro = orm.outputs[1], orm.outputs[0]
    normal = N.n("ShaderNodeNormalMap", {"Color": mapa("normal")}, uv_map="metros").outputs[0]

    geo = N.n("ShaderNodeNewGeometry")
    pos, cara = geo.outputs["Position"], geo.outputs["Normal"]
    z = N.n("ShaderNodeSeparateXYZ", {0: pos}).outputs[2]
    arriba = N.n("ShaderNodeSeparateXYZ", {0: cara}).outputs[2]
    manchas, fino = N.ruido(pos, (0.55, 0.55, 0.55), 7), N.ruido(pos, (9, 9, 9), 6)

    # Canto: el nodo Bevel redondea la arista y la diferencia con la cara dice dónde hay desgaste
    canto = N.n("ShaderNodeBevel", {"Radius": 0.012, "Normal": cara}, samples=6).outputs[0]
    filo = N.op("SUBTRACT", 1.0, N.n("ShaderNodeVectorMath", {0: canto, 1: cara}, operation="DOT_PRODUCT").outputs["Value"])
    gasto = N.op("MULTIPLY", N.rampa(filo, 0.02, 0.16), N.rampa(fino, 0.42, 0.62))
    normal = N.n("ShaderNodeBevel", {"Radius": 0.008, "Normal": normal}, samples=6).outputs[0] if tipo != "tierra" else normal

    # Oclusión trazada: ancha para el mapa AO, corta para la mugre de los rincones
    ancha = N.n("ShaderNodeAmbientOcclusion", {"Distance": 1.1}, samples=16).outputs["AO"]
    corta = N.n("ShaderNodeAmbientOcclusion", {"Distance": 0.14}, samples=16).outputs["AO"]
    rincon = N.op("MULTIPLY", N.rampa(corta, 0.95, 0.35), N.rampa(manchas, 0.3, 0.6))
    agua = N.op("MULTIPLY", 0.0, 0.0)

    if tipo == "muro":
        # Chorretones: nacen bajo cualquier vuelo (oclusión mirando arriba) y se estiran en vertical
        techo = N.n("ShaderNodeAmbientOcclusion", {"Distance": 1.6, "Normal": (0, 0, 1)}, samples=8).outputs["AO"]
        hilo = N.ruido(pos, (5.5, 5.5, 0.22), 6)
        churro = N.op("MULTIPLY", N.rampa(techo, 0.75, 0.25), N.rampa(hilo, 0.46, 0.66))
        humedad = N.rampa(N.op("ADD", z, N.op("MULTIPLY", N.op("SUBTRACT", manchas, 0.5), 1.6)), 1.25, 0.0)
        color = N.mezcla(N.op("MULTIPLY", churro, 0.55), color, (0.045, 0.038, 0.032))
        color = N.mezcla(N.op("MULTIPLY", humedad, 0.5), color, (0.05, 0.046, 0.036))
        color = N.mezcla(N.op("MULTIPLY", gasto, 0.45), color, (0.62, 0.57, 0.5))
        rugo = N.op("SUBTRACT", rugo, N.op("MULTIPLY", humedad, 0.32))
    elif tipo == "teja":
        musgo = N.op("MULTIPLY", N.rampa(corta, 0.9, 0.45), N.rampa(N.ruido(pos, (1.3, 1.3, 1.3), 8), 0.48, 0.6))
        color = N.mezcla(N.op("MULTIPLY", musgo, 0.75), color, (0.075, 0.085, 0.03))
        color = N.mezcla(N.op("MULTIPLY", N.rampa(manchas, 0.5, 0.72), 0.4), color, (0.1, 0.075, 0.06))
        rugo = N.op("MAXIMUM", rugo, N.op("MULTIPLY", musgo, 0.95))
    elif tipo == "suelo":
        plano = N.op("MULTIPLY", N.rampa(arriba, 0.7, 0.95), N.rampa(z, 0.03, 0.01))
        hueco = N.op("ADD", N.ruido(pos, (0.42, 0.42, 0.42), 5), N.op("MULTIPLY", N.op("SUBTRACT", 0.6, poro), 0.05))
        agua = N.op("MULTIPLY", N.rampa(hueco, 0.54, 0.585), plano)
        color = N.mezcla(N.op("MULTIPLY", plano, N.op("ADD", 0.3, N.op("MULTIPLY", agua, 0.3))), color, (0, 0, 0))
        rugo = N.op("ADD", N.op("MULTIPLY", rugo, N.op("SUBTRACT", 0.85, N.op("MULTIPLY", agua, 0.85))), N.op("MULTIPLY", agua, 0.02))
        # La lámina de agua es lisa salvo una ondulación mínima
        onda = N.n("ShaderNodeBump", {"Strength": 0.05, "Distance": 0.02, "Height": N.ruido(pos, (14, 14, 14), 2)}).outputs[0]
        mz = N.n("ShaderNodeMix", data_type="VECTOR")
        for i, v in ((0, agua), (4, normal), (5, onda)):
            N.a.links.new(v, mz.inputs[i])
        normal = mz.outputs[1]
    color = N.mezcla(N.op("MULTIPLY", rincon, 0.6), color, (0.03, 0.026, 0.022))

    ao = N.op("MULTIPLY", ancha, N.op("ADD", 0.5, N.op("MULTIPLY", poro, 0.5)))
    empaque = N.n("ShaderNodeCombineColor", {0: ao, 1: rugo, 2: agua}).outputs[0]
    bsdf = N.n("ShaderNodeBsdfPrincipled", {"Base Color": color, "Roughness": rugo, "Normal": normal}).outputs[0]
    salida = N.n("ShaderNodeOutputMaterial")
    destino = N.n("ShaderNodeTexImage", name="destino")
    N.a.nodes.active = destino
    emision = lambda c: N.n("ShaderNodeEmission", {"Color": c}).outputs[0]  # noqa: E731
    pases = {"color": emision(color), "orm": emision(empaque), "normal": bsdf, "noche": bsdf}

    def pasar(pase, imagen):
        N.a.links.new(pases[pase], salida.inputs[0])
        destino.image = imagen
    return mat, pasar


def testigo(nombre):
    """Material sencillo para lo que solo da sombra, rebote o luz."""
    mat = bpy.data.materials.new(nombre)
    mat.use_nodes = True
    N = Nodos(mat)
    if nombre == "cuarto":
        azar = N.n("ShaderNodeNewGeometry").outputs["Random Per Island"]
        cierre = N.n("ShaderNodeEmission", {"Color": (1, 0.55, 0.24, 1), "Strength": N.op("MULTIPLY", N.rampa(azar, 0.2, 0.9), 0.9)})
    else:
        color = {"rojo": (0.58, 0.01, 0.005, 1), "plastico": (0.6, 0.6, 0.55, 1), "ceramica": (0.5, 0.4, 0.28, 1), "cenefa": (0.45, 0.38, 0.28, 1)}.get(nombre, (0.06, 0.06, 0.06, 1))
        cierre = N.n("ShaderNodeBsdfPrincipled", {"Base Color": color, "Roughness": 0.5})
    N.a.links.new(cierre.outputs[0], N.n("ShaderNodeOutputMaterial").inputs[0])
    return mat


# ---------- 3. Atlas ----------
def seleccionar(objetos):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objetos:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objetos[0]


def desplegar(grupo, nombres):
    objs = [bpy.data.objects[n] for n in nombres if n in bpy.data.objects]
    seleccionar(objs)
    if len(objs) > 1:
        bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = o.data.name = grupo
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    nombres_mat = [m.name for m in o.data.materials]
    # Lo que nadie ve no gasta atlas: base de la peana, terreno bajo el pavimento y trasdós de la fachada
    for v in o.data.vertices:
        v.select = False
    for e in o.data.edges:
        e.select = False
    for f in o.data.polygons:
        n, c = f.normal, f.center
        f.select = {
            "fachada": n.y > 0.9 and 0.2 < c.y < 0.6 and f.area > 0.05 and nombres_mat[f.material_index] == "granito",
            "firme": n.z < -0.9,
            "subsuelo": (n.z < -0.9 and c.z < -4.6) or (n.z > 0.9 and c.z > -0.35),
        }.get(grupo, False)
    ocultas = any(f.select for f in o.data.polygons)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_mode(type="FACE")
    if ocultas:
        bpy.ops.mesh.delete(type="FACE")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.mesh.remove_doubles(threshold=0.0002, use_sharp_edge_from_normals=True)
    atlas = o.data.uv_layers.new(name="atlas")
    o.data.uv_layers.active = atlas
    atlas.active_render = True
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0, area_weight=0.0, scale_to_bounds=False)
    bpy.ops.uv.select_all(action="SELECT")
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin_method="FRACTION", margin=2.5 / ARG.salida, shape_method="AABB")
    bpy.ops.object.mode_set(mode="OBJECT")
    aviso(f"{grupo}: {len(o.data.polygons)} caras desplegadas")
    return o


# ---------- 4. Luces de noche ----------
def luces():
    def area(nombre, sitio, mira, color, vatios, w, h):
        l = bpy.data.lights.new(nombre, "AREA")
        l.shape, l.size, l.size_y, l.color, l.energy = "RECTANGLE", w, h, color, vatios
        o = bpy.data.objects.new(nombre, l)
        o.location = lugar(*sitio)
        from mathutils import Vector
        o.rotation_euler = (Vector(lugar(*mira)) - Vector(lugar(*sitio))).to_track_quat("-Z", "Y").to_euler()
        bpy.context.scene.collection.objects.link(o)

    for x in (-1.95, 1.95):
        area("rotulo", (x, 3.12, 0.24), (x, 2.2, 1.6), (1, 0.2, 0.13), 30, 2.2, 0.3)
        area("local", (x, 1.4, 0.02), (x, 0.6, 2), (1, 0.12, 0.08), 34, 2.1, 2.3)
    bombilla = bpy.data.lights.new("farola", "POINT")
    bombilla.color, bombilla.energy, bombilla.shadow_soft_size = (1, 0.46, 0.14), 260, 0.09
    o = bpy.data.objects.new("farola", bombilla)
    o.location = lugar(4.6, 3.5, 2.25)
    bpy.context.scene.collection.objects.link(o)
    tunel = bpy.data.lights.new("tunel", "POINT")
    tunel.color, tunel.energy, tunel.shadow_soft_size = (1, 0.75, 0.45), 40, 0.1
    for x in (-3, 0, 3):
        o = bpy.data.objects.new("tunel", tunel)
        o.location = lugar(x, -1.7, 4.6)
        bpy.context.scene.collection.objects.link(o)


# ---------- 5. Horneado ----------
def leer(im):
    a = np.empty(im.size[0] * im.size[1] * 4, np.float32)
    im.pixels.foreach_get(a)
    return a.reshape(im.size[1], im.size[0], 4)[..., :3]


def reducir(a, k):
    return a if k == 1 else a.reshape(a.shape[0] // k, k, a.shape[1] // k, k, 3).mean((1, 3))


def a_srgb(a):
    a = np.clip(a, 0, 1)
    return np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055)


def guardar(a, nombre, dato, formato):
    """Imagen de 8 bits en disco, ya codificada: Blender no vuelve a tocar el color."""
    ruta = str(SALIDA / f"{nombre}.{formato.lower()}")
    h, w, _ = a.shape
    im = bpy.data.images.new(nombre, w, h)
    im.colorspace_settings.name = "Non-Color"
    im.pixels.foreach_set(np.dstack([a, np.ones((h, w), np.float32)]).astype(np.float32).ravel())
    im.filepath_raw, im.file_format = ruta, formato
    im.save(filepath=ruta, quality=95 if formato == "WEBP" else 50)
    bpy.data.images.remove(im)
    im = bpy.data.images.load(ruta)
    im.colorspace_settings.name = "Non-Color" if dato else "sRGB"
    return im


def hornear(o, grupo, pasadores, divisor):
    mapas = {}
    seleccionar([o])
    ajuste = bpy.context.scene.render.bake
    ajuste.margin, ajuste.margin_type = max(4, ARG.lado // divisor // 256), "EXTEND"
    ajuste.use_selected_to_active = False
    for pase in ("color", "orm", "normal", "noche"):
        # La luz es suave y sale a la mitad: basta con la mitad de lado, y a cambio lleva más muestras
        lado = ARG.lado // divisor // (2 if pase == "noche" else 1)
        bpy.context.scene.cycles.samples = ARG.muestras * (4 if pase == "noche" else 1)
        im = bpy.data.images.new(f"_{grupo}_{pase}", lado, lado, alpha=False, float_buffer=True)
        im.colorspace_settings.name = "Non-Color" if pase in ("orm", "normal") else "Linear Rec.709"
        for f in pasadores:
            f(pase, im)
        t = time.time()
        if pase == "normal":
            bpy.ops.object.bake(type="NORMAL", normal_space="TANGENT", uv_layer="atlas")
        elif pase == "noche":
            bpy.ops.object.bake(type="DIFFUSE", pass_filter={"DIRECT", "INDIRECT", "COLOR"}, uv_layer="atlas")
        else:
            bpy.ops.object.bake(type="EMIT", uv_layer="atlas")
        a = leer(im)
        bpy.data.images.remove(im)
        if pase in ("color", "noche"):
            a = a_srgb(a)
        guardar(a, f"{grupo}_{pase}_{lado}", pase in ("orm", "normal"), "WEBP")
        k = max(1, lado // (ARG.salida // divisor // (2 if pase == "noche" else 1)))
        a = reducir(a, k)
        if pase == "normal":  # al promediar se acorta el vector: se vuelve a normalizar
            v = a * 2 - 1
            largo = np.linalg.norm(v, axis=2, keepdims=True)
            # Caras tapadas: Bevel no encuentra superficie y devuelve cero; se dejan planas
            a = np.where(largo > 0.3, v / np.maximum(largo, 0.3), np.float32([0, 0, 1])) * 0.5 + 0.5
        mapas[pase] = guardar(a, f"{grupo}_{pase}", pase in ("orm", "normal"), "PNG")  # sin pérdida: de aquí sale el KTX2
        aviso(f"{grupo}/{pase}: {lado}px en {time.time() - t:.0f} s")
    return mapas


# ---------- 6. Exportación ----------
def final(grupo, mapas):
    mat = bpy.data.materials.new(grupo)
    mat.use_nodes = True
    N = Nodos(mat)
    tex = {k: N.n("ShaderNodeTexImage", image=im).outputs[0] for k, im in mapas.items()}
    canales = N.n("ShaderNodeSeparateColor", {0: tex["orm"]}).outputs
    b = N.n("ShaderNodeBsdfPrincipled", {
        "Base Color": tex["color"], "Roughness": canales[1], "Metallic": canales[2],
        "Normal": N.n("ShaderNodeNormalMap", {"Color": tex["normal"]}, uv_map="atlas").outputs[0],
        "Emission Color": tex["noche"], "Emission Strength": 1.0,
    })
    N.a.links.new(b.outputs[0], N.n("ShaderNodeOutputMaterial").inputs[0])
    # Convención del exportador de glTF para la oclusión
    arbol = bpy.data.node_groups.get("glTF Material Output")
    if not arbol:
        arbol = bpy.data.node_groups.new("glTF Material Output", "ShaderNodeTree")
        arbol.interface.new_socket("Occlusion", in_out="INPUT", socket_type="NodeSocketFloat")
    N.a.links.new(canales[0], N.n("ShaderNodeGroup", node_tree=arbol).inputs[0])
    return mat


def principal():
    inicio = time.time()
    SALIDA.mkdir(exist_ok=True)
    GLB.parent.mkdir(parents=True, exist_ok=True)
    preparar()
    aviso(f"Importado: {[o.name for o in bpy.data.objects]}")
    luces()
    pasadores = {}
    for o in list(bpy.data.objects):
        if o.type != "MESH":
            continue
        nombre = o.name
        o.data.materials.clear()
        if nombre in MATERIALES:
            mat, pasadores[nombre] = material(nombre)
        else:
            mat = testigo(nombre)
        o.data.materials.append(mat)
    piezas = {g: desplegar(g, n) for g, (n, _) in GRUPOS.items()}
    # Todos los materiales empiezan en su versión física, para que reboten la luz de los demás
    vacia = bpy.data.images.new("_vacia", 4, 4)
    for f in pasadores.values():
        f("noche", vacia)
    mapas = {}
    for g, (nombres, divisor) in GRUPOS.items():
        propios = [pasadores[n] for n in nombres if n in pasadores]
        mapas[g] = hornear(piezas[g], g, propios, divisor)
        for f in propios:
            f("noche", vacia)
    bpy.ops.wm.save_as_mainfile(filepath=str(SALIDA / "exterior.blend"), compress=True)

    for g, o in piezas.items():
        o.data.materials.clear()
        o.data.materials.append(final(g, mapas[g]))
        for f in o.data.polygons:
            f.material_index = 0
        o.data.uv_layers.remove(o.data.uv_layers["metros"])
        while o.data.color_attributes:
            o.data.color_attributes.remove(o.data.color_attributes[0])
    seleccionar(list(piezas.values()))
    bpy.ops.export_scene.gltf(
        filepath=str(GLB), export_format="GLB", use_selection=True, export_yup=True, export_apply=True,
        export_image_format="WEBP", export_image_quality=90, export_draco_mesh_compression_enable=True, export_draco_mesh_compression_level=6,
        export_draco_position_quantization=15, export_draco_normal_quantization=10, export_draco_texcoord_quantization=13,
    )
    caras = sum(len(f.vertices) - 2 for o in piezas.values() for f in o.data.polygons)
    aviso(f"{GLB.name}: {GLB.stat().st_size / 1e6:.1f} MB, {caras} triángulos, {time.time() - inicio:.0f} s en total")
    assert caras < 150_000, "La maqueta supera el presupuesto de triángulos"


principal()
