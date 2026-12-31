// Ropa colgada: posturas simuladas en Blender (blender/prendas.py) y las perchas que las sostienen.
// Origen en el cuello; +x y -x son los dos hombros, +z el frente y la barra pasa 12,3 cm por encima.
// UV 0 = patrón en metros para el estampado; UV 1 = metros sobre la tela para el tejido. Color de vértice = oclusión e hilo.
import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CANALE } from '../materials';

const SUELTAS = ['camiseta', 'hoodie', 'puffer'] as const;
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
/** De cada geometría, la que la sustituye de lejos. */
export const lejanas = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();

/** Reparte el color exportado (oclusión, hilo, —, canalé) entre el color de vértice y la UV del tejido. `hilo` escala el punto. */
function vestir(g: THREE.BufferGeometry, denim: boolean, escala = 1) {
  const uv = g.attributes.uv, uv1 = g.attributes.uv1, c = g.attributes.color, n = uv.count;
  const color = new Float32Array(n * 3), u0 = new Float32Array(n * 2), u1 = new Float32Array(n * 2), tinte = denim ? [2.3, 1.75, 1.1] : [0.74, 0.74, 0.74];
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) color[i * 3 + k] = (0.2 + 0.8 * c.getX(i)) * (1 + (tinte[k] - 1) * c.getY(i));
    u0[i * 2] = uv.getX(i); u0[i * 2 + 1] = 1 - uv.getY(i);
    u1[i * 2] = uv1.getX(i) * escala; u1[i * 2 + 1] = (1 - uv1.getY(i)) * escala + (c.getW(i) > 0.5 ? CANALE : 0);
  }
  return new THREE.BufferGeometry().setIndex(g.index).setAttribute('position', g.attributes.position).setAttribute('normal', g.attributes.normal)
    .setAttribute('uv', new THREE.BufferAttribute(u0, 2)).setAttribute('uv1', new THREE.BufferAttribute(u1, 2)).setAttribute('color', new THREE.BufferAttribute(color, 3));
}

/** Trae las prendas. Si el fichero no llega, la tienda abre con las perchas vacías. */
export async function cargarRopa() {
  const draco = new DRACOLoader();
  try {
    const { scene } = await new GLTFLoader().setDRACOLoader(draco).loadAsync(`${import.meta.env.BASE_URL}modelos/prendas.glb`);
    const de = (n: string) => (scene.getObjectByName(n) as THREE.Mesh).geometry;
    const metal = (k: Suelta | EnBarra, de_: string = k) => { if (scene.getObjectByName(`${de_}_m`)) lejanas.set(HERRAJE[k] = de(`${de_}_m`), nada()); };
    for (const k of SUELTAS) { lejanas.set(SUELTA[k] = vestir(de(`${k}_0`), false), vestir(de(`${k}_2`), false)); metal(k); }
    const barra = (k: EnBarra, origen: string, escala = 1) => {
      const denim = k.startsWith('vaquero'), g = COLGADA[k] = vestir(de(`${origen}_1`), denim, escala), { min, max } = (g.computeBoundingBox(), g.boundingBox!);
      GROSOR[k] = Math.max(-min.z, max.z);
      lejanas.set(g, vestir(de(`${origen}_2`), denim, escala));
      metal(k, origen);
    };
    for (const k of EN_BARRA) barra(k, k);
    barra('jersey', 'sudadera', 0.42); // el mismo corte en punto grueso
  } catch (e) {
    console.warn('Sin prendas: no se ha podido cargar prendas.glb.', e);
  } finally {
    draco.dispose();
  }
}

/** Percha negra de hombros anchos y, aparte, su gancho de metal, que abraza una barra a 12,3 cm del cuello. */
const v3 = (l: number[][]) => l.map(([x, y, z]) => new THREE.Vector3(x, y, z));
export const HOMBROS = mergeGeometries([
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v3([[-0.205, -0.087, 0], [-0.15, -0.057, 0], [-0.05, -0.013, 0], [0, 0.004, 0], [0.05, -0.013, 0], [0.15, -0.057, 0], [0.205, -0.087, 0]])), 28, 0.0085, 8),
  new THREE.CylinderGeometry(0.009, 0.014, 0.03, 10).translate(0, 0.024, 0),
])!;
const aro = Array.from({ length: 13 }, (_, i) => { const a = -Math.PI / 2 + (i / 12) * 4.2; return [Math.cos(a) * 0.022, 0.123 + Math.sin(a) * 0.022, 0]; });
export const GANCHO = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v3([[0, 0.005, 0], [0, 0.07, 0], ...aro])), 34, 0.0022, 6);
/** Percha de pinzas para los pantalones: varilla y dos mordazas. */
export const PINZAS = mergeGeometries([
  new THREE.CylinderGeometry(0.003, 0.003, 0.35, 6).rotateZ(Math.PI / 2).translate(0, 0.005, 0).toNonIndexed(),
  new THREE.CylinderGeometry(0.003, 0.003, 0.05, 6).translate(0, 0.028, 0).toNonIndexed(),
  ...[-0.14, 0.14].map((x) => new THREE.BoxGeometry(0.03, 0.055, 0.034).translate(x, -0.018, 0).toNonIndexed()),
])!;
