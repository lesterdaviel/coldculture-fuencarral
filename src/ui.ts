// HUD editorial: reloj, control de hora, avance del recorrido y ficha de prenda.
import { formatoHora, momento, suave } from './logica';
import { VELOCIDADES, type Reloj } from './reloj';
import type { DiaSolar } from './solar';
import { HITO } from './trayectoria';
import type { Producto } from './mundo/prendas';
import { precio } from './interaccion';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

const dedo = matchMedia('(pointer: coarse)').matches;
const AYUDA = { girar: 'Arrastra y gira', entrar: dedo ? 'Desliza y entra' : 'Rueda arriba y entra', explorar: 'Mira alrededor', prenda: 'Elige una prenda' };

/** Cambia un texto dentro de su máscara: el nuevo nodo entra desde abajo (animación «subir»). */
export function rotular(caja: Element, texto: string) {
  if (caja.textContent === texto) return;
  const b = document.createElement('b');
  b.textContent = texto;
  caja.replaceChildren(...(texto ? [b] : []));
}

export function crearUI(tiempo: Reloj, ev: { ir(p: number): void; fijar(p: number): void; cerrada(devolverFoco: boolean): void }) {
  const reloj = $('#reloj'), rango = $<HTMLInputElement>('#hora'), ficha = $('#ficha'), ayuda = $('#ayuda');
  const avance = $<HTMLInputElement>('#avance'), volver = $('#volver'), fondo = $('.fondo');
  const marcha = $('#marcha'), ritmo = $('#ritmo'), directo = $('#directo'), fase = $('#momento'), caja = $('.caja');
  const [arriba, abajo] = caja.children as unknown as HTMLElement[];
  const cifras = Array.from({ length: 5 }, () => reloj.appendChild(document.createElement('span')));
  const botones = [...document.querySelectorAll<HTMLButtonElement>('[data-ir]')];
  let progreso = 0, girada = false, ocaso = 0;

  /** Botones según el estado del reloj. */
  const refrescar = () => {
    const { activo, directo: vivo, velocidad } = tiempo;
    marcha.setAttribute('aria-pressed', String(activo));
    marcha.setAttribute('aria-label', activo ? 'Pausar el día' : 'Reproducir el día');
    ritmo.textContent = `×${String(velocidad).replace('.', ',')}`;
    ritmo.setAttribute('aria-label', `Velocidad ${ritmo.textContent}`);
    ritmo.toggleAttribute('disabled', vivo); // la hora real no se acelera
    directo.setAttribute('aria-pressed', String(vivo));
    rango.step = activo && !tiempo.sujeto ? 'any' : '5'; // en marcha la aguja se desliza; a mano va de cinco en cinco minutos
  };
  marcha.addEventListener('click', () => {
    const activo = !tiempo.activo;
    tiempo.sincronizar(false);
    tiempo.activo = activo;
    refrescar();
  });
  ritmo.addEventListener('click', () => {
    tiempo.velocidad = VELOCIDADES[(VELOCIDADES.indexOf(tiempo.velocidad as 1) + 1) % VELOCIDADES.length];
    refrescar();
  });
  directo.addEventListener('click', () => { tiempo.sincronizar(!tiempo.directo); refrescar(); });
  // Mientras se arrastra, el día espera; al soltar sigue desde ahí si estaba en marcha
  const sujetar = (si: boolean) => () => { tiempo.sujeto = si; refrescar(); };
  rango.addEventListener('pointerdown', sujetar(true));
  for (const fin of ['pointerup', 'pointercancel', 'change', 'blur']) rango.addEventListener(fin, sujetar(false));
  rango.addEventListener('input', () => { const h = +rango.value / 60; tiempo.fijar(h); refrescar(); });
  refrescar();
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
    rotular(ayuda, texto);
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
    refrescar,
    ponerHora(h: number, d: DiaSolar) {
      const t = formatoHora(h);
      cifras.forEach((c, i) => { if (c.textContent !== t[i]) c.textContent = t[i]; });
      rotular(fase, momento(h, d));
      // Trazo grueso de la regla: las horas de sol de esa fecha
      if (d.ocaso !== ocaso) {
        ocaso = d.ocaso;
        rango.style.setProperty('--alba', `${(d.alba / 24) * 100}%`);
        rango.style.setProperty('--ocaso', `${(ocaso / 24) * 100}%`);
      }
      rango.value = String(h * 60);
      rango.setAttribute('aria-valuetext', t);
    },
    /** La tipografía, más lejos que la maqueta, se mueve al revés que el puntero. */
    paralaje(x: number, y: number) {
      caja.style.transform = `translate3d(${(-x * 16).toFixed(1)}px, ${(-y * 9).toFixed(1)}px, 0)`;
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
      document.body.dataset.zona = p < 0.09 ? 'maqueta' : p < HITO.umbral ? 'fachada' : 'tienda';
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
