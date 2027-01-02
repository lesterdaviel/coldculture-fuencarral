// Ropa colgada: posturas simuladas en Blender (blender/prendas.py) y las perchas que las sostienen.
// Origen en el cuello; +x y -x son los dos hombros, +z el frente y la barra pasa 12,3 cm por encima.
// UV 0 = patrón en metros para el estampado; UV 1 = metros sobre la tela para el tejido. Color de vértice = oclusión e hilo.
import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { respirar } from '../compilar';
import { CANALE } from '../tejidos';

const SUELTAS = ['camiseta', 'camisetaC', 'hoodie', 'puffer'] as const;
const EN_BARRA = ['camisetaB', 'hoodieB', 'hoodieC', 'sudadera', 'pufferB', 'vaquero', 'vaqueroB'] as const;
export type Suelta = typeof SUELTAS[number];
export type EnBarra = typeof EN_BARRA[number] | 'jersey';
const nada = () => new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([], 3));
const vacias = <T extends string>(l: readonly T[]) => Object.fromEntries(l.map((k) => [k, nada()])) as Record<T, THREE.BufferGeometry>;

/** Prendas con ficha, a malla completa. */
export const SUELTA = vacias(SUELTAS);
/** Versión de percha: se simuló apretada entre dos vecinas y no pasa de `GROSOR` a cada lado. */
export const COLGADA = vacias<EnBarra>([...EN_BARRA, 'jersey']);
export const GROSOR = Object.fromEntries([...EN_BARRA, 'jersey'].map((k) => [k, 0.05])) as Record<EnBarra, number>;
/** Cremalleras, ojales, botones y remaches de cada corte. */
export const HERRAJE = vacias<Suelta | EnBarra>([...SUELTAS, ...EN_BARRA, 'jersey']);
/**
 * Cómo se mueve cada corte. `aire`: metros que oscila el bajo sin que nadie lo toque. `pendulo` y `freno`: la percha. `tela`, `roce` y `radio`:
 * la huella del cursor. Frecuencias en rad/s, amortiguación de 0 a 1 y masa en kilos.
 */
export interface Fibra { masa: number; aire: number; suelto: number; pendulo: number; freno: number; tela: number; roce: number; radio: number }
const CAMISETA: Fibra = { masa: 0.25, aire: 0.0105, suelto: 1, pendulo: 4.5, freno: 0.16, tela: 10, roce: 0.4, radio: 0.11 };
const FELPA: Fibra = { masa: 0.7, aire: 0.0044, suelto: 0.3, pendulo: 4.4, freno: 0.2, tela: 9, roce: 0.5, radio: 0.14 };
const PLUMAS: Fibra = { masa: 0.6, aire: 0.0032, suelto: 0, pendulo: 4.4, freno: 0.24, tela: 13, roce: 0.45, radio: 0.24 };
const VAQUERO: Fibra = { masa: 0.85, aire: 0.0024, suelto: 0.5, pendulo: 3.8, freno: 0.32, tela: 8, roce: 0.75, radio: 0.17 };
export const FIBRA: Record<Suelta | EnBarra, Fibra> = {
  camiseta: CAMISETA, camisetaC: CAMISETA, camisetaB: CAMISETA, hoodie: FELPA, hoodieB: FELPA, hoodieC: FELPA, sudadera: FELPA, jersey: FELPA, puffer: PLUMAS, pufferB: PLUMAS, vaquero: VAQUERO, vaqueroB: VAQUERO,
};

const tramo = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Vértices que se preparan antes de mirar si toca devolver el hilo. */
const TANDA = 512;
/**
 * Máscaras de movimiento por vértice: bajo, manga, borde suelto y amplitud de la tela. Salen solo de la posición, así que lo que va cosido
 * encima (cremallera, remaches, bordado) recibe exactamente el mismo movimiento que la tela que pisa.
 */
