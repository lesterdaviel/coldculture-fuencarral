// Instalación de altavoces del local: panel cóncavo lacado con la firma en relieve y cuatro cajas a cada lado.
// Medidas sacadas de una fotografía: se ajustaron a la vez la cámara y la geometría sobre los vértices visibles.
// La unidad es el lado de una caja. `u` va a la derecha del que mira, `v` hacia arriba y `w` hacia la sala.
import * as THREE from 'three';
import { int } from '../materials';
import { Barras, alisarBisel, instancias, malla, matriz, type P3 } from '../recursos';

const LADO = 0.68;                                        // metros por unidad
const SUELO = -1.55;
const PANEL = { ancho: 3.27, alto: 3.9, v: 1.03, hundido: 0.54, grueso: 0.55 };
const COLUMNA = 2.4, GUINADA = -0.036;                    // distancia al eje y giro de cada columna
/** Altura, vuelo e inclinación de cada caja: las dos altas se vuelcan hacia la sala. */
const CAJAS = [[2.647, 0.325, 0.213], [1.498, 0.1, 0.198], [0.389, 0.031, -0.004], [-0.742, 0.062, -0.006]];

/** Firma manuscrita, trazada sobre la foto con la curvatura deshecha: [avance hacia arriba, desvío a la izquierda]. */
const FIRMA: [number, number][][] = [
  [[-0.64, 0.225], [-0.67, 0.255], [-0.74, 0.265], [-0.82, 0.25], [-0.92, 0.225], [-1.02, 0.18], [-1.12, 0.125], [-1.22, 0.05], [-1.31, -0.04], [-1.36, -0.12], [-1.34, -0.165], [-1.28, -0.19], [-1.2, -0.195], [-1.11, -0.165], [-1.03, -0.11], [-0.99, -0.04], [-1, 0.01], [-1.05, 0.028], [-1.12, 0.01], [-1.19, -0.045], [-1.22, -0.1], [-1.215, -0.16]],
  [[-0.64, 0.225], [-0.68, 0.195], [-0.78, 0.16], [-0.9, 0.13], [-1.02, 0.11], [-1.15, 0.105], [-1.27, 0.095], [-1.38, 0.065], [-1.49, 0.015], [-1.58, -0.05], [-1.625, -0.11], [-1.6, -0.145], [-1.52, -0.165], [-1.42, -0.16], [-1.35, -0.145], [-1.22, -0.095], [-1.1, -0.045], [-1, 0], [-0.9, 0.045], [-0.8, 0.07], [-0.7, 0.083], [-0.6, 0.08], [-0.5, 0.063], [-0.4, 0.035], [-0.3, 0], [-0.2, -0.045], [-0.1, -0.095], [0, -0.14]],
  [[-1.22, -0.195], [-1.16, -0.24], [-1.08, -0.28], [-0.98, -0.3], [-0.87, -0.297], [-0.75, -0.272], [-0.62, -0.235], [-0.5, -0.18], [-0.4, -0.11], [-0.27, -0.04], [-0.19, 0.03], [-0.11, 0.11], [-0.03, 0.18]],
  [[-1.02, -0.12], [-1.01, -0.16], [-0.95, -0.148], [-0.88, -0.12]],
  [[-1, -0.13], [-0.94, -0.065], [-0.87, -0.02], [-0.81, 0], [-0.79, -0.015], [-0.82, -0.06], [-0.865, -0.11], [-0.83, -0.153], [-0.79, -0.13], [-0.7, -0.04], [-0.6, 0.045], [-0.5, 0.125], [-0.45, 0.16]],
  [[-0.45, 0.16], [-0.55, 0.06], [-0.66, -0.04], [-0.735, -0.115], [-0.71, -0.155], [-0.67, -0.14], [-0.61, -0.05], [-0.55, -0.005], [-0.49, 0.008]],
  [[-0.69, -0.105], [-0.64, -0.05], [-0.58, -0.015]],
  [[-0.23, 0.16], [-0.33, 0.085], [-0.44, 0], [-0.54, -0.075], [-0.63, -0.125], [-0.6, -0.147], [-0.53, -0.135], [-0.47, -0.095]],
  [[-0.46, -0.115], [-0.42, -0.075], [-0.38, -0.02], [-0.3, 0.03], [-0.2, 0.07], [-0.1, 0.1], [0.02, 0.113], [0.14, 0.123], [0.26, 0.12], [0.4, 0.11], [0.54, 0.1], [0.66, 0.085], [0.74, 0.06], [0.82, 0.022], [0.9, -0.025], [0.98, -0.09], [1.05, -0.14], [1.13, -0.177], [1.23, -0.195], [1.33, -0.19], [1.43, -0.155], [1.52, -0.09], [1.59, -0.005], [1.63, 0.07], [1.64, 0.13]],
  [[-0.44, -0.145], [-0.38, -0.158], [-0.29, -0.152], [-0.2, -0.137], [-0.15, -0.17], [-0.08, -0.187], [0, -0.183], [0.06, -0.172], [0.15, -0.207], [0.27, -0.24], [0.4, -0.258], [0.53, -0.258], [0.66, -0.238], [0.77, -0.205], [0.87, -0.16], [0.95, -0.09], [1.01, -0.035], [1.07, 0]],
  [[-0.03, -0.13], [-0.06, -0.18], [-0.07, -0.23], [-0.055, -0.3]],
  [[-0.11, -0.05], [-0.02, 0.05], [0.08, 0.12], [0.19, 0.172], [0.3, 0.215], [0.41, 0.252], [0.5, 0.265], [0.555, 0.25], [0.56, 0.225], [0.52, 0.185], [0.44, 0.155], [0.35, 0.137], [0.27, 0.138], [0.2, 0.16], [0.12, 0.21], [0.05, 0.265]],
  [[0, -0.08], [0.06, 0], [0.14, 0.04], [0.23, 0.07], [0.32, 0.085], [0.4, 0.07], [0.48, 0.042], [0.57, 0.022], [0.64, 0.005]],
  [[0.02, -0.08], [0.07, -0.015], [0.13, 0.012], [0.21, 0.01], [0.16, -0.05], [0.11, -0.12], [0.14, -0.145], [0.2, -0.12], [0.27, -0.05], [0.33, 0], [0.36, -0.005], [0.31, -0.06], [0.22, -0.13], [0.25, -0.158], [0.3, -0.135], [0.38, -0.06], [0.45, 0]],
  [[0.45, 0], [0.37, -0.07], [0.31, -0.13], [0.35, -0.15], [0.4, -0.13], [0.48, -0.05], [0.56, 0.015], [0.47, -0.07], [0.42, -0.125], [0.46, -0.152], [0.51, -0.135], [0.59, -0.055], [0.67, 0.015], [0.58, -0.065], [0.53, -0.13], [0.58, -0.152], [0.63, -0.135], [0.72, -0.04], [0.8, 0.05], [0.87, 0.11], [0.92, 0.145]],
  [[0.92, 0.145], [0.84, 0.05], [0.76, -0.04], [0.7, -0.125], [0.74, -0.152], [0.8, -0.132], [0.88, -0.055], [0.94, -0.052]],
  [[0.82, 0.155], [0.75, 0.08], [0.66, -0.01], [0.6, -0.07]],
  [[0.71, -0.005], [0.77, 0.005], [0.82, 0.02]],
  [[0.94, -0.052], [0.86, -0.11], [0.84, -0.14], [0.89, -0.13], [0.97, -0.085], [0.94, -0.14], [0.98, -0.148], [1.04, -0.105], [1.08, -0.075], [1.13, -0.06], [1.145, -0.1], [1.175, -0.145], [1.23, -0.16], [1.31, -0.142], [1.4, -0.098], [1.465, -0.035], [1.495, 0.03], [1.475, 0.085], [1.42, 0.128], [1.33, 0.145], [1.22, 0.125], [1.1, 0.09], [0.98, 0.055], [0.87, 0.03]],
  [[1.15, -0.045], [1.18, -0.02], [1.23, -0.003]],
  [[1.2, -0.155], [1.2, -0.11], [1.25, -0.055], [1.31, -0.015], [1.355, 0.003], [1.372, -0.022], [1.34, -0.055], [1.28, -0.08], [1.22, -0.088]],
];
/** Cables tal como caen en la foto, llevados al plano del suelo: [u, w]. */
const CABLES: [number, number][][] = [
  [[-0.62, 0], [-0.62, 0.16], [-0.62, 0.48], [-0.62, 0.13], [-0.62, -0.56], [-0.62, -0.56], [-0.53, -0.48], [0.12, -0.04]],
  [[-0.62, 0.43], [-0.62, 0.93], [-0.62, 0.64], [-0.62, 0.17], [-0.62, -0.21], [-0.62, -0.56]],
  [[-0.62, -0.1], [-0.62, 0.27], [-0.62, 0.27], [-0.62, 0.41], [-0.21, 0.31], [0.08, -0.08]],
  [[-0.62, 0.52], [-0.62, 0.68], [-0.62, 0.42], [-0.62, 0.17], [-0.62, 0.23], [-0.62, 0.15]],
  [[-0.58, -0.03], [-0.29, 0.08], [0.09, -0.07], [0.41, -0.1], [0.74, 0], [1.05, 0.02], [1.39, 0.11]],
  [[0.51, 0.23], [0.78, 0.4], [1.05, 0.45], [1.26, 0.34], [1.48, 0.33]],
  [[0.64, 0.02], [0.88, 0.45], [1.18, 0.75], [1.51, 0.98], [1.74, 0.89], [1.76, 0.47]],
  [[1.6, 0.44], [1.37, 0.5], [1.28, 0.57], [1.36, 0.83], [1.48, 0.78], [1.64, 0.6], [1.81, 0.39], [1.82, 0.07]],
  [[1.5, 1.03], [1.72, 1.21], [1.95, 1.26], [2.08, 1.1], [2.07, 0.83], [1.97, 0.62], [1.81, 0.46], [1.69, 0.39]],
  [[1.41, -0.29], [1.71, 0.09], [1.91, 0.15], [1.92, -0.23], [1.84, -0.6], [1.5, -0.56]],
  [[1.27, -0.56], [1.54, -0.56], [1.76, -0.04], [1.65, 0.28]],
  [[1.5, -0.56], [1.91, -0.49], [2.25, 0.08]],
  [[1.11, -0.1], [1.36, 0.2], [1.49, 0.28]],
];

