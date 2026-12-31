// Ciclo de 24 horas: un solo punto que lleva la hora a sol, cielo, exposición, rótulos, ventanas, farola y charcos.
import * as THREE from 'three';
import type { crearLuces } from './lighting';
import { estadoHora } from './logica';
import { cuarto } from './mundo/ventanas';
import type { crearEntorno } from './proceduralEnvironment';

// Con comas: el navegador y THREE.Color entienden así el mismo texto
const css = (c: readonly number[]) => `rgb(${c.join(', ')})`;

export function crearCiclo(
  renderer: THREE.WebGLRenderer, escena: THREE.Scene, entorno: ReturnType<typeof crearEntorno>,
  { sol, rojos, farola }: ReturnType<typeof crearLuces>, encender: (n: number) => void,
) {
  const raiz = document.documentElement.style;
  return (h: number) => {
    const e = estadoHora(h);
    sol.position.copy(sol.target.position).addScaledVector(new THREE.Vector3(...e.dir), 55);
    sol.color.setRGB(...e.sol);
    sol.intensity = e.intensidad;
    entorno.aplicar(h, e);
    // El cielo nocturno real es casi negro: se levanta como haría la exposición de una cámara
    escena.environmentIntensity = 1.05 + (1 - e.dia) * 1.1;
    renderer.toneMappingExposure = 1.0 + (1 - e.dia) * 0.14; // el ojo se abre un poco al caer la luz
    for (const l of rojos) l.intensity = e.luces * 5.5;
    farola.intensity = e.luces * 16;
    // Ventanas de la casa: la hora decide quién sigue despierto y el cielo, la luz que entra
    cuarto.uniforms.uHora.value = h;
    cuarto.uniforms.uCielo.value.setRGB(...e.horizonte).multiplyScalar(0.25 + 0.75 * e.dia);
    encender(e.luces);
    raiz.setProperty('--fondo', css(e.fondo));
    raiz.setProperty('--letra', css(e.letra));
    raiz.setProperty('--tinta', e.tinta);
  };
}
