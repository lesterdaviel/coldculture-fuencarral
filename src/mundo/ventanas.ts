// Interiores tras los vidrios: cada hueco es un plano que calcula la habitación que tiene detrás.
// El rayo de visión se cruza con las paredes de una caja virtual, así que hay paralaje real sin geometría ni luces.
import * as THREE from 'three';
import { encendida, estancia, kelvin, type Estancia } from '../logica';
import { brisa } from '../materials';
import { malla } from '../recursos';
import vert from '../shaders/cuarto.vert?raw';
import frag from '../shaders/cuarto.frag?raw';

/** Huecos que caben en el shader; la casa tiene bastantes menos. */
const MAXIMO = 24;
const vecinos: { costumbres: Estancia; tono: THREE.Color }[] = [];

/** Un solo material para todos los huecos de la casa: la luz de cada uno viaja en `uLuz`. */
export const cuarto = new THREE.ShaderMaterial({
  name: 'cuarto', vertexShader: `#define HUECOS ${MAXIMO}\n${vert}`, fragmentShader: frag, fog: true,
  uniforms: {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uLuz: { value: Array.from({ length: MAXIMO }, () => new THREE.Color(0, 0, 0)) }, uCielo: { value: new THREE.Color() }, uBrisa: brisa,
  },
});

/** Hueco de `w` × `h` m apoyado en `y`. La semilla sale de la posición: cada vecino es siempre el mismo. */
export function pano(w: number, h: number, x: number, y: number, z: number, ry = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  const semilla = Math.abs((x * 12.9898 + y * 78.233 + z * 37.719) % 61) + 1;
  // Una vivienda por planta a la calle y otra al patio; `x` separa sus habitaciones
  const costumbres = estancia(Math.round(y) + (ry ? 40 : 0), Math.round(x));
  const n = vecinos.push({ costumbres, tono: new THREE.Color().setRGB(...kelvin(costumbres.kelvin)) }) - 1;
  g.setAttribute('cuarto', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [w, h, n, semilla]), 4));
  const o = malla(g, cuarto, x, y + h / 2, z);
  o.rotation.y = ry;
  o.castShadow = o.receiveShadow = false;
  return o;
}

/** Pone cada habitación como toca a esa hora. */
export function encenderVentanas(h: number, elevacion: number) {
  vecinos.forEach(({ costumbres: c, tono }, i) => (cuarto.uniforms.uLuz.value[i] as THREE.Color).copy(tono).multiplyScalar(1.9 * c.fuerza * encendida(h, elevacion, c)));
}
