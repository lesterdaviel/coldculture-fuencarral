// HUD editorial: reloj, control de hora, avance del recorrido y ficha de prenda.
import { formatoHora, horaArco, momento, posArco, suave, vuelta } from './logica';
import type { Reloj } from './reloj';
import type { DiaSolar } from './solar';
import { HITO } from './trayectoria';
import type { Producto } from './mundo/prendas';
import { enlace, fecha, precio, producto } from './coleccion';
import { registrar } from './analitica';

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s)!;

const CALIDADES = ['auto', 'alta', 'ligera'] as const;
export type Calidad = (typeof CALIDADES)[number];

export function crearUI(tiempo: Reloj, ev: { ir(p: number): void; fijar(p: number): void; calidad(m: Calidad): void; coleccion(): void; girar(a: number): void; ampliar(k: number): void; detallar(d: Producto['detalles'][number]): void; siguiente(): void; cerrada(devolverFoco: boolean): void }) {
  const reloj = $('#reloj'), rango = $<HTMLInputElement>('#hora'), ficha = $('#ficha');
  const avance = $<HTMLInputElement>('#avance'), volver = $('#volver'), portada = $('.portada'), hueco = $('.hueco'), ventana = $('.ventanal');
  const marcha = $('#marcha'), directo = $('#directo');
  const arco = $('.arco'), curva = $('.curva'), astro = document.querySelector<SVGElement>('.astro')!, sombra = document.querySelector('#sombra')!;
  const calma = matchMedia('(prefers-reduced-motion: reduce)');
  const botones = [...document.querySelectorAll<HTMLButtonElement>('.modos [data-ir]')];
  const guia = $('#guia'), tactil = matchMedia('(pointer: coarse)').matches;
  let sitio = -1;
  /** Cómo moverse con los dedos dentro, donde uno pasa a mirar: una sola vez, al entrar. */
  let guiada = false;
  const guiar = () => {
    guiada = true;
    guia.classList.add('visible');
    setTimeout(() => guia.classList.remove('visible'), 8000);
  };
  /** Llevado a mano al extremo derecho: las 06:00 del día siguiente, no las de hoy. */
  let final = false;

  /** Botones según el estado del reloj. */
  const refrescar = () => {
    const { activo, directo: vivo } = tiempo;
    marcha.setAttribute('aria-pressed', String(activo));
    marcha.setAttribute('aria-label', activo ? 'Pausar el día' : 'Reproducir el día');
    directo.setAttribute('aria-pressed', String(vivo));
  };
  marcha.addEventListener('click', () => {
    const activo = !tiempo.activo;
    tiempo.sincronizar(false);
    tiempo.activo = activo;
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
  // Calidad de imagen: automática salvo que se pida otra cosa, y se recuerda
  const nivel = $('#calidad'), guardada = CALIDADES.find((c) => c === localStorage.getItem('cc-calidad'));
  let calidad: Calidad = guardada ?? 'auto';
  const rotular = () => { nivel.textContent = `Calidad ${calidad}`; };
  nivel.addEventListener('click', () => {
    calidad = CALIDADES[(CALIDADES.indexOf(calidad) + 1) % CALIDADES.length];
    localStorage.setItem('cc-calidad', calidad);
    rotular();
    ev.calidad(calidad);
  });
  rotular();
  $('#coleccion').addEventListener('click', () => ev.coleccion());
  avance.addEventListener('input', () => ev.fijar(+avance.value / 1000));
  for (const b of document.querySelectorAll<HTMLElement>('[data-ir]')) b.addEventListener('click', () => ev.ir(HITO[b.dataset.ir as 'maqueta' | 'tienda']));
  volver.addEventListener('click', () => ev.ir(HITO.fachada));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') cerrar(); });

  /** Al dar la vuelta a las 06:00 el astro se funde de un extremo al otro: nunca barre el arco hacia atrás. */
  function relevar() {
    if (calma.matches) return;
    const eco = astro.cloneNode(true) as SVGElement;
    curva.append(eco);
    eco.animate({ opacity: [1, 0] }, 500).onfinish = () => eco.remove();
    astro.animate({ opacity: [0, 1] }, 500);
  }

  function cerrar() {
    if (ficha.inert) return;
    const teniaFoco = ficha.contains(document.activeElement);
    ficha.inert = true;
    ficha.classList.remove('abierta');
    ev.cerrada(teniaFoco);
  }

  const entrar = $<HTMLButtonElement>('.entrar'), rotulo = $('.entrar .rotulo'), textos = ['Entrar en la tienda', 'Tienda']; // el HTML puede traer ya el porcentaje de un clic temprano
  return {
    refrescar,
    /** La que dejó puesta el visitante la última vez. */
    get calidad() { return calidad; },
    /** La tienda pedida aún no está: el porcentaje cargado, `fallo` si no ha podido cargarse, o `null` para volver al rótulo de siempre. */
    esperar(k: number | 'fallo' | null) {
      const [boton, cabecera] = k === null ? textos : k === 'fallo' ? ['No se ha podido cargar la tienda · Reintentar', 'Reintentar'] : [`Preparando la tienda · ${k} %`, `Tienda · ${k} %`];
      if (rotulo.textContent !== boton) rotulo.textContent = boton;
      botones[1].textContent = cabecera;
      entrar.setAttribute('aria-busy', String(typeof k === 'number'));
    },
    /** Quien ya avanza con dos dedos no necesita la indicación. */
    usar(g: 'mirar' | 'avanzar') { if (g === 'avanzar') { guiada = true; guia.classList.remove('visible'); } },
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
      avance.inert = p < 0.09;
      volver.hidden = p < HITO.umbral;
      if (!guiada && tactil && p > 0.65) guiar();
      for (const b of botones) b.setAttribute('aria-pressed', String((b.dataset.ir === 'tienda') === p >= HITO.umbral));
    },
    cerrar,
    /** Los mandos de la ficha siguen a lo que se haga con el ratón o los dedos sobre la prenda. */
    inspeccion(giro: number, aumento: number) {
      const g = ficha.querySelector<HTMLInputElement>('.giro'), a = ficha.querySelector<HTMLInputElement>('.aumento');
      if (!g || !a) return;
      const v = String(Math.round((vuelta(giro) * 180) / Math.PI)), z = String(Math.round(aumento * 100));
      if (document.activeElement !== g && g.value !== v) g.value = v;
      if (document.activeElement !== a && a.value !== z) a.value = z;
    },
    /** Abre la ficha y devuelve cuánto hay que apartar el encuadre, en píxeles. `sigue`: la prenda a la que se pasa después. */
    abrir(p: Producto, sigue: string) {
      ficha.innerHTML = `
        <button type="button" class="cerrar">Cerrar</button>
        <h2 id="ficha-nombre"></h2>
        <p class="precio"></p>
        <p class="estado"></p>
        <p class="texto"></p>
        <dl class="datos"><dt>Color</dt><dd class="color"></dd><dt>Tallas</dt><dd><ul class="tallas"></ul></dd></dl>
        <div class="inspeccion">
          <label>Girar<input class="giro" type="range" min="-180" max="180" value="0" /></label>
          <label>Ampliar<input class="aumento" type="range" min="100" max="280" value="100" /></label>
          <div class="detalles"></div>
        </div>
        <a class="comprar" target="_blank" rel="noopener noreferrer">Ver en Cold Culture</a>
        <p class="nota"></p>
        <div class="otras"><button type="button" class="compartir">Copiar enlace</button><button type="button" class="siguiente"></button></div>`;
      $('#ficha-nombre').textContent = p.nombre;
      $('.ficha .precio').textContent = precio(p);
      $('.ficha .estado').textContent = p.estado;
      $('.ficha .estado').dataset.agotado = String(p.estado === 'Agotado');
      $('.ficha .texto').textContent = p.descripcion;
      // Lo que no se ha podido comprobar en la ficha oficial no aparece
      const color = $('.ficha .color'), tallas = $('.ficha .tallas');
      color.textContent = p.colores.join(', ');
      for (const t of p.tallas) {
        const li = document.createElement('li'), hay = p.disponibles.includes(t);
        li.textContent = t === 'ONE SIZE' ? 'Única' : t;
        if (!hay) { li.className = 'agotada'; li.insertAdjacentHTML('beforeend', '<span class="oculto">, agotada</span>'); }
        tallas.append(li);
      }
      if (!p.tallas.length) { const dd = tallas.parentElement!; dd.previousElementSibling!.remove(); dd.remove(); }
      for (const d of p.detalles) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = d.nombre;
        b.addEventListener('click', () => ev.detallar(d));
        $('.ficha .detalles').append(b);
      }
      $<HTMLInputElement>('.ficha .giro').addEventListener('input', (e) => ev.girar((+(e.target as HTMLInputElement).value * Math.PI) / 180));
      $<HTMLInputElement>('.ficha .aumento').addEventListener('input', (e) => ev.ampliar(+(e.target as HTMLInputElement).value / 100));
      $('.ficha .nota').textContent = `Precio, color y existencias vistos en la tienda oficial el ${fecha(p)}. La prenda 3D es una recreación, no un modelo oficial.`;
      const comprar = $<HTMLAnchorElement>('.ficha .comprar'), compartir = $('.ficha .compartir'), sig = $('.ficha .siguiente');
      comprar.href = p.url;
      comprar.addEventListener('click', () => {
        registrar('product_cta_clicked', { item_id: p.id });
        // Solo cuenta como salida si la tienda oficial llega a abrirse delante
        const salio = () => { if (document.hidden) { quitar(); registrar('official_store_redirect', { item_id: p.id }); } }, quitar = () => document.removeEventListener('visibilitychange', salio);
        document.addEventListener('visibilitychange', salio);
        setTimeout(quitar, 3000);
      });
      compartir.textContent = tactil && 'share' in navigator ? 'Compartir' : 'Copiar enlace';
      compartir.addEventListener('click', async () => {
        const url = enlace(p.id);
        try {
          if (tactil && 'share' in navigator) return await navigator.share({ title: p.nombre, url });
          await navigator.clipboard.writeText(url);
          compartir.textContent = 'Enlace copiado';
        } catch (e) { if ((e as Error).name !== 'AbortError') compartir.textContent = 'No se ha podido copiar'; }
      });
      sig.textContent = `Siguiente: ${producto(sigue)!.nombre}`;
      sig.addEventListener('click', () => ev.siguiente());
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
