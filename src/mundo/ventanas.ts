// Interiores tras los vidrios: cada hueco es un plano que calcula la habitación que tiene detrás.
// El rayo de visión se cruza con las paredes de una caja virtual, así que hay paralaje real sin geometría.
import * as THREE from 'three';
import { malla } from '../recursos';
import vert from '../shaders/cuarto.vert?raw';
import frag from '../shaders/cuarto.frag?raw';

export const VIVIENDA = 0;

/** Un solo material para todos los huecos de la casa; `cycle.ts` mueve la hora y las luces. */
export const cuarto = new THREE.ShaderMaterial({
  name: 'cuarto', vertexShader: vert, fragmentShader: frag, fog: true,
  uniforms: {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    uLuces: { value: 0 }, uHora: { value: 12 }, uCielo: { value: new THREE.Color() },
  },
});

/** Hueco de `w` × `h` m apoyado en `y`. La semilla sale de la posición: cada vecino es siempre el mismo. */
export function pano(w: number, h: number, tipo: number, x: number, y: number, z: number, ry = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  const semilla = Math.abs((x * 12.9898 + y * 78.233 + z * 37.719) % 61) + 1;
  g.setAttribute('cuarto', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [w, h, tipo, semilla]), 4));
  const o = malla(g, cuarto, x, y + h / 2, z);
  o.rotation.y = ry;
  o.castShadow = o.receiveShadow = false;
  return o;
}
