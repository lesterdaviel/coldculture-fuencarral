// Interior: zona roja (0 a -6), sala blanca (-6 a -12) y fondo de hormigón (-12 a -17).
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import type { Caja } from '../logica';
import { int, muestra } from '../materials';
import { tela } from '../tejidos';
import { RUIDO_GLSL, azar } from '../proceduralTextures';
import { Barras, alisar, caja, fundir, instancias, malla, matriz, plano, uvCaja } from '../recursos';
import productos from '../data/products.json';
import { instalacionAltavoces } from './altavoces';
import { FIBRA, GANCHO, GROSOR, HOMBROS, type EnBarra } from './colgadas';
import { crearFisica, type CuerpoColgado, type Pieza } from './fisica';
import { PLUMIFERO, expositor } from './fondo';
import { BARRA, MODULO, columnaEstriada, percheros } from './salaBlanca';
import { DOBLADA, crearPrenda, niveles, type Producto } from './prendas';
import pantallaVert from '../shaders/pantalla.vert?raw';
import pantallaFrag from '../shaders/pantalla.frag?raw';
import reflejoVert from '../shaders/reflejo.vert?raw';
import reflejoFrag from '../shaders/reflejo.frag?raw';

const X = 3.88;      // cara interior de los muros
const TECHO = 3.95;
const Z_ROJO = -6, Z_HORMIGON = -12, Z_FIN = -16.65;

/** Una prenda de la colección colocada en la tienda, con el encuadre desde el que se mira. */
export interface Expuesta {
  producto: Producto;
  malla: THREE.Mesh;
  /** Lo que ocupa en reposo: el encuadre no depende del vaivén. */
  caja: THREE.Box3;
  cuerpo: CuerpoColgado;
  /** Volumen invisible para el puntero, más generoso que la prenda. */
  zona: THREE.Mesh;
  centro: THREE.Vector3;
  vista: THREE.Vector3;
}

const GAMA = ['#17171a', '#ece9e0', '#8a8f96', '#c2281f', '#31425c', '#5d5b46', '#d9a3ab', '#232326', '#bdb9b0'];

type Sitio = { pos: [number, number, number]; giro: number; vista: [number, number, number] };
const SITIOS: Record<string, Sitio> = {
  'escaparate': { pos: [-1.75, 1.62, -1.05], giro: 0, vista: [-1.75, 1.45, 1.25] },
  'perchero-1': { pos: [-2.9, 1.81, -7.7], giro: Math.PI / 2, vista: [-1.1, 1.59, -7.9] },
  'perchero-2': { pos: [2.9, 1.81, -7.7], giro: -Math.PI / 2, vista: [1.1, 1.59, -7.9] },
  'perchero-3': { pos: [-2.9, 1.81, -10.4], giro: Math.PI / 2, vista: [-1.1, 1.59, -10.4] },
  'banco': { pos: [0, 0.99, -8.62], giro: 0.35, vista: [0.25, 1.45, -7.45] },
  // Se mira algo desde la izquierda, sin que las prendas vecinas lo tapen
  'fondo': { pos: [PLUMIFERO.x, PLUMIFERO.y, Z_FIN + PLUMIFERO.vuelo], giro: PLUMIFERO.giro, vista: [-0.7, 1.5, -14.3] },
};

/** Cuánto se deja girar cada prenda elegida, en radianes: en los brazos y en el fondo hay otras justo detrás. */
const GIRO: Record<string, number> = { escaparate: 0.7, banco: Math.PI, fondo: 0.04 };

