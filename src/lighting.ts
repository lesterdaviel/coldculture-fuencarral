// Luces de la escena. Quién las enciende y a qué hora lo decide `cycle.ts`.
import * as THREE from 'three';
import { MEDIDAS } from './logica';
import { LAMPARA } from './materials';

/** Todo lo que puede dar sombra: la peana entera con el edificio. */
const TODO = new THREE.Box3(new THREE.Vector3(-5.6, -5.2, -17.9), new THREE.Vector3(5.6, MEDIDAS.cornisa + 2.6, 7.5));
const TIENDA = new THREE.Box3(new THREE.Vector3(-5.2, -0.4, -17.5), new THREE.Vector3(5.2, 4.8, 7.5));
/** Lo que se ve, y por tanto recibe sombra, en cada tramo del recorrido. Desde la acera también se ve la tienda, por los arcos. */
export const RECIBE = {
  maqueta: [TODO],
  fachada: [new THREE.Box3(new THREE.Vector3(-5.6, -0.4, -4), new THREE.Vector3(5.6, 14.5, 7.5)), TIENDA],
  tienda: [TIENDA],
};

export function crearLuces(escena: THREE.Scene, movil: boolean) {
  const sol = new THREE.DirectionalLight('#fff', 1);
  sol.castShadow = true;
  sol.shadow.autoUpdate = false; // solo cuando se mueve: las sombras de la tienda se rehacen aparte
  sol.shadow.mapSize.setScalar(movil ? 1024 : 2048);
  sol.target.position.set(0, 3, -4);
  // Rebote del cielo y de la calle al sol: cubre de forma continua lo que el entorno actualiza a pasos
  const cielo = new THREE.HemisphereLight('#fff', '#fff', 0);

  // Rebote de cada rótulo en la acera y farola de sodio
  const rojos = [-1.95, 1.95].map((x) => {
    const l = new THREE.PointLight('#ff9c86', 0, 10, 1.8);
    l.position.set(x, 2.75, 1);
    return l;
  });
  const farola = new THREE.PointLight('#fff', 0, 12, 1.8);
  farola.color.set(LAMPARA);
  farola.position.set(4.6, 3.4, 2.25);
  escena.add(sol, sol.target, cielo, ...rojos, farola);

  const cam = sol.shadow.camera, inv = new THREE.Matrix4(), enLuz = new THREE.Box3(), parte = new THREE.Box3();
  /** Apunta el sol y ciñe su cámara de sombra a lo visible, sin dejar fuera nada que proyecte hacia ello. */
  function encajar(dir: THREE.Vector3, recibe: THREE.Box3[], elevacion: number) {
    sol.position.copy(sol.target.position).addScaledVector(dir, 60);
    cam.position.copy(sol.position);
    cam.lookAt(sol.target.position);
    cam.updateMatrixWorld();
    inv.copy(cam.matrixWorld).invert();
    enLuz.makeEmpty();
    for (const b of recibe) enLuz.union(parte.copy(b).applyMatrix4(inv));
    // El tamaño va a saltos de medio metro: así el borde de la sombra no hormiguea mientras el sol avanza
    const lado = Math.ceil((Math.max(enLuz.max.x - enLuz.min.x, enLuz.max.y - enLuz.min.y) + 0.3) * 2) / 4;
    const x = (enLuz.max.x + enLuz.min.x) / 2, y = (enLuz.max.y + enLuz.min.y) / 2;
    cam.left = x - lado; cam.right = x + lado; cam.bottom = y - lado; cam.top = y + lado;
    enLuz.copy(TODO).applyMatrix4(inv);
    cam.near = Math.max(0.5, -enLuz.max.z - 0.5); cam.far = -enLuz.min.z + 0.5;
    cam.updateProjectionMatrix();
    // Con luz rasante cada texel cubre más superficie: el sesgo crece con el texel y con la inclinación, y la penumbra se abre
    const n = sol.shadow.mapSize.x, rasante = 1 - Math.min(1, Math.max(0, elevacion) / 35), texel = (2 * lado) / n;
    sol.shadow.normalBias = texel * (1.1 + 1.2 * rasante);
    sol.shadow.bias = -0.006 / (cam.far - cam.near);
    // En téxeles: con el mapa de 4096 el borde se afina, pero la penumbra conserva parte de su ancho
    sol.shadow.radius = (1.6 + 2.6 * rasante) * Math.max(1, Math.sqrt(n / 2048));
  }

  return {
    sol, cielo, rojos, farola, encajar,
    /** Lado del mapa de sombras del sol, sin pasar de lo que admite la gráfica. Hay que volver a proyectar. */
    sombra(lado: number) {
      sol.shadow.mapSize.setScalar(lado);
      sol.shadow.map?.dispose();
      sol.shadow.map = null;
    },
  };
}
