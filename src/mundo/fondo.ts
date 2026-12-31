// Expositor de la pared de hormigón, según la foto de la tienda: rótulo, barra con la colección y tres baldas.
// Las medidas salen de la perspectiva de la foto, tomando la barra a 1,78 m del suelo.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canale, int, mecer, tela } from '../materials';
import { azar, lienzo, texturaLogo } from '../proceduralTextures';
import { Barras, caja, instancias, malla, matriz } from '../recursos';
import { COLGADA, GANCHO, GROSOR, HERRAJE, HOMBROS, PINZAS, type EnBarra } from './colgadas';
import { DOBLADA, GORRA } from './prendas';

const PI2 = Math.PI / 2;
/** Barra: altura, separación de la pared y bajada hasta el cuello de la prenda. */
const BARRA = 1.78, VUELO = 0.41, CUELLO = 0.123;
/** `x` de la sala que corresponde al punto desde el que se hizo la foto. */
const X0 = -2;
/** Montantes: los altos suben hasta un brazo anclado a la pared. */
const MONTANTES: [x: number, alto: boolean][] = [[-3.35, false], [-2.23, true], [-1.11, false], [0.01, true], [1.46, true]];

/** Dónde cuelga el plumífero: extremo derecho, de canto y algo abierto hacia la sala. */
export const PLUMIFERO = { x: X0 + 1.95, y: BARRA - CUELLO, vuelo: VUELO, giro: -1.13 };

/** La colección, de izquierda a derecha: distancia desde X0, corte, color y lado hacia el que mira el frente. */
const COLECCION: [x: number, corte: EnBarra, tela: 'punto' | 'denim' | 'borrego', color: string, mira?: 1 | -1][] = [
  // A la izquierda de lo que se ve en la foto, con los mismos tonos
  [-1.27, 'hoodieB', 'punto', '#17171a'], [-1.15, 'sudadera', 'punto', '#cfc3b2', -1], [-1.03, 'vaquero', 'denim', '#5a6f86'], [-0.91, 'hoodieC', 'punto', '#4a4b4e'], [-0.79, 'camisetaB', 'punto', '#e6e3dd'], [-0.67, 'jersey', 'punto', '#b9a486', -1],
  [-0.55, 'hoodieB', 'punto', '#3b2c22'], [-0.43, 'vaqueroB', 'denim', '#23262c'], [-0.33, 'sudadera', 'punto', '#8e8f90'], [-0.13, 'hoodieC', 'punto', '#101013', -1], [-0.02, 'camisetaB', 'punto', '#0e0f13'],
  // Lo que se ve en la foto
  [0.08, 'sudadera', 'punto', '#14161c'], [0.19, 'vaqueroB', 'denim', '#b0b2a4'], [0.285, 'sudadera', 'punto', '#dddbd7'], [0.385, 'hoodieC', 'punto', '#4d392b'], [0.455, 'vaquero', 'denim', '#3f3d31', -1], [0.52, 'hoodieB', 'punto', '#1e1713'],
  [0.605, 'vaquero', 'denim', '#a08a66'], [0.695, 'hoodieB', 'punto', '#dcc8b9', -1], [0.8, 'hoodieC', 'punto', '#101013'], [0.875, 'sudadera', 'borrego', '#2a2b31'], [0.975, 'jersey', 'punto', '#d3c8b6'], [1.055, 'hoodieB', 'punto', '#434448'],
  [1.145, 'jersey', 'punto', '#cabda8', -1], [1.235, 'vaqueroB', 'denim', '#2c3a50'], [1.34, 'hoodieC', 'punto', '#d76793'], [1.43, 'hoodieB', 'punto', '#4b2430'], [1.53, 'sudadera', 'punto', '#d8d8d8'], [1.6, 'camisetaB', 'punto', '#142038'],
  [1.675, 'vaquero', 'denim', '#56697b'], [1.775, 'hoodieB', 'punto', '#c9c6c2', -1],
];

