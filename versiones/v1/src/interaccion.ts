// Puntero sobre prendas y tienda: etiqueta flotante, hotspots accesibles y clics.
import * as THREE from 'three';
import type { Caja } from './logica';
import type { Camara } from './camara';
import type { Expuesta } from './mundo/interior';

export type Objetivo = { tipo: 'prenda'; prenda: Expuesta } | { tipo: 'tienda' };

export const precio = (n: number) =>
  n.toLocaleString('es-ES', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

export function crearInteraccion(
  lienzo: HTMLCanvasElement, camara: Camara, expuestas: Expuesta[], cajas: Caja[],
  elegir: (o: Objetivo) => void,
) {
  const rayo = new THREE.Raycaster(), raton = new THREE.Vector2(), v = new THREE.Vector3();
  const etiqueta = document.querySelector<HTMLElement>('#etiqueta')!;
  const capa = document.querySelector<HTMLElement>('#hotspots')!;

  // Volúmenes de la tienda para el puntero: cuerpo superior, nave y machones de la fachada
  const volumen = (x0: number, x1: number, y0: number, y1: number, z0: number, z1: number) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0));
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.updateMatrixWorld();
    return m;
  };
  const cuerpo = [volumen(-4.2, 4.2, 4, 15.5, -9, 0.5), volumen(-4.2, 4.2, 4, 4.6, -17, 0), volumen(-4.2, -3.9, 0, 4, -17, 0), volumen(-4.2, 4.2, 0, 4, -17, -16.7)];
  const local = volumen(-4.2, 4.2, 0, 4.3, -17, 0.1);          // el local entero, por el lado abierto
  const fachada = [volumen(-4.2, -0.6, 0, 4.3, -0.3, 0.1), volumen(-0.6, 0.75, 0, 4.3, -0.3, 0.1), volumen(3.15, 4.2, 0, 4.3, -0.3, 0.1), volumen(-4.2, 4.2, 2.7, 15, -0.3, 0.6)];
  const suelo = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const muros = cajas.filter((c) => c.opaca).map((c) => new THREE.Box3(new THREE.Vector3(c.x0, 0, c.z0), new THREE.Vector3(c.x1, c.alto, c.z1)));

  /** ¿Se ve este punto desde la cámara, sin un muro delante? */
  const visible = (p: THREE.Vector3) => {
    const o = camara.persp.position, d = v.copy(p).sub(o), l = d.length();
    rayo.ray.set(o, d.divideScalar(l));
    const golpe = new THREE.Vector3();
    return !muros.some((b) => rayo.ray.intersectBox(b, golpe) && golpe.distanceTo(o) < l - 0.25);
  };

  const apuntar = (e: PointerEvent) => {
    raton.set((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2);
    rayo.setFromCamera(raton, camara.activa);
  };

  const buscar = (e: PointerEvent): Objetivo | null => {
    apuntar(e);
    const maqueta = camara.modo === 'diorama';
    const dist = (l: THREE.Object3D[]) => rayo.intersectObjects(l, false)[0]?.distance ?? Infinity;
    const dPrenda = rayo.intersectObjects(expuestas.map((x) => x.zona), false)[0];
    const tapa = maqueta ? dist(cuerpo) : camara.modo === 'calle' ? dist(fachada) : Infinity;
    if (dPrenda && dPrenda.distance < 16 + (maqueta ? 200 : 0)) {
      const prenda = expuestas.find((x) => x.zona === dPrenda.object)!;
      // El escaparate es la excepción: se ve a través de la luna aunque la fachada esté delante
      const trasLuna = prenda.producto.lugar === 'escaparate' && rayo.ray.direction.z < 0 && dist([fachada[1], fachada[3]]) > dPrenda.distance;
      if (dPrenda.distance < tapa || (!maqueta && trasLuna)) if (maqueta || visible(prenda.centro)) return { tipo: 'prenda', prenda };
    }
    if (maqueta ? Math.min(tapa, dist([local])) < Infinity : tapa < Infinity) return { tipo: 'tienda' };
    return null;
  };

  /* ---- Etiqueta ---- */
  const mostrar = (o: Objetivo | null, x: number, y: number) => {
    etiqueta.hidden = !o;
    if (!o) return;
    if (o.tipo === 'prenda') {
      const { nombre, precio: p, estado } = o.prenda.producto;
      etiqueta.innerHTML = '<strong></strong><span></span><span></span>';
      const [a, b, c] = etiqueta.children;
      a.textContent = nombre; b.textContent = precio(p); c.textContent = estado;
    } else {
      etiqueta.innerHTML = '<strong>Cold Culture</strong><span>Fuencarral, 41</span><span>Entrar en la tienda</span>';
    }
    const r = etiqueta.getBoundingClientRect();
    etiqueta.style.translate = `${Math.min(x + 18, innerWidth - r.width - 12)}px ${Math.max(12, y - r.height - 14)}px`;
  };

  lienzo.addEventListener('pointermove', (e) => {
    if (e.buttons || camara.volando || e.pointerType === 'touch') { mostrar(null, 0, 0); return; }
    const o = buscar(e);
    lienzo.style.cursor = o ? 'pointer' : camara.modo === 'diorama' ? 'grab' : 'crosshair';
    mostrar(o, e.clientX, e.clientY);
  });
  lienzo.addEventListener('pointerleave', () => mostrar(null, 0, 0));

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
    /** Clic en el lienzo. Si no toca nada y se está a pie, devuelve el punto del suelo. */
    pulsar(e: PointerEvent) {
      const o = buscar(e);
      mostrar(null, 0, 0);
      if (o) return elegir(o);
      if (camara.modo === 'diorama') return;
      const p = rayo.ray.intersectPlane(suelo, new THREE.Vector3());
      if (p && p.distanceTo(camara.persp.position) < 22) camara.caminarA(p.x, p.z);
    },
    /** Devuelve el foco al hotspot de la prenda cuya ficha se acaba de cerrar. */
    enfocar(prenda: Expuesta) {
      const { b } = puntos.find((p) => p.prenda === prenda)!;
      b.hidden = false;
      b.focus({ preventScroll: true });
    },
    ocultar: () => mostrar(null, 0, 0),
    actualizar(abierta: string | null) {
      const activo = camara.modo !== 'diorama' && !camara.volando;
      for (const { b, prenda } of puntos) {
        let ver = activo && prenda.producto.id !== abierta && prenda.centro.distanceTo(camara.persp.position) < 13;
        if (ver) {
          const p = new THREE.Vector3().copy(prenda.centro).project(camara.persp);
          ver = p.z < 1 && Math.abs(p.x) < 0.97 && Math.abs(p.y) < 0.92 && visible(prenda.centro);
          if (ver) b.style.translate = `${((p.x + 1) / 2) * innerWidth}px ${((1 - p.y) / 2) * innerHeight}px`;
        }
        if (b.hidden === ver) b.hidden = !ver;
      }
    },
  };
}
