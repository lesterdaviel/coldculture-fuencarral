// Compilación de shaders en paralelo. Si un material llega sin compilar a su primer dibujo, la página se para hasta tenerlo:
// aquí se piden todos de una vez y se espera sin bloquear.
import * as THREE from 'three';

// Todo se dibuja en destinos intermedios (posproceso, reflejos): compilar para la pantalla daría variantes que nadie usa
const destino = new THREE.WebGLRenderTarget(1, 1);
const plano = new THREE.PlaneGeometry().deleteAttribute('normal'); // como FullScreenQuad: las normales cambian la variante
const camara = new THREE.PerspectiveCamera();

/** Encarga los shaders de `objeto` tal como se verán dentro de `escena`, con sus luces y su entorno. */
export function compilar(renderer: THREE.WebGLRenderer, objeto: THREE.Object3D, escena?: THREE.Scene) {
  const antes = renderer.getRenderTarget();
  renderer.setRenderTarget(destino);
  renderer.compile(objeto, camara, escena);
  renderer.setRenderTarget(antes);
}

/** Lo mismo para materiales de pantalla completa. */
export function compilarPlanos(renderer: THREE.WebGLRenderer, materiales: THREE.Material[]) {
  compilar(renderer, new THREE.Group().add(...materiales.map((m) => new THREE.Mesh(plano, m))));
}

/** Espera a que esté listo todo lo encargado. */
export async function compilados(renderer: THREE.WebGLRenderer) {
  const programas = () => (renderer.info.programs ?? []) as unknown as { isReady(): boolean }[];
  while (programas().some((p) => !p.isReady())) await new Promise((r) => setTimeout(r, 16));
}
