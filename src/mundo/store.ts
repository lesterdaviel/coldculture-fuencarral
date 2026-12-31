// Interior: zona roja (0 a -6), sala blanca (-6 a -12) y fondo de hormigón (-12 a -17).
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import type { Caja } from '../logica';
import { int, mecer, tela } from '../materials';
import { RUIDO_GLSL, azar, texturaLogo } from '../proceduralTextures';
import { Barras, alisar, caja, fundir, instancias, malla, matriz, plano, uvCaja } from '../recursos';
import productos from '../data/products.json';
import { instalacionAltavoces } from './altavoces';
import { DOBLADA, PERCHA, RELLENO, crearPrenda, niveles, type Producto } from './prendas';
import pantallaVert from '../shaders/pantalla.vert?raw';
import pantallaFrag from '../shaders/pantalla.frag?raw';
import columnaFrag from '../shaders/columna.frag?raw';
import reflejoVert from '../shaders/reflejo.vert?raw';
import reflejoFrag from '../shaders/reflejo.frag?raw';

const X = 3.88;      // cara interior de los muros
const TECHO = 3.95;
const Z_ROJO = -6, Z_HORMIGON = -12, Z_FIN = -16.65;

/** Una prenda de la colección colocada en la tienda, con el encuadre desde el que se mira. */
export interface Expuesta {
  producto: Producto;
  malla: THREE.Mesh;
  /** Volumen invisible para el puntero, más generoso que la prenda. */
  zona: THREE.Mesh;
  centro: THREE.Vector3;
  vista: THREE.Vector3;
}

