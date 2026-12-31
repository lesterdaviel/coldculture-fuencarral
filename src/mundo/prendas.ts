// Colección con ficha: une cada producto con su prenda, su estampado y su bordado. Aquí se modelan también gorras y ropa doblada.
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { arrugar, canale, int, tela } from '../materials';
import { azar, lienzo, texturaLogo } from '../proceduralTextures';
import { malla } from '../recursos';
import { HERRAJE, SUELTA, lejanas } from './colgadas';

export interface Producto {
  id: string; nombre: string; tipo: Tipo; precio: number; estado: string; descripcion: string;
  color: string; tinta: string; grafico: string; lugar: string; url: string;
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
  g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2));
  return g;
}
const unir = (...gs: THREE.BufferGeometry[]) => mergeGeometries(gs.map((g) => (g.index ? g.toNonIndexed() : g)))!;
function geometriaGorra() {
  const copa = new THREE.SphereGeometry(0.1, seg(72), seg(28), 0, Math.PI * 2, 0, Math.PI / 2);
  const c = copa.attributes.position;
  for (let i = 0; i < c.count; i++) {
    // Seis paneles: cada costura hunde la copa un milímetro y medio
    const a = Math.atan2(c.getX(i), c.getZ(i)), k = 1 - 0.018 * Math.exp(-((Math.abs(Math.sin(a * 3)) * 9) ** 2));
    c.setXYZ(i, c.getX(i) * k, c.getY(i) * k, c.getZ(i) * k);
  }
  copa.scale(0.93, 1.12, 1.1).computeVertexNormals();
  const boton = new THREE.SphereGeometry(0.011, seg(14), seg(10)).translate(0, 0.113, 0);
  // Visera: media luna curvada hacia abajo por los lados, con pespuntes
  const visera = new THREE.CylinderGeometry(0.1, 0.1, 0.006, seg(64), seg(8));
  const p = visera.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setXYZ(i, x * 0.94, p.getY(i) + 0.008 - x * x * 2.4, z > 0 ? 0.03 + z * 1.62 : 0.03 + z * 0.2);
  }
  visera.computeVertexNormals();
  const ojales = [0, 1, 2, 3, 4, 5].map((i) => {
    const a = (i + 0.5) * (Math.PI / 3);
    return pieza(new THREE.TorusGeometry(0.0045, 0.0016, seg(6), seg(14)).rotateX(-0.75).translate(0, 0.0735, 0.0685).rotateY(a).scale(0.93, 1.12, 1.1));
  });
  return unir(pieza(copa), pieza(boton), pieza(visera), ...ojales);
}

const coserGorra = (d: number) => { detalle = d; return geometriaGorra(); };
export const GORRA = coserGorra(1);

/** Prenda doblada en tres: dos capas con el canto vencido y el cuello encima. */
const doblar = (d: number) => {
  detalle = d;
  const capa = (w: number, h: number, d: number, y: number, z: number, fase: number) => {
    const suelta = new RoundedBoxGeometry(w, h, d, seg(5) === 5 ? 5 : 1, h * 0.48);
    suelta.deleteAttribute('uv').deleteAttribute('normal'); // sin aristas duplicadas, la normal sale suave
    const g = mergeVertices(suelta);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), q = p.getZ(i);
      p.setXYZ(i, x + 0.003 * Math.sin(q * 40 + fase), p.getY(i) + 0.003 * Math.sin(x * 21 + fase) * Math.cos(q * 17) - Math.abs(x) ** 2 * 0.09, q + z);
    }
    g.translate(0, y, 0).computeVertexNormals();
    return pieza(g);
  };
  return unir(capa(0.34, 0.027, 0.27, -0.013, 0, 0), capa(0.334, 0.026, 0.255, 0.012, -0.004, 2), pieza(new THREE.TorusGeometry(0.055, 0.005, seg(8), seg(28)).rotateX(Math.PI / 2).scale(1, 1, 0.62).translate(0, 0.026, -0.065)));
};
export const DOBLADA = doblar(1);

lejanas.set(DOBLADA, doblar(0.12)).set(GORRA, coserGorra(0.12));

/** Dos niveles de detalle para toda la ropa de un grupo: de lejos, cada prenda ocupa unos pocos píxeles. */
export function niveles(grupo: THREE.Object3D) {
  const pares: { o: THREE.Mesh; z: number; cerca: THREE.BufferGeometry; lejos: THREE.BufferGeometry }[] = [];
  const m = new THREE.Matrix4();
  grupo.updateMatrixWorld(true);
  grupo.traverse((x) => {
    const o = x as THREE.Mesh, lejos = lejanas.get(o.geometry);
    if (!lejos) return;
    // De un lote cuenta la prenda más cercana a la puerta: la cámara siempre llega desde +z
    let z = o.matrixWorld.elements[14];
    if (o instanceof THREE.InstancedMesh) { z = -Infinity; for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); z = Math.max(z, m.premultiply(o.matrixWorld).elements[14]); } }
    pares.push({ o, z, cerca: o.geometry, lejos });
  });
  let ahora = -Infinity;
  /** Aligera lo que queda más allá de `z` (Infinity, todo) y devuelve el límite que había. */
  return (z: number) => {
    const antes = ahora;
    if (z !== ahora) for (const p of pares) p.o.geometry = p.z < z ? p.lejos : p.cerca;
    ahora = z;
    return antes;
  };
}

/* ---------- Estampados y bordados ---------- */

