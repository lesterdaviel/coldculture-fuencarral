// Ropa colgada de canto, a tamaño real: así cae en una percha de 44 cm, con las mangas sueltas junto al cuerpo.
// Origen en el cuello; +x y -x son los dos hombros y la barra corre por el eje z. Color de vértice = oclusión y desgaste.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Sección elíptica: centro, semiejes ancho/fondo y giro del ancho respecto a la horizontal. */
type Clave = [x: number, y: number, z: number, ancho: number, fondo: number, angulo?: number];
/** Deformación de la tela: radio relativo según el ángulo y la altura. */
type Tela = (ang: number, y: number) => number;
type Punto = (ang: number, t: number) => THREE.Vector3;

const VUELTA = Math.PI * 2;
let detalle = 1;
const suave = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Pliegue de tela: valle redondo y cresta marcada, de -1 a 1. */
const cresta = (x: number) => 1 - 2 * Math.abs(Math.sin(x / 2)) ** 0.75;

/** Catmull-Rom sobre todas las medidas de la sección a la vez. */
function interpolar(claves: Clave[], t: number) {
  const n = claves.length - 1, k = Math.min(n - 1, Math.floor(t * n)), f = t * n - k;
  const c = (i: number, j: number) => claves[Math.min(n, Math.max(0, i))][j] ?? 0;
  return [0, 1, 2, 3, 4, 5].map((j) => {
    const [a, b, d, e] = [c(k - 1, j), c(k, j), c(k + 1, j), c(k + 2, j)];
    return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
  });
}

/** Todas las piezas acaban con los mismos atributos: UV 0 frontal, UV 1 en metros de tela y color. */
function vestir(g: THREE.BufferGeometry, uv1: number[] | null, hilo: number, tono: (x: number, y: number, z: number) => number) {
  const p = g.attributes.position, n = p.count, uv = new Float32Array(n * 2), u1 = new Float32Array(n * 2), c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    uv.set([x + 0.45, y + 0.85], i * 2);
    u1.set(uv1 ? [uv1[i * 2] * hilo, uv1[i * 2 + 1] * hilo] : [(x + z) * hilo, (y + z) * hilo], i * 2);
    c.fill(tono(x, y, z), i * 3, i * 3 + 3);
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('uv1', new THREE.BufferAttribute(u1, 2));
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

/** Entre dos prendas apretadas casi no entra luz: solo se ilumina lo que asoma por los hombros. */
const entre = (x: number) => 0.5 + 0.5 * suave(0.1, 0.27, Math.abs(x));

function tubo(claves: Clave[], pasos: number, lados: number, tela: Tela, hilo = 1, tono: (x: number, y: number, z: number) => number = entre) {
  const m = Math.max(claves.length - 1, Math.round(pasos * detalle)), l = Math.max(8, Math.round(lados * Math.sqrt(detalle)));
  const punto: Punto = (a, t) => {
    const [x, y, z, w, f, g] = interpolar(claves, t), r = tela(a, y);
    const c = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** 0.85 * w * r, s = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** 0.85 * f * r;
    return new THREE.Vector3(x + Math.cos(g) * c, y - Math.sin(g) * c, z + s);
  };
  const pos: number[] = [], uv1: number[] = [], idx: number[] = [], per = claves.reduce((s, c) => s + 2.2 * (c[3] + c[4]) * 1.4, 0) / claves.length;
  let largo = 0, previa: number[] | null = null;
  for (let i = 0; i <= m; i++) {
    const e = interpolar(claves, i / m);
    if (previa) largo += Math.hypot(e[0] - previa[0], e[1] - previa[1], e[2] - previa[2]);
    previa = e;
    for (let j = 0; j <= l; j++) {
      const q = punto(((j % l) / l) * VUELTA, i / m);
      pos.push(q.x, q.y, q.z); uv1.push((j / l) * per, largo);
      if (i < m && j < l) { const a = i * (l + 1) + j, b = a + l + 1; idx.push(a, a + 1, b, a + 1, b + 1, b); }
    }
  }
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  // La costura del tubo duplica vértices: misma normal a los dos lados
  const nor = g.attributes.normal, u = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= m; i++) {
    const a = i * (l + 1), b = a + l;
    u.fromBufferAttribute(nor, a).add(v.fromBufferAttribute(nor, b)).normalize();
    nor.setXYZ(a, u.x, u.y, u.z); nor.setXYZ(b, u.x, u.y, u.z);
  }
  return { g: vestir(g, uv1, hilo, tono), punto };
}

