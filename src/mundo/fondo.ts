// Expositor de la pared de hormigón, según la foto de la tienda: rótulo, barra con la colección y tres baldas.
// Las medidas salen de la perspectiva de la foto, tomando la barra a 1,78 m del suelo.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { int } from '../materials';
import { tela } from '../tejidos';
import { azar, lienzo, texturaLogo } from '../proceduralTextures';
import { Barras, caja, instancias, malla, matriz } from '../recursos';
import { FINAL } from '../trayectoria';
import { DOBLADA, GROSOR, type EnBarra } from './colgadas';
import type { Fisica, Pieza } from './fisica';
import { GORRA } from './prendas';

const PI2 = Math.PI / 2;
/** Barra: altura, separación de la pared y bajada hasta el cuello de la prenda. */
const BARRA = 1.78, VUELO = 0.41, CUELLO = 0.1275; // el gancho descansa en el canto de la barra
/** `x` de la sala que corresponde al punto desde el que se hizo la foto. */
const X0 = -2;
/** Montantes: los altos suben hasta un brazo anclado a la pared. */
const MONTANTES: [x: number, alto: boolean][] = [[-3.35, false], [-2.23, true], [-1.11, false], [0.01, true], [1.46, true]];

/** Dónde cuelga el plumífero: extremo derecho, de canto y algo abierto hacia la sala. */
export const PLUMIFERO = { x: FINAL.pos[0], giro: -1.13 };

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

