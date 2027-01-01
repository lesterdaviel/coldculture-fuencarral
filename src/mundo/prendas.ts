// Colección con ficha: une cada producto con su prenda, su estampado y su bordado. Aquí se modelan también gorras y ropa doblada.
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { aplique, tela, type Tinta } from '../tejidos';
import { METAL, mecer } from './fisica';
import { lienzo, pintarLogo } from '../proceduralTextures';
import { malla } from '../recursos';
import { HERRAJE, SUELTA, lejanas, pesar, type Suelta } from './colgadas';
import { HOJA, pintarBandera } from './grafico';

export interface Producto {
  id: string; nombre: string; tipo: Tipo; categoria: string; precio: number; moneda: string; descripcion: string; url: string;
  /** Lo que mostraba la ficha oficial el día `verificado`. No se consulta en vivo. */
  estado: string; colores: string[]; tallas: string[]; disponibles: string[]; verificado: string;
  /** Imágenes que la marca haya autorizado a mostrar. Hoy, ninguna. */
  referencias: string[];
  /** Puntos que merece la pena mirar: giro en grados, aumento y posición en metros desde el centro. */
  detalles: { nombre: string; giro: number; zoom: number; x: number; y: number }[];
  color: string; tinta: string; grafico: 'bandera' | 'bordado' | 'caucho'; lugar: string;
  /** Otra caída del mismo patrón, para que dos prendas iguales no cuelguen idénticas. */
  corte?: Suelta;
}
export type Tipo = 'camiseta' | 'hoodie' | 'gorra' | 'puffer';

/** Segmentos de las piezas: la versión lejana lleva la cuarta parte. */
let detalle = 1;
const seg = (n: number) => (detalle < 0.2 ? Math.max(4, Math.round(n * 0.25)) : n);

/** Da a una pieza suelta (cuello, bolsillo, cordón) los mismos dos juegos de UV que al resto. */
function pieza(g: THREE.BufferGeometry) {
  const p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2), uv1 = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    uv[i * 2] = p.getX(i) + 0.45; uv[i * 2 + 1] = p.getY(i) + 0.85;
    uv1[i * 2] = p.getX(i) + p.getZ(i) * 0.6; uv1[i * 2 + 1] = p.getY(i) + p.getZ(i) * 0.8;
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  if (!g.attributes.uv1) g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  if (!g.attributes.costura) g.setAttribute('costura', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => (i % 4 === 3 ? 1 : 0)), 4));
  return g;
}
const unir = (...gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)))!;
/** Cada gajo de la copa se corta al hilo: UV propias y, en `costura.y`, lo cerca que queda de la unión con el siguiente. */
function gajos(copa: THREE.BufferGeometry) {
  const g = copa.toNonIndexed(), p = g.attributes.position, n = p.count, uv1 = new Float32Array(n * 2), costura = new Float32Array(n * 4), paso = Math.PI / 3;
  for (let t = 0; t < n; t += 3) {
    let x = 0, z = 0;
    for (let i = t; i < t + 3; i++) { x += p.getX(i); z += p.getZ(i); }
    const centro = (Math.floor(Math.atan2(x, z) / paso) + 0.5) * paso;
    for (let i = t; i < t + 3; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i)); let a = Math.atan2(p.getX(i), p.getZ(i)) - centro;
      a -= Math.round(a / (Math.PI * 2)) * Math.PI * 2;
      uv1.set([r * Math.sin(a), Math.atan2(r, p.getY(i)) * 0.105], i * 2);
      costura.set([0, r < 1e-4 ? 1 : Math.max(0, 1 - ((paso / 2 - Math.abs(a)) * r) / 0.012), 0, 1], i * 4);
    }
  }
  return g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2)).setAttribute('costura', new THREE.BufferAttribute(costura, 4));
}
/** La gorra se apoya en la nuca y en los lados de la visera: por delante, la copa queda 1,8 cm en alto. */
const apoyar = (g: THREE.BufferGeometry) => {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.018 * Math.min(1, Math.max(0, (p.getZ(i) + 0.1) / 0.2)));
  return g;
};
function geometriaGorra() {
  const copa = new THREE.SphereGeometry(0.1, seg(72), seg(28), 0, Math.PI * 2, 0, Math.PI / 2);
  const c = copa.attributes.position;
  for (let i = 0; i < c.count; i++) {
    // Seis paneles: cada costura hunde la copa un milímetro y medio
    const a = Math.atan2(c.getX(i), c.getZ(i)), k = 1 - 0.018 * Math.exp(-((Math.abs(Math.sin(a * 3)) * 9) ** 2));
    // Los paneles van armados: suben casi rectos desde la banda antes de cerrar arriba
    const r = Math.max(1e-4, Math.hypot(c.getX(i), c.getZ(i)) / 0.1), recto = r ** -0.16;
    c.setXYZ(i, c.getX(i) * k * recto, c.getY(i) * k, c.getZ(i) * k * recto);
  }
  apoyar(copa.scale(0.93, 1.12, 1.1)).computeVertexNormals();
  const boton = apoyar(new THREE.SphereGeometry(0.0085, seg(14), seg(10)).scale(1, 0.6, 1).translate(0, 0.113, 0));
  // Visera: media luna arqueada, con los lados 2 cm más bajos que el centro y pespuntes
  const visera = new THREE.CylinderGeometry(0.1, 0.1, 0.006, seg(64), seg(8));
  const p = visera.attributes.position, vueltas = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    vueltas[i * 4] = Math.hypot(x, z) / 0.1; // distancia al centro: por ahí corren los pespuntes
    p.setXYZ(i, x * 0.94, p.getY(i) * 0.8 + 0.0235 - x * x * 2.1 - Math.max(0, z) * 0.06, z > 0 ? 0.03 + z * 1.62 : 0.03 + z * 0.2);
  }
  visera.setAttribute('costura', new THREE.BufferAttribute(vueltas, 4)).computeVertexNormals();
  return unir(pieza(gajos(copa)), pieza(boton), pieza(visera));
}
/** Los seis ojales bordados van en su propio hilo. */
const OJALES = mergeGeometries([0, 1, 2, 3, 4, 5].map((i) => {
    const a = (i + 0.5) * (Math.PI / 3);
    return apoyar(new THREE.TorusGeometry(0.0045, 0.0018, 6, 14).rotateX(-0.75).translate(0, 0.0735, 0.0715).rotateY(a).scale(0.93, 1.12, 1.1));
}))!;