/** Pespunte: un cordón fino sobre la propia superficie de la tela. */
function pespunte(puntos: THREE.Vector3[], cerrado: boolean, tono: number, radio = 0.0021) {
  if (detalle < 0.5) return [];
  const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(puntos, cerrado), puntos.length * 2, radio, 4, cerrado);
  return [vestir(g, null, 1, (x) => tono * entre(x))];
}
const anillo = (p: Punto, t: number) => Array.from({ length: 20 }, (_, i) => p((i / 20) * VUELTA, t));
const recorre = (p: Punto, a: number, t0: number, t1: number) => Array.from({ length: 22 }, (_, i) => p(a, t0 + ((t1 - t0) * i) / 21));
const espejo = (c: Clave[]): Clave[] => c.map(([x, y, z, w, f, g = 0]) => [-x, y, z, w, f, -g]);
const unir = (gs: THREE.BufferGeometry[]) => mergeGeometries(gs)!;

interface Corte { fase: number; largo: number; manga: number; capucha?: boolean; puno?: boolean; cuello?: number; grueso?: number; rizo?: number; hilo?: number }

/** Sudadera, jersey, chaqueta de borrego o camiseta: cambian el largo, el grueso, los puños y el cuello. */
function superior({ fase, largo, manga, capucha, puno = true, cuello = 0, grueso = 1, rizo = 0, hilo = 1 }: Corte) {
  const b = -largo, g = grueso;
  const lana = (a: number, y: number) => rizo * (Math.sin(a * 9 + y * 70) * Math.sin(y * 95 - a * 4) + 0.6 * Math.sin(a * 15 - y * 130));
  // El cuerpo cuelga vacío: la tela que sobra hace canales verticales, más hondos hacia el bajo
  const cuerpo: Tela = (a, y) => {
    const k = suave(-0.06, b, y);
    return 1 + k * (0.13 * Math.sin(3 * a + fase) + 0.11 * Math.sin(5 * a + fase * 2 + y * 3) + 0.07 * cresta(8 * a + fase + y * 5)) + 0.03 * cresta(y * 26 + 3 * Math.sin(a + fase)) + lana(a, y);
  };
  const torso = tubo([
    [0, 0.012, 0, 0.07, 0.042], [0, -0.012, 0, 0.1, 0.046 * g], [0, -0.04, 0, 0.165, 0.044 * g], [0, -0.085, 0.004, 0.215, 0.044 * g], [0, -0.19, 0.012, 0.236, 0.05 * g],
    [0, b * 0.5, 0.02, 0.246, 0.056 * g], [0, b * 0.8, 0.022, 0.252, 0.062 * g],
    ...(puno ? [[0, b + 0.075, 0.022, 0.25, 0.062 * g], [0, b + 0.058, 0.022, 0.222, 0.05 * g], [0, b, 0.022, 0.218, 0.05 * g], [0, b + 0.004, 0.022, 0.208, 0.042 * g], [0, b + 0.05, 0.022, 0.195, 0.036 * g]] as Clave[]
      : [[0, b + 0.03, 0.02, 0.256, 0.064 * g], [0, b, 0.02, 0.258, 0.066 * g], [0, b + 0.003, 0.02, 0.25, 0.058 * g], [0, b + 0.05, 0.02, 0.235, 0.05 * g]] as Clave[]),
  ], 46, 40, cuerpo, hilo);

  const piezas = [torso.g], m = -manga;
  for (const s of [1, -1]) {
    const f = fase * s + s * 1.7, onda = -0.013 + 0.007 * Math.sin(f * 3);
    // Arrugas de codo y tela amontonada sobre el puño
    const tela: Tela = (a, y) => {
      const abajo = suave(m + 0.3, m + 0.08, y) * (puno ? 1 : 0.2), codo = Math.exp(-(((y - m * 0.55) / 0.1) ** 2));
      return 1 + 0.12 * Math.sin(2 * a + f + y * 5) + 0.06 * Math.sin(3 * a - f + y * 13) + (0.012 + 0.05 * abajo + 0.045 * codo) * cresta(y * (47 + 21 * abajo) + 3.4 * Math.sin(a + f) + 1.9 * Math.sin(2 * a - f) + 2 * Math.sin(y * 17 + f)) * (y > m + 0.07 ? 1 : 0.15) + lana(a, y);
    };
    const corta = manga < 0.45, w = corta ? 0.088 : 0.07;
    const claves: Clave[] = corta
      ? [[0.13, -0.05, 0, 0.05, 0.045, -0.5], [0.195, -0.095, 0, 0.075, 0.05, -0.8], [0.245, -0.17, 0, w, 0.052, -0.6], [0.268, m + 0.08, onda, w + 0.004, 0.054, -0.2], [0.274, m + 0.01, onda, w + 0.006, 0.056, -0.1], [0.274, m, onda, w + 0.005, 0.054, -0.1], [0.272, m + 0.004, onda, w - 0.002, 0.047, -0.1], [0.265, m + 0.05, onda, w - 0.008, 0.04, -0.1]]
      : [[0.13, -0.05, 0, 0.05, 0.036 * g, -0.5], [0.19, -0.088, 0, 0.076, 0.042 * g, -0.95], [0.235, -0.16, onda * 0.5, w + 0.012, 0.047 * g, -0.75], [0.262, -0.27, onda * 1.4, w + 0.006, 0.047 * g, -0.3], [0.27, m * 0.52, onda * 2.4, w - 0.004, 0.046 * g, -0.08], [0.266, m * 0.72, onda * 3, w - 0.009, 0.045 * g, 0.05],
        ...(puno ? [[0.264, m + 0.13, onda * 3.2, w - 0.008, 0.049 * g, 0.03], [0.264, m + 0.078, onda * 3.2, w - 0.013, 0.048 * g], [0.264, m + 0.062, onda * 3.2, 0.044, 0.034], [0.264, m, onda * 3.2, 0.043, 0.033], [0.264, m + 0.004, onda * 3.2, 0.037, 0.028], [0.264, m + 0.05, onda * 3.2, 0.034, 0.025]] as Clave[]
          : [[0.272, m + 0.1, onda * 3, w, 0.058 * g, 0.03], [0.272, m, onda * 3, w, 0.056 * g], [0.272, m + 0.004, onda * 3, w - 0.007, 0.05 * g], [0.272, m + 0.05, onda * 3, w - 0.012, 0.044 * g]] as Clave[])];
    const brazo = tubo(s > 0 ? claves : espejo(claves), corta ? 18 : 60, 26, tela, hilo, (x) => 0.62 + 0.38 * suave(0.15, 0.27, Math.abs(x)));
    piezas.push(brazo.g, ...pespunte(anillo(brazo.punto, corta ? 0.25 : 0.17), true, 0.82, 0.0014));
    if (puno && !corta) piezas.push(...pespunte(anillo(brazo.punto, 0.7), true, 0.8, 0.0014));
  }
  if (capucha) {
    // Bolsa vencida hacia la espalda, con el doble borde de la abertura
    const bolsa = new THREE.SphereGeometry(1, Math.max(8, Math.round(34 * detalle)), Math.max(6, Math.round(24 * detalle))), p = bolsa.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), k = 1 + 0.07 * cresta(x * 5 + y * 7 + fase) + 0.05 * Math.sin(y * 11 - Math.abs(x) * 6 + fase);
      p.setXYZ(i, x * 0.15 * k * (1 - 0.18 * y), -0.035 + y * 0.115 * k - 0.045 * x * x, -0.042 + z * 0.062 * k - 0.02 * (1 - y));
    }
    bolsa.computeVertexNormals();
    piezas.push(vestir(bolsa, null, hilo, (x, y) => 0.6 + 0.4 * suave(-0.1, 0.06, y + Math.abs(x) * 0.7)));
    const seg = (n: number) => Math.max(5, Math.round(n * detalle));
    for (const [r, q, y] of [[0.1, 0.021, 0.018], [0.112, 0.017, -0.006]]) piezas.push(vestir(new THREE.TorusGeometry(r, q, seg(9), seg(36)).rotateX(1.95).scale(1.12, 1.1, 0.5).translate(0, y, 0.004), null, hilo, () => 0.9));
    for (const s of [1, -1]) if (detalle > 0.5) piezas.push(vestir(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.05, 0, 0.05], [0.06, -0.08, 0.066], [0.058, -0.2, 0.07]].map(([x, y, z]) => new THREE.Vector3(x * s, y, z))), 14, 0.0032, 5), null, 1, () => 0.8));
  } else {
    const alto = cuello || 0.014;
    piezas.push(tubo([[0, alto, 0, 0.074, 0.044], [0, alto * 0.5, 0, 0.086 + cuello * 0.2, 0.052 * g], [0, -0.014, 0, 0.1, 0.056 * g], [0, -0.03, 0, 0.1, 0.05 * g]], 10, 30, (a, y) => 1 + lana(a, y), hilo, () => 0.92).g);
  }
  return unir(piezas);
}

