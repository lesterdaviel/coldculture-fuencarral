// Controlador único de cámara. Todas las entradas mueven `meta`; `progreso` la persigue y de él sale cada fotograma.
// La hora del día no interviene aquí: son dos estados independientes.
import * as THREE from 'three';
import gsap from 'gsap';
import { apartar, pista, pixelesRueda, suave, type Caja } from './logica';
import type { Expuesta } from './mundo/store';
import { FINAL, HITO, Trayectoria, campo, encajar, encuadrar, libertadMirada, libertadOrbita, libertadPrenda, orbitar, type Encuadre, type Hueco } from './trayectoria';

/** Ajustes de tacto del recorrido. */
export const AJUSTES = {
  amortiguacion: 5.5,        // 1/s: cuanto mayor, más pegada va la cámara a la entrada
  /** Avance máximo por segundo en cada punto: ni el gesto más brusco cruza la puerta corriendo. */
  velocidadMax: pista([0, 0.4, 0.52, 0.59, 0.63, 0.68, 0.745, 0.79, 1], [0.16, 0.16, 0.085, 0.085, 0.036, 0.02, 0.04, 0.095, 0.1]), // despacio al girar hacia los altavoces
  ventaja: 0.09,             // lo que la meta puede adelantarse a la cámara con rueda o dedo
  rueda: 1 / 4600,           // avance por píxel de rueda
  dedo: 0.3,                 // avance por alto de pantalla recorrido con el dedo
  tecla: 0.035,
  giro: 4.2,                 // radianes por ancho de pantalla arrastrado
  inercia: 0.22,             // segundos de velocidad que se conservan al soltar
};
const { clamp, lerp } = THREE.MathUtils;
const PI = Math.PI, RAD = PI / 180;
const calma = matchMedia('(prefers-reduced-motion: reduce)');
const apertura = pista([0, 0.93, 1], [0, 0, 0.5]);

/** Mezcla con amortiguación exponencial, igual a cualquier tasa de refresco. */
const hacia = (a: number, b: number, lambda: number, dt: number) => a + (b - a) * (1 - Math.exp(-lambda * dt));

export class Recorrido {
  readonly camara = new THREE.PerspectiveCamera(14, 1, 1, 400);
  readonly mira = new THREE.Vector3();
  readonly lente = { foco: 5, apertura: 0 };
  readonly tray: Trayectoria;
  progreso = 0;
  meta = 0;
  /** Hasta dónde se puede llegar: mientras la tienda se construye, la cámara espera en los balcones y sigue sola en cuanto está. */
  limite = 0.34;
  prenda: Expuesta | null = null;
  /** La que se está inspeccionando: deja de serlo al cerrar la ficha, sin esperar a que vuelva la cámara. */
  elegida: Expuesta | null = null;

  // Órbita exterior (radianes y -1..1) y mirada interior (-1..1): valor pedido y valor suavizado
  private orbita = { giro: 0, alza: 0, giroMeta: 0, alzaMeta: 0 };
  /** Orientación con la que se dejó la maqueta: al volver se recupera. */
  private casa = { giro: 0, alza: 0 };
  private vista = { x: 0, y: 0, xMeta: 0, yMeta: 0 };
  private raton = { x: 0, y: 0, xs: 0, ys: 0 };
  private intro = { v: 0 };
  private foco = { k: 0 };
  private desvio = { x: 0, y: 0 };
  private viaje: gsap.core.Tween | null = null;
  /** Sitio de la maqueta en la portada. */
  private hueco: Hueco = { x0: -1, x1: 1, y0: -1, y1: 1 };
  private w = 1;
  private h = 1;

  // Temporales reutilizados: nada se reserva por fotograma
  private pos = new THREE.Vector3();
  private posM = new THREE.Vector3();
  private miraM = new THREE.Vector3();
  private posP = new THREE.Vector3();
  private control = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private giroQ = new THREE.Quaternion();
  private m = new THREE.Matrix4();
  private esf = new THREE.Spherical();
  private cajaP = new THREE.Box3();
  private encP: Encuadre = { centro: new THREE.Vector3(), alto: 1, ancho: 1, vista: new THREE.Vector3() };
  private static ARRIBA = new THREE.Vector3(0, 1, 0);
  private static DERECHA = new THREE.Vector3(1, 0, 0);
  private static CASA = new THREE.Vector3(0, 5, -5);