export function pesar(g: THREE.BufferGeometry, k: Suelta | EnBarra) {
  const p = g.attributes.position, peso = new Uint8Array(p.count * 4), pantalon = k.startsWith('vaquero'), corta = k.startsWith('camiseta'), { aire, suelto } = FIBRA[k];
  const [y0, largo] = pantalon ? [0.05, 1.08] : [0.1, corta ? 0.65 : 0.68];
  for (let i = 0; i < p.count; i++) {
    const y = -p.getY(i), x = Math.abs(p.getX(i));
    const bajo = Math.min(1, Math.max(0, (y - y0) / (largo - y0)) ** 1.6), manga = pantalon ? 0 : tramo(0.27, 0.39, x) * (corta ? tramo(0.1, 0.3, y) : tramo(0.12, 0.6, y));
    const borde = suelto * Math.max(tramo(largo - 0.16, largo, y), corta ? 0.6 * tramo(0.33, 0.42, x) * tramo(0.12, 0.28, y) : 0);
    peso[i * 4] = bajo * 255; peso[i * 4 + 1] = manga * 255; peso[i * 4 + 2] = borde * 255; peso[i * 4 + 3] = (aire / 0.02) * 255;
  }
  return g.setAttribute('peso', new THREE.BufferAttribute(peso, 4, true));
}

/** Camiseta doblada, para pilas y baldas. */
export const DOBLADA = nada();
/** De cada geometría, la que la sustituye de lejos. */
export const lejanas = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();

/** Cercanía (0–1) de cada vértice a un pespunte: ahí la tela roza y se gasta. Se busca en una rejilla de celdas del tamaño del alcance. */
async function roce(p: THREE.BufferAttribute, hilo: (i: number) => boolean, alcance = 0.018) {
  const celdas = new Map<number, number[]>(), k = (v: number) => Math.floor(v / alcance) + 128, cerca = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) if (hilo(i)) {
    const c = (k(p.getX(i)) << 16) | (k(p.getY(i)) << 8) | k(p.getZ(i)), l = celdas.get(c);
    if (l) l.push(i); else celdas.set(c, [i]);
  }
  for (let i = 0; i < p.count; i++) {
    if (!(i % TANDA)) await respirar();
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i); let d = alcance * alcance;
    for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++)
      for (const j of celdas.get(((k(x) + a) << 16) | ((k(y) + b) << 8) | (k(z) + c)) ?? []) d = Math.min(d, (p.getX(j) - x) ** 2 + (p.getY(j) - y) ** 2 + (p.getZ(j) - z) ** 2);
    cerca[i] = 1 - Math.sqrt(d) / alcance;
  }
  return cerca;
}

/**
 * Reparte el color exportado (oclusión, hilo, —, canalé) entre lo que lee cada tejido: la oclusión oscurece el color de vértice y
 * `costura` lleva hilo, cercanía a la costura, hueco y, a cero, los cordones. `escala` agranda el punto.
 */
async function vestir(g: THREE.BufferGeometry, denim: boolean, escala = 1) {
  const p = g.attributes.position as THREE.BufferAttribute, uv = g.attributes.uv, uv1 = g.attributes.uv1, c = g.attributes.color, n = uv.count;
  const color = new Float32Array(n * 3), u0 = new Float32Array(n * 2), u1 = new Float32Array(n * 2), costura = new Uint8Array(n * 4);
  const cerca = denim ? await roce(p, (i) => c.getY(i) > 0.5) : null;
  for (let i = 0; i < n; i++) {
    if (!(i % TANDA)) await respirar();
    const rib = c.getW(i) > 0.5, e = rib && escala < 1 ? 0.42 : escala;
    color.fill(0.2 + 0.8 * c.getX(i), i * 3, i * 3 + 3);
    u0[i * 2] = uv.getX(i); u0[i * 2 + 1] = 1 - uv.getY(i);
    u1[i * 2] = uv1.getX(i) * e; u1[i * 2 + 1] = (1 - uv1.getY(i)) * e + (rib ? CANALE : 0);
    const cordon = Math.abs(u0[i * 2] - 3.45) < 0.002 && Math.abs(u0[i * 2 + 1] - 0.1) < 0.002;
    costura[i * 4] = c.getY(i) * 255; costura[i * 4 + 1] = cerca ? cerca[i] * 255 : 0; costura[i * 4 + 2] = (1 - c.getX(i)) * 255; costura[i * 4 + 3] = cordon ? 0 : 255;
  }
  return new THREE.BufferGeometry().setIndex(g.index).setAttribute('position', p).setAttribute('normal', g.attributes.normal)
    .setAttribute('uv', new THREE.BufferAttribute(u0, 2)).setAttribute('uv1', new THREE.BufferAttribute(u1, 2)).setAttribute('color', new THREE.BufferAttribute(color, 3))
    .setAttribute('costura', new THREE.BufferAttribute(costura, 4, true));
}

