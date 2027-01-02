// Controlador único de cámara. El avance decide dónde está: todas las entradas mueven `meta` y `progreso` la persigue.
// Tres cámaras en una, con relevo gradual: en la maqueta, órbita alrededor del edificio; en la calle, la que está rodada; dentro de la tienda,
// la mirada del visitante desde el mismo punto del recorrido.
// La hora del día no interviene aquí: son dos estados independientes.
import * as THREE from 'three';
import gsap from 'gsap';
import { apartar, contener, pista, pixelesRueda, seguir, suave, vuelta, type Caja } from './logica';
import type { Expuesta } from './mundo/store';
import { FINAL, HITO, Trayectoria, abertura, campo, encajar, encuadrar, libertadMirada, libertadOrbita, orbitar, type Encuadre, type Hueco } from './trayectoria';

/** Ajustes de tacto. Las distancias son metros a la escala de lo que se ve: ver `Trayectoria.metros`. */
export const AJUSTES = {
  amortiguacion: 10,         // 1/s: cuanto mayor, más pegada va la cámara a la entrada
  velocidadMax: 2.7,         // por segundo; la misma en la calle, en la puerta y ante los altavoces
  ventaja: 2.2,              // lo que la meta puede adelantarse a la cámara: de ahí no pasa la inercia
  rueda: 1 / 120,            // por píxel de rueda
  dedo: 11,                  // por alto de pantalla recorrido con uno o dos dedos
  pellizco: 7,               // separar dos dedos al doble, fuera de la tienda, acerca unos 5
  giro: 4.2,                 // radianes por ancho de pantalla arrastrado alrededor de la maqueta
  pagina: 3,                 // por pulsación de Espacio, Av Pág y Re Pág
  mirada: { mouse: 1.5, touch: 2.6 }, // giro de la mirada respecto a lo que se desplaza la imagen bajo el puntero
  seguimiento: 18,           // 1/s: lo que tarda la mirada en alcanzar al puntero
  tecla: 1.7,                // radianes por segundo con las flechas
  inercia: 0.16,             // segundos de velocidad que se conservan al soltar
  zoom: 1.8,                 // aumento máximo del pellizco
  lupa: 2.8,                 // y con una prenda delante, también con la rueda
};
const { clamp, lerp } = THREE.MathUtils;
const PI = Math.PI, RAD = PI / 180;
const calma = matchMedia('(prefers-reduced-motion: reduce)');
const ALZA = 60 * RAD; // tope de la mirada hacia el techo y el suelo: lo que se levanta la cabeza sin forzarla
/** Reparte la velocidad de un viaje: sale y llega despacio y en medio va a paso constante. */
const crucero = (t: number) => { const a = 0.18, v = 1 / (1 - a); return t < a ? (v * t * t) / (2 * a) : t > 1 - a ? 1 - (v * (1 - t) ** 2) / (2 * a) : v * (t - a / 2); };
const apertura = pista([0, 0.93, 1], [0, 0, 0.5]);

