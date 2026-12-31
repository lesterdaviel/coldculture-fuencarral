// Edificio de Fuencarral como pieza de maqueta: fachada, cubierta, nave trasera y corte del subsuelo.
// Eje: fachada en z = 0, calle hacia +z, tienda hacia -z.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MEDIDAS } from '../logica';
import { PALETA, envejecer, ext, int } from '../materials';
import { azar, lienzo, mascaraLogo, pintarLogo } from '../proceduralTextures';
import { Barras, alisar, alisarBisel, caja, instancias, malla, matriz, moldura, plano, uvCaja, type P3 } from '../recursos';
import { geometriaRotulo } from './rotulo';
import { pano } from './ventanas';

const { ancho: W, bajo: BAJO, fondo: FONDO, fondoAlto: ALTO_Z, vano, luz, niveles: NIVELES, cornisa: CORNISA } = MEDIDAS;
const X = W / 2;
const MURO = 0.34;            // grueso del muro de ladrillo: lo que se retranquean las ventanas
/** Media anchura de la peana. */
export const P = 5.4;
const HONDO = 4.4;            // corte del terreno bajo la maqueta
const PI2 = Math.PI / 2;
/** Largo del rótulo: el 85 % del ancho del hueco, como en la foto. */
const ROTULO = 2.3;
/** Altura de las juntas horizontales del granito. */
const HILADAS = [0.66, 1.56, 2.46, 3.36, BAJO];

type Hueco = { w: number; h: number; flecha?: number };

/** Traza el hueco de izquierda a derecha, o al revés, dentro del contorno. Sin flecha, el dintel es recto. */
function trazar(s: THREE.Path, cx: number, { w, h, flecha = 0 }: Hueco, inverso = false) {
  const m = (inverso ? -w : w) / 2;
  s.lineTo(cx - m, 0); s.lineTo(cx - m, h);
  if (flecha) s.quadraticCurveTo(cx, h + flecha * 2, cx + m, h); else s.lineTo(cx + m, h);
  s.lineTo(cx + m, 0);
}
/** El contorno del hueco de la piedra, metido `d` metros hacia dentro por igual. */
const metido = (d: number): Hueco => {
  const t = (4 * vano.flecha) / vano.w, baja = d * (Math.hypot(1, t) - t);
  return { w: vano.w - 2 * d, h: vano.h - baja, flecha: vano.flecha - d + baja };
};
/** Pieza entre dos contornos, abierta por abajo. */
function entre(cx: number, fuera: Hueco, dentro: Hueco) {
  const s = new THREE.Shape();
  s.moveTo(cx - fuera.w / 2, 0);
  trazar(s, cx, fuera); trazar(s, cx, dentro, true);
  s.closePath();
  return s;
}

function muroConHuecos(alto: number, medio: number, a: Hueco) {
  const s = new THREE.Shape();
  s.moveTo(-medio, 0);
  for (const cx of MEDIDAS.arcos) trazar(s, cx, a);
  s.lineTo(medio, 0); s.lineTo(medio, alto); s.lineTo(-medio, alto);
  s.closePath();
  return s;
}

/** `mete`: parte del bisel que se come la pieza, para redondear más el canto sin agrandar el contorno. */
const extruir = (s: THREE.Shape, depth: number, bisel = 0, mete = 0) => {
  const g = new THREE.ExtrudeGeometry(s, {
    depth, curveSegments: 24, bevelEnabled: bisel > 0, bevelSize: bisel, bevelOffset: -mete, bevelThickness: bisel, bevelSegments: mete ? 6 : 3,
  });
  return uvCaja(mete ? alisarBisel(g) : alisar(g));
};

function placa(txt: string[], w: number, h: number) {
  const m = envejecer(new THREE.MeshPhysicalMaterial({
    roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.12,
    map: lienzo(512, Math.round((512 * h) / w), (c, cw, ch) => {
      c.fillStyle = '#eeeadf'; c.fillRect(0, 0, cw, ch);
      c.strokeStyle = c.fillStyle = '#1d3f86'; c.lineWidth = cw * 0.025;
      c.strokeRect(cw * 0.04, cw * 0.04, cw * 0.92, ch - cw * 0.08);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `400 ${ch / (txt.length + 0.9)}px Anton, sans-serif`;
      txt.forEach((t, i) => c.fillText(t, cw / 2, ch * ((i + 1) / (txt.length + 1)) + ch * 0.02, cw * 0.82));
    }),
  }), 'liso');
  return malla(new THREE.BoxGeometry(w, h, 0.03), m);
}

/* ---------- Cubierta ---------- */

/** Teja árabe: media caña troncocónica. Cada hilada solapa a la de abajo. */
function tejado(raiz: THREE.Group) {
  const vuelo = 0.48, medio = ALTO_Z / 2, alto = 1.5, base = CORNISA + 0.3;
  const faldon = new THREE.Shape([
    new THREE.Vector2(-medio - vuelo + 0.08, 0), new THREE.Vector2(medio + vuelo - 0.08, 0), new THREE.Vector2(0, alto - 0.03),
  ]);
  const tablero = malla(uvCaja(new THREE.ExtrudeGeometry(faldon, { depth: W + 0.5, bevelEnabled: false })), ext.revoco, -X - 0.25, base, -medio);
  tablero.rotation.y = PI2;
  raiz.add(tablero);

  const cana = new THREE.CylinderGeometry(0.088, 0.108, 0.5, 9, 1, true, -PI2, Math.PI);
  const uv = cana.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.34, uv.getY(i) * 0.5);
  cana.rotateX(PI2); // eje a lo largo de +z, lomo hacia arriba
  cana.computeBoundingBox();
  if (cana.boundingBox!.max.y < 0.05) cana.rotateZ(Math.PI);
  const canal = cana.clone().rotateZ(Math.PI);
  const r = azar(77), cobijas: THREE.Matrix4[] = [], canales: THREE.Matrix4[] = [], tonos: string[] = [];
  const TONOS = ['#ffffff', '#f1ddd0', '#d9c2b2', '#ffe6d2', '#c9a796', '#e8cdb8', '#b89a8a'];
  const largo = Math.hypot(medio + vuelo, alto), ang = Math.atan2(alto, medio + vuelo), paso = 0.2;
  const cols = Math.floor((W + 0.62) / paso), filas = Math.ceil(largo / 0.4);
  for (const s of [0, 1]) for (let c = 0; c <= cols; c++) for (let f = 0; f < filas; f++) {
    const d = f * 0.4 + 0.16, x = -((cols * paso) / 2) + c * paso;
    const z = medio + vuelo - d * Math.cos(ang), y = base + d * Math.sin(ang);
    const pon = (px: number, alza: number) => {
      const m = matriz(px + (r() - 0.5) * 0.014, y + alza + r() * 0.012, -medio + (s ? -z : z), (s ? Math.PI : 0) + (r() - 0.5) * 0.05, ang - 0.03 + (r() - 0.5) * 0.025);
      return m;
    };
    cobijas.push(pon(x, 0.075)); tonos.push(TONOS[Math.floor(r() * TONOS.length)]);
    if (c < cols) canales.push(pon(x + paso / 2, 0.085));
  }
  raiz.add(instancias(cana, ext.teja, cobijas, tonos), instancias(canal, ext.teja, canales, tonos.slice().reverse()));
  const lomo: THREE.Matrix4[] = [];
  for (let i = 0; i < 22; i++) lomo.push(matriz(-W / 2 - 0.1 + i * 0.41, base + alto + 0.05, -medio, PI2, -0.03, [1.25, 1.25, 1]));
  raiz.add(instancias(cana, ext.teja, lomo, tonos.slice(9)));

  for (const x of [-2.05, 2.05]) buhardilla(raiz, x);
  for (const [x, z, h] of [[-2.8, -3, 1.9], [2.4, -6.3, 1.7]]) {
    raiz.add(caja(0.8, h, 0.6, ext.ladrillo, x, CORNISA + 0.6, z));
    raiz.add(moldura([[0, -0.08], [0.06, -0.04], [0.09, 0.04], [0.09, 0.1], [-0.3, 0.13]], x - 0.4, x + 0.4, z - 0.3, z + 0.3, ext.moldura, CORNISA + 0.6 + h));
    for (const d of [-0.18, 0.18]) raiz.add(malla(new THREE.CylinderGeometry(0.085, 0.11, 0.34, 14), ext.teja, x + d, CORNISA + 0.85 + h, z));
  }
}

