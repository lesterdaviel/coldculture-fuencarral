// Cámaras y desplazamiento: maqueta ortográfica, paseo a pie y vuelos cinematográficos entre ambas.
import * as THREE from 'three';
import gsap from 'gsap';
import { anguloMaqueta, moverConColision, suave, type Caja } from './logica';

export type Modo = 'diorama' | 'calle' | 'tienda';
export interface Destino { modo: Modo; pos?: THREE.Vector3; mira?: THREE.Vector3; alLlegar?: () => void }

const OJOS = 1.7;
const CENTRO = new THREE.Vector3(0, 3.2, -5);
const ELEVACION = THREE.MathUtils.degToRad(31);
const FOV_VUELO = 45;
const FOV_PLANO = 2.2; // con un campo tan cerrado la perspectiva es indistinguible de la ortográfica
const LIMITES = { x: 20, z0: -16.4, z1: 8.6 };

const calma = matchMedia('(prefers-reduced-motion: reduce)');
const dur = (s: number) => (calma.matches ? 0.01 : s);

export class Camara {
  readonly orto = new THREE.OrthographicCamera();
  readonly persp = new THREE.PerspectiveCamera(60, 1, 0.08, 160);
  activa: THREE.Camera = this.orto;
  modo: Modo = 'diorama';
  volando = false;
  hora = 0;
  /** Desplazamiento del encuadre en píxeles para que la ficha no tape la prenda. */
  readonly desvio = { x: 0, y: 0 };

  private angulo = anguloMaqueta(19.5);
  private zoom = 1;
  private zoomMeta = 1;
  private yaw = 0;
  private pitch = 0;
  private vel = new THREE.Vector2();
  private teclas = new Set<string>();
  private meta: { x: number; z: number; t: number } | null = null;
  private pendiente: Destino | null = null;
  private w = 1;
  private h = 1;

  constructor(
    private lienzo: HTMLElement,
    private cajas: Caja[],
    private ev: {
      girar(dh: number): void;
      pulsar(e: PointerEvent): void;
      cambioModo(m: Modo): void;
      /** La cámara ya está baja delante de la fachada (true) o va a levantar el vuelo (false). */
      pieDeCalle(si: boolean): void;
    },
  ) {
    this.escuchar();
  }

  /* ---------- Encuadre ---------- */

  redimensionar(w: number, h: number) {
    this.w = w; this.h = h;
    this.proyectar();
  }

  /** Altura en metros que abarca la vista de maqueta. */
  private get marco() { return Math.max(29, 27 / (this.w / this.h)) / this.zoom; }
  private get fovPaseo() { return this.w < this.h ? 74 : 58; }

  private proyectar() {
    const a = this.w / this.h, m = this.marco / 2;
    Object.assign(this.orto, { left: -m * a, right: m * a, top: m, bottom: -m, near: 0.1, far: 140 });
    this.orto.updateProjectionMatrix();
    this.persp.aspect = a;
    if (this.desvio.x || this.desvio.y) this.persp.setViewOffset(this.w, this.h, this.desvio.x, this.desvio.y, this.w, this.h);
    else this.persp.clearViewOffset();
    this.persp.updateProjectionMatrix();
  }

  private direccion(ang: number) {
    const c = Math.cos(ELEVACION);
    return new THREE.Vector3(Math.sin(ang) * c, Math.sin(ELEVACION), Math.cos(ang) * c);
  }

  /** Distancia a la que una perspectiva de `fov` grados encuadra lo mismo que la maqueta. */
  private distancia(fov: number) { return this.marco / 2 / Math.tan(THREE.MathUtils.degToRad(fov / 2)); }

  /** "Dolly zoom": k = 0 es la vista ortográfica y k = 1 la perspectiva desde la que arranca el vuelo. */
  private despliegue(k: number) {
    const rad = THREE.MathUtils.degToRad;
    const tan = THREE.MathUtils.lerp(Math.tan(rad(FOV_PLANO / 2)), Math.tan(rad(FOV_VUELO / 2)), k);
    const fov = THREE.MathUtils.radToDeg(Math.atan(tan)) * 2;
    const d = this.distancia(fov);
    this.persp.fov = fov;
    this.persp.near = Math.max(0.08, d - 45);
    this.persp.far = d + 140;
    this.persp.position.copy(CENTRO).addScaledVector(this.direccion(this.angulo), d);
    this.persp.lookAt(CENTRO);
    this.proyectar();
  }