const coserGorra = (d: number) => { detalle = d; return geometriaGorra(); };
export const GORRA = coserGorra(1);

lejanas.set(GORRA, coserGorra(0.12));

/** Dos niveles de detalle para toda la ropa de un grupo: de lejos, cada prenda ocupa unos pocos píxeles. */
export function niveles(grupo: THREE.Object3D) {
  const pares: { o: THREE.Mesh; z0: number; z1: number; cerca: THREE.BufferGeometry; lejos: THREE.BufferGeometry }[] = [];
  const m = new THREE.Matrix4();
  grupo.updateMatrixWorld(true);
  grupo.traverse((x) => {
    const o = x as THREE.Mesh, lejos = lejanas.get(o.geometry);
    if (!lejos) return;
    // De un lote cuenta la prenda más cercana a la cámara, que recorre la tienda a lo largo de z
    let z0 = o.matrixWorld.elements[14], z1 = z0;
    if (o instanceof THREE.InstancedMesh) { z0 = Infinity; z1 = -Infinity; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const z = m.premultiply(o.matrixWorld).elements[14]; z0 = Math.min(z0, z); z1 = Math.max(z1, z); } }
    pares.push({ o, z0, z1, cerca: o.geometry, lejos });
  });
  let ahora: readonly [number, number] = [0, Infinity];
  /** Aligera lo que queda a más de `radio` metros de `z` (-1, todo) y devuelve lo que había. */
  return (z: number, radio: number) => {
    const antes = ahora;
    if (z !== ahora[0] || radio !== ahora[1]) for (const p of pares) p.o.geometry = radio < 0 || p.z1 < z - radio || p.z0 > z + radio ? p.lejos : p.cerca;
    ahora = [z, radio];
    return antes;
  };
}

/* ---------- Estampados y bordados ---------- */

