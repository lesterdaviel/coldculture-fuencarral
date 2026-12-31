// HUD editorial: reloj, control de hora, avance del recorrido y ficha de prenda.
import { formatoHora, suave } from './logica';
import { HITO } from './trayectoria';
import type { Producto } from './mundo/prendas';
import { precio } from './interaccion';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

const AYUDA = { girar: 'Arrastra para girar', entrar: 'Desplázate para entrar', explorar: 'Explora la tienda', prenda: 'Selecciona una prenda' };

export function crearUI(ev: { hora(h: number): void; ir(p: number): void; fijar(p: number): void; cerrada(devolverFoco: boolean): void }) {
  const reloj = $('#reloj'), rango = $<HTMLInputElement>('#hora'), ficha = $('#ficha'), ayuda = $('#ayuda');
  const avance = $<HTMLInputElement>('#avance'), volver = $('#volver'), fondo = $('.fondo');
  const [arriba, abajo] = fondo.children as unknown as HTMLElement[];
  const botones = [...document.querySelectorAll<HTMLButtonElement>('[data-ir]')];
  let progreso = 0, girada = false;

  rango.addEventListener('input', () => ev.hora(+rango.value / 60));
  avance.addEventListener('input', () => ev.fijar(+avance.value / 1000));
  for (const b of botones) b.addEventListener('click', () => ev.ir(HITO[b.dataset.ir as 'maqueta' | 'tienda']));
  volver.addEventListener('click', () => ev.ir(HITO.fachada));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });

  // Primero se enseña a girar; al hacerlo, o a los pocos segundos, a entrar
  const yaGirada = () => { girada = true; orientar(); };
  $('#escena').addEventListener('pointerup', yaGirada, { once: true });
  setTimeout(yaGirada, 6000);

  function orientar() {
    const p = progreso;
    const texto = !ficha.inert ? '' : p < 0.1 ? (girada ? AYUDA.entrar : AYUDA.girar) : p < 0.4 ? '' : p < 0.58 ? AYUDA.entrar : p < 0.66 ? '' : p < 0.8 ? AYUDA.explorar : AYUDA.prenda;
    if (ayuda.textContent !== texto) ayuda.textContent = texto;
  }

  function cerrar() {
    if (ficha.inert) return;
    const teniaFoco = ficha.contains(document.activeElement);
    ficha.inert = true;
    ficha.classList.remove('abierta');
    orientar();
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
    ponerProgreso(p: number) {
      progreso = p;
      avance.value = String(Math.round(p * 1000));
      avance.setAttribute('aria-valuetext', `${Math.round(p * 100)} %`);
      avance.style.setProperty('--p', `${p * 100}%`);
      // Las dos líneas se separan en sentidos opuestos y se van antes de llegar a la puerta
      const k = suave(0.08, 0.4, p), a = 1 - suave(0.17, 0.37, p);
      arriba.style.transform = `translate3d(${-k * 26}vw, ${-k * 6}vh, 0)`;
      abajo.style.transform = `translate3d(${k * 26}vw, ${k * 6}vh, 0)`;
      fondo.style.opacity = a.toFixed(3);
      fondo.style.visibility = a > 0 ? 'visible' : 'hidden';
      document.body.dataset.zona = p < 0.22 ? 'maqueta' : p < HITO.umbral ? 'fachada' : 'tienda';
      volver.hidden = p < HITO.umbral;
      for (const b of botones) b.setAttribute('aria-pressed', String((b.dataset.ir === 'tienda') === p >= HITO.umbral));
      orientar();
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
      orientar();
      x.focus({ preventScroll: true });
      const r = ficha.getBoundingClientRect();
      return innerWidth > 760 ? { x: r.width / 2, y: 0 } : { x: 0, y: r.height / 2 };
    },
  };
}
