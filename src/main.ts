import '@fontsource/anton/latin.css';
import './style.css';
import * as THREE from 'three';
import gsap from 'gsap';
import { compilados, compilarPlanos, compilarSinParar, respirar, unificar } from './compilar';
import { prepararMedicion, registrar, registrarUnaVez } from './analitica';
import { crearColeccion, enlace, producto } from './coleccion';
import { crearCiclo } from './cycle';
import { encajar } from './descarte';
import { crearInteraccion } from './interaccion';
import { crearLuces } from './lighting';
import { Peldanos, Resolucion, dprMaqueta, equipar, formatoHora, suave, type Caja } from './logica';
import { Reloj } from './reloj';
import { ESTUDIO, diaSolar } from './solar';
import { brisa, int, techo } from './materials';
import { crearFocos, crearVolumen } from './mundo/local';
import { crearPolvo } from './mundo/polvo';
import type { crearTienda, Expuesta } from './mundo/store';
import { crearBruma, crearExterior } from './mundo/street';
import { crearPost } from './postprocessing';
import { crearEntorno } from './proceduralEnvironment';
import { hornear, recetas, usadas } from './proceduralTextures';
import { Recorrido, type Previo } from './recorrido';
import { HITO, VOLUMENES } from './trayectoria';
import { crearUI, type Calidad } from './ui';

const marca = (n: string) => performance.mark(`cc:${n}`);
marca('modulos');
/**
 * Cuánto del trabajo hasta tener la tienda dentro está hecho, de 0 a 100. Cada tramo es trabajo real terminado: la maqueta hasta el 10,
 * la ropa por bytes hasta el 50, los shaders y las piezas de la tienda por cuenta hasta el 100.
 */
let cargado = 0, avisar = (_k: number) => {};
const cargar = (k: number) => { if (k > cargado) avisar(cargado = Math.round(Math.min(100, k))); };
cargar(2);

