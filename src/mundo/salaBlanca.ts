// Sala blanca según la foto real: costillas de acero que siguen un panel cóncavo, barra, espejo enrasado y columnas de fundición.
// El tramo recto de cada costilla va junto al muro y sus dos curvas salen hacia la sala.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { int } from '../materials';
import { Barras, alisar, caja, instancias, malla, matriz } from '../recursos';
import reflejoVert from '../shaders/reflejo.vert?raw';

/** Costilla en metros: lo que sobresale, su alto, el radio de las curvas, la separación entre las dos pletinas, su canto y su ancho. */
const VUELO = 0.65, ALTO = 3.15, RADIO = 0.57, DOBLE = 0.18, CANTO = 0.042, ANCHO = 0.052;
/** Módulos iguales a lo largo del muro, desde el pórtico rojo hasta el pilar de hormigón. */
export const MODULO = { z: -6.35, paso: 0.9, n: 6 };
/** Barra de colgar: altura y distancia al muro. */
export const BARRA = { y: 1.95, vuelo: 0.42 };
/** Módulo del muro derecho que ocupa el espejo: desde el acceso refleja el banco rojo. */
export const ESPEJO = 2;

const PI2 = Math.PI / 2, PLANO = VUELO - RADIO, ARCO = PI2 * RADIO, RECTO = ALTO - 2 * RADIO, LARGO = 2 * (PLANO + ARCO) + RECTO;

/** Punto del perfil a `s` metros del extremo de abajo y a `d` de su cara exterior, con x = distancia al muro. */
function punto(s: number, d: number): THREE.Vector2 {
  if (s > LARGO / 2) { const p = punto(LARGO - s, d); return p.setY(ALTO - p.y); }
  if (s < PLANO) return new THREE.Vector2(VUELO - s, d);
  const a = Math.min((s - PLANO) / RADIO, PI2), r = RADIO - d;
  return new THREE.Vector2(RADIO - r * Math.sin(a), RADIO - r * Math.cos(a) + Math.max(0, s - PLANO - ARCO));
}
const tira = (s0: number, s1: number, d: number) => {
  const n = Math.max(1, Math.ceil((s1 - s0) / 0.03));
  return Array.from({ length: n + 1 }, (_, i) => punto(s0 + ((s1 - s0) * i) / n, d));
};
const marco = (s0: number, s1: number, d0: number, d1: number) => [...tira(s0, s1, d0), ...tira(s0, s1, d1).reverse()];

function costilla() {
  const canto = { bevelSize: 0.003, bevelOffset: -0.003, bevelThickness: 0.003, bevelSegments: 1 }; // un solo paso: con más, el alisado redondea la pletina y parece tubo
  const forma = new THREE.Shape(marco(0, LARGO, 0, DOBLE));
  // Separadores: uno a media curva y cuatro en el tramo recto. Entre ellos queda el hueco
  const topes = [0.75, 1.2, 1.65, 2.1].map((y) => PLANO + ARCO + y - RADIO), media = PLANO + ARCO / 2;
  const cortes = [CANTO / 2, media, ...topes, LARGO - media, LARGO - CANTO / 2];
  for (let i = 1; i < cortes.length; i++) forma.holes.push(new THREE.Path(marco(cortes[i - 1] + CANTO / 2, cortes[i] - CANTO / 2, CANTO, DOBLE - CANTO)));
  const g = alisar(new THREE.ExtrudeGeometry(forma, { depth: ANCHO - 0.006, ...canto })).translate(0, 0, 0.003 - ANCHO / 2);

  // Escuadra triangular que lleva la barra
  const { y, vuelo } = BARRA, a = DOBLE - 0.01, b = vuelo + 0.03;
  const escuadra = new THREE.Shape([[a, y - 0.2], [b, y - 0.035], [b, y + 0.022], [a, y + 0.03]].map(([u, v]) => new THREE.Vector2(u, v)));
  escuadra.holes.push(new THREE.Path([[a + 0.03, y - 0.14], [a + 0.03, y], [b - 0.06, y - 0.008]].map(([u, v]) => new THREE.Vector2(u, v))));
  const e = alisar(new THREE.ExtrudeGeometry(escuadra, { depth: 0.012, ...canto })).translate(0, 0, -0.006);

  // El cepillado del acero sigue la curva
  const t = mergeGeometries([g, e])!, p = t.attributes.position, uv = t.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), arriba = p.getY(i) > ALTO / 2, h = arriba ? ALTO - p.getY(i) : p.getY(i);
    const [s, d] = x > RADIO ? [VUELO - x, h] : h > RADIO ? [PLANO + ARCO + h - RADIO, x]
      : [PLANO + RADIO * Math.atan2(RADIO - x, RADIO - h), RADIO - Math.hypot(RADIO - x, RADIO - h)];
    uv.setXY(i, arriba ? LARGO - s : s, d + p.getZ(i));
  }
  return t;
}