/** Camuflaje de las gorras: manchas en cuatro tonos. */
const camuflaje = () => {
  const r = azar(23);
  const t = lienzo(256, 256, (c, w, h) => {
    c.fillStyle = '#96866a'; c.fillRect(0, 0, w, h);
    for (const [tono, n] of [['#8d7a58', 26], ['#5d5a41', 20], ['#38301f', 13]] as const) {
      c.fillStyle = tono;
      for (let i = 0; i < n; i++) { c.beginPath(); const x = r() * w, y = r() * h; for (let k = 0; k < 9; k++) c.lineTo(x + Math.cos(k * 0.7) * (8 + r() * 24), y + Math.sin(k * 0.7) * (5 + r() * 14)); c.fill(); }
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3.4, 3.4);
  return t;
};

export function expositor(raiz: THREE.Group, pared: number, techo: number) {
  const [x0Ropa, x1Ropa] = [MONTANTES[0][0] + 0.07, PLUMIFERO.x - 0.29];
  const r = azar(41), zBarra = pared + VUELO;

  /* ---- Estructura: perfil cuadrado de 3 cm, abierta ---- */
  const perfil = new Barras(), [x0, x1] = [MONTANTES[0][0], MONTANTES[MONTANTES.length - 1][0]];
  perfil.barra([x0 - 0.015, BARRA, zBarra], [x1 + 0.015, BARRA, zBarra], 0.012, 0.03);
  const placas: THREE.Matrix4[] = [];
  for (const [x, alto] of MONTANTES) {
    const h = alto ? 2.28 : BARRA - 0.015;
    perfil.barra([x, 0.006, zBarra], [x, h, zBarra], 0.03);
    placas.push(matriz(x, 0.004, zBarra, 0, 0, [0.07, 0.008, 0.07]));
    if (alto) {
      perfil.barra([x, h - 0.015, zBarra + 0.015], [x, h - 0.015, pared], 0.03);
      placas.push(matriz(x, h - 0.015, pared + 0.004, 0, 0, [0.06, 0.06, 0.008]));
    }
  }
  raiz.add(perfil.crear(int.perfil), instancias(new THREE.BoxGeometry(1, 1, 1), int.perfil, placas));

  /* ---- Ropa ---- */
  const lotes = new Map<string, { corte: EnBarra; de: 'punto' | 'denim' | 'borrego'; m: THREE.Matrix4[]; tono: string[] }>();
  const perchas: THREE.Matrix4[] = [], ganchos: THREE.Matrix4[] = [], pinzas: THREE.Matrix4[] = [];
  // La foto da el orden y el sitio aproximado; el grueso real de cada prenda, la separación
  const xs = COLECCION.map(([dx]) => Math.min(X0 + dx, x1Ropa)), gordo = COLECCION.map(([, corte]) => GROSOR[corte] + 0.004);
  for (let k = 0; k < 400; k++) for (let i = 1; i < xs.length; i++) {
    const falta = gordo[i - 1] + gordo[i] - (xs[i] - xs[i - 1]);
    if (falta > 0) { xs[i - 1] = Math.max(xs[i - 1] - falta / 2, x0Ropa); xs[i] = Math.min(xs[i] + falta / 2, x1Ropa); }
  }
  for (const [i, [, corte, de, color, mira = 1]] of COLECCION.entries()) {
    const x = xs[i], y = BARRA - CUELLO, recta = matriz(x, y, zBarra, mira * PI2 + (r() - 0.5) * 0.08);
    ganchos.push(recta);
    (de === 'denim' ? pinzas : perchas).push(recta);
    const k = `${corte}${de}`, lote = lotes.get(k) ?? { corte, de, m: [], tono: [] };
    lote.m.push(matriz(x, y, zBarra, mira * PI2 + (r() - 0.5) * 0.06, 0, [0.97 + r() * 0.05, 0.97 + r() * 0.06, 1]));
    lote.tono.push(color);
    lotes.set(k, lote);
  }
  const telas = { punto: canale(mecer(tela.punto({ vertexColors: true, sheen: 0.12, sheenRoughness: 0.7 }), 0.12)), denim: mecer(tela.denim({ vertexColors: true }), 0.12), borrego: mecer(tela.borrego({ vertexColors: true, sheen: 0.2 }), 0.1) };
  for (const { corte, de, m, tono } of lotes.values()) raiz.add(instancias(COLGADA[corte], telas[de], m, tono), instancias(HERRAJE[corte], int.perfil, m));
  raiz.add(instancias(HOMBROS, int.soporte, perchas), instancias(GANCHO, int.perfil, ganchos), instancias(PINZAS, int.perfil, pinzas));

  /* ---- Rótulo: caja lacada de 10 cm separada del muro, con el logotipo hacia la derecha ---- */
  const logo = malla(new THREE.PlaneGeometry(1.3, 0.244), new THREE.MeshBasicMaterial({
    map: texturaLogo('#ffffff'), transparent: true, depthWrite: false, fog: false, color: new THREE.Color('#d2f0ff').multiplyScalar(1.6),
  }), X0 + 1.205, 2.25, pared + 0.1265);
  logo.castShadow = logo.receiveShadow = false;
  raiz.add(malla(new RoundedBoxGeometry(1.735, 0.31, 0.1, 3, 0.008), int.rotulo, X0 + 1.031, 2.253, pared + 0.075), logo);
  for (const x of [0.4, 1.66]) raiz.add(caja(0.05, 0.05, 0.03, int.negro, X0 + x, 2.23, pared + 0.013));

  /* ---- Tres baldas metálicas entre los dos últimos montantes ---- */
  const [b0, b1] = [0.03, 1.44], fondoB = 0.385, zB = pared + fondoB / 2 + 0.004, ALTURAS = [0.86, 1.165, 1.47];
  for (const y of ALTURAS) {
    raiz.add(caja(b1 - b0, 0.006, fondoB, int.aceroOscuro, (b0 + b1) / 2, y - 0.006, zB), caja(b1 - b0, 0.026, 0.012, int.aceroOscuro, (b0 + b1) / 2, y - 0.026, zB + fondoB / 2));
    for (const x of [b0 + 0.12, b1 - 0.12]) raiz.add(caja(0.012, 0.02, fondoB, int.aceroOscuro, x, y - 0.026, zB));
  }

  /* ---- Gorras, gorros, cinturones y prendas dobladas ---- */
  const gorras: THREE.Matrix4[] = [], tonos: string[] = [], camu: THREE.Matrix4[] = [], dobladas: THREE.Matrix4[] = [], tintes: string[] = [], gorros: THREE.Matrix4[] = [], lanas: string[] = [], correas: THREE.Matrix4[] = [];
  const en = (x: number, balda: number, z: number, giro: number, s: [number, number, number] = [1, 1, 1], alza = 0) => matriz(x, ALTURAS[balda] + alza, pared + z, giro, 0, s);
  const gorra = (x: number, b: number, z: number, giro: number, color: string) => { gorras.push(en(x, b, z, giro)); tonos.push(color); };
  const doblada = (x: number, b: number, z: number, giro: number, color: string, piso = 0) => { dobladas.push(en(x, b, z, giro, [0.62, 0.7, 0.72], 0.02 + piso * 0.037)); tintes.push(color); };
  // Arriba
  gorra(0.3, 2, 0.24, -0.5, '#33475a'); gorra(0.53, 2, 0.22, -0.7, '#4a3b30'); camu.push(en(0.92, 2, 0.21, -0.55)); gorra(1.24, 2, 0.2, -0.3, '#15171b');
  doblada(0.1, 2, 0.18, 0.1, '#d9d3c5');
  // En medio
  doblada(0.17, 1, 0.2, 0.05, '#d8cdb8'); gorra(0.44, 1, 0.24, -0.6, '#1a2230'); doblada(0.72, 1, 0.2, -0.12, '#5b4531'); doblada(0.99, 1, 0.19, 0.08, '#cbb68f'); doblada(0.98, 1, 0.19, -0.05, '#2b2521', 1); camu.push(en(1.27, 1, 0.21, -0.35));
  // Abajo
  gorros.push(en(0.2, 0, 0.2, 0.3)); lanas.push('#7f8388'); correas.push(en(0.47, 0, 0.24, 0.2)); doblada(0.72, 0, 0.2, 0.18, '#1d2740'); doblada(0.73, 0, 0.2, 0.02, '#161c2c', 1); gorra(1.02, 0, 0.22, -0.65, '#0e0f12'); gorros.push(en(1.29, 0, 0.19, 1.1, [1, 0.9, 1])); lanas.push('#4a1c20');
  // Gorro de punto: cuerpo vencido y vuelta doblada
  const gorro = new THREE.LatheGeometry([[0.088, 0], [0.099, 0.006], [0.101, 0.03], [0.098, 0.058], [0.09, 0.062], [0.091, 0.075], [0.084, 0.105], [0.062, 0.133], [0.03, 0.147], [0, 0.15]].map(([a, b]) => new THREE.Vector2(a, b)), 40);
  const pg = gorro.attributes.position;
  for (let i = 0; i < pg.count; i++) { const a = Math.atan2(pg.getX(i), pg.getZ(i)), y = pg.getY(i), k = 1 + 0.022 * Math.sin(a * 20) + 0.05 * Math.sin(a * 2 + 1) * (y / 0.15); pg.setXYZ(i, pg.getX(i) * k, y * (0.86 + 0.1 * Math.sin(a + 0.6)), pg.getZ(i) * k * 0.9); }
  gorro.computeVertexNormals();
  gorro.setAttribute('uv1', gorro.attributes.uv);
  // Cinturón enrollado con tachuelas
  const rollo = new THREE.CylinderGeometry(0.052, 0.052, 0.042, 40, 1, true).translate(0, 0.021, 0), tachuelas: THREE.Matrix4[] = [];
  for (const m of correas) for (let i = 0; i < 26; i++) for (const y of [0.012, 0.031]) { const a = (i / 26) * Math.PI * 2; tachuelas.push(m.clone().multiply(matriz(Math.sin(a) * 0.053, y, Math.cos(a) * 0.053))); }
  const cuero = int.soporte.clone(); cuero.side = THREE.DoubleSide; cuero.onBeforeCompile = int.soporte.onBeforeCompile; cuero.customProgramCacheKey = int.soporte.customProgramCacheKey;
  raiz.add(
    instancias(GORRA, tela.lona(), gorras, tonos), instancias(GORRA, tela.lona({ map: camuflaje() }), camu),
    instancias(DOBLADA, tela.punto({ sheen: 0.12 }), dobladas, tintes), instancias(gorro, tela.punto({ sheen: 0.12 }), gorros, lanas),
    instancias(rollo, cuero, correas), instancias(new THREE.SphereGeometry(0.0042, 8, 6), int.cromo, tachuelas),
  );

  /* ---- Enchufe doble bajo las baldas ---- */
  const ex = X0 + 3.05, ey = 0.315;
  raiz.add(malla(new RoundedBoxGeometry(0.152, 0.082, 0.01, 2, 0.004), int.blanco, ex, ey, pared + 0.005));
  for (const s of [-1, 1]) {
    raiz.add(malla(new THREE.TorusGeometry(0.024, 0.0028, 8, 28), int.blanco, ex + s * 0.036, ey, pared + 0.0105), malla(new THREE.CircleGeometry(0.0225, 24), int.aceroOscuro, ex + s * 0.036, ey, pared + 0.0106));
    for (const q of [-1, 1]) raiz.add(malla(new THREE.CircleGeometry(0.0032, 10), int.negro, ex + s * 0.036 + q * 0.0095, ey, pared + 0.0112));
  }

  /* ---- Raíl negro con proyectores orientados a la ropa ---- */
  const carril = new Barras(), zr = pared + 2.15;
  carril.barra([-3.3, techo - 0.05, zr], [2.6, techo - 0.05, zr], 0.035);
  for (const x of [-2.75, -1.45, -0.35, 0.9, 2.2]) carril.barra([x, techo - 0.1, zr], [x + 0.05, techo - 0.26, zr - 0.13], 0.085);
  raiz.add(carril.crear(int.negro, true));
}
