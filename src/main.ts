import '@fontsource/anton/latin.css';
import './style.css';
import * as THREE from 'three';
import gsap from 'gsap';
import { compilados, compilarPlanos, compilarSinParar, respirar } from './compilar';
import { crearCiclo } from './cycle';
import { crearInteraccion } from './interaccion';
import { crearLuces } from './lighting';
import { Resolucion, dprMaqueta, equipar, suave, type Caja } from './logica';
import { Reloj } from './reloj';
import { ESTUDIO, diaSolar } from './solar';
import { brisa, int, techo } from './materials';
import { crearFocos, crearVolumen } from './mundo/local';
import { crearPolvo } from './mundo/polvo';
import type { crearTienda } from './mundo/store';
import { crearBruma, crearExterior } from './mundo/street';
import { crearPost } from './postprocessing';
import { crearEntorno } from './proceduralEnvironment';
import { hornear, recetas, usadas } from './proceduralTextures';
import { Recorrido } from './recorrido';
import { HITO, VOLUMENES } from './trayectoria';
import { crearUI } from './ui';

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
  lienzo.addEventListener('webglcontextlost', () => { sessionStorage.setItem('caida', '1'); document.body.classList.remove('lista'); });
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
  const pedida = new Date(`${new URLSearchParams(location.search).get('fecha')}T12:00:00Z`);
  const reloj = new Reloj(18.5, isNaN(+pedida) ? ESTUDIO : diaSolar(pedida));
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
  ciclo.aplicar(reloj.hora, reloj.dia); // el entorno forma parte de cada variante: tiene que existir ya
  marca('exterior'); cargar(6);
  const aLaVista: THREE.Object3D[] = [];
  escena.traverseVisible((o) => { if (material(o) && o.layers.mask === 1) aLaVista.push(o); });
  const calle = usadas(aLaVista.map((o) => material(o)!));
  compilarPlanos(renderer, recetas(calle));
  await compilarSinParar(renderer, aLaVista, escena, () => 16);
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
  const ir = (p: number) => {
    if (fallida && p > rec.limite) { sessionStorage.setItem('pedido', String(p)); return location.reload(); }
    espera = p > rec.limite ? p : 0;
    ui.esperar(espera ? cargado : null);
    if (!espera) rec.ir(p);
  };
  avisar = (k) => { if (espera) ui.esperar(k); };

  const ui = crearUI(reloj, {
    ir,
    fijar: (p) => rec.fijar(p),
    cerrada(devolverFoco) {
      const prenda = rec.prenda;
      rec.soltar();
      if (devolverFoco && prenda) interaccion.enfocar(prenda);
    },
  });

  const rec = new Recorrido(lienzo, colisiones, { pulsar: (e) => interaccion.pulsar(e), cerrar: () => ui.cerrar(), usar: (g) => ui.usar(g) });

  const interaccion = crearInteraccion(lienzo, rec, colisiones, (o) => {
    // Desde la maqueta, hasta la puerta; ya en la puerta, adentro
    if (o.tipo === 'tienda') return ir(rec.progreso < HITO.fachada ? HITO.entrada : HITO.tienda);
    rec.elegir(o.prenda, () => {
      const d = ui.abrir(o.prenda.producto);
      rec.encuadrar(d.x, d.y);
    });
  }, (si) => gsap.to(neon, { k: +si, duration: 0.5, ease: 'sine.inOut', overwrite: true, onUpdate: () => {
    exterior.acceso(neon.k);
    interior?.luces(ciclo.estado.luces, ciclo.estado.tienda, neon.k);
  } }));

  /* ---- Tamaño y resolución adaptativa ---- */
  let nativo = Math.min(devicePixelRatio, 2);
  // El perfil lo decide lo que se mide, no el tipo de equipo: se empieza por uno prudente y se sube si, con la maqueta parada al máximo,
  // sobra tiempo. Una vez bajado no se vuelve a subir: cambiar de sombras a cada rato se notaría más que no tenerlas
  const PERFILES = {
    ultra: { muestras: 16, sombra: 4096, menos: 'alto' }, alto: { muestras: 12, sombra: 2048, menos: 'movil' },
    premium: { muestras: 12, sombra: 2048, menos: 'movil' }, movil: { muestras: 8, sombra: 1024, menos: 'basico' }, basico: { muestras: 4, sombra: 1024, menos: '' },
  } as const;
  let perfil: keyof typeof PERFILES = equipo.perfil, bajado = perfil === 'basico';
  const calidad = (n: typeof perfil) => {
    perfil = n;
    post.acumular(PERFILES[n].muestras);
    luces.sombra(PERFILES[n].sombra);
    ciclo.proyectar();
    azogar();
    if (!movil) return;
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
  post.acumular(PERFILES[perfil].muestras);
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
  addEventListener('resize', () => { zonas[0].limitar(tope()); redimensionar(); azogar(); });
  redimensionar();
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
  let dibujado = -1;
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
    interior?.lejos(p < 0.3 ? Infinity : z - (movil ? 8 : Math.max(8, (innerHeight * nativo) / 112))); // a esa distancia una prenda mide menos de 80 píxeles
    exterior.sombrear(1 - suave(0.18, 0.34, p));
    // El detalle lo decide el tamaño en pantalla, en píxeles por metro de fachada: un monitor de 4K pide las letras corpóreas y la piedra fina antes que un portátil
    const cam = rec.camara, ppm = (innerHeight * nativo) / 2 / Math.tan((cam.getEffectiveFOV() * Math.PI) / 360) / Math.hypot(cam.position.x, cam.position.y - 6, cam.position.z);
    if (exterior.rotular(1 - Math.max(suave(0.06, 0.16, p), suave(18.6, 32, ppm)))) ciclo.proyectar();
    // La portada se queda siempre con el modelo horneado, que trae la luz de la noche
    exterior.detalle(Math.max(suave(0.28, 0.4, p), Math.min(suave(66, 123, ppm), suave(0.16, 0.26, p)), carga.k));
    // Cada reflejo repite la escena entera: se relevan ante la puerta para no pagar los dos a la vez. Fuera de cuadro no cuestan nada
    reflejo(exterior.espejo, suave(0.33, 0.43, p) * (1 - suave(0.48, 0.525, p)));
    if (interior) { reflejo(interior.espejo, suave(0.505, 0.55, p)); reflejo(interior.espejoPared, suave(0.58, 0.62, p)); }
    if (p !== dibujado) ui.ponerProgreso(p);
    dibujado = p;
  };

  const calma = matchMedia('(prefers-reduced-motion: reduce)');
  let antes = performance.now(), ahoraFue = reloj.hora, horneada = false, completa = false, turno = 0;
  renderer.setAnimationLoop((ahora) => {
    const ms = Math.max(0, ahora - antes); // la marca del primer fotograma puede ser anterior al arranque
    antes = ahora;
    const dt = Math.min(ms / 1000, 0.05);
    const nueva = zonas[+(rec.progreso > 0.34) + +(rec.progreso > 0.56)];
    if (nueva !== zona) { const igual = nueva.dpr === zona.dpr; zona = nueva; zona.reiniciar(); if (!igual) escalar(); }
    // Mientras queden texturas o el modelo por llegar no se mide: esos tirones pasan solos
    if (ms < 100 && completa && (horneada || ahora > 20000)) {
      if (zona.medir(ms, rec.quieto, ahora)) escalar();
      if (!bajado && (perfil === 'alto' || perfil === 'movil') && zona === zonas[0] && zona.firmes === 2) calidad(perfil === 'alto' ? 'ultra' : 'premium');
      // Solo se aligera si la lentitud dura: los tirones del arranque no cuentan
      const { menos } = PERFILES[perfil];
      if (zona.lentas === 8 && menos) { zona.lentas = 0; bajado = true; calidad(menos); }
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
  });
  // El primer dibujo, el que lo sube todo a la gráfica, ocurre con la imagen de portada delante: el relevo ya va fluido
  await new Promise((r) => requestAnimationFrame(r));
  document.body.classList.add('lista');
  marca('interactiva'); cargar(10);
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

    // Un espejo nunca dibuja al otro: sin esto cada pasada lanzaría la siguiente
    for (const e of espejos) {
      const pasada = e.onBeforeRender, vista = new THREE.Matrix4(), lente = new THREE.Matrix4();
      let quieta = 0;
      e.onBeforeRender = function (...a) {
        // El de la pared solo se redibuja entero si la cámara se mueve; parada, una de cada ocho veces basta para el vaivén de la ropa
        if (e === espejoPared) {
          if (vista.equals(a[2].matrixWorld) && lente.equals(a[2].projectionMatrix) && ++quieta % (tienda.fisica.viva ? 3 : 8)) return;
          vista.copy(a[2].matrixWorld); lente.copy(a[2].projectionMatrix);
        }
        const ocultos = [...espejos, ...(e === espejoPared ? [exterior.raiz] : [])].filter((o) => o !== e && o.visible);
        for (const o of ocultos) o.visible = false;
        // En el agua de la calle la ropa del fondo es un borrón, y en el espejo queda a más de 6 m: basta con la versión ligera
        const lejos = e !== espejo ? tienda.lejos(Infinity) : null;
        pasada.apply(this, a);
        if (lejos !== null) tienda.lejos(lejos);
        for (const o of ocultos) o.visible = true;
      };
    }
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
    ver(llega, 0);
    volumen.removeFromParent();
    ciclo.proyectar();
    azogar();
    rec.limite = 1;
    cargar(100);
    ui.esperar(null);
    if (espera) { const p = espera; espera = 0; rec.ir(p); }
    marca('interior');
  }
  async function mejorar() {
    if (!equipo.modelo) return;
    exterior.precompilar(renderer, escena);
    await compilados(renderer);
    if (!await exterior.mejorar(renderer, escena, movil)) return;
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
  console.error(e);
  const p = document.createElement('p');
  p.className = 'fallo';
  p.textContent = 'No se ha podido abrir la vista 3D. Activa la aceleración por hardware del navegador o prueba con otro que admita WebGL 2.';
  document.body.append(p);
});