  constructor(
    private lienzo: HTMLElement, private cajas: Caja[],
    private ev: { pulsar(e: PointerEvent): void; cerrar(): void },
  ) {
    // Medidas fijas: el encuadre final no depende de cómo haya caído la tela
    this.tray = new Trayectoria({ alto: 0.892, ancho: 0.82, vista: new THREE.Vector3(...FINAL.vista), centro: new THREE.Vector3(...FINAL.pos).setY(FINAL.pos[1] - 0.36) });
    this.escuchar();
  }

  /** Giro que pide el usuario al arrastrar, de -1 a 1. */
  get mando() { return this.vista.x; }
  get dentro() { return this.progreso >= HITO.umbral; }
  get quieto() { return Math.abs(Math.min(this.meta, this.limite) - this.progreso) < 0.0015 && (this.foco.k === 0 || this.foco.k === 1); }
  /** Un vuelo automático está en marcha: no se puede señalar nada. */
  get volando() { return !!this.viaje || (this.foco.k > 0 && this.foco.k < 1); }

  redimensionar(w: number, h: number, hueco: Hueco) {
    this.w = w; this.h = h; this.hueco = hueco;
    this.camara.aspect = w / h;
    this.tray.medir(w / h);
  }

  /** Entrada de 1,5 s; cualquier gesto la absorbe al momento. */
  presentar(fin: () => void) {
    if (calma.matches) return; // quien pide menos movimiento arranca el día a mano
    if (this.progreso > 0) return fin();
    this.intro.v = 1;
    gsap.to(this.intro, { v: 0, duration: 1.5, delay: 0.5, ease: 'power3.out', onComplete: fin }); // primero, el relevo de la imagen de portada
  }

  /** Viaja por la trayectoria completa hasta `p`. */
  ir(p: number) {
    this.ev.cerrar();
    this.viaje?.kill();
    this.viaje = null;
    if (p < 0.1) this.orientar();
    // Con movimiento reducido no hay vuelo automático
    if (calma.matches) { this.meta = p; this.progreso = Math.min(p, this.limite); return; }
    this.viaje = gsap.to(this, {
      meta: p, duration: clamp(Math.abs(p - this.meta) * 11, 1, 9), ease: 'sine.inOut', onComplete: () => { this.viaje = null; },
    });
  }
  /** Arrastre del indicador: la meta salta, la cámara recorre todo el camino. */
  fijar(p: number) { this.tomar(); this.meta = clamp(p, 0, 1); }

  /** Vuelve a la orientación que tenía la maqueta. Si ya se está en ella, la pone de frente. */
  private orientar() {
    const c = this.casa;
    if (this.progreso < 0.1) c.giro = c.alza = 0;
    this.orbita.giroMeta = c.giro; this.orbita.alzaMeta = c.alza;
  }

  /** El usuario toma el mando: cesan la presentación y cualquier vuelo. */
  private tomar() {
    this.viaje?.kill();
    this.viaje = null;
    if (this.intro.v > 0) gsap.to(this.intro, { v: 0, duration: 0.3, ease: 'power2.out', overwrite: true });
    if (this.prenda) this.ev.cerrar();
  }
  private avanzar(d: number) {
    this.tomar();
    const { ventaja } = AJUSTES;
    this.meta = clamp(clamp(this.meta + d, this.progreso - ventaja, this.progreso + ventaja), 0, 1);
  }

  /* ---------- Prendas ---------- */

  private medidas(e: Expuesta) {
    const t = this.cajaP.copy(e.caja).getSize(this.posP);
    return { alto: t.y, ancho: Math.max(t.x, t.z), vista: e.vista };
  }

