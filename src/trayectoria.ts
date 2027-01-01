// Recorrido de cámara: de la maqueta flotante al interior, en una sola curva y en las coordenadas reales del modelo.
// Eje: fachada en z = 0, calle hacia +z, tienda hacia -z. La entrada es el hueco derecho.
import * as THREE from 'three';
import { MEDIDAS, pista, type Caja } from './logica.ts';

const RAD = Math.PI / 180;
const ENTRADA = MEDIDAS.arcos[1], CORNISA = MEDIDAS.cornisa, ANTENA = MEDIDAS.antena;

/** Puntos del recorrido que usan la navegación y la interfaz. */
export const HITO = { maqueta: 0, fachada: 0.5, entrada: 0.55, umbral: 0.6, tienda: 0.75 };

/** La prenda del fondo, donde termina el recorrido: `store.ts` la cuelga aquí. */
export const FINAL = { pos: [-0.05, 1.657, -16.24] as Lugar, vista: [-0.7, 1.5, -14.3] as Lugar };

type Lugar = [x: number, y: number, z: number];
export interface Ancla { nombre: string; p: number; pos: THREE.Vector3; mira: THREE.Vector3; fov: number }
export interface Encuadre { centro: THREE.Vector3; alto: number; ancho: number; vista: THREE.Vector3 }

/**
 * Tramo exterior, en esféricas alrededor del punto al que se mira: giro y elevación en grados, y `marco`,
 * los metros de alto que abarca el encuadre. Así el campo de visión se abre sin que cambie la escala aparente.
 */
const FUERA: { nombre: string; p: number; mira: Lugar; giro: number; alza: number; marco: number; ancho: number; fov: number }[] = [
  { nombre: 'Maqueta', p: 0, mira: [0, 4.1, -5], giro: 29, alza: 19, marco: 35.4, ancho: 28, fov: 14 },
  { nombre: '', p: 0.05, mira: [0, 4.3, -4.95], giro: 28.6, alza: 19.6, marco: 34.6, ancho: 27.4, fov: 14.2 },
  { nombre: 'Órbita', p: 0.1, mira: [0, 4.9, -4.8], giro: 27, alza: 21.5, marco: 32.2, ancho: 25.5, fov: 15 },
  { nombre: '', p: 0.15, mira: [0, 6.9, -4.1], giro: 22.5, alza: 23.5, marco: 27.2, ancho: 21, fov: 17 },
  { nombre: '', p: 0.2, mira: [0.05, 10.2, -3], giro: 14, alza: 25, marco: 20.8, ancho: 16, fov: 20 },
  { nombre: 'Aproximación', p: 0.25, mira: [0.15, 13.6, -1.9], giro: 3, alza: 25, marco: 14.5, ancho: 12, fov: 23.5 },
  { nombre: 'Cubierta', p: 0.3, mira: [0.35, 15.2, -1], giro: -9, alza: 21, marco: 10.5, ancho: 9, fov: 27 },
  { nombre: 'Balcones', p: 0.35, mira: [0.7, 11.2, -0.2], giro: -15, alza: 12, marco: 8, ancho: 7, fov: 30 },
  { nombre: 'Fachada', p: 0.4, mira: [0.8, 6.1, 0], giro: -13, alza: 6, marco: 7.4, ancho: 6.6, fov: 33 },
  { nombre: 'Tienda', p: 0.45, mira: [0.5, 3, -0.05], giro: -9, alza: 3, marco: 6.4, ancho: 6.4, fov: 37 },
];