/** Buhardilla de zinc y teja sobre el faldón de la calle. */
function buhardilla(raiz: THREE.Group, x: number) {
  const y = CORNISA + 0.42, z = -0.75, w = 1.25, h = 1.02, fondo = 2.6;
  raiz.add(caja(w, h, fondo, ext.revoco, x, y, z - fondo / 2));
  raiz.add(moldura([[0, -0.05], [0.05, -0.03], [0.09, 0.03], [0.09, 0.07], [-0.3, 0.08]], x - w / 2, x + w / 2, z - fondo, z, ext.moldura, y + h));
  const fronton = new THREE.Shape([new THREE.Vector2(-w / 2 - 0.1, 0), new THREE.Vector2(w / 2 + 0.1, 0), new THREE.Vector2(0, 0.34)]);
  raiz.add(malla(uvCaja(new THREE.ExtrudeGeometry(fronton, { depth: fondo, bevelEnabled: false })), ext.moldura, x, y + h + 0.06, z - fondo + 0.04));
  for (const s of [-1, 1]) {
    const t = caja(0.86, 0.035, fondo + 0.12, ext.zinc, 0, 0, 0);
    t.position.set(x + s * 0.39, y + h + 0.26, z - fondo / 2 + 0.05);
    t.rotation.z = -s * Math.atan2(0.34, w / 2 + 0.1);
    raiz.add(t);
  }
  raiz.add(pano(0.72, 0.8, x, y + 0.12, z + 0.006));
  const v = malla(new THREE.PlaneGeometry(0.72, 0.8), ext.vidrio, x, y + 0.52, z + 0.03);
  v.castShadow = false;
  raiz.add(v);
  for (const l of [-0.4, 0, 0.4]) raiz.add(caja(l ? 0.09 : 0.05, 0.9, 0.09, ext.moldura, x + l, y + 0.07, z + 0.03));
  for (const l of [0.05, 0.94]) raiz.add(caja(0.98, 0.08, 0.12, ext.moldura, x, y + l, z + 0.04));
}

/** Máquinas de aire, bajantes, cables y antena: lo que delata que el edificio está en uso. */
function instalaciones(raiz: THREE.Group) {
  const cables = new Barras(), tubos = new Barras();
  const aspa = new THREE.TorusGeometry(0.2, 0.012, 6, 28), rejas: THREE.Matrix4[] = [];
  for (const [x, y, z, ry] of [[0, 4.42, -10.6, 0], [0, 4.42, -13.6, 0.04], [X + 0.24, 6.1, -6.9, PI2], [X + 0.24, 9.2, -6.9, PI2]]) {
    const c = malla(new RoundedBoxGeometry(0.92, 0.66, 0.36, 3, 0.03), ext.plastico, x, y + 0.33, z);
    c.rotation.y = ry;
    raiz.add(c);
    const f = new THREE.Vector3(Math.sin(ry), 0, Math.cos(ry)), l = new THREE.Vector3(f.z, 0, -f.x);
    const o = c.position.clone().addScaledVector(f, 0.18).addScaledVector(l, -0.15);
    const disco = malla(new THREE.CircleGeometry(0.23, 28), ext.cable, o.x, o.y, o.z);
    disco.position.addScaledVector(f, 0.003); disco.rotation.y = ry;
    raiz.add(disco);
    for (const s of [0.45, 0.75, 1.05]) rejas.push(matriz(o.x + f.x * 0.012, o.y, o.z + f.z * 0.012, ry, 0, [s, s, 1]));
    for (const s of [-0.34, 0.34]) cables.barra([x + l.x * s - f.x * 0.2, y - 0.03, z + l.z * s - f.z * 0.2], [x + l.x * s + f.x * 0.16, y - 0.03, z + l.z * s + f.z * 0.16], 0.04);
  }
  raiz.add(instancias(aspa, ext.zinc, rejas));
  // Líneas frigoríficas por la medianera y cruce de fachada
  cables.linea([[X + 0.06, 9.3, -7.3], [X + 0.05, 9.25, -7.7], [X + 0.05, 4.7, -7.75], [X - 0.5, 4.5, -9.3]], 0.035);
  cables.linea([[X + 0.05, 6.3, -7.3], [X + 0.05, 6.1, -7.6], [X + 0.05, 4.7, -7.68]], 0.03);
  cables.linea([[0.4, 4.6, -10.7], [0.62, 4.36, -11], [0.62, 4.36, -13.4], [0.42, 4.6, -13.6]], 0.035);
  for (const dy of [0, 0.045]) {
    const pts: P3[] = [];
    for (let i = 0; i <= 24; i++) pts.push([-3.66 + (i * (X + 3.66)) / 24, 4.14 + dy - 0.025 * Math.sin((i / 24) * Math.PI * 4) ** 2, 0.068]);
    cables.linea(pts, 0.014);
  }
  // Acometida: caja de registro y tubo que sube junto a la bajante hasta la tercera planta
  raiz.add(malla(new RoundedBoxGeometry(0.26, 0.3, 0.11, 2, 0.012), ext.cable, -3.72, 4.72, 0.05));
  cables.linea([[-3.72, 4.6, 0.05], [-3.72, 4.52, 0.16], [-3.72, 4.16, 0.16], [-3.66, 4.12, 0.068]], 0.022).linea([[-3.66, 4.86, 0.02], [-3.66, NIVELES[2] + 0.4, 0.02], [-3.1, NIVELES[2] + 0.4, 0.02]], 0.018);
  // Bajantes de zinc con abrazaderas
  for (const x of [-X + 0.13, X - 0.13]) {
    // Rodean la imposta con un codo, como las de verdad
    tubos.linea([[x, CORNISA - 0.2, 0.1], [x, 4.62, 0.1], [x, 4.5, 0.21], [x, 4.16, 0.21], [x, 4.04, 0.1], [x, 0.35, 0.1], [x, 0.22, 0.2]], 0.095);
    for (let y = 1; y < CORNISA - 1; y += 1.6) tubos.barra([x, y, 0.1], [x, y + 0.05, 0.1], 0.125);
  }
  tubos.barra([-3.2, 4.4, -16.2], [-3.2, 5.7, -16.2], 0.22).barra([-3.2, 5.7, -16.2], [-3.2, 5.82, -16.2], 0.34);
  // Antena de televisión
  const ay = CORNISA + 1.7;
  cables.barra([1, ay, -4.6], [1, ay + 2.3, -4.6], 0.035).barra([0.35, ay + 2.1, -4.6], [1.65, ay + 2.1, -4.6], 0.02);
  for (let i = 0; i < 7; i++) cables.barra([0.4 + i * 0.2, ay + 2.1, -4.95 + i * 0.03], [0.4 + i * 0.2, ay + 2.1, -4.25 - i * 0.03], 0.012);
  raiz.add(cables.crear(ext.cable, true), tubos.crear(ext.zinc, true));
}

/** Boca de Metro «Tribunal» en el extremo izquierdo de la acera: hueco, escalones y huella. */
export const BOCA = { x: -4.05, z0: 0.35, z1: 2.45, pasos: 10, huella: 0.21, alza: 0.21 };

