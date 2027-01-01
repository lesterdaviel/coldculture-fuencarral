// Lógica pura (sin Three.js): medidas, interpolación, colisiones, recorrido solar y paleta de las 24 horas.

import { ESTUDIO, posicionSol, type DiaSolar } from './solar.ts';

export const MEDIDAS = {
  ancho: 8.4, bajo: 4.3, fondo: 17, fondoAlto: 9,
  /** Centro de los dos arcos: el izquierdo es escaparate y el derecho, la entrada. */
  arcos: [-1.95, 1.95] as const,
  /**
   * Hueco en la piedra: solo su borde de arriba es curvo. Flecha y dintel salen de la fotografía, corregida la perspectiva: 0,115 y 0,178 anchos.
   * En ella el hueco es más esbelto, de unos 1,6 anchos hasta el arranque del arco: aquí llega hasta donde deja la planta baja.
   */
  vano: { w: 2.7, h: 3.76, flecha: 0.31 },
  /** Paso libre: un rectángulo, con el dintel recto. */
  luz: { w: 2.54, h: 3.28 },
  /** Antenas antihurto de la entrada, una por lado: `x` desde el eje del hueco y `z` de su centro. Tamaño estimado sobre la foto, no medido. */
  antena: { x: 1.12, z: -1.18, ancho: 0.4, alto: 1.55, grosor: 0.016 },
  /** Suelo de cada planta de viviendas. Menguan hacia arriba (3,40, 3,20 y 3,05 m): reparto estimado sobre la foto, no medido. */
  niveles: [4.58, 7.98, 11.18, 14.23] as const,
  /** Arranque del tejado. Con el alero queda a 17,8 m; el LiDAR da 18,2 en el cuerpo de la calle. */
  cornisa: 17.5,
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

/**
 * Lleva `e.x` hacia `meta` con amortiguación crítica: arranca al momento, acelera y frena en curva y se detiene sin rebote.
 * Solución exacta a pasos cortos, así que da lo mismo a 30 que a 144 fotogramas. `v` es la velocidad y `vmax`, su tope.
 */
export function seguir(e: { x: number; v: number }, meta: number, w: number, vmax: number, dt: number) {
  const tope = (2 * vmax) / w;
  for (let r = dt; r > 1e-6; r -= 1 / 120) {
    const h = Math.min(r, 1 / 120), c = Math.max(-tope, Math.min(tope, e.x - meta)), t = (e.v + w * c) * h, k = Math.exp(-w * h);
    const x = e.x - c + (c + t) * k;
    if (meta > e.x === x > meta) { e.x = meta; e.v = 0; } else { e.x = x; e.v = (e.v - w * t) * k; }
  }
}

/** Deja pasar `a` tal cual y lo frena con suavidad al acercarse a `tope`, que puede ir abriéndose o cerrándose. */
export const contener = (a: number, tope: number) => (tope > 0 ? a / (1 + (a / tope) ** 4) ** 0.25 : 0);

/** El mismo ángulo, entre -π y π: el camino corto. */
export const vuelta = (a: number) => a - Math.round(a / (2 * Math.PI)) * 2 * Math.PI;

/** Rueda o trackpad en píxeles, con el salto por evento limitado. */
export const pixelesRueda = (delta: number, modo: number, alto: number) =>
  Math.max(-120, Math.min(120, delta * (modo === 1 ? 18 : modo === 2 ? alto : 1)));

export const suave = (a: number, b: number, t: number) => {
  const k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return k * k * (3 - 2 * k);
};

type RGB = [number, number, number];
const hex = (h: string): RGB => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as RGB;

/** Luminancia relativa y contraste de la WCAG, con colores sRGB de 0 a 255. */
export const luminancia = (c: RGB) => c.reduce((s, v, i) => s + [0.2126, 0.7152, 0.0722][i] * (v <= 10.3 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4), 0);
export const contraste = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

// Las rampas de color hablan de un «día tipo» en el que siempre amanece a las 7:00 y se pone el sol a las 20:30;
// `horaTipo` lleva a él la hora real, sea cual sea la estación.
/** Rojos de la dirección y del astro: los oscuros se leen sobre el papel claro y los vivos, sobre la noche. Gana el primero legible. */
const ACENTO = ['#ad150e', '#8f120d', '#f04a3e', '#ff8375'].map((c) => [c, luminancia(hex(c))] as const);
// Cielo real, para la calle y los reflejos: horizonte y cénit.
const HORIZONTE: [number, RGB][] = [
  [0, hex('#1a2e60')], [5.6, hex('#21325f')], [6.9, hex('#c98f78')], [8.8, hex('#cfd9e2')], [17, hex('#dcdfdd')],
  [19.2, hex('#efa271')], [20.3, hex('#b5604f')], [21.3, hex('#37386a')], [22.6, hex('#1a2e60')], [24, hex('#1a2e60')],
];
const ALTO: [number, RGB][] = [
  [0, hex('#0b1533')], [5.6, hex('#121d40')], [6.9, hex('#5f78a2')], [8.8, hex('#5f92cb')], [17, hex('#6997c9')],
  [19.2, hex('#566e9b')], [20.3, hex('#34406a')], [21.3, hex('#18204a')], [22.6, hex('#0b1533')], [24, hex('#0b1533')],
];
/** Temperatura de color del sol, en kelvin, según su elevación en grados. */
const KELVIN: [number, number][] = [[-1, 1900], [3, 2300], [8, 3200], [16, 4300], [30, 5200], [50, 5700], [90, 5800]];
/** Luna percibida como luz fría. */
const LUNA = { dir: [-0.45, 0.75, 0.48].map((v, _, a) => v / Math.hypot(...a)), kelvin: 9500 };

const canal = (v: number) => (Math.max(0, Math.min(255, v)) / 255) ** 2.2;
/** Kelvin a RGB lineal normalizado (ajuste de Tanner Helland sobre el cuerpo negro). */
export function kelvin(k: number, c: RGB = [0, 0, 0]): RGB {
  const t = k / 100;
  const r = t <= 66 ? 255 : 329.7 * (t - 60) ** -0.1332;
  const g = t <= 66 ? 99.47 * Math.log(t) - 161.12 : 288.12 * (t - 60) ** -0.0755;
  const b = t >= 66 ? 255 : t <= 19 ? 0 : 138.52 * Math.log(t - 10) - 305.04;
  c[0] = canal(r); c[1] = canal(g); c[2] = canal(b);
  return c;
}

const tramo = (p: [number, number][], h: number) => {
  const i = Math.max(1, p.findIndex(([x]) => x >= h));
  const [[h0, a], [h1, b]] = [p[i - 1], p[i]];
  return a + (b - a) * Math.max(0, Math.min(1, (h - h0) / (h1 - h0)));
};

/** Interpola una rampa sRGB y la escribe en `c`, en 0-255 o en lineal 0-1. */
function rampa(paradas: [number, RGB][], h: number, c: RGB, lineal = false) {
  let i = 1;
  while (i < paradas.length - 1 && paradas[i][0] < h) i++;
  const [h0, a] = paradas[i - 1], [h1, b] = paradas[i], k = Math.max(0, Math.min(1, (h - h0) / (h1 - h0)));
  for (let j = 0; j < 3; j++) { const v = a[j] + (b[j] - a[j]) * k; c[j] = lineal ? (v / 255) ** 2.2 : Math.round(v); }
}

const TIPO = [0, 4.9, 6.4, 7, 13.75, 20.5, 21.1, 22.6, 24], REAL = [...TIPO];
/** Hora equivalente del día tipo: alba, mediodía, ocaso y crepúsculos caen siempre en el mismo sitio. */
export function horaTipo(h: number, d: DiaSolar) {
  REAL[1] = d.albaAstro; REAL[2] = d.albaCivil; REAL[3] = d.alba; REAL[4] = d.mediodia; REAL[5] = d.ocaso; REAL[6] = d.ocasoCivil; REAL[7] = d.ocasoAstro;
  let i = 1;
  while (i < 8 && REAL[i] < h) i++;
  return TIPO[i - 1] + ((TIPO[i] - TIPO[i - 1]) * (h - REAL[i - 1])) / (REAL[i] - REAL[i - 1]);
}

/**
 * Papel del estudio, en horas del modo artístico. Pasadas a día tipo sirven para cualquier fecha: amanece y anochece con el sol real.
 * Las paradas de 4:36, 5:24, 20:06 y 20:33 solo dan forma a los crepúsculos entre dos muestras.
 */
const FONDO = ([
  [0, '#19191b'], [4.6, '#19191b'], [5.4, '#4a4446'], [6, '#d8c8b9'], [8, '#f1e6d7'], [12, '#f7f4ee'], [17, '#eee1cf'], [19.5, '#ead9c4'],
  [20.1, '#dcc5ae'], [20.55, '#96857b'], [21, '#383638'], [23, '#1c1b1d'], [24, '#19191b'],
] as [number, string][]).map(([h, c]): [number, RGB] => [horaTipo(h, ESTUDIO), hex(c)]);

export interface EstadoHora {
  /** Dirección hacia el astro que ilumina (sol de día, luna de noche), normalizada. */
  dir: RGB;
  intensidad: number;
  /** Elevación real del sol en grados, también bajo el horizonte. */
  elevacion: number;
  /** 0 = noche cerrada, 1 = pleno día. */
  dia: number;
  /** Peso de la luz artificial de la tienda frente al sol: rótulos, escaparate y derrame, de 0 a 1. */
  luces: number;
  /** Alumbrado público: arranca al ponerse el sol y llega al máximo en pleno crepúsculo. */
  farola: number;
  /** 1 con la tienda abierta, 0 cerrada; media hora para encender y otra para recoger. */
  tienda: number;
  /** Color de la página, 0-255 sRGB. */
  fondo: RGB;
  /** Colores de luz, en RGB lineal. */
  sol: RGB; alto: RGB; horizonte: RGB;
  /** Color de texto con contraste suficiente sobre `fondo`. */
  tinta: string;
  /** Rojo legible sobre `fondo`; en los minutos en que ninguno lo es, la tinta. */
  acento: string;
}

export const crearEstado = (): EstadoHora => ({ dir: [0, 1, 0], elevacion: 0, intensidad: 0, dia: 0, luces: 0, farola: 0, tienda: 0, fondo: [0, 0, 0], sol: [0, 0, 0], alto: [0, 0, 0], horizonte: [0, 0, 0], tinta: '', acento: '' });

/**
 * Luz principal del estudio: gira con las horas como el sol, pero siempre por delante y por la izquierda de la fachada, y nunca rasante.
 * A las 19:30 entra desde arriba a la izquierda de la vista inicial y la sombra cae a la derecha.
 */
function principal(h: number, d: DiaSolar, el: number, dir: RGB) {
  const giro = ((22 + 0.41 * (h - d.mediodia) * 15) * Math.PI) / 180, alto = ((30 + 0.45 * el) * Math.PI) / 180, k = d.estudio, c = Math.cos(alto);
  const v = [-Math.sin(giro) * c, Math.sin(alto), Math.cos(giro) * c].map((x, i) => dir[i] + (x - dir[i]) * k), n = Math.hypot(...v);
  for (let i = 0; i < 3; i++) dir[i] = v[i] / n;
}

/** Toda la luz de un instante, a partir de la elevación real del sol. Escribe en `e`: no reserva memoria por fotograma. */
export function estadoHora(h: number, d: DiaSolar, e: EstadoHora = crearEstado()): EstadoHora {
  const el = (e.elevacion = posicionSol(h, d, e.dir)), t = horaTipo(h, d);
  // El sol se apaga al tocar el horizonte y la luna no asoma hasta el final del crepúsculo civil: el relevo ocurre a oscuras
  if (el > -2) { e.intensidad = 5.2 * suave(-0.8, 13, el); if (d.estudio > 0) principal(h, d, el, e.dir); }
  else { e.intensidad = 0.85 * (1 - suave(-10, -5, el)); for (let i = 0; i < 3; i++) e.dir[i] = LUNA.dir[i]; }
  // La luz de estudio es dorada, no de ocaso: su color va unos grados por delante del sol
  kelvin(el > -2 ? tramo(KELVIN, el + 7 * d.estudio) : LUNA.kelvin, e.sol);
  e.dia = suave(-7, 16, el);
  e.luces = 1 - suave(-1, 16, el);
  e.farola = 1 - suave(-6, 1.5, el);
  e.tienda = suave(d.abre - 0.5, d.abre, h) * (1 - suave(d.cierra, d.cierra + 0.5, h));
  rampa(FONDO, t, e.fondo);
  rampa(ALTO, t, e.alto, true);
  rampa(HORIZONTE, t, e.horizonte, true);
  // En un tono medio solo el negro y el blanco puros llegan a 4,5:1; más oscuro, basta el blanco roto de la marca
  const l = luminancia(e.fondo);
  e.tinta = l > 0.179 ? '#000' : l > 0.12 ? '#fff' : '#f2f0e6';
  e.acento = ACENTO.find(([, c]) => contraste(c, l) >= 4.5)?.[0] ?? e.tinta;
  return e;
}

/* ---- Vecinos ---- */

const azar = (n: number) => { const s = Math.sin(n * 91.3458) * 47453.5453; return s - Math.floor(s); };

/** Costumbres de una habitación. Salen de un número fijo: el mismo vecino hace siempre lo mismo. */
export interface Estancia {
  /** Elevación del sol, en grados, a la que esta habitación necesita luz. */
  umbral: number;
  /** Hora de apagar, contada de 12 a 36, y hora de levantarse si madruga (o 0). */
  apaga: number; madruga: number;
  fuerza: number; kelvin: number;
}
/** Habitación `i` de la vivienda `v`: cada casa tiene su horario y su gusto, y cada cuarto se aparta un poco de él. */
export function estancia(v: number, i: number): Estancia {
  const r = (k: number) => azar(v * 7.13 + k), s = (k: number) => azar(v * 7.13 + i * 3.71 + k + 50);
  const tele = s(4) < 0.14;
  return {
    umbral: 5 - 11.5 * s(0),
    // La razón áurea reparte las plantas: unas se acuestan pronto y otra llega a las tres
    apaga: 23.4 + 4.4 * ((v * 0.618) % 1) - 1.7 * s(1),
    madruga: s(2) < 0.5 ? 5.8 + 0.9 * r(3) + 0.5 * s(3) : 0,
    fuerza: s(5) < 0.12 ? 0 : tele ? 0.55 : 0.6 + 0.55 * s(6),
    kelvin: tele ? 11000 : 2500 + 900 * r(7) + 700 * s(7),
  };
}
/** Luz de una habitación, de 0 a 1. Solo depende de la hora y del sol: da igual avanzar que retroceder. */
export function encendida(h: number, elevacion: number, e: Estancia) {
  const oscuro = 1 - suave(e.umbral - 0.9, e.umbral + 0.9, elevacion), noche = h < 12 ? h + 24 : h;
  const vela = 1 - suave(e.apaga - 0.05, e.apaga + 0.05, noche), alba = e.madruga && h < 12 ? suave(e.madruga, e.madruga + 0.1, h) : 0;
  return oscuro * Math.max(vela, alba);
}

/** Minuto en curso, sin llegar nunca a las 24:00. La centésima absorbe el redondeo binario. */
export const formatoHora = (h: number) => {
  const m = Math.floor(h * 60 + 0.01) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};

/** Sitio de una hora en el arco, de 0 (06:00) a 1 (06:00 del día siguiente), y al revés. Es tiempo transcurrido, no la altura del sol. */
export const posArco = (h: number) => ((h + 18) % 24) / 24;
export const horaArco = (k: number) => 6 + 24 * k;

/** Nombre del momento del día, según el sol de esa fecha. */
export const momento = (h: number, d: DiaSolar) =>
  h < d.albaCivil ? 'Madrugada' : h < d.alba + 0.75 ? 'Amanecer' : h < d.mediodia ? 'Mañana' : h < d.ocaso - 1.5 ? 'Tarde' : h < d.ocasoCivil ? 'Atardecer' : 'Noche';

/**
 * Resolución adaptativa de una zona, por escalones. En movimiento cede si va lenta; parada, vuelve a subir hasta la mayor que aguanta.
 * Decide con la mediana de 30 fotogramas: un tirón suelto no cuenta.
 */
export class Resolucion {
  dpr: number;
  max: number;
  readonly min: number;
  /** Tandas lentas seguidas sin nada más que bajar. */
  lentas = 0;
  /** Tandas seguidas, parada, a la resolución máxima y sin perder el paso. */
  firmes = 0;
  private ms: number[] = [];
  private quieto = true;
  private techo: number;
  private previo: { media: number; dpr: number; pasos: number } | null = null;
  private espera = 8000; // cada intento fallido dobla el plazo hasta el siguiente: así no oscila
  private reintento = 0;
  private fija = 0;

  /** `aguanta`: milisegundos por fotograma que se admiten con la cámara parada, donde importa más la nitidez que el paso. */
  constructor(max: number, min: number, aguanta = 21) { this.dpr = this.techo = this.max = max; this.min = min; this.aguanta = aguanta; }
  private aguanta: number;

  /** Nuevo máximo al cambiar el tamaño de la ventana. */
  limitar(max: number) {
    this.dpr = this.dpr === this.max ? max : Math.min(this.dpr, max);
    this.max = this.techo = max;
    this.reiniciar();
  }
  reiniciar() { this.ms.length = 0; this.previo = null; }

  /** Anota un fotograma; devuelve si ha cambiado `dpr`. */
  medir(ms: number, quieto: boolean, ahora: number) {
    if (quieto !== this.quieto) { this.quieto = quieto; this.reiniciar(); }
    // Treinta fotogramas, o segundo y medio si van tan despacio que esperar a treinta sería tarde
    if (this.ms.push(ms) < 30 && (this.ms.length < 8 || this.ms.reduce((a, b) => a + b) < 1500)) return false;
    const media = this.ms.sort((a, b) => a - b)[this.ms.length >> 1], { previo, dpr } = this;
    this.reiniciar();
    // También es lento quien no mejora al bajar resolución (le falta procesador), salvo un navegador fijado a 30 fps
    // Una tanda a medias ni suma ni perdona: el recorrido alterna sitios que cuestan más y menos. Por debajo de 28 fps cuenta doble
    if (media > 21 && dpr <= 1 || media > 36 && this.fija) this.lentas += media > 36 ? 2 : 1;
    else if (media <= 21) this.lentas = 0;
    this.firmes = quieto && media <= 18 && dpr === this.max ? this.firmes + 1 : 0;
    const aplazar = () => { const t = ahora + this.espera; this.espera = Math.min(this.espera * 2, 120000); return t; };
    if (media > (quieto ? this.aguanta : 21)) {
      const igual = previo && media > previo.media * 0.93;
      if (igual && (previo.pasos === 2 || dpr <= this.min)) { // bajar no sirvió: navegador a 30 fps, CPU...
        this.dpr = previo.dpr; this.techo = this.max; this.fija = aplazar();
        return true;
      }
      if (dpr <= this.min || ahora < this.fija) return false;
      this.dpr = Math.max(this.min, dpr * 0.8);
      // Con sincronía vertical un escalón puede no notarse y dos sí: se dan dos antes de rendirse
      this.previo = igual ? { ...previo, pasos: 2 } : { media, dpr, pasos: 1 };
      if (quieto) { this.techo = this.dpr; if (!igual) this.reintento = aplazar(); }
    } else if (quieto) {
      if (ahora > this.reintento) this.techo = this.max;
      this.dpr = Math.min(this.techo, dpr / 0.8);
    }
    return this.dpr !== dpr;
  }
}

/**
 * Escalera de perfiles de calidad. Baja cuando la lentitud dura y vuelve a subir de uno en uno, tras un plazo: si el peldaño recién
 * recuperado tampoco se aguanta, el siguiente intento tarda el doble. Cambiar de sombras a cada rato se notaría más que no tenerlas.
 */
export class Peldanos {
  i: number;
  private n: number;
  private plazo = 30000;
  private desde = 0;
  private subio = -Infinity;
  constructor(n: number, i: number) { this.n = n; this.i = i; }
  bajar(ahora: number) {
    if (!this.i) return false;
    if (ahora - this.subio < 30000) this.plazo = Math.min(this.plazo * 2, 600000);
    this.desde = ahora + this.plazo;
    this.i--;
    return true;
  }
  subir(ahora: number) {
    if (this.i >= this.n - 1 || ahora < this.desde) return false;
    this.subio = ahora;
    this.desde = ahora + 5000;
    this.i++;
    return true;
  }
}

/** Lo que un teléfono dice de sí mismo antes de medirlo. Safari no da memoria ni red: ahí decide la gráfica. */
export interface Equipo { memoria?: number; nucleos: number; textura: number; compacta: boolean; ahorro?: boolean; red?: string; caida: boolean }
/**
 * Con qué empieza un teléfono. `basico` evita que se quede sin memoria gráfica; los demás arrancan en `movil` y suben a `premium` si, medidos
 * con la maqueta a toda resolución, les sobra tiempo. `modelo`: si merece la pena bajar la maqueta horneada.
 */
export function equipar(e: Equipo) {
  const basico = e.caida || (e.memoria ?? 8) < 4 || e.nucleos < 4 || e.textura < 8192;
  return { perfil: basico ? 'basico' as const : 'movil' as const, modelo: !basico && e.compacta && !e.ahorro && !/2g|3g/.test(e.red ?? '') };
}

/**
 * Resolución máxima de la maqueta en escritorio: el doble de los píxeles de la pantalla, que al reducirse a la mitad exacta no emborrona,
 * sin pasar de los de un 4K. Si no cabe al menos 1,5 veces la nativa, se queda en ella: ampliar menos solo emborrona.
 */
export const dprMaqueta = (ancho: number, alto: number, nativo: number) => {
  const k = Math.min(2, Math.sqrt((3840 * 2160) / (ancho * alto)) / nativo);
  return k < 1.5 ? nativo : k * nativo;
};

export type P2 = [number, number];

/** Un paso de muelle amortiguado hacia `meta`. `e` = [posición, velocidad]; `w` en rad/s y `z` de amortiguación (1 = sin rebote). */
export function muelle(e: number[], meta: number, w: number, z: number, dt: number) {
  e[1] += (w * w * (meta - e[0]) - 2 * z * w * e[1]) * dt;
  e[0] += e[1] * dt;
}

/** Dos vecinas desplazadas `a` y `b` con `hueco` entre ellas: si se cruzan, la mitad de la corrección para cada una. */
export const separar = (a: number, b: number, hueco: number): P2 | null => {
  const e = a - b - hueco;
  return e > 0 ? [a - e / 2, b + e / 2] : null;
};