/** Tramo a la altura de los ojos: posición, punto de mira y campo de visión, que se abre si hace falta para que quepan `ancho` metros. */
const DENTRO: { nombre: string; p: number; pos: Lugar; mira: Lugar; fov: number; ancho?: number }[] = [
  { nombre: 'Escaparate', p: 0.5, pos: [0.35, 1.9, 6.7], mira: [0.95, 2, -0.3], fov: 41 },
  { nombre: 'Eje de la entrada', p: 0.55, pos: [ENTRADA - 0.12, 1.7, 5.3], mira: [ENTRADA - 0.1, 1.9, -1.6], fov: 47 }, // caben el rótulo y el felpudo, también con la barra inferior
  { nombre: '', p: 0.58, pos: [ENTRADA, 1.67, 2.4], mira: [ENTRADA - 0.15, 1.65, -3.4], fov: 48 },
  { nombre: 'Umbral', p: 0.6, pos: [ENTRADA, 1.65, 0.1], mira: [ENTRADA - 0.35, 1.63, -4.7], fov: 50 },
  { nombre: '', p: 0.625, pos: [ENTRADA - 0.25, 1.64, -1.5], mira: [ENTRADA + 0.35, 1.6, -5.4], fov: 53 },
  { nombre: 'Interior', p: 0.65, pos: [0.5, 1.65, -2.5], mira: [3, 1.65, -4.7], fov: 52 },
  { nombre: 'Altavoces', p: 0.68, pos: [-2.1, 1.68, -3.15], mira: [3.2, 1.6, -3.2], fov: 45, ancho: 4.2 },
  { nombre: '', p: 0.715, pos: [-1, 1.67, -3.5], mira: [2, 1.6, -7], fov: 54 },
  { nombre: 'Sala', p: 0.75, pos: [0.55, 1.66, -4], mira: [-0.25, 1.5, -9.4], fov: 57 },
  { nombre: 'Percheros', p: 0.8, pos: [0.2, 1.63, -6.2], mira: [1.35, 1.46, -10.2], fov: 54 },
  { nombre: '', p: 0.85, pos: [1.25, 1.6, -8.4], mira: [1, 1.42, -12.4], fov: 51 },
  { nombre: 'Banco', p: 0.9, pos: [1.05, 1.58, -10.6], mira: [-0.5, 1.42, -14.6], fov: 47 },
  { nombre: 'Sala de hormigón', p: 0.95, pos: [-0.35, 1.54, -12.6], mira: [-1.45, 1.36, -15.8], fov: 42 },
];

/** Volúmenes que no están entre los obstáculos de planta: dinteles, antenas, balcones, casa y cubierta. */
export const VOLUMENES: Caja[] = [
  { x0: -4.2, x1: 4.2, z0: -0.45, z1: 0.15, y0: MEDIDAS.luz.h, alto: 4.4, opaca: true },
  { x0: -4.3, x1: 4.3, z0: -9.1, z1: 0.05, y0: 4, alto: CORNISA + 0.1, opaca: true },
  { x0: -3.2, x1: 3.2, z0: 0, z1: 0.7, y0: 4.3, alto: MEDIDAS.niveles[3] + 1.1, opaca: false },
  { x0: -4.8, x1: 4.8, z0: -9.6, z1: 0.6, y0: CORNISA - 0.4, alto: CORNISA + 3.6, opaca: true },
  { x0: -4.3, x1: 4.3, z0: -17.1, z1: -9, y0: 3.95, alto: 5.8, opaca: true },
  { x0: -5.4, x1: 5.4, z0: -17.7, z1: 7.3, y0: -5, alto: 0.02, opaca: true },
  ...[-1, 1].map((l) => ({ x0: ENTRADA + l * ANTENA.x - 0.05, x1: ENTRADA + l * ANTENA.x + 0.05, z0: ANTENA.z - ANTENA.ancho / 2 - 0.03, z1: ANTENA.z + ANTENA.ancho / 2 + 0.03, y0: 0, alto: ANTENA.alto, opaca: false })),
];

/** Abre el campo vertical en pantallas estrechas y lo contiene en las muy anchas, para no deformar los bordes. */
export function campo(fov: number, aspecto: number) {
  const k = aspecto < 1.2 ? Math.min(1.45, 1.2 / aspecto) : aspecto > 1.9 ? Math.max(0.75, 1.9 / aspecto) : 1;
  return (2 * Math.atan(Math.tan((fov * RAD) / 2) * k)) / RAD;
}

/** Sitio desde el que una prenda llena el encuadre, según su tamaño real. */
export function encuadrar(e: Encuadre, fov: number, aspecto: number, pos: THREE.Vector3) {
  const t = Math.tan((fov * RAD) / 2);
  const d = THREE.MathUtils.clamp(Math.max((e.alto * 1.45) / 2 / t, (e.ancho * 1.3) / 2 / (t * aspecto)), 1.3, 2.35);
  pos.copy(e.vista).sub(e.centro).setY(0).setLength(d).add(e.centro);
  pos.y += 0.12;
}

