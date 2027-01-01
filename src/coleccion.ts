// La colección en una lista: recorridos temáticos, acceso directo a cada prenda y, sin WebGL, la única vista de los productos.
import productos from './data/products.json';
import recorridos from './data/recorridos.json';
import type { Producto } from './mundo/prendas';

const todos = productos as Producto[];
export const producto = (id: string | null) => todos.find((p) => p.id === id);
export const precio = (p: Producto) => p.precio.toLocaleString('es-ES', { style: 'currency', currency: p.moneda, maximumFractionDigits: 0 });
export const fecha = (p: Producto) => new Date(`${p.verificado}T12:00:00Z`).toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' });
/** Enlace que abre la web ante una prenda. Conserva lo demás de la dirección. */
export function enlace(id: string | null) {
  const u = new URL(location.href);
  if (id) u.searchParams.set('prenda', id); else u.searchParams.delete('prenda');
  return u.href;
}

const crear = <K extends keyof HTMLElementTagNameMap>(t: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...hijos: (Node | string)[]) => {
  const o = Object.assign(document.createElement(t), props);
  o.append(...hijos);
  return o;
};

/** `ver`: lleva a la cámara ante esas prendas, en orden. Sin él, la lista enlaza directamente a la tienda oficial. */
export function crearColeccion(ver?: (ids: string[]) => void) {
  const caja = crear('dialog', { className: 'coleccion' });
  caja.setAttribute('aria-labelledby', 'coleccion-titulo');
  const ir = (ids: string[]) => { caja.close(); ver!(ids); };
  const lista = crear('ul', { className: 'prendas' }, ...todos.map((p) => {
    const datos = crear('span', {}, `${p.categoria}, ${precio(p)}. ${p.estado}`);
    if (ver) return crear('li', {}, crear('button', { type: 'button', onclick: () => ir([p.id]) }, crear('strong', {}, p.nombre), datos));
    return crear('li', {}, crear('a', { href: p.url, target: '_blank', rel: 'noopener noreferrer' }, crear('strong', {}, p.nombre), datos), crear('p', {}, p.descripcion));
  }));
  if (ver) caja.append(crear('button', { type: 'button', className: 'cerrar', onclick: () => caja.close() }, 'Cerrar'));
  caja.append(crear('h2', { id: 'coleccion-titulo' }, 'Colección'));
  if (ver) caja.append(crear('ul', { className: 'temas' }, ...recorridos.map((r) =>
    crear('li', {}, crear('button', { type: 'button', onclick: () => ir(r.prendas) }, crear('strong', {}, r.nombre), crear('span', {}, r.texto))))));
  caja.append(lista, crear('p', { className: 'nota' }, `Precios y existencias consultados el ${fecha(todos[0])} en la tienda oficial; pueden haber cambiado. Proyecto conceptual independiente de LSTR LAB: no es la web oficial de Cold Culture.`));
  // Un toque fuera también la cierra
  if (ver) caja.addEventListener('click', (e) => { if (e.target === caja) caja.close(); });
  document.body.append(caja);
  return caja;
}
