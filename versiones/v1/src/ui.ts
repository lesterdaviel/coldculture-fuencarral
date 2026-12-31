// HUD editorial: reloj, control de hora, cambio de vista y ficha de prenda.
import { formatoHora } from './logica';
import type { Modo } from './camara';
import type { Producto } from './mundo/prendas';
import { precio } from './interaccion';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

const tactil = matchMedia('(pointer: coarse)').matches;
const AYUDA: Record<Modo, string> = tactil
  ? {
    diorama: 'Arrastra para girar la maqueta y el día. Pellizca para acercarte. Toca la tienda para entrar.',
    calle: 'Arrastra para mirar. Toca el suelo para andar.',
    tienda: 'Arrastra para mirar. Toca el suelo para andar o una prenda para verla.',
  }
  : {
    diorama: 'Arrastra para girar la maqueta y el día. Rueda para acercarte. Pulsa la tienda para entrar.',
    calle: 'WASD para andar, arrastra para mirar. La puerta de la derecha está abierta.',
    tienda: 'WASD para andar, arrastra para mirar. Pulsa una prenda para verla.',
  };

export function crearUI(ev: { hora(h: number): void; ir(m: Modo): void; cerrada(devolverFoco: boolean): void }) {
  const reloj = $('#reloj'), rango = $<HTMLInputElement>('#hora'), ficha = $('#ficha'), ayuda = $('#ayuda');
  const botones = [...document.querySelectorAll<HTMLButtonElement>('[data-ir]')];

  rango.addEventListener('input', () => ev.hora(+rango.value / 60));
  for (const b of botones) b.addEventListener('click', () => ev.ir(b.dataset.ir as Modo));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });

  function cerrar() {
    if (ficha.inert) return;
    const teniaFoco = ficha.contains(document.activeElement);
    ficha.inert = true;
    ficha.classList.remove('abierta');
    ev.cerrada(teniaFoco);
  }

  return {
    ponerHora(h: number) {
      const t = formatoHora(h);
      reloj.textContent = t;
      rango.value = String(Math.round(h * 60));
      rango.setAttribute('aria-valuetext', t);
      rango.style.setProperty('--p', `${(h / 24) * 100}%`);
    },
    ponerModo(m: Modo) {
      document.body.dataset.modo = m;
      ayuda.textContent = AYUDA[m];
      for (const b of botones) b.setAttribute('aria-pressed', String(b.dataset.ir === m));
    },
    cerrar,
    /** Abre la ficha y devuelve cuánto hay que apartar el encuadre, en píxeles. */
    abrir(p: Producto) {
      ficha.innerHTML = `
        <button type="button" class="cerrar">Cerrar</button>
        <h2 id="ficha-nombre"></h2>
        <p class="precio"></p>
        <p class="estado"></p>
        <p class="texto"></p>
        <a class="comprar" target="_blank" rel="noopener noreferrer">Ver en Cold Culture</a>`;
      $('#ficha-nombre').textContent = p.nombre;
      $('.ficha .precio').textContent = precio(p.precio);
      $('.ficha .estado').textContent = p.estado;
      $('.ficha .estado').dataset.agotado = String(p.estado === 'Agotado');
      $('.ficha .texto').textContent = p.descripcion;
      $<HTMLAnchorElement>('.ficha .comprar').href = p.url;
      const x = $<HTMLButtonElement>('.ficha .cerrar');
      x.addEventListener('click', cerrar);
      ficha.inert = false;
      ficha.classList.add('abierta');
      x.focus({ preventScroll: true });
      const r = ficha.getBoundingClientRect();
      return innerWidth > 760 ? { x: r.width / 2, y: 0 } : { x: 0, y: r.height / 2 };
    },
  };
}