/** Órbita de la maqueta: vuelta completa en la portada, y se recoge hasta quedar de frente mientras la cámara baja a la fachada. */
export const libertadOrbita = pista([0, 0.1, 0.15, 0.2, 0.25, 0.3, 0.34, 1], [1, 1, 0.88, 0.66, 0.4, 0.17, 0, 0]); // reparto parejo por metro: desde la trasera no se gira a golpes
/** Mirada libre: nada hasta haber cruzado la puerta (p 0,61 es z = -0,6) y entera ante los altavoces. */
export const libertadMirada = pista([0, 0.61, 0.7, 1], [0, 0, 1, 1]);
/** Lo que puede apartarse la mirada del recorrido, en radianes: se abre desde cero al entrar y acaba sin tope. */
export const abertura = (libertad: number) => (Math.PI * libertad) / Math.sqrt(1 - libertad + 1e-9);

/** Muestras con las que se mide el recorrido. */
const TRAMOS = 800;

export class Trayectoria {
  anclas: Ancla[] = [];
  curvaPos!: THREE.CatmullRomCurve3;
  curvaMira!: THREE.CatmullRomCurve3;
  private sPos!: (p: number) => number;
  private sMira!: (p: number) => number;
  private fov!: (p: number) => number;
  /** Recorrido acumulado en cada muestra de avance. */
  private largo = new Float32Array(TRAMOS + 1);

  private destacada: Encuadre;
  constructor(destacada: Encuadre) { this.destacada = destacada; this.medir(16 / 9); }

  /** Recalcula las curvas para una proporción de pantalla. */
  medir(aspecto: number) {
    const fuera = FUERA.map(({ nombre, p, mira, giro, alza, marco, ancho, fov }): Ancla => {
      const m = new THREE.Vector3(...mira), d = Math.max(marco, ancho / aspecto) / 2 / Math.tan((fov * RAD) / 2);
      return { nombre, p, mira: m, fov, pos: new THREE.Vector3().setFromSphericalCoords(d, (90 - alza) * RAD, giro * RAD).add(m) };
    });
    const dentro = DENTRO.map(({ nombre, p, pos, mira, fov, ancho = 0 }): Ancla => {
      const c = new THREE.Vector3(...pos), m = new THREE.Vector3(...mira);
      return { nombre, p, pos: c, mira: m, fov: Math.max(campo(fov, aspecto), (2 * Math.atan(ancho / 2 / aspecto / c.distanceTo(m))) / RAD) };
    });
    const fin: Ancla = { nombre: 'Prenda', p: 1, pos: new THREE.Vector3(), mira: this.destacada.centro.clone(), fov: campo(37, aspecto) };
    encuadrar(this.destacada, fin.fov, aspecto, fin.pos);
    this.anclas = [...fuera, ...dentro, fin];

    const PASOS = 40, ps = this.anclas.map((a) => a.p);
    // Cada ancla cae en su avance exacto y entre anclas se avanza por longitud de arco
    const curva = (puntos: THREE.Vector3[]) => {
      const c = new THREE.CatmullRomCurve3(puntos, false, 'centripetal');
      c.arcLengthDivisions = PASOS * (puntos.length - 1);
      const l = c.getLengths(), total = l[l.length - 1];
      return [c, pista(ps, puntos.map((_, i) => l[i * PASOS] / total))] as const;
    };
    [this.curvaPos, this.sPos] = curva(this.anclas.map((a) => a.pos));
    [this.curvaMira, this.sMira] = curva(this.anclas.map((a) => a.mira));
    this.fov = pista(ps, this.anclas.map((a) => a.fov));

    // Lo que se nota al avanzar: los metros, a la escala de lo que se tiene delante, y lo que gira la mirada (2,2 m por radián)
    const a = new THREE.Vector3(), b = new THREE.Vector3(), da = new THREE.Vector3(), db = new THREE.Vector3(), m = new THREE.Vector3();
    this.muestra(0, a, m);
    da.subVectors(m, a).normalize();
    for (let i = 1; i <= TRAMOS; i++) {
      this.muestra(i / TRAMOS, b, m);
      const lejos = db.subVectors(m, b).length();
      this.largo[i] = this.largo[i - 1] + Math.hypot(a.distanceTo(b) / Math.max(1, lejos / 4), da.angleTo(db.divideScalar(lejos)) * 2.2);
      a.copy(b); da.copy(db);
    }
  }

