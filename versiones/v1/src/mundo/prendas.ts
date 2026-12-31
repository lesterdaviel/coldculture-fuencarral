// Prendas procedurales. Cada tipo es una geometría cosida por secciones ("loft") con pliegues.
// Para sustituirlas por GLB reales basta con cambiar `crearPrenda`: el origen está en el cuello.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { malla, textura, texturaLogo } from '../recursos';

export interface Producto {
  id: string; nombre: string; tipo: Tipo; precio: number; estado: string; descripcion: string;
  color: string; tinta: string; grafico: string; lugar: string; url: string;
}
export type Tipo = 'camiseta' | 'hoodie' | 'gorra' | 'puffer';

/** Densidad de malla: 1 para las prendas con ficha, menos para el relleno de los percheros. */
let detalle = 1;

/** Sección elíptica: centro (x,y,z), semiejes ancho/fondo y ángulo del eje en el plano XY. */
type Seccion = [x: number, y: number, z: number, ancho: number, fondo: number, angulo?: number];

function loft(claves: Seccion[], pasosBase: number, pliegue: (ang: number, t: number) => number) {
  const pasos = Math.round(pasosBase * detalle), lados = Math.round(30 * Math.sqrt(detalle));
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const tramos = claves.length - 1;
  for (let i = 0; i <= pasos; i++) {
    const t = i / pasos;
    const k = Math.min(tramos - 1, Math.floor(t * tramos));
    const f = t * tramos - k, s = f * f * (3 - 2 * f);
    const v = [0, 1, 2, 3, 4, 5].map((j) => {
      const a = claves[k][j] ?? 0, b = claves[k + 1][j] ?? 0;
      return a + (b - a) * (j < 3 ? f : s);
    });
    for (let l = 0; l < lados; l++) {
      const ang = (l / lados) * Math.PI * 2;
      const r = pliegue(ang, t);
      // Superelipse: frente plano para el estampado y costados redondos
      const c = Math.sign(Math.cos(ang)) * Math.abs(Math.cos(ang)) ** 0.8;
      const n = Math.sign(Math.sin(ang)) * Math.abs(Math.sin(ang)) ** 0.7;
      const x = v[0] + Math.cos(v[5]) * v[3] * c * r;
      const y = v[1] + Math.sin(v[5]) * v[3] * c * r;
      pos.push(x, y, v[2] + v[4] * n * r);
      uv.push((x + 0.45) / 0.9, (y + 0.85) / 0.9);
      if (i < pasos) {
        const a = i * lados + l, b = i * lados + ((l + 1) % lados);
        idx.push(a, b, a + lados, b, b + lados, a + lados);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const espejo = (s: Seccion[]): Seccion[] => s.map(([x, y, z, a, f, g = 0]) => [-x, y, z, a, f, -g]);

/** Caída de tela: arrugas largas que crecen hacia el bajo. */
const tela = (fuerza: number) => (a: number, t: number) =>
  1 + fuerza * (1 - t * 0.7) * (Math.sin(a * 5 + t * 4) * 0.6 + Math.sin(a * 9 - t * 11) * 0.4);
const acolchado = (canales: number, f: number) => (a: number, t: number) =>
  0.9 + f * Math.abs(Math.sin(t * Math.PI * canales)) ** 0.6 + 0.015 * Math.sin(a * 11 + t * 40);

function geometriaCamiseta() {
  const torso = loft([
    [0, -0.74, 0, 0.275, 0.09], [0, -0.5, 0, 0.265, 0.1], [0, -0.26, 0, 0.262, 0.112],
    [0, -0.12, 0, 0.235, 0.095], [0, -0.055, 0, 0.16, 0.075], [0, -0.01, 0, 0.1, 0.066],
  ], 34, tela(0.05));
  const manga: Seccion[] = [
    [0.17, -0.115, 0, 0.105, 0.075, -0.75], [0.27, -0.19, 0, 0.108, 0.075, -0.75], [0.36, -0.3, 0, 0.112, 0.07, -0.65],
  ];
  const cuello = new THREE.TorusGeometry(0.095, 0.011, 8, 30).rotateX(Math.PI / 2).scale(1, 1, 0.68).translate(0, -0.008, 0);
  return mergeGeometries([torso, loft(manga, 10, tela(0.05)), loft(espejo(manga), 10, tela(0.05)), cuello])!;
}

function geometriaHoodie() {
  const torso = loft([
    [0, -0.72, 0, 0.225, 0.095], [0, -0.665, 0, 0.23, 0.098], [0, -0.63, 0, 0.275, 0.125], [0, -0.42, 0, 0.275, 0.13],
    [0, -0.2, 0, 0.262, 0.125], [0, -0.09, 0, 0.19, 0.1], [0, -0.01, 0, 0.11, 0.085],
  ], 44, tela(0.045));
  const manga: Seccion[] = [
    [0.18, -0.13, 0, 0.1, 0.09, -0.75], [0.3, -0.28, 0, 0.1, 0.085, -0.45], [0.36, -0.48, 0.01, 0.088, 0.078, -0.15],
    [0.375, -0.65, 0.02, 0.078, 0.07, -0.05], [0.377, -0.68, 0.02, 0.052, 0.046, 0], [0.378, -0.75, 0.02, 0.05, 0.044, 0],
  ];
  // Capucha caída sobre la espalda y borde que abraza el cuello
  const capucha = new THREE.SphereGeometry(0.15, 22, 14).scale(0.96, 0.92, 0.5).translate(0, -0.025, -0.085);
  const borde = new THREE.TorusGeometry(0.108, 0.026, 10, 30).rotateX(2.15).scale(1.05, 1, 0.95).translate(0, 0.005, -0.012);
  const bolsillo = new THREE.Shape([
    new THREE.Vector2(-0.17, 0), new THREE.Vector2(0.17, 0), new THREE.Vector2(0.17, 0.07),
    new THREE.Vector2(0.11, 0.18), new THREE.Vector2(-0.11, 0.18), new THREE.Vector2(-0.17, 0.07),
  ]);
  const canguro = new THREE.ExtrudeGeometry(bolsillo, { depth: 0.012, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2 })
    .translate(0, -0.61, 0.122);
  const uv = canguro.attributes.uv, p = canguro.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + 0.45) / 0.9, (p.getY(i) + 0.85) / 0.9);
  return mergeGeometries([torso, loft(manga, 26, tela(0.05)), loft(espejo(manga), 26, tela(0.05)), capucha, borde, canguro]
    .map((g) => (g.index ? g.toNonIndexed() : g)))!;
}

function geometriaPuffer() {
  const torso = loft([
    [0, -0.6, 0, 0.26, 0.13], [0, -0.38, 0, 0.29, 0.165], [0, -0.18, 0, 0.275, 0.155], [0, -0.07, 0, 0.17, 0.12], [0, 0.07, 0, 0.13, 0.11],
  ], 84, acolchado(8, 0.17));
  const manga: Seccion[] = [
    [0.19, -0.13, 0, 0.115, 0.11, -0.75], [0.33, -0.3, 0, 0.115, 0.11, -0.4], [0.385, -0.5, 0.01, 0.1, 0.1, -0.1], [0.39, -0.64, 0.02, 0.07, 0.07, 0],
  ];
  const cremallera = new THREE.BoxGeometry(0.014, 0.6, 0.02).translate(0, -0.29, 0.163);
  return mergeGeometries([torso, loft(manga, 60, acolchado(7, 0.17)), loft(espejo(manga), 60, acolchado(7, 0.17)), cremallera])!;
}

function geometriaGorra() {
  const copa = new THREE.SphereGeometry(0.1, 36, 16, 0, Math.PI * 2, 0, Math.PI / 2).scale(0.93, 1.12, 1.1);
  const boton = new THREE.SphereGeometry(0.011, 10, 8).translate(0, 0.113, 0);
  // Visera: media luna curvada hacia abajo por los lados
  const visera = new THREE.CylinderGeometry(0.1, 0.1, 0.006, 40, 6);
  const p = visera.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    p.setXYZ(i, x * 0.94, p.getY(i) + 0.008 - x * x * 2.4, z > 0 ? 0.03 + z * 1.62 : 0.03 + z * 0.2);
  }
  visera.computeVertexNormals();
  return mergeGeometries([copa, boton, visera])!;
}

const coser = (d: number): Record<Tipo, THREE.BufferGeometry> => {
  detalle = d;
  return { camiseta: geometriaCamiseta(), hoodie: geometriaHoodie(), puffer: geometriaPuffer(), gorra: geometriaGorra() };
};
const GEOMETRIA = coser(1);
export const RELLENO = coser(0.45);

/** Estampado proyectado en plano sobre el pecho (UV de 0,9 × 0,9 m). */
function estampado({ color, tinta, grafico }: Producto) {
  const logo = texturaLogo(tinta).image as HTMLCanvasElement;
  return textura(1024, 1024, (c, w) => {
    c.fillStyle = color; c.fillRect(0, 0, w, w);
    c.strokeStyle = c.fillStyle = tinta;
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
  });
}

export function crearPrenda(p: Producto) {
  const mat = p.tipo === 'puffer'
    ? new THREE.MeshPhysicalMaterial({ color: p.color, roughness: 0.38, clearcoat: 0.35, clearcoatRoughness: 0.35, side: THREE.DoubleSide, fog: false })
    : new THREE.MeshStandardMaterial({ map: estampado(p), roughness: 0.92, side: THREE.DoubleSide, fog: false });
  const o = malla(GEOMETRIA[p.tipo], mat);
  o.name = p.id;
  return o;
}
