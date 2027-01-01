// Polvo en suspensión: solo se ve donde el sol rasante lo alcanza y, de noche, bajo la farola.
import * as THREE from 'three';
import { MEDIDAS, suave, type EstadoHora } from '../logica';
import { brisa } from '../materials';

export function crearPolvo(cuantas: number) {
  // Posiciones fijas por índice (sucesión de baja discrepancia): llenan el aire por igual y salen idénticas cada vez
  const pos = new Float32Array(cuantas * 3).map((_, i) => ((Math.floor(i / 3) + 1) * [0.8191725, 0.6710436, 0.5497005][i % 3]) % 1);
  const u = { uBrisa: brisa, uDir: { value: new THREE.Vector3() }, uSol: { value: new THREE.Color() }, uFarola: { value: 0 }, uAlto: { value: 450 }, uAire: { value: 0 } };
  const puntos = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pos, 3)), new THREE.ShaderMaterial({
    name: 'polvo', uniforms: u, transparent: true, depthWrite: false, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: /* glsl */ `
      uniform float uBrisa, uFarola, uAlto, uAire; uniform vec3 uDir, uSol; varying vec3 vLuz;
      const vec3 MIN = vec3(-5.3, 0.1, 0.2), LADO = vec3(10.6, 9.0, 7.0), FAROL = vec3(4.6, 3.4, 2.25);
      // ¿Tapa el sol este volumen de la casa?
      float sombra(vec3 p, vec3 a, vec3 b) {
        vec3 t0 = (a - p) / uDir, t1 = (b - p) / uDir, n = min(t0, t1), f = max(t0, t1);
        float cerca = max(n.x, max(n.y, n.z)), lejos = min(f.x, min(f.y, f.z));
        return step(max(cerca, 0.0), lejos);
      }
      void main() {
        vec3 r = fract(position.zxy * 7.31), s = vec3(0.05, 0.012, 0.03) * uBrisa;
        // La mayoría flota por la calle; una de cada cuatro, en el haz de la farola
        bool haz = fract(position.y * 13.7) > 0.75;
        vec3 a = haz ? FAROL - vec3(1.4, 3.3, 1.4) : MIN, l = haz ? vec3(2.8, 3.3, 2.8) : LADO;
        vec3 p = a + mod(position * l + s * (0.5 + r) + 0.16 * sin(uBrisa * (0.12 + 0.2 * r) + r.yzx * 40.0), l);
        float libre = 1.0 - sombra(p, vec3(-4.2, 0.0, -9.0), vec3(4.2, ${(MEDIDAS.cornisa + 0.9).toFixed(1)}, 0.0));
        vec4 v = viewMatrix * vec4(p, 1.0);
        // El polvo brilla más a contraluz
        float brillo = 0.4 + pow(max(dot(normalize(p - cameraPosition), uDir), 0.0), 6.0);
        vec3 f = p - FAROL;
        float cono = step(f.y, 0.0) * (1.0 - smoothstep(0.2, 0.42, length(f.xz) / max(0.6 - f.y, 0.1)));
        vLuz = uSol * libre * brillo * uAire + vec3(1.0, 0.46, 0.15) * uFarola * cono;
        // Una mota mide 1 cm con su brillo; por debajo de un píxel, pierde luz en vez de tamaño
        float px = 0.01 * uAlto * projectionMatrix[1][1] / max(-v.z, 0.4);
        gl_PointSize = clamp(px, 1.6, 5.0);
        vLuz *= min(px / 1.6, 1.0) * smoothstep(0.4, 1.2, -v.z);
        gl_Position = vLuz.r > 0.001 ? projectionMatrix * v : vec4(2.0, 2.0, 2.0, 1.0);
      }`,
    fragmentShader: 'varying vec3 vLuz; void main() { float d = length(gl_PointCoord - 0.5); gl_FragColor = vec4(vLuz * smoothstep(0.5, 0.1, d), 1.0); }',
  }));
  puntos.frustumCulled = false;
  puntos.renderOrder = 7;
  puntos.onBeforeRender = (r) => { u.uAlto.value = (r.getRenderTarget()?.height ?? 900) / 2; };
  return {
    puntos,
    /** Polvo al sol, de 0 a 1: en la portada, sobre el papel, serían motas blancas. */
    airear(k: number) { u.uAire.value = k; },
    /** Parte de las motas que se dibujan, de 0 a 1. */
    aclarar(k: number) { puntos.geometry.setDrawRange(0, Math.round(puntos.geometry.attributes.position.count * k)); },
    aplicar(e: EstadoHora) {
      // Sol bajo: entra de lado y enciende el aire; a mediodía el polvo no se ve
      const rasante = suave(0.5, 5, e.elevacion) * (1 - suave(12, 28, e.elevacion));
      u.uDir.value.set(...e.dir);
      u.uSol.value.setRGB(...e.sol).multiplyScalar(rasante * 0.9);
      u.uFarola.value = e.farola * 0.7;
      puntos.visible = rasante > 0 || e.farola > 0;
    },
  };
}