/** Fondo del panel a una altura: parábola vertical, con los labios de arriba y abajo hacia la sala. */
const fondo = (v: number) => PANEL.hundido * (v / (PANEL.alto / 2)) ** 2;

/** Cuerpo del panel: lámina de grosor constante cortada en perpendicular. El frente es una Bézier cuadrática exacta, extruida de lado a lado. */
function cuerpoPanel() {
  const { ancho, alto, hundido: d, grueso } = PANEL, h = alto / 2, r = 0.022, k = 1 - r / h, c = 0.012;
  // Dirección del canto: normal a la curva en el labio, hacia atrás
  const n = Math.hypot(1, (2 * d) / h), a = -1 / n, b = (2 * d) / h / n, atras = d + grueso * a;
  const s = new THREE.Shape();
  s.moveTo(atras, h + grueso * b); s.lineTo(d + r * a, h + r * b); s.quadraticCurveTo(d, h, d * k * k, h * k);
  s.quadraticCurveTo(-d * k * k, 0, d * k * k, -h * k);
  s.quadraticCurveTo(d, -h, d + r * a, -h - r * b); s.lineTo(atras, -h - grueso * b);
  s.quadraticCurveTo(-2 * grueso - atras, 0, atras, h + grueso * b);
  return alisarBisel(new THREE.ExtrudeGeometry(s, { depth: ancho - 2 * c, curveSegments: 72, bevelSize: c, bevelOffset: -c, bevelThickness: c, bevelSegments: 4 }))
    .translate(0, 0, -ancho / 2 + c).rotateY(-Math.PI / 2).translate(0, PANEL.v, 0);
}

