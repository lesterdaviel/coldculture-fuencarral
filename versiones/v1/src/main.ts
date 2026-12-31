import '@fontsource/anton/latin.css';
import '@fontsource-variable/inter/index.css';
import './style.css';
import * as THREE from 'three';
import gsap from 'gsap';
import { Camara, type Modo } from './camara';
import { crearCiclo, entornoCielo } from './ciclo';
import { crearInteraccion } from './interaccion';
import { crearExterior } from './mundo/exterior';
import { crearInterior, type Expuesta } from './mundo/interior';
import { int } from './recursos';
import { crearUI } from './ui';
import type { Caja } from './logica';

const VISTAS = {
  calle: { pos: new THREE.Vector3(0.3, 1.7, 7.6), mira: new THREE.Vector3(0, 2.75, 0) },
  tienda: { pos: new THREE.Vector3(2.3, 1.7, -1.5), mira: new THREE.Vector3(-1.5, 1.55, -5) },
};

async function iniciar() {
  const lienzo = document.querySelector<HTMLCanvasElement>('#escena')!;
  // Las texturas de rótulos se pintan con estas fuentes: hay que esperarlas
  await Promise.all([document.fonts.load("900 40px 'Inter Variable'"), document.fonts.load('40px Anton')]);

  const renderer = new THREE.WebGLRenderer({ canvas: lienzo, antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap; // PCF suave: desde r182 sustituye a PCFSoftShadowMap
  renderer.shadowMap.autoUpdate = false;        // la escena es estática: solo se recalcula al cambiar la hora
  renderer.transmissionResolutionScale = 0.6;

  const escena = new THREE.Scene();
  const colisiones: Caja[] = [];
  const exterior = crearExterior(colisiones);
  const interior = crearInterior(colisiones);
  escena.add(exterior.raiz, interior.raiz);

  const sombras = () => { renderer.shadowMap.needsUpdate = true; };
  const ciclo = crearCiclo(escena, (n) => { exterior.luces(n); interior.luces(n); });

  /* ---- Entornos de reflejo ---- */
  const pmrem = new THREE.PMREMGenerator(renderer);
  escena.environment = entornoCielo(pmrem);
  ciclo.aplicar(21);
  interior.espejo.visible = false;
  sombras();
  // El interior se refleja a sí mismo: una captura desde la zona roja y otra desde la sala blanca
  const capturar = (z: number) => pmrem.fromScene(escena, 0.01, 0.1, 40, { position: new THREE.Vector3(0.6, 1.9, z) }).texture;
  const zonaRoja = capturar(-3.4), salaBlanca = capturar(-10.9);
  for (const m of Object.values(int)) {
    m.envMap = m === int.rojo || m === int.rojoSuelo || m === int.rojoMate ? zonaRoja : salaBlanca;
    m.envMapIntensity = m === int.cromo || m === int.acero ? 1 : 0.42;
  }
  pmrem.dispose();

  // En la pasada del espejo sobran las lunas: su transmisión costaría otra pasada más
  const pasada = interior.espejo.onBeforeRender;
  interior.espejo.onBeforeRender = function (...a) {
    for (const l of exterior.lunas) l.visible = false;
    pasada.apply(this, a);
    for (const l of exterior.lunas) l.visible = true;
  };

  /* ---- Estado ---- */
  let hora = 19.5;
  let abierta: Expuesta | null = null;

  const ponerHora = (h: number) => {
    hora = camara.hora = THREE.MathUtils.clamp(h, 0, 24);
    ciclo.aplicar(hora);
    ui.ponerHora(hora);
    sombras();
  };

  const ui = crearUI({
    hora: ponerHora,
    ir,
    cerrada(devolverFoco) {
      if (devolverFoco && abierta) interaccion.enfocar(abierta);
      abierta = null;
      camara.encuadrar(0, 0);
    },
  });

  const camara = new Camara(lienzo, colisiones, {
    // Girar la maqueta es mover el día; al pasar de medianoche vuelve a empezar
    girar: (dh) => {
      const h = hora + dh;
      camara.vuelta(h < 0 ? 1 : h > 24 ? -1 : 0);
      ponerHora(((h % 24) + 24) % 24);
    },
    pulsar: (e) => interaccion.pulsar(e),
    cambioModo(m) {
      ui.ponerModo(m);
      dpr = maxDpr; // cada vista tiene su propia carga: se vuelve a medir
      fija = false;
      previo = null;
      redimensionar();
    },
    pieDeCalle(si) {
      exterior.vecinos.visible = true;
      interior.espejo.visible = si;
      if (si) exterior.seccion(false);
      // La calle se levanta del suelo como un libro desplegable
      gsap.to(exterior.vecinos.scale, {
        y: si ? 1 : 0.001, duration: 0.8, ease: si ? 'power3.out' : 'power2.in', onUpdate: sombras,
        onComplete: () => {
          exterior.vecinos.visible = si;
          if (!si) exterior.seccion(true);
          sombras();
        },
      });
      gsap.to(ciclo.niebla, { density: si ? 0.03 : 0, duration: 0.8 });
    },
  });
  exterior.vecinos.scale.y = 0.001;

  function ir(m: Modo) {
    ui.cerrar();
    interaccion.ocultar();
    void camara.volar(m === 'diorama' ? { modo: m } : { modo: m, ...VISTAS[m] });
  }

  const interaccion = crearInteraccion(lienzo, camara, interior.expuestas, colisiones, (o) => {
    if (o.tipo === 'tienda') return ir('tienda');
    const { producto, vista, centro } = o.prenda;
    void camara.volar({
      modo: vista.z > 0 ? 'calle' : 'tienda', pos: vista, mira: centro,
      alLlegar() {
        abierta = o.prenda;
        const d = ui.abrir(producto);
        camara.encuadrar(d.x, d.y);
      },
    });
  });

  /* ---- Tamaño y resolución adaptativa ---- */
  const maxDpr = Math.min(devicePixelRatio, 2);
  let dpr = maxDpr;
  let fija = false;
  let previo: { media: number; dpr: number } | null = null;
  function redimensionar() {
    renderer.setPixelRatio(dpr);
    renderer.setSize(innerWidth, innerHeight, false);
    camara.redimensionar(innerWidth, innerHeight);
  }
  addEventListener('resize', redimensionar);

  ui.ponerModo('diorama');
  redimensionar();
  // Compila ya los materiales de la calle, para que el primer vuelo no dé un tirón
  exterior.vecinos.visible = true;
  renderer.compile(escena, camara.persp);
  exterior.vecinos.visible = false;
  ponerHora(hora);

  let antes = performance.now(), suma = 0, cuadros = 0;
  renderer.setAnimationLoop((ahora) => {
    const ms = ahora - antes;
    antes = ahora;
    const dt = Math.min(ms / 1000, 0.05);
    // Resolución adaptativa: baja un escalón si va lento y lo deshace si no sirvió (navegador limitado a 30 fps, CPU...)
    if (ms < 100 && !camara.volando) { suma += ms; cuadros++; }
    if (cuadros === 45) {
      const media = suma / 45;
      if (previo && media > previo.media * 0.93) { dpr = previo.dpr; fija = true; previo = null; redimensionar(); }
      else if (!fija && media > 21 && dpr > 0.7) { previo = { media, dpr }; dpr = Math.max(0.7, dpr * 0.8); redimensionar(); }
      else previo = null;
      suma = cuadros = 0;
    }
    camara.actualizar(dt);
    interior.animar(ahora / 1000);
    renderer.render(escena, camara.activa);
    interaccion.actualizar(abierta?.producto.id ?? null);
  });
  document.body.classList.add('lista');

  if (import.meta.env.DEV) Object.assign(window, { cc: { camara, renderer, escena, ponerHora, ir } });
}

iniciar().catch((e) => {
  console.error(e);
  const p = document.createElement('p');
  p.className = 'fallo';
  p.textContent = 'No se ha podido abrir la vista 3D. Activa la aceleración por hardware del navegador o prueba con otro que admita WebGL 2.';
  document.body.append(p);
});