  /** Se acerca a una prenda sin tocar el avance; al soltarla, la cámara vuelve a donde estaba. */
  elegir(e: Expuesta, alLlegar: () => void) {
    this.tomar();
    this.meta = this.progreso;
    this.prenda = this.elegida = e;
    Object.assign(this.encP, this.medidas(e));
    this.cajaP.getCenter(this.encP.centro);
    this.vista.xMeta = this.vista.yMeta = 0;
    gsap.to(this.foco, { k: 1, duration: calma.matches ? 0.01 : 1.1, ease: 'power2.inOut', overwrite: true, onComplete: alLlegar });
  }
  soltar() {
    this.elegida = null;
    this.encuadrar(0, 0);
    this.vista.xMeta = this.vista.yMeta = 0;
    gsap.to(this.foco, { k: 0, duration: calma.matches ? 0.01 : 0.9, ease: 'power2.inOut', overwrite: true, onComplete: () => { this.prenda = null; } });
  }
  /** Aparta el encuadre, en píxeles, para que la ficha no tape la prenda. */
  encuadrar(x: number, y: number) {
    gsap.to(this.desvio, { x, y, duration: calma.matches ? 0.01 : 0.7, ease: 'power3.out', overwrite: true });
  }

  /* ---------- Fotograma ---------- */