/** Revestimiento, barandilla y señal de la boca de Metro. */
function bocaMetro(raiz: THREE.Group) {
  const { x, z0, z1, pasos, huella, alza } = BOCA, w = x + P, cx = (x - P) / 2;
  // Peldaños de granito con mamperlán
  for (let i = 0; i < pasos; i++) raiz.add(malla(uvCaja(new RoundedBoxGeometry(w - 0.04, 0.05, huella + 0.03, 1, 0.008)), ext.bordillo, cx, -2.1 + (i + 1) * alza - 0.02, z1 - (i + 0.5) * huella + 0.012));
  // Muros de azulejo blanco: el lateral interior y los dos testeros
  const pared = new THREE.Shape([[z0, 0], [z1, 0], [z1, -0.55], [3.77, -1.6], [3.3, -2.1], [z1, -2.1], [z0, 0]].map(([a, b]) => new THREE.Vector2(-a, b)));
  const lateral = malla(uvCaja(new THREE.ShapeGeometry(pared)), ext.azulejo, x - 0.012, 0, 0);
  lateral.rotation.y = -PI2; // mira hacia el corte de la maqueta
  raiz.add(lateral, plano(w, 0.55, ext.azulejo, cx, -0.275, z1 - 0.004, 0, Math.PI));
  const franja = caja(0.02, 0.1, z1 - z0 - 0.7, envejecer(new THREE.MeshPhysicalMaterial({ color: '#0b3b8f', roughness: 0.25, clearcoat: 1 }), 'liso'), x - 0.02, -0.34, (z0 + z1) / 2 + 0.3);
  raiz.add(franja);
  // Pretil de granito y barandilla
  const reja = new Barras();
  raiz.add(caja(0.12, 0.2, z1 - z0 + 0.1, ext.bordillo, x + 0.05, 0, (z0 + z1) / 2), caja(w + 0.1, 0.2, 0.12, ext.bordillo, cx + 0.05, 0, z1 + 0.05));
  for (const h of [0.34, 1.02]) reja.linea([[x + 0.05, h, z0], [x + 0.05, h, z1 + 0.05], [-P + 0.03, h, z1 + 0.05]], h > 1 ? 0.045 : 0.025);
  for (let i = 0; i <= 14; i++) { const z = z0 + ((z1 + 0.05 - z0) * i) / 14; reja.barra([x + 0.05, 0.2, z], [x + 0.05, 1.02, z], i % 14 ? 0.018 : 0.045); }
  for (let i = 1; i <= 8; i++) { const a = x + 0.05 - ((w + 0.02) * i) / 8; reja.barra([a, 0.2, z1 + 0.05], [a, 1.02, z1 + 0.05], i % 8 ? 0.018 : 0.045); }
  reja.barra([x - 0.05, -1.2, z1 - 0.15], [x - 0.05, 0.75, z0 + 0.1], 0.035); // pasamanos
  // Señal: rombo rojo con banda azul
  const [sx, sz] = [x + 0.05, z0 - 0.02];
  reja.barra([sx, 0, sz], [sx, 2.5, sz], 0.06);
  raiz.add(reja.crear(ext.forja, true));
  const cara = lienzo(512, 360, (c, a, b) => {
    c.fillStyle = '#fff'; c.beginPath(); c.moveTo(a / 2, 0); c.lineTo(a, b / 2); c.lineTo(a / 2, b); c.lineTo(0, b / 2); c.fill();
    c.lineWidth = 34; c.strokeStyle = '#d5231c'; c.beginPath(); c.moveTo(a / 2, 34); c.lineTo(a - 48, b / 2); c.lineTo(a / 2, b - 34); c.lineTo(48, b / 2); c.closePath(); c.stroke();
    c.fillStyle = '#0b3b8f'; c.fillRect(38, b / 2 - 44, a - 76, 88);
    c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '400 66px Anton, sans-serif'; c.fillText('TRIBUNAL', a / 2, b / 2 + 4, a - 120);
  });
  const rombo = new THREE.Shape([[-0.42, 0], [0, -0.295], [0.42, 0], [0, 0.295]].map(([a, b]) => new THREE.Vector2(a, b)));
  const g = new THREE.ExtrudeGeometry(rombo, { depth: 0.05, bevelEnabled: false }), uv = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 0.84 + 0.5, p.getY(i) / 0.59 + 0.5);
  raiz.add(malla(g, envejecer(new THREE.MeshPhysicalMaterial({ map: cara, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 }), 'liso'), sx, 2.72, sz - 0.025));
}

/** Cantos y bloques que asoman de los estratos: rompen el plano del corte. */
function piedras(raiz: THREE.Group, z0: number, z1: number) {
  const r = azar(63), g = new THREE.IcosahedronGeometry(1, 1), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    // Mismo desplazamiento para los vértices que comparten posición: la piedra no se abre
    const k = 0.78 + 0.34 * Math.abs(Math.sin(p.getX(i) * 7.1 + p.getY(i) * 5.3 + p.getZ(i) * 9.7));
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  const lista: THREE.Matrix4[] = [], tonos: string[] = [], TONOS = ['#8a8178', '#6f665d', '#a3957f', '#7c5b46', '#59544f'];
  const pon = (n: number, y0: number, y1: number, a: number, b: number) => {
    for (let i = 0; i < n; i++) {
      const y = y0 + (y1 - y0) * r(), t = a + (b - a) * r() ** 2, lado = Math.floor(r() * 4), s: P3 = [t * (0.8 + r() * 0.6), t * (0.6 + r() * 0.4), t * 0.6];
      const z = z0 + (z1 - z0) * r(), x = -P + 2 * P * r();
      if (lado < 2 && Math.hypot(z - 4.6, y + 2.85) < 1.6 + t) continue;            // túnel
      if (lado === 0 && z > BOCA.z0 - 0.2 && z < 4 && y > -2.4) continue;            // boca de Metro
      const pos: P3 = lado === 0 ? [-P, y, z] : lado === 1 ? [P, y, z] : lado === 2 ? [x, y, z0] : [x, y, z1];
      lista.push(matriz(...pos, lado < 2 ? PI2 : 0, 0, s)); tonos.push(TONOS[Math.floor(r() * TONOS.length)]);
    }
  };
  pon(620, -1.75, -0.95, 0.025, 0.1);
  pon(210, -4.62, -4.05, 0.12, 0.34);
  pon(120, -3.9, -1.9, 0.02, 0.06);
  raiz.add(instancias(g, ext.piedra, lista, tonos));
}