type Sitio = { pos: [number, number, number]; giro: number; vista: [number, number, number] };
const SITIOS: Record<string, Sitio> = {
  'escaparate': { pos: [-1.75, 1.62, -1.05], giro: 0, vista: [-1.75, 1.45, 1.25] },
  'perchero-1': { pos: [-2.9, 1.72, -7.75], giro: Math.PI / 2, vista: [-1.1, 1.5, -7.95] },
  'perchero-2': { pos: [2.9, 1.72, -7.75], giro: -Math.PI / 2, vista: [1.1, 1.5, -7.95] },
  'perchero-3': { pos: [-2.9, 1.72, -10.55], giro: Math.PI / 2, vista: [-1.1, 1.5, -10.55] },
  'banco': { pos: [0, 0.99, -8.62], giro: 0.35, vista: [0.25, 1.45, -7.45] },
  'fondo': { pos: [-1.75, 1.66, -16.05], giro: 0, vista: [-1.75, 1.5, -14.25] },
};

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
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uFuerza: { value: 0 } },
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

  /* ---- Columnas de fundición con anillos ---- */
  const perfil: [number, number][] = [
    [0.21, 0], [0.21, 0.34], [0.17, 0.4], [0.17, 0.62], [0.115, 0.7], [0.1, 1.5], [0.095, 2.7], [0.13, 2.76], [0.1, 2.84],
    [0.12, 3.05], [0.2, 3.24], [0.2, 3.34], [0.12, 3.38], [0.12, 3.95],
  ];
  const cols: THREE.Matrix4[] = [], anillos: THREE.Matrix4[] = [];
  for (const x of [-1.72, 1.72]) for (const z of [-6.75, -11.55]) {
    cols.push(matriz(x, 0, z));
    for (const y of [0.78, 1.02, 2.62]) anillos.push(matriz(x, y, z, 0, PI2));
    solido(x - 0.2, x + 0.2, z - 0.2, z + 0.2, 4);
  }
  raiz.add(instancias(new THREE.LatheGeometry(perfil.map(([a, b]) => new THREE.Vector2(a, b)), 28), int.columna, cols));
  raiz.add(instancias(new THREE.TorusGeometry(0.115, 0.016, 10, 30), int.cromo, anillos));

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
  const soporte = new Barras().barra([-1.75, 0.3, -1.1], [-1.75, 1.66, -1.1], 0.035)
    .barra([-1.98, 1.5, -1.07], [-1.52, 1.5, -1.07], 0.03);
  raiz.add(soporte.crear(int.cromo, true));
  solido(-2.33, -1.17, -1.55, -0.55, 0.4, false);

  /* ---- Columna de pantallas del escaparate: cuatro por fila de alto, algo cóncava y girada hacia la acera ---- */
  const tramos: THREE.Matrix4[] = [], trozos: number[] = [];
  for (let c = 0; c < 3; c++) for (let f = 0; f < 4; f++) {
    const v = f - 1.2;
    tramos.push(matriz(-1.13 + c * 0.43 + v * v * 0.03, 0.56 + f * 0.68, -1.34 + c * 0.155, -0.35 - c * 0.12, v * 0.05));
    trozos.push(c, f);
  }
  raiz.add(instancias(uvCaja(new RoundedBoxGeometry(0.42, 0.645, 0.16, 3, 0.012)), int.negro, tramos));
  const azul = new THREE.PlaneGeometry(0.395, 0.62).translate(0, 0, 0.082);
  azul.setAttribute('aCelda', new THREE.InstancedBufferAttribute(new Float32Array(trozos), 2));
  const columna = instancias(azul, new THREE.ShaderMaterial({ vertexShader: pantallaVert, fragmentShader: columnaFrag, uniforms: pantallaMat.uniforms }), tramos);
  columna.castShadow = false;
  raiz.add(columna, caja(0.9, 0.22, 0.3, int.negro, -0.77, 0, -1.24));
  solido(-1.4, 0, -1.55, -0.95, 3.1);

  /* ---- Percheros: arcos tubulares cromados, barra y relleno de prendas ---- */
  const tubo = (z: number, largo: number, alto: number, radio: number) => {
    const s = new THREE.Shape();
    const a = largo / 2;
    s.moveTo(-a + radio, 0.12); s.lineTo(a - radio, 0.12);
    s.absarc(a - radio, 0.12 + radio, radio, -PI2, 0, false);
    s.lineTo(a, alto - radio); s.absarc(a - radio, alto - radio, radio, 0, PI2, false);
    s.lineTo(-a + radio, alto); s.absarc(-a + radio, alto - radio, radio, PI2, Math.PI, false);
    s.lineTo(-a, 0.12 + radio); s.absarc(-a + radio, 0.12 + radio, radio, Math.PI, Math.PI * 1.5, false);
    const pts = s.getSpacedPoints(90).slice(0, -1).map((p) => new THREE.Vector3(0, p.y, p.x + z));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), 140, 0.032, 10, true);
  };
  const rail = new Barras();
  const relleno: Record<'camiseta' | 'hoodie' | 'puffer', THREE.Matrix4[]> = { camiseta: [], hoodie: [], puffer: [] };
  const perchas: THREE.Matrix4[] = [];
  const colgar = (x: number, y: number, z: number, giro: number) => {
    const t = r();
    const tipo = t < 0.5 ? 'hoodie' : t < 0.9 ? 'camiseta' : 'puffer';
    // Colgadas de canto: se comprimen en su fondo para apretarse en la barra
    perchas.push(matriz(x, y, z, giro));
    relleno[tipo].push(matriz(x, y, z, giro + (r() - 0.5) * 0.07, 0, [0.98, 1 + r() * 0.12, tipo === 'puffer' ? 0.27 : 0.3]));
  };
  for (const lado of [-1, 1]) for (const z of [-7.75, -10.55]) {
    for (const [l, h, rad, dx] of [[2.62, 3.05, 0.95, 0.1], [2.3, 2.88, 0.8, 0.16], [1.98, 2.71, 0.65, 0.22]])
      raiz.add(malla(tubo(z, l, h, rad), int.cromo, lado * (X - dx), 0, 0));
    const rx = lado * 3.42;
    rail.barra([rx, 1.86, z - 1.16], [rx, 1.86, z + 1.16], 0.03);
    for (const e of [-1.12, 0, 1.12]) rail.barra([rx, 1.86, z + e], [lado * X, 1.86, z + e], 0.024);
    // Colgador frontal para la prenda destacada
    rail.barra([rx, 1.86, z], [lado * 2.96, 1.86, z], 0.018);
    for (const s of [-1, 1]) for (let i = 0; i < 7; i++) colgar(rx, 1.74, z + s * (0.5 + i * 0.095), lado > 0 ? Math.PI : 0);
    solido(lado < 0 ? -X : 2.75, lado < 0 ? -2.75 : X, z - 1.35, z + 1.35, 2, false);
  }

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
  const lineas = new Barras();
  for (const x of [-2.5, 0, 2.5]) lineas.barra([x, 3.6, -12.6], [x, 3.6, -16.2], 0.05);
  lineas.barra([-X + 0.03, 0.05, -12.3], [-X + 0.03, 0.05, Z_FIN], 0.03).barra([X - 0.03, 0.05, -12.3], [X - 0.03, 0.05, Z_FIN], 0.03);
  const lineal = lineas.crear(new THREE.MeshBasicMaterial({ color: new THREE.Color('#e9f1ff').multiplyScalar(3), fog: false }));
  lineal.castShadow = lineal.receiveShadow = false;
  raiz.add(lineal);

  // Mesa de cemento
  raiz.add(caja(1.7, 0.16, 1.1, int.cemento, 0.5, 0.66, -14.2));
  for (const x of [-0.2, 1.2]) raiz.add(caja(0.18, 0.66, 1.0, int.cemento, x, 0, -14.2));
  solido(-0.35, 1.35, -14.75, -13.65, 0.85);

  // Balda perimetral con cajas y barra del fondo
  for (const y of [0.75, 1.35, 1.95]) raiz.add(caja(0.42, 0.05, 3, int.acero, X - 0.22, y, -14.4));
  solido(X - 0.45, X, -15.95, -12.9, 2, false);
  rail.barra([-3.5, 1.86, -16.25], [1.1, 1.86, -16.25], 0.03);
  for (const x of [-3.4, -1.1, 1.05]) rail.barra([x, 0, -16.25], [x, 1.86, -16.25], 0.03);
  rail.barra([-1.75, 1.8, -16.25], [-1.75, 1.8, -16.02], 0.018);
  for (let i = 0; i < 9; i++) colgar(-3.25 + i * 0.105, 1.74, -16.25, PI2);
  for (let i = 0; i < 22; i++) colgar(-1.18 + i * 0.1, 1.74, -16.25, PI2);
  solido(-3.6, 1.2, -16.6, -15.8, 2, false);
  raiz.add(rail.crear(int.cromo, true));

  // Rótulo rojo interior
  const cartel = malla(new RoundedBoxGeometry(3.3, 0.62, 0.12, 4, 0.04), int.rotulo, -0.6, 2.75, Z_FIN + 0.1);
  const logo = malla(new THREE.PlaneGeometry(3, 0.56), new THREE.MeshBasicMaterial({
    map: texturaLogo('#ffffff'), transparent: true, depthWrite: false, fog: false, color: new THREE.Color(1.7, 1.7, 1.7),
  }), -0.6, 2.75, Z_FIN + 0.17);
  logo.castShadow = logo.receiveShadow = false;
  raiz.add(cartel, logo);

  // Prendas dobladas sobre banco, mesa y baldas
  const dobladas: THREE.Matrix4[] = [], tintes: string[] = [];
  const GAMA = ['#17171a', '#ece9e0', '#8a8f96', '#c2281f', '#31425c', '#5d5b46', '#d9a3ab', '#232326', '#bdb9b0'];
  const pila = (x: number, y: number, z: number, n: number, giro = 0) => {
    for (let i = 0; i < n; i++) { dobladas.push(matriz(x, y + 0.03 + i * 0.056, z, giro + (r() - 0.5) * 0.08)); tintes.push(GAMA[Math.floor(r() * GAMA.length)]); }
  };
  pila(-0.22, 0.9, -9.4, 3); pila(0.24, 0.9, -9.4, 2); pila(0, 0.9, -10.1, 4);
  for (const x of [0, 0.5, 1]) pila(x, 0.82, -14.2, 1 + Math.floor(r() * 3));
  for (const y of [0.8, 1.4, 2]) for (const z of [-13.3, -13.85, -14.4, -14.95, -15.5]) pila(X - 0.24, y, z, 1 + Math.floor(r() * 4), PI2);
  raiz.add(instancias(DOBLADA, tela.punto(), dobladas, tintes));

  for (const t of ['camiseta', 'hoodie', 'puffer'] as const)
    raiz.add(instancias(RELLENO[t], mecer(t === 'puffer' ? tela.nailon() : tela.punto()), relleno[t], relleno[t].map(() => GAMA[Math.floor(r() * GAMA.length)])));
  raiz.add(instancias(PERCHA, int.cromo, perchas));

  /* ---- Colección con ficha ---- */
  const expuestas: Expuesta[] = (productos as Producto[]).map((producto) => {
    const sitio = SITIOS[producto.lugar];
    if (!sitio) throw new Error(`products.json: "${producto.id}" usa el lugar desconocido "${producto.lugar}"`);
    const prenda = crearPrenda(producto);
    prenda.position.set(...sitio.pos);
    prenda.rotation.y = sitio.giro;
    const gorra = producto.tipo === 'gorra';
    if (/perchero|fondo/.test(producto.lugar)) prenda.add(malla(PERCHA, int.cromo, 0, 0.015, 0));
    if (gorra) {
      prenda.scale.setScalar(1.35);
      raiz.add(malla(new THREE.CylinderGeometry(0.075, 0.09, 0.12, 24), int.cromo, sitio.pos[0], 0.95, sitio.pos[2]));
    }
    const zona = new THREE.Mesh(gorra ? new THREE.BoxGeometry(0.4, 0.34, 0.45) : new THREE.BoxGeometry(0.9, 0.95, 0.4));
    const centro = new THREE.Vector3(...sitio.pos).add(new THREE.Vector3(0, gorra ? 0.05 : -0.36, 0));
    zona.position.copy(centro);
    zona.rotation.y = sitio.giro;
    zona.visible = false; // el raycaster lo sigue viendo
    raiz.add(prenda, zona);
    return { producto, malla: prenda, zona, centro, vista: new THREE.Vector3(...sitio.vista) };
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
    area('#dbe8ff', 5.4, 3.8, 0, 3.58, -14.4, 1.25, [0, 0, -14.4]),
    area('#d8e2ea', 4.6, 2.4, -2.95, 1.7, muroZ, 0.7, [3, 1.5, muroZ]),
    foco('#ffd9c8', 20, 1.1, 3.8, -2.3, [-0.5, 0, -3.4], 1.12, true),
    foco('#fff3e6', 17, 0.15, 3.3, -9, [0, 0, -9.1], 1.18, true),
    foco('#ffe6cc', 20, -0.9, 3.34, -9.15, [-3.35, 1.05, -9.15], 0.95, false),
    foco('#ffe6cc', 20, 0.9, 3.34, -9.15, [3.35, 1.05, -9.15], 0.95, false),
  ];
  // Raíl con proyectores
  const carril = new Barras();
  for (const s of [-1, 1]) {
    carril.barra([s * 0.9, 3.36, -7], [s * 0.9, 3.36, -11.3], 0.035);
    for (const z of [-7.4, -8.2, -10.1, -10.9]) carril.barra([s * 0.93, 3.3, z], [s * 1.08, 3.16, z], 0.085);
  }
  raiz.add(carril.crear(int.negro, true));

  fundir(raiz, expuestas.map((e) => e.malla));
  const colgadas = expuestas.filter((e) => e.producto.tipo !== 'gorra');

  return {
    raiz, espejo, expuestas,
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
    /** Las prendas con ficha cuelgan enteras, bordado incluido: oscilan desde la percha. */
    mecer(t: number) { for (const e of colgadas) e.malla.rotation.x = 0.009 * Math.sin(t * 0.8 + e.centro.z * 7 + e.centro.x * 5); },
    animar(t: number) { pantallaMat.uniforms.uTiempo.value = t; },
  };
}