/** Pantalón de pernera ancha colgado de la cinturilla por dos pinzas. */
function pantalon(fase: number, largo: number, hilo = 1) {
  const b = -largo;
  const cadera = tubo([[0, -0.028, 0, 0.176, 0.024], [0, -0.05, 0, 0.19, 0.029], [0, -0.075, 0, 0.192, 0.031], [0, -0.16, 0, 0.214, 0.046], [0, -0.26, 0, 0.228, 0.054], [0, -0.33, 0, 0.226, 0.05], [0, -0.365, 0, 0.19, 0.03]], 20, 40,
    (a, y) => 1 + suave(-0.05, -0.3, y) * (0.08 * Math.sin(3 * a + fase) + 0.06 * cresta(6 * a + fase + y * 12)), hilo, (x, y) => (y > -0.07 ? 0.82 : 1) * entre(x * 1.25));
  const piezas = [cadera.g, ...pespunte(anillo(cadera.punto, 0.33), true, 1.25)];
  for (const s of [1, -1]) {
    const f = fase + s * 2.1, claves: Clave[] = [
      [0.1, -0.2, 0, 0.09, 0.042], [0.112, -0.3, 0, 0.113, 0.053], [0.116, b * 0.42, 0.004, 0.112, 0.055], [0.12, b * 0.58, 0.012 * Math.sin(f), 0.107, 0.052], [0.126, b * 0.75, 0.018 * Math.sin(f), 0.112, 0.056],
      [0.132, b * 0.9, 0.012 * Math.sin(f), 0.122, 0.063], [0.136, b + 0.012, 0, 0.13, 0.07], [0.136, b, 0, 0.13, 0.07], [0.136, b + 0.003, 0, 0.124, 0.063], [0.135, b + 0.045, 0, 0.118, 0.057]];
    const tela: Tela = (a, y) => 1 + 0.07 * Math.sin(3 * a + f + y * 4) + 0.05 * cresta(5 * a - f + y * 7) + (0.018 + 0.045 * Math.exp(-(((y - b * 0.55) / 0.13) ** 2))) * cresta(y * 48 + 2.4 * Math.sin(a + f) + 1.4 * Math.sin(3 * a));
    // Desgaste: más claro en el muslo, la rodilla y el canto del bajo
    const pierna = tubo(s > 0 ? claves : espejo(claves), 64, 30, tela, hilo, (x, y, z) => entre(x * 1.25) * (1 + 0.28 * Math.exp(-(((y - b * 0.45) / 0.2) ** 2)) * suave(0, 0.05, Math.abs(z)) + 0.18 * suave(b + 0.02, b, y)));
    const fuera = s > 0 ? 0 : Math.PI;
    for (const d of [-0.05, 0.05]) piezas.push(...pespunte(recorre(pierna.punto, fuera + d, 0.1, 0.76), false, 1.3, 0.0017));
    piezas.push(pierna.g, ...pespunte(anillo(pierna.punto, 0.62), true, 1.3));
  }
  return unir(piezas);
}

