// Puntero sobre prendas y tienda: etiqueta flotante, hotspots accesibles y clics.
import * as THREE from 'three';
import type { Caja } from './logica';
import { suave } from './logica';
import type { Recorrido } from './recorrido';
import type { Expuesta } from './mundo/store';
import { rotular } from './ui';

export type Objetivo = { tipo: 'prenda'; prenda: Expuesta } | { tipo: 'tienda'; acceso: boolean };

export const precio = (n: number) =>
  n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

export function crearInteraccion(
  lienzo: HTMLCanvasElement, rec: Recorrido, expuestas: Expuesta[], cajas: Caja[],
  elegir: (o: Objetivo) => void, resaltar: (acceso: boolean) => void,
) {
  const rayo = new THREE.Raycaster(), raton = new THREE.Vector2(), v = new THREE.Vector3(), p = new THREE.Vector3(), corte = new THREE.Vector3();
  const etiqueta = document.querySelector<HTMLElement>('#etiqueta')!;
  const cursor = document.querySelector<HTMLElement>('#cursor')!;
  const capa = document.querySelector<HTMLElement>('#hotspots')!;

  // La casa entera como blanco para el puntero: cuerpo alto y local
  const volumen = (y0: number, y1: number, z0: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(8.4, y1 - y0, -z0));
    m.position.set(0, (y0 + y1) / 2, z0 / 2);
    m.updateMatrixWorld();
    return m;
  };
  const casa = [volumen(4.3, 15.5, -9), volumen(0, 4.6, -17)];
  const muros = cajas.filter((c) => c.opaca).map((c) => new THREE.Box3(new THREE.Vector3(c.x0, c.y0 ?? 0, c.z0), new THREE.Vector3(c.x1, c.alto, c.z1)));

  /** ¿Se ve este punto desde la cámara, sin un muro delante? */
  const visible = (p: THREE.Vector3) => {
    const o = rec.camara.position, d = v.copy(p).sub(o), l = d.length();
    rayo.ray.set(o, d.divideScalar(l));
    return !muros.some((b) => rayo.ray.intersectBox(b, corte) && corte.distanceTo(o) < l - 0.25);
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

  /* ---- Cursor sobre la casa: gira o entra ---- */
  let acceso = false;
  const apuntado = (gesto: 'gira' | 'entra' | null, x = 0, y = 0, activo = false) => {
    if (acceso !== (gesto === 'entra')) resaltar(acceso = !acceso);
    cursor.hidden = !gesto;
    if (!gesto) return;
    cursor.dataset.gesto = gesto;
    cursor.classList.toggle('activo', activo);
    rotular(cursor.lastElementChild!, gesto === 'entra' ? 'Entrar' : 'Arrastra');
    cursor.style.translate = `${x}px ${y}px`;
  };

  /* ---- Etiqueta ---- */
  const mostrar = (o: Objetivo & { tipo: 'prenda' } | null, x: number, y: number) => {
    etiqueta.hidden = !o;
    if (!o) return;
    const { nombre, precio: p, estado } = o.prenda.producto;
    etiqueta.innerHTML = '<strong></strong><span></span><span></span>';
    const [a, b, c] = etiqueta.children;
    a.textContent = nombre; b.textContent = precio(p); c.textContent = estado;
    const r = etiqueta.getBoundingClientRect();
    etiqueta.style.translate = `${Math.min(x + 18, innerWidth - r.width - 12)}px ${Math.max(12, y - r.height - 14)}px`;
  };

  const senalar = (e: PointerEvent) => {
    const raton = e.pointerType !== 'touch' && !rec.volando;
    const o = raton && !e.buttons ? buscar(e) : null, girando = raton && e.buttons === 1 && rec.progreso < 0.4;
    if (o?.tipo === 'tienda') apuntado(o.acceso ? 'entra' : 'gira', e.clientX, e.clientY);
    else apuntado(girando ? 'gira' : null, e.clientX, e.clientY, true);
    lienzo.style.cursor = !cursor.hidden ? 'none' : o ? 'pointer' : '';
    mostrar(o?.tipo === 'prenda' ? o : null, e.clientX, e.clientY);
  };
  // También al soltar: el arrastre termina y vuelve a mandar lo que haya debajo
  for (const ev of ['pointermove', 'pointerup'] as const) lienzo.addEventListener(ev, senalar);
  lienzo.addEventListener('pointerleave', () => { mostrar(null, 0, 0); apuntado(null); });

  /* ---- Hotspots: botones reales, alcanzables con teclado ---- */
  const puntos = expuestas.map((prenda) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hotspot';
    b.hidden = true;
    b.setAttribute('aria-label', `${prenda.producto.nombre}, ${precio(prenda.producto.precio)}, ${prenda.producto.estado}`);
    const ver = () => { const r = b.getBoundingClientRect(); mostrar({ tipo: 'prenda', prenda }, r.right, r.top + 12); };
    b.addEventListener('pointerenter', ver);
    b.addEventListener('focus', () => { if (b.matches(':focus-visible')) ver(); });
    for (const ev of ['pointerleave', 'blur']) b.addEventListener(ev, () => mostrar(null, 0, 0));
    b.addEventListener('click', () => { mostrar(null, 0, 0); elegir({ tipo: 'prenda', prenda }); });
    capa.append(b);
    return { b, prenda };
  });

  return {
    pulsar(e: PointerEvent) {
      if (rec.volando || rec.prenda) return;
      const o = buscar(e);
      mostrar(null, 0, 0);
      apuntado(null);
      if (o) elegir(o);
    },
    /** Devuelve el foco al hotspot de la prenda cuya ficha se acaba de cerrar. */
    enfocar(prenda: Expuesta) {
      const { b } = puntos.find((p) => p.prenda === prenda)!;
      b.hidden = false;
      b.focus({ preventScroll: true });
    },
    ocultar: () => mostrar(null, 0, 0),
    actualizar() {
      // La cámara puede moverse sin que lo haga el ratón: fuera de la fachada no hay nada que girar ni a donde entrar
      if (!cursor.hidden && (rec.volando || rec.progreso >= 0.55)) { apuntado(null); lienzo.style.cursor = ''; }
      for (const { b, prenda } of puntos) {
        const k = rec.prenda || rec.volando ? 0 : alcance(prenda);
        let ver = k > 0.02;
        if (ver) {
          p.copy(prenda.centro).project(rec.camara);
          ver = p.z < 1 && Math.abs(p.x) < 0.97 && Math.abs(p.y) < 0.92;
          b.style.translate = `${((p.x + 1) / 2) * innerWidth}px ${((1 - p.y) / 2) * innerHeight}px`;
          b.style.opacity = k.toFixed(2);
        }
        if (b.hidden === ver) b.hidden = !ver;
      }
    },
  };
}
