// Lógica pura (sin Three.js): medidas, interpolación, colisiones, recorrido solar y paleta de las 24 horas.

export const MEDIDAS = {
  ancho: 8.4, bajo: 4.3, fondo: 17, fondoAlto: 9,
  /** Centro de los dos arcos: el izquierdo es escaparate y el derecho, la entrada. */
  arcos: [-1.95, 1.95] as const,
  vano: { w: 2.7, h: 3.2, flecha: 0.42 },
  luz: { w: 2.38, h: 2.62, flecha: 0.34 },
};

/** Volumen de colisión. `opaca` dice si tapa la vista de una prenda. */
export interface Caja {
  x0: number; x1: number; z0: number; z1: number;
  /** Base; 0 si se omite. */
  y0?: number;
  alto: number;
  opaca: boolean;
}
type V3 = { x: number; y: number; z: number };

/** Distancia de un punto a la caja más cercana; 0 si está dentro. */
export function holgura(p: V3, cajas: readonly Caja[]) {
  let m = Infinity;
  for (const c of cajas) {
    const dx = Math.max(c.x0 - p.x, 0, p.x - c.x1), dy = Math.max((c.y0 ?? 0) - p.y, 0, p.y - c.alto), dz = Math.max(c.z0 - p.z, 0, p.z - c.z1);
    m = Math.min(m, Math.hypot(dx, dy, dz));
  }
  return m;
}

/** Saca el punto de cualquier caja, a `r` de distancia, por el lado más corto de la planta. */
export function apartar(p: V3, cajas: readonly Caja[], r: number) {
  for (const c of cajas) {
    if (p.y <= (c.y0 ?? 0) - r || p.y >= c.alto + r) continue;
    const a = p.x - c.x0 + r, b = c.x1 + r - p.x, d = p.z - c.z0 + r, e = c.z1 + r - p.z, m = Math.min(a, b, d, e);
    if (m <= 0) continue;
    if (m === a) p.x -= a; else if (m === b) p.x += b; else if (m === d) p.z -= d; else p.z += e;
  }
}

/**
 * Interpolación cúbica monótona (Fritsch-Carlson): pasa por todos los puntos sin rebasarlos
 * y arranca y termina con velocidad cero.
 */
