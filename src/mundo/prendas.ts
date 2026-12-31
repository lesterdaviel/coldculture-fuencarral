// Prendas procedurales. Cada tipo es una geometría cosida por secciones ("loft") con pliegues.
// Para sustituirlas por GLB reales basta con cambiar `crearPrenda`: el origen está en el cuello.
// UV 0 = proyección frontal en metros para el estampado; UV 1 = metros sobre la tela para el tejido.
import * as THREE from 'three';
import { DecalGeometry } from 'three/addons/geometries/DecalGeometry.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { arrugar, tela } from '../materials';
import { azar, lienzo, texturaLogo } from '../proceduralTextures';
import { malla } from '../recursos';
import { COLGADA, COLGADA_LEJOS, type Corte3D } from './colgadas';

export interface Producto {
  id: string; nombre: string; tipo: Tipo; precio: number; estado: string; descripcion: string;
  color: string; tinta: string; grafico: string; lugar: string; url: string;
}
const PI2 = Math.PI / 2;
export type Tipo = 'camiseta' | 'hoodie' | 'gorra' | 'puffer';

/** Densidad de malla: 1 para las prendas con ficha, 0,3 para el relleno de los percheros y 0,12 para verlas desde la calle. */
let detalle = 1;
/** Segmentos de las piezas sueltas: solo se recortan en la versión lejana. */
const seg = (n: number) => (detalle < 0.2 ? Math.max(4, Math.round(n * 0.25)) : n);

/** Sección elíptica: centro (x,y,z), semiejes ancho/fondo y caída de la manga: el ancho queda perpendicular a ella. */
type Seccion = [x: number, y: number, z: number, ancho: number, fondo: number, angulo?: number];
type Pliegue = (ang: number, t: number) => number;

