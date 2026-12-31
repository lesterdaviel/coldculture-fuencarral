// Fachada histórica, calle y maqueta. Eje: fachada en z = 0, calle hacia +z, tienda hacia -z.
import * as THREE from 'three';
import type { Caja } from '../logica';
import {
  Barras, PALETA, azar, caja, ext, int, malla, plano, textura, texturaHalo, texturaLogo,
} from '../recursos';

export const MEDIDAS = {
  ancho: 8.4, bajo: 4.3, fondo: 17, fondoAlto: 9,
  /** Centro de los dos arcos: el izquierdo es escaparate y el derecho, la entrada. */
  arcos: [-1.95, 1.95] as const,
  vano: { w: 2.7, h: 3.2, flecha: 0.42 },
  luz: { w: 2.38, h: 2.62, flecha: 0.34 },
};
const { ancho: W, bajo: BAJO, fondo: FONDO, fondoAlto: ALTO_Z, vano, luz } = MEDIDAS;
const X = W / 2;
const PLANTA = 3.1;
const CORNISA = BAJO + PLANTA * 3;

type Arco = { w: number; h: number; flecha: number };

/** Traza un arco rebajado de izquierda a derecha (o al revés) dentro del contorno. */
function arco(s: THREE.Path, cx: number, a: Arco, inverso = false) {
  const d = inverso ? -1 : 1;
  s.lineTo(cx - (d * a.w) / 2, 0);
  s.lineTo(cx - (d * a.w) / 2, a.h);
  s.quadraticCurveTo(cx, a.h + a.flecha * 2, cx + (d * a.w) / 2, a.h);
  s.lineTo(cx + (d * a.w) / 2, 0);
}

function muroConArcos(alto: number, medio: number, a: Arco) {
  const s = new THREE.Shape();
  s.moveTo(-medio, 0);
  for (const cx of MEDIDAS.arcos) arco(s, cx, a);
  s.lineTo(medio, 0); s.lineTo(medio, alto); s.lineTo(-medio, alto);
  s.closePath();
  return s;
}

const extruir = (s: THREE.Shape, depth: number, bisel = 0) =>
  new THREE.ExtrudeGeometry(s, {
    depth, curveSegments: 24, bevelEnabled: bisel > 0, bevelSize: bisel, bevelThickness: bisel, bevelSegments: 3,
  });

/** Rótulo: plano curvado siguiendo el arco del dintel. */
function rotulo(mat: THREE.Material, w: number, h: number, flecha: number) {
  const g = new THREE.PlaneGeometry(w, h, 32, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / w + 0.5;
    p.setY(i, p.getY(i) + 4 * flecha * u * (1 - u));
  }
  const o = malla(g, mat);
  o.castShadow = o.receiveShadow = false;
  return o;
}

function placa(txt: string[], w: number, h: number) {
  const m = new THREE.MeshStandardMaterial({
    roughness: 0.25,
    map: textura(512, Math.round((512 * h) / w), (c, cw, ch) => {
      c.fillStyle = '#f4f1e8'; c.fillRect(0, 0, cw, ch);
      c.strokeStyle = c.fillStyle = '#1d3f86'; c.lineWidth = cw * 0.025;
      c.strokeRect(cw * 0.04, cw * 0.04, cw * 0.92, ch - cw * 0.08);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = `400 ${ch / (txt.length + 0.9)}px Anton, sans-serif`;
      txt.forEach((t, i) => c.fillText(t, cw / 2, ch * ((i + 1) / (txt.length + 1)) + ch * 0.02, cw * 0.82));
    }),
  });
  return malla(new THREE.BoxGeometry(w, h, 0.03), m);
}