/** Serigrafía de la espalda de la FLAG TEE: 36,7 cm de ancho y a 13 cm del cuello, medido sobre la ficha oficial. */
function estampado(p: Producto): Tinta | undefined {
  if (p.grafico !== 'bandera') return;
  const ancho = matchMedia('(pointer: coarse)').matches ? 1024 : 2048, w = 0.395, h = (w * HOJA.alto) / HOJA.ancho;
  const mapa = lienzo(ancho, (ancho * HOJA.alto) / HOJA.ancho, (c) => pintarBandera(c, 0, 0, ancho, p.tinta));
  mapa.colorSpace = THREE.NoColorSpace; // el shader deshace la alfa antes de pasar a lineal: sin halo oscuro en los cantos
  mapa.premultiplyAlpha = true;
  return { mapa, caja: new THREE.Vector4(3.45 - w / 2, 0.85 - 0.1155 - h, w, h) };
}
/** Un dato, no un color: un solo canal y sin curva sRGB. Ocupa la cuarta parte. */
const unCanal = (t: THREE.CanvasTexture) => Object.assign(t, { format: THREE.RedFormat, colorSpace: THREE.NoColorSpace });

/** Lo que va cosido en cada tipo: con qué se hace, posición, giro y ancho en metros. */
const MARCA: Record<Tipo, { de: keyof typeof aplique; p: [number, number, number]; g: [number, number]; w: number }> = {
  camiseta: { de: 'bordado', p: [0.111, -0.256, 0.1], g: [0, 0], w: 0.122 },
  hoodie: { de: 'bordado', p: [0, -0.235, 0.1], g: [0, 0], w: 0.125 },
  puffer: { de: 'caucho', p: [0.13, -0.2, 0.13], g: [0, 0], w: 0.072 },
  gorra: { de: 'bordado', p: [0, 0.06, 0.1], g: [-0.3, 0], w: 0.118 },
};
/** Dibujo de cada aplique y lo alta que es su hoja respecto al ancho. */
function dibujo(p: Producto): [alto: number, pinta: (c: CanvasRenderingContext2D, w: number, h: number, color?: string) => void] {
  if (p.grafico === 'bandera') return [HOJA.alto / HOJA.ancho, (c, w) => pintarBandera(c, 0, 0, w, p.tinta)];
  if (p.tipo !== 'gorra') return [0.1875, (c, w, h) => pintarLogo(c, w / 2, h / 2, w * 0.94, p.tinta)];
  // Gorra: el nombre en dos líneas que suben, con las rayas de velocidad hacia un lado
  return [0.5, (c, w, h) => {
    c.save(); c.translate(w * 0.5, h * 0.52); c.rotate(-0.13); c.transform(1, 0, -0.22, 1, 0, 0);
    c.fillStyle = p.tinta; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = `italic 900 ${h * 0.42}px "Arial Black", Archivo, Arial, sans-serif`;
    c.fillText('Cold', -w * 0.09, -h * 0.17, w * 0.5); c.fillText('Culture', w * 0.02, h * 0.19, w * 0.74);
    for (const [y, l] of [[-0.25, 0.3], [-0.17, 0.25], [-0.09, 0.2]]) c.fillRect(w * 0.16, h * y, w * l, h * 0.035);
    c.restore();
  }];
}
const enLienzo = (w: number, h: number, pinta: (c: CanvasRenderingContext2D) => void) => {
  const l = document.createElement('canvas'); l.width = w; l.height = h; pinta(l.getContext('2d')!); return l;
};

