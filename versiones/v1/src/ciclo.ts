// Ciclo de 24 horas: sol y luna, cielo, niebla y encendido de luces.
import * as THREE from 'three';
import { estadoHora } from './logica';

// Con comas: THREE.Color.setStyle no entiende la sintaxis rgb() separada por espacios
const css = (c: readonly number[]) => `rgb(${c.join(', ')})`;

export function crearCiclo(escena: THREE.Scene, encender: (n: number) => void) {
  const sol = new THREE.DirectionalLight('#fff', 1);
  sol.castShadow = true;
  sol.shadow.mapSize.set(2048, 2048);
  sol.shadow.bias = -0.0003;
  sol.shadow.normalBias = 0.035;
  sol.shadow.radius = 3;
  Object.assign(sol.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 100 });
  sol.target.position.set(0, 4, -4);

  const cielo = new THREE.HemisphereLight('#ffffff', '#6d5f58', 1);
  const calle = new THREE.PointLight('#ff3b2c', 0, 9, 1.7); // rebote de los rótulos en la acera
  calle.position.set(0, 2.9, 1.3);
  const farola = new THREE.PointLight('#ffb668', 0, 11, 1.7);
  farola.position.set(4.6, 3.4, 2.25);
  const niebla = new THREE.FogExp2('#ffffff', 0);
  escena.fog = niebla;
  escena.add(sol, sol.target, cielo, calle, farola);

  const raiz = document.documentElement.style;
  return {
    niebla,
    aplicar(h: number) {
      const e = estadoHora(h);
      sol.position.copy(sol.target.position).addScaledVector(new THREE.Vector3(...e.dir), 48);
      sol.color.setStyle(css(e.sol));
      sol.intensity = e.intensidad;
      cielo.intensity = 0.17 + e.dia * 0.88;
      cielo.color.setStyle(css(e.sol)).lerp(new THREE.Color('#dfe8f5'), 0.5);
      escena.environmentIntensity = 0.1 + e.dia * 0.6;
      calle.intensity = e.luces * 6;
      farola.intensity = e.luces * 13;
      niebla.color.setStyle(css(e.fondo));
      encender(e.luces);
      raiz.setProperty('--fondo', css(e.fondo));
      raiz.setProperty('--letra', css(e.letra));
      raiz.setProperty('--tinta', e.tinta);
    },
  };
}

/** Entorno de reflejos exterior: cielo claro, horizonte cálido y suelo oscuro. */
export function entornoCielo(pmrem: THREE.PMREMGenerator) {
  const g = new THREE.SphereGeometry(20, 32, 20);
  const p = g.attributes.position, col: number[] = [];
  const c = new THREE.Color(), alto = new THREE.Color('#aebccc'), medio = new THREE.Color('#fff3e4').multiplyScalar(1.5), bajo = new THREE.Color('#35312f');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / 20;
    c.copy(y > 0 ? medio : bajo);
    if (y > 0) c.lerp(alto, Math.min(1, y * 1.7));
    // Fachadas de enfrente: franjas oscuras que rompen el reflejo del vidrio
    if (y > -0.05 && y < 0.3 && Math.sin(Math.atan2(p.getX(i), p.getZ(i)) * 9) > 0) c.multiplyScalar(0.35);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const s = new THREE.Scene();
  s.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide })));
  return pmrem.fromScene(s, 0.02).texture;
}
