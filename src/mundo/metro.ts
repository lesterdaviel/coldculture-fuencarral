// Tren de Metro de Madrid que asoma por el túnel. El frontal es una superficie curva y cada pieza, una chapa con grueso apoyada en ella.
// Ejes locales: x hacia el morro desde el centro del tren, y desde el centro de la caja, z a lo ancho. En metros de la maqueta.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { pista, suave } from '../logica';
import { envejecer } from '../materials';
import { lienzo } from '../proceduralTextures';
import { Barras, alisar, malla, type P3 } from '../recursos';

type Punto = (a: number, b: number) => P3;
const mezcla = THREE.MathUtils.lerp, PI2 = Math.PI / 2;

/* ---- Forma: sección, línea donde acaba el costado y abombado del frontal, según la altura ---- */
const seccion = (y: number) => 0.83 * (y <= 0.45 ? 1 : Math.max(0, 1 - ((y - 0.45) / 0.41) ** 2.6) ** (1 / 2.6));
/** De 1 en la ceja del parabrisas a 0 en la cumbrera, a la que llega en horizontal: así el techo cierra sin pico. */
const cima = (y: number) => (y <= 0.6 ? 1 : Math.sqrt(Math.max(0, 1 - ((y - 0.45) / 0.41) ** 2)) / 0.9307);
const filoBajo = pista([-0.86, -0.5, -0.3, 0.6], [3.9, 4.04, 4.16, 3.66]), panzaBaja = pista([-0.86, -0.5, -0.3, 0.6], [0.2, 0.2, 0.15, 0.36]);
const filo = (y: number) => 3.1 + (filoBajo(y) - 3.1) * cima(y), panza = (y: number) => panzaBaja(y) * cima(y);
const cintura = pista([-0.86, -0.3, 0.6, 0.86], [0.86, 0.95, 1, 1]);
/** Media anchura de la máscara grafito: se estrecha hacia abajo y deja sitio a las lamas. */
const mascara = pista([-0.45, 0.2, 0.62], [0.6, 0.79, 0.9]);

const frontal = (u: number, y: number): P3 => [filo(y) + panza(y) * (1 - Math.abs(u) ** 2.4), y, u * seccion(y) * cintura(y)];
const costado = (l: number, x: number, y: number): P3 =>
  [x, y, l * seccion(y) * mezcla(1, cintura(y), suave(0, 1, (x - 3) / (filo(y) - 3)))];

