import '@fontsource/anton/latin.css';
import '@fontsource-variable/inter/index.css';
import './style.css';
import * as THREE from 'three';
import gsap from 'gsap';
import { crearCiclo } from './cycle';
import { crearInteraccion } from './interaccion';
import { crearLuces } from './lighting';
import { suave, type Caja } from './logica';
import { int } from './materials';
import { crearTienda } from './mundo/store';
import { crearExterior } from './mundo/street';
import { crearPost } from './postprocessing';
import { crearEntorno } from './proceduralEnvironment';
import { hornear } from './proceduralTextures';
import { Recorrido } from './recorrido';
import { HITO, VOLUMENES } from './trayectoria';
import { crearUI } from './ui';

async function iniciar() {
  const lienzo = document.querySelector<HTMLCanvasElement>('#escena')!;
  // Las texturas de rótulos se pintan con estas fuentes: hay que esperarlas
  await Promise.all([document.fonts.load("900 40px 'Inter Variable'"), document.fonts.load('40px Anton')]);

  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: false, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // PCF suave: desde r182 sustituye a PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false;        // la escena es estática: solo se recalcula al cambiar la hora

  const escena = new THREE.Scene();
  const colisiones: Caja[] = [...VOLUMENES];
  const exterior = crearExterior(colisiones);
  const interior = crearTienda(colisiones);
  hornear(renderer, 0.5); // versión ligera; la de 1024 px se hornea ya con la escena en pantalla
  escena.add(exterior.raiz, interior.raiz);

  const sombras = () => { renderer.shadowMap.needsUpdate = true; };
  const entorno = crearEntorno(renderer, escena);
  const luces = crearLuces(escena);
  const aplicarHora = crearCiclo(renderer, escena, entorno, luces, (n) => { exterior.luces(n); interior.luces(n); });

  /* ---- Entornos de reflejo ---- */
  aplicarHora(21);
  interior.espejo.visible = false;
  sombras();
  // El interior se refleja a sí mismo: una captura desde la zona roja y otra desde la sala blanca
  const capturar = (z: number) => entorno.pmrem.fromScene(escena, 0.01, 0.1, 40, { position: new THREE.Vector3(0.6, 1.9, z) }).texture;
  const zonaRoja = capturar(-3.4), salaBlanca = capturar(-10.9);
  const rojos: THREE.Material[] = [int.rojo, int.rojoSuelo, int.rojoMate, int.carbono, int.goma];
  interior.raiz.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m?.isMeshStandardMaterial) return;
    m.envMap = rojos.includes(m) ? zonaRoja : salaBlanca;
    m.envMapIntensity = m.metalness === 1 ? 0.9 : 0.38;
  });

  // Un espejo nunca dibuja al otro: sin esto cada pasada lanzaría la siguiente
  const espejos = [interior.espejo, exterior.espejo];
  for (const e of espejos) {
    const pasada = e.onBeforeRender, otro = espejos.find((x) => x !== e)!;
    e.onBeforeRender = function (...a) {
      const v = otro.visible;
      otro.visible = false;
      pasada.apply(this, a);
      otro.visible = v;
    };
  }

  /* ---- Estado: la hora y el recorrido no se tocan entre sí ---- */
  const post = crearPost(renderer, escena);
  let hora = 19.5;

  const ponerHora = (h: number) => {
    hora = THREE.MathUtils.clamp(h, 0, 24);
    aplicarHora(hora);
    ui.ponerHora(hora);
    sombras();
  };

  const ui = crearUI({
    hora: ponerHora,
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
    if (o.tipo === 'tienda') return rec.ir(HITO.tienda);
    rec.elegir(o.prenda, () => {
      const d = ui.abrir(o.prenda.producto);
      rec.encuadrar(d.x, d.y);
    });
  });

  /* ---- Tamaño y resolución adaptativa ---- */
  const maxDpr = Math.min(devicePixelRatio, 2);
  // La maqueta y el interior tienen cargas distintas: cada zona recuerda la resolución que aguanta
  const zonas = [0, 1].map(() => ({ dpr: maxDpr, fija: false, previo: null as { media: number; dpr: number } | null }));
  let zona = zonas[0];
  function redimensionar() {
    renderer.setPixelRatio(zona.dpr);
    renderer.setSize(innerWidth, innerHeight, false);
    post.medir(innerWidth, innerHeight, zona.dpr);
    rec.redimensionar(innerWidth, innerHeight);
  }
  addEventListener('resize', redimensionar);
  redimensionar();
  ponerHora(hora);

  /** Todo lo que depende del punto del recorrido: detalle, reflejos, lente e interfaz. */
  const reflejo = (e: typeof interior.espejo, k: number) => {
    e.visible = k > 0;
    (e.material as THREE.ShaderMaterial).uniforms.uFuerza.value = k;
  };
  const carga = { k: 1 }; // funde la llegada del GLB
  let dibujado = -1;
  const situar = () => {
    const p = rec.progreso, z = rec.camara.position.z;
    exterior.detalle(Math.max(suave(0.28, 0.4, p), carga.k));
    // Cada reflejo repite la escena entera: se relevan ante la puerta para no pagar los dos a la vez
    reflejo(exterior.espejo, suave(0.33, 0.43, p) * (1 - suave(0.48, 0.525, p)));
    reflejo(interior.espejo, z > -7.5 ? suave(0.505, 0.55, p) : 0);
    if (p !== dibujado) ui.ponerProgreso(p);
    dibujado = p;
  };

  // Con el lienzo aún oculto se dibuja una vez cada reflejo: sus shaders quedan compilados antes de llegar a la puerta
  for (const p of [0.47, 0.6, 0]) {
    rec.progreso = rec.meta = p;
    rec.actualizar(0);
    situar();
    if (p) post.dibujar(rec.camara, 0);
  }

  let antes = performance.now(), suma = 0, cuadros = 0;
  renderer.setAnimationLoop((ahora) => {
    const ms = Math.max(0, ahora - antes); // la marca del primer fotograma puede ser anterior al arranque
    antes = ahora;
    const dt = Math.min(ms / 1000, 0.05);
    const nueva = zonas[+(rec.progreso > 0.42)];
    if (nueva !== zona) { const igual = nueva.dpr === zona.dpr; zona = nueva; suma = cuadros = 0; if (!igual) redimensionar(); }
    // Resolución adaptativa: baja un escalón si va lento y lo deshace si no sirvió (navegador limitado a 30 fps, CPU...)
    if (ms < 100) { suma += ms; cuadros++; }
    if (cuadros === 45) {
      const media = suma / 45, { previo } = zona;
      zona.previo = null;
      if (previo && media > previo.media * 0.93) { zona.dpr = previo.dpr; zona.fija = true; redimensionar(); }
      else if (!zona.fija && media > 21 && zona.dpr > 0.7) { zona.previo = { media, dpr: zona.dpr }; zona.dpr = Math.max(0.7, zona.dpr * 0.8); redimensionar(); }
      suma = cuadros = 0;
    }
    rec.actualizar(dt);
    situar();
    interior.animar(ahora / 1000);
    Object.assign(post.lente, rec.lente);
    post.dibujar(rec.camara, ahora / 1000);
    if (cuadros > 2 && rec.quieto) hornear(renderer, 1, 1);
    interaccion.actualizar();
  });
  document.body.classList.add('lista');
  rec.presentar();

  // Compila en segundo plano los materiales del interior; hasta entonces la cámara no pasa de la puerta
  void renderer.compileAsync(escena, rec.camara).finally(() => { rec.tope = 1; });

  // En móvil se queda la versión procedural: el modelo pesa demasiado para su conexión y su memoria
  if (!matchMedia('(pointer: coarse)').matches) void exterior.mejorar(renderer).then((si) => {
    if (!si) return;
    sombras();
    gsap.to(carga, { k: 0, duration: 1, delay: 0.1 });
  });

  if (import.meta.env.DEV) {
    const { depurar } = await import('./depuracion');
    depurar({ escena, renderer, rec, colisiones, hora: () => hora });
    Object.assign(window, { cc: { rec, renderer, escena, ponerHora, post, luces, gsap, exterior, interior, exportar: async () => (await import('./exportar')).exportar(renderer, exterior.raiz) } });
  }
}

iniciar().catch((e) => {
  console.error(e);
  const p = document.createElement('p');
  p.className = 'fallo';
  p.textContent = 'No se ha podido abrir la vista 3D. Activa la aceleración por hardware del navegador o prueba con otro que admita WebGL 2.';
  document.body.append(p);
});