/** Logotipo cosido o moldeado, proyectado sobre los pliegues reales de la prenda. */
function marcar(o: THREE.Mesh, p: Producto) {
  const { de, p: pos, g, w } = MARCA[p.tipo], [alto, pinta] = dibujo(p), W = 1024, H = Math.round(W * alto);
  const color = enLienzo(W, H, (c) => pinta(c, W, H)), forma = enLienzo(W, H, (c) => { c.drawImage(color, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = '#ffffff'; c.fillRect(0, 0, W, H); });
  const hebras = (c: CanvasRenderingContext2D, paso: number, luz: string, sombra: string) => {
    c.lineWidth = paso * 0.4;
    for (let x = -H; x < W; x += paso) for (const [dx, t] of [[0, sombra], [paso * 0.5, luz]] as const) { c.strokeStyle = t; c.beginPath(); c.moveTo(x + dx, H); c.lineTo(x + dx + H * 0.31, 0); c.stroke(); }
  };
  const map = lienzo(W, H, (c) => {
    // Sombra de contacto: lo que va encima de la tela tiene grueso
    c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 6; c.shadowOffsetY = 2; c.drawImage(color, 0, 0);
    c.shadowColor = 'transparent';
    if (de === 'bordado') { c.globalCompositeOperation = 'source-atop'; hebras(c, 6, 'rgba(255,255,255,.14)', 'rgba(0,0,0,.16)'); }
  });
  const bumpMap = unCanal(lienzo(W, H, (c) => {
    // Lomo redondo: el trazo multiplicado por su propio desenfoque (reducir y ampliar, que funciona en cualquier navegador)
    const chico = enLienzo(W / 8, H / 8, (q) => q.drawImage(forma, 0, 0, W / 8, H / 8));
    c.fillRect(0, 0, W, H);
    c.drawImage(chico, 0, 0, W, H);
    c.globalCompositeOperation = 'multiply';
    c.drawImage(enLienzo(W, H, (q) => { q.fillRect(0, 0, W, H); q.drawImage(forma, 0, 0); }), 0, 0);
    if (de === 'bordado') { c.globalCompositeOperation = 'source-over'; hebras(c, 6, 'rgba(255,255,255,0)', 'rgba(0,0,0,.4)'); }
  }));
  const blando = p.tipo !== 'gorra';
  /** Lo que toca la tela desde delante manda: la marca se apoya donde el pliegue haya quedado. `fondo`: cuánto entra en la tela. */
  const pegar = (mat: THREE.Material, [x, y, z]: [number, number, number], ancho: number, alto: number, fondo: number, soloDelante = false) => {
    const apoyo = new THREE.Raycaster(new THREE.Vector3(x, y, 1), new THREE.Vector3(0, 0, -1)).intersectObject(o, false)[0];
    let geo: THREE.BufferGeometry = new DecalGeometry(o, apoyo?.point ?? new THREE.Vector3(x, y, z), new THREE.Euler(g[0], g[1], 0), new THREE.Vector3(ancho, alto, fondo));
    if (soloDelante) {
      const n = geo.attributes.normal, deja: number[] = [];
      for (let i = 0; i < n.count; i += 3) if (n.getZ(i) + n.getZ(i + 1) + n.getZ(i + 2) > 0) deja.push(i, i + 1, i + 2);
      geo = geo.setIndex(deja).toNonIndexed();
    }
    const d = malla(blando ? pesar(geo, p.tipo as Suelta) : geo, blando ? mecer(mat) : mat);
    d.castShadow = false;
    o.add(d);
  };
  o.updateMatrixWorld();
  pegar(aplique[de]({ map, bumpMap }), pos, w, w * alto, 0.12, true);
  // Etiqueta azul marino cosida por dentro de la nuca: se ve por el hueco del cuello
  if (p.tipo === 'camiseta') pegar(aplique.etiqueta({ map: lienzo(512, 192, (c) => {
    c.fillStyle = '#18213a'; c.fillRect(6, 6, 500, 180); c.fillStyle = 'rgba(255,255,255,.05)'; for (let y = 8; y < 184; y += 5) c.fillRect(6, y, 500, 2);
    pintarLogo(c, 256, 96, 380, '#e9eaee');
  }) }), [0, -0.036, -0.02], 0.06, 0.0225, 0.03, true);
}

/** La geometría sale simulada de Blender con el origen en el cuello; los herrajes van en su propio metal. */
export function crearPrenda(p: Producto) {
  const mat = p.tipo === 'puffer' ? mecer(tela.nailon({ color: p.color, vertexColors: true }))
    : p.tipo === 'gorra' ? tela.lona({ color: p.color })
      : mecer(tela.punto({ color: p.color, vertexColors: true }, estampado(p)));
  const o = malla(p.tipo === 'gorra' ? GORRA : SUELTA[p.corte ?? p.tipo], mat);
  if (p.tipo !== 'gorra') o.add(malla(HERRAJE[p.tipo], p.tipo === 'puffer' ? METAL.cremallera : METAL.herraje));
  else o.add(malla(OJALES, new THREE.MeshStandardMaterial({ color: '#b3171b', roughness: 0.7, fog: false })));
  o.name = p.id;
  if (o.geometry.attributes.position.count) marcar(o, p); // si las prendas no han llegado no hay tela donde marcar nada
  return o;
}