function loft(claves: Seccion[], pasosBase: number, pliegue: Pliegue) {
  const pasos = Math.max(claves.length - 1, Math.round(pasosBase * detalle)), lados = detalle === 1 ? 88 : detalle < 0.2 ? 12 : 26;
  const pos: number[] = [], uv: number[] = [], uv1: number[] = [], idx: number[] = [];
  const tramos = claves.length - 1, ancho = lados + 1;
  const sube = claves[tramos][1] > claves[0][1]; // el torso se cose hacia arriba y la manga hacia abajo
  let largo = 0, previo: number[] | null = null;
  for (let i = 0; i <= pasos; i++) {
    const t = i / pasos;
    const k = Math.min(tramos - 1, Math.floor(t * tramos));
    const f = t * tramos - k, s = f * f * (3 - 2 * f);
    const v = [0, 1, 2, 3, 4, 5].map((j) => {
      const a = claves[k][j] ?? 0, b = claves[k + 1][j] ?? 0;
      return a + (b - a) * (j < 3 ? f : s);
    });
    if (previo) largo += Math.hypot(v[0] - previo[0], v[1] - previo[1], v[2] - previo[2]);
    previo = v;
    for (let l = 0; l <= lados; l++) {
      const ang = ((l % lados) / lados) * Math.PI * 2;
      const r = pliegue(ang, t);
      // Superelipse: frente plano para el estampado y costados redondos
      const c = Math.sign(Math.cos(ang)) * Math.abs(Math.cos(ang)) ** 0.8;
      const n = Math.sign(Math.sin(ang)) * Math.abs(Math.sin(ang)) ** 0.7;
      const x = v[0] + Math.cos(v[5]) * v[3] * c * r;
      const y = v[1] - Math.sin(v[5]) * v[3] * c * r;
      pos.push(x, y, v[2] + v[4] * n * r);
      uv.push(x + 0.45, y + 0.85);
      uv1.push((l / lados) * 1.1, largo);
      if (i < pasos && l < lados) {
        const a = i * ancho + l;
        const b = a + ancho;
        if (sube) idx.push(a, b, a + 1, a + 1, b, b + 1);
        else idx.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('uv1', new THREE.Float32BufferAttribute(uv1, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // La costura lateral duplica vértices: se iguala la normal para que no se marque una arista
  const nor = g.attributes.normal, m = new THREE.Vector3(), q = new THREE.Vector3();
  for (let i = 0; i <= pasos; i++) {
    const a = i * ancho, b = a + lados;
    m.fromBufferAttribute(nor, a).add(q.fromBufferAttribute(nor, b)).normalize();
    nor.setXYZ(a, m.x, m.y, m.z); nor.setXYZ(b, m.x, m.y, m.z);
  }
  return g;
}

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
const espejo = (s: Seccion[]): Seccion[] => s.map(([x, y, z, a, f, g = 0]) => [-x, y, z, a, f, -g]);

/** Caída de tela: ondas largas hacia el bajo y arrugas de tensión en diagonal desde los hombros. */
const caida = (fuerza: number): Pliegue => (a, t) => {
  const onda = Math.sin(a * 5 + t * 4 + Math.sin(t * 6) * 1.2) * 0.55 + Math.sin(a * 9 - t * 11) * 0.3;
  const arruga = (1 - 2 * Math.abs(Math.sin(a * 2.5 - t * 8 + Math.sin(a * 3) * 0.7)) ** 0.6) * 0.45 + Math.sin(a * 17 + t * 31) * 0.1;
  return 1 + fuerza * (1 - t * 0.6) * (onda + arruga);
};
/** Plumón: canales hinchados, con fruncido junto a cada costura. */
const acolchado = (canales: number, f: number): Pliegue => (a, t) => {
  const c = Math.abs(Math.sin(t * Math.PI * canales));
  return 0.88 + f * c ** 0.5 + 0.03 * (1 - c) * Math.sin(a * 22 + Math.floor(t * canales) * 2.1) + 0.014 * Math.sin(a * 7 + t * 40);
};

function geometriaCamiseta() {
  // Las dos primeras secciones doblan el bajo hacia dentro: se ve el grueso de la tela
  const torso = loft([
    [0, -0.7, 0, 0.262, 0.078], [0, -0.745, 0, 0.272, 0.087], [0, -0.735, 0, 0.277, 0.092], [0, -0.5, 0, 0.265, 0.1], [0, -0.26, 0, 0.262, 0.112],
    [0, -0.12, 0, 0.25, 0.1], [0, -0.065, 0, 0.205, 0.084], [0, -0.025, 0, 0.13, 0.074], [0, -0.004, 0, 0.098, 0.066],
  ], 76, caida(0.055));
  const manga: Seccion[] = [
    [0.13, -0.12, 0, 0.07, 0.07, -0.75], [0.215, -0.165, 0, 0.1, 0.078, -0.75], [0.29, -0.225, 0, 0.108, 0.075, -0.7], [0.36, -0.3, 0, 0.112, 0.07, -0.65], [0.365, -0.306, 0, 0.108, 0.066, -0.65], [0.335, -0.27, 0, 0.1, 0.058, -0.65],
  ];
  const cuello = pieza(new THREE.TorusGeometry(0.095, 0.011, seg(12), seg(48)).rotateX(Math.PI / 2).scale(1, 1.2, 0.68).translate(0, -0.008, 0));
  return unir(torso, loft(manga, 30, caida(0.05)), loft(espejo(manga), 30, caida(0.05)), cuello);
}

function geometriaHoodie() {
  const torso = loft([
    [0, -0.68, 0, 0.21, 0.084], [0, -0.725, 0, 0.223, 0.092], [0, -0.665, 0, 0.23, 0.098], [0, -0.63, 0, 0.278, 0.128], [0, -0.42, 0, 0.275, 0.13],
    [0, -0.2, 0, 0.262, 0.125], [0, -0.09, 0, 0.19, 0.1], [0, -0.01, 0, 0.11, 0.085],
  ], 84, caida(0.05));
  const manga: Seccion[] = [
    [0.13, -0.13, 0, 0.07, 0.08, -0.75], [0.21, -0.18, 0, 0.1, 0.09, -0.75], [0.3, -0.29, 0, 0.1, 0.085, -0.45], [0.36, -0.48, 0.01, 0.088, 0.078, -0.15],
    [0.375, -0.65, 0.02, 0.082, 0.074, -0.05], [0.377, -0.68, 0.02, 0.052, 0.046, 0], [0.378, -0.75, 0.02, 0.05, 0.044, 0], [0.378, -0.72, 0.02, 0.042, 0.037, 0],
  ];
  // Capucha con volumen: bolsa caída a la espalda y doble borde que abraza el cuello
  const bolsa = new THREE.SphereGeometry(0.155, seg(40), seg(26)).scale(0.98, 0.94, 0.56).translate(0, -0.03, -0.09);
  const pb = bolsa.attributes.position;
  for (let i = 0; i < pb.count; i++) {
    const x = pb.getX(i), y = pb.getY(i), z = pb.getZ(i), k = 1 + 0.035 * Math.sin(x * 34 + y * 22) + 0.03 * Math.sin(y * 58 - Math.abs(x) * 30);
    pb.setXYZ(i, x * k, y * k, -0.09 + (z + 0.09) * k);
  }
  bolsa.computeVertexNormals();
  const borde = (r: number, g: number, y: number) => pieza(new THREE.TorusGeometry(r, g, seg(14), seg(48)).rotateX(2.15).scale(1.05, 1, 0.95).translate(0, y, -0.012));
  const forma = new THREE.Shape([
    new THREE.Vector2(-0.17, 0), new THREE.Vector2(0.17, 0), new THREE.Vector2(0.17, 0.07),
    new THREE.Vector2(0.11, 0.18), new THREE.Vector2(-0.11, 0.18), new THREE.Vector2(-0.17, 0.07),
  ]);
  const canguro = pieza(new THREE.ExtrudeGeometry(forma, { depth: 0.012, bevelSize: 0.007, bevelThickness: 0.007, bevelSegments: 3 }).translate(0, -0.61, 0.122));
  const cordon = (s: number) => pieza(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
    [0.045, -0.02, 0.085], [0.05, -0.07, 0.118], [0.052, -0.15, 0.134], [0.047, -0.24, 0.138], [0.05, -0.285, 0.138],
  ].map(([x, y, z]) => new THREE.Vector3(x * s, y, z))), seg(20), 0.0038, seg(7)));
  return unir(torso, loft(manga, 60, caida(0.06)), loft(espejo(manga), 60, caida(0.06)), pieza(bolsa), borde(0.108, 0.026, 0.005), borde(0.122, 0.022, -0.02), canguro, cordon(1), cordon(-1));
}

function geometriaPuffer() {
  const claves: Seccion[] = [
    [0, -0.6, 0, 0.255, 0.125], [0, -0.38, 0, 0.29, 0.165], [0, -0.18, 0, 0.275, 0.155], [0, -0.07, 0, 0.17, 0.12], [0, 0.07, 0, 0.13, 0.11],
  ];
  const plumas = acolchado(8, 0.21), torso = loft(claves, 150, plumas);
  /** Pega una tira vertical al frente siguiendo los canales, sin hundirse en las costuras. */
  const seguir = (g: THREE.BufferGeometry) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), k = Math.min(claves.length - 2, Math.max(0, claves.filter((c) => y >= c[1]).length - 1));
      const u = (y - claves[k][1]) / (claves[k + 1][1] - claves[k][1]), s = u * u * (3 - 2 * u);
      const fondo = claves[k][4] + (claves[k + 1][4] - claves[k][4]) * s;
      p.setZ(i, p.getZ(i) + fondo * Math.max(1.09, plumas(PI2, (k + u) / (claves.length - 1))));
    }
    g.computeVertexNormals();
    return pieza(g);
  };
  const manga: Seccion[] = [
    [0.13, -0.14, 0, 0.07, 0.09, -0.75], [0.22, -0.19, 0, 0.112, 0.11, -0.75], [0.33, -0.31, 0, 0.115, 0.11, -0.4], [0.385, -0.5, 0.01, 0.1, 0.1, -0.1], [0.39, -0.64, 0.02, 0.07, 0.07, 0],
  ];
  const tapeta = seguir(new THREE.BoxGeometry(0.046, 0.655, 0.014, 1, seg(80), 1).translate(0, -0.268, 0));
  const cremallera = seguir(new THREE.BoxGeometry(0.009, 0.65, 0.01, 1, seg(80), 1).translate(0, -0.268, 0.006));
  return unir(torso, loft(manga, 112, acolchado(8, 0.21)), loft(espejo(manga), 112, acolchado(8, 0.21)), tapeta, cremallera);
}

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

