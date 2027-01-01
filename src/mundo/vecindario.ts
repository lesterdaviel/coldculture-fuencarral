// La calle que la maqueta no modela: volúmenes de papel, como los que rodean el edificio en una maqueta de arquitectura.
// No representan casas reales. Se dibujan solo con su sombra sobre el fondo, así que toman el color de cada hora, y se borran hacia
// donde mira el recorrido: solo los encuentra quien se gira.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { azar } from '../proceduralTextures';
import { P } from './exteriorDiorama';

/** Acera de enfrente: su línea de fachada. */
const ENFRENTE = 10.6, SUELO = -0.2;

export function crearVecindario() {
  const r = azar(41), partes: THREE.BufferGeometry[] = [];
  /** `clase`: 0 suelo, 1 fachada de enfrente, 2 las demás. `tono` distingue una casa de la siguiente. */
  const poner = (g: THREE.BufferGeometry, clase: number, tono: number, alto: number) => {
    const n = g.attributes.position.count, a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) a.set([clase, tono, alto], i * 3);
    partes.push(g.setAttribute('aCasa', new THREE.BufferAttribute(a, 3)));
  };
  /** Una fila de casas de distinta altura entre `x0` y `x1`. Las uv van en metros desde la acera. */
  const fila = (x0: number, x1: number, clase: number, poste: (g: THREE.BufferGeometry, x: number) => THREE.BufferGeometry, alza = 0) => {
    for (let x = x0; x < x1 - 0.1;) {
      const w = Math.min(x1 - x, x1 - x < 14 ? 99 : 8 + r() * 4.5), h = 13.6 + Math.floor(r() * 3) * 1.7 + alza, g = new THREE.PlaneGeometry(w, h).translate(0, h / 2 + SUELO, 0);
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) - 0.5) * w, uv.getY(i) * h);
      poner(poste(g, x + w / 2), clase, r(), h);
      x += w;
    }
  };
  // De cerca a lejos: lo primero que se dibuja tapa a lo demás
  for (const l of [-1, 1]) fila(P + 0.1, 42, 2, (g, x) => g.translate(l * x, 0, 0));
  fila(-42, 42, 1, (g, x) => g.rotateY(Math.PI).translate(x, 0, ENFRENTE));
  const losa = (x0: number, x1: number, z0: number, z1: number) => poner(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, SUELO, (z0 + z1) / 2), 0, 0, 0);
  losa(-70, -P, 0, 7.4); losa(P, 70, 0, 7.4); losa(-70, 70, 7.4, 90);
  // Cierre lejano, para el tramo en que la cámara baja por el aire
  for (let i = 0; i < 9; i++) { const a = (i - 4) * 0.42; fila(-13.25, 13.25, 2, (g, x) => g.translate(x, 0, -62).rotateY(a + Math.PI), 4); }

  const uniforms = { uFuerza: { value: 0 }, uDia: { value: 1 }, uNoche: { value: 0 } };
  const malla = new THREE.Mesh(mergeGeometries(partes)!, new THREE.ShaderMaterial({
    name: 'vecindario', transparent: true, uniforms,
    vertexShader: `attribute vec3 aCasa; varying vec3 vP, vCasa; varying vec2 vUv;
      void main() { vP = position; vCasa = aCasa; vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uFuerza, uDia, uNoche; varying vec3 vP, vCasa; varying vec2 vUv;
      float azar(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      // Rectángulo centrado en c, de medio tamaño m, con el borde suavizado a un píxel
      float caja(vec2 p, vec2 c, vec2 m, vec2 f) { vec2 d = smoothstep(m + f, m - f, abs(p - c)); return d.x * d.y; }
      void main() {
        vec3 d = vP - cameraPosition; float lejos = length(d);
        float ver = uFuerza * smoothstep(0.76, 0.42, -d.z / lejos) * smoothstep(78.0, 34.0, length(vP.xz - vec2(0.0, 4.0)));
        float tinta, luz = 0.0;
        if (vCasa.x < 0.5) {
          // Suelo: bordillos de las dos aceras y el arrimo de las casas
          float f = fwidth(vP.z), b = min(abs(vP.z - 2.74), abs(vP.z - 7.9)), lado = step(5.6, abs(vP.x));
          tinta = 0.1 + 0.05 * step(2.74, vP.z) * step(vP.z, 7.9) + 0.2 * smoothstep(0.07 + f, 0.05, b) * max(lado, step(7.5, vP.z)) + 0.16 * exp(-abs(vP.z - 10.6) * 1.4);
        } else {
          if (vCasa.x < 1.5) ver *= smoothstep(0.4, 3.6, 10.6 - cameraPosition.z); // se cruza por el aire antes de llegar a la calle
          vec2 f = fwidth(vUv) * 0.75; float h = vCasa.z;
          float x = vUv.x / 2.5 + 0.5, hueco = floor(x), planta = floor((vUv.y - 4.3) / 3.1);
          vec2 q = vec2((fract(x) - 0.5) * 2.5, vUv.y < 4.3 ? vUv.y : mod(vUv.y - 4.3, 3.1));
          bool baja = vUv.y < 4.3, alta = !baja && 4.3 + (planta + 1.0) * 3.1 < h - 0.5;
          tinta = 0.11 + 0.07 * vCasa.y + 0.1 * exp(-vUv.y * 0.9);
          if (baja) { float v = caja(q, vec2(0.0, 1.55), vec2(0.88, 1.55), f); tinta += v * (0.16 + 0.1 * smoothstep(1.2, 3.1, q.y)); luz = v * 0.5; }
          if (alta) {
            float v = caja(q, vec2(0.0, 1.35), vec2(0.5, 1.12), f);
            tinta += 0.05 * caja(q, vec2(0.0, 1.38), vec2(0.66, 1.3), f);                          // recercado
            tinta += v * (0.15 + 0.14 * smoothstep(1.3, 2.45, q.y) - 0.1 * smoothstep(0.03 + f.x, 0.02, abs(q.x))); // vano, sombra del dintel y montante
            tinta += 0.2 * caja(q, vec2(0.0, 0.12), vec2(0.82, 0.06), f) + 0.1 * smoothstep(0.28, 0.0, 0.06 - q.y) * step(q.y, 0.06) * step(abs(q.x), 0.82);
            tinta += 0.14 * caja(q, vec2(0.0, 1.06), vec2(0.8, 0.025), f) + 0.05 * caja(q, vec2(0.0, 0.6), vec2(0.8, 0.45), f); // barandilla
            luz = v * step(0.66, azar(vec2(hueco + vCasa.y * 91.0, planta)));
          }
          tinta += 0.13 * smoothstep(0.09 + f.y, 0.07, abs(vUv.y - 4.2)) + 0.16 * smoothstep(0.14 + f.y, 0.1, abs(vUv.y - h + 0.32)); // imposta y cornisa
        }
        luz *= uNoche;
        float a = max(tinta, luz * 0.55) * ver;
        if (a < 0.004) discard;
        // De noche el papel es oscuro: la tinta pasa a aclarar, como la luz de la calle sobre las fachadas
        vec3 c = mix(vec3(0.16, 0.17, 0.22), vec3(0.05, 0.026, 0.014), uDia);
        gl_FragColor = vec4(mix(c, vec3(1.0, 0.62, 0.3) * 0.7, luz), a);
      }`,
  }));
  malla.visible = false;
  malla.renderOrder = -1;
  malla.frustumCulled = false;
  return {
    malla,
    /** `k`: 0 en la maqueta, 1 en la calle y dentro. */
    mostrar(k: number) { malla.visible = k > 0; uniforms.uFuerza.value = k; },
    luces(dia: number, noche: number) { uniforms.uDia.value = dia; uniforms.uNoche.value = noche; },
  };
}