/** Cinta que sigue un trazo pegada a la curva del panel. `corte`: puntos [a lo ancho, altura, opacidad] de la sección. */
function cinta(trazos: [number, number][][], corte: number[][]) {
  const pos: number[] = [], col: number[] = [], idx: number[] = [];
  const T = new THREE.Vector3(), N = new THREE.Vector3(), L = new THREE.Vector3(), Q = new THREE.Vector3(), O = new THREE.Vector3();
  for (const t of trazos) {
    const curva = new THREE.CatmullRomCurve3(t.map(([a, b]) => new THREE.Vector3(-b, a, 0)), false, 'centripetal'), n = t.length * 7;
    const en = (f: number, q: THREE.Vector3) => { curva.getPoint(THREE.MathUtils.clamp(f, 0, 1), q); return q.setZ(fondo(q.y)); };
    for (let i = 0; i <= n; i++) {
      en(i / n - 1e-3, Q); T.copy(en(i / n + 1e-3, O)).sub(Q).normalize(); en(i / n, O);
      N.set(0, (-2 * PANEL.hundido * O.y) / (PANEL.alto / 2) ** 2, 1).normalize(); L.crossVectors(N, T).normalize();
      const punta = Math.min(1, 0.35 + Math.min(i, n - i) * 0.35); // los extremos se afinan
      corte.forEach(([l, h, a], j) => {
        Q.copy(O).addScaledVector(L, l * punta).addScaledVector(N, h); pos.push(Q.x, Q.y + PANEL.v, Q.z); col.push(0, 0, 0, a);
        if (i < n && j < corte.length - 1) { const p = pos.length / 3 - 1, m = corte.length; idx.push(p, p + 1, p + m, p + 1, p + m + 1, p + m); }
      });
    }
  }
  const g = new THREE.BufferGeometry().setIndex(idx);
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
  g.computeVertexNormals();
  return g;
}