/** Chapa sobre una superficie: levantada `alza` y con el borde plegado `canto` hacia dentro. `uv` es su recorte de la lámina de emblemas. */
function chapa(f: Punto, alza: number, canto: number, na = 10, nb = 8, uv = [0, 0, 1, 1]) {
  const pos: number[] = [], uvs: number[] = [], idx: number[] = [], e = 1e-3;
  const [p, q, r] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const normal = (a: number, b: number) => {
    p.set(...f(a, b));
    q.set(...f(Math.min(1, a + e), b)).sub(r.set(...f(Math.max(0, a - e), b)));
    const n = new THREE.Vector3(...f(a, Math.min(1, b + e))).sub(r.set(...f(a, Math.max(0, b - e)))).cross(q);
    return n.lengthSq() < 1e-16 ? n.set(0, 1, 0) : n.normalize();
  };
  // Hacia fuera es alejarse del eje del tren y, en el morro, también hacia delante
  const n0 = normal(0.5, 0.5), s = Math.sign(n0.dot(r.set(Math.max(0, p.x - 2.9), p.y, p.z))) || 1, ancho = nb + 3;
  for (let i = -1; i <= na + 1; i++) for (let j = -1; j <= nb + 1; j++) {
    const a = THREE.MathUtils.clamp(i / na, 0, 1), b = THREE.MathUtils.clamp(j / nb, 0, 1), borde = i < 0 || j < 0 || i > na || j > nb;
    let n = normal(a, b);
    if (n.y !== 1) n = n.multiplyScalar(s);
    p.addScaledVector(n, alza - (borde ? canto : 0));
    pos.push(p.x, p.y, p.z);
    uvs.push(mezcla(uv[0] + 0.004, uv[2] - 0.004, a), mezcla(uv[1] + 0.008, uv[3] - 0.008, b)); // sin tocar la casilla vecina
    if (i > na || j > nb) continue;
    const k = (i + 1) * ancho + j + 1, c = [k, k + 1, k + ancho, k + ancho, k + 1, k + ancho + 1];
    idx.push(...(s > 0 ? c : c.reverse()));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return alisar(g);
}

/** Emblemas en una sola lámina de 4x2 casillas: rombo, bandera de la Comunidad, fabricante y destino. */
const CASILLA = { rombo: [0, 0.5, 0.25, 1], bandera: [0.25, 0.5, 0.5, 1], fabricante: [0.5, 0.5, 1, 1], destino: [0, 0, 1, 0.5] };
const laminaEmblemas = () => lienzo(1024, 512, (c) => {
  const poligono = (pts: number[][], color: string) => { c.fillStyle = color; c.beginPath(); for (const [x, y] of pts) c.lineTo(x, y); c.fill(); };
  const rombo = (m: number, color: string) => poligono([[128, m], [256 - m, 128], [128, 256 - m], [m, 128]], color);
  rombo(0, '#fff'); rombo(12, '#d5231c'); rombo(62, '#fff');
  poligono([[34, 94], [222, 94], [222, 162], [34, 162]], '#0b3b8f');
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#fff'; c.font = "900 46px 'Inter Variable', sans-serif"; c.fillText('METRO', 128, 130, 170);
  poligono([[256, 0], [512, 0], [512, 256], [256, 256]], '#fff');
  poligono([[270, 14], [498, 14], [498, 242], [270, 242]], '#d3101c');
  // Siete estrellas, cuatro sobre tres
  for (let i = 0; i < 7; i++) {
    const x = i < 4 ? 309 + i * 50 : 334 + (i - 4) * 50, y = i < 4 ? 96 : 158;
    poligono(Array.from({ length: 10 }, (_, k) => { const a = (k * Math.PI) / 5 - PI2, r = k % 2 ? 9 : 23; return [x + r * Math.cos(a), y + r * Math.sin(a)]; }), '#fff');
  }
  c.fillStyle = '#fff'; c.font = "italic 900 190px 'Inter Variable', sans-serif"; c.fillText('CAF', 768, 134);
  c.font = "800 100px 'Inter Variable', sans-serif"; c.fillText('NUEVOS MINISTERIOS', 512, 388, 980);
  // Rejilla de la matriz de LED, solo sobre las letras
  c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(20,24,30,.55)';
  for (let i = 0; i < 1024; i += 9) { c.fillRect(i, 256, 2, 256); if (i < 256) c.fillRect(0, 256 + i, 1024, 2); }
});

/**
 * Añade el tren, con cabina en las dos puntas, centrado en (x, y, z). `carril` es la altura del carril desde el centro de la caja.
 * Devuelve la luz que comparten faros, destino y ventanillas.
 */
export function trenMetro(raiz: THREE.Group, x: number, y: number, z: number, carril: number) {
  const pintura = (color: string, roughness = 0.36, metalness = 0.15) =>
    envejecer(new THREE.MeshPhysicalMaterial({ color, roughness, metalness, clearcoat: 0.7, clearcoatRoughness: 0.22 }), 'liso');
  const blanco = pintura('#eef1f3'), azul = pintura('#1c3f9e'), grafito = pintura('#2a3138', 0.42, 0.3), rojo = pintura('#c8141c'), acero = pintura('#8b9198', 0.4, 0.9);
  const goma = envejecer(new THREE.MeshStandardMaterial({ color: '#0c0d0e', roughness: 0.82 }), 'liso');
  const luz = { color: new THREE.Color('#ffe9c8') };
  // Comparten el color con `luz`: al anochecer suben con ella. Por debajo de 1,7 no salta el halo
  const brillo = (m: THREE.MeshStandardMaterial, k: number) => { m.emissive = luz.color; m.emissiveIntensity = k; return envejecer(m, 'liso'); };
  const parabrisas = envejecer(new THREE.MeshPhysicalMaterial({ color: '#07090b', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04 }), 'liso');
  const ventanilla = brillo(new THREE.MeshPhysicalMaterial({ color: '#0b0e11', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.04 }), 0.05);
  const faro = brillo(new THREE.MeshStandardMaterial({ color: '#fff', roughness: 0.3 }), 0.7);
  const lamina = laminaEmblemas();
  const emblema = envejecer(new THREE.MeshPhysicalMaterial({ map: lamina, alphaTest: 0.5, roughness: 0.4, clearcoat: 0.7, clearcoatRoughness: 0.2 }), 'liso');
  const letrero = new THREE.MeshBasicMaterial({ map: lamina, alphaTest: 0.35, color: '#f4f7ff' });
  const piloto = envejecer(new THREE.MeshStandardMaterial({ color: '#5a0508', emissive: '#ff1a10', emissiveIntensity: 0.5, roughness: 0.3 }), 'liso');

  const piezas: THREE.Mesh[] = [];
  const pon = (g: THREE.BufferGeometry, m: THREE.Material) => { piezas.push(malla(g, m)); };
  const caja = (w: number, h: number, d: number, r: number, px: number, py: number, pz: number, m: THREE.Material) => pon(new RoundedBoxGeometry(w, h, d, 3, r).translate(px, py, pz), m);
  const disco = (r: number, largo: number, px: number, py: number, pz: number, m: THREE.Material) => pon(new THREE.CylinderGeometry(r, r, largo, 24).rotateZ(PI2).translate(px, py, pz), m);

  /* ---- Frontal ---- */
  const liso = (y0: number, y1: number): Punto => (a, b) => frontal(a * 2 - 1, mezcla(y0, y1, b));
  pon(chapa(liso(-0.4, 0.61), 0, 0, 24, 12), azul);
  // Techo de la cabina: curvado hasta cerrar en la cumbrera
  const t0 = Math.asin(0.15 / 0.41);
  pon(chapa((a, b) => frontal(a * 2 - 1, 0.45 + 0.41 * Math.sin(mezcla(t0, PI2, b))), 0.012, 0.02, 24, 12), grafito);
  const enMascara = (y0: (s: number) => number, y1: (s: number) => number, margen: number): Punto => (a, b) => {
    const s = a * 2 - 1, h = mezcla(y0(s), y1(s), b);
    return frontal(s * (mascara(h) - margen), h);
  };
  const barbilla = (s: number) => -0.44 + 0.12 * s ** 4;
  pon(chapa(enMascara(barbilla, () => 0.595, 0), 0.03, 0.04, 24, 14), grafito);
  const alfeizar = (s: number) => -0.05 + 0.05 * s * s;
  pon(chapa(enMascara((s) => alfeizar(s) - 0.014, () => 0.575, 0.035), 0.036, 0.02, 24, 12), goma);
  pon(chapa(enMascara(alfeizar, () => 0.56, 0.055), 0.044, 0, 24, 12), parabrisas);
  for (const l of [-1, 1]) {
    // Tres lamas blancas con los cortes en diagonal
    const lama = (y0: number, y1: number): Punto => (a, b) => {
      const h = mezcla(y0, y1, b) + a * 0.09;
      return frontal(l * mezcla(mascara(h) + 0.035, 0.955, a), h);
    };
    for (const [y0, y1] of [[-0.38, -0.205], [-0.19, -0.025], [-0.01, 0.2]]) pon(chapa(lama(y0, y1), 0.022, 0.03, 6, 5), blanco);
    // Filo rojo entre frontal y costado, que se ensancha en la barbilla
    pon(chapa((a, b) => { const h = mezcla(-0.62, 0.6, b); return costado(l, filo(h) - 0.035 * a, h); }, 0.01, 0.02, 2, 16), rojo);
    pon(chapa((a, b) => { const h = mezcla(-0.62, -0.32, b); return frontal(l * mezcla(1, mezcla(0.8, 0.95, b), a), h); }, 0.006, 0.03, 4, 6), rojo);
    // Faro en su alojamiento, piloto y tope de goma
    const [fx, , fz] = frontal(l * 0.66, -0.52);
    caja(0.2, 0.17, 0.34, 0.03, fx - 0.07, -0.5, fz + l * 0.03, grafito);
    disco(0.064, 0.02, fx + 0.03, -0.5, fz, acero);
    disco(0.054, 0.02, fx + 0.035, -0.5, fz, faro);
    disco(0.026, 0.02, fx + 0.03, -0.52, fz + l * 0.12, piloto);
    caja(0.42, 0.24, 0.36, 0.035, 4.13, -0.75, l * 0.52, goma);
    caja(0.36, 0.1, 0.42, 0.03, 4.02, -0.61, l * 0.5, grafito);
  }
  pon(chapa(liso(-0.86, -0.36), -0.13, -0.13, 20, 8), goma); // hueco oscuro bajo la máscara

  /* ---- Parachoques, enganche y mangueras ---- */
  caja(0.3, 0.16, 1.36, 0.04, 4.02, -0.78, 0, goma);
  caja(0.34, 0.24, 0.4, 0.03, 4.2, -0.66, 0, grafito);
  caja(0.2, 0.2, 0.24, 0.03, 4.4, -0.72, 0, goma);
  disco(0.075, 0.08, 4.5, -0.72, 0, grafito);
  disco(0.045, 0.02, 4.55, -0.72, 0, acero);
  caja(0.05, 0.14, 0.05, 0.02, 4.47, -0.87, 0.03, rojo);
  for (const l of [-1, 1]) pon(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[4.24, -0.6, 0.2], [4.36, -0.8, 0.27], [4.32, -0.9, 0.35], [4.22, -0.8, 0.42]].map(([a, b, c]) => new THREE.Vector3(a, b, c * l))), 14, 0.014, 6), goma);

  /* ---- Emblemas y limpiaparabrisas ---- */
  const enFrente = (cy: number, w: number, h: number): Punto => (a, b) => { const v = cy + (b - 0.5) * h; return frontal(((0.5 - a) * w) / (seccion(v) * cintura(v)), v); };
  pon(chapa(enFrente(0.69, 0.34, 0.13), 0.018, 0.004, 6, 6, CASILLA.rombo), emblema);
  pon(chapa(enFrente(-0.215, 0.2, 0.2), 0.038, 0.004, 4, 4, CASILLA.bandera), emblema);
  pon(chapa(enFrente(-0.37, 0.17, 0.085), 0.036, 0.004, 4, 3, CASILLA.fabricante), emblema);
  pon(chapa(enFrente(0.455, 0.96, 0.24), 0.05, 0.002, 14, 3, CASILLA.destino), letrero);
  const limpia = new Barras(), enCristal = (u: number, h: number): P3 => { const p = frontal(u, h); return [p[0] + 0.06, p[1], p[2]]; };
  limpia.linea([enCristal(0.3, -0.03), enCristal(0, 0.02), enCristal(-0.42, -0.02)], 0.014);

  /* ---- Costados: franja azul, blanco, azul y techo ---- */
  const banda = (l: number, y0: number, y1: number): Punto => (a, b) => {
    const h = y1 > 0.8 ? 0.45 + 0.41 * Math.sin(mezcla(Math.asin((y0 - 0.45) / 0.41), PI2, b)) : mezcla(y0, y1, b);
    return costado(l, a < 0.25 ? a * 12 : mezcla(3, filo(h), (a - 0.25) / 0.75), h);
  };
  const recuadro = (l: number, x0: number, x1: number, y0: number, y1: number): Punto => (a, b) => costado(l, mezcla(x0, x1, l > 0 ? a : 1 - a), mezcla(y0, y1, b));
  for (const l of [-1, 1]) {
    pon(chapa(banda(l, -0.86, -0.5), 0.004, 0.02, 16, 5), azul);
    pon(chapa(banda(l, -0.5, 0.48), 0, 0, 16, 12), blanco);
    pon(chapa(banda(l, 0.48, 0.7), 0.004, 0.01, 16, 6), azul);
    pon(chapa(banda(l, 0.7, 0.86), 0, 0, 16, 8), blanco);
    // Ventanillas con su junta: cabina en cuña, viajeros y puertas
    const cuna = (m: number): Punto => (a, b) => { const h = mezcla(-0.02 - m, 0.4 + m, b); return costado(l, mezcla(3.5 - m, filo(h) - 0.17 + m, a), h); };
    pon(chapa(cuna(0.018), 0.005, 0.01, 4, 6), goma);
    pon(chapa(cuna(0), 0.009, 0.01, 4, 6), parabrisas);
    for (const [x0, x1] of [[0.16, 0.6], [0.76, 1.03], [1.11, 1.38], [1.56, 2.62], [2.78, 3.38]]) {
      pon(chapa(recuadro(l, x0 - 0.02, x1 + 0.02, -0.04, 0.42), 0.005, 0.01, 3, 2), goma);
      pon(chapa(recuadro(l, x0, x1, -0.02, 0.4), 0.009, 0.01, 3, 2), ventanilla);
    }
    for (const j of [0.7, 1.07, 1.44, 2.7, 3.44]) pon(chapa(recuadro(l, j - 0.007, j + 0.007, -0.5, 0.48), 0.008, 0.012, 1, 2), goma);
    pon(chapa(recuadro(l, 0, 0.09, -0.84, 0.86), 0.012, 0.03, 1, 40), goma); // fuelle entre coches
    pon(chapa(recuadro(l, 3.52, 3.82, -0.36, -0.14), 0.01, 0, 3, 3, CASILLA.rombo), emblema);
    pon(chapa(recuadro(l, 2.0, 2.18, -0.34, -0.16), 0.008, 0, 1, 1, CASILLA.bandera), emblema);
    // Bogie: ruedas sobre el carril
    for (const rx of [2.75, 3.45]) pon(new THREE.CylinderGeometry(0.21, 0.21, 0.1, 24).rotateX(PI2).translate(rx, carril + 0.21, l * 0.5), acero);
    caja(1.15, 0.12, 0.08, 0.03, 3.1, carril + 0.24, l * 0.6, goma);
  }
  caja(3.8, 0.1, 1.5, 0.03, 1.95, -0.85, 0, goma); // bajos

  piezas.push(limpia.crear(goma) as unknown as THREE.Mesh);
  for (const giro of [0, Math.PI]) for (const p of piezas) {
    const o = giro ? p.clone() : p;
    o.position.set(x, y, z);
    o.rotation.y = giro;
    if (o.material === letrero || o.material === emblema) o.castShadow = false;
    raiz.add(o);
  }
  return luz;
}
