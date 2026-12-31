// Ciclo de 24 horas: un solo punto que lleva la hora a sol, sombras, cielo, exposición, rótulos, ventanas, farola y charcos.
import * as THREE from 'three';
import { RECIBE, type crearLuces } from './lighting';
import { crearEstado, estadoHora, type EstadoHora } from './logica';
import { cuarto, encenderVentanas } from './mundo/ventanas';
import type { crearEntorno } from './proceduralEnvironment';
import type { DiaSolar } from './solar';

// Con comas: el navegador y THREE.Color entienden así el mismo texto
const css = (c: readonly number[]) => `rgb(${c.join(', ')})`;

/** Luz que devuelve el papel marfil de la portada. */
const PAPEL = new THREE.Color('#fff1dd');

export function crearCiclo(
  renderer: THREE.WebGLRenderer, escena: THREE.Scene, entorno: ReturnType<typeof crearEntorno>,
  luces: ReturnType<typeof crearLuces>, encender: (e: EstadoHora) => void, movil: boolean,
) {
  const { sol, cielo, rojos, farola } = luces, raiz = document.documentElement.style;
  const e = crearEstado(), dir = new THREE.Vector3(), ultima = new THREE.Vector3();
  // El mapa se rehace cuando el sol se ha movido lo que se nota en pantalla: unos dos centímetros de sombra en el alero
  const umbral = Math.cos(((movil ? 0.16 : 0.07) * Math.PI) / 180);
  let recibe = RECIBE.maqueta, fondo = '', acento = '', tinta = '';

  const proyectar = () => {
    ultima.copy(dir);
    luces.encajar(dir, recibe, e.elevacion);
    renderer.shadowMap.needsUpdate = true;
  };

  // En la portada la maqueta está en un estudio: de día, un relleno suave abre las caras en sombra. Es la misma luz de cielo, inclinada.
  // Con la luz de estudio llega por la derecha, enfrente de la principal; con el sol real, por la izquierda y más fuerte, que la fachada queda a contraluz
  let vitrina = 0, estudio = 0;
  const rellenar = () => {
    const v = vitrina * e.dia, n = vitrina - v;
    cielo.color.setRGB(...e.horizonte).lerp(PAPEL, 0.75 * v + 0.16 * n);
    // De noche, el azul del cielo abre los negros; en el estudio, un relleno más neutro deja leer la fachada apagada
    cielo.intensity = 0.55 - 0.03 * e.dia + (2.1 - 0.7 * estudio) * v + 1.1 * n;
    cielo.position.set((estudio - 0.45) * v, 1 - 0.4 * v, 0.8 * v);
  };

  return {
    estado: e,
    /** `k`: 1 en la portada, 0 desde la calle. */
    exponer(k: number) { if (k !== vitrina) { vitrina = k; rellenar(); } },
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
      estudio = d.estudio;
      dir.fromArray(e.dir);
      sol.color.setRGB(...e.sol);
      sol.intensity = e.intensidad;
      if (e.intensidad > 0 && dir.dot(ultima) < umbral) proyectar();
      entorno.aplicar(e);
      // El cielo nocturno real es casi negro: se levanta como haría la exposición de una cámara
      escena.environmentIntensity = 0.95 + (1 - e.dia) * 1.2;
      renderer.toneMappingExposure = 1 + (1 - e.dia) * 0.14; // el ojo se abre un poco al caer la luz
      rellenar();
      // El suelo devuelve luz solo si el sol le llega: más cuanto más alto está
      cielo.groundColor.setRGB(...e.sol).multiplyScalar(0.5 * (e.intensidad / 5.2) * Math.max(0, dir.y));
      for (const l of rojos) l.intensity = e.luces * 5.5;
      farola.intensity = e.farola * 16;
      // Ventanas de la casa: cada vecino decide cuándo enciende y el cielo, la luz que entra
      encenderVentanas(h, e.elevacion);
      cuarto.uniforms.uCielo.value.setRGB(...e.horizonte).multiplyScalar(0.5 + 0.5 * e.dia);
      encender(e);
      // Estilos de la página: solo cuando el color, en 8 bits, cambia de verdad
      const f = css(e.fondo);
      if (f !== fondo) raiz.setProperty('--fondo', (fondo = f));
      if (e.acento !== acento) raiz.setProperty('--acento', (acento = e.acento));
      if (e.tinta !== tinta) raiz.setProperty('--tinta', (tinta = e.tinta));
    },
  };
}