/** Trae las prendas. Si el fichero no llega, la tienda abre con las perchas vacías. */
export async function bajarRopa(progreso?: (k: number) => void) {
  const draco = new DRACOLoader();
  try {
    return (await new GLTFLoader().setDRACOLoader(draco).loadAsync(`${import.meta.env.BASE_URL}modelos/prendas.glb`, (e) => { if (e.total) progreso?.(Math.min(1, e.loaded / e.total)); })).scene;
  } catch (e) {
    console.warn('Sin prendas: no se ha podido cargar prendas.glb.', e);
    return null;
  } finally {
    draco.dispose();
  }
}

/** Los mismos atributos y ningún triángulo: una geometría vacía de otra forma pediría su propio shader para no dibujar nada. */
const hueca = (g: THREE.BufferGeometry) => { const s = new THREE.BufferGeometry().setIndex([]); for (const [k, a] of Object.entries(g.attributes)) s.setAttribute(k, a); return s; };

/** Viste cada corte y rellena las tablas de geometrías, prenda a prenda. */
export async function prepararRopa(scene: THREE.Group) {
  const de = (n: string) => (scene.getObjectByName(n) as THREE.Mesh).geometry;
  const metal = (k: Suelta | EnBarra, de_: string = k) => { if (scene.getObjectByName(`${de_}_m`)) lejanas.set(HERRAJE[k] = pesar(de(`${de_}_m`), k), hueca(HERRAJE[k])); };
  for (const k of SUELTAS) { lejanas.set(SUELTA[k] = pesar(await vestir(de(`${k}_0`), false), k), pesar(await vestir(de(`${k}_2`), false), k)); metal(k); }
  const barra = async (k: EnBarra, origen: string, escala = 1) => {
    const denim = k.startsWith('vaquero'), g = COLGADA[k] = pesar(await vestir(de(`${origen}_1`), denim, escala), k), { min, max } = (g.computeBoundingBox(), g.boundingBox!);
    GROSOR[k] = Math.max(-min.z, max.z);
    lejanas.set(g, pesar(await vestir(de(`${origen}_2`), denim, escala), k));
    metal(k, origen);
  };
  for (const k of EN_BARRA) await barra(k, k);
  const lejos = await vestir(de('doblada_2'), false);
  DOBLADA.copy(await vestir(de('doblada_1'), false));
  lejanas.set(DOBLADA, lejos);
  await barra('jersey', 'sudadera', 0.16); // el mismo corte en punto grueso
}

/** Percha negra de hombros anchos y, aparte, su gancho de metal, que abraza una barra a 12,3 cm del cuello. */
const v3 = (l: number[][]) => l.map(([x, y, z]) => new THREE.Vector3(x, y, z));
export const HOMBROS = mergeGeometries([
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v3([[-0.205, -0.087, 0], [-0.15, -0.057, 0], [-0.05, -0.013, 0], [0, 0.004, 0], [0.05, -0.013, 0], [0.15, -0.057, 0], [0.205, -0.087, 0]])), 28, 0.0085, 8),
  new THREE.CylinderGeometry(0.009, 0.014, 0.03, 10).translate(0, 0.024, 0),
])!;
const aro = Array.from({ length: 13 }, (_, i) => { const a = -Math.PI / 2 + (i / 12) * 4.2; return [Math.cos(a) * 0.022, 0.123 + Math.sin(a) * 0.022, 0]; });
export const GANCHO = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v3([[0, 0.005, 0], [0, 0.07, 0], ...aro])), 34, 0.0027, 8);
/** Percha de pinzas para los pantalones: varilla y dos mordazas. */
export const PINZAS = mergeGeometries([
  new THREE.CylinderGeometry(0.003, 0.003, 0.35, 6).rotateZ(Math.PI / 2).translate(0, 0.005, 0).toNonIndexed(),
  new THREE.CylinderGeometry(0.003, 0.003, 0.05, 6).translate(0, 0.028, 0).toNonIndexed(),
  ...[-0.14, 0.14].map((x) => new THREE.BoxGeometry(0.03, 0.055, 0.034).translate(x, -0.018, 0).toNonIndexed()),
])!;
