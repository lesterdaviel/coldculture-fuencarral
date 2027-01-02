// Puntero sobre prendas y tienda: etiqueta flotante, hotspots accesibles y clics.
import * as THREE from 'three';
import { precio } from './coleccion';
import { MEDIDAS, suave, type Caja } from './logica';
import type { Recorrido } from './recorrido';
import type { Expuesta } from './mundo/store';

export type Objetivo = { tipo: 'prenda'; prenda: Expuesta } | { tipo: 'tienda'; acceso: boolean };

export function crearInteraccion(
  lienzo: HTMLCanvasElement, rec: Recorrido, cajas: Caja[],
  elegir: (o: Objetivo) => void, resaltar: (acceso: boolean) => void,
) {
  const rayo = new THREE.Raycaster(), raton = new THREE.Vector2(), v = new THREE.Vector3(), p = new THREE.Vector3(), corte = new THREE.Vector3();
  const etiqueta = document.querySelector<HTMLElement>('#etiqueta')!;
  const capa = document.querySelector<HTMLElement>('#hotspots')!;

  // La casa entera como blanco para el puntero: cuerpo alto y local
  const volumen = (y0: number, y1: number, z0: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(8.4, y1 - y0, -z0));
    m.position.set(0, (y0 + y1) / 2, z0 / 2);
    m.updateMatrixWorld();
    return m;
  };
  const casa = [volumen(4.3, MEDIDAS.cornisa + 1.9, -9), volumen(0, 4.6, -17)];
  let muros: THREE.Box3[] = [], expuestas: Expuesta[] = [], puntos: { b: HTMLButtonElement; prenda: Expuesta }[] = [];

  /** ¿Se ve este punto desde la cámara, sin un muro delante? */
  const visible = (p: THREE.Vector3, margen = 0.25) => {
    const o = rec.camara.position, d = v.copy(p).sub(o), l = d.length();
    rayo.ray.set(o, d.divideScalar(l));
    return !muros.some((b) => rayo.ray.intersectBox(b, corte) && corte.distanceTo(o) < l - margen);
  };

  const apuntar = (e: PointerEvent) => {
    raton.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    rayo.setFromCamera(raton, rec.camara);
  };

  /** Cada prenda se elige desde su lado: el escaparate desde la calle y el resto desde dentro, de cerca y sin nada delante. */
  const alcance = (x: Expuesta) => {
    const calle = x.producto.lugar === 'escaparate', p = rec.progreso;
    if (calle ? p < 0.42 || p > 0.57 : p < 0.64) return 0;
    const d = x.centro.distanceTo(rec.camara.position), k = 1 - suave(calle ? 8 : 5, calle ? 11 : 6.8, d);
    return k > 0 && visible(x.centro) ? k : 0;
  };

  const buscar = (e: PointerEvent): Objetivo | null => {
    apuntar(e);
    const golpe = rayo.intersectObjects(expuestas.map((x) => x.zona), false)[0];
    const prenda = golpe && expuestas.find((x) => x.zona === golpe.object)!;
    if (prenda && alcance(prenda) > 0.3) return { tipo: 'prenda', prenda };
    const muro = rec.progreso < 0.55 && rayo.intersectObjects(casa, false)[0];
    // La tienda es la planta baja entera: el frente y la sección abierta del costado
    return muro ? { tipo: 'tienda', acceso: muro.point.y < 4.4 } : null;
  };

  /* ---- La entrada responde al puntero con su propia luz ---- */
  let acceso = false;
  const apuntado = (entra: boolean) => { if (acceso !== entra) resaltar(acceso = entra); };

  /** Puntero suelto sobre la escena, para que la ropa lo note. */
  const suelto = new THREE.Vector2();
  let roza = false;
  addEventListener('pointermove', (e) => {
    roza = e.pointerType !== 'touch' && !e.buttons && e.target === lienzo;
    suelto.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
  });

  /* ---- Etiqueta ---- */
  /** `centrada`: el nombre va encima del punto, para el foco; con el puntero, a su derecha. */
  const mostrar = (o: Objetivo & { tipo: 'prenda' } | null, x: number, y: number, centrada = false) => {
    etiqueta.hidden = !o;
    if (!o) return;
    const { nombre, estado } = o.prenda.producto;
    etiqueta.innerHTML = '<strong></strong><span></span><span></span>';
    const [a, b, c] = etiqueta.children;
    a.textContent = nombre; b.textContent = precio(o.prenda.producto); c.textContent = estado;
    const r = etiqueta.getBoundingClientRect();
    etiqueta.style.translate = `${Math.max(12, Math.min(centrada ? x - r.width / 2 : x + 18, innerWidth - r.width - 12))}px ${Math.max(12, y - r.height - 14)}px`;
  };

  const senalar = (e: PointerEvent) => {
    const raton = e.pointerType !== 'touch' && !rec.volando && !rec.elegida; // recién elegida, su nombre ya lo dice la ficha
    const o = raton && !e.buttons ? buscar(e) : null;
    apuntado(o?.tipo === 'tienda' && o.acceso);
    lienzo.style.cursor = acceso || o?.tipo === 'prenda' ? 'pointer' : ''; // sobre el resto, la mano de girar donde se pueda
    mostrar(o?.tipo === 'prenda' ? o : null, e.clientX, e.clientY);
  };
  // También al soltar: el arrastre termina y vuelve a mandar lo que haya debajo
  for (const ev of ['pointermove', 'pointerup'] as const) lienzo.addEventListener(ev, senalar);
  lienzo.addEventListener('pointerleave', () => { mostrar(null, 0, 0); apuntado(false); });

  /* ---- Hotspots: botones reales sobre cada prenda, para el teclado y el lector de pantalla. El puntero los atraviesa: así un giro puede empezar sobre la ropa ---- */
  const punto = (prenda: Expuesta) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hotspot';
    b.hidden = true;
    b.setAttribute('aria-label', `${prenda.producto.nombre}, ${precio(prenda.producto)}, ${prenda.producto.estado}`);
    const ver = () => { const r = b.getBoundingClientRect(); mostrar({ tipo: 'prenda', prenda }, r.x + r.width / 2, r.top, true); };
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) ver(); });
    b.addEventListener('blur', () => mostrar(null, 0, 0));
    b.addEventListener('click', () => { mostrar(null, 0, 0); elegir({ tipo: 'prenda', prenda }); });
    capa.append(b);
    return { b, prenda };
  };

  /* ---- Cada botón ocupa en pantalla lo que su prenda: quien explora con el dedo y un lector la encuentra entera ---- */
  const MARGEN = 8, MIN = 44;
  const ajustar = (b: HTMLButtonElement, { caja: { min, max } }: Expuesta) => {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i++) {
      p.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z).project(rec.camara);
      const x = ((p.x + 1) / 2) * rec.w, y = ((1 - p.y) / 2) * rec.h;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    // Sin salirse de la pantalla: la marca del foco vive en la esquina
    x0 = Math.max(MARGEN, x0); y0 = Math.max(MARGEN, y0);
    const w = Math.max(MIN, Math.min(rec.w - MARGEN, x1) - x0), h = Math.max(MIN, Math.min(rec.h - MARGEN, y1) - y0);
    b.style.cssText = `translate:${x0.toFixed(1)}px ${y0.toFixed(1)}px;width:${w.toFixed(1)}px;height:${h.toFixed(1)}px`;
  };
  /** Lo último que se colocó: con la misma vista no hay nada que recalcular. */
  const vista = new THREE.Matrix4(), lente = new THREE.Matrix4();
  let estado = '', activo: Element | null = null;

  return {
    /** La tienda ya está: sus prendas se pueden señalar y elegir. */
    colocar(lista: Expuesta[]) {
      expuestas = lista;
      puntos = lista.map(punto);
      estado = '';
      muros = cajas.filter((c) => c.opaca).map((c) => new THREE.Box3(new THREE.Vector3(c.x0, c.y0 ?? 0, c.z0), new THREE.Vector3(c.x1, c.alto, c.z1)));
    },
    /** Igual para la ropa de los percheros, que cuelga metida en el volumen de su pared. */
    alcanza: (p: THREE.Vector3) => visible(p, 0.6),
    get suelto() { return roza && !rec.volando ? suelto : null; },
    /** Devuelve si había algo debajo. */
    pulsar(e: PointerEvent) {
      if (rec.volando || rec.prenda) return true;
      const o = buscar(e);
      mostrar(null, 0, 0);
      apuntado(false);
      if (o) elegir(o);
      return !!o;
    },
    /** Devuelve el foco al hotspot de la prenda cuya ficha se acaba de cerrar. */
    enfocar(prenda: Expuesta) {
      const { b } = puntos.find((p) => p.prenda === prenda)!;
      b.hidden = false;
      activo = null; // recién descubierto: se vuelve a colocar aunque la vista sea la misma
      b.focus({ preventScroll: true });
    },
    ocultar: () => mostrar(null, 0, 0),
    actualizar() {
      // La cámara puede moverse sin que lo haga el ratón: fuera de la fachada no hay a donde entrar
      if (acceso && (rec.volando || rec.progreso >= 0.55)) { apuntado(false); lienzo.style.cursor = ''; }
      const cam = rec.camara, ahora = `${!!rec.prenda}${rec.volando}${rec.w}x${rec.h}`;
      if (ahora === estado && activo === document.activeElement && vista.equals(cam.matrixWorldInverse) && lente.equals(cam.projectionMatrix)) return;
      estado = ahora; activo = document.activeElement; vista.copy(cam.matrixWorldInverse); lente.copy(cam.projectionMatrix);
      for (const { b, prenda } of puntos) {
        const foco = b === document.activeElement;
        if (foco && rec.prenda) continue; // acaba de recibirlo y la cámara aún vuelve
        const k = rec.prenda || rec.volando ? 0 : alcance(prenda);
        let ver = k > 0.02;
        if (ver) {
          p.copy(prenda.centro).project(rec.camara);
          ver = p.z < 1 && Math.abs(p.x) < 0.97 && Math.abs(p.y) < 0.92;
          if (ver) ajustar(b, prenda);
        }
        // El foco no se pierde con el botón: pasa al mando que lleva a todas las prendas
        if (foco && !ver) document.querySelector<HTMLElement>('#coleccion')!.focus({ preventScroll: true });
        if (b.hidden === ver) b.hidden = !ver;
      }
    },
  };
}