/** Corte del terreno: estratos, colectores y el túnel de Metro que pasa bajo la calle. */
function subsuelo(raiz: THREE.Group) {
  const Z = 4.6, Y = -2.85, R = 1.5, z0 = -17.7, z1 = 7.3;
  const s = new THREE.Shape([
    new THREE.Vector2(z0, -0.3 - HONDO), new THREE.Vector2(z1, -0.3 - HONDO), new THREE.Vector2(z1, -0.3), new THREE.Vector2(z0, -0.3),
  ]);
  s.holes.push(new THREE.Path().absarc(Z, Y, R, 0, Math.PI * 2, true));
  // Perfil de la boca de Metro: escalera, pasillo y encuentro con el túnel. Se ve en sección por la izquierda.
  const e = new THREE.Shape();
  e.moveTo(z0, -0.3 - HONDO); e.lineTo(z1, -0.3 - HONDO); e.lineTo(z1, -0.3); e.lineTo(BOCA.z1, -0.3); e.lineTo(BOCA.z1, -0.55); e.lineTo(3.77, -1.6);
  e.absarc(Z, Y, R, 2.157, 2.618, true);
  e.lineTo(BOCA.z1, -2.1);
  for (let i = 0; i < BOCA.pasos; i++) { const y = -2.1 + i * BOCA.alza, z = BOCA.z1 - i * BOCA.huella; e.lineTo(z, y + BOCA.alza); e.lineTo(z - BOCA.huella, y + BOCA.alza); }
  e.lineTo(BOCA.z0, -0.3); e.lineTo(z0, -0.3);
  for (const [forma, x0, x1] of [[s, BOCA.x, P], [e, -P, BOCA.x]] as const) {
    const g = uvCaja(new THREE.ExtrudeGeometry(forma, { depth: x1 - x0, curveSegments: 40, bevelEnabled: false }).rotateY(-PI2).translate(x1, 0, 0));
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) + 5.9); // la superficie coincide con el borde alto de la textura
    raiz.add(malla(g, ext.estratos));
  }
  bocaMetro(raiz);
  piedras(raiz, z0, z1);
  raiz.add(caja(P * 2 + 0.3, 0.16, z1 - z0 + 0.3, ext.cable, 0, -0.46 - HONDO, (z0 + z1) / 2));

  const boveda = envejecer((ext.hormigon.clone() as THREE.MeshStandardMaterial), 'liso');
  boveda.side = THREE.BackSide;
  const tubo = new THREE.CylinderGeometry(R, R, P * 2, 54, 8, true).rotateZ(PI2);
  const tu = tubo.attributes.uv;
  for (let i = 0; i < tu.count; i++) tu.setXY(i, tu.getY(i) * P * 2, tu.getX(i) * 9.4);
  // Se abre la bóveda donde desemboca el pasillo
  const ti = tubo.index!, tp = tubo.attributes.position, quedan: number[] = [];
  for (let i = 0; i < ti.count; i += 3) {
    const v = [0, 1, 2].map((k) => ti.getX(i + k)), cx = Math.min(...v.map((k) => tp.getX(k)));
    const a = Math.atan2(v.reduce((q, k) => q + tp.getY(k), 0), v.reduce((q, k) => q + tp.getZ(k), 0));
    if (!(cx < BOCA.x - 0.01 && a > 2.157 && a < 2.618)) quedan.push(...v);
  }
  tubo.setIndex(quedan);
  raiz.add(malla(tubo, boveda, 0, Y, Z));
  const dovelas: THREE.Matrix4[] = [];
  for (let i = 0; i <= 9; i++) dovelas.push(matriz(-P + i * 1.2, Y, Z, PI2, 0, i % 9 ? [1, 1, 1] : [1.02, 1.02, 2]));
  raiz.add(instancias(new THREE.TorusGeometry(R - 0.02, 0.06, 8, 48), ext.hormigon, dovelas));
  raiz.add(caja(P * 2, 0.34, 2.1, ext.hormigon, 0, Y - R + 0.04, Z));
  const via = new Barras();
  for (const d of [-0.5, 0.5]) via.barra([-P, Y - R + 0.44, Z + d], [P, Y - R + 0.44, Z + d], 0.06, 0.1);
  via.barra([-P, Y + R - 0.14, Z], [P, Y + R - 0.14, Z], 0.03);
  raiz.add(via.crear(int.acero));

  // Coche de Metro
  const blanco = envejecer(new THREE.MeshPhysicalMaterial({ color: '#dfe3e6', roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 }), 'liso');
  const azul = envejecer(new THREE.MeshPhysicalMaterial({ color: '#123f8c', roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 }), 'liso');
  const luzTren = new THREE.MeshBasicMaterial({ color: '#ffe9c8' });
  const fy = Y - 0.02;
  raiz.add(malla(new RoundedBoxGeometry(8.6, 1.72, 1.66, 6, 0.22), blanco, -0.3, fy, Z));
  raiz.add(malla(new RoundedBoxGeometry(8.64, 0.36, 1.7, 4, 0.12), azul, -0.3, fy - 0.62, Z));
  for (const l of [-1, 1]) for (let i = 0; i < 6; i++) {
    const v = plano(0.95, 0.56, luzTren, -3.7 + i * 1.3, fy + 0.22, Z + l * 0.836, 0, l > 0 ? 0 : Math.PI);
    v.receiveShadow = false; raiz.add(v);
  }
  const frente = plano(1.1, 0.62, ext.cable, 4.006, fy + 0.24, Z, 0, PI2);
  raiz.add(frente);
  for (const d of [-0.52, 0.52]) { const f = malla(new THREE.CircleGeometry(0.08, 16), luzTren, 4.012, fy - 0.32, Z + d); f.rotation.y = PI2; f.castShadow = false; raiz.add(f); }

  // Colectores y conducciones que asoman por el corte
  const boca = (x: number, y: number, z: number, r: number, lateral: boolean, m: THREE.Material) => {
    const t = malla(new THREE.CylinderGeometry(r, r, 0.4, 22), m, x, y, z);
    const n = malla(new THREE.CircleGeometry(r * 0.78, 22), ext.cable, x + (lateral ? 0.201 : 0), y, z + (lateral ? 0 : 0.201));
    if (lateral) { t.rotation.z = PI2; n.rotation.y = PI2; } else t.rotation.x = PI2;
    raiz.add(t, n);
  };
  const naranja = envejecer(new THREE.MeshStandardMaterial({ color: '#b4532a', roughness: 0.6 }), 'liso');
  for (const lateral of [false, true]) {
    const en = (a: number, y: number, r: number, m: THREE.Material) => lateral ? boca(P - 0.06, y, a, r, true, m) : boca(a, y, 7.24, r, false, m);
    en(lateral ? -1.4 : -3.4, -1.25, 0.17, naranja);
    en(lateral ? -1.9 : -2.9, -1.15, 0.08, ext.zinc);
    en(lateral ? -2.2 : -2.65, -1.1, 0.06, ext.plastico);
    en(lateral ? -12.6 : 3.1, lateral ? -1.9 : -1.45, 0.36, ext.hormigon);
  }
  return luzTren;
}

/* ---------- Sillería ---------- */

/** Placas de granito de gran formato, a haz y con la junta casi cerrada. No hay dovelas: las de arriba se recortan contra el marco. */
function silleria(raiz: THREE.Group) {
  const r = azar(41), junta = 0.003, m = vano.w / 2, [izq, der] = MEDIDAS.arcos;
  /** Semiancho que ocupa el hueco a cada altura. */
  const ocupa = (y: number) => (y <= vano.h ? m : m * Math.sqrt(Math.max(0, 1 - (y - vano.h) / vano.flecha))) + (y < vano.h + vano.flecha ? 0.002 : 0);
  const placa = (a: (y: number) => number, b: (y: number) => number, y0: number, y1: number) => {
    // Los bordes rectos no necesitan puntos intermedios; los que siguen la curva, sí
    const ys = y1 <= vano.h ? [y0, y1] : [y0, ...Array.from({ length: 33 }, (_, i) => Math.max(y0, vano.h) + (Math.min(y1, vano.h + vano.flecha) - Math.max(y0, vano.h)) * Math.sin((i / 32) * PI2)), y1];
    const pts = [...ys.map((y) => new THREE.Vector2(b(y) - junta, y)), ...ys.map((y) => new THREE.Vector2(a(y) + junta, y)).reverse()].filter((p, i, l) => !i || p.distanceTo(l[i - 1]) > 1e-4);
    const g = uvCaja(alisar(new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: 0.05, bevelSize: 0.003, bevelOffset: -0.003, bevelThickness: 0.004, bevelSegments: 1 })));
    const uv = g.attributes.uv, du = r() * 2.4, dv = r() * 2.1; // cada placa sale de otra parte de la cantera
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) + du, uv.getY(i) + dv);
    raiz.add(malla(g, ext.sillar, 0, 0, -0.052 + (r() - 0.5) * 0.002));
  };
  // Hiladas de un cuarto de la altura del hueco, como en la foto; en cada machón, una sola placa de lado a lado
  for (let f = 0, y0 = 0; f < HILADAS.length; y0 = HILADAS[f++]) {
    const y1 = HILADAS[f], panos: [(y: number) => number, (y: number) => number][] = [
      [() => -X, (y) => izq - ocupa(y)], [(y) => izq + ocupa(y), (y) => der - ocupa(y)], [(y) => der + ocupa(y), () => X],
    ];
    for (const [a, b] of panos) placa(a, b, y0 + junta, y1 - junta);
  }
}

/* ---------- Edificio ---------- */

