// Ciclo de 24 horas: un solo punto que lleva la hora a sol, sombras, cielo, exposición, rótulos, ventanas, farola y charcos.
import * as THREE from 'three';
import { RECIBE, type crearLuces } from './lighting';
import { crearEstado, estadoHora } from './logica';
import { cuarto } from './mundo/ventanas';
import type { crearEntorno } from './proceduralEnvironment';
import type { DiaSolar } from './solar';

// Con comas: el navegador y THREE.Color entienden así el mismo texto
const css = (c: readonly number[]) => `rgb(${c.join(', ')})`;

export function crearCiclo(
  renderer: THREE.WebGLRenderer, escena: THREE.Scene, entorno: ReturnType<typeof crearEntorno>,
  luces: ReturnType<typeof crearLuces>, encender: (n: number) => void, movil: boolean,
) {
  const { sol, cielo, rojos, farola } = luces, raiz = document.documentElement.style;
  const e = crearEstado(), dir = new THREE.Vector3(), ultima = new THREE.Vector3();
  // El mapa se rehace cuando el sol se ha movido lo que se nota en pantalla: unos dos centímetros de sombra en el alero
  const umbral = Math.cos(((movil ? 0.16 : 0.07) * Math.PI) / 180);
  let recibe = RECIBE.maqueta, fondo = '', letra = '', tinta = '', encendido = -1;

  const proyectar = () => {
    ultima.copy(dir);
    luces.encajar(dir, recibe, e.elevacion);
    renderer.shadowMap.needsUpdate = true;
  };

  return {
    estado: e,
    /** Vuelve a dibujar las sombras: ha cambiado la geometría o el tamaño del mapa. */
    proyectar,
    /** Ciñe las sombras al tramo del recorrido que se está viendo. */
    ver(zona: keyof typeof RECIBE) {
      if (recibe === RECIBE[zona]) return;
      recibe = RECIBE[zona];
      proyectar();
    },
    aplicar(h: number, d: DiaSolar) {
      estadoHora(h, d, e);
      dir.fromArray(e.dir);
      sol.color.setRGB(...e.sol);
      sol.intensity = e.intensidad;
      if (e.intensidad > 0 && dir.dot(ultima) < umbral) proyectar();
      entorno.aplicar(e);
      // El cielo nocturno real es casi negro: se levanta como haría la exposición de una cámara
      escena.environmentIntensity = 0.95 + (1 - e.dia) * 1.2;
      renderer.toneMappingExposure = 1 + (1 - e.dia) * 0.14; // el ojo se abre un poco al caer la luz
      cielo.color.setRGB(...e.horizonte);
      // El suelo devuelve luz solo si el sol le llega: más cuanto más alto está
      cielo.groundColor.setRGB(...e.sol).multiplyScalar(0.5 * (e.intensidad / 5.2) * Math.max(0, dir.y));
      cielo.intensity = 0.12 + 0.4 * e.dia;
      for (const l of rojos) l.intensity = e.luces * 5.5;
      farola.intensity = e.luces * 16;
      // Ventanas de la casa: la hora decide quién sigue despierto y el cielo, la luz que entra
      cuarto.uniforms.uHora.value = h;
      cuarto.uniforms.uCielo.value.setRGB(...e.horizonte).multiplyScalar(0.25 + 0.75 * e.dia);
      if (e.luces !== encendido) encender((encendido = e.luces));
      // Estilos de la página: solo cuando el color, en 8 bits, cambia de verdad
      const f = css(e.fondo), l = css(e.letra);
      if (f !== fondo) raiz.setProperty('--fondo', (fondo = f));
      if (l !== letra) raiz.setProperty('--letra', (letra = l));
      if (e.tinta !== tinta) raiz.setProperty('--tinta', (tinta = e.tinta));
    },
  };
}
