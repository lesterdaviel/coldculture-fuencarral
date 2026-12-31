// Texturas de canvas, materiales PBR y ayudas de geometría compartidas por toda la escena.
import * as THREE from 'three';

export const PALETA = {
  rojo: '#e63329', negro: '#0a0a0a', roto: '#f2f0e6', hormigon: '#8c8c8c',
} as const;

/** Azar con semilla: la tienda sale idéntica en cada carga. */
export function azar(semilla: number) {
  return () => {
    semilla = (semilla + 0x6d2b79f5) | 0;
    let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = azar(41);

/* ---------- Texturas ---------- */

type Pincel = (c: CanvasRenderingContext2D, w: number, h: number) => void;

/** `metros` es el tamaño real que cubre una repetición (las geometrías llevan UV en metros). */
export function textura(w: number, h: number, pinta: Pincel, metros?: [number, number], color = true) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  pinta(cv.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(cv);
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (metros) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / metros[0], 1 / metros[1]);
  }
  return t;
}

const gris = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;

function grano(c: CanvasRenderingContext2D, w: number, h: number, n: number, claro: number, oscuro: number, a: number) {
  for (let i = 0; i < n; i++) {
    c.fillStyle = gris(rnd() < 0.5 ? claro : oscuro, a * rnd());
    const s = 0.6 + rnd() * 2;
    c.fillRect(rnd() * w, rnd() * h, s, s);
  }
}

/** Manchas suaves que casan en los bordes. */
function nubes(c: CanvasRenderingContext2D, w: number, h: number, n: number, r0: number, r1: number, tono: () => string) {
  for (let i = 0; i < n; i++) {
    const x = rnd() * w, y = rnd() * h, r = r0 + rnd() * (r1 - r0), t = tono();
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
      if (x + dx + r < 0 || x + dx - r > w || y + dy + r < 0 || y + dy - r > h) continue;
      const g = c.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
      g.addColorStop(0, t); g.addColorStop(1, 'rgba(128,128,128,0)');
      c.fillStyle = g;
      c.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
    }
  }
}

const granito = textura(1024, 1024, (c, w, h) => {
  c.fillStyle = '#7b7975'; c.fillRect(0, 0, w, h);
  nubes(c, w, h, 50, 60, 220, () => gris(rnd() < 0.5 ? 60 : 165, 0.16));
  grano(c, w, h, 52000, 215, 25, 0.55);
  // Despiece de sillares a soga
  c.lineWidth = 5;
  for (let f = 0; f < 3; f++) {
    const y = (f * h) / 3;
    c.strokeStyle = gris(35, 0.75);
    c.beginPath(); c.moveTo(0, y + 2); c.lineTo(w, y + 2);
    const x = f % 2 ? w * 0.25 : w * 0.75;
    c.moveTo(x, y); c.lineTo(x, y + h / 3); c.stroke();
  }
}, [2.4, 2.1]);

const ladrillo = textura(1024, 1024, (c, w, h) => {
  c.fillStyle = '#d8cbb8'; c.fillRect(0, 0, w, h);
  const filas = 24, cols = 8, fh = h / filas, fw = w / cols;
  for (let f = 0; f < filas; f++) for (let k = -1; k < cols; k++) {
    // Aparejo con dibujo en damero claro, como la fachada real
    const claro = (Math.floor(f / 2) + k + 8) % 4 === 0;
    const l = (claro ? 57 : 49) + rnd() * 8;
    c.fillStyle = `hsl(${22 + rnd() * 7} ${claro ? 26 : 32}% ${l}%)`;
    c.fillRect(k * fw + (f % 2 ? fw / 2 : 0) + 3, f * fh + 3, fw - 6, fh - 6);
  }
  grano(c, w, h, 16000, 235, 40, 0.3);
}, [2.1, 1.75]);

const revoco = textura(512, 512, (c, w, h) => {
  c.fillStyle = '#b9ab99'; c.fillRect(0, 0, w, h);
  nubes(c, w, h, 70, 30, 150, () => gris(rnd() < 0.5 ? 90 : 215, 0.13));
  grano(c, w, h, 14000, 235, 70, 0.3);
}, [4, 4]);

const hormigon = textura(1024, 1024, (c, w, h) => {
  c.fillStyle = '#918f8b'; c.fillRect(0, 0, w, h);
  nubes(c, w, h, 90, 40, 230, () => gris(rnd() < 0.5 ? 70 : 185, 0.15));
  grano(c, w, h, 9000, 210, 50, 0.25);
  c.strokeStyle = gris(48, 0.6); c.lineWidth = 3; c.strokeRect(0, 0, w, h);
  // Huecos del encofrado
  for (const x of [0.12, 0.88]) for (const y of [0.18, 0.82]) {
    c.fillStyle = gris(38, 0.85);
    c.beginPath(); c.arc(x * w, y * h, 11, 0, 7); c.fill();
  }
}, [2.4, 1.3]);