  /* ---------- Vuelos ---------- */

  async volar(d: Destino): Promise<void> {
    if (this.volando) { this.pendiente = d; return; }
    const enMaqueta = this.activa === this.orto;
    if (enMaqueta && d.modo === 'diorama') return;
    this.volando = true;
    this.meta = null;
    this.vel.set(0, 0);
    this.teclas.clear();
    this.modo = d.modo;
    // Al volver a la maqueta, el HUD conserva su fondo hasta que la cámara llega
    if (d.modo !== 'diorama') this.ev.cambioModo(d.modo);

    if (enMaqueta) {
      const k = { v: 0 };
      this.despliegue(0);
      this.activa = this.persp;
      await gsap.to(k, { v: 1, duration: dur(1), ease: 'power2.inOut', onUpdate: () => this.despliegue(k.v) });
      this.persp.near = 0.08;
    } else if (d.modo === 'diorama') {
      this.ev.pieDeCalle(false);
      await gsap.to(this.desvio, { x: 0, y: 0, duration: dur(0.4), onUpdate: () => this.proyectar() });
    }

    const pos = d.pos?.clone() ?? new THREE.Vector3();
    const fin = new THREE.Quaternion();
    if (d.modo === 'diorama') {
      this.angulo = anguloMaqueta(this.hora);
      pos.copy(CENTRO).addScaledVector(this.direccion(this.angulo), this.distancia(FOV_VUELO));
      fin.setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, CENTRO, this.persp.up));
    } else {
      fin.setFromRotationMatrix(new THREE.Matrix4().lookAt(pos, d.mira!, this.persp.up));
    }
    await this.recorrer(this.ruta(pos, enMaqueta, d.modo === 'diorama'), fin, enMaqueta, d.modo === 'diorama');

    if (d.modo === 'diorama') {
      const k = { v: 1 };
      await gsap.to(k, { v: 0, duration: dur(0.9), ease: 'power2.inOut', onUpdate: () => this.despliegue(k.v) });
      this.activa = this.orto;
      this.colocarMaqueta();
      this.ev.cambioModo('diorama');
    } else {
      this.ev.pieDeCalle(true);
      this.orientar();
    }
    this.volando = false;
    if (this.pendiente) {
      const p = this.pendiente;
      this.pendiente = null;
      return this.volar(p);
    }
    d.alLlegar?.();
  }

  /** Puntos de paso: espiral alrededor del edificio y entrada por el arco derecho. */
  private ruta(fin: THREE.Vector3, baja: boolean, sube: boolean) {
    const ini = this.persp.position.clone();
    const puntos = [ini];
    const espiral = (alto: THREE.Vector3) => {
      const a0 = Math.atan2(alto.x, alto.z - CENTRO.z), a1 = 0.05;
      const r0 = Math.hypot(alto.x, alto.z - CENTRO.z), r1 = 12.3;
      const n = Math.max(2, Math.ceil(Math.abs(a0 - a1) / 0.55));
      return Array.from({ length: n }, (_, i) => {
        const e = (i + 1) / n, a = a0 + (a1 - a0) * e, r = r0 + (r1 - r0) * e;
        return new THREE.Vector3(Math.sin(a) * r, alto.y + (4 - alto.y) * e ** 1.6, CENTRO.z + Math.cos(a) * r);
      });
    };
    const puerta = [new THREE.Vector3(1.95, 1.8, 2), new THREE.Vector3(1.95, OJOS, -0.9)];
    const dentro = (p: THREE.Vector3) => p.z < -0.45;
    if (baja) puntos.push(...espiral(ini));
    if (!dentro(ini) && dentro(fin)) puntos.push(...puerta);
    if (dentro(ini) && !dentro(fin)) puntos.push(...puerta.reverse());
    if (sube) puntos.push(...espiral(fin).reverse());
    puntos.push(fin);
    // Una curva Catmull-Rom centrípeta degenera con puntos repetidos
    return puntos.filter((p, i) => !i || p.distanceTo(puntos[i - 1]) > 0.15);
  }

  private async recorrer(puntos: THREE.Vector3[], fin: THREE.Quaternion, baja: boolean, sube: boolean) {
    const cam = this.persp;
    const q0 = cam.quaternion.clone(), qc = new THREE.Quaternion();
    const m = new THREE.Matrix4(), foco = new THREE.Vector3();
    const fov0 = cam.fov, fov1 = sube ? FOV_VUELO : this.fovPaseo;
    const curva = puntos.length > 1 ? new THREE.CatmullRomCurve3(puntos, false, 'centripetal') : null;
    const k = { v: 0 };
    let avisado = !baja;
    await gsap.to(k, {
      v: 1, ease: 'power2.inOut',
      duration: dur(curva ? THREE.MathUtils.clamp(curva.getLength() * 0.13, 1.3, 5.6) : 0.7),
      onUpdate: () => {
        const t = k.v;
        curva?.getPointAt(t, cam.position);
        if (baja || sube) {
          // Mira al edificio mientras lo rodea y gira hacia el encuadre final al acercarse
          foco.set(0, THREE.MathUtils.lerp(CENTRO.y, 1.8, baja ? t : 1 - t), CENTRO.z);
          qc.setFromRotationMatrix(m.lookAt(cam.position, foco, cam.up));
          if (sube) qc.slerpQuaternions(q0, qc, suave(0.25, 0.7, t));
          cam.quaternion.slerpQuaternions(qc, fin, baja ? suave(0.5, 0.82, t) : suave(0.8, 1, t));
        } else cam.quaternion.slerpQuaternions(q0, fin, suave(0, 1, t));
        cam.fov = THREE.MathUtils.lerp(fov0, fov1, t);
        this.proyectar();
        if (!avisado && cam.position.y < 7) { avisado = true; this.ev.pieDeCalle(true); }
      },
    });
    cam.quaternion.copy(fin);
  }

  /** Aparta el encuadre de la zona que ocupa la ficha. */
  encuadrar(x: number, y: number) {
    gsap.to(this.desvio, { x, y, duration: dur(0.7), ease: 'power3.out', onUpdate: () => this.proyectar() });
  }

  private orientar() {
    const e = new THREE.Euler().setFromQuaternion(this.persp.quaternion, 'YXZ');
    this.yaw = e.y; this.pitch = e.x;
  }

  /* ---------- Bucle ---------- */

  private colocarMaqueta() {
    this.orto.position.copy(CENTRO).addScaledVector(this.direccion(this.angulo), 60);
    this.orto.lookAt(CENTRO);
  }

  actualizar(dt: number) {
    if (this.volando) return;
    if (this.modo === 'diorama') {
      const s = 1 - Math.exp(-dt * 7);
      this.angulo += (anguloMaqueta(this.hora) - this.angulo) * s;
      if (Math.abs(this.zoomMeta - this.zoom) > 1e-3) {
        this.zoom += (this.zoomMeta - this.zoom) * s;
        this.proyectar();
      }
      this.colocarMaqueta();
      return;
    }
    this.andar(dt);
  }

  private andar(dt: number) {
    const t = this.teclas, p = this.persp.position;
    let x = +(t.has('KeyD') || t.has('ArrowRight')) - +(t.has('KeyA') || t.has('ArrowLeft'));
    let z = +(t.has('KeyS') || t.has('ArrowDown')) - +(t.has('KeyW') || t.has('ArrowUp'));
    const sen = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    if (x || z) {
      this.meta = null;
      [x, z] = [x * cos + z * sen, -x * sen + z * cos];
    } else if (this.meta) {
      x = this.meta.x - p.x; z = this.meta.z - p.z;
      this.meta.t -= dt;
      if (Math.hypot(x, z) < 0.12 || this.meta.t < 0) { this.meta = null; x = z = 0; }
    }
    const l = Math.hypot(x, z) || 1;
    const v = t.has('ShiftLeft') || t.has('ShiftRight') ? 4.6 : 2.5;
    const s = 1 - Math.exp(-dt * 10);
    this.vel.x += ((x / l) * v - this.vel.x) * s;
    this.vel.y += ((z / l) * v - this.vel.y) * s;
    const r = moverConColision(p.x, p.z, this.vel.x * dt, this.vel.y * dt, this.cajas);
    p.x = THREE.MathUtils.clamp(r.x, -LIMITES.x, LIMITES.x);
    p.z = THREE.MathUtils.clamp(r.z, LIMITES.z0, LIMITES.z1);
    // Recupera la altura de los ojos tras mirar una prenda de cerca
    if (this.vel.lengthSq() > 0.05) p.y += (OJOS - p.y) * s * 0.4;
    this.persp.rotation.set(this.pitch, this.yaw, 0, 'YXZ');

    const m: Modo = p.z < -0.2 ? 'tienda' : 'calle';
    if (m !== this.modo) { this.modo = m; this.ev.cambioModo(m); }
  }

  /** Compensa el salto de 24:00 a 00:00 para que la maqueta no gire de vuelta. */
  vuelta(v: number) { this.angulo -= v * Math.PI * 2; }

  /** Camina hasta un punto del suelo (clic o toque), respetando las colisiones. */
  caminarA(x: number, z: number) {
    this.meta = { x, z, t: Math.hypot(x - this.persp.position.x, z - this.persp.position.z) / 2.5 + 0.8 };
  }

  /* ---------- Entrada ---------- */

  private escuchar() {
    const punteros = new Map<number, PointerEvent>();
    let recorrido = 0, pinza = 0;
    const separacion = () => {
      const [a, b] = [...punteros.values()];
      return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    };
    const acercar = (f: number) => { this.zoomMeta = THREE.MathUtils.clamp(this.zoomMeta * f, 0.8, 4.5); };

    this.lienzo.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      this.lienzo.setPointerCapture(e.pointerId);
      punteros.set(e.pointerId, e);
      recorrido = punteros.size > 1 ? 99 : 0;
      if (punteros.size === 2) pinza = separacion();
    });
    this.lienzo.addEventListener('pointermove', (e) => {
      const previo = punteros.get(e.pointerId);
      if (!previo) return;
      const dx = e.clientX - previo.clientX, dy = e.clientY - previo.clientY;
      punteros.set(e.pointerId, e);
      recorrido += Math.abs(dx) + Math.abs(dy);
      if (this.volando || recorrido < 6) return;
      if (this.modo === 'diorama') {
        if (punteros.size === 2) { const s = separacion(); acercar(s / pinza); pinza = s; }
        else this.ev.girar((dx / this.w) * 14);
      } else {
        this.yaw += dx * 0.0042;
        this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0036, -1.1, 1.1);
      }
    });
    const soltar = (e: PointerEvent) => {
      if (!punteros.delete(e.pointerId)) return;
      if (e.type === 'pointerup' && recorrido < 6 && !this.volando) this.ev.pulsar(e);
    };
    this.lienzo.addEventListener('pointerup', soltar);
    this.lienzo.addEventListener('pointercancel', soltar);
    this.lienzo.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.modo === 'diorama') acercar(Math.exp(-e.deltaY * 0.0012));
    }, { passive: false });

    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || this.modo === 'diorama' || this.volando) return;
      const flecha = e.code.startsWith('Arrow');
      if (flecha && e.target instanceof HTMLInputElement) return; // las flechas mueven el control de hora
      if (/^(Key[WASD]|Shift(Left|Right))$/.test(e.code) || flecha) {
        this.teclas.add(e.code);
        if (flecha) e.preventDefault();
      }
    });
    addEventListener('keyup', (e) => this.teclas.delete(e.code));
    addEventListener('blur', () => this.teclas.clear());
  }
}
