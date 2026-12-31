// La única hora de la web: cielo, sol, sombras, ventanas e interfaz leen de aquí. No conoce ni Three.js ni el DOM.
import { derivar, diaSolar, type DiaSolar } from './solar.ts';

/** Segundos reales que dura un día a velocidad ×1. */
export const DURACION = 240;
export const VELOCIDADES = [0.5, 1, 2, 4] as const;
/** Segundos que tarda en pasar del día de la escena al de hoy, y al revés. */
const PASO = 1.2;
/** Lo que define un día; lo demás se deriva. */
const DATOS = ['decl', 'ecuacion', 'huso', 'abre', 'cierra', 'estudio'] as const;
const ciclo = (h: number) => ((h % 24) + 24) % 24;

export class Reloj {
  hora: number;
  /** Día que se está viendo: se modifica en el sitio durante las transiciones. */
  readonly dia: DiaSolar;
  velocidad = 1;
  activo = false;
  /** Sigue la hora y la fecha reales de Madrid. */
  directo = false;
  /** Alguien arrastra la línea temporal: el avance espera. */
  sujeto = false;
  /** Sube con cada cambio visible: quien pinta solo compara un número. */
  version = 0;

  private base: DiaSolar;
  private ahora: () => number;
  private hoy: DiaSolar | null = null;
  private tramo = -1;
  private viaje = { k: 1, hora: 0, decl: 0, ecuacion: 0, huso: 0, abre: 0, cierra: 0, estudio: 0 };

  constructor(hora: number, base: DiaSolar, ahora: () => number = Date.now) {
    this.hora = hora; this.base = base; this.dia = { ...base }; this.ahora = ahora;
  }

  /** Lleva el reloj a una hora concreta, al momento. Pasadas las 24 sigue contando: 30 son las 6:00. */
  fijar(h: number) {
    if (this.directo) this.sincronizar(false);
    this.hora = ciclo(h);
    this.version++;
  }

  /** Entra o sale del directo con una transición corta de fecha y hora. */
  sincronizar(si: boolean) {
    if (si === this.directo) return;
    this.directo = si;
    this.activo = true;
    Object.assign(this.viaje, this.dia, { k: 0, hora: this.hora });
  }

  /** `s`: segundos reales desde el último fotograma, sea cual sea la tasa de refresco. */
  avanzar(s: number) {
    const v = this.viaje;
    let destino = this.base;
    if (this.directo) {
      const t = this.ahora(), tramo = Math.floor(t / 3.6e6);
      // Fecha y huso se revisan cada hora: cubre la medianoche y los cambios de verano e invierno
      if (tramo !== this.tramo) { this.hoy = diaSolar(new Date(t)); this.tramo = tramo; if (v.k >= 1) this.copiar(this.hoy); }
      destino = this.hoy!;
      this.hora = ciclo(t / 3.6e6 + destino.huso);
      this.version++;
    } else if (this.activo && !this.sujeto) {
      this.hora = ciclo(this.hora + (s * 24 * this.velocidad) / DURACION);
      this.version++;
    }
    if (v.k >= 1) return;
    v.k = Math.min(1, v.k + s / PASO);
    const k = v.k * v.k * (3 - 2 * v.k), d = this.dia;
    for (const c of DATOS) d[c] = v[c] + (destino[c] - v[c]) * k;
    derivar(d);
    // Hacia el directo, la hora llega por el camino corto alrededor de la esfera
    if (this.directo) this.hora = ciclo(v.hora + (ciclo(this.hora - v.hora + 12) - 12) * k);
    this.version++;
  }

  private copiar(d: DiaSolar) { Object.assign(this.dia, d); }
}