/** Panel blanco liso que recorre el muro con la misma curva que las costillas. */
function concavo(largo: number) {
  const linea = tira(0, LARGO, 0.006), g = new THREE.PlaneGeometry(1, 1, linea.length - 1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) { const n = i % linea.length; p.setXYZ(i, linea[n].x, linea[n].y, i < linea.length ? 0 : -largo); }
  g.computeVertexNormals();
  return g;
}

/** Monta los dos muros de percheros. Devuelve el espejo. */
export function percheros(raiz: THREE.Group, X: number, luz: THREE.Material) {
  const { z: z0, paso, n } = MODULO, fin = z0 - paso * n, z = (k: number) => z0 - paso * k;
  const costillas: THREE.Matrix4[] = [], luces: THREE.Matrix4[] = [], barras = new Barras();
  for (const lado of [-1, 1]) {
    const giro = lado > 0 ? Math.PI : 0, frente = lado * (X - VUELO), bx = lado * (X - BARRA.vuelo);
    for (let k = 0; k <= n; k++) costillas.push(matriz(lado * X, 0, z(k), giro));
    for (let k = 0; k < n; k++) luces.push(matriz(frente, ALTO - 0.05, z(k + 0.5), -lado * PI2, 0, [paso - ANCHO, 0.085, 1]));
    const ini = -6.14, largo = ini + 11.8;
    raiz.add(malla(concavo(largo).applyMatrix4(matriz(lado * X, 0, lado > 0 ? ini - largo : ini, giro)), int.panel));
    raiz.add(caja(0.02, 0.075, z0 - fin, int.inox, frente - lado * 0.004, 0, (z0 + fin) / 2)); // zócalo corrido
    // La barra se interrumpe donde está el espejo
    for (const [a, b] of lado > 0 ? [[0, ESPEJO], [ESPEJO + 1, n]] : [[0, n]]) barras.barra([bx, BARRA.y, z(a) + 0.04], [bx, BARRA.y, z(b) - 0.04], 0.028);
  }
  const tiras = instancias(new THREE.PlaneGeometry(1, 1), luz, luces);
  tiras.castShadow = false;
  raiz.add(instancias(costilla(), int.inox, costillas), barras.crear(int.inox, true), tiras);

  // Dos hojas sin marco, a ras de las costillas. Comparten plano y, por tanto, una sola pasada de reflejo
  const ancho = paso - ANCHO - 0.012, hojas = [0.36, 0.64].map((f, i) => new THREE.PlaneGeometry(ancho * f - 0.004, ALTO).translate((i ? 0.18 : -0.32) * ancho, ALTO / 2, 0));
  const espejo = new Reflector(mergeGeometries(hojas)!, {
    textureWidth: 1024, textureHeight: 1024, multisample: 4, clipBias: 0.002, color: '#eef3f1',
    shader: {
      name: 'Espejo',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uFuerza: { value: 0 } },
      vertexShader: reflejoVert,
      fragmentShader: 'uniform sampler2D tDiffuse; uniform vec3 color; uniform float uFuerza; varying vec4 vProy;\nvoid main() { gl_FragColor = vec4(min(texture2DProj(tDiffuse, vProy).rgb, vec3(8.0)) * color, uFuerza); }',
    },
  });
  (espejo.material as THREE.Material).transparent = true;
  espejo.rotation.y = -PI2;
  espejo.position.set(X - VUELO - 0.01, 0, z(ESPEJO + 0.5));
  raiz.add(espejo, caja(0.02, ALTO, ancho, int.cromo, X - VUELO + 0.002, 0, z(ESPEJO + 0.5)));
  return espejo;
}