async function iniciar() {
  const lienzo = document.querySelector<HTMLCanvasElement>('#escena')!;
  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, alpha: true, powerPreference: 'high-performance' });
  renderer.debug.checkShaderErrors = import.meta.env.DEV; // leer los avisos de cada shader para el hilo
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // PCF suave: desde r182 sustituye a PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false;        // la escena es estática: solo se recalcula cuando se mueve el sol

  /* ---- Qué equipo es: el dedo solo dice cómo se maneja, no lo que puede ---- */
  const movil = matchMedia('(pointer: coarse)').matches, { memoria, red } = { memoria: (navigator as { deviceMemory?: number }).deviceMemory, red: (navigator as { connection?: { saveData: boolean; effectiveType: string } }).connection };
  // Sin gráfica (WebGL por software) o con poca memoria o pocos núcleos, también un ordenador arranca en el perfil ligero
  const gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
  const software = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''));
  const modesto = software || (memoria ?? 8) < 4 || navigator.hardwareConcurrency < 4;
  const equipo = movil || modesto ? equipar({
    memoria, nucleos: navigator.hardwareConcurrency, textura: renderer.capabilities.maxTextureSize, ahorro: red?.saveData, red: red?.effectiveType,
    compacta: ['astc', 'etc', 's3tc'].some((x) => renderer.extensions.has(`WEBGL_compressed_texture_${x}`)), caida: software || !!sessionStorage.getItem('caida'),
  }) : { perfil: 'alto' as const, modelo: true };
  const ligero = equipo.perfil === 'basico';
  // Si el sistema retira la gráfica, las texturas generadas se pierden: se vuelve a empezar, y ya con el perfil que menos memoria pide
  lienzo.addEventListener('webglcontextlost', () => { sessionStorage.setItem('caida', '1'); registrar('performance_error', { motivo: 'contexto_perdido' }); document.body.classList.remove('lista'); });
  lienzo.addEventListener('webglcontextrestored', () => location.reload());

  const escena = new THREE.Scene(), post = crearPost(renderer, escena);
  compilarPlanos(renderer, post.materiales);
  // Las texturas de rótulos se pintan con estas fuentes: hay que esperarlas
  await Promise.all([document.fonts.load("900 40px 'Inter Variable'"), document.fonts.load('40px Anton')]);
  marca('recursos'); cargar(4);

  const colisiones: Caja[] = [...VOLUMENES];
  const exterior = crearExterior(colisiones, equipo.modelo);
  const focos = crearFocos(escena), volumen = crearVolumen(), bruma = crearBruma();
  let interior: Awaited<ReturnType<typeof crearTienda>> | null = null;
  const polvo = crearPolvo(movil ? 260 : 700), neon = { k: 0 }; // `neon`: el puntero está sobre la tienda
  escena.add(exterior.raiz, bruma, volumen, polvo.puntos);
  /** Capa 1: está en la escena, con sus luces y sus reflejos, pero la cámara del visitante aún no lo ve. */
  const ver = (lista: THREE.Object3D[], capa: number) => { for (const r of lista) r.traverse((o) => o.layers.set(capa)); };
  const material = (o: THREE.Object3D) => (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
  // Arcos de seguridad, carriles y jambas interiores comparten los materiales de la tienda: llegan con ella
  const deTienda: THREE.Object3D[] = [], propios = new Set<unknown>(Object.values(int));
  exterior.raiz.traverse((o) => { if (propios.has(material(o))) deTienda.push(o); });
  ver(deTienda, 1);

  // ?fecha=2027-12-21 enseña el sol real de ese día en Madrid; sin ella, la luz de estudio
  const fecha = new Date(`${new URLSearchParams(location.search).get('fecha')}T12:00:00Z`);
  const reloj = new Reloj(18.5, isNaN(+fecha) ? ESTUDIO : diaSolar(fecha));
  const entorno = crearEntorno(renderer, escena, movil);
  const luces = crearLuces(escena, movil);
  const ciclo = crearCiclo(renderer, escena, entorno, luces, (e) => {
    exterior.luces(e.luces, e.farola, e.tienda);
    exterior.asentar(e.intensidad, e.dia);
    interior?.luces(e.luces, e.tienda, neon.k);
    volumen.material.color.setScalar(techo.value.y * (0.7 + 0.3 * e.luces) * (0.55 + 0.45 * e.tienda));
    polvo.aplicar(e);
  }, movil);

  /* ---- Antes del primer dibujo, solo lo que se ve desde la portada ---- */
  const aLaVista: THREE.Object3D[] = [];
  escena.traverseVisible((o) => { if (material(o) && o.layers.mask === 1) aLaVista.push(o); });
  unificar(aLaVista);
  const calle = usadas(aLaVista.map((o) => material(o)!));
  compilarPlanos(renderer, recetas(calle));
  marca('exterior'); cargar(6);
  await compilarSinParar(renderer, aLaVista, escena, () => 16);
  ciclo.aplicar(reloj.hora, reloj.dia); // hasta aquí valía un entorno vacío: filtrar el cielo con la gráfica ocupada paraba la página
  marca('compilados'); cargar(8);
  // Por metro de superficie, 1024 ya supera lo que cabe en la pantalla de un teléfono: las de 2048 solo le costarían 300 MB
  const mapaMax = ligero ? 512 : !movil ? 2048 : 1024;
  hornear(renderer, 0.5, Infinity, mapaMax, calle); // versión ligera; la de 1024 px se hornea ya con la escena en pantalla
  marca('horneado');

  /* ---- Estado: la hora y el recorrido no se tocan entre sí ---- */
  let pintada = -1;
  /** Lleva la hora del reloj a toda la escena y a la interfaz, una vez por fotograma y solo si ha cambiado. */
  const pintarHora = () => {
    if (pintada === reloj.version) return;
    pintada = reloj.version;
    ciclo.aplicar(reloj.hora, reloj.dia);
    ui.ponerHora(reloj.hora, reloj.dia, ciclo.estado.farola);
  };

  /**
   * Un destino al que aún no se puede llegar no arranca el viaje: la portada se queda diciendo cuánto falta y se entra al terminar.
   * Si la tienda no ha podido cargarse, pedirla otra vez recarga la página y entra sola al acabar.
   */
  let espera = 0, fallida = false;
  const viajar = (p: number) => {
    // El botón de retroceso deshace la entrada a la tienda en vez de abandonar la página
    if (p >= HITO.umbral && !history.state?.zona) history.pushState({ zona: 'tienda' }, '');
    rec.ir(p);
  };
  const ir = (p: number) => {
    pedida = null;
    if (fallida && p > rec.limite) { sessionStorage.setItem('pedido', String(p)); return location.reload(); }
    espera = p > rec.limite ? p : 0;
    ui.esperar(espera ? cargado : null);
    if (!espera) viajar(p);
  };
  avisar = (k) => { if (espera) ui.esperar(k); };

  const ui = crearUI(reloj, {
    ir,
    fijar: (p) => rec.fijar(p),
    coleccion: () => (coleccion ??= crearColeccion((ids) => visitar(ids))).showModal(),
    girar: (a) => { rec.giro = a; },
    ampliar: (k) => { rec.aumento = k; },
    detallar: (d) => rec.detallar((d.giro * Math.PI) / 180 + rec.elegida!.frente, d.zoom, d.x, d.y),
    siguiente() { ui.cerrar(); visitar(ruta); },
    calidad: (m) => pedirCalidad(m),
    cerrada(devolverFoco) {
      const prenda = rec.prenda;
      rec.soltar();
      if (history.state?.prenda) { deshecho = true; history.back(); }
      if (devolverFoco && prenda) interaccion.enfocar(prenda);
    },
  });

  const rec = new Recorrido(lienzo, colisiones, { pulsar: (e) => interaccion.pulsar(e), cerrar: () => ui.cerrar(), usar: (g) => ui.usar(g) });

  const interaccion = crearInteraccion(lienzo, rec, colisiones, (o) => {
    // Desde la maqueta, hasta la puerta; ya en la puerta, adentro
    if (o.tipo === 'tienda') return ir(rec.progreso < HITO.fachada ? HITO.entrada : HITO.tienda);
    inspeccionar(o.prenda);
  }, (si) => gsap.to(neon, { k: +si, duration: 0.5, ease: 'sine.inOut', overwrite: true, onUpdate: () => {
    exterior.acceso(neon.k);
    interior?.luces(ciclo.estado.luces, ciclo.estado.tienda, neon.k);
  } }));

  /* ---- Prendas: ficha, enlaces y recorridos ---- */
  let coleccion: HTMLDialogElement | null = null, girada = false, ampliada = false, deshecho = false;
  /** Las que siguen a la que se está viendo, y la que espera a que llegue la cámara (`avance`, en cuanto se sabe dónde). */
  let ruta: string[] = [], pedida: { id: string; avance?: number } | null = null;
  const inspeccionar = (x: Expuesta) => {
    const { id } = x.producto, orden = interior!.expuestas.map((e) => e.producto.id);
    if (!ruta.length || ruta[0] === id) ruta = [...orden.slice(orden.indexOf(id) + 1), ...orden.slice(0, orden.indexOf(id))];
    girada = ampliada = false;
    rec.elegir(x, () => {
      if (rec.elegida !== x) return;
      const d = ui.abrir(x.producto, ruta[0]);
      rec.encuadrar(d.x, d.y);
      history.pushState({ prenda: id }, '', enlace(id));
      registrar('product_viewed', { item_id: id });
    });
  };
  /** Lleva la cámara ante la primera y deja las demás para «Siguiente». */
  const visitar = (ids: string[]) => {
    if (fallida) return location.assign(enlace(ids[0])); // reintenta y, al cargar, va directa a la prenda
    ruta = ids.slice(1); pedida = { id: ids[0] };
    if (rec.limite < 1) { espera = HITO.tienda; ui.esperar(cargado); }
  };
  const acudir = () => {
    if (!pedida || !interior || rec.limite < 1 || rec.prenda) return;
    const x = interior.expuestas.find((e) => e.producto.id === pedida!.id);
    if (!x) { pedida = null; return; }
    if (pedida.avance === undefined) {
      let mejor = Infinity, avance = 0.5;
      const pos = new THREE.Vector3(), mira = new THREE.Vector3();
      if (x.producto.lugar !== 'escaparate') for (let p = 0.64; p <= 1; p += 0.01) { rec.tray.muestra(p, pos, mira); const d = pos.distanceTo(x.vista); if (d < mejor) { mejor = d; avance = p; } }
      pedida.avance = avance;
      rec.ir(avance);
    } else if (rec.volando) return;
    else if (Math.abs(rec.meta - pedida.avance) > 0.002) pedida = null; // el visitante ha preferido otra cosa
    else if (rec.quieto) { pedida = null; inspeccionar(x); }
  };
  addEventListener('popstate', (e) => {
    if (deshecho) { deshecho = false; return; }
    if (rec.elegida) ui.cerrar();
    else if (e.state?.prenda) visitar([e.state.prenda]);
    else if (e.state?.zona) ir(HITO.tienda);
    else if (rec.meta >= HITO.umbral) rec.ir(HITO.maqueta);
  });
  const compartida = producto(new URLSearchParams(location.search).get('prenda'));
  if (compartida) { history.replaceState(null, '', enlace(null)); visitar([compartida.id]); }

  /* ---- Tamaño y resolución adaptativa ---- */
  let nativo = Math.min(devicePixelRatio, 2);
  // El perfil lo decide lo que se mide, no el tipo de equipo: se empieza por uno prudente, se sube si, con la cámara parada a toda
  // resolución, sobra tiempo, y se baja si la lentitud dura. `lejos`: a qué parte de la distancia habitual se aligera la ropa
  // `reflejo`: cada cuántos fotogramas se rehace el de los suelos. Los emborrona el agua o la resina: uno de retraso no se ve, y cuesta casi la mitad del procesador
  const PERFILES = {
    ultra: { muestras: 16, sombra: 4096, lejos: 1, polvo: 1, halo: 1, reflejo: 1 }, alto: { muestras: 12, sombra: 2048, lejos: 1, polvo: 1, halo: 1, reflejo: 1 },
    premium: { muestras: 12, sombra: 2048, lejos: 1, polvo: 1, halo: 1, reflejo: 1 }, movil: { muestras: 8, sombra: 1024, lejos: 0.8, polvo: 1, halo: 0.75, reflejo: 2 }, basico: { muestras: 4, sombra: 1024, lejos: 0.55, polvo: 0.5, halo: 0.5, reflejo: 3 },
  } as const;
  type Perfil = keyof typeof PERFILES;
  let perfil: Perfil = equipo.perfil;
  // Un teléfono que empieza en lo básico es por memoria, no por velocidad: no sube
  const ESCALERA: Perfil[] = perfil === 'basico' ? ['basico'] : movil ? ['basico', 'movil', 'premium'] : ['basico', 'movil', 'alto', 'ultra'];
  const peldanos = new Peldanos(ESCALERA.length, ESCALERA.indexOf(perfil));
  const aplicar = () => { const { muestras, polvo: p, halo } = PERFILES[perfil]; post.acumular(muestras); post.aflojar(halo); polvo.aclarar(p); };
  const calidad = (n: Perfil) => {
    perfil = n;
    aplicar();
    luces.sombra(PERFILES[n].sombra);
    ciclo.proyectar();
    azogar();
    if (!movil) return redimensionar();
    // Un teléfono que va sobrado pasa de 2 píxeles por punto; el más justo se queda en 1,5
    nativo = Math.min(devicePixelRatio, n === 'premium' ? 2.5 : n === 'basico' ? 1.5 : 2);
    for (const z of zonas) z.limitar(nativo);
    redimensionar();
  };
  // El espejo de la pared devuelve la ropa sin deformarla: con margen, a la resolución de la pantalla. Los suelos la emborronan y les basta con la suya
  const azogar = () => {
    const k = perfil === 'ultra' ? Math.min(1, 2048 / Math.max(innerWidth, innerHeight) / nativo) * nativo : 0;
    interior?.espejoPared.getRenderTarget().setSize(k ? innerWidth * k : 1024, k ? innerHeight * k : 1024);
  };
  if (perfil === 'basico') nativo = Math.min(nativo, software ? 1 : 1.5);
  aplicar();
  // Maqueta, calle e interior tienen cargas distintas: cada zona recuerda la resolución que aguanta
  // La maqueta tiene hierros, tejas y letras finas: en escritorio se dibuja al doble. La calle, con sus reflejos, cuesta más: 1,5. Ninguna baja de 1x
  const tope = () => movil || ligero ? nativo : dprMaqueta(innerWidth, innerHeight, nativo);
  // Un teléfono parado prefiere la nitidez al paso: no cede resolución mientras no baje de 30 por segundo, y tras un viaje la recupera
  const parado = movil ? 34 : 21, suelo = movil && perfil !== 'basico' ? 1 : 0.7;
  const zonas = [new Resolucion(tope(), Math.min(1, nativo), parado), new Resolucion(movil || ligero ? nativo : Math.max(1.5, nativo), Math.min(1, nativo), parado), new Resolucion(nativo, suelo, parado)];
  let zona = zonas[0];
  // El lienzo tiene siempre los píxeles de la pantalla: lo que cambia con la carga es la resolución de la escena, y eso no se ve saltar
  const escalar = () => post.escalar(zona.dpr, innerWidth, innerHeight, nativo);
  function redimensionar() {
    renderer.setPixelRatio(nativo);
    renderer.setSize(innerWidth, innerHeight, false);
    post.medir(innerWidth, innerHeight, nativo, zona.dpr);
    rec.redimensionar(innerWidth, innerHeight, ui.hueco());
  }
  addEventListener('resize', () => { if (modo !== 'ligera') zonas[0].limitar(tope()); redimensionar(); azogar(); });
  /** Lo que ha pedido el visitante: que decida la medida, lo mejor o lo que menos cuesta. */
  let modo: Calidad = 'auto';
  const topes = zonas.map((z) => z.max);
  const pedirCalidad = (m: Calidad) => {
    modo = m;
    zonas.forEach((z, i) => z.limitar(m === 'ligera' ? Math.min(1, nativo) : i ? topes[i] : tope()));
    if (m === 'alta') zonas.forEach((z) => { z.dpr = z.max; });
    calidad(m === 'alta' ? ESCALERA[ESCALERA.length - 1] : m === 'ligera' ? 'basico' : ESCALERA[peldanos.i]);
  };
  redimensionar();
  const { previo: adelantado, arrastrar } = window as unknown as { previo: Previo; arrastrar: EventListener };
  for (const n of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel']) removeEventListener(n, arrastrar);
  rec.heredar(adelantado);
  if (ui.calidad !== 'auto') pedirCalidad(ui.calidad);
  pintarHora();

  /** La sombra del ventanal sobre el papel sigue a la luz en pantalla: se inclina con ella y se va cuando no llega desde la izquierda. */
  const luz = new THREE.Vector3();
  const ventanal = (p: number) => {
    luz.fromArray(ciclo.estado.dir).transformDirection(rec.camara.matrixWorldInverse);
    const k = suave(0.1, 0.7, -luz.x) * suave(0.3, 4, ciclo.estado.intensidad) * ciclo.estado.dia * (1 - suave(0.02, 0.2, p));
    ui.ventanal(k, Math.atan2(luz.y, -luz.x));
  };

  /** Todo lo que depende del punto del recorrido: detalle, reflejos, lente e interfaz. */
  const reflejo = (e: typeof exterior.espejo, k: number) => {
    e.visible = k > 0;
    (e.material as THREE.ShaderMaterial).uniforms.uFuerza.value = k;
  };
  const carga = { k: 1 }; // funde la llegada del GLB
  let dibujado = -1, dentro = false;
  const piedras = exterior.raiz.getObjectByName('piedras')!;
  const situar = () => {
    const p = rec.progreso, z = rec.camara.position.z;
    ciclo.ver(p < 0.38 ? 'maqueta' : p < 0.56 ? 'fachada' : 'tienda');
    const vitrina = 1 - suave(0.12, 0.34, p);
    ciclo.exponer(vitrina, 1 - suave(0.5, 0.6, p));
    post.ocluir(vitrina);
    post.definir(vitrina);
    polvo.airear(suave(0.12, 0.34, p));
    ventanal(p);
    bruma.visible = rec.suelta; // por avance y no por sitio: al dar la vuelta a la maqueta la cámara también pasa por detrás
    interior?.lejos(z, p < 0.3 ? -1 : (movil ? 8 : Math.max(8, (rec.h * nativo) / 112)) * PERFILES[perfil].lejos); // a esa distancia una prenda mide menos de 80 píxeles
    exterior.sombrear(1 - suave(0.18, 0.34, p));
    // Las piedras del terreno quedan bajo el suelo de la tienda
    if (piedras.visible === p > 0.6) { piedras.visible = !piedras.visible; if (piedras.visible) ciclo.proyectar(); }
    // El detalle lo decide el tamaño en pantalla, en píxeles por metro de fachada: un monitor de 4K pide las letras corpóreas y la piedra fina antes que un portátil
    const cam = rec.camara, ppm = (rec.h * nativo) / 2 / Math.tan((cam.getEffectiveFOV() * Math.PI) / 360) / Math.hypot(cam.position.x, cam.position.y - 6, cam.position.z);
    if (exterior.rotular(1 - Math.max(suave(0.06, 0.16, p), suave(18.6, 32, ppm)))) ciclo.proyectar();
    // La portada se queda siempre con el modelo horneado, que trae la luz de la noche
    exterior.detalle(Math.max(suave(0.28, 0.4, p), Math.min(suave(66, 123, ppm), suave(0.16, 0.26, p)), carga.k));
    // Cada reflejo repite la escena entera: se relevan ante la puerta para no pagar los dos a la vez. Fuera de cuadro no cuestan nada
    reflejo(exterior.espejo, suave(0.33, 0.43, p) * (1 - suave(0.48, 0.525, p)));
    if (interior) { reflejo(interior.espejo, suave(0.505, 0.55, p)); reflejo(interior.espejoPared, suave(0.58, 0.62, p)); }
    if (p !== dibujado) ui.ponerProgreso(p);
    if (p > 0.4) registrarUnaVez('street_explored');
    if (p >= HITO.umbral !== dentro) { dentro = !dentro; registrar(dentro ? 'store_entered' : 'store_exited'); }
    if (p > 0.985) registrarUnaVez('experience_completed');
    dibujado = p;
  };

  // ?debug: medidas en pantalla; a un visitante normal no le llega ni el código
  const diag = new URLSearchParams(location.search).has('debug') ? (await import('./diagnostico')).crearDiagnostico(renderer, () => ({
    avance: rec.progreso.toFixed(3), hora: formatoHora(reloj.hora), calidad: `${modo} ${perfil}`, escala: zona.dpr.toFixed(2), lienzo: `${lienzo.width}x${lienzo.height}`, sombra: luces.sol.shadow.mapSize.x, suma: post.cuantas,
  })) : null;
  const calma = matchMedia('(prefers-reduced-motion: reduce)');
  let antes = performance.now(), ahoraFue = reloj.hora, horneada = false, completa = false, turno = 0;
  renderer.setAnimationLoop((ahora) => {
    const ms = Math.max(0, ahora - antes); // la marca del primer fotograma puede ser anterior al arranque
    antes = ahora;
    diag?.inicio(ahora);
    const dt = Math.min(ms / 1000, 0.05);
    const nueva = zonas[+(rec.progreso > 0.34) + +(rec.progreso > 0.56)];
    if (nueva !== zona) { const igual = nueva.dpr === zona.dpr; zona = nueva; zona.reiniciar(); if (!igual) escalar(); }
    // Mientras queden texturas o el modelo por llegar no se mide: esos tirones pasan solos
    // Un tirón suelto no mueve la mediana; más de un segundo es una pestaña que vuelve
    if (ms < 1000 && modo === 'auto' && completa && (horneada || ahora > 20000)) {
      if (zona.medir(ms, rec.quieto, ahora)) escalar();
      // Solo se aligera si la lentitud dura: los tirones del arranque no cuentan
      const sube = zona.firmes >= 2 && peldanos.subir(ahora), baja = zona.lentas >= 8 && peldanos.bajar(ahora);
      if (sube || baja) { zona.lentas = zona.firmes = 0; calidad(ESCALERA[peldanos.i]); if (baja && !peldanos.i) registrarUnaVez('performance_error', { motivo: 'lento' }); }
    }
    // La hora usa el tiempo real, no el recortado de la cámara: a 10 o a 144 fps el día dura lo mismo
    if (!document.hidden) reloj.avanzar(Math.min(ms / 1000, 1));
    pintarHora();
    // La imagen parada suma fotogramas. El día a su paso normal y la ropa que mece el aire caben en la suma; arrastrar la hora o rozar una prenda la acortan
    const salto = Math.abs(((ahoraFue - reloj.hora + 36) % 24) - 12), memoria = Math.min(Math.max(3, 0.5 / (interior?.fisica.prisa ?? 0)), 0.06 / Math.max(salto, 1e-6));
    ahoraFue = reloj.hora;
    rec.actualizar(dt);
    situar();
    interior?.animar(ahora / 1000);
    if (!calma.matches) brisa.value = ahora / 1000;
    if (rec.progreso > 0.3 && interior?.mecer(dt, rec.camara, interaccion.suelto, interaccion.alcanza, rec.elegida, rec.mando, calma.matches)) renderer.shadowMap.needsUpdate = true;
    Object.assign(post.lente, rec.lente);
    post.dibujar(rec.camara, ahora / 1000, memoria);
    // Una superficie cada pocos fotogramas, y las de la calle primero: son las que se están viendo
    if (rec.quieto && !horneada && ++turno % 6 === 0) horneada = !hornear(renderer, 1, 1, mapaMax, interior ? undefined : calle) && !!interior;
    interaccion.actualizar();
    acudir();
    if (rec.elegida) {
      const { id } = rec.elegida.producto;
      ui.inspeccion(rec.mando, rec.aumento);
      if (!girada && Math.abs(rec.mando) > 1.5) { girada = true; registrar('product_rotated', { item_id: id }); }
      if (!ampliada && rec.aumento > 1.3) { ampliada = true; registrar('product_zoomed', { item_id: id }); }
    }
    diag?.fin();
  });
  // El primer dibujo, el que lo sube todo a la gráfica, ocurre con la imagen de portada delante: el relevo ya va fluido
  await new Promise((r) => requestAnimationFrame(r));
  document.body.classList.add('lista');
  marca('interactiva'); cargar(10);
  registrar('experience_start', { perfil, tactil: movil });
  setTimeout(prepararMedicion, 4000); // cuando ya no compite con la entrada
  // El día echa a andar cuando termina la presentación
  rec.presentar(() => { reloj.activo = true; ui.refrescar(); });
  removeEventListener('click', (window as unknown as { pedir: EventListener }).pedir);
  const pedido = document.documentElement.dataset.pedido, previo = sessionStorage.getItem('pedido');
  sessionStorage.removeItem('pedido');
  if (pedido) ir(HITO[pedido as 'tienda']); else if (previo) ir(+previo);
  // Al volver a la pestaña el reloj sigue donde estaba, sin cobrarse el tiempo oculto
  document.addEventListener('visibilitychange', () => { antes = performance.now(); });

  /* ---- Segundo plano: la tienda y después el modelo, a trozos y sin parar la maqueta ---- */
  const aparte = new THREE.WebGLRenderTarget(1, 1), sonda = new THREE.PerspectiveCamera(60, 1, 0.05, 60);
  /** Dibuja en un píxel que nadie ve: la gráfica recibe ya la geometría y las texturas. Las sombras pendientes no se tocan. */
  const ensayar = (capa: number, conSombras = false) => {
    const sombras = renderer.shadowMap, pendiente = sombras.needsUpdate;
    sonda.layers.set(capa);
    sombras.needsUpdate = conSombras;
    renderer.setRenderTarget(aparte);
    renderer.render(escena, sonda);
    renderer.setRenderTarget(null);
    sombras.needsUpdate = pendiente;
  };
  async function abrir() {
    const { bajarRopa, crearTienda } = await import('./mundo/store');
    const [ropa] = await Promise.all([bajarRopa((k) => cargar(10 + 40 * k)), new Promise((r) => setTimeout(r, 1600))]); // la presentación, sola
    const tienda = await crearTienda(colisiones, focos, ropa), { espejo, espejoPared } = tienda, llega = [tienda.raiz, ...deTienda];
    marca('tienda'); cargar(55);
    const espejos = [espejo, exterior.espejo, espejoPared];
    espejo.visible = espejoPared.visible = false;
    ver(llega, 1);
    escena.add(tienda.raiz);
    // Lo que falta de la calle (letras corpóreas, reflejo) y todo el interior
    const cupo = () => espera || rec.meta > rec.limite ? 16 : 5; // con alguien esperando a la puerta, deprisa
    const deDentro: THREE.Object3D[] = [];
    tienda.raiz.traverse((o) => deDentro.push(o));
    unificar(deDentro);
    await compilarSinParar(renderer, [exterior.raiz, tienda.raiz, bruma], escena, cupo, (k) => cargar(55 + 20 * k));
    const todas = recetas();
    for (const [i, m] of todas.entries()) { compilarPlanos(renderer, [m]); await compilados(renderer, cupo()); await respirar(); cargar(75 + (8 * i) / todas.length); }
    await compilados(renderer);
    marca('tiendaCompilada');
    while (hornear(renderer, 1, 1, mapaMax)) await respirar(0);
    cargar(84);
    marca('tiendaHorneada');

    // A la gráfica, de pocos en pocos objetos
    const piezas: THREE.Object3D[] = [];
    for (const r of llega) r.traverse((o) => { if (material(o) && o.visible) piezas.push(o); });
    escena.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(2); });
    const conSombra = focos.map(({ l }) => l).filter((l): l is THREE.SpotLight => l.castShadow);
    const cuantas = piezas.length;
    while (piezas.length) {
      cargar(84 + 12 * (1 - piezas.length / cuantas));
      const lote = piezas.splice(0, cupo() > 5 ? 6 : 2), cabia = lote.map((o) => o.frustumCulled);
      for (const o of lote) { o.layers.set(2); o.frustumCulled = false; }
      conSombra[0].shadow.needsUpdate = true; // de paso, los shaders de su sombra
      ensayar(2, true);
      lote.forEach((o, i) => { o.layers.set(1); o.frustumCulled = cabia[i]; });
      await respirar(0);
    }

    /** La escena entera con la tienda puesta, durante una sola tarea: ningún fotograma llega a verla así. */
    const conTienda = (f: () => void) => { ver(llega, 0); volumen.visible = false; f(); ver(llega, 1); volumen.visible = true; };
    // Las sombras de los focos, una a una: la sonda mira al cielo y solo se dibuja la sombra
    sonda.position.y = 90; sonda.lookAt(0, 200, 1); sonda.updateMatrixWorld();
    for (const l of conSombra) {
      l.shadow.needsUpdate = true;
      conTienda(() => ensayar(0, true));
      await respirar(0);
    }

    // El interior se refleja a sí mismo: una captura desde la zona roja, otra desde la sala blanca y otra ante la laca cóncava, que necesita ver el techo desde su sitio
    interior = tienda;
    const capturas: THREE.Texture[] = [], generador = new THREE.PMREMGenerator(renderer); // con el del cielo, de otro tamaño, habría que recompilarlo en cada cambio
    for (const [x, y, z] of [[0.6, 1.9, -3.4], [0.6, 1.9, -10.9], [2.2, 1.3, -1.9]]) {
      conTienda(() => {
        ciclo.exponer(0, 0); ciclo.aplicar(22, reloj.dia, true); // las luces de la tienda, de noche y sin el relleno del estudio
        capturas.push(generador.fromScene(escena, 0.01, 0.1, 40, { position: new THREE.Vector3(x, y, z) }).texture);
      });
      situar(); ciclo.aplicar(reloj.hora, reloj.dia, true);
      await respirar(0);
    }
    generador.dispose(); // las capturas se quedan; lo que se va son sus pasos intermedios
    const [zonaRoja, salaBlanca, delantePanel] = capturas;
    const rojos: THREE.Material[] = [int.rojo, int.rojoSuelo, int.rojoMate, int.carbono, int.cono, int.guardapolvo, int.aro, int.soporte, int.cable, int.goma];
    tienda.raiz.traverse((o) => {
      const m = material(o);
      if (!m?.isMeshStandardMaterial) return;
      m.envMap = m === int.laca || m === int.firma ? delantePanel : rojos.includes(m) ? zonaRoja : salaBlanca;
      m.envMapIntensity = m.metalness > 0.9 ? 0.9 : 0.38;
    });

    // En la sombra de un foco, a más de 2,5 m no se distingue la ropa ligera de la completa, y se rehace varias veces por segundo
    const sombrear = renderer.shadowMap.render;
    renderer.shadowMap.render = (...a) => { const lejos = tienda.lejos(rec.camara.position.z, 2.5); sombrear.apply(renderer.shadowMap, a); tienda.lejos(...lejos); };
    // Un espejo nunca dibuja al otro: sin esto cada pasada lanzaría la siguiente
    let porDelante = false;
    for (const e of espejos) {
      const pasada = e.onBeforeRender, vista = new THREE.Matrix4(), lente = new THREE.Matrix4();
      let quieta = 0, fot = 0;
      e.onBeforeRender = function (...a) {
        if (a[2] === rec.camara && !porDelante) return;
        if (e !== espejoPared && a[2] === rec.camara && fot++ % PERFILES[perfil].reflejo) return;
        // El de la pared solo se redibuja entero si la cámara se mueve; parada, una de cada ocho veces basta para el vaivén de la ropa
        if (e === espejoPared) {
          if (vista.equals(a[2].matrixWorld) && lente.equals(a[2].projectionMatrix) && ++quieta % (tienda.fisica.viva ? 3 : 8)) return;
          vista.copy(a[2].matrixWorld); lente.copy(a[2].projectionMatrix);
        }
        const ocultos = [...espejos, ...(e === espejoPared ? [exterior.raiz] : [])].filter((o) => o !== e && o.visible);
        for (const o of ocultos) o.visible = false;
        // En el agua de la calle la ropa del fondo es un borrón, y en el espejo queda a más de 6 m: basta con la versión ligera.
        // En la resina del suelo, emborronada por el grano, solo la que está a menos de 2,5 m
        const lejos = tienda.lejos(a[2].matrixWorld.elements[14], e === espejo ? 2.5 : -1);
        pasada.apply(this, a);
        tienda.lejos(...lejos);
        for (const o of ocultos) o.visible = true;
      };
    }
    // Dentro del dibujo de la escena, three lleva otra cuenta de luces y reevalúa dos veces por fotograma cada material que sale en los dos sitios.
    // Por delante comparten cuenta. Las sombras las hace la escena, que es la que tiene todo a la vista
    const marco = new THREE.Frustum(), proyecta = new THREE.Matrix4();
    post.previa = (camara) => {
      const sombras = renderer.shadowMap, pendiente = sombras.needsUpdate;
      camara.updateMatrixWorld();
      marco.setFromProjectionMatrix(proyecta.multiplyMatrices(camara.projectionMatrix, camara.matrixWorldInverse));
      sombras.needsUpdate = false; porDelante = true;
      for (const e of espejos) if (e.visible && e.layers.test(camara.layers) && marco.intersectsObject(e)) e.onBeforeRender(renderer, escena, camara, e.geometry, e.material as THREE.Material, null!);
      sombras.needsUpdate = pendiente; porDelante = false;
    };
    // Cada espejo se estrena aquí y no al llegar a la puerta
    for (const e of espejos) {
      conTienda(() => {
        const antes = e.visible, mira = new THREE.Vector3();
        sonda.fov = rec.tray.muestra(e === exterior.espejo ? 0.47 : 0.6, sonda.position, mira);
        sonda.lookAt(mira);
        sonda.updateProjectionMatrix();
        e.visible = true;
        ensayar(0);
        e.visible = antes;
      });
      await respirar(0);
    }

    interaccion.colocar(tienda.expuestas);
    encajar(tienda.raiz, tienda.expuestas.map((e) => e.malla));
    encajar(exterior.raiz);
    ver(llega, 0);
    volumen.removeFromParent();
    ciclo.proyectar();
    azogar();
    rec.limite = 1;
    cargar(100);
    ui.esperar(null);
    if (espera) { const p = espera; espera = 0; viajar(p); }
    marca('interior');
  }
  async function mejorar() {
    if (!equipo.modelo) return;
    exterior.precompilar(renderer, escena);
    await compilados(renderer);
    if (!await exterior.mejorar(renderer, escena, movil)) return;
    encajar(exterior.raiz);
    ciclo.proyectar();
    marca('modelo');
    await gsap.to(carga, { k: 0, duration: 1, delay: 0.1 });
  }
  // Mientras queden cosas por llegar no se mide el equipo: esos tirones pasan solos
  // Sin tienda, al menos el paseo hasta la puerta; el botón lo dice y pedirla otra vez reintenta
  const tienda = abrir().catch((e) => { console.error(e); fallida = true; espera = 0; rec.limite = HITO.entrada; ui.esperar('fallo'); });
  // El modelo espera a la tienda: es lo que se ha pedido, y en una red lenta sus 18 MB le quitarían el ancho de banda a la ropa
  void tienda.then(mejorar).finally(() => setTimeout(() => { completa = true; marca('definitiva'); }, 400));

  if (import.meta.env.DEV) {
    const { depurar } = await import('./depuracion');
    depurar({ escena, renderer, rec, colisiones, hora: () => reloj.hora });
    Object.assign(window, { cc: { calidad, get perfil() { return perfil; }, zonas, rec, renderer, escena, reloj, ciclo, ponerHora: (h: number) => reloj.fijar(h), post, luces, gsap, exterior, get interior() { return interior; }, exportar: async () => (await import('./exportar')).exportar(renderer, exterior.raiz) } });
  }
}

iniciar().catch((e) => {
  // Sin 3D queda lo esencial: las prendas, su precio y el enlace a la tienda
  console.warn(e);
  registrar('performance_error', { motivo: 'sin_webgl' });
  document.body.classList.add('sin3d');
  const p = document.createElement('p');
  p.className = 'fallo';
  p.textContent = 'Este navegador no puede abrir la vista 3D. Puedes activar la aceleración por hardware o probar con otro; mientras tanto, aquí están las prendas de la tienda.';
  const lista = crearColeccion();
  lista.prepend(p);
  lista.show();
});