  actualizar(dt: number) {
    const cam = this.camara, o = this.orbita, v = this.vista, r = this.raton;
    const antes = this.progreso;
    const destino = Math.min(this.meta, this.limite),
      // Si la cámara está detrás del edificio, avanza más despacio mientras lo rodea
      tope = (AJUSTES.velocidadMax(antes) * dt) / (1 + (libertadOrbita(antes) > 0 ? Math.abs(o.giro) * 0.5 : 0));
    if (calma.matches) this.progreso = clamp(destino, antes - tope * 3, antes + tope * 3);
    else this.progreso += clamp(hacia(antes, destino, AJUSTES.amortiguacion, dt) - antes, -tope, tope);
    if (Math.abs(destino - this.progreso) < 1e-5) this.progreso = destino;
    const p = this.progreso;

    const w = libertadOrbita(p);
    // En la maqueta se puede dar vueltas sin fin; fuera de ella el giro queda en ±180° y se recoge en proporción
    if (w === 1) { const n = Math.round(o.giro / (2 * PI)) * 2 * PI; if (n) { o.giro -= n; o.giroMeta -= n; } }
    else o.giroMeta = clamp(o.giroMeta, -PI, PI);
    if (p < 0.1) { this.casa.giro = o.giroMeta; this.casa.alza = o.alzaMeta; }
    // Dentro el giro no se ve: se deja ya puesto el de la vuelta
    if (w === 0) { o.giro = o.giroMeta = this.casa.giro; o.alza = o.alzaMeta = this.casa.alza; }
    const s = calma.matches ? 60 : 9;
    o.giro = hacia(o.giro, o.giroMeta, s, dt);
    o.alza = hacia(o.alza, o.alzaMeta, s, dt);
    // Al avanzar, la mirada vuelve sola al encuadre
    if (!this.prenda) { const k = Math.exp(-Math.abs(p - antes) * 22); v.xMeta *= k; v.yMeta *= k; }
    v.x = hacia(v.x, v.xMeta, s, dt);
    v.y = hacia(v.y, v.yMeta, s, dt);
    r.xs = hacia(r.xs, r.x, 3, dt);
    r.ys = hacia(r.ys, r.y, 3, dt);

    /* Postura del recorrido */
    let fov = this.tray.muestra(p, this.pos, this.mira);
    if (w > 0) {
      const i = this.intro.v;
      orbitar(this.pos, this.mira, o.giro * w - r.xs * 0.035 * w - i * 0.62, clamp(o.alza * w + r.ys * 0.05 * w, -1, 1), this.esf);
      // En la portada manda el hueco, se gire como se gire; al avanzar se funde con la trayectoria
      const e = 1 - suave(0, 0.2, p);
      if (e > 0) {
        // La presentación empieza algo más lejos: la misma silueta en un hueco menor, como la imagen de portada (`.cartel`)
        const { x0, x1, y0, y1 } = this.hueco, m = i * 0.16 / (1 + i * 0.16) / 2, mx = (x1 - x0) * m, my = (y1 - y0) * m;
        encajar(this.posM.copy(this.pos), this.miraM.copy(this.mira), fov, cam.aspect, { x0: x0 + mx, x1: x1 - mx, y0: y0 + my, y1: y1 - my });
        this.pos.lerp(this.posM, e); this.mira.lerp(this.miraM, e);
      }
    }
    const lp = libertadPrenda(p), lm = libertadMirada(p);
    if (lp > 0) orbitar(this.pos, this.mira, (v.x * 22 - r.xs * 2) * RAD * lp, v.y * 0.3 * lp, this.esf);
    this.q.setFromRotationMatrix(this.m.lookAt(this.pos, this.mira, Recorrido.ARRIBA));
    if (lm > 0) {
      this.q.premultiply(this.giroQ.setFromAxisAngle(Recorrido.ARRIBA, (v.x * 35 - r.xs * 2.5) * RAD * lm));
      this.q.multiply(this.giroQ.setFromAxisAngle(Recorrido.DERECHA, (v.y * 16 - r.ys * 1.5) * RAD * lm));
    }

    /* Postura de la prenda elegida: curva suave por el centro del pasillo y giro por slerp */
    const k = this.foco.k, l = this.lente;
    l.apertura = apertura(p);
    l.foco = this.pos.distanceTo(this.mira);
    if (k > 0 && this.prenda) {
      const e = this.encP, f = campo(37, cam.aspect);
      encuadrar(e, f, cam.aspect, this.posP);
      orbitar(this.posP, e.centro, (v.x * 25 - r.xs * 2) * RAD, v.y * 0.3, this.esf);
      this.control.addVectors(this.pos, this.posP).multiplyScalar(0.5);
      if (p >= HITO.umbral) this.control.x *= 0.2;
      this.giroQ.setFromRotationMatrix(this.m.lookAt(this.posP, e.centro, Recorrido.ARRIBA));
      const a = (1 - k) * (1 - k), b = 2 * k * (1 - k), c = k * k, d = this.posP.distanceTo(e.centro);
      this.pos.multiplyScalar(a).addScaledVector(this.control, b).addScaledVector(this.posP, c);
      this.q.slerp(this.giroQ, k);
      fov = lerp(fov, f, k);
      l.apertura = lerp(l.apertura, 0.75, k);
      l.foco = lerp(l.foco, d, k);
    }

    // Red de seguridad: la trayectoria ya está libre, pero ninguna suma de giros puede meter la cámara en un sólido
    apartar(this.pos, this.cajas, 0.16);
    cam.position.copy(this.pos);
    cam.quaternion.copy(this.q);
    cam.fov = fov;
    // El plano cercano acompaña a la distancia: precisión de profundidad de lejos y nada recortado al cruzar la puerta
    const dc = this.pos.distanceTo(Recorrido.CASA);
    cam.near = Math.max(0.05, (dc - 19) * 0.9);
    cam.far = dc + 60; // el suelo del estudio llega más lejos que la maqueta
    if (this.desvio.x || this.desvio.y) cam.setViewOffset(this.w, this.h, this.desvio.x, this.desvio.y, this.w, this.h);
    else if (cam.view?.enabled) cam.clearViewOffset();
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  /* ---------- Entrada ---------- */

  private girar(dx: number, dy: number) {
    const w = libertadOrbita(this.progreso), a = dx / this.w, b = dy / this.h;
    if (this.prenda || w < 0.02) {
      const v = this.vista;
      v.xMeta = clamp(v.xMeta + (this.prenda || this.progreso > 0.94 ? -a : a) * 2.6, -1, 1);
      v.yMeta = clamp(v.yMeta + b * 2.2, -1, 1);
    } else {
      // Con menos libertad, el mismo gesto sigue moviendo lo mismo en pantalla
      this.orbita.giroMeta -= (a * AJUSTES.giro) / Math.max(w, 0.2);
      this.orbita.alzaMeta = clamp(this.orbita.alzaMeta + (b * 2) / Math.max(w, 0.2), -1, 1);
    }
  }

  private escuchar() {
    let id = -1, x = 0, y = 0, t = 0, recorrido = 0, eje: '' | 'x' | 'y' = '', vx = 0, vy = 0;
    const L = this.lienzo;
    L.addEventListener('pointerdown', (e) => {
      if (e.button || id !== -1) { recorrido = 99; return; }
      L.setPointerCapture(e.pointerId);
      [id, x, y, t, recorrido, eje, vx, vy] = [e.pointerId, e.clientX, e.clientY, e.timeStamp, 0, '', 0, 0];
    });
    L.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'touch' && !calma.matches) { this.raton.x = (e.clientX / this.w) * 2 - 1; this.raton.y = (e.clientY / this.h) * 2 - 1; }
      if (e.pointerId !== id) return;
      const dx = e.clientX - x, dy = e.clientY - y, dt = Math.max(1, e.timeStamp - t) / 1000;
      if (recorrido < 7) {
        recorrido = Math.max(recorrido, Math.hypot(dx, dy));
        if (recorrido < 7) return;
        // El dedo elige eje al empezar: vertical avanza, horizontal gira
        eje = e.pointerType === 'touch' && !this.prenda ? (Math.abs(dy) > Math.abs(dx) ? 'y' : 'x') : '';
        if (!this.prenda) this.tomar();
        L.classList.add('arrastrando');
      }
      [x, y, t] = [e.clientX, e.clientY, e.timeStamp];
      vx = lerp(vx, dx / dt, 0.35); vy = lerp(vy, dy / dt, 0.35);
      if (eje === 'y') this.avanzar((-dy / this.h) * AJUSTES.dedo);
      else this.girar(dx, eje === 'x' ? 0 : dy);
    });
    const soltar = (e: PointerEvent) => {
      if (e.pointerId !== id) return;
      id = -1;
      L.classList.remove('arrastrando');
      if (recorrido < 7) { if (e.type === 'pointerup') this.ev.pulsar(e); return; }
      if (e.timeStamp - t > 90 || calma.matches) return; // se paró antes de soltar: sin inercia
      if (eje === 'y') this.avanzar((-vy / this.h) * AJUSTES.dedo * AJUSTES.inercia);
      else this.girar(vx * AJUSTES.inercia, eje === 'x' ? 0 : vy * AJUSTES.inercia);
    };
    L.addEventListener('pointerup', soltar);
    L.addEventListener('pointercancel', soltar);
    L.addEventListener('pointerleave', () => { this.raton.x = this.raton.y = 0; });

    addEventListener('wheel', (e) => {
      // Ctrl + rueda es el zoom del navegador; la ficha y la barra de hora tienen la suya
      if (e.ctrlKey || (e.target as Element).closest?.('.ficha, .hud')) return;
      e.preventDefault();
      // Como un zoom: rueda hacia arriba acerca, hacia abajo aleja
      if (Math.abs(e.deltaY) >= Math.abs(e.deltaX)) this.avanzar(-pixelesRueda(e.deltaY, e.deltaMode, this.h) * AJUSTES.rueda);
    }, { passive: false });

    addEventListener('keydown', (e) => {
      const foco = e.target as Element;
      if (e.ctrlKey || e.metaKey || e.altKey || foco.closest?.('input, .ficha')) return;
      if (e.code === 'Space' && foco.closest?.('button, a')) return;
      const { tecla } = AJUSTES;
      const accion: Record<string, () => void> = {
        ArrowDown: () => this.avanzar(tecla), ArrowUp: () => this.avanzar(-tecla),
        PageDown: () => this.avanzar(tecla * 2.4), PageUp: () => this.avanzar(-tecla * 2.4), Space: () => this.avanzar(e.shiftKey ? -tecla * 2.4 : tecla * 2.4),
        ArrowLeft: () => this.girar(this.w * 0.05, 0), ArrowRight: () => this.girar(-this.w * 0.05, 0),
        Home: () => this.ir(0), End: () => this.ir(1),
      };
      if (!accion[e.code]) return;
      e.preventDefault();
      accion[e.code]();
    });
  }
}
