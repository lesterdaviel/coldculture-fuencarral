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

/**
 * Los shaders de una lista de objetos, sin repetir variantes y con un máximo de `cupo` a la vez: el controlador los reparte entre hilos, pero
 * pedirlos todos de golpe deja al navegador sin responder.
 */
export async function compilarSinParar(renderer: THREE.WebGLRenderer, raices: THREE.Object3D[], escena: THREE.Scene, cupo: () => number, hecho?: (k: number) => void) {
  const lista = new Map<string, THREE.Object3D>();
  for (const r of raices) r.traverse((x) => {
    const o = x as THREE.InstancedMesh;
    if (o.material) lista.set(`${(o.material as THREE.Material).uuid}${!!o.isInstancedMesh}${!!o.instanceColor}${o.receiveShadow}${Object.keys(o.geometry.attributes)}`, o);
  });
  for (const [i, o] of [...lista.values()].entries()) {
    hecho?.(i / lista.size);
    compilar(renderer, o, escena);
    await compilados(renderer, cupo());
    await respirar();
  }
  await compilados(renderer);
}

/**
 * three compila un material una vez por cada forma de dibujarlo: suelto, instanciado o instanciado con color propio. Las piezas que comparten
 * material pasan a la misma forma (una instancia en su sitio, color blanco): la primera visita compila menos y ningún fotograma
 * reevalúa el material al saltar de una forma a otra.
 */
export function unificar(objetos: THREE.Object3D[]) {
  const grupos = new Map<THREE.Material, THREE.InstancedMesh[]>();
  for (const o of objetos as THREE.InstancedMesh[]) if (o.isMesh && !Array.isArray(o.material)) grupos.set(o.material, [...(grupos.get(o.material) ?? []), o]);
  for (const g of grupos.values()) {
    // La ropa de los percheros lleva en cada instancia su hueco hasta la vecina: una suelta no lo tiene
    if (!g.some((o) => o.isInstancedMesh) || g.some((o) => o.geometry.hasAttribute('tope'))) continue;
    const color = g.some((o) => o.instanceColor);
    for (const o of g) {
      if (!o.isInstancedMesh) Object.assign(o, { isInstancedMesh: true, count: 1, instanceMatrix: new THREE.InstancedBufferAttribute(new Float32Array(new THREE.Matrix4().elements), 16), instanceColor: null, morphTexture: null });
      if (color) o.instanceColor ??= new THREE.InstancedBufferAttribute(new Float32Array(o.instanceMatrix.count * 3).fill(1), 3);
    }
  }
}

let desde = 0;
/** Devuelve el hilo al navegador si el trabajo en segundo plano lleva ya `ms` seguidos; sigue cuando la página está ociosa. */
export async function respirar(ms = 6) {
  if (performance.now() - desde < ms) return;
  await new Promise<void>((r) => { if ('requestIdleCallback' in window) requestIdleCallback(() => r(), { timeout: 120 }); else setTimeout(r, 16); });
  desde = performance.now();
}

/** Lo mismo para materiales de pantalla completa. */
export function compilarPlanos(renderer: THREE.WebGLRenderer, materiales: THREE.Material[]) {
  compilar(renderer, new THREE.Group().add(...materiales.map((m) => new THREE.Mesh(plano, m))));
}

/** Espera a que esté listo lo encargado, salvo `resto` programas como mucho. */
export async function compilados(renderer: THREE.WebGLRenderer, resto = 0) {
  const programas = () => (renderer.info.programs ?? []) as unknown as { isReady(): boolean }[];
  while (programas().filter((p) => !p.isReady()).length > resto) await new Promise((r) => setTimeout(r, 16));
}
