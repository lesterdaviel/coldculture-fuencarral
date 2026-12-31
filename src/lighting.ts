// Luces de la escena. Quién las enciende y a qué hora lo decide `cycle.ts`.
import * as THREE from 'three';

export function crearLuces(escena: THREE.Scene) {
  const sol = new THREE.DirectionalLight('#fff', 1);
  sol.castShadow = true;
  sol.shadow.mapSize.set(4096, 4096);
  sol.shadow.bias = -0.0002;
  sol.shadow.normalBias = 0.02;
  sol.shadow.radius = 2.5;
  sol.target.position.set(0, 3, -4);

  // Rebote de cada rótulo en la acera y farola de sodio
  const rojos = [-1.95, 1.95].map((x) => {
    const l = new THREE.PointLight('#ff2a1c', 0, 10, 1.8);
    l.position.set(x, 2.75, 1);
    return l;
  });
  const farola = new THREE.PointLight('#fff', 0, 12, 1.8);
  farola.color.set('#ffab5e');
  farola.position.set(4.6, 3.4, 2.25);
  escena.add(sol, sol.target, ...rojos, farola);

  Object.assign(sol.shadow.camera, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 110 });
  return { sol, rojos, farola };
}
