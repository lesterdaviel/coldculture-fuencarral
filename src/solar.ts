// Sol geográfico: posición y horas clave para una fecha en Madrid (aproximación de la NOAA, error típico < 0,3°).
const RAD = Math.PI / 180;

/** Calle Fuencarral a la altura de la tienda. */
export const MADRID = { lat: 40.42283, lon: -3.70113, zona: 'Europe/Madrid' };
/**
 * Acimut geográfico al que mira la fachada (+z del modelo): al este, así que +x es el norte.
 * Medido sobre la geometría oficial del Catastro (INSPIRE), parcela 0651109VK4705B, Fuencarral 41.
 */
export const ORIENTACION = 99.6;
/**
 * Horario de la tienda de Fuencarral 41, [abre, cierra], según https://coldcultureworldwide.com/es/pages/stores/madrid
 * (consultado el 31-12-2026). La web no detalla festivos: aquí tampoco se distinguen.
 */
export const HORARIO = { laborable: [11, 22], domingo: [12, 21] };

/** Un día solar. Los tres primeros datos lo definen; el resto son horas de reloj derivadas de ellos. */
export interface DiaSolar {
  /** Declinación en radianes, ecuación del tiempo en minutos y huso en horas. */
  decl: number; ecuacion: number; huso: number;
  mediodia: number; alba: number; ocaso: number;
  albaCivil: number; ocasoCivil: number; albaAstro: number; ocasoAstro: number;
  /** Horario comercial de ese día de la semana. */
  abre: number; cierra: number;
  /** 1 = luz de estudio, colocada para la maqueta; 0 = el sol real de esa fecha. */
  estudio: number;
}

/** Horas que faltan o sobran del mediodía solar cuando el sol está a `grados` sobre el horizonte. */
const lejania = (decl: number, grados: number) => {
  const f = MADRID.lat * RAD, c = (Math.sin(grados * RAD) - Math.sin(f) * Math.sin(decl)) / (Math.cos(f) * Math.cos(decl));
  return Math.acos(Math.max(-1, Math.min(1, c))) / RAD / 15;
};

/** Rellena las horas clave a partir de declinación, ecuación del tiempo y huso. */
export function derivar(d: DiaSolar) {
  d.mediodia = 12 + d.huso - MADRID.lon / 15 - d.ecuacion / 60;
  const s = lejania(d.decl, -0.833), c = lejania(d.decl, -6), a = lejania(d.decl, -18);
  d.alba = d.mediodia - s; d.ocaso = d.mediodia + s;
  d.albaCivil = d.mediodia - c; d.ocasoCivil = d.mediodia + c;
  d.albaAstro = d.mediodia - a; d.ocasoAstro = Math.min(23.95, d.mediodia + a);
  return d;
}

/** Diferencia con UTC en Madrid, en horas, en un instante dado: incluye el cambio de verano. */
export function huso(t: Date) {
  const s = new Intl.DateTimeFormat('en-US', { timeZone: MADRID.zona, timeZoneName: 'longOffset' }).formatToParts(t).find((p) => p.type === 'timeZoneName')!.value;
  const [, g, h, m] = /([+-])(\d+):(\d+)/.exec(s) ?? ['', '+', '0', '0'];
  return (g === '-' ? -1 : 1) * (+h + +m / 60);
}

/** El día solar de Madrid que contiene el instante `t`. La declinación se fija al mediodía: el ciclo cierra exacto a medianoche. */
export function diaSolar(t: Date): DiaSolar {
  const z = huso(t), local = new Date(+t + z * 3.6e6);
  const n = Math.floor((+local - Date.UTC(local.getUTCFullYear(), 0, 1)) / 8.64e7);
  const g = (2 * Math.PI * n) / 365;
  const decl = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const ecuacion = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const [abre, cierra] = local.getUTCDay() ? HORARIO.laborable : HORARIO.domingo;
  return derivar({ decl, ecuacion, huso: z, abre, cierra, estudio: 0 } as DiaSolar);
}

/**
 * Día del modo artístico. No es una fecha: tiene la duración de uno de primeros de mayo, corrido para que amanezca
 * a las 6:12 y se ponga el sol a las 20:30, las horas que pide la paleta del estudio.
 */
export const ESTUDIO: Readonly<DiaSolar> = derivar({ ...diaSolar(new Date('2027-05-04T12:00:00Z')), ecuacion: 53.8, estudio: 1 });

/** Dirección hacia el sol en ejes del modelo, escrita en `dir`. Devuelve su elevación en grados. */
export function posicionSol(h: number, d: DiaSolar, dir: number[]) {
  const f = MADRID.lat * RAD, H = (h - d.mediodia) * 15 * RAD, c = Math.cos(d.decl), s = Math.sin(d.decl);
  const este = -c * Math.sin(H), norte = Math.cos(f) * s - Math.sin(f) * c * Math.cos(H), arriba = Math.sin(f) * s + Math.cos(f) * c * Math.cos(H);
  const o = ORIENTACION * RAD;
  dir[2] = este * Math.sin(o) + norte * Math.cos(o);
  dir[0] = -este * Math.cos(o) + norte * Math.sin(o);
  dir[1] = arriba;
  return Math.asin(Math.max(-1, Math.min(1, arriba))) / RAD;
}

/** Acimut en grados desde el norte, en sentido horario, de una dirección en ejes del modelo. */
export const acimut = (dir: readonly number[]) => (Math.atan2(-dir[0], dir[2]) / RAD + ORIENTACION + 360) % 360;