const microcemento = textura(512, 512, (c, w, h) => {
  c.fillStyle = '#d3d1cb'; c.fillRect(0, 0, w, h);
  nubes(c, w, h, 80, 30, 150, () => gris(rnd() < 0.5 ? 150 : 245, 0.16));
  grano(c, w, h, 5000, 255, 130, 0.18);
}, [5, 5]);

const losas = textura(1024, 1024, (c, w, h) => {
  c.fillStyle = '#4b4a48'; c.fillRect(0, 0, w, h);
  for (let f = 0; f < 5; f++) for (let k = -1; k < 3; k++) {
    c.fillStyle = gris(118 + rnd() * 30);
    c.fillRect((k + (f % 2) * 0.5) * (w / 3) + 3, f * (h / 5) + 3, w / 3 - 6, h / 5 - 6);
  }
  grano(c, w, h, 40000, 215, 40, 0.4);
}, [3, 2.5]);

const adoquin = textura(1024, 1024, (c, w, h) => {
  c.fillStyle = '#1d1c1c'; c.fillRect(0, 0, w, h);
  const filas = 16, cols = 10, fh = h / filas, fw = w / cols;
  for (let f = 0; f < filas; f++) for (let k = -1; k < cols; k++) {
    c.fillStyle = gris(54 + rnd() * 34);
    c.beginPath();
    c.roundRect((k + (f % 2) * 0.5) * fw + 4, f * fh + 4, fw - 8, fh - 8, 12);
    c.fill();
  }
  grano(c, w, h, 26000, 170, 15, 0.35);
}, [1.8, 1.7]);

/** Rugosidad: negro = charco, blanco = seco. */
const charcos = textura(512, 512, (c, w, h) => {
  c.fillStyle = gris(185); c.fillRect(0, 0, w, h);
  nubes(c, w, h, 34, 40, 130, () => gris(10, 0.75));
}, [7.5, 6], false);

const teja = textura(256, 256, (c, w, h) => {
  for (let k = 0; k < 8; k++) {
    const g = c.createLinearGradient((k * w) / 8, 0, ((k + 1) * w) / 8, 0);
    g.addColorStop(0, '#4e261b'); g.addColorStop(0.5, '#b8684a'); g.addColorStop(1, '#4e261b');
    c.fillStyle = g; c.fillRect((k * w) / 8, 0, w / 8 + 1, h);
  }
  for (let f = 0; f < 5; f++) { c.fillStyle = gris(20, 0.4); c.fillRect(0, (f * h) / 5, w, 5); }
  grano(c, w, h, 5000, 220, 40, 0.3);
}, [1.8, 1.8]);

export const mapas = { granito, ladrillo, revoco, hormigon, microcemento, losas, adoquin, teja };

/** Logotipo en minúscula ancha e inclinada. Se dibuja con Inter 900 estirada. */
export function texturaLogo(color: string, fondo?: string) {
  return textura(1024, 192, (c, w, h) => {
    if (fondo) { c.fillStyle = fondo; c.fillRect(0, 0, w, h); }
    c.font = "900 150px 'Inter Variable', sans-serif";
    c.textBaseline = 'middle';
    c.letterSpacing = '-7px';
    const txt = 'coldculture';
    const k = (w * 0.86) / c.measureText(txt).width;
    c.setTransform(k, 0, -0.24, 1.06, w * 0.065 + 22, h * 0.5);
    c.fillStyle = c.strokeStyle = color;
    c.lineWidth = 7; c.lineJoin = 'round';
    c.strokeText(txt, 0, 0); c.fillText(txt, 0, 0);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.letterSpacing = '0px';
    c.font = "800 26px 'Inter Variable', sans-serif";
    c.fillText('™', w * 0.945, h * 0.27);
  });
}

export const texturaHalo = textura(128, 128, (c, w, h) => {
  const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, 'rgba(255,120,100,.75)'); g.addColorStop(0.4, 'rgba(240,50,38,.24)'); g.addColorStop(1, 'rgba(230,51,41,0)');
  c.fillStyle = g; c.fillRect(0, 0, w, h);
});

/* ---------- Materiales ---------- */

const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
const fis = (p: THREE.MeshPhysicalMaterialParameters) => new THREE.MeshPhysicalMaterial(p);

