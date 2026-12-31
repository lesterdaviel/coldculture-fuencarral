// HUD editorial: reloj, control de hora, avance del recorrido y ficha de prenda.
import { formatoHora, horaArco, momento, posArco, suave } from './logica';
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
  const avance = $<HTMLInputElement>('#avance'), volver = $('#volver'), portada = $('.portada'), hueco = $('.hueco'), ventana = $('.ventanal');
  const marcha = $('#marcha'), ritmo = $('#ritmo'), directo = $('#directo');
  const arco = $('.arco'), curva = $('.curva'), astro = document.querySelector<SVGElement>('.astro')!, sombra = document.querySelector('#sombra')!;
  const calma = matchMedia('(prefers-reduced-motion: reduce)');
  const botones = [...document.querySelectorAll<HTMLButtonElement>('.modos [data-ir]')];
  let progreso = 0, girada = false, sitio = -1, aviso = 0;
  /** Llevado a mano al extremo derecho: las 06:00 del día siguiente, no las de hoy. */
  let final = false;

  /** Botones según el estado del reloj. */
  const refrescar = () => {
    const { activo, directo: vivo, velocidad } = tiempo;
    marcha.setAttribute('aria-pressed', String(activo));
    marcha.setAttribute('aria-label', activo ? 'Pausar el día' : 'Reproducir el día');
    ritmo.textContent = `×${String(velocidad).replace('.', ',')}`;
    ritmo.setAttribute('aria-label', `Velocidad ${ritmo.textContent}`);
    ritmo.toggleAttribute('disabled', vivo); // la hora real no se acelera
    directo.setAttribute('aria-pressed', String(vivo));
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
  const poner = (k: number) => { final = k === 1; tiempo.fijar(horaArco(k)); refrescar(); };
  const seguir = (e: PointerEvent) => {
    const r = curva.getBoundingClientRect();
    poner(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)));
  };
  // Mientras se arrastra, el día espera; al soltar sigue desde ahí si estaba en marcha
  arco.addEventListener('pointerdown', (e) => {
    if (e.button || tiempo.sujeto) return;
    arco.setPointerCapture(e.pointerId);
    tiempo.sujeto = true;
    seguir(e);
  });
  arco.addEventListener('pointermove', (e) => { if (arco.hasPointerCapture(e.pointerId)) seguir(e); });
  arco.addEventListener('lostpointercapture', () => {
    tiempo.sujeto = false;
    if (final) poner(0);
    rango.focus({ preventScroll: true }); // las flechas afinan lo que se acaba de arrastrar
  });
  rango.addEventListener('input', () => poner((+rango.value - 360) / 1440));
  refrescar();
  avance.addEventListener('input', () => ev.fijar(+avance.value / 1000));
  for (const b of document.querySelectorAll<HTMLElement>('[data-ir]')) b.addEventListener('click', () => ev.ir(HITO[b.dataset.ir as 'maqueta' | 'tienda']));
  volver.addEventListener('click', () => ev.ir(HITO.fachada));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });

  // La portada no lleva instrucciones: salen unos segundos al tocar la maqueta. Primero a girar; ya girada, a entrar
  const lienzo = $('#escena');
  lienzo.addEventListener('pointerdown', () => {
    clearTimeout(aviso);
    aviso = window.setTimeout(() => { aviso = 0; orientar(); }, 4000);
    orientar();
  });
  lienzo.addEventListener('pointerup', () => { girada = true; }, { once: true });

  /** Al dar la vuelta a las 06:00 el astro se funde de un extremo al otro: nunca barre el arco hacia atrás. */
  function relevar() {
    if (calma.matches) return;
    const eco = astro.cloneNode(true) as SVGElement;
    curva.append(eco);
    eco.animate({ opacity: [1, 0] }, 500).onfinish = () => eco.remove();
    astro.animate({ opacity: [0, 1] }, 500);
  }

  function orientar() {
    const p = progreso;
    const texto = !ficha.inert ? '' : p < 0.1 ? (!aviso ? '' : girada ? AYUDA.entrar : AYUDA.girar) : p < 0.4 ? '' : p < 0.58 ? AYUDA.entrar : p < 0.66 ? '' : p < 0.8 ? AYUDA.explorar : AYUDA.prenda;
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
    /** `noche`: la luz de la calle, de 0 a 1. Es la que convierte el sol en luna. */
    ponerHora(h: number, d: DiaSolar, noche: number) {
      const t = formatoHora(h), k = final && h === 6 ? 1 : posArco(h);
      if (sitio >= 0 && !tiempo.sujeto && Math.abs(k - sitio) > 0.5) relevar();
      sitio = k;
      astro.style.left = `${k * 100}%`;
      astro.style.top = `${(1 - 4 * k * (1 - k)) * 100}%`;
      const lejos = 14 - 9.6 * noche;
      sombra.setAttribute('cx', (lejos * 0.8).toFixed(2));
      sombra.setAttribute('cy', (lejos * -0.6).toFixed(2));
      rango.value = String(360 + k * 1440);
      if (reloj.textContent === t) return;
      reloj.textContent = t;
      rango.setAttribute('aria-valuetext', `${t}, ${momento(h, d).toLowerCase()}`);
    },
    /** Sombra del ventanal en el papel: fuerza de 0 a 1 e inclinación de la luz en radianes. */
    ventanal(k: number, a: number) {
      const o = k.toFixed(2), g = `${((a * 180) / Math.PI).toFixed(0)}deg`;
      if (ventana.style.opacity !== o) ventana.style.opacity = o;
      if (k > 0 && ventana.style.rotate !== g) ventana.style.rotate = g;
    },
    /** Hueco de la portada para la maqueta, en coordenadas de cámara. */
    hueco() {
      const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = hueco;
      return { x0: (x / innerWidth) * 2 - 1, x1: ((x + w) / innerWidth) * 2 - 1, y0: 1 - ((y + h) / innerHeight) * 2, y1: 1 - (y / innerHeight) * 2 };
    },
    ponerProgreso(p: number) {
      progreso = p;
      avance.value = String(Math.round(p * 1000));
      avance.setAttribute('aria-valuetext', `${Math.round(p * 100)} %`);
      avance.style.setProperty('--p', `${p * 100}%`);
      // El título y la acción se retiran con el avance real de la cámara, antes de que la maqueta crezca hasta ellos
      const a = 1 - suave(0.004, 0.075, p), fuera = a < 0.5;
      portada.style.opacity = a.toFixed(3);
      portada.style.visibility = a > 0 ? 'visible' : 'hidden';
      portada.style.setProperty('--sale', (1 - a).toFixed(3));
      // A medio desvanecer ya no recibe clics ni foco; si lo tenía, pasa al mismo destino de la cabecera
      if (portada.inert !== fuera) {
        if (fuera && portada.contains(document.activeElement)) botones[1].focus({ preventScroll: true });
        portada.inert = fuera;
      }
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