/** Media hoja de contraventana de lamas, de 1 m de alto: la instancia la estira a la altura del hueco. */
const HOJA = 0.305;
function hojaDeLamas() {
  const liston = (w: number, h: number, d: number, x: number, y: number, rx = 0) => new THREE.BoxGeometry(w, h, d).rotateX(rx).translate(x, y, 0);
  const g = [-1, 1].map((l) => liston(0.044, 1, 0.034, l * (HOJA / 2 - 0.022), 0.5));
  for (const y of [0.02, 0.46, 0.98]) g.push(liston(HOJA - 0.08, 0.04, 0.034, 0, y));
  for (let i = 0; i < 32; i++) { const y = 0.054 + i * 0.0288; if (Math.abs(y - 0.46) > 0.02) g.push(liston(HOJA - 0.08, 0.026, 0.006, 0, y, -0.65)); }
  return uvCaja(mergeGeometries(g)!);
}

/** Cómo es cada planta: hueco y vuelo menguan al subir. `hojas`: apertura de las cuatro contraventanas, de 0 (cerrada) a 1 (plegada). */
const PISOS = [
  { alto: 2.55, vuelo: 0.62, hojas: [[1, 1], [1, 0.6]] },
  { alto: 2.4, vuelo: 0.56, hojas: [[1, 0.55], [1, 1]] },
  { alto: 2.25, vuelo: 0.5, hojas: [[0, 0], [1, 1]] },
  { alto: 2, vuelo: 0.44, hojas: [[1, 1], [0, 0.6]] },
];
/** Macetas: planta, eje, sitio en la baranda y tono de la jardinera. */
const MACETAS: [number, number, number, string][] = [[0, 0, -0.62, '#4d6b52'], [0, 0, 0.12, '#b5603c'], [2, 1, 0.45, '#b5603c']];

/** Ancho de la cenefa que rodea los huecos. */
const CENEFA = 0.24;
type P2 = [number, number];