/** Arrastre recogido por `index.html` mientras se cargaba todo. */
export interface Previo { giro: number; baja: PointerEvent | null }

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

  /** Velocidad del avance, en metros por segundo. */
  private paso = { x: 0, v: 0 };
  /** Órbita de la maqueta, en radianes y de -1 a 1: valor pedido y valor suavizado. */
  private orbita = { giro: 0, alza: 0, giroMeta: 0, alzaMeta: 0 };
  /** Orientación con la que se dejó la maqueta: al volver se recupera. */
  private casa = { giro: 0, alza: 0 };
  /** Giro de la prenda elegida, en radianes y sin tope, y altura desde la que se mira (-1..1): valor pedido y valor suavizado. */
  private vista = { x: 0, y: 0, xMeta: 0, yMeta: 0 };
  /** Mirada elegida a mano, en radianes absolutos: los giros del recorrido no la arrastran. */
  private libre = { activa: false, giro: 0, alza: 0, giroMeta: 0, alzaMeta: 0 };
  /** Lo que se aparta de la mirada del recorrido. Al recentrar se deshace por el camino corto. */
  private aparte = { giro: 0, alza: 0 };
  /** Mirada del último fotograma. */
  private rumbo = { giro: 0, alza: 0 };
  private zoom = { k: 1, meta: 1, antes: 1 };
  /** Punto de la prenda que se amplía, en metros desde su centro. */
  private punto = { x: 0, y: 0, xMeta: 0, yMeta: 0 };
  private ultimaLupa = -1e4;
  private teclas = new Set<string>();
  /** Reparte el gesto en curso, una vez por fotograma. */
  private gesto = (_ahora: number) => {};
  private raton = { x: 0, y: 0, xs: 0, ys: 0 };
  private intro = { v: 0 };
  private foco = { k: 0 };
  private desvio = { x: 0, y: 0 };
  private viaje: gsap.core.Tween | null = null;
  /** Sitio de la maqueta en la portada. */
  private hueco: Hueco = { x0: -1, x1: 1, y0: -1, y1: 1 };
  /** Tamaño de la ventana. En cada fotograma se lee de aquí: preguntárselo al navegador le obliga a recalcular la página. */
  w = 1;
  h = 1;

  // Temporales reutilizados: nada se reserva por fotograma
  private pos = new THREE.Vector3();
  private posM = new THREE.Vector3();
  private miraM = new THREE.Vector3();
  private posP = new THREE.Vector3();
  private control = new THREE.Vector3();
  private centroP = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private alzaQ = new THREE.Quaternion();
  private esf = new THREE.Spherical();
  private cajaP = new THREE.Box3();
  private vistaP = new THREE.Vector3();
  private encP: Encuadre = { centro: new THREE.Vector3(), alto: 1, ancho: 1, vista: new THREE.Vector3() };
  private static ARRIBA = new THREE.Vector3(0, 1, 0);
  private static DERECHA = new THREE.Vector3(1, 0, 0);
  private static CASA = new THREE.Vector3(0, 5, -5);

  constructor(
    private lienzo: HTMLElement, private cajas: Caja[],
    /** `pulsar` dice si había algo que pulsar; `usar`, que el visitante ya ha descubierto un gesto. */
    private ev: { pulsar(e: PointerEvent): boolean; cerrar(): void; usar(g: 'mirar' | 'avanzar'): void },
  ) {
    // Medidas fijas: el encuadre final no depende de cómo haya caído la tela
    this.tray = new Trayectoria({ alto: 0.892, ancho: 0.82, vista: new THREE.Vector3(...FINAL.vista), centro: new THREE.Vector3(...FINAL.pos).setY(FINAL.pos[1] - 0.36) });
    this.escuchar();
  }

  /** Lo que se arrastró sobre la imagen de portada antes de que hubiera 3D: la maqueta llega ya girada y el dedo que siga puesto manda desde aquí. */
  heredar({ giro, baja }: Previo) {
    if (giro) this.girar(giro, 0);
    if (baja) this.lienzo.dispatchEvent(new PointerEvent('pointerdown', { pointerId: baja.pointerId, pointerType: baja.pointerType, isPrimary: true, clientX: baja.clientX, clientY: baja.clientY }));
  }

  /** Giro que pide el usuario para la prenda, en radianes. */
  get mando() { return this.vista.x; }
  /** Ya se puede mirar alrededor: se ha cruzado la puerta. */
  get suelta() { return libertadMirada(this.progreso) > 0; }
  /** Se puede dar la vuelta a la maqueta. */
  private get orbitable() { return libertadOrbita(this.progreso) > 0.02; }
  get dentro() { return this.progreso >= HITO.umbral; }
  get quieto() {
    const { libre: l, aparte: a, orbita: o, vista: v, zoom: z } = this, E = 0.001;
    return Math.abs(Math.min(this.meta, this.limite) - this.progreso) < 0.0008 && Math.abs(this.paso.v) < 0.03 && (this.foco.k === 0 || this.foco.k === 1)
      && (l.activa ? Math.abs(l.giroMeta - l.giro) + Math.abs(l.alzaMeta - l.alza) < E : Math.abs(a.giro) + Math.abs(a.alza) < E)
      && Math.abs(o.giroMeta - o.giro) + Math.abs(o.alzaMeta - o.alza) < E && Math.abs(v.xMeta - v.x) + Math.abs(v.yMeta - v.y) < E && Math.abs(z.meta - z.k) < E;
  }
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
    if (this.progreso > 0 || this.orbita.giroMeta) return fin();
    this.intro.v = 1;
    gsap.to(this.intro, { v: 0, duration: 1.5, delay: 0.5, ease: 'power3.out', onComplete: fin }); // primero, el relevo de la imagen de portada
  }

  /** Viaja por la trayectoria completa hasta `p`. */
  ir(p: number) {
    this.ev.cerrar();
    this.viaje?.kill();
    this.viaje = null;
    if (p < 0.1) this.orientar();
    if (this.suelta) this.recentrar(); // un viaje de un destino a otro se ve como está rodado
    // Con movimiento reducido no hay vuelo automático
    if (calma.matches) { this.meta = p; this.progreso = Math.min(p, this.limite); return; }
    const t = { s: this.tray.metros(this.meta) }, s = this.tray.metros(p);
    this.viaje = gsap.to(t, {
      s, duration: clamp(Math.abs(s - t.s) / 2.7, 1, 11), ease: crucero,
      onUpdate: () => { this.meta = this.tray.avance(t.s); }, onComplete: () => { this.meta = p; this.viaje = null; },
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

  /** De frente otra vez: la maqueta, o la mirada a la del recorrido y el zoom a su sitio. */
  recentrar() {
    const a = this.aparte;
    this.zoom.meta = 1;
    if (!this.suelta) this.orbita.giroMeta = this.orbita.alzaMeta = 0;
    if (!this.libre.activa) return;
    this.libre.activa = false;
    a.giro = vuelta(a.giro);
    gsap.to(a, { giro: 0, alza: 0, duration: calma.matches ? 0.01 : 0.6 + Math.hypot(a.giro, a.alza) * 0.3, ease: 'power2.inOut', overwrite: true });
  }
  /** El visitante elige hacia dónde mirar: se parte de lo que está viendo. */
  private mirar() {
    const l = this.libre;
    if (l.activa) return;
    gsap.killTweensOf(this.aparte);
    l.activa = true;
    l.giro = l.giroMeta = this.rumbo.giro;
    l.alza = l.alzaMeta = this.rumbo.alza;
  }

  /** Cualquier gesto absorbe la presentación. */
  private presentado() { if (this.intro.v > 0) gsap.to(this.intro, { v: 0, duration: 0.3, ease: 'power2.out', overwrite: true }); }
  /** El usuario toma el avance: cesan la presentación y cualquier vuelo. */
  private tomar() {
    this.viaje?.kill();
    this.viaje = null;
    this.presentado();
    if (this.prenda) this.ev.cerrar();
  }
  private avanzar(d: number) {
    this.tomar();
    const { ventaja } = AJUSTES, s = this.tray.metros(this.progreso);
    let m = this.tray.metros(this.meta);
    // Cambiar de sentido no espera a que se gaste lo que quedaba por andar
    if ((m - s) * d < 0) { m = s; this.paso.v *= 0.3; }
    this.meta = this.tray.avance(clamp(m + d, s - ventaja, s + ventaja));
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
    // Se descuelga hacia quien la mira, y la cámara se aparta lo mismo
    this.encP.centro.add(e.saca);
    this.encP.vista = this.vistaP.copy(e.vista).add(e.saca);
    Object.assign(this.punto, { x: 0, y: 0, xMeta: 0, yMeta: 0 });
    this.vista.x = this.vista.y = this.vista.xMeta = this.vista.yMeta = 0;
    this.zoom.antes = this.zoom.meta;
    this.zoom.meta = 1;
    gsap.to(this.foco, { k: 1, duration: calma.matches ? 0.01 : 1.1, ease: 'power2.inOut', overwrite: true, onComplete: alLlegar });
  }
  soltar() {
    this.elegida = null;
    this.encuadrar(0, 0);
    this.zoom.meta = this.zoom.antes;
    this.vista.xMeta = this.vista.yMeta = 0;
    gsap.to(this.foco, { k: 0, duration: calma.matches ? 0.01 : 0.9, ease: 'power2.inOut', overwrite: true, onComplete: () => { this.prenda = null; } });
  }
  /** Gira la prenda elegida hasta `giro` (radianes) por el camino corto y amplía el punto que se pide. */
  detallar(giro: number, zoom = 1, x = 0, y = 0) {
    const v = this.vista;
    v.xMeta += vuelta(giro - v.xMeta);
    v.yMeta = 0;
    this.zoom.meta = clamp(zoom, 1, AJUSTES.lupa);
    this.punto.xMeta = x; this.punto.yMeta = y;
  }
  /** Gira la prenda elegida hasta ese ángulo, en radianes. */
  set giro(a: number) { this.vista.xMeta += vuelta(a - this.vista.xMeta); }
  get aumento() { return this.zoom.meta; }
  set aumento(k: number) { this.zoom.meta = clamp(k, 1, this.elegida ? AJUSTES.lupa : AJUSTES.zoom); }
  /** Aparta el encuadre, en píxeles, para que la ficha no tape la prenda. */
  encuadrar(x: number, y: number) {
    gsap.to(this.desvio, { x, y, duration: calma.matches ? 0.01 : 0.7, ease: 'power3.out', overwrite: true });
  }

  /* ---------- Fotograma ---------- */

  actualizar(dt: number) {
    const cam = this.camara, o = this.orbita, v = this.vista, r = this.raton, z = this.zoom, libre = this.libre, a = this.aparte;
    this.gesto(performance.now());
    this.teclear(dt);

    /* Avance: en metros, para que un gesto mueva lo mismo en todas partes */
    const destino = Math.min(this.meta, this.limite), paso = this.paso, s1 = this.tray.metros(destino);
    paso.x = this.tray.metros(this.progreso);
    // Un viaje o el indicador pueden pedir ir lejos: se va más deprisa
    const vmax = AJUSTES.velocidadMax * (this.viaje ? 2 : Math.min(2, 1 + Math.max(0, Math.abs(s1 - paso.x) - AJUSTES.ventaja) / 8));
    if (calma.matches) { paso.v = 0; paso.x += clamp(s1 - paso.x, -vmax * 3 * dt, vmax * 3 * dt); }
    else seguir(paso, s1, AJUSTES.amortiguacion, vmax, dt);
    if (Math.abs(s1 - paso.x) < 5e-4 && Math.abs(paso.v) < 5e-3) { this.progreso = destino; paso.v = 0; } else this.progreso = this.tray.avance(paso.x);
    const p = this.progreso;

    const w = libertadOrbita(p), lm = libertadMirada(p);
    // En la maqueta se puede dar vueltas sin fin; fuera de ella el giro queda en ±180° y se recoge en proporción
    if (w === 1) { const n = Math.round(o.giro / (2 * PI)) * 2 * PI; if (n) { o.giro -= n; o.giroMeta -= n; } }
    else o.giroMeta = clamp(o.giroMeta, -PI, PI);
    if (p < 0.1) { this.casa.giro = o.giroMeta; this.casa.alza = o.alzaMeta; }
    // En la calle y dentro el giro no se ve: se deja ya puesto el de la vuelta
    if (w === 0) { o.giro = o.giroMeta = this.casa.giro; o.alza = o.alzaMeta = this.casa.alza; }
    if (lm === 0 && !this.prenda) z.meta = 1;
    const s = calma.matches ? 60 : 9, sm = calma.matches ? 60 : AJUSTES.seguimiento;
    o.giro = hacia(o.giro, o.giroMeta, s, dt);
    o.alza = hacia(o.alza, o.alzaMeta, s, dt);
    v.x = hacia(v.x, v.xMeta, s, dt);
    v.y = hacia(v.y, v.yMeta, s, dt);
    this.punto.x = hacia(this.punto.x, this.punto.xMeta, s, dt);
    this.punto.y = hacia(this.punto.y, this.punto.yMeta, s, dt);
    r.xs = hacia(r.xs, r.x, 3, dt);
    r.ys = hacia(r.ys, r.y, 3, dt);
    z.k = hacia(z.k, z.meta, 14, dt);

    /* Dónde está */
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
    // Red de seguridad: la trayectoria ya está libre, pero ninguna suma de giros puede meter la cámara en un sólido
    apartar(this.pos, this.cajas, 0.16);

    /* Hacia dónde mira: giro y elevación por separado, sin alabeo posible */
    const d = this.dir.subVectors(this.mira, this.pos);
    const giro0 = Math.atan2(-d.x, -d.z) - r.xs * 2.5 * RAD * (1 - w), alza0 = Math.atan2(d.y, Math.hypot(d.x, d.z)) - r.ys * 1.5 * RAD * (1 - w);
    if (lm === 0) { libre.activa = false; if (a.giro || a.alza) { gsap.killTweensOf(a); a.giro = a.alza = 0; } }
    else if (libre.activa) {
      libre.giro = hacia(libre.giro, libre.giroMeta, sm, dt);
      libre.alza = hacia(libre.alza, libre.alzaMeta, sm, dt);
      // Se sigue sin saltos de vuelta: al salir se deshace por donde vino
      a.giro += vuelta(libre.giro - giro0 - a.giro);
      if (lm === 1) a.giro = vuelta(a.giro);
      a.alza = libre.alza - alza0;
    }
    // Cerca de la puerta la mirada se abre poco a poco al entrar y, al salir, vuelve igual a la del recorrido
    const tope = abertura(lm), da = contener(a.giro, tope), db = contener(a.alza, tope);
    let giro = giro0 + da, alza = alza0 + db;
    this.rumbo.giro = giro; this.rumbo.alza = alza;

    /* Postura de la prenda elegida: curva suave por el centro del pasillo */
    const k = this.foco.k, l = this.lente;
    l.apertura = apertura(p) * (1 - suave(0.1, 0.4, Math.hypot(vuelta(da), db))); // el desenfoque es de la prenda del fondo, no de lo que haya a los lados
    l.foco = this.pos.distanceTo(this.mira);
    if (k > 0 && this.prenda) {
      const e = this.encP, f = campo(37, cam.aspect);
      encuadrar(e, f, cam.aspect, this.posP);
      orbitar(this.posP, e.centro, -r.xs * 2 * RAD, v.y * 0.3, this.esf);
      // Al ampliar se mira el detalle; sin aumento, la prenda entera
      const lupa = suave(1, 1.5, z.k), pt = this.punto;
      d.subVectors(e.centro, this.posP).setY(0).normalize();
      this.control.set(-d.z * pt.x * lupa, pt.y * lupa, d.x * pt.x * lupa);
      this.posP.add(this.control);
      this.centroP.copy(e.centro).add(this.control);
      this.control.addVectors(this.pos, this.posP).multiplyScalar(0.5);
      if (p >= HITO.umbral) this.control.x *= 0.2;
      d.subVectors(this.centroP, this.posP);
      const lejos = d.length();
      giro += vuelta(Math.atan2(-d.x, -d.z) - giro) * k;
      alza = lerp(alza, Math.atan2(d.y, Math.hypot(d.x, d.z)), k);
      this.pos.multiplyScalar((1 - k) * (1 - k)).addScaledVector(this.control, 2 * k * (1 - k)).addScaledVector(this.posP, k * k);
      apartar(this.pos, this.cajas, 0.16);
      fov = lerp(fov, f, k);
      l.apertura = lerp(l.apertura, 0.75, k);
      l.foco = lerp(l.foco, lejos, k);
    }

    this.q.setFromAxisAngle(Recorrido.ARRIBA, giro).multiply(this.alzaQ.setFromAxisAngle(Recorrido.DERECHA, alza));
    cam.position.copy(this.pos);
    cam.quaternion.copy(this.q);
    cam.fov = fov;
    cam.zoom = z.k;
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

  /** Radianes que abarca un píxel en el centro de la imagen. Con el teleobjetivo de la calle, los de un campo de 45°: girarse no puede costar diez gestos. */
  private get pixel() { return (2 * Math.tan((Math.max(45, this.camara.fov) * RAD) / 2)) / this.camara.zoom / this.h; }

  /** Arrastra lo que se ve `dx`, `dy` píxeles: la prenda elegida, la maqueta entera o, dentro de la tienda, el entorno. En la calle, nada. */
  private girar(dx: number, dy: number, k = AJUSTES.mirada.mouse) {
    if (this.prenda) {
      const v = this.vista;
      v.xMeta -= (dx / this.w) * AJUSTES.giro * 1.4;
      v.yMeta = clamp(v.yMeta + (dy / this.h) * 2.2, -1, 1);
    } else if (this.orbitable) {
      // Con menos libertad, el mismo gesto sigue moviendo lo mismo en pantalla
      const o = this.orbita, w = Math.max(libertadOrbita(this.progreso), 0.2);
      o.giroMeta -= ((dx / this.w) * AJUSTES.giro) / w;
      o.alzaMeta = clamp(o.alzaMeta + ((dy / this.h) * 2) / w, -1, 1);
    } else if (this.suelta) {
      const l = this.libre, lm = libertadMirada(this.progreso);
      this.mirar();
      k *= this.pixel;
      l.giroMeta += dx * k;
      l.alzaMeta = clamp(l.alzaMeta + dy * k, -ALZA, ALZA);
      // Con la mirada a medio abrir no se acumula giro que luego se soltaría solo
      if (lm < 1) { const c = l.giro - this.aparte.giro, t = Math.min(PI, abertura(lm)); l.giroMeta = clamp(l.giroMeta, c - t, c + t); }
    }
  }

  /** Teclas mantenidas: avance y giro continuos, al mismo paso con cualquier tasa de refresco. */
  private teclear(dt: number) {
    const t = this.teclas;
    if (!t.size) return;
    const va = +t.has('ArrowUp') - +t.has('ArrowDown'), vg = +t.has('ArrowLeft') - +t.has('ArrowRight');
    if (va) this.avanzar(va * AJUSTES.velocidadMax * dt);
    if (vg) this.girar(vg * dt * (this.prenda || this.orbitable ? this.w * 0.35 : AJUSTES.tecla / AJUSTES.mirada.mouse / this.pixel), 0);
  }

  private escuchar() {
    const L = this.lienzo;
    /** Lo que toca la escena. Fuera, un dedo en vertical se acerca o se aleja, en horizontal da la vuelta a la maqueta, y separar dos la acerca; dentro, uno mira y dos avanzan o pellizcan. El gesto empezado no cambia de oficio al cruzar la puerta. `x0`, `y0`: desde dónde se cuenta su desplazamiento. */
    const dedos: { id: number; x: number; y: number; x0: number; y0: number }[] = [];
    let modo: '' | 'mirar' | 'avanzar' | 'pellizco' | 'acercar' = '', toque = false, umbral = 5, tactil = false;
    let t = 0, movido = 0, vx = 0, vy = 0, sep = 0;
    let ultimo = { t: -1e4, x: 0, y: 0 };
    /** Se cuenta de nuevo desde aquí: poner o quitar un dedo nunca mueve la imagen. */
    const anclar = () => { for (const d of dedos) { d.x0 = d.x; d.y0 = d.y; } modo = ''; vx = vy = 0; };
    const separados = () => Math.hypot(dedos[0].x - dedos[1].x, dedos[0].y - dedos[1].y);

    // Los dos dedos llegan en sucesos distintos: se miran juntos, una vez por fotograma
    this.gesto = (ahora) => {
      const dt = Math.max(4, ahora - t) / 1000, [a, b] = dedos;
      t = ahora;
      if (!a) return;
      const ax = a.x - a.x0, ay = a.y - a.y0, bx = b ? b.x - b.x0 : 0, by = b ? b.y - b.y0 : 0;
      if (!modo) {
        const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by);
        const mira = this.suelta || !!this.prenda;
        if (!b) {
          if (la < umbral) return;
          if (mira || (this.orbitable && (!tactil || Math.abs(ax) > Math.abs(ay)))) modo = 'mirar';
          else if (tactil) modo = 'avanzar';
          else return;
        }
        else {
          // A la par, avanzan; en contra, o con uno quieto, pellizcan
          if (Math.min(la, lb) < 5 && Math.max(la, lb) < 24) return;
          modo = ax * bx + ay * by > 0.3 * la * lb && Math.min(la, lb) >= 5 ? 'avanzar' : mira ? 'pellizco' : 'acercar';
          sep = separados();
        }
        if (modo === 'avanzar' || modo === 'acercar') this.tomar(); else this.presentado();
        if (mira && (modo === 'mirar' || modo === 'avanzar') && !this.prenda) this.ev.usar(modo);
        L.classList.add('arrastrando');
        for (const d of dedos) { d.x0 = d.x; d.y0 = d.y; }
        return;
      }
      if (modo === 'pellizco' || modo === 'acercar') {
        const n = separados();
        if (modo === 'acercar') { if (sep > 0 && n > 0 && n !== sep) this.avanzar(Math.log(n / sep) * AJUSTES.pellizco); }
        else if (sep > 0) this.aumento = (this.zoom.meta * n) / sep;
        sep = n;
        return;
      }
      const dx = b ? (ax + bx) / 2 : ax, dy = b ? (ay + by) / 2 : ay, k = 1 - Math.exp(-28 * dt);
      for (const d of dedos) { d.x0 = d.x; d.y0 = d.y; }
      vx = lerp(vx, dx / dt, k); vy = lerp(vy, dy / dt, k);
      if (!dx && !dy) return;
      movido = ahora;
      if (modo === 'avanzar') { if (dy) this.avanzar((-dy / this.h) * AJUSTES.dedo); }
      else this.girar(dx, dy, AJUSTES.mirada[tactil ? 'touch' : 'mouse']);
    };

    L.addEventListener('pointerdown', (e) => {
      if (e.button || dedos.length === 2) return;
      try { L.setPointerCapture(e.pointerId); } catch { return; } // heredado de la espera, y ya no está
      toque = !dedos.length;
      tactil = e.pointerType === 'touch';
      umbral = tactil ? 8 : 4;
      dedos.push({ id: e.pointerId, x: e.clientX, y: e.clientY, x0: 0, y0: 0 });
      anclar();
    });
    L.addEventListener('pointermove', (e) => {
      // Con una prenda delante el puntero no mece la tienda: al cerrar la ficha se vuelve justo a la misma vista
      if (e.pointerType !== 'touch' && !calma.matches && !this.prenda) { this.raton.x = (e.clientX / this.w) * 2 - 1; this.raton.y = (e.clientY / this.h) * 2 - 1; }
      const d = dedos.find((d) => d.id === e.pointerId);
      if (!d) return;
      d.x = e.clientX; d.y = e.clientY;
      if (toque && Math.hypot(d.x - d.x0, d.y - d.y0) >= umbral) toque = false;
    });
    const soltar = (e: PointerEvent) => {
      const i = dedos.findIndex((d) => d.id === e.pointerId);
      if (i < 0) return;
      const fin = e.type === 'pointerup';
      if (fin) this.gesto(performance.now()); // lo último que se movió también cuenta
      dedos.splice(i, 1);
      // Si se paró antes de soltar, no hay inercia
      if (fin && modo && !calma.matches && t - movido < 60) {
        const k = AJUSTES.inercia;
        if (modo === 'avanzar') this.avanzar((-vy * k / this.h) * AJUSTES.dedo);
        else if (modo === 'mirar') this.girar(vx * k, vy * k, AJUSTES.mirada[tactil ? 'touch' : 'mouse']);
      }
      anclar();
      umbral = 20; // el dedo que queda tras un gesto de dos casi siempre se está yendo también
      if (dedos.length) return;
      L.classList.remove('arrastrando');
      if (!fin || !toque) return;
      toque = false;
      if (this.ev.pulsar(e)) { ultimo.t = -1e4; return; }
      // Dos toques seguidos donde no hay nada: de frente otra vez
      if (e.timeStamp - ultimo.t < 380 && Math.hypot(e.clientX - ultimo.x, e.clientY - ultimo.y) < 32) { this.recentrar(); ultimo.t = -1e4; }
      else ultimo = { t: e.timeStamp, x: e.clientX, y: e.clientY };
    };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) L.addEventListener(n, soltar);
    L.addEventListener('pointerleave', () => { if (!this.prenda) this.raton.x = this.raton.y = 0; });

    addEventListener('wheel', (e) => {
      // Ctrl + rueda es el zoom del navegador; la ficha y la barra de hora tienen la suya
      if (e.ctrlKey || (e.target as Element).closest?.('.ficha, .hud, .coleccion')) return;
      e.preventDefault();
      // Como un zoom: rueda hacia arriba acerca, hacia abajo aleja
      if (!e.deltaY || Math.abs(e.deltaY) < Math.abs(e.deltaX)) return;
      const px = -pixelesRueda(e.deltaY, e.deltaMode, this.h);
      // Con una prenda delante acerca la prenda; quien ya la ve entera y sigue alejando, se marcha
      if (this.elegida && (px > 0 || this.zoom.meta > 1)) { this.aumento = this.zoom.meta * Math.exp(px / 500); this.ultimaLupa = e.timeStamp; return; }
      if (this.elegida && e.timeStamp - this.ultimaLupa < 400) { this.ultimaLupa = e.timeStamp; return; } // la cola del mismo gesto no la cierra
      this.avanzar(px * AJUSTES.rueda);
    }, { passive: false });

    const { pagina } = AJUSTES, continuas = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);
    // Con una ficha abierta, o cerrándose por esta misma tecla, se vuelve a la vista que había
    const frente = () => { if (!this.foco.k) this.recentrar(); };
    const accion: Record<string, (e: KeyboardEvent) => void> = {
      PageDown: () => this.avanzar(pagina), PageUp: () => this.avanzar(-pagina), Space: (e) => this.avanzar(e.shiftKey ? -pagina : pagina),
      Home: () => this.ir(0), End: () => this.ir(1), KeyR: frente, Escape: frente,
    };
    addEventListener('keydown', (e) => {
      const foco = e.target as Element;
      if (e.ctrlKey || e.metaKey || e.altKey || foco.closest?.('input, .ficha, .coleccion, .medicion')) return;
      if (e.code === 'Space' && foco.closest?.('button, a')) return;
      if (continuas.has(e.code)) { this.teclas.add(e.code); this.presentado(); } else if (accion[e.code]) accion[e.code](e); else return;
      e.preventDefault();
    });
    addEventListener('keyup', (e) => this.teclas.delete(e.code));
    // Con la ventana en segundo plano no llega el final de la pulsación
    addEventListener('blur', () => this.teclas.clear());
  }
}