export function expositor(raiz: THREE.Group, pared: number, techo: number, fisica: Fisica) {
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
  const ropa: Pieza[] = [];
  // La foto da el orden y el sitio aproximado; el grueso real de cada prenda, la separación
  const xs = COLECCION.map(([dx]) => Math.min(X0 + dx, x1Ropa)), gordo = COLECCION.map(([, corte]) => GROSOR[corte] + 0.004);
  for (let k = 0; k < 400; k++) for (let i = 1; i < xs.length; i++) {
    const falta = gordo[i - 1] + gordo[i] - (xs[i] - xs[i - 1]);
    if (falta > 0) { xs[i - 1] = Math.max(xs[i - 1] - falta / 2, x0Ropa); xs[i] = Math.min(xs[i] + falta / 2, x1Ropa); }
  }
  for (const [i, [, corte, de, color, mira = 1]] of COLECCION.entries()) {
    // Nadie las deja en formación: el giro va y viene por tramos, y dos vecinas nunca se separan tanto como para cruzarse
    const x = xs[i], y = BARRA - CUELLO, abre = 0.13 * Math.sin(i * 0.28 + 0.9) + 0.04 * Math.sin(i * 0.17), giro = mira * PI2 + abre;
    ropa.push({ corte, de, tono: color, percha: matriz(x, y, zBarra, giro + (r() - 0.5) * 0.03), m: matriz(x, y, zBarra, giro + (r() - 0.5) * 0.03, 0, [0.97 + r() * 0.05, 0.97 + r() * 0.06, 1]) });
  }
  fisica.perchero(raiz, ropa, int.perfil, new THREE.Vector3(0, 0, -1));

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
  // Doblada mide 5,4 cm de alto: la de debajo cede con el peso, y cada una queda apenas movida sobre la otra
  const doblada = (x: number, b: number, z: number, giro: number, ...colores: string[]) => {
    let alza = -0.001;
    colores.forEach((color, i) => { const k = i < colores.length - 1 ? 0.6 : 0.78; dobladas.push(en(x + i * 0.007, b, z - i * 0.006, giro + i * 0.1, [0.66 - i * 0.02, k, 0.74], alza + 0.027 * k)); alza += 0.054 * k - 0.002; tintes.push(color); });
  };
  // Arriba
  // De frente a la cámara, la visera se ve de canto y desaparece: todas giran hacia el mismo lado
  gorra(0.3, 2, 0.17, 0.42, '#33475a'); gorra(0.56, 2, 0.16, 0.5, '#4a3b30'); camu.push(en(0.92, 2, 0.17, 0.38)); gorra(1.21, 2, 0.16, 0.46, '#15171b');
  doblada(0.1, 2, 0.18, 0.1, '#d9d3c5');
  // En medio
  doblada(0.17, 1, 0.2, 0.05, '#d8cdb8'); gorra(0.43, 1, 0.17, 0.45, '#1a2230'); doblada(0.72, 1, 0.2, -0.12, '#5b4531'); doblada(0.98, 1, 0.19, -0.05, '#cbb68f', '#2b2521'); camu.push(en(1.24, 1, 0.17, 0.4));
  // Abajo
  gorros.push(en(0.2, 0, 0.2, 0.3)); lanas.push('#7f8388'); correas.push(en(0.47, 0, 0.24, 0.2)); doblada(0.72, 0, 0.2, 0.04, '#1d2740', '#161c2c'); gorra(1, 0, 0.17, 0.5, '#0e0f12'); gorros.push(en(1.29, 0, 0.19, 1.1, [1, 0.9, 1])); lanas.push('#4a1c20');
  // Gorro de punto: cuerpo vencido y vuelta doblada
  const gorro = new THREE.LatheGeometry([[0.088, 0], [0.099, 0.006], [0.101, 0.03], [0.098, 0.058], [0.09, 0.062], [0.091, 0.075], [0.084, 0.105], [0.062, 0.133], [0.03, 0.147], [0, 0.15]].map(([a, b]) => new THREE.Vector2(a, b)), 40);
  const pg = gorro.attributes.position;
  for (let i = 0; i < pg.count; i++) { const a = Math.atan2(pg.getX(i), pg.getZ(i)), y = pg.getY(i), k = 1 + 0.022 * Math.sin(a * 20) + 0.05 * Math.sin(a * 2 + 1) * (y / 0.15); pg.setXYZ(i, pg.getX(i) * k, y * (0.86 + 0.1 * Math.sin(a + 0.6)), pg.getZ(i) * k * 0.9); }
  gorro.computeVertexNormals();
  gorro.setAttribute('uv1', gorro.attributes.uv);
  // Cinturón enrollado: tres vueltas de tira de 4 mm, tachuelas en la de fuera y la hebilla en la punta
  const espiral = (a: number) => 0.056 - 0.0062 * (a / (Math.PI * 2)), tira = new THREE.BoxGeometry(1, 0.036, 0.0036, 120, 1, 1), pt = tira.attributes.position, tachuelas: THREE.Matrix4[] = [];
  for (let i = 0; i < pt.count; i++) { const a = (pt.getX(i) + 0.5) * Math.PI * 6, q = espiral(a) + pt.getZ(i); pt.setXYZ(i, Math.sin(a) * q, pt.getY(i) + 0.018, Math.cos(a) * q); }
  tira.computeVertexNormals();
  for (const m of correas) for (let i = 2; i < 26; i++) for (const y of [0.01, 0.026]) { const a = (i / 26) * Math.PI * 2, q = espiral(a) + 0.0018; tachuelas.push(m.clone().multiply(matriz(Math.sin(a) * q, y, Math.cos(a) * q, a, 0, [1, 1, 0.55]))); }
  const aro = (w: number, h: number) => new THREE.Shape([[-w, -h], [w, -h], [w, h], [-w, h]].map(([a, b]) => new THREE.Vector2(a, b))), marco = aro(0.021, 0.024);
  marco.holes.push(aro(0.015, 0.0185));
  const hebilla = new THREE.ExtrudeGeometry(marco, { depth: 0.003, bevelSize: 0.0012, bevelThickness: 0.0012, bevelSegments: 2 }).translate(-0.012, 0.0265, 0.0575);

  /* Sombra de contacto: lo que está a un dedo de la balda no lo resuelven ni la oclusión de pantalla ni el mapa de sombras */
  const mancha = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, fog: false, map: lienzo(64, 64, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(0,0,0,.72)'); g.addColorStop(0.45, 'rgba(0,0,0,.4)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }) });
  const plancha = new THREE.PlaneGeometry(1, 1).rotateX(-PI2), bajo = (l: THREE.Matrix4[], w: number, d: number, z = 0) => l.map((m) => { const { x, y, z: z0 } = new THREE.Vector3().setFromMatrixPosition(m), g = new THREE.Euler().setFromRotationMatrix(m, 'YXZ').y; return matriz(x + Math.sin(g) * z, Math.max(...ALTURAS.filter((a) => y > a - 0.01)) + 0.0012, z0 + Math.cos(g) * z, g, 0, [w, 1, d]); });
  const contacto = instancias(plancha, mancha, [...bajo([...gorras, ...camu], 0.29, 0.4, 0.045), ...bajo(dobladas, 0.31, 0.27), ...bajo(gorros, 0.29, 0.27), ...bajo(correas, 0.17, 0.17)]);
  contacto.castShadow = contacto.receiveShadow = false;
  raiz.add(contacto);
  raiz.add(
    instancias(GORRA, tela.lona(), gorras, tonos), instancias(GORRA, tela.lona({ map: camuflaje() }), camu),
    instancias(DOBLADA, tela.punto({ vertexColors: true }), dobladas, tintes), instancias(gorro, tela.punto(), gorros, lanas),
    instancias(tira, int.soporte, correas), instancias(hebilla, int.herraje, correas), instancias(new THREE.SphereGeometry(0.0034, 8, 6), int.herraje, tachuelas),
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