/** Las cuatro plantas de viviendas: dos ejes de balcones, a plomo con los dos arcos. */
function viviendas(raiz: THREE.Group) {
  const alto = CORNISA - BAJO, r = azar(19), HW = 0.65, BW = 1.18; // medio hueco y medio balcón
  const muro = new THREE.Shape([[-X, 0], [X, 0], [X, alto], [-X, alto]].map(([a, b]) => new THREE.Vector2(a, b)));
  const forja = new Barras(), marcos = new Barras(), gotas = new Barras(), vidrios: THREE.BufferGeometry[] = [];
  const aros: THREE.Matrix4[] = [], nudos: THREE.Matrix4[] = [], hojas: THREE.Matrix4[] = [], tonos: string[] = [], verdes: THREE.Matrix4[] = [];
  // Tira plana de azulejo entre dos bordes, el interior (p) y el exterior (q). `eje`: por dónde corre el dibujo; `u`: su columna en la textura
  const cintas: THREE.BufferGeometry[] = [];
  const tira = (p0: P2, p1: P2, q0: P2, q1: P2, eje: 0 | 1, [u0, u1] = [0, CENEFA]) => {
    const v = [p0, p1, q1, q0], uv = v.map((p, i) => [i < 2 ? u0 : u1, p[eje]]);
    const dir = (v[1][0] - v[0][0]) * (v[2][1] - v[0][1]) - (v[1][1] - v[0][1]) * (v[2][0] - v[0][0]) > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(dir.flatMap((i) => [...v[i], 0.004]), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(dir.flatMap(() => [0, 0, 1]), 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(dir.flatMap((i) => uv[i]), 2));
    cintas.push(g);
  };
  // La primera losa es fina y moldurada; las de arriba, sillares gruesos con la cara inferior en chaflán
  const FINA: [number, number][] = [[-0.03, -0.17], [0, -0.16], [0.03, -0.11], [0.03, -0.06], [0.06, -0.03], [0.06, 0.03], [-0.5, 0.035]];
  const GRUESA: [number, number][] = [[-0.2, -0.3], [-0.17, -0.3], [-0.03, -0.17], [0.01, -0.15], [0.01, -0.06], [0.04, -0.04], [0.04, 0.03], [-0.5, 0.035]];
  PISOS.forEach(({ alto: h, vuelo: bz, hojas: apertura }, f) => MEDIDAS.arcos.forEach((x, eje) => {
    const y = NIVELES[f], v = y - BAJO, yb = y - 0.03;
    const hueco = new THREE.Path();
    hueco.moveTo(x - HW, v); hueco.lineTo(x - HW, v + h); hueco.lineTo(x + HW, v + h); hueco.lineTo(x + HW, v); hueco.closePath();
    muro.holes.push(hueco);
    // Recercado liso y mochetas enlucidas
    for (const l of [-1, 1]) {
      raiz.add(malla(uvCaja(new RoundedBoxGeometry(0.16, h, 0.09, 2, 0.012)), ext.moldura, x + l * (HW + 0.08), y + h / 2, 0.015));
      raiz.add(caja(0.02, h, MURO - 0.05, ext.moldura, x + l * (HW - 0.01), y, -MURO / 2 - 0.01));
    }
    raiz.add(malla(uvCaja(new RoundedBoxGeometry(HW * 2 + 0.32, 0.17, 0.1, 2, 0.012)), ext.moldura, x, y + h + 0.085, 0.02));
    raiz.add(caja(HW * 2, 0.02, MURO - 0.05, ext.moldura, x, y + h - 0.02, -MURO / 2 - 0.01));
    // Cenefa a inglete alrededor del recercado; la última se mete bajo el friso
    const xi = HW + 0.16, yi = y + h + 0.17, c = CENEFA;
    for (const l of [-1, 1]) tira([x + l * xi, y], [x + l * xi, yi], [x + l * (xi + c), y], [x + l * (xi + c), yi + c], 1);
    tira([x - xi, yi], [x + xi, yi], [x - xi - c, yi + c], [x + xi + c, yi + c], 0);

    // Interior, dos hojas de madera con zócalo ciego y un vidrio por cuarterón: ninguno queda del todo a plomo
    raiz.add(pano(HW * 2 - 0.04, h - 0.02, x, y, -MURO + 0.012));
    const zm = -MURO + 0.11, medio = 0.58 + (h - 0.62) * 0.56;
    for (const l of [-0.6, -0.034, 0.034, 0.6]) marcos.barra([x + l, y, zm], [x + l, y + h - 0.02, zm], 0.062, 0.056);
    for (const a of [0.04, 0.56, medio, h - 0.05]) marcos.barra([x - 0.62, y + a, zm], [x + 0.62, y + a, zm], 0.052, 0.056);
    marcos.barra([x - 0.6, y + 0.3, zm - 0.005], [x + 0.6, y + 0.3, zm - 0.005], 0.024, 0.5);
    for (const l of [-1, 1]) for (const [a, b] of [[0.56, medio], [medio, h - 0.05]])
      vidrios.push(new THREE.PlaneGeometry(0.53, b - a).rotateX((r() - 0.5) * 0.012).rotateY((r() - 0.5) * 0.02).translate(x + l * 0.317, y + (a + b) / 2, zm - 0.012));

    // Contraventanas de librillo: cada lado son dos medias hojas que se pliegan en fuelle contra la mocheta
    for (const [i, l] of [-1, 1].entries()) {
      const ang = apertura[eje][i] * 1.5, c = Math.cos(ang), n = Math.sin(ang), tono = ['#ffffff', '#e4ecdf', '#cfd6d6'][(f * 2 + eje) % 3];
      for (const q of [0, 1]) {
        hojas.push(matriz(x + l * (HW - 0.025 - HOJA * c * (q + 0.5) - 0.04 * n * (q + 0.5)), y + 0.02, -0.04 + (HOJA * n) / 2, (q ? -l : l) * ang, 0, [1, h - 0.05, 1]));
        tonos.push(tono);
      }
    }

    // Losa de piedra, con su gotera
    raiz.add(moldura(f ? GRUESA : FINA, x - BW, x + BW, -0.25, bz - 0.05, ext.moldura, yb));
    raiz.add(caja(BW * 2 - (f ? 0.38 : 0.02), 0.02, bz + (f ? 0 : 0.17), ext.moldura, x, yb - (f ? 0.3 : 0.17), (bz - (f ? 0.5 : 0.33)) / 2));
    gotas.barra([x + 0.92, yb - 0.09, bz - 0.06], [x + 0.92, yb - 0.11, bz + 0.07], 0.032);

    // Baranda de forja: la principal lleva friso calado abajo; las demás, arriba
    const a = BW - 0.03, z = bz - 0.03, n = 20, vuelta = (hh: number, g: number) => forja.linea([[x - a, yb + hh, 0], [x - a, yb + hh, z], [x + a, yb + hh, z], [x + a, yb + hh, 0]], g);
    for (const [hh, g] of f ? [[0.08, 0.02], [0.84, 0.014], [0.99, 0.032]] : [[0.07, 0.022], [0.25, 0.016], [0.99, 0.036]]) vuelta(hh, g);
    const friso = f ? 0.912 : 0.16, escala = f ? 1 : 1.3;
    for (let i = 0; i <= n; i++) {
      const bx = x - a + (i * a * 2) / n;
      forja.barra([bx, yb + 0.02, z], [bx, yb + 0.98, z], i % n ? 0.013 : 0.028);
      if (i % n) for (const k of f ? [0.46] : [0.5, 0.74]) nudos.push(matriz(bx, yb + k, z));
      if (i < n) aros.push(matriz(bx + a / n, yb + friso, z, 0, 0, [escala, escala, 1]));
    }
    for (const l of [-a, a]) {
      const m = Math.round(z / 0.115);
      for (let i = 1; i < m; i++) { forja.barra([x + l, yb + 0.02, (i * z) / m], [x + l, yb + 0.98, (i * z) / m], 0.013); nudos.push(matriz(x + l, yb + (f ? 0.46 : 0.5), (i * z) / m)); }
      nudos.push(matriz(x + l, yb + 1.03, z, 0, 0, [2.1, 2.1, 2.1]));
    }

    for (const [p, e, d, tono] of MACETAS) if (p === f && e === eje) {
      const zj = z - 0.12, yj = yb + 0.72;
      raiz.add(instancias(uvCaja(new RoundedBoxGeometry(0.5, 0.17, 0.16, 1, 0.012)), ext.hoja, [matriz(x + d + 0.25, yj + 0.085, zj)], [tono]));
      for (const g of [0.08, 0.42]) forja.linea([[x + d + g, yb + 0.99, z], [x + d + g, yj - 0.008, z - 0.03], [x + d + g, yj - 0.008, zj - 0.08]], 0.012);
      for (let i = 0; i < 46; i++) {
        const t = r(), k = 0.03 + 0.03 * r();
        verdes.push(matriz(x + d + 0.02 + 0.46 * r(), yj + 0.17 + 0.2 * t * t, zj + (r() - 0.5) * 0.17, r() * 6, (r() - 0.5) * 1.6, [k * 0.55, k * 1.5, k * 0.2]));
      }
    }
  }));
  // Medio azulejo de desfase: entre las cenefas de los dos ejes caben nueve piezas enteras, centradas
  const pared = uvCaja(new THREE.ExtrudeGeometry(muro, { depth: MURO, bevelEnabled: false })), uvs = pared.attributes.uv;
  for (let i = 0; i < uvs.count; i++) uvs.setX(i, uvs.getX(i) + 0.1);
  raiz.add(malla(pared, ext.ceramica, 0, BAJO, -MURO));
  raiz.add(caja(W, alto, ALTO_Z - MURO, ext.revoco, 0, BAJO, -(ALTO_Z + MURO) / 2));
  const luna = malla(mergeGeometries(vidrios)!, ext.vidrio);
  luna.castShadow = false;
  raiz.add(luna, forja.crear(ext.forja, true), marcos.crear(ext.carpinteria), gotas.crear(ext.zinc, true), instancias(hojaDeLamas(), ext.carpinteria, hojas, tonos));
  raiz.add(instancias(new THREE.TorusGeometry(0.046, 0.007, 5, 14), ext.forja, aros), instancias(new THREE.SphereGeometry(0.016, 8, 6), ext.forja, nudos));
  raiz.add(instancias(new THREE.IcosahedronGeometry(1, 0), ext.hoja, verdes, ['#5d7440', '#74894f', '#4b6338', '#8b9a63']));

  // Listel azul a la altura de cada forjado; pasa por detrás de las losas
  for (const y of NIVELES.slice(1)) tira([-X, y - 0.24], [X, y - 0.24], [-X, y - 0.165], [X, y - 0.165], 0, [0.165, 0.24]);
  const tiras = malla(mergeGeometries(cintas)!, ext.cenefa);
  tiras.castShadow = false;
  raiz.add(tiras);

  // Cadenas de sillares en las esquinas, alternando larga y corta, hasta el friso
  for (const s of [-1, 1]) for (let i = 0, y = BAJO + 0.42; y < CORNISA - 1.3; i++, y += 0.42) {
    const [a, b] = i % 2 ? [0.44, 0.26] : [0.26, 0.44];
    raiz.add(malla(uvCaja(new RoundedBoxGeometry(a, 0.4, b, 2, 0.014)), ext.moldura, s * (X - a / 2 + 0.03), y, -b / 2 + 0.03));
  }
}

/** Entablamento: astrágalo, friso ocre de rosetas y cornisa volada sobre canecillos. */
function cornisa(raiz: THREE.Group) {
  const y = CORNISA, OCRE = ['#e8cda2', '#e0c193'];
  raiz.add(moldura([[0, -1], [0.04, -0.98], [0.06, -0.93], [0.03, -0.88], [0.03, -0.44], [0.08, -0.42], [0.09, -0.32], [0.13, -0.28], [0.14, -0.03], [0.37, 0], [0.39, 0.09], [0.47, 0.17], [0.5, 0.23], [0.5, 0.3], [-0.1, 0.33]], -X, X, -ALTO_Z, 0, ext.moldura, y));
  // Friso cerámico: su dibujo está tumbado en la textura de las cenefas, de 32 a 72 cm
  const banda = uvCaja(new THREE.BoxGeometry(W, 0.4, 0.02)), uv = banda.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.52 + uv.getY(i), uv.getX(i));
  raiz.add(malla(banda, ext.cenefa, 0, y - 0.66, 0.036));
  const roseta = uvCaja(mergeGeometries([[0.15, 0.13, 0.03], [0.06, 0.035, 0.06]].map(([a, b, d]) => new THREE.CylinderGeometry(b, a, d, 8).rotateX(PI2).translate(0, 0, d / 2)))!);
  const n = 20, paso = W / n, en = (i: number) => -X + paso * i;
  // Rosetas en relieve, una sí y una no; entre ellas, la estrella pintada
  raiz.add(instancias(roseta, ext.moldura, Array.from({ length: n / 2 }, (_, i) => matriz(en(i * 2 + 1), y - 0.66, 0.044)), OCRE));
  const s = new THREE.Shape();
  s.moveTo(0, 0); s.lineTo(0.22, 0); s.lineTo(0.22, -0.05); s.quadraticCurveTo(0.2, -0.12, 0.11, -0.12); s.quadraticCurveTo(0.04, -0.13, 0.03, -0.24); s.lineTo(0, -0.24); s.closePath();
  const can = uvCaja(new THREE.ExtrudeGeometry(s, { depth: 0.12, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, -0.06).rotateY(-PI2));
  raiz.add(instancias(can, ext.moldura, Array.from({ length: n + 1 }, (_, i) => matriz(en(i) * 0.985, y - 0.02, 0.135)), OCRE));
  const denticulos = [-1, 1].flatMap((l) => Array.from({ length: 36 }, (_, i) => matriz(l * (X + 0.19), y - 0.1, -0.12 - (i * (ALTO_Z - 0.24)) / 35, PI2)));
  raiz.add(instancias(new RoundedBoxGeometry(0.12, 0.17, 0.17, 1, 0.012), ext.moldura, denticulos));
}

export type Solido = (x0: number, x1: number, z0: number, z1: number, alto: number, opaca?: boolean) => void;

export function crearEdificio(raiz: THREE.Group, solido: Solido) {
  /* ---- Planta baja: granito y dos huecos ---- */
  raiz.add(malla(extruir(muroConHuecos(BAJO, X, vano), 0.36, 0.02), ext.granito, 0, 0, -0.42));
  silleria(raiz);
  // Mortero a 2 cm del haz: sin él, las juntas eran ranuras negras
  raiz.add(malla(new THREE.ShapeGeometry(muroConHuecos(BAJO, X, vano), 24), ext.sillar, 0, 0, -0.005));
  // Trasdós de la fachada, visto desde dentro
  const trasdos = malla(extruir(muroConHuecos(3.95, X - 0.32, luz), 0.03), int.rojo, 0, 0, -0.45);
  trasdos.castShadow = false;
  raiz.add(trasdos);
  const [izq, der] = MEDIDAS.arcos;
  const j = luz.w / 2;
  solido(-X, izq - j, -0.45, 0, 9);
  solido(izq + j, der - j, -0.45, 0, 9);
  solido(der + j, X, -0.45, 0, 9);
  solido(izq - j, izq + j, -0.4, 0.05, 9, false); // luna del escaparate

  /* ---- Marcos de chapa lacada y rótulos ---- */
  // Metacrilato blanco: de día solo lo modela la luz de la calle; encendido, brilla por debajo del umbral del halo. El canto, más apagado, dibuja la letra
  const rotulos = envejecer(new THREE.MeshStandardMaterial({ color: '#e4e2de', roughness: 0.42, emissive: '#fffaf4' }), 'liso');
  const cantos = envejecer(new THREE.MeshStandardMaterial({ color: '#b9b4ae', roughness: 0.5, emissive: '#ffe9e0' }), 'liso');
  const letras = geometriaRotulo(ROTULO, 0.04), PANEL = -0.012, base = luz.h + ROTULO * 0.079;
  // Sombra de contacto de las letras sobre la chapa: la que da el cielo, que no sale en el mapa de sombras del sol
  const apoyo = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2, color: '#1c0202',
    map: lienzo(1024, 160, (c, w, h) => { c.filter = 'blur(9px)'; pintarLogo(c, w / 2, h / 2, w * 0.92, '#fff'); pintarLogo(c, w / 2, h / 2, w * 0.92, '#fff'); }),
  });
  // De lejos el relieve cierra los huecos: una lámina con las letras adelgazadas ocupa el plano de su cara. Al acercarse engorda
  // hasta el contorno real y ahí la relevan las corpóreas, así que el cambio no se ve
  const cerca: THREE.Mesh[] = [], lejos: THREE.Mesh[] = [];
  const lamina = envejecer(new THREE.MeshStandardMaterial({ color: '#e4e2de', roughness: 0.42, emissive: '#fffaf4', alphaMap: mascaraLogo(), transparent: true, depthWrite: false }), 'lamina');
  const distancia = { value: 1 }, vieja = lamina.onBeforeCompile;
  lamina.onBeforeCompile = (s, r) => {
    vieja(s, r);
    s.uniforms.uLejos = distancia;
    // Un nivel de mapa más fino que el que tocaría: la maqueta se dibuja por encima de la resolución de la pantalla
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLejos;')
      .replace('#include <alphamap_fragment>', 'vec2 letra = texture2D(alphaMap, vAlphaMapUv, -1.0).rg; diffuseColor.a *= mix(letra.g, letra.r, uLejos);');
  };
  for (const cx of MEDIDAS.arcos) {
    // Reborde que sigue el perímetro y, 5 cm más adentro, panel y jambas en una sola chapa plegada: arriba curva, el dintel recto
    raiz.add(malla(extruir(entre(cx, metido(0.004), metido(0.052)), 0.13, 0.009, 0.009), ext.rojo, 0, 0, -0.1));
    raiz.add(malla(extruir(entre(cx, metido(0.035), luz), 0.4, 0.007, 0.007), ext.rojo, 0, 0, -0.42));
    // Cargadero: el segundo escalón oscuro que se ve bajo el dintel, con su ranura
    raiz.add(caja(luz.w - 0.004, 0.13, 0.15, ext.rojo, cx, luz.h - 0.13, -0.345), caja(luz.w - 0.05, 0.004, 0.03, ext.cable, cx, luz.h - 0.133, -0.33));
    // Juntas de la chapa: encuentro del panel con las jambas y pliegue a media mocheta
    for (const l of [-1, 1]) {
      raiz.add(caja(0.026, 0.003, 0.002, ext.cable, cx + l * (j + 0.013), luz.h, PANEL + 0.0005));
      raiz.add(caja(0.002, luz.h - 0.14, 0.004, ext.cable, cx + l * (j - 0.0005), 0.01, -0.2));
    }
    const corporeo = malla(letras, [rotulos, cantos], cx, base, 0.024), plana = malla(new THREE.PlaneGeometry(ROTULO / 0.94, (ROTULO / 0.94) * (160 / 1024)), lamina, cx, base + ROTULO * 0.0428, 0.078);
    plana.castShadow = false;
    cerca.push(corporeo); lejos.push(plana);
    raiz.add(corporeo, plana);
    for (const l of [-0.62, 0.2, 0.66]) // separadores que despegan las letras de la chapa
      raiz.add(malla(new THREE.CylinderGeometry(0.01, 0.01, 0.045, 8).rotateX(PI2), ext.rojo, cx + l, base + 0.07, 0.004));
    const mancha = malla(new THREE.PlaneGeometry(ROTULO / 0.92, (ROTULO / 0.92) * (160 / 1024)), apoyo, cx, base + ROTULO * 0.036, PANEL + 0.001);
    mancha.castShadow = mancha.receiveShadow = false;
    raiz.add(mancha);
  }

  /* ---- Escaparate ---- */
  const lunas: THREE.Mesh[] = [], LUNA = -0.33, alto = luz.h - 0.13;
  raiz.add(caja(vano.w - 0.012, 0.12, 0.46, ext.sillar, izq, 0, -0.17)); // peldaño de piedra, por delante del marco
  raiz.add(caja(luz.w, 0.045, 0.06, ext.rojo, izq, 0.12, LUNA), caja(luz.w - 0.02, 0.008, 0.034, ext.zinc, izq, 0.165, LUNA));
  for (const l of [-1, 1]) raiz.add(caja(0.03, alto - 0.12, 0.05, ext.rojo, izq + l * (j - 0.015), 0.12, LUNA));
  lunas.push(malla(new THREE.PlaneGeometry(luz.w - 0.06, alto - 0.165), ext.vidrio, izq, (alto + 0.165) / 2, LUNA));
  // El vidrio se come algo de luz: el escaparate se ve un punto más oscuro que la calle
  const tinte = malla(new THREE.PlaneGeometry(luz.w - 0.06, alto - 0.165), new THREE.MeshBasicMaterial({ color: '#0c0203', transparent: true, opacity: 0.3, depthWrite: false, fog: false }), izq, (alto + 0.165) / 2, LUNA - 0.01);
  tinte.renderOrder = -1;
  lunas.push(tinte);
  // Cajón de chapa roja detrás del vidrio, con tres focos empotrados
  for (const l of [-1, 1]) raiz.add(caja(0.03, luz.h, 0.42, int.rojo, izq + l * (j + 0.015), 0, -0.66));
  raiz.add(caja(luz.w + 0.06, 0.03, 0.42, int.rojo, izq, alto, -0.66));
  const focos = instancias(new THREE.CircleGeometry(0.032, 20).rotateX(PI2), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 1.15, 0.95), fog: false }), [-0.75, 0, 0.75].map((x) => matriz(izq + x, alto - 0.002, -0.66)));
  focos.castShadow = false;
  raiz.add(focos, instancias(new THREE.TorusGeometry(0.038, 0.007, 8, 24).rotateX(PI2), int.acero, [-0.75, 0, 0.75].map((x) => matriz(izq + x, alto - 0.002, -0.66))));

  /* ---- Entrada: umbral de piedra, felpudo y antenas antihurto ---- */
  raiz.add(caja(vano.w - 0.012, 0.035, 0.24, ext.sillar, der, -0.012, -0.06));
  const felpudo = envejecer(new THREE.MeshStandardMaterial({
    roughness: 0.96, envMapIntensity: 0.6,
    map: lienzo(1024, 304, (c, w, h) => {
      c.fillStyle = '#a30d12'; c.fillRect(0, 0, w, h);
      const r = azar(5);
      for (let i = 0; i < 26000; i++) { c.fillStyle = r() < 0.5 ? 'rgba(60,0,2,.22)' : 'rgba(255,70,60,.1)'; c.fillRect(r() * w, r() * h, 1.5, 3); }
      pintarLogo(c, w / 2, h * 0.52, w * 0.76, '#e9e4de');
    }),
  }), 'liso');
  raiz.add(malla(new THREE.PlaneGeometry(luz.w - 0.03, 0.755).rotateX(-PI2), felpudo, der, 0.021, -0.56));
  // Antenas antihurto: una placa de metacrilato por lado, de canto a la calle, sobre un zócalo de acero atornillado al suelo
  const { x: ax, z: az, ancho, alto: altura, grosor } = MEDIDAS.antena, r = 0.03, a = ancho / 2 - 0.002, b = altura - 0.002;
  const silueta = new THREE.Shape().moveTo(-a, 0.02).lineTo(a, 0.02).lineTo(a, b - r).absarc(a - r, b - r, r, 0, PI2, false).lineTo(-a + r, b).absarc(-a + r, b - r, r, PI2, Math.PI, false);
  const placaAntena = new THREE.ExtrudeGeometry(silueta, { depth: grosor - 0.004, bevelThickness: 0.002, bevelSize: 0.002, bevelSegments: 2, curveSegments: 8 }).translate(0, 0, 0.002 - grosor / 2).rotateY(PI2);
  // La cara solo suma reflejo y apenas resta fondo; el canto pulido recoge la luz y es lo que dibuja la placa
  const metacrilato = [
    new THREE.MeshPhysicalMaterial({ color: '#000000', roughness: 0.03, ior: 1.49, envMapIntensity: 1.6, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, fog: false }),
    new THREE.MeshPhysicalMaterial({ color: '#a9bab6', roughness: 0.06, ior: 1.49, envMapIntensity: 1.6, transparent: true, opacity: 0.5, depthWrite: false, fog: false }),
  ];
  const led = new THREE.MeshBasicMaterial({ color: '#4fe08a', fog: false }), tornillos: THREE.Matrix4[] = [];
  for (const lado of [-1, 1]) {
    const x = der + lado * ax;
    lunas.push(malla(placaAntena, metacrilato, x, 0, az), malla(new THREE.BoxGeometry(grosor * 0.6, 0.007, 0.035), led, x, altura - 0.002, az));
    raiz.add(caja(0.1, 0.01, ancho + 0.06, int.acero, x, 0, az), caja(grosor + 0.024, 0.1, ancho + 0.008, int.acero, x, 0.01, az));
    for (const dx of [-0.035, 0.035]) for (const dz of [-1, 1]) tornillos.push(matriz(x + dx, 0.012, az + dz * (ancho / 2 - 0.03)));
  }
  raiz.add(instancias(new THREE.CylinderGeometry(0.007, 0.008, 0.005, 6), int.acero, tornillos));
  for (const l of lunas) { l.castShadow = false; raiz.add(l); }

  const calle = placa(['CALLE DE', 'FUENCARRAL'], 0.62, 0.4);
  calle.position.set(-3.7, 3.35, 0.05);
  const numero = placa(['41'], 0.26, 0.24);
  numero.position.set(0, 2.62, 0.05);
  raiz.add(calle, numero);

  /* ---- Plantas superiores ---- */
  viviendas(raiz);
  raiz.add(moldura([[0, -0.12], [0.05, -0.1], [0.07, 0], [0.13, 0.04], [0.15, 0.13], [0, 0.17]], -X, X, -ALTO_Z, 0, ext.moldura, BAJO + 0.02));
  cornisa(raiz);
  // Huecos del patio trasero
  for (const nivel of NIVELES) for (const x of [-2.2, 2.2]) {
    const y = nivel + 0.62;
    raiz.add(caja(1.1, 0.07, 0.16, ext.moldura, x, y - 0.06, -ALTO_Z - 0.06), pano(0.86, 1.32, x, y + 0.03, -ALTO_Z - 0.012, Math.PI));
    for (const l of [-0.45, 0, 0.45]) raiz.add(caja(0.06, 1.38, 0.06, ext.moldura, x + l, y, -ALTO_Z - 0.03));
    raiz.add(caja(0.96, 0.06, 0.06, ext.moldura, x, y + 1.33, -ALTO_Z - 0.03));
  }

  tejado(raiz);
  instalaciones(raiz);

  /* ---- Nave trasera con lucernarios ---- */
  const zc = -(ALTO_Z + FONDO) / 2, largo = FONDO - ALTO_Z;
  raiz.add(caja(W, 0.3, FONDO - 0.4, ext.revoco, 0, 4, -FONDO / 2 - 0.2)); // forjado
  raiz.add(caja(W, 0.35, 0.2, ext.moldura, 0, 4.3, -FONDO + 0.1));
  raiz.add(caja(0.2, 0.35, largo, ext.moldura, -X + 0.1, 4.3, zc), caja(0.2, 0.35, largo, ext.moldura, X - 0.1, 4.3, zc));
  const lucernario = new THREE.MeshBasicMaterial({ color: '#fff' });
  const cerco = new Barras();
  for (const x of [-1.9, 1.9]) for (const z of [-10.4, -12.7, -15]) {
    raiz.add(caja(2.1, 0.22, 1.5, ext.zinc, x, 4.3, z));
    const v = plano(1.94, 1.34, lucernario, x, 4.53, z, -PI2);
    v.receiveShadow = false;
    raiz.add(v);
    for (const l of [-0.33, 0.33]) cerco.barra([x + l, 4.54, z - 0.7], [x + l, 4.54, z + 0.7], 0.04);
  }
  raiz.add(cerco.crear(ext.forja));

  // Medianeras y testero. La derecha se abre en la maqueta para enseñar la sección del local.
  raiz.add(caja(0.3, 4, FONDO - 0.4, ext.revoco, -X + 0.15, 0, -FONDO / 2 - 0.2));
  raiz.add(caja(W, 4, 0.3, ext.revoco, 0, 0, -FONDO + 0.15));
  const medianera = caja(0.3, 4, FONDO - 0.4, ext.revoco, X - 0.15, 0, -FONDO / 2 - 0.2);
  raiz.add(medianera);
  const filo = new Barras();
  for (const [a, b] of [[[0.03, -0.4], [4, -0.4]], [[4, -0.4], [4, -FONDO]], [[4, -FONDO], [0.03, -FONDO]], [[0.03, -FONDO], [0.03, -0.4]]])
    filo.barra([X, a[0], a[1]], [X, b[0], b[1]], 0.06);
  const corte = filo.crear(new THREE.MeshBasicMaterial({ color: PALETA.rojo }));
  corte.castShadow = false;
  raiz.add(corte);
  solido(-X - 0.1, -X + 0.35, -FONDO, 0, 9);
  solido(X - 0.35, X + 0.1, -FONDO, 0, 9);
  solido(-X, X, -FONDO, -FONDO + 0.4, 9);


  const luzTren = subsuelo(raiz);
  return { medianera, corte, trasdos, rotulos, cantos, apoyo, lamina, distancia, cerca, lejos, lucernario, luzTren };
}