/** Columna de fundición: pedestal ochavado con plafones y rosetas, basa de toros, fuste estriado y capitel de anillos. */
export function columnaEstriada() {
  const torno = (perfil: number[][], lados: number) => new THREE.LatheGeometry(perfil.map(([r, y]) => new THREE.Vector2(r, y)), lados);
  const OCHAVO = 1 / Math.cos(Math.PI / 8); // de apotema a radio
  const pedestal = torno([[0.195, 0], [0.195, 0.09], [0.18, 0.105], [0.18, 0.13], [0.16, 0.15], [0.16, 0.7], [0.172, 0.715], [0.172, 0.735], [0.19, 0.76], [0.19, 0.8], [0.168, 0.815], [0.168, 0.86], [0, 0.86]]
    .map(([r, y]) => [r * OCHAVO, y]), 8).rotateY(Math.PI / 8).scale(1, 1.09, 1);

  const ESTRIAS = 20, y0 = 1.09, y1 = 2.95;
  const fuste = torno([[0.158, 0.86], [0.17, 0.872], [0.176, 0.892], [0.17, 0.912], [0.146, 0.922], [0.14, 0.945], [0.15, 0.958], [0.153, 0.972], [0.148, 0.986], [0.126, 0.996], [0.118, 1.02], [0.112, 1.05],
    [0.112, 1.09], [0.112, 1.12], [0.102, y1 - 0.03], [0.102, y1], [0.112, 2.965], [0.116, 2.98], [0.11, 2.995], [0.103, 3.005], [0.103, 3.07], [0.124, 3.09], [0.128, 3.105], [0.122, 3.12], [0.146, 3.18], [0.15, 3.2], [0.15, 3.25], [0.118, 3.265], [0.118, 3.95]]
    .map(([r, y]) => [r, y < 1.09 ? 0.937 + (y - 0.86) * 0.665 : y]), ESTRIAS * 8);
  const p = fuste.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    if (y <= y0 + 1e-4 || y >= y1 - 1e-4) continue;
    const r = Math.hypot(p.getX(i), p.getZ(i)), k = 1 - (0.012 * Math.abs(Math.sin((ESTRIAS / 2) * Math.atan2(p.getX(i), p.getZ(i)))) ** 0.7) / r;
    p.setXYZ(i, p.getX(i) * k, y, p.getZ(i) * k);
  }

  // Plafón en relieve y roseta en cada ochava
  const rect = (w: number, a: number, b: number) => [[-w, a], [w, a], [w, b], [-w, b]].map(([x, y]) => new THREE.Vector2(x, y));
  const plafon = new THREE.Shape(rect(0.05, 0.19, 0.57));
  plafon.holes.push(new THREE.Path(rect(0.036, 0.204, 0.556)));
  const caras = Array.from({ length: 8 }, (_, i) => [
    new THREE.ExtrudeGeometry(plafon, { depth: 0.003, bevelSize: 0.003, bevelThickness: 0.004, bevelSegments: 2 }),
    new THREE.SphereGeometry(0.021, 12, 8).scale(1, 1, 0.45).translate(0, 0.635, 0),
    new THREE.TorusGeometry(0.026, 0.004, 6, 16).translate(0, 0.635, 0),
  ].map((g) => g.scale(1, 1.09, 1).translate(0, 0, 0.16).rotateY((i * Math.PI) / 4))).flat();
  return mergeGeometries([pedestal, fuste, ...caras].map((g) => { const c = toCreasedNormals(g, 0.6); c.deleteAttribute('uv'); return c; }))!.scale(0.86, 1, 0.86);
}
