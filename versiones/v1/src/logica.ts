// Lógica pura (sin Three.js): colisiones, recorrido solar y paleta de las 24 horas.

/** Obstáculo en planta. `alto` se usa para saber si tapa la vista de una prenda. */
export interface Caja {
  x0: number; x1: number; z0: number; z1: number;
  alto: number;
  opaca: boolean;
}

/** Desplaza un círculo de radio `r` resolviendo cada eje por separado, para resbalar por las paredes. */
export function moverConColision(
  x: number, z: number, dx: number, dz: number, cajas: readonly Caja[], r = 0.3,
): { x: number; z: number } {
  const choca = (px: number, pz: number) =>
    cajas.some((c) => {
      const cx = Math.max(c.x0, Math.min(px, c.x1));
      const cz = Math.max(c.z0, Math.min(pz, c.z1));
      return (px - cx) ** 2 + (pz - cz) ** 2 < r * r;
    });
  // Pasos cortos: con el tab dormido `dx` puede ser grande y atravesaría un muro
  const pasos = Math.max(1, Math.ceil(Math.hypot(dx, dz) / (r * 0.5)));
  for (let i = 0; i < pasos; i++) {
    if (!choca(x + dx / pasos, z)) x += dx / pasos;
    if (!choca(x, z + dz / pasos)) z += dz / pasos;
  }
  return { x, z };
}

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
const SOL: [number, RGB][] = [
  [0, hex('#8fa6d8')], [6.9, hex('#8fa6d8')], [7.1, hex('#ff9a6b')], [9.5, hex('#fff1dc')],
  [17, hex('#fff1dc')], [19.5, hex('#ffa05c')], [20.4, hex('#ff6a3c')], [20.6, hex('#8fa6d8')], [24, hex('#8fa6d8')],
];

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
  fondo: RGB; letra: RGB; sol: RGB;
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
    intensidad: esDia ? 3.4 * suave(0, 14, altura) : 0.85 * suave(0, 1, Math.min(Math.abs(h - OCASO), Math.abs(h - AMANECER), 1)),
    dia: suave(6.4, 9, h) * (1 - suave(18.2, 21, h)),
    luces: Math.max(1 - suave(6.6, 8, h), suave(17.8, 20, h)),
    fondo, letra: rampa(LETRA, h), sol: rampa(SOL, h),
    tinta: 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.16 ? '#0a0a0a' : '#f2f0e6',
  };
}

/** Giro de la maqueta: una vuelta completa en 24 h. A las 22:00 la fachada queda de frente. */
export const anguloMaqueta = (h: number) => ((22 - h) * Math.PI) / 12;

export const formatoHora = (h: number) => {
  const m = Math.round(h * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
