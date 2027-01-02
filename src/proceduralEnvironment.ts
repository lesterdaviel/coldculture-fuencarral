// Cielo HDR procedural: degradado atmosférico, disco solar, estrellas, nubes altas y perfil de ciudad.
// Alimenta el entorno de reflejos (PMREM); detrás de la maqueta se ve el fondo de la página.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { compilarPlanos } from './compilar';
import type { EstadoHora } from './logica';
import { RUIDO_GLSL } from './proceduralTextures';

const CIELO = /* glsl */ `
  uniform vec3 uSolDir, uSol, uAlto, uHorizonte, uSuelo; uniform float uNoche;
  ${RUIDO_GLSL}
  vec3 cielo(vec3 d, bool reflejos) {
    float y = max(d.y, 0.0), mu = max(dot(d, uSolDir), 0.0);
    vec3 c = mix(uHorizonte, uAlto, 1.0 - exp(-y * 4.2));
    // Dispersión de Mie alrededor del astro y banda cálida a ras de horizonte
    c += uSol * (0.10 * pow(mu, 6.0) + 0.35 * pow(mu, 48.0) + 0.05 * exp(-y * 9.0) * mu);
    float nube = fbm(d.xz / (0.35 + y) * 0.055 + 0.5, vec2(8.0, 5.0), 6);
    c = mix(c, mix(uHorizonte, uSol * 0.5 + uHorizonte, 0.4) * 1.15, smoothstep(0.5, 0.8, nube) * 0.5 * smoothstep(0.02, 0.25, y) * (1.0 - 0.75 * uNoche));
    // El disco se recorta: la luz direccional ya aporta esa energía
    c += uSol * (reflejos ? 14.0 : 30.0) * smoothstep(0.9993, 0.9997, mu) * (1.0 - uNoche * 0.7);
    vec2 e = vec2(atan(d.z, d.x) * 80.0, d.y * 140.0); vec2 r = h22(floor(e));
    c += uNoche * step(0.985, r.x) * smoothstep(0.12, 0.0, length(fract(e) - 0.5)) * r.y * 0.5 * smoothstep(0.1, 0.4, y);
    if (reflejos) {
      // Silueta de Madrid con ventanas encendidas, que da estructura a los brillos del vidrio
      float a = atan(d.z, d.x) / 6.28318 + 0.5, col = floor(a * 64.0), alto = 0.10 + 0.20 * h21(vec2(col, 3.0));
      if (d.y > -0.02 && d.y < alto) {
        vec2 v = vec2(fract(a * 64.0) * 5.0, d.y * 46.0); float luz = step(0.62, h21(floor(v) + col * 7.0)) * step(0.25, fract(v.x)) * step(0.35, fract(v.y));
        c = mix(uHorizonte * 0.32, uAlto * 0.3, 0.4) * (0.7 + 0.5 * h21(vec2(col, 9.0))) + luz * uNoche * vec3(1.6, 0.85, 0.35);
      }
      if (d.y < -0.02) c = uSuelo * (0.55 + 0.45 * exp(d.y * 3.0));
    }
    return c;
  }`;

export function crearEntorno(renderer: THREE.WebGLRenderer, escena: THREE.Scene, movil: boolean) {
  const color = () => ({ value: new THREE.Color() });
  const uniforms = {
    uSolDir: { value: new THREE.Vector3(0, 1, 0) }, uSol: color(), uAlto: color(), uHorizonte: color(), uSuelo: color(), uNoche: { value: 0 },
  };
  const equi = new THREE.WebGLRenderTarget(movil ? 512 : 1024, movil ? 256 : 512, {
    type: THREE.HalfFloatType, depthBuffer: false, wrapS: THREE.RepeatWrapping,
  });
  equi.texture.mapping = THREE.EquirectangularReflectionMapping;
  const quad = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms, depthTest: false,
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: /* glsl */ `varying vec2 vUv; ${CIELO}
      void main() {
        float f = (vUv.x - 0.5) * 6.2831853, t = (vUv.y - 0.5) * 3.14159265;
        gl_FragColor = vec4(cielo(vec3(cos(f) * cos(t), sin(t), sin(f) * cos(t)), true), 1.0);
      }`,
  }));

  const pmrem = new THREE.PMREMGenerator(renderer);
  compilarPlanos(renderer, [quad.material as THREE.Material]);
  pmrem.compileEquirectangularShader();
  let destino: THREE.WebGLRenderTarget | undefined;
  // El tamaño del entorno forma parte de cada shader: este, vacío, permite encargarlos antes de tener el cielo
  const provisional = new THREE.CubeTexture(), lado = Math.max(256, equi.width / 4); // 256: el mínimo de PMREMGenerator
  for (let l = lado; l >= 8; l /= 2) provisional.mipmaps.push({ width: l, height: l } as never);
  escena.environment = Object.assign(provisional, { isPMREMTexture: true });
  // El reflejo del cielo se rehace a pasos cortos: como mucho cada `ESPERA`, y siempre una última vez al detenerse
  const ESPERA = movil ? 500 : 200;
  let ultima = -1e9, reloj = 0;
  const CALLE = new THREE.Color(0.34, 0.27, 0.22), MARFIL = new THREE.Color(0.62, 0.5, 0.37), rebote = CALLE.clone();

  function regenerar() {
    clearTimeout(reloj);
    reloj = 0;
    ultima = performance.now();
    const rt = renderer.getRenderTarget(), tono = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.setRenderTarget(equi);
    quad.render(renderer);
    renderer.setRenderTarget(rt);
    renderer.toneMapping = tono;
    destino = pmrem.fromEquirectangular(equi.texture, destino as THREE.WebGLCubeRenderTarget | undefined) as THREE.WebGLRenderTarget;
    escena.environment = destino.texture;
  }

  return {
    /** Lo que hay bajo el horizonte: el papel marfil del estudio (1) o la calle (0). */
    estudio(k: number) { rebote.lerpColors(CALLE, MARFIL, k); },
    aplicar(e: EstadoHora, ya = false) {
      uniforms.uSolDir.value.set(...e.dir);
      uniforms.uSol.value.setRGB(...e.sol).multiplyScalar(Math.min(1.6, e.intensidad * 0.5));
      uniforms.uAlto.value.setRGB(...e.alto);
      uniforms.uHorizonte.value.setRGB(...e.horizonte);
      uniforms.uSuelo.value.setRGB(...e.horizonte).multiply(rebote);
      uniforms.uNoche.value = 1 - e.dia;
      const falta = ultima + ESPERA - performance.now();
      if (ya || falta <= 0) regenerar();
      else if (!reloj) reloj = window.setTimeout(regenerar, falta);
    },
  };
}