/** `x`: plano del centro del panel. `muro`: cara de la pared. `z`: eje de la instalación. */
export function instalacionAltavoces(raiz: THREE.Group, x: number, muro: number, z: number) {
  const PI2 = Math.PI / 2, base = matriz(x, -SUELO * LADO, z, muro > x ? -PI2 : PI2, 0, [LADO, LADO, LADO]), pared = -Math.abs(muro - x) / LADO;
  const pon = (g: THREE.BufferGeometry, m: THREE.Material) => { const o = malla(g.applyMatrix4(base), m); raiz.add(o); return o; };
  const punto = (u: number, v: number, w: number): P3 => new THREE.Vector3(u, v, w).applyMatrix4(base).toArray();

  /* ---- Panel y firma ---- */
  pon(cuerpoPanel(), int.laca);
  const arco = [0, 1, 2, 3, 4, 5, 6].map((i) => { const a = Math.PI * (i / 6); return [-0.0105 * Math.cos(a), 0.0085 * Math.sin(a), 1]; });
  pon(cinta(FIRMA, arco), int.firma);
  const contacto = pon(cinta(FIRMA, [[-0.034, 0.001, 0], [-0.011, 0.001, 0.6], [0.011, 0.001, 0.6], [0.034, 0.001, 0]]), new THREE.MeshBasicMaterial({
    color: '#120002', vertexColors: true, transparent: true, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  contacto.castShadow = contacto.receiveShadow = false;

  /* ---- Ocho cajas: frontal con el hueco del altavoz ---- */
  const cajas = [-1, 1].flatMap((l) => CAJAS.map(([v, w, t]) => base.clone().multiply(matriz(l * COLUMNA, v, w, l * GUINADA, t))));
  const m = 0.5 - 0.012, cara = new THREE.Shape([[-m, -m], [m, -m], [m, m], [-m, m]].map(([a, b]) => new THREE.Vector2(a, b)));
  cara.holes.push(new THREE.Path().absarc(0, 0, 0.3, 0, Math.PI * 2, true));
  raiz.add(instancias(alisarBisel(new THREE.ExtrudeGeometry(cara, { depth: 0.476, curveSegments: 28, bevelSize: 0.012, bevelThickness: 0.012, bevelSegments: 3 })).translate(0, 0, -0.488), int.laca, cajas));
  // Altavoz por piezas: cono hundido, guardapolvo, suspensión de goma ondulada y aro con tornillos
  const torno = (perfil: number[][], n = 56) => new THREE.LatheGeometry(perfil.map(([a, b]) => new THREE.Vector2(a, b)), n).rotateX(PI2);
  // La luz cae del techo: el borde deja en sombra la parte alta del cono
  const cono = torno([[0.09, -0.088], [0.11, -0.078], [0.13, -0.066], [0.155, -0.049], [0.18, -0.03], [0.218, 0.002]]), p = cono.attributes.position;
  cono.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: p.count * 3 }, (_, i) => {
    const j = Math.floor(i / 3); return 0.12 + 0.88 * THREE.MathUtils.smoothstep(p.getX(j) * 0.5 - p.getY(j) * 0.85, -0.13, 0.17);
  }), 3));
  raiz.add(instancias(cono, int.cono, cajas));
  raiz.add(instancias(torno([[0, -0.022], [0.03, -0.026], [0.06, -0.04], [0.084, -0.066], [0.096, -0.092]].reverse(), 40), int.guardapolvo, cajas));
  raiz.add(instancias(torno([[0.214, -0.002], [0.219, 0.008], [0.226, 0.01], [0.233, 0.002], [0.24, 0], [0.247, 0.008], [0.254, 0.01], [0.261, 0.004], [0.268, 0.002]]), int.goma, cajas));
  raiz.add(instancias(torno([[0.264, -0.004], [0.267, 0.013], [0.272, 0.016], [0.304, 0.016], [0.309, 0.012], [0.311, -0.002]]), int.aro, cajas));
  const tornillos = cajas.flatMap((c) => Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 + 0.39; return c.clone().multiply(matriz(Math.cos(a) * 0.288, Math.sin(a) * 0.288, 0.018)); }));
  raiz.add(instancias(new THREE.CylinderGeometry(0.0085, 0.0085, 0.008, 6).rotateX(PI2), int.goma, tornillos));

  /* ---- Estructura negra, patas, cables y clavijas ---- */
  const negro = new Barras(), tabla = (u: number, v0: number, v1: number, w0: number, w1: number, ancho: number) =>
    negro.barra(punto(u, v0, (w0 + w1) / 2), punto(u, v1, (w0 + w1) / 2), (w1 - w0) * LADO, ancho * LADO);
  tabla(0, SUELO, 2.9, pared, pared + 0.1, 4.6);
  for (const l of [-1, 1]) {
    tabla(l * COLUMNA, SUELO, 3, pared, -0.46, 0.34);
    for (const u of [0.62, 1.38]) {
      tabla(l * u, SUELO, -1.1, -0.1, 0.02, 0.11);
      tabla(l * u, SUELO, SUELO + 0.02, -0.22, 0.14, 0.2);
    }
  }
  raiz.add(negro.crear(int.soporte));
  for (const c of CABLES) pon(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(c.map(([u, w], i) => new THREE.Vector3(u, SUELO + 0.014 + (i % 2) * 0.012, w)), false, 'centripetal'), c.length * 9, 0.0085, 5), int.cable);
  raiz.add(instancias(new THREE.BoxGeometry(0.13, 0.06, 0.07), int.blanco, [[-1.27, 0.1, 0.5], [-1.5, -0.4, 0], [1.52, 0.33, -0.3]].map(([u, w, g]) => base.clone().multiply(matriz(u, SUELO + 0.034, w, g)))));
}