/** Fachada genérica para los edificios vecinos del modo calle. */
function materialesVecino(tono: string, semilla: number) {
  const r = azar(semilla);
  const vanos: { x: number; y: number; w: number; h: number; luz: boolean }[] = [];
  const cols = 4, plantas = 4;
  const dibuja = (emisivo: boolean) => textura(768, 1024, (c, w, h) => {
    c.fillStyle = emisivo ? '#000' : tono; c.fillRect(0, 0, w, h);
    const bajo = h * 0.26;
    if (!emisivo) {
      c.fillStyle = 'rgba(40,38,36,.6)'; c.fillRect(0, h - bajo, w, bajo);
      for (let i = 0; i < 9000; i++) { c.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '255,255,255'},.07)`; c.fillRect(r() * w, r() * h, 2, 2); }
    }
    if (!vanos.length) {
      for (let f = 0; f < plantas; f++) for (let k = 0; k < cols; k++) vanos.push({
        x: ((k + 0.5) * w) / cols, y: ((h - bajo) * (f + 0.18)) / plantas, w: w * 0.11, h: ((h - bajo) / plantas) * 0.7, luz: r() < 0.36,
      });
      for (let k = 0; k < 3; k++) vanos.push({ x: ((k + 0.5) * w) / 3, y: h - bajo * 0.8, w: w * 0.25, h: bajo * 0.8, luz: r() < 0.7 });
    }
    for (const v of vanos) {
      if (emisivo) { if (v.luz) { c.fillStyle = '#c98f4a'; c.fillRect(v.x - v.w / 2, v.y, v.w, v.h); } continue; }
      c.fillStyle = 'rgba(245,238,225,.75)'; c.fillRect(v.x - v.w / 2 - 8, v.y - 10, v.w + 16, v.h + 12);
      c.fillStyle = '#1b1f24'; c.fillRect(v.x - v.w / 2, v.y, v.w, v.h);
      c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(v.x - 1.5, v.y, 3, v.h);
      if (v.h < h * 0.15) {
        c.fillStyle = '#0e0e10';
        for (let b = -v.w * 0.75; b <= v.w * 0.75; b += 7) c.fillRect(v.x + b, v.y + v.h * 0.55, 2, v.h * 0.45);
        c.fillRect(v.x - v.w * 0.78, v.y + v.h * 0.53, v.w * 1.56, 4); c.fillRect(v.x - v.w * 0.8, v.y + v.h, v.w * 1.6, 8);
      }
    }
  });
  const frente = new THREE.MeshStandardMaterial({ map: dibuja(false), emissiveMap: dibuja(true), emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.9 });
  const lado = new THREE.MeshStandardMaterial({ color: tono, roughness: 0.95 });
  return { frente, lado };
}

export function crearExterior(colisiones: Caja[]) {
  const raiz = new THREE.Group();
  const solido = (x0: number, x1: number, z0: number, z1: number, alto: number, opaca = true) =>
    colisiones.push({ x0, x1, z0, z1, alto, opaca });

  /* ---- Planta baja: granito y dos arcos ---- */
  raiz.add(malla(extruir(muroConArcos(BAJO, X, vano), 0.4), ext.granito, 0, 0, -0.4));
  // Trasdós de la fachada, visto desde dentro
  const trasdos = malla(extruir(muroConArcos(3.95, X - 0.32, vano), 0.03), int.rojo, 0, 0, -0.45);
  trasdos.castShadow = false;
  raiz.add(trasdos);
  const [izq, der] = MEDIDAS.arcos;
  const j = luz.w / 2;
  solido(-X, izq - j, -0.45, 0, 9);
  solido(izq + j, der - j, -0.45, 0, 9);
  solido(der + j, X, -0.45, 0, 9);
  solido(izq - j, izq + j, -0.4, 0.05, 9, false); // luna del escaparate

  /* ---- Carpintería roja, lunas y rótulos ---- */
  const logoMat = new THREE.MeshBasicMaterial({ map: texturaLogo('#ffffff'), transparent: true, depthWrite: false });
  const haloMat = new THREE.MeshBasicMaterial({
    map: texturaHalo, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const lunas: THREE.Mesh[] = [];
  for (const cx of MEDIDAS.arcos) {
    const s = new THREE.Shape();
    s.moveTo(cx - vano.w / 2 + 0.02, 0);
    arco(s, cx, { ...vano, w: vano.w - 0.04 });
    arco(s, cx, luz, true);
    s.closePath();
    raiz.add(malla(extruir(s, 0.44, 0.02), ext.rojo, 0, 0, -0.38));

    const r = rotulo(logoMat, 2.3, 0.43, 0.36);
    r.position.set(cx, 2.93, 0.095);
    const halo = malla(new THREE.PlaneGeometry(4.2, 2.3), haloMat, cx, 3.2, 0.13);
    halo.castShadow = halo.receiveShadow = false;
    halo.renderOrder = 5;
    raiz.add(r, halo);
  }
  const lunaIzq = new THREE.Shape();
  lunaIzq.moveTo(izq - j, 0);
  arco(lunaIzq, izq, luz);
  lunaIzq.closePath();
  const luna = malla(new THREE.ShapeGeometry(lunaIzq, 24), ext.vidrio, 0, 0, -0.12);
  lunas.push(luna);
  raiz.add(caja(luz.w, 0.16, 0.4, ext.rojo, izq, 0, -0.19));
  // Puerta de dos hojas, abierta hacia dentro
  const marcoPuerta = new Barras();
  for (const lado of [-1, 1]) {
    const px = der + lado * (j - 0.05), hx = px - lado * 0.12, hz = -1.36;
    const hoja = malla(new THREE.PlaneGeometry(0.96, 2.4), ext.vidrio, (px + hx) / 2, 1.24, (-0.42 + hz) / 2);
    hoja.rotation.y = Math.atan2(-(hz + 0.42), hx - px);
    lunas.push(hoja);
    for (const y of [0.05, 2.44]) marcoPuerta.barra([px, y, -0.42], [hx, y, hz], 0.05, 0.09);
    marcoPuerta.barra([px, 0.05, -0.42], [px, 2.44, -0.42], 0.05).barra([hx, 0.05, hz], [hx, 2.44, hz], 0.05);
    marcoPuerta.barra([hx - lado * 0.06, 0.8, hz + 0.12], [hx - lado * 0.06, 1.5, hz + 0.12], 0.03);
  }
  for (const l of lunas) { l.castShadow = false; raiz.add(l); }
  raiz.add(marcoPuerta.crear(int.rojo));

  // Rótulo de calle y número
  const calle = placa(['CALLE DE', 'FUENCARRAL'], 0.62, 0.4);
  calle.position.set(-3.76, 3.3, 0.02);
  const numero = placa(['41'], 0.26, 0.24);
  numero.position.set(0, 2.62, 0.02);
  raiz.add(calle, numero);

  /* ---- Plantas superiores: ladrillo, huecos y balcones de forja ---- */
  raiz.add(caja(W, PLANTA * 3, ALTO_Z, ext.ladrillo, 0, BAJO, -ALTO_Z / 2));
  raiz.add(caja(W + 0.24, 0.26, ALTO_Z + 0.24, ext.moldura, 0, BAJO - 0.05, -ALTO_Z / 2));
  raiz.add(caja(W + 0.5, 0.2, ALTO_Z + 0.5, ext.moldura, 0, CORNISA, -ALTO_Z / 2));
  raiz.add(caja(W + 0.9, 0.18, ALTO_Z + 0.9, ext.moldura, 0, CORNISA + 0.2, -ALTO_Z / 2));

  const cristalOff = new THREE.MeshPhysicalMaterial({ color: '#1c242b', roughness: 0.08, metalness: 0.3, clearcoat: 1 });
  const cristalOn = new THREE.MeshPhysicalMaterial({ color: '#2a2520', roughness: 0.15, emissive: '#ffb066', emissiveIntensity: 0, clearcoat: 1 });
  const forja = new Barras(), marcos = new Barras(), canecillos = new Barras();
  for (let f = 0; f < 3; f++) {
    const y = BAJO + 0.28 + f * PLANTA;
    if (f) raiz.add(caja(W + 0.08, 0.09, 0.06, ext.moldura, 0, y - 0.22, 0.02));
    [-2.72, 0, 2.72].forEach((x, k) => {
      // Recercado, guardapolvo y hoja acristalada
      for (const l of [-1, 1]) raiz.add(caja(0.17, 2.4, 0.1, ext.moldura, x + l * 0.655, y, 0.04));
      raiz.add(caja(1.48, 0.17, 0.1, ext.moldura, x, y + 2.3, 0.04), caja(1.66, 0.08, 0.2, ext.moldura, x, y + 2.47, 0.08));
      raiz.add(caja(1.14, 2.3, 0.02, (f * 3 + k) % 4 === 1 || f + k === 3 ? cristalOn : cristalOff, x, y, 0.005));
      for (const l of [-0.53, 0, 0.53]) marcos.barra([x + l, y, 0.035], [x + l, y + 2.3, 0.035], 0.07, 0.05);
      for (const h of [0.35, 1.7, 2.27]) marcos.barra([x - 0.55, y + h, 0.035], [x + 0.55, y + h, 0.035], 0.045, 0.06);
      // Balcón
      const bw = 0.96, bz = 0.56, yb = y - 0.03;
      raiz.add(caja(bw * 2, 0.07, bz, ext.moldura, x, yb - 0.05, bz / 2));
      for (const l of [-0.7, 0.7]) canecillos.barra([x + l, yb - 0.06, 0.02], [x + l, yb - 0.09, bz - 0.12], 0.07, 0.1);
      for (const h of [0.08, 0.88, 0.98]) {
        const z = bz - 0.03, a = bw - 0.03;
        forja.barra([x - a, yb + h, z], [x + a, yb + h, z], 0.026);
        for (const l of [-a, a]) forja.barra([x + l, yb + h, 0], [x + l, yb + h, z], 0.026);
      }
      for (let i = 0; i <= 16; i++) {
        const bx = x - bw + 0.03 + (i * (bw * 2 - 0.06)) / 16;
        forja.barra([bx, yb, bz - 0.03], [bx, yb + 0.98, bz - 0.03], 0.016);
      }
      for (const l of [-1, 1]) for (let i = 1; i < 5; i++) {
        const z = (i * bz) / 5;
        forja.barra([x + l * (bw - 0.03), yb, z], [x + l * (bw - 0.03), yb + 0.98, z], 0.016);
      }
    });
  }
  raiz.add(forja.crear(ext.forja), marcos.crear(ext.moldura), canecillos.crear(ext.forja));
  // Huecos del patio trasero
  for (let f = 0; f < 3; f++) for (const x of [-2.2, 2.2]) {
    const y = BAJO + 0.9 + f * PLANTA;
    raiz.add(caja(1.05, 1.5, 0.06, ext.moldura, x, y - 0.06, -ALTO_Z - 0.01));
    raiz.add(caja(0.86, 1.32, 0.04, (f + (x > 0 ? 1 : 0)) % 2 ? cristalOn : cristalOff, x, y + 0.03, -ALTO_Z - 0.035));
  }

  /* ---- Cubierta de teja, chimeneas y nave trasera con lucernarios ---- */
  const faldon = new THREE.Shape([
    new THREE.Vector2(-ALTO_Z / 2 - 0.4, 0), new THREE.Vector2(ALTO_Z / 2 + 0.4, 0), new THREE.Vector2(0, 1.5),
  ]);
  const cubierta = malla(new THREE.ExtrudeGeometry(faldon, { depth: W + 0.7, bevelEnabled: false }), [ext.revoco, ext.teja], -X - 0.35, CORNISA + 0.38, -ALTO_Z / 2);
  cubierta.rotation.y = Math.PI / 2;
  raiz.add(cubierta);
  for (const [x, z, h] of [[-2.8, -3, 1.9], [2.4, -6.3, 1.7]]) {
    raiz.add(caja(0.8, h, 0.6, ext.ladrillo, x, CORNISA + 0.6, z), caja(0.95, 0.1, 0.75, ext.moldura, x, CORNISA + 0.6 + h, z));
  }
  const zc = -(ALTO_Z + FONDO) / 2, largo = FONDO - ALTO_Z;
  raiz.add(caja(W, 0.3, FONDO - 0.4, ext.revoco, 0, 4, -FONDO / 2 - 0.2)); // forjado
  raiz.add(caja(W, 0.35, 0.2, ext.moldura, 0, 4.3, -FONDO + 0.1));
  raiz.add(caja(0.2, 0.35, largo, ext.moldura, -X + 0.1, 4.3, zc), caja(0.2, 0.35, largo, ext.moldura, X - 0.1, 4.3, zc));
  const lucernario = new THREE.MeshBasicMaterial({ color: '#fff' });
  const cerco = new Barras();
  for (const x of [-1.9, 1.9]) for (const z of [-10.4, -12.7, -15]) {
    raiz.add(caja(2.1, 0.22, 1.5, ext.forja, x, 4.3, z));
    const v = plano(1.94, 1.34, lucernario, x, 4.53, z, -Math.PI / 2);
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
    filo.barra([X, a[0], a[1]], [X, b[0], b[1]], 0.07);
  const corte = filo.crear(new THREE.MeshBasicMaterial({ color: PALETA.rojo }));
  corte.castShadow = false;
  raiz.add(corte);
  solido(-X - 0.1, -X + 0.35, -FONDO, 0, 9);
  solido(X - 0.35, X + 0.1, -FONDO, 0, 9);
  solido(-X, X, -FONDO, -FONDO + 0.4, 9);

  /* ---- Peana, acera y calzada ---- */
  const P = 5.4;
  raiz.add(caja(P * 2, 0.9, 25, ext.peana, 0, -1.2, -5.2));
  raiz.add(caja(P * 2, 0.29, 2.8, ext.losas, 0, -0.3, 1.4));
  raiz.add(caja(P * 2, 0.27, 18, ext.losas, 0, -0.31, -9.0));
  raiz.add(caja(P * 2, 0.02, 0.14, ext.moldura, 0, -0.01, 2.74));
  raiz.add(caja(P * 2, 0.18, 4.5, ext.adoquin, 0, -0.3, 5.05));

  // Bolardos y farola fernandina
  const bolardo = new THREE.LatheGeometry([[0.075, 0], [0.075, 0.08], [0.05, 0.12], [0.05, 0.74], [0.07, 0.78], [0.05, 0.84], [0, 0.88]]
    .map(([a, b]) => new THREE.Vector2(a, b)), 16);
  for (const x of [-4.5, -2.7, -0.9, 0.9, 2.7]) {
    raiz.add(malla(bolardo, ext.forja, x, -0.01, 2.45));
    solido(x - 0.08, x + 0.08, 2.37, 2.53, 0.9, false);
  }
  const fuste = new THREE.LatheGeometry([[0.2, 0], [0.2, 0.25], [0.12, 0.4], [0.13, 0.9], [0.06, 1.05], [0.045, 3.1], [0.09, 3.2], [0.03, 3.3]]
    .map(([a, b]) => new THREE.Vector2(a, b)), 18);
  const farolMat = new THREE.MeshStandardMaterial({ color: '#fff3dc', emissive: '#ffb45e', emissiveIntensity: 0, roughness: 0.3 });
  const farol = malla(new THREE.CylinderGeometry(0.2, 0.11, 0.42, 4), farolMat, 4.6, 3.52, 2.25);
  farol.castShadow = false;
  raiz.add(malla(fuste, ext.forja, 4.6, 0, 2.25), farol, malla(new THREE.ConeGeometry(0.26, 0.24, 4), ext.forja, 4.6, 3.85, 2.25));
  solido(4.4, 4.8, 2.05, 2.45, 3, false);

  /* ---- Resto de la calle: solo existe a pie de calle ---- */
  const vecinos = new THREE.Group();
  vecinos.visible = false;
  const LARGO = 48;
  for (const s of [-1, 1]) {
    const cx = s * (P + (LARGO - P) / 2), w = LARGO - P;
    vecinos.add(caja(w, 0.29, 2.8, ext.losas, cx, -0.3, 1.4), caja(w, 0.02, 0.14, ext.moldura, cx, -0.01, 2.74));
    vecinos.add(caja(w, 0.18, 4.5, ext.adoquin, cx, -0.3, 5.05));
  }
  vecinos.add(caja(LARGO * 2, 0.29, 2.4, ext.losas, 0, -0.3, 8.5));
  const tipos = [materialesVecino('#b98f72', 3), materialesVecino('#c9b79c', 8), materialesVecino('#a9a29a', 15), materialesVecino('#a8604c', 21)];
  const edificio = (x0: number, w: number, h: number, z: number, gira: boolean, i: number) => {
    const { frente, lado } = tipos[i % tipos.length];
    const o = malla(new THREE.BoxGeometry(w, h, 8), [lado, lado, lado, lado, gira ? lado : frente, gira ? frente : lado], x0 + w / 2, h / 2, z);
    vecinos.add(o, caja(w + 0.2, 0.3, 8.5, ext.moldura, x0 + w / 2, h, z));
  };
  let x = X + 0.02;
  [10, 12, 9, 12].forEach((w, i) => {
    edificio(x, w, 12 + ((i * 5) % 4), -4, false, i);
    edificio(-x - w, w, 13.4 - ((i * 3) % 4), -4, false, i + 2);
    x += w;
  });
  x = -LARGO;
  [11, 13, 12, 12, 11, 13, 12, 12].forEach((w, i) => { edificio(x, w, 13 + ((i * 7) % 5), 13.7, true, i + 1); x += w; });
  raiz.add(vecinos);

  /** Marca que solo tiene sentido en modo maqueta (sección abierta) o a pie de calle. */
  const seccion = (abierta: boolean) => { medianera.visible = !abierta; corte.visible = abierta; };
  seccion(true);

  return {
    raiz, vecinos, lunas, seccion,
    /** Enciende rótulos, ventanas y farolas. */
    luces(n: number) {
      logoMat.color.setScalar(1.15 + n * 2.6);
      haloMat.opacity = n * 0.7;
      cristalOn.emissiveIntensity = n * 0.75;
      farolMat.emissiveIntensity = n * 6;
      ext.rojo.emissive.set('#e01808');
      ext.rojo.emissiveIntensity = n * 0.12;
      lucernario.color.set('#ffe2d8').multiplyScalar(0.55 + n * 1.6);
      for (const t of tipos) t.frente.emissiveIntensity = n * 0.5;
    },
  };
}