export function pista(xs: readonly number[], ys: readonly number[]) {
  const n = xs.length, d = xs.slice(1).map((x, i) => (ys[i + 1] - ys[i]) / (x - xs[i]));
  const m = xs.map((_, i) => (i === 0 || i === n - 1 || d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (x > xs[i + 1]) i++;
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, u = t * t, w = u * t;
    return (2 * w - 3 * u + 1) * ys[i] + (w - 2 * u + t) * h * m[i] + (3 * u - 2 * w) * ys[i + 1] + (w - u) * h * m[i + 1];
  };
}

/** Rueda o trackpad en píxeles, con el salto por evento limitado. */
export const pixelesRueda = (delta: number, modo: number, alto: number) =>
  Math.max(-120, Math.min(120, delta * (modo === 1 ? 18 : modo === 2 ? alto : 1)));

const AMANECER = 7;
const OCASO = 20.5;

export const suave = (a: number, b: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;

// El fondo recorre la paleta de la marca: negro, hormigón rosado, blanco roto, rojo, negro.
const FONDO: [number, RGB][] = [
  [0, hex('#0a0a0a')], [5.5, hex('#0a0a0a')], [7.2, hex('#cfa79e')], [9, hex('#f2f0e6')],
  [17.6, hex('#f2f0e6')], [19.2, hex('#e63329')], [20.2, hex('#d42a20')], [22, hex('#0a0a0a')], [24, hex('#0a0a0a')],
];
const LETRA: [number, RGB][] = [
  [0, hex('#e63329')], [17.6, hex('#e63329')], [18.8, hex('#f2f0e6')], [20.4, hex('#f2f0e6')], [22, hex('#e63329')], [24, hex('#e63329')],
];
// Cielo real, para la calle y los reflejos: horizonte y cénit.
const HORIZONTE: [number, RGB][] = [
  [0, hex('#141a2b')], [5.6, hex('#1b2238')], [6.9, hex('#c98f78')], [8.8, hex('#cfd9e2')], [17, hex('#dcdfdd')],
  [19.2, hex('#efa271')], [20.3, hex('#b5604f')], [21.3, hex('#3a3350')], [22.6, hex('#141a2b')], [24, hex('#141a2b')],
];
const ALTO: [number, RGB][] = [
  [0, hex('#070a14')], [5.6, hex('#0f1730')], [6.9, hex('#5f78a2')], [8.8, hex('#5f92cb')], [17, hex('#6997c9')],
  [19.2, hex('#566e9b')], [20.3, hex('#34406a')], [21.3, hex('#141a34')], [22.6, hex('#070a14')], [24, hex('#070a14')],
];
/** Temperatura de color del astro en kelvin; de noche, la luna percibida como luz fría. */
const KELVIN: [number, number][] = [
  [0, 9500], [6.99, 9500], [7, 1900], [8, 3200], [10, 5000], [13.5, 5700], [17, 4900], [19, 3000], [20.49, 1900], [20.5, 9500], [24, 9500],
];

/** Kelvin a RGB lineal normalizado (ajuste de Tanner Helland sobre el cuerpo negro). */
export function kelvin(k: number): RGB {
  const t = k / 100;
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  return [r, g, b].map((v) => (Math.max(0, Math.min(255, v)) / 255) ** 2.2) as RGB;
}

const tramo = (p: [number, number][], h: number) => {
  const i = Math.max(1, p.findIndex(([x]) => x >= h));
  const [[h0, a], [h1, b]] = [p[i - 1], p[i]];
  return a + (b - a) * Math.max(0, Math.min(1, (h - h0) / (h1 - h0)));
};
const lineal = (c: RGB) => c.map((v) => (v / 255) ** 2.2) as RGB;

function rampa(paradas: [number, RGB][], h: number): RGB {
  const i = Math.max(1, paradas.findIndex(([p]) => p >= h));
  const [h0, a] = paradas[i - 1];
  const [h1, b] = paradas[i];
  const k = Math.max(0, Math.min(1, (h - h0) / (h1 - h0)));
  return a.map((v, j) => Math.round(v + (b[j] - v) * k)) as RGB;
}

export interface EstadoHora {
  /** Dirección hacia el astro que ilumina (sol de día, luna de noche), normalizada. */
  dir: RGB;
  intensidad: number;
  /** 0 = noche cerrada, 1 = pleno día. */
  dia: number;
  /** Encendido de rótulos y ventanas: 0 apagado, 1 encendido. */
  luces: number;
  /** Colores del HUD y del fondo, 0-255 sRGB. */
  fondo: RGB; letra: RGB;
  /** Colores de luz, en RGB lineal. */
  sol: RGB; alto: RGB; horizonte: RGB;
  /** Color de texto con contraste suficiente sobre `fondo`. */
  tinta: string;
}

export function estadoHora(h: number): EstadoHora {
  const fase = (Math.PI * (h - AMANECER)) / (OCASO - AMANECER);
  const altura = Math.sin(fase) * 62; // grados sobre el horizonte, máximo de Madrid en primavera
  const esDia = h > AMANECER && h < OCASO;
  let dir: RGB = [-0.45, 0.75, 0.48]; // luna
  if (esDia) {
    // La fachada mira al oeste (+z): el sol sale por detrás, pasa por el sur (+x) y se pone de frente
    const a = (altura * Math.PI) / 180;
    dir = [Math.sin(fase) * Math.cos(a), Math.sin(a), -Math.cos(fase) * Math.cos(a)];
  }
  const l = Math.hypot(...dir);
  const fondo = rampa(FONDO, h);
  const [r, g, b] = fondo.map((v) => (v / 255) ** 2.2);
  return {
    dir: dir.map((v) => v / l) as RGB,
    intensidad: esDia ? 5.2 * suave(0, 14, altura) : 0.85 * suave(0, 1, Math.min(Math.abs(h - OCASO), Math.abs(h - AMANECER), 1)),
    dia: suave(6.4, 9, h) * (1 - suave(18.2, 21, h)),
    luces: Math.max(1 - suave(6.6, 8, h), suave(17.8, 20, h)),
    fondo, letra: rampa(LETRA, h),
    sol: kelvin(tramo(KELVIN, h)), alto: lineal(rampa(ALTO, h)), horizonte: lineal(rampa(HORIZONTE, h)),
    tinta: 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.16 ? '#0a0a0a' : '#f2f0e6',
  };
}

export const formatoHora = (h: number) => {
  const m = Math.round(h * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

export type P2 = [number, number];

/**
 * Contornos de una máscara por «marching squares», con el borde interpolado a subpíxel.
 * Ningún valor puede ser igual a `corte`; con alfa de 8 bits y 0,5 se cumple siempre.
 */
export function calcar(alfa: (x: number, y: number) => number, w: number, h: number, corte = 0.5): P2[][] {
  const sig = new Map<string, P2>(), clave = (p: P2) => `${p[0].toFixed(3)},${p[1].toFixed(3)}`;
  const cruce = (x0: number, y0: number, x1: number, y1: number): P2 => {
    if (x0 > x1 || y0 > y1) return cruce(x1, y1, x0, y0); // mismo cálculo desde las dos celdas vecinas
    const a = alfa(x0, y0), k = (corte - a) / (alfa(x1, y1) - a);
    return [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k];
  };
  for (let y = 0; y < h - 1; y++) for (let x = 0; x < w - 1; x++) {
    const v = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]] as P2[], den = v.map(([a, b]) => alfa(a, b) >= corte);
    if (den.every((d) => d === den[0])) continue;
    // Se recorre la celda: se entra al relleno por una arista y se sale por la siguiente
    const cortes = v.flatMap((a, i) => { const j = (i + 1) % 4; return den[i] === den[j] ? [] : [{ p: cruce(...a, ...v[j]), entra: !den[i] }]; });
    for (let i = 0; i < cortes.length; i++) if (!cortes[i].entra) sig.set(clave(cortes[i].p), cortes[(i + cortes.length - 1) % cortes.length].p);
  }
  const lazos: P2[][] = [];
  while (sig.size) {
    let [k, p] = sig.entries().next().value as [string, P2];
    const lazo: P2[] = [];
    while (sig.delete(k)) { lazo.push(p); k = clave(p); p = sig.get(k)!; }
    if (lazo.length > 8) lazos.push(lazo);
  }
  return lazos;
}