  /** Avance de 0 a 1 convertido en recorrido, y al revés. El mismo gesto mueve lo mismo en cualquier tramo. */
  metros(p: number) {
    const x = Math.max(0, Math.min(1, p)) * TRAMOS, i = Math.min(TRAMOS - 1, Math.floor(x));
    return this.largo[i] + (this.largo[i + 1] - this.largo[i]) * (x - i);
  }
  avance(s: number) {
    const l = this.largo;
    if (s <= 0) return 0;
    if (s >= l[TRAMOS]) return 1;
    let a = 0, b = TRAMOS;
    while (b - a > 1) { const c = (a + b) >> 1; if (l[c] <= s) a = c; else b = c; }
    return (a + (s - l[a]) / (l[b] - l[a])) / TRAMOS;
  }

  /** Escribe posición y punto de mira para un avance de 0 a 1 y devuelve el campo de visión. */
  muestra(p: number, pos: THREE.Vector3, mira: THREE.Vector3) {
    this.curvaPos.getPointAt(this.sPos(p), pos);
    this.curvaMira.getPointAt(this.sMira(p), mira);
    return this.fov(p);
  }
}

/** Hueco de la pantalla que puede ocupar la maqueta, de -1 a 1 en los dos ejes. */
export interface Hueco { x0: number; x1: number; y0: number; y1: number }
/** Silueta de la maqueta, medida sobre su geometría: peana, barandilla, cuerpo bajo, aleros, cumbrera, chimeneas y antena. */
export const SILUETA = [
  ...[-5.6, 5.6].flatMap((x) => [[x, -4.8, 7.45], [x, -4.8, -17.87], [x, 0, 7.4], [x, 0, -17.75], [x * 0.84, CORNISA + 0.8, 0.6], [x * 0.84, CORNISA + 0.8, -9.6], [x * 0.8, 4.9, -17.03], [x * 0.82, CORNISA + 1.8, -4.5]]),
  [-5.4, 2, 2.5], [-3.3, CORNISA + 2.9, -6.7], [-3.3, CORNISA + 2.9, -2.6], [2.9, CORNISA + 2.9, -6.7], [2.9, CORNISA + 2.9, -2.6], [1, CORNISA + 4, -4.6],
].map((p) => new THREE.Vector3(...p));
const F = new THREE.Vector3(), D = new THREE.Vector3(), A = new THREE.Vector3(), Q = new THREE.Vector3();
/** Acerca y desplaza la cámara, sin cambiar su dirección, hasta que la silueta proyectada llena el hueco y queda centrada en él. */
export function encajar(pos: THREE.Vector3, mira: THREE.Vector3, fov: number, aspecto: number, h: Hueco) {
  const t = Math.tan((fov * RAD) / 2);
  F.subVectors(mira, pos).normalize(); D.crossVectors(F, Q.set(0, 1, 0)).normalize(); A.crossVectors(D, F);
  // Con un campo tan cerrado la perspectiva casi no pesa: cuatro vueltas dejan el error por debajo del píxel
  for (let i = 0; i < 4; i++) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const p of SILUETA) {
      Q.subVectors(p, pos);
      const z = Q.dot(F) * t, x = Q.dot(D) / (z * aspecto), y = Q.dot(A) / z;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const s = Math.max((x1 - x0) / (h.x1 - h.x0), (y1 - y0) / (h.y1 - h.y0)), d = pos.distanceTo(mira);
    Q.copy(D).multiplyScalar(((x0 + x1) / 2 - ((h.x0 + h.x1) / 2) * s) * d * t * aspecto).addScaledVector(A, ((y0 + y1) / 2 - ((h.y0 + h.y1) / 2) * s) * d * t);
    mira.add(Q);
    pos.copy(mira).addScaledVector(F, -d * s);
  }
}

/** Gira la cámara alrededor de su punto de mira. `alza` va de -1 a 1 y se acota para no ver la peana por debajo. */
export function orbitar(pos: THREE.Vector3, mira: THREE.Vector3, giro: number, alza: number, esf: THREE.Spherical) {
  esf.setFromVector3(pos.sub(mira));
  const el = Math.PI / 2 - esf.phi;
  esf.theta += giro;
  esf.phi = Math.PI / 2 - (alza > 0 ? el + (Math.max(el, 62 * RAD) - el) * alza : el + (el - Math.min(el, 8 * RAD)) * alza);
  pos.setFromSpherical(esf).add(mira);
}