/** Plumífero corto de canales anchos con cuello envolvente. */
function plumas() {
  const canal = 0.1;
  const guata = (f: number, k: number): Tela => (a, y) => {
    const q = (y + 0.012 * Math.sin(a * 2 + f)) / canal, n = Math.floor(q), c = Math.abs(Math.sin(q * Math.PI));
    return 0.87 + k * c ** 0.6 * (0.8 + 0.3 * Math.sin(a * 2 + n * 2.4 + f)) + 0.05 * (1 - c) * cresta(a * 15 + f + n * 2.3) + 0.045 * cresta(a * 7 + y * 31 + f + n) * c;
  };
  const tono = (x: number) => 0.72 + 0.28 * suave(0.05, 0.25, Math.abs(x));
  const torso = tubo([[0, 0.0, 0, 0.125, 0.09], [0, -0.05, 0, 0.18, 0.105], [0, -0.1, 0, 0.222, 0.115], [0, -0.22, 0, 0.245, 0.125], [0, -0.4, 0, 0.252, 0.13], [0, -0.54, 0, 0.245, 0.122], [0, -0.6, 0, 0.215, 0.1], [0, -0.615, 0, 0.195, 0.085], [0, -0.58, 0, 0.17, 0.065]], 110, 64, guata(1, 0.19), 1, tono);
  const claves: Clave[] = [[0.13, -0.06, 0, 0.06, 0.07, -0.5], [0.2, -0.11, 0, 0.092, 0.09, -0.8], [0.262, -0.2, 0, 0.096, 0.094, -0.55], [0.292, -0.34, 0.012, 0.092, 0.092, -0.18], [0.296, -0.5, 0.03, 0.09, 0.09, 0.05], [0.288, -0.65, 0.045, 0.085, 0.084, 0.12], [0.284, -0.72, 0.05, 0.062, 0.06, 0.1], [0.283, -0.735, 0.05, 0.052, 0.05, 0.1], [0.284, -0.69, 0.05, 0.045, 0.042, 0.1]];
  const cuello = tubo([[0, 0.062, -0.01, 0.15, 0.085, 0.1], [0, 0.074, -0.004, 0.176, 0.105, 0.12], [0, 0.035, 0.004, 0.204, 0.122, 0.12], [0, -0.02, 0.006, 0.2, 0.12, 0.08], [0, -0.075, 0, 0.17, 0.1]], 40, 52, guata(3, 0.14), 1, () => 0.96);
  const forro = tubo([[0, 0.064, -0.01, 0.152, 0.087, 0.1], [0, 0.02, 0, 0.11, 0.065], [0, -0.03, 0, 0.085, 0.055]], 10, 40, () => 1, 1, () => 0.6);
  const cierre = pespunte(Array.from({ length: 40 }, (_, i) => torso.punto(Math.PI / 2, 0.04 + (i / 39) * 0.74)), false, 0.75, 0.006);
  return unir([torso.g, cuello.g, forro.g, ...cierre, tubo(claves, 96, 40, guata(2, 0.13), 1, tono).g, tubo(espejo(claves), 96, 40, guata(5, 0.13), 1, tono).g]);
}