/** Serigrafía proyectada en plano sobre el pecho (0,9 × 0,9 m), con tinta cuarteada. */
function estampado({ color, tinta, grafico }: Producto) {
  const logo = texturaLogo(tinta).image as HTMLCanvasElement;
  const capa = document.createElement('canvas');
  capa.width = capa.height = 1024;
  const c = capa.getContext('2d')!, w = 1024;
  c.strokeStyle = c.fillStyle = tinta;
  c.save();
  c.translate(w / 2, w * 0.4);
  const pon = (ancho: number, y: number) => c.drawImage(logo, -ancho / 2, y, ancho, ancho * 0.1875);
  if (grafico === 'cristal') {
    c.lineWidth = 13; c.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      c.save(); c.rotate((i * Math.PI) / 3);
      c.beginPath(); c.moveTo(0, 0); c.lineTo(0, -128);
      for (const [y, l] of [[-50, 34], [-84, 30]]) { c.moveTo(-l, y - l * 0.7); c.lineTo(0, y); c.lineTo(l, y - l * 0.7); }
      c.stroke(); c.restore();
    }
    pon(300, 150);
  } else if (grafico === 'altavoz') {
    for (const [r, g] of [[165, 16], [132, 5], [108, 5], [84, 5]]) { c.lineWidth = g; c.beginPath(); c.arc(0, 30, r, 0, 7); c.stroke(); }
    c.beginPath(); c.arc(0, 30, 48, 0, 7); c.fill();
  } else if (grafico === 'arcos') {
    for (const x of [-78, 78]) {
      c.beginPath(); c.moveTo(x - 62, 82); c.lineTo(x - 62, -52); c.quadraticCurveTo(x, -98, x + 62, -52); c.lineTo(x + 62, 82); c.fill();
    }
    pon(290, 100);
  } else if (grafico === 'logo') pon(400, -20);
  c.restore();
  // Poros por los que asoma la tela
  const r = azar(grafico.length * 31);
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(0,0,0,${r() * 0.6})`; c.fillRect(r() * w, r() * w, 1 + r() * 1.6, 1 + r() * 1.6); }
  const t = lienzo(1024, 1024, (d) => { d.fillStyle = color; d.fillRect(0, 0, w, w); d.drawImage(capa, 0, 0); });
  t.repeat.set(1 / 0.9, 1 / 0.9);
  return t;
}


/** Dónde va el logotipo bordado de cada tipo: posición, giro y ancho en metros. */
const BORDADO: Record<Tipo, { p: [number, number, number]; g: [number, number]; w: number }> = {
  camiseta: { p: [0.17, -0.68, 0.06], g: [0, 0], w: 0.075 },
  hoodie: { p: [0.318, -0.42, 0.1], g: [0, 0], w: 0.07 },
  puffer: { p: [0.13, -0.225, 0.13], g: [0, 0], w: 0.1 },
  gorra: { p: [0, 0.052, 0.1], g: [-0.35, 0], w: 0.1 },
};

/** Logotipo a punto de satén, proyectado sobre los pliegues reales de la prenda. */
function bordar(o: THREE.Mesh, p: Producto) {
  const { p: pos, g, w } = BORDADO[p.tipo];
  const hilo = lienzo(1024, 192, (c, a, b) => {
    c.drawImage(texturaLogo(p.tinta).image as HTMLCanvasElement, 0, 0);
    c.globalCompositeOperation = 'source-atop';
    c.lineWidth = 2;
    for (let x = -b; x < a; x += 7) { c.strokeStyle = 'rgba(0,0,0,.34)'; c.beginPath(); c.moveTo(x, b); c.lineTo(x + 60, 0); c.stroke(); c.strokeStyle = 'rgba(255,255,255,.3)'; c.beginPath(); c.moveTo(x + 3, b); c.lineTo(x + 63, 0); c.stroke(); }
  });
  o.updateMatrixWorld();
  // La tela manda: el hilo se apoya donde el pliegue haya quedado
  const apoyo = new THREE.Raycaster(new THREE.Vector3(pos[0], pos[1], 1), new THREE.Vector3(0, 0, -1)).intersectObject(o, false)[0];
  const geo = new DecalGeometry(o, apoyo?.point ?? new THREE.Vector3(...pos), new THREE.Euler(g[0], g[1], 0), new THREE.Vector3(w, w * 0.1875, p.tipo === 'puffer' ? 0.1 : 0.05));
  const d = malla(geo, new THREE.MeshStandardMaterial({
    map: hilo, bumpMap: hilo, bumpScale: 2, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.5, fog: false,
  }));
  d.castShadow = false;
  o.add(d);
}

/** La geometría sale simulada de Blender con el origen en el cuello; los herrajes van en su propio metal. */
export function crearPrenda(p: Producto) {
  const mat = p.tipo === 'puffer' ? tela.nailon({ color: p.color, vertexColors: true, roughness: 0.7, clearcoat: 0.65, clearcoatRoughness: 0.24 })
    : p.tipo === 'gorra' ? tela.lona({ color: p.color })
      : tela.punto({ map: estampado(p), vertexColors: true, sheen: 0.2 });
  if (p.tipo === 'puffer') { const base = mat.onBeforeCompile; mat.onBeforeCompile = (s, r) => { base(s, r); arrugar(s, 0.36); }; mat.customProgramCacheKey = () => 'plumas'; }
  if (p.tipo === 'camiseta' || p.tipo === 'hoodie') canale(mat);
  const o = malla(p.tipo === 'gorra' ? GORRA : SUELTA[p.tipo], mat);
  if (p.tipo !== 'gorra') o.add(malla(HERRAJE[p.tipo], int.cromo));
  o.name = p.id;
  bordar(o, p);
  return o;
}