/** Exterior: recibe el entorno de cielo (`scene.environment`) y la niebla. */
export const ext = {
  granito: std({ map: granito, bumpMap: granito, bumpScale: 1.4, roughness: 0.78 }),
  ladrillo: std({ map: ladrillo, bumpMap: ladrillo, bumpScale: 1.2, roughness: 0.9 }),
  revoco: std({ map: revoco, roughness: 0.95 }),
  moldura: std({ map: revoco, color: '#efe6d8', roughness: 0.85 }),
  losas: std({ map: losas, bumpMap: losas, bumpScale: 0.8, roughness: 0.62 }),
  adoquin: std({ map: adoquin, bumpMap: adoquin, bumpScale: 1.6, roughnessMap: charcos, roughness: 0.95, metalness: 0.05 }),
  teja: std({ map: teja, bumpMap: teja, bumpScale: 2, roughness: 0.9 }),
  forja: std({ color: '#101012', roughness: 0.45, metalness: 0.7 }),
  peana: std({ color: '#141313', roughness: 0.5 }),
  rojo: fis({ color: '#d8231a', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.06 }),
  vidrio: fis({
    color: '#ffffff', roughness: 0, metalness: 0, transmission: 1, thickness: 0,
    // IOR casi 1 = lo de detrás se ve nítido; el brillo especular de la luna lo pone el clearcoat
    ior: 1.02, clearcoat: 1, clearcoatRoughness: 0, envMapIntensity: 1.4,
  }),
};

/** Interior: sin niebla y con su propio entorno capturado, independiente de la hora. */
export const int = {
  rojoSuelo: fis({ color: '#c8140d', roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, fog: false }),
  rojo: fis({ color: '#c81a12', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, fog: false }),
  rotulo: std({ color: '#d11a12', roughness: 0.55, fog: false }),
  rojoMate: std({ color: '#7d0f0b', roughness: 0.6, fog: false }),
  blanco: std({ color: '#efede6', roughness: 0.7, fog: false }),
  columna: std({ color: '#e4ddd8', roughness: 0.42, fog: false }),
  cromo: std({ color: '#d4d4d6', roughness: 0.17, metalness: 1, fog: false }),
  acero: std({ color: '#7a7c80', roughness: 0.35, metalness: 0.9, fog: false }),
  negro: std({ color: '#0d0d0e', roughness: 0.5, fog: false }),
  caucho: std({ color: '#161616', roughness: 0.6, side: THREE.DoubleSide, fog: false }),
  hormigon: std({ map: hormigon, bumpMap: hormigon, bumpScale: 0.8, roughness: 0.85, fog: false }),
  cemento: std({ map: hormigon, color: '#b9b7b3', roughness: 0.6, fog: false }),
  microcemento: std({ map: microcemento, roughness: 0.32, fog: false }),
};

/* ---------- Geometría ---------- */

export function malla(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  return o;
}

/** Caja con UV en metros, para que las texturas no se estiren. `y` es la base, no el centro. */
export function caja(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const caras = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  for (let i = 0; i < 24; i++) {
    const [a, b] = caras[i >> 2];
    uv.setXY(i, uv.getX(i) * a, uv.getY(i) * b);
  }
  return malla(g, m, x, y + h / 2, z);
}

/** Plano de una cara con UV en metros; no proyecta sombra y desaparece visto por detrás. */
export function plano(w: number, h: number, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  const o = malla(g, m, x, y, z);
  o.rotation.set(rx, ry, 0);
  o.castShadow = false;
  return o;
}

/** Acumula barras (de A a B) y las dibuja en una sola llamada instanciada. */
export class Barras {
  private lista: THREE.Matrix4[] = [];
  private static Z = new THREE.Vector3(0, 0, 1);

  barra(a: [number, number, number], b: [number, number, number], ancho: number, alto = ancho) {
    const va = new THREE.Vector3(...a), dir = new THREE.Vector3(...b).sub(va);
    const largo = dir.length();
    this.lista.push(new THREE.Matrix4().compose(
      va.addScaledVector(dir, 0.5),
      new THREE.Quaternion().setFromUnitVectors(Barras.Z, dir.normalize()),
      new THREE.Vector3(ancho, alto, largo),
    ));
    return this;
  }

  /** `redonda`: sección circular en vez de cuadrada. */
  crear(m: THREE.Material, redonda = false) {
    const g = redonda
      ? new THREE.CylinderGeometry(0.5, 0.5, 1, 10).rotateX(Math.PI / 2)
      : new THREE.BoxGeometry(1, 1, 1);
    return instancias(g, m, this.lista);
  }
}

export function instancias(g: THREE.BufferGeometry, m: THREE.Material, matrices: THREE.Matrix4[], colores?: string[]) {
  const o = new THREE.InstancedMesh(g, m, matrices.length);
  const c = new THREE.Color();
  matrices.forEach((mt, i) => {
    o.setMatrixAt(i, mt);
    if (colores) o.setColorAt(i, c.set(colores[i % colores.length]));
  });
  o.castShadow = o.receiveShadow = true;
  return o;
}

export const matriz = (x: number, y: number, z: number, ry = 0, rx = 0, s: [number, number, number] = [1, 1, 1]) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')),
    new THREE.Vector3(...s),
  );