const cortar = (d: number) => {
  detalle = d;
  return {
    hoodie: superior({ fase: 0.4, largo: 0.73, manga: 0.81, capucha: true }),
    hoodieB: superior({ fase: 2.7, largo: 0.76, manga: 0.84, capucha: true, grueso: 1.08 }),
    sudadera: superior({ fase: 4.1, largo: 0.72, manga: 0.79 }),
    camiseta: superior({ fase: 1.3, largo: 0.77, manga: 0.36, puno: false, grueso: 0.8 }),
    jersey: superior({ fase: 5.2, largo: 0.71, manga: 0.8, hilo: 0.42, grueso: 1.05 }),
    borrego: superior({ fase: 3.3, largo: 0.75, manga: 0.78, puno: false, cuello: 0.055, grueso: 1.15, rizo: 0.022 }),
    vaquero: pantalon(0.8, 1.08),
    vaqueroB: pantalon(3.6, 1.13),
    puffer: plumas(),
  };
};
export const COLGADA = cortar(1);
export type Corte3D = keyof typeof COLGADA;
export const COLGADA_LEJOS = cortar(0.24);
detalle = 1;

/** Percha negra de hombros anchos y, aparte, su gancho de metal, que abraza una barra a 12,3 cm del cuello. */
const v3 = (l: number[][]) => l.map(([x, y, z]) => new THREE.Vector3(x, y, z));
export const HOMBROS = mergeGeometries([
  new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v3([[-0.22, -0.082, 0], [-0.15, -0.048, 0], [-0.05, -0.006, 0], [0, 0.012, 0], [0.05, -0.006, 0], [0.15, -0.048, 0], [0.22, -0.082, 0]])), 28, 0.011, 8).scale(1, 1, 0.8),
  new THREE.CylinderGeometry(0.009, 0.014, 0.03, 10).translate(0, 0.024, 0),
])!;
const aro = Array.from({ length: 13 }, (_, i) => { const a = -Math.PI / 2 + (i / 12) * 4.2; return [Math.cos(a) * 0.022, 0.123 + Math.sin(a) * 0.022, 0]; });
export const GANCHO = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(v3([[0, 0.03, 0], [0, 0.07, 0], ...aro])), 34, 0.0022, 6);
/** Percha de pinzas para los pantalones: varilla y dos mordazas. */
export const PINZAS = mergeGeometries([
  new THREE.CylinderGeometry(0.003, 0.003, 0.35, 6).rotateZ(Math.PI / 2).translate(0, 0.005, 0).toNonIndexed(),
  new THREE.CylinderGeometry(0.003, 0.003, 0.05, 6).translate(0, 0.028, 0).toNonIndexed(),
  ...[-0.14, 0.14].map((x) => new THREE.BoxGeometry(0.03, 0.055, 0.034).translate(x, -0.018, 0).toNonIndexed()),
])!;