const coser = (d: number): Record<Tipo, THREE.BufferGeometry> => {
  detalle = d;
  return { camiseta: geometriaCamiseta(), hoodie: geometriaHoodie(), puffer: geometriaPuffer(), gorra: geometriaGorra() };
};
/** El plumífero con ficha cuelga de canto en el fondo: usa el corte a tamaño real de la ropa colgada. */
const GEOMETRIA = { ...coser(1), puffer: COLGADA.puffer };
export const RELLENO = coser(0.3);
const LEJANA = coser(0.12);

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

/** Gancho y hombros de percha; el gancho abraza una barra que corre por el eje z. */
const doblarPercha = (d: number) => {
  detalle = d;
  const pts = [new THREE.Vector3(0, -0.03, 0), new THREE.Vector3(0, 0.06, 0)];
  for (let i = 0; i <= 12; i++) { const a = -PI2 + (i / 12) * 4.1; pts.push(new THREE.Vector3(Math.cos(a) * 0.024, 0.123 + Math.sin(a) * 0.024, 0)); }
  const hombros = new THREE.CatmullRomCurve3([[-0.19, -0.095, 0], [-0.08, -0.045, 0], [0, -0.022, 0], [0.08, -0.045, 0], [0.19, -0.095, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  return unir(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), seg(36), 0.0028, seg(7)), new THREE.TubeGeometry(hombros, seg(24), 0.006, seg(8)));
};
export const PERCHA = doblarPercha(1);

const lejanas = new Map<THREE.BufferGeometry, THREE.BufferGeometry>([[DOBLADA, doblar(0.12)], [PERCHA, doblarPercha(0.12)]]);
for (const t of Object.keys(LEJANA) as Tipo[]) lejanas.set(GEOMETRIA[t], LEJANA[t]).set(RELLENO[t], LEJANA[t]);
for (const t of Object.keys(COLGADA) as Corte3D[]) lejanas.set(COLGADA[t], COLGADA_LEJOS[t]);

/** Dos niveles de detalle para toda la ropa de un grupo: de lejos, cada prenda ocupa unos pocos píxeles. */
export function niveles(grupo: THREE.Object3D) {
  const pares: { o: THREE.Mesh; cerca: THREE.BufferGeometry; lejos: THREE.BufferGeometry }[] = [];
  grupo.traverse((x) => {
    const o = x as THREE.Mesh, lejos = lejanas.get(o.geometry);
    if (lejos) pares.push({ o, cerca: o.geometry, lejos });
  });
  let ahora = false;
  /** Cambia de nivel y devuelve el que había. */
  return (lejos: boolean) => {
    const antes = ahora;
    if (lejos !== ahora) for (const p of pares) p.o.geometry = lejos ? p.lejos : p.cerca;
    ahora = lejos;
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
  camiseta: { p: [0.17, -0.68, 0.1], g: [0, 0], w: 0.075 },
  hoodie: { p: [0.36, -0.42, 0.1], g: [0, 0], w: 0.07 },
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
  const geo = new DecalGeometry(o, new THREE.Vector3(...pos), new THREE.Euler(g[0], g[1], 0), new THREE.Vector3(w, w * 0.1875, 0.09));
  const d = malla(geo, new THREE.MeshStandardMaterial({
    map: hilo, bumpMap: hilo, bumpScale: 2, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, roughness: 0.5, fog: false,
  }));
  d.castShadow = false;
  o.add(d);
}

export function crearPrenda(p: Producto) {
  const mat = p.tipo === 'puffer' ? tela.nailon({ color: p.color, vertexColors: true, roughness: 0.7, clearcoat: 0.65, clearcoatRoughness: 0.24 })
    : p.tipo === 'gorra' ? tela.lona({ color: p.color })
      : tela.punto({ map: estampado(p) });
  if (p.tipo === 'puffer') { const base = mat.onBeforeCompile; mat.onBeforeCompile = (s, r) => { base(s, r); arrugar(s, 0.36); }; mat.customProgramCacheKey = () => 'plumas'; }
  const o = malla(GEOMETRIA[p.tipo], mat);
  o.name = p.id;
  bordar(o, p);
  return o;
}