export function crearTienda(colisiones: Caja[]) {
  const raiz = new THREE.Group();
  const r = azar(7);
  const solido = (x0: number, x1: number, z0: number, z1: number, alto: number, opaca = true) =>
    colisiones.push({ x0, x1, z0, z1, alto, opaca });

  /* ---- Envolvente ---- */
  const PI2 = Math.PI / 2;
  const tramo = (z0: number, z1: number, mat: THREE.Material) => {
    const l = z0 - z1, c = (z0 + z1) / 2;
    raiz.add(plano(l, TECHO, mat, -X, TECHO / 2, c, 0, PI2), plano(l, TECHO, mat, X, TECHO / 2, c, 0, -PI2));
  };
  tramo(-0.42, Z_ROJO, int.rojo);
  tramo(Z_ROJO, Z_HORMIGON, int.blanco);
  tramo(Z_HORMIGON, Z_FIN, int.hormigon);
  raiz.add(plano(X * 2, TECHO, int.hormigon, 0, TECHO / 2, Z_FIN));

  const suelo = plano(X * 2, -Z_ROJO, int.rojoSuelo, 0, 0.004, Z_ROJO / 2, -PI2);
  raiz.add(suelo);
  raiz.add(plano(X * 2, Z_ROJO - Z_FIN, int.microcemento, 0, 0.003, (Z_ROJO + Z_FIN) / 2, -PI2));
  raiz.add(plano(X * 2, -Z_ROJO - 0.4, int.rojoMate, 0, TECHO, (Z_ROJO - 0.4) / 2, PI2)); // empieza detrás de la fachada: hasta z = 0 asomaba por el panel del rótulo
  raiz.add(plano(X * 2, Z_ROJO - Z_HORMIGON, int.blanco, 0, TECHO, (Z_ROJO + Z_HORMIGON) / 2, PI2));
  raiz.add(plano(X * 2, Z_HORMIGON - Z_FIN, int.negro, 0, TECHO, (Z_HORMIGON + Z_FIN) / 2, PI2));

  // Reflejo planar de la resina roja. Se apaga lejos de la puerta para ahorrar una pasada completa.
  const espejo = new Reflector(new THREE.PlaneGeometry(X * 2, -Z_ROJO), {
    color: '#ff6a58', textureWidth: 1024, textureHeight: 1024, multisample: 0, clipBias: 0.002,
    shader: {
      name: 'ReflejoResina',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uFuerza: { value: 0 }, uMuestra: muestra },
      vertexShader: reflejoVert, fragmentShader: RUIDO_GLSL + reflejoFrag,
    },
  });
  Object.assign(espejo.material, { transparent: true, depthWrite: false });
  espejo.rotation.x = -PI2;
  espejo.position.set(0, 0.012, Z_ROJO / 2);
  raiz.add(espejo);

  /* ---- Pórtico rojo redondeado entre la zona roja y la sala blanca ---- */
  const marco = new THREE.Shape();
  marco.moveTo(-X, 0); marco.lineTo(-X, TECHO); marco.lineTo(X, TECHO); marco.lineTo(X, 0); marco.lineTo(3.2, 0);
  marco.lineTo(3.2, 2.5); marco.quadraticCurveTo(3.2, 3.45, 2.25, 3.45);
  marco.lineTo(-2.25, 3.45); marco.quadraticCurveTo(-3.2, 3.45, -3.2, 2.5); marco.lineTo(-3.2, 0);
  marco.closePath();
  raiz.add(malla(uvCaja(alisar(new THREE.ExtrudeGeometry(marco, {
    depth: 0.34, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 5, curveSegments: 18,
  }))), int.rojo, 0, 0, Z_ROJO - 0.2));
  solido(-X, -3.2, Z_ROJO - 0.25, Z_ROJO + 0.2, 4);
  solido(3.2, X, Z_ROJO - 0.25, Z_ROJO + 0.2, 4);

  /* ---- Techo: paneles retroiluminados ---- */
  const paneles: THREE.Matrix4[] = [], tonos: string[] = [];
  for (const z of [-1.35, -3.15, -4.95]) for (const x of [-2.35, 0, 2.35]) { paneles.push(matriz(x, TECHO - 0.05, z, 0, PI2, [1.85, 1.35, 1])); tonos.push('#ffece6'); }
  for (const z of [-7.1, -8.6, -10.1, -11.4]) for (const x of [-2.35, 0, 2.35]) { paneles.push(matriz(x, TECHO - 0.05, z, 0, PI2, [1.8, z < -11 ? 0.85 : 1.1, 1])); tonos.push(z > -8 ? '#ffe3dc' : '#fdfbff'); }
  const panelMat = new THREE.MeshBasicMaterial({ fog: false });
  const luzTecho = instancias(new THREE.PlaneGeometry(1, 1), panelMat, paneles);
  tonos.forEach((t, i) => luzTecho.setColorAt(i, new THREE.Color(t)));
  luzTecho.castShadow = false;
  raiz.add(luzTecho);

  // Cerchas espaciales: tres cordones de tubo, diagonales y nudos
  const celosia = new Barras(), nudos: THREE.Matrix4[] = [];
  for (const z of [-6.55, -7.85, -9.35, -10.8]) {
    const n = 14, x = (i: number) => -X + (i * 2 * X) / n;
    celosia.barra([-X, 3.4, z], [X, 3.4, z], 0.055);
    for (const l of [-0.15, 0.15]) celosia.barra([-X, 3.72, z + l], [X, 3.72, z + l], 0.045);
    for (let i = 0; i <= n; i++) {
      nudos.push(matriz(x(i), i % 2 ? 3.4 : 3.72, z + (i % 2 ? 0 : 0.15)));
      if (i % 2 === 0) { nudos.push(matriz(x(i), 3.72, z - 0.15)); celosia.barra([x(i), 3.72, z - 0.15], [x(i), 3.72, z + 0.15], 0.022); }
      if (i < n) for (const l of [-0.15, 0.15]) celosia.barra([x(i), i % 2 ? 3.4 : 3.72, z + (i % 2 ? 0 : l)], [x(i + 1), i % 2 ? 3.72 : 3.4, z + (i % 2 ? l : 0)], 0.024);
    }
  }
  raiz.add(celosia.crear(int.columna, true), instancias(new THREE.SphereGeometry(0.036, 12, 8), int.columna, nudos));

  /* ---- Columnas de fundición estriadas ---- */
  const cols: THREE.Matrix4[] = [];
  for (const x of [-1.72, 1.72]) for (const z of [-6.75, -11.55]) {
    cols.push(matriz(x, 0, z));
    solido(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 4);
  }
  raiz.add(instancias(columnaEstriada(), int.fundicion, cols));

  /* ---- Muro de altavoces 4×4 con dos bancos de pantallas ---- */
  const muroX = -3.42, muroZ = -3.2, paso = 0.62;
  const celda = (col: number, fila: number) => {
    const s = (col - 3.5) * paso, v = fila - 1.5;
    // Superficie cóncava: los extremos y las filas altas se vuelcan hacia la sala
    return matriz(muroX + (s * s) / 13 + (v * v) * 0.035, 0.68 + fila * paso, muroZ - s, PI2 + s * -0.15, v * 0.1);
  };
  const altavoces: THREE.Matrix4[] = [], pantallas: THREE.Matrix4[] = [], celdas: number[] = [];
  for (let c = 0; c < 8; c++) for (let f = 0; f < 4; f++) {
    if (c > 1 && c < 6) altavoces.push(celda(c, f));
    else { pantallas.push(celda(c, f)); celdas.push(c < 2 ? c : c - 4, f); }
  }
  const cajon = uvCaja(new RoundedBoxGeometry(0.59, 0.59, 0.42, 4, 0.045));
  raiz.add(instancias(cajon, int.rojo, altavoces), instancias(cajon, int.negro, pantallas));
  // Altavoz por piezas: cono trenzado, guardapolvo, suspensión de goma y aro cepillado con tornillos
  const torno = (perfil: number[][], n = 56) => {
    const g = new THREE.LatheGeometry(perfil.map(([a, b]) => new THREE.Vector2(a, b)), n);
    const largo = perfil.reduce((t, q, i) => (i ? t + Math.hypot(q[0] - perfil[i - 1][0], q[1] - perfil[i - 1][1]) : 0), 0), uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.96, uv.getY(i) * largo);
    return g.rotateX(PI2).translate(0, 0, 0.212);
  };
  raiz.add(instancias(torno([[0.078, -0.012], [0.1, 0.008], [0.14, 0.034], [0.178, 0.053]]), int.carbono, altavoces));
  raiz.add(instancias(torno([[0, 0.034], [0.03, 0.031], [0.058, 0.019], [0.078, -0.004], [0.08, -0.012]], 40), int.carbono, altavoces));
  raiz.add(instancias(torno([[0.176, 0.05], [0.184, 0.066], [0.196, 0.074], [0.208, 0.066], [0.215, 0.048]]), int.goma, altavoces));
  raiz.add(instancias(torno([[0.213, 0.044], [0.217, 0.056], [0.246, 0.056], [0.252, 0.046], [0.254, 0]]), int.acero, altavoces));
  const tornillo = new THREE.CylinderGeometry(0.0085, 0.0085, 0.01, 6).rotateX(PI2), tornillos: THREE.Matrix4[] = [];
  for (const m of altavoces) for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + 0.39; tornillos.push(m.clone().multiply(matriz(Math.cos(a) * 0.232, Math.sin(a) * 0.232, 0.27))); }
  raiz.add(instancias(tornillo, int.negro, tornillos));

  const pantallaMat = new THREE.ShaderMaterial({
    vertexShader: pantallaVert, fragmentShader: pantallaFrag, uniforms: { uTiempo: { value: 0 } },
  });
  const led = new THREE.PlaneGeometry(0.555, 0.555).translate(0, 0, 0.215);
  led.setAttribute('aCelda', new THREE.InstancedBufferAttribute(new Float32Array(celdas), 2));
  const muroLed = instancias(led, pantallaMat, pantallas);
  muroLed.castShadow = false;
  raiz.add(muroLed);
  raiz.add(caja(0.75, 0.34, 5.1, int.rojo, -3.45, 0, muroZ));
  solido(-X, -2.95, muroZ - 2.7, muroZ + 2.55, 3.1);

  /* ---- Instalación de altavoces: en la pared derecha, frente a la puerta ---- */
  instalacionAltavoces(raiz, 3.4, X, -3.2);
  solido(2.95, X, -5.25, -1.15, 3.25);

  /* ---- Escaparate: podio y busto ---- */
  raiz.add(malla(new RoundedBoxGeometry(1.15, 0.34, 0.95, 4, 0.06), int.rojo, -1.75, 0.17, -1.05));
  // Mástil por detrás de la sudadera, con un brazo del que cuelga la percha
  const soporte = new Barras().barra([-1.75, 0.3, -1.3], [-1.75, 1.75, -1.3], 0.03).barra([-1.75, 1.745, -1.31], [-1.75, 1.745, -0.99], 0.016);
  raiz.add(soporte.crear(int.cromo, true));
  solido(-2.33, -1.17, -1.55, -0.55, 0.4, false);

  /* ---- Percheros: costillas de acero sobre panel cóncavo, barra, espejo y ropa por familias de color ---- */
  const espejoPared = percheros(raiz, X, panelMat);
  const rail = new Barras();
  const fisica = crearFisica(), relleno: Pieza[] = [];
  const uno = <T>(lista: readonly T[]) => lista[Math.floor(r() * lista.length)];
  const colgar = (corte: EnBarra, m: THREE.Matrix4, tono: string) => { relleno.push({ corte, de: corte === 'pufferB' ? 'nailon' : 'punto', m, tono }); };
  /** Cuelga un módulo: cada prenda ocupa su grueso real y el hueco que sobra se reparte. Si no caben, las más gordas pasan a camiseta. */
  const llenar = (x: number, y: number, zc: number, giro: number, ropa: string) => {
    const piezas = [...ropa].map((f) => {
      const tono = uno(FAMILIA[f]), t = r(), g = r(), a = r(), h = r();
      if (t < 0.86) r();
      const corte: EnBarra = t < 0.17 ? 'hoodieB' : t < 0.32 ? 'hoodieC' : t < 0.45 ? 'sudadera' : t < 0.86 ? 'camisetaB' : 'pufferB';
      return { corte, tono, giro: (g - 0.5) * 0.06, s: [0.96 + a * 0.05, 0.96 + h * 0.08, 1] as [number, number, number] };
    });
    const ocupa = () => piezas.reduce((s, p) => s + 2 * GROSOR[p.corte], 0);
    while (ocupa() > 0.8 && piezas.some((p) => p.corte !== 'camisetaB')) piezas.reduce((a, b) => (GROSOR[b.corte] > GROSOR[a.corte] ? b : a)).corte = 'camisetaB';
    const hueco = Math.min(0.03, (0.82 - ocupa()) / (piezas.length - 1));
    let z = zc + (ocupa() + hueco * (piezas.length - 1)) / 2;
    for (const p of piezas) {
      z -= GROSOR[p.corte];
      colgar(p.corte, matriz(x, y, z, giro + p.giro, 0, p.s), p.tono);
      z -= GROSOR[p.corte] + hueco;
    }
  };
  const FAMILIA: Record<string, string[]> = {
    N: ['#060607', '#09090b', '#0d0d10'], M: ['#0c1430', '#111d40', '#182a57'], G: ['#4b4e55', '#85898f', '#aeb1b5'], B: ['#eceae5', '#f4f3f0', '#dedcd7'], R: ['#8f1219', '#b3171b'],
  };
  /** Ropa de cada módulo, prenda a prenda. El del espejo va vacío. */
  const SURTIDO = [['NNNMMMMBB', 'BBGGGNNNN', 'MMMMMNNNR', 'RNNNNGGGB', 'BBMMMMNNN', 'GGGNNNNMM'], ['MMMMNNNNB', 'BBNNNNGGG', '', 'MMMMNNNRR', 'NNNNMMMBB', 'BGGGNNNNR']];
  SURTIDO.forEach((muro, m) => {
    const lado = m ? 1 : -1, bx = lado * (X - BARRA.vuelo);
    muro.forEach((ropa, k) => { if (ropa) llenar(bx, BARRA.y - 0.123, MODULO.z - MODULO.paso * (k + 0.5), lado > 0 ? Math.PI : 0, ropa); });
    // Brazo frontal para la prenda protagonista
    for (const k of [1, 4]) { const z = MODULO.z - MODULO.paso * (k + 0.5); rail.barra([bx, BARRA.y, z], [lado * 2.86, BARRA.y, z], 0.018); }
    solido(lado < 0 ? -X : 2.75, lado < 0 ? -2.75 : X, -11.8, -6.2, 2, false);
    solido(lado < 0 ? -X : 3.2, lado < 0 ? -3.2 : X, -11.8, -6.2, 3.2);
  });
  // El único brazo sin producto con ficha lleva una camiseta gris de frente
  colgar('camisetaB', matriz(2.9, BARRA.y - 0.123, MODULO.z - MODULO.paso * 4.5, -PI2), '#8f8e92');

  /* ---- Banco monolítico rojo ---- */
  // Perfil con cintura: apoya ancho, se estrecha y vuelve a abrirse en el asiento
  const perfilBanco = new THREE.Shape();
  perfilBanco.moveTo(-0.44, 0.05); perfilBanco.bezierCurveTo(-0.3, 0.2, -0.22, 0.42, -0.5, 0.72); perfilBanco.quadraticCurveTo(-0.56, 0.84, -0.46, 0.85);
  perfilBanco.lineTo(0.46, 0.85); perfilBanco.quadraticCurveTo(0.56, 0.84, 0.5, 0.72); perfilBanco.bezierCurveTo(0.22, 0.42, 0.3, 0.2, 0.44, 0.05); perfilBanco.closePath();
  raiz.add(malla(uvCaja(alisar(new THREE.ExtrudeGeometry(perfilBanco, { depth: 2.16, curveSegments: 20, bevelSize: 0.05, bevelThickness: 0.07, bevelSegments: 8 }))), int.rojo, 0, 0, -10.53));
  solido(-0.6, 0.6, -10.62, -8.28, 0.9);

  /* ---- Fondo brutalista ---- */
  raiz.add(caja(0.5, TECHO, 0.4, int.hormigon, -X + 0.25, 0, Z_HORMIGON), caja(0.5, TECHO, 0.4, int.hormigon, X - 0.25, 0, Z_HORMIGON));
  raiz.add(caja(X * 2 - 1, 0.6, 0.4, int.hormigon, 0, TECHO - 0.6, Z_HORMIGON));
  solido(-X, -X + 0.5, Z_HORMIGON - 0.2, Z_HORMIGON + 0.2, 4);
  solido(X - 0.5, X, Z_HORMIGON - 0.2, Z_HORMIGON + 0.2, 4);
  expositor(raiz, Z_FIN, TECHO, fisica);
  solido(-3.45, 1.55, Z_FIN, Z_FIN + 0.8, 2, false);

  // Mesa de cemento
  raiz.add(caja(1.7, 0.16, 1.1, int.cemento, 0.5, 0.66, -14.2));
  for (const x of [-0.2, 1.2]) raiz.add(caja(0.18, 0.66, 1.0, int.cemento, x, 0, -14.2));
  solido(-0.35, 1.35, -14.75, -13.65, 0.85);

  raiz.add(rail.crear(int.cromo, true));
  // La barra del fondo sorteaba 31 prendas: se consumen esos números para que las pilas del banco conserven sus colores
  for (let i = 0; i < 31; i++) { r(); for (let k = r() < 0.86 ? 4 : 3; k > 0; k--) r(); }

  // Prendas dobladas sobre banco, mesa y baldas
  const dobladas: THREE.Matrix4[] = [], tintes: string[] = [];
  const pila = (x: number, y: number, z: number, n: number, giro = 0) => {
    for (let i = 0; i < n; i++) { dobladas.push(matriz(x, y + 0.03 + i * 0.056, z, giro + (r() - 0.5) * 0.08)); tintes.push(uno(GAMA)); }
  };
  pila(-0.22, 0.9, -9.4, 3); pila(0.24, 0.9, -9.4, 2); pila(0, 0.9, -10.1, 4);
  for (const x of [0, 0.5, 1]) pila(x, 0.82, -14.2, 1 + Math.floor(r() * 3));
  raiz.add(instancias(DOBLADA, tela.punto(), dobladas, tintes));

  for (const lado of [-1, 1]) fisica.perchero(raiz, relleno.filter((p) => p.m.elements[12] * lado > 0), int.cromo, new THREE.Vector3(lado, 0, 0));

  /* ---- Colección con ficha ---- */
  const expuestas: Expuesta[] = (productos as Producto[]).map((producto) => {
    const sitio = SITIOS[producto.lugar];
    if (!sitio) throw new Error(`products.json: "${producto.id}" usa el lugar desconocido "${producto.lugar}"`);
    const prenda = crearPrenda(producto);
    prenda.position.set(...sitio.pos);
    prenda.rotation.y = sitio.giro;
    const gorra = producto.tipo === 'gorra';
    // En los brazos la barra queda 1,7 cm más alta que en el fondo
    if (!gorra) prenda.add(malla(HOMBROS, int.soporte), malla(GANCHO, int.perfil, 0, producto.lugar === 'fondo' ? 0 : 0.012, 0));
    if (gorra) {
      prenda.scale.setScalar(1.35);
      raiz.add(malla(new THREE.CylinderGeometry(0.075, 0.09, 0.12, 24), int.cromo, sitio.pos[0], 0.95, sitio.pos[2]));
    }
    prenda.updateMatrixWorld(true);
    const caja = new THREE.Box3().setFromObject(prenda), cuerpo = fisica.exponer(prenda, producto.tipo === 'gorra' ? null : FIBRA[producto.tipo], GIRO[producto.lugar] ?? 0.1, producto.lugar === 'fondo');
    const zona = new THREE.Mesh(gorra ? new THREE.BoxGeometry(0.4, 0.34, 0.45) : new THREE.BoxGeometry(0.9, 0.95, 0.4));
    const centro = new THREE.Vector3(...sitio.pos).add(new THREE.Vector3(0, gorra ? 0.05 : -0.36, 0));
    zona.position.copy(centro);
    zona.rotation.y = sitio.giro;
    zona.visible = false; // el raycaster lo sigue viendo
    raiz.add(prenda, zona);
    return { producto, malla: prenda, caja, cuerpo, zona, centro, vista: new THREE.Vector3(...sitio.vista) };
  });

  /* ---- Luces: superficies luminosas del techo y del mural, y focos en raíl ---- */
  RectAreaLightUniformsLib.init();
  const area = (color: string, w: number, h: number, x: number, y: number, z: number, i: number, mira: [number, number, number]) => {
    const l = new THREE.RectAreaLight(color, i, w, h);
    l.position.set(x, y, z);
    l.lookAt(...mira);
    raiz.add(l);
    return { l: l as THREE.Light, i };
  };
  const foco = (color: string, i: number, x: number, y: number, z: number, mira: [number, number, number], ang: number, sombra: boolean) => {
    const l = new THREE.SpotLight(color, i, 11, ang, 0.85, 1.9);
    l.position.set(x, y, z);
    l.target.position.set(...mira);
    if (sombra) {
      l.castShadow = true;
      l.shadow.mapSize.set(1024, 1024);
      l.shadow.bias = -0.0006; l.shadow.normalBias = 0.02; l.shadow.radius = 4;
      l.shadow.camera.near = 0.3;
      // La tienda no se mueve: basta con calcular su sombra una vez
      l.shadow.autoUpdate = false; l.shadow.needsUpdate = true;
    }
    raiz.add(l, l.target);
    return { l: l as THREE.Light, i };
  };
  const luces = [
    area('#ffab95', 6.4, 5, 0, TECHO - 0.06, -3.15, 0.9, [0, 0, -3.15]),
    area('#fff4ec', 6.4, 5, 0, TECHO - 0.06, -9.2, 0.62, [0, 0, -9.2]),
    area('#fff6ec', 5.4, 3.8, 0, 3.58, -14.4, 0.75, [0, 0, -14.4]),
    area('#d8e2ea', 4.6, 2.4, -2.95, 1.7, muroZ, 0.7, [3, 1.5, muroZ]),
    foco('#ffd9c8', 20, 1.1, 3.8, -2.3, [-0.5, 0, -3.4], 1.12, true),
    foco('#fffaf5', 18, 0.15, 3.3, -9, [0, 0, -9.1], 1.18, true),
    foco('#fffaf5', 23, -0.9, 3.34, -9.15, [-3.35, 1.05, -9.15], 0.95, false),
    foco('#fffaf5', 23, 0.9, 3.34, -9.15, [3.35, 1.05, -9.15], 0.95, false),
    // Expositor del fondo: un foco sobre la ropa y otro sobre las baldas, rasantes para que la sombra caiga en la pared y el suelo
    foco('#fff5e8', 40, -1.7, 3.68, -14.55, [-1.05, 0.95, -16.3], 0.78, true),
    foco('#fff5e8', 30, 0.95, 3.68, -14.55, [0.85, 1.05, -16.6], 0.6, true),
  ];
  // Raíl con proyectores
  const carril = new Barras();
  for (const s of [-1, 1]) {
    carril.barra([s * 0.9, 3.36, -7], [s * 0.9, 3.36, -11.3], 0.035);
    for (const z of [-7.4, -8.2, -10.1, -10.9]) carril.barra([s * 0.93, 3.3, z], [s * 1.08, 3.16, z], 0.085);
  }
  raiz.add(carril.crear(int.negro, true));

  fundir(raiz, expuestas.map((e) => e.malla));
  // Las sombras de la tienda están fijas: se rehace solo la del foco que ilumina una prenda en movimiento, una cada tres fotogramas.
  // El aire mueve la tela tan despacio que basta con la del foco más cercano, cinco veces por segundo
  const conSombra = luces.map(({ l }) => l).filter((l): l is THREE.SpotLight => l.castShadow), pendientes = new Set<THREE.SpotLight>(), haz = new THREE.Vector3(), rumbo = new THREE.Vector3();
  const desfase = (p: THREE.Vector3) => { for (const l of conSombra) if (haz.subVectors(p, l.position).angleTo(rumbo.subVectors(l.target.position, l.position)) < l.angle + 0.1 && haz.length() < 6) pendientes.add(l); };
  let turno = 0;

  return {
    raiz, espejo, espejoPared, expuestas,
    /** Ropa ligera (`true`) o completa. */
    lejos: niveles(raiz),
    /**
     * `noche`: peso de la luz artificial frente al sol. `abierta`: con la tienda cerrada queda la luz de escaparate.
     * `realce`: el puntero está sobre la tienda. Los paneles del techo no lo siguen: pasarían el umbral del halo y darían un fogonazo.
     */
    luces(noche: number, abierta: number, realce: number) {
      const k = (0.7 + 0.3 * noche) * (0.55 + 0.45 * abierta);
      for (const { l, i } of luces) l.intensity = i * k * (1 + 0.14 * realce);
      panelMat.color.setScalar(1.6 * k);
    },
    fisica,
    /** Un fotograma de la ropa. Devuelve si hay que rehacer alguna sombra. */
    mecer(dt: number, camara: THREE.Camera, raton: THREE.Vector2 | null, libre: (p: THREE.Vector3) => boolean, elegida: Expuesta | null, mando: number, calma: boolean) {
      fisica.avanzar(dt, camara, raton, libre, elegida?.cuerpo ?? null, mando, calma, desfase);
      if (++turno % 3) return false;
      if (!calma && turno % 12 === 0) {
        const lejos = (l: THREE.SpotLight) => l.target.position.distanceTo(camara.position);
        const cerca = conSombra.reduce((a, b) => (lejos(b) < lejos(a) ? b : a));
        if (lejos(cerca) < 6) pendientes.add(cerca);
      }
      const [l] = pendientes;
      if (!l) return false;
      pendientes.delete(l);
      return (l.shadow.needsUpdate = true);
    },
    animar(t: number) { pantallaMat.uniforms.uTiempo.value = t; },
  };
}
