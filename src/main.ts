import '@fontsource/anton/latin.css';
import '@fontsource-variable/inter/index.css';
import './style.css';
import * as THREE from 'three';
import gsap from 'gsap';
import { compilados, compilar, compilarPlanos } from './compilar';
import { crearCiclo } from './cycle';
import { crearInteraccion } from './interaccion';
import { crearLuces } from './lighting';
import { Resolucion, dprMaqueta, suave, type Caja } from './logica';
import { Reloj } from './reloj';
import { ESTUDIO, diaSolar } from './solar';
import { brisa, int } from './materials';
import { cargarRopa } from './mundo/colgadas';
import { crearPolvo } from './mundo/polvo';
import { crearTienda } from './mundo/store';
import { crearExterior } from './mundo/street';
import { crearPost } from './postprocessing';
import { crearEntorno } from './proceduralEnvironment';
import { hornear, recetas } from './proceduralTextures';
import { Recorrido } from './recorrido';
import { HITO, VOLUMENES } from './trayectoria';
import { crearUI } from './ui';

async function iniciar() {
  const lienzo = document.querySelector<HTMLCanvasElement>('#escena')!;
  // Las texturas de rótulos se pintan con estas fuentes: hay que esperarlas. La ropa forma parte de la tienda desde el primer dibujo
  await Promise.all([document.fonts.load("900 40px 'Inter Variable'"), document.fonts.load('40px Anton'), cargarRopa()]);

  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // PCF suave: desde r182 sustituye a PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false;        // la escena es estática: solo se recalcula cuando se mueve el sol

  const escena = new THREE.Scene();
  const colisiones: Caja[] = [...VOLUMENES];
  const movil = matchMedia('(pointer: coarse)').matches;
  const exterior = crearExterior(colisiones, !movil);
  const interior = crearTienda(colisiones);
  const polvo = crearPolvo(movil ? 260 : 700), neon = { k: 0 }; // `neon`: el puntero está sobre la tienda
  escena.add(exterior.raiz, interior.raiz, polvo.puntos);

  // ?fecha=2027-12-21 enseña el sol real de ese día en Madrid; sin ella, la luz de estudio
  const pedida = new Date(`${new URLSearchParams(location.search).get('fecha')}T12:00:00Z`);
  const reloj = new Reloj(18.5, isNaN(+pedida) ? ESTUDIO : diaSolar(pedida));
  const entorno = crearEntorno(renderer, escena, movil);
  const luces = crearLuces(escena, movil);
  const ciclo = crearCiclo(renderer, escena, entorno, luces, (e) => {
    exterior.luces(e.luces, e.farola, e.tienda);
    exterior.asentar(e.intensidad, e.dia);
    interior.luces(e.luces, e.tienda, neon.k);
    polvo.aplicar(e);
  }, movil);

  const post = crearPost(renderer, escena);

  /* ---- Shaders: todos a la vez y antes del primer dibujo ---- */
  ciclo.aplicar(22, reloj.dia); // el entorno forma parte de cada variante: tiene que existir ya
  exterior.precompilar(renderer, escena);
  compilar(renderer, escena);
  compilarPlanos(renderer, [...recetas(), ...post.materiales]);
  await compilados(renderer);
  const MAPA_MAX = movil ? 1024 : 2048; // el muro lateral, el único de 2048, no llega a verse a esa resolución en un móvil
  hornear(renderer, 0.5, Infinity, MAPA_MAX); // versión ligera; la de 1024 px se hornea ya con la escena en pantalla

  /* ---- Entornos de reflejo ---- */
  interior.espejo.visible = interior.espejoPared.visible = false;
  // El interior se refleja a sí mismo: una captura desde la zona roja y otra desde la sala blanca
  const capturar = (z: number, x = 0.6, y = 1.9) => entorno.pmrem.fromScene(escena, 0.01, 0.1, 40, { position: new THREE.Vector3(x, y, z) }).texture;
  const zonaRoja = capturar(-3.4), salaBlanca = capturar(-10.9), delantePanel = capturar(-1.9, 2.2, 1.3); // la laca cóncava necesita ver el techo desde su sitio
  const rojos: THREE.Material[] = [int.rojo, int.rojoSuelo, int.rojoMate, int.carbono, int.cono, int.guardapolvo, int.aro, int.soporte, int.cable, int.goma];
  interior.raiz.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m?.isMeshStandardMaterial) return;
    m.envMap = m === int.laca || m === int.firma ? delantePanel : rojos.includes(m) ? zonaRoja : salaBlanca;
    m.envMapIntensity = m.metalness > 0.9 ? 0.9 : 0.38;
  });

  // Un espejo nunca dibuja al otro: sin esto cada pasada lanzaría la siguiente
  const espejos = [interior.espejo, exterior.espejo, interior.espejoPared];
  for (const e of espejos) {
    const pasada = e.onBeforeRender, vista = new THREE.Matrix4();
    let quieta = 0;
    e.onBeforeRender = function (...a) {
      // El de la pared solo se redibuja entero si la cámara se mueve; parada, una de cada ocho veces basta para el vaivén de la ropa
      if (e === interior.espejoPared) {
        if (vista.equals(a[2].matrixWorld) && ++quieta % (interior.fisica.viva ? 3 : 8)) return;
        vista.copy(a[2].matrixWorld);
      }
      const ocultos = [...espejos, ...(e === interior.espejoPared ? [exterior.raiz] : [])].filter((o) => o !== e && o.visible);
      for (const o of ocultos) o.visible = false;
      // En el agua de la calle la ropa del fondo es un borrón, y en el espejo queda a más de 6 m: basta con la versión ligera
      const lejos = e !== interior.espejo ? interior.lejos(Infinity) : null;
      pasada.apply(this, a);
      if (lejos !== null) interior.lejos(lejos);
      for (const o of ocultos) o.visible = true;
    };
  }

  /* ---- Estado: la hora y el recorrido no se tocan entre sí ---- */
  let pintada = -1;
  /** Lleva la hora del reloj a toda la escena y a la interfaz, una vez por fotograma y solo si ha cambiado. */
  const pintarHora = () => {
    if (pintada === reloj.version) return;
    pintada = reloj.version;
    ciclo.aplicar(reloj.hora, reloj.dia);
    ui.ponerHora(reloj.hora, reloj.dia, ciclo.estado.farola);
  };

  const ui = crearUI(reloj, {
    ir: (p) => rec.ir(p),
    fijar: (p) => rec.fijar(p),
    cerrada(devolverFoco) {
      const prenda = rec.prenda;
      rec.soltar();
      if (devolverFoco && prenda) interaccion.enfocar(prenda);
    },
  });

  // El recorrido termina ante la prenda del fondo, después de cruzar toda la tienda
  const destacada = interior.expuestas.find((e) => e.producto.lugar === 'fondo') ?? interior.expuestas[0];
  const rec = new Recorrido(lienzo, colisiones, destacada, { pulsar: (e) => interaccion.pulsar(e), cerrar: () => ui.cerrar() });

  const interaccion = crearInteraccion(lienzo, rec, interior.expuestas, colisiones, (o) => {
    // Desde la maqueta, hasta la puerta; ya en la puerta, adentro
    if (o.tipo === 'tienda') return rec.ir(rec.progreso < HITO.fachada ? HITO.entrada : HITO.tienda);
    rec.elegir(o.prenda, () => {
      const d = ui.abrir(o.prenda.producto);
      rec.encuadrar(d.x, d.y);
    });
  }, (si) => gsap.to(neon, { k: +si, duration: 0.5, ease: 'sine.inOut', overwrite: true, onUpdate: () => {
    exterior.acceso(neon.k);
    interior.luces(ciclo.estado.luces, ciclo.estado.tienda, neon.k);
  } }));

  /* ---- Tamaño y resolución adaptativa ---- */
  const nativo = Math.min(devicePixelRatio, 2);
  // El perfil lo decide lo que se mide, no el tipo de equipo: en escritorio se empieza por el intermedio y se sube si, con la maqueta
  // parada al máximo, sobra tiempo. Una vez bajado no se vuelve a subir: cambiar de sombras a cada rato se notaría más que no tenerlas
  const PERFILES = { ultra: { muestras: 16, sombra: 4096 }, alto: { muestras: 12, sombra: 2048 }, movil: { muestras: 8, sombra: 1024 } };
  let perfil: keyof typeof PERFILES = movil ? 'movil' : 'alto', bajado = movil;
  const calidad = (n: typeof perfil) => {
    perfil = n;
    post.acumular(PERFILES[n].muestras);
    luces.sombra(PERFILES[n].sombra);
    ciclo.proyectar();
    azogar();
  };
  // El espejo de la pared devuelve la ropa sin deformarla: con margen, a la resolución de la pantalla. Los suelos la emborronan y les basta con la suya
  const azogar = () => {
    const k = perfil === 'ultra' ? Math.min(1, 2048 / Math.max(innerWidth, innerHeight) / nativo) * nativo : 0;
    interior.espejoPared.getRenderTarget().setSize(k ? innerWidth * k : 1024, k ? innerHeight * k : 1024);
  };
  post.acumular(PERFILES[perfil].muestras);
  // Maqueta, calle e interior tienen cargas distintas: cada zona recuerda la resolución que aguanta
  // La maqueta tiene hierros, tejas y letras finas: en escritorio se dibuja al doble. La calle, con sus reflejos, cuesta más: 1,5. Ninguna baja de 1x
  const tope = () => movil ? nativo : dprMaqueta(innerWidth, innerHeight, nativo);
  const zonas = [new Resolucion(tope(), Math.min(1, nativo)), new Resolucion(movil ? nativo : Math.max(1.5, nativo), Math.min(1, nativo)), new Resolucion(nativo, 0.7)];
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
  const reflejo = (e: typeof interior.espejo, k: number) => {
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
    interior.lejos(p < 0.3 ? Infinity : z - (movil ? 8 : Math.max(8, (innerHeight * nativo) / 112))); // a esa distancia una prenda mide menos de 80 píxeles
    exterior.sombrear(1 - suave(0.18, 0.34, p));
    // El detalle lo decide el tamaño en pantalla, en píxeles por metro de fachada: un monitor de 4K pide las letras corpóreas y la piedra fina antes que un portátil
    const cam = rec.camara, ppm = (innerHeight * nativo) / 2 / Math.tan((cam.fov * Math.PI) / 360) / Math.hypot(cam.position.x, cam.position.y - 6, cam.position.z);
    if (exterior.rotular(1 - Math.max(suave(0.06, 0.16, p), suave(18.6, 32, ppm)))) ciclo.proyectar();
    // La portada se queda siempre con el modelo horneado, que trae la luz de la noche
    exterior.detalle(Math.max(suave(0.28, 0.4, p), Math.min(suave(66, 123, ppm), suave(0.16, 0.26, p)), carga.k));
    // Cada reflejo repite la escena entera: se relevan ante la puerta para no pagar los dos a la vez
    reflejo(exterior.espejo, suave(0.33, 0.43, p) * (1 - suave(0.48, 0.525, p)));
    reflejo(interior.espejo, z > -7.5 ? suave(0.505, 0.55, p) : 0);
    reflejo(interior.espejoPared, suave(0.58, 0.62, p));
    if (p !== dibujado) ui.ponerProgreso(p);
    dibujado = p;
  };

  // Con el lienzo aún oculto se dibuja una vez cada reflejo: sus texturas y sombras quedan listas antes de llegar a la puerta
  for (const p of [0.47, 0.6, 0]) {
    rec.progreso = rec.meta = p;
    rec.actualizar(0);
    situar();
    if (p) post.dibujar(rec.camara, 0);
  }

  const calma = matchMedia('(prefers-reduced-motion: reduce)');
  let antes = performance.now(), ahoraFue = reloj.hora, horneada = false, completa = movil;
  renderer.setAnimationLoop((ahora) => {
    const ms = Math.max(0, ahora - antes); // la marca del primer fotograma puede ser anterior al arranque
    antes = ahora;
    const dt = Math.min(ms / 1000, 0.05);
    const nueva = zonas[+(rec.progreso > 0.34) + +(rec.progreso > 0.56)];
    if (nueva !== zona) { const igual = nueva.dpr === zona.dpr; zona = nueva; zona.reiniciar(); if (!igual) escalar(); }
    // Mientras queden texturas o el modelo por llegar no se mide: esos tirones pasan solos
    if (ms < 100 && completa && (horneada || ahora > 20000)) {
      if (zona.medir(ms, rec.quieto, ahora)) escalar();
      if (!bajado && perfil === 'alto' && zona === zonas[0] && zona.firmes === 2) calidad('ultra');
      // Solo se aligera si la lentitud dura: los tirones del arranque no cuentan
      if (zona.lentas === 8 && perfil !== 'movil') { zona.lentas = 0; bajado = true; calidad(perfil === 'ultra' ? 'alto' : 'movil'); }
    }
    // La hora usa el tiempo real, no el recortado de la cámara: a 10 o a 144 fps el día dura lo mismo
    if (!document.hidden) reloj.avanzar(Math.min(ms / 1000, 1));
    pintarHora();
    // La imagen parada suma fotogramas. El día a su paso normal y la ropa que mece el aire caben en la suma; arrastrar la hora o rozar una prenda la acortan
    const salto = Math.abs(((ahoraFue - reloj.hora + 36) % 24) - 12), memoria = Math.min(Math.max(3, 0.5 / interior.fisica.prisa), 0.06 / Math.max(salto, 1e-6));
    ahoraFue = reloj.hora;
    rec.actualizar(dt);
    situar();
    interior.animar(ahora / 1000);
    if (!calma.matches) brisa.value = ahora / 1000;
    if (rec.progreso > 0.3 && interior.mecer(dt, rec.camara, interaccion.suelto, interaccion.alcanza, rec.elegida, rec.mando, calma.matches)) renderer.shadowMap.needsUpdate = true;
    Object.assign(post.lente, rec.lente);
    post.dibujar(rec.camara, ahora / 1000, memoria);
    if (rec.quieto && !horneada) horneada = !hornear(renderer, 1, 1, MAPA_MAX);
    interaccion.actualizar();
  });
  document.body.classList.add('lista');
  // El día echa a andar cuando termina la presentación
  rec.presentar(() => { reloj.activo = true; ui.refrescar(); });
  // Al volver a la pestaña el reloj sigue donde estaba, sin cobrarse el tiempo oculto
  document.addEventListener('visibilitychange', () => { antes = performance.now(); });

  // En móvil se queda la versión procedural: el modelo pesa demasiado para su conexión y su memoria
  if (!movil) void exterior.mejorar(renderer, escena).then((si) => {
    setTimeout(() => { completa = true; }, 1500); // tras el fundido, en el que se dibujan los dos a la vez
    if (!si) return;
    ciclo.proyectar();
    gsap.to(carga, { k: 0, duration: 1, delay: 0.1 });
  });

  if (import.meta.env.DEV) {
    const { depurar } = await import('./depuracion');
    depurar({ escena, renderer, rec, colisiones, hora: () => reloj.hora });
    Object.assign(window, { cc: { calidad, get perfil() { return perfil; }, zonas, rec, renderer, escena, reloj, ciclo, ponerHora: (h: number) => reloj.fijar(h), post, luces, gsap, exterior, interior, exportar: async () => (await import('./exportar')).exportar(renderer, exterior.raiz) } });
  }
}

iniciar().catch((e) => {
  console.error(e);
  const p = document.createElement('p');
  p.className = 'fallo';
  p.textContent = 'No se ha podido abrir la vista 3D. Activa la aceleración por hardware del navegador o prueba con otro que admita WebGL 2.';
  document.body.append(p);
});
