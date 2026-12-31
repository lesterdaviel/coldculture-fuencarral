// Acabado de cámara: oclusión ambiental, desenfoque, halo de las luces, ACES y grano.
// Orden: escena HDR con MSAA + oclusión -> profundidad de campo -> bloom -> revelado final.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Reconstruye la posición en vista; sirve igual para la cámara ortográfica y la de perspectiva. */
const PROFUNDIDAD = /* glsl */ `
  uniform sampler2D tProf; uniform mat4 uProy, uInv; uniform vec2 uPx;
  vec3 vista(vec2 uv) { vec4 p = uInv * vec4(vec3(uv, texture2D(tProf, uv).r) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }`;

const OCLUSION = /* glsl */ `
  varying vec2 vUv; ${PROFUNDIDAD}
  uniform float uRadio;
  void main() {
    if (texture2D(tProf, vUv).r >= 0.99999) { gl_FragColor = vec4(1.0); return; }
    vec3 p = vista(vUv), r = vista(vUv + vec2(uPx.x, 0.0)), l = vista(vUv - vec2(uPx.x, 0.0)), u = vista(vUv + vec2(0.0, uPx.y)), d = vista(vUv - vec2(0.0, uPx.y));
    vec3 dx = abs(r.z - p.z) < abs(p.z - l.z) ? r - p : p - l, dy = abs(u.z - p.z) < abs(p.z - d.z) ? u - p : p - d;
    vec3 n = normalize(cross(dx, dy)), t = normalize(abs(n.y) < 0.9 ? cross(n, vec3(0.0, 1.0, 0.0)) : cross(n, vec3(1.0, 0.0, 0.0))), b = cross(n, t);
    // Giro por píxel en mosaico de 4x4: el filtro posterior lo promedia exacto
    vec2 c = mod(floor(gl_FragCoord.xy), 4.0); float giro = mod(c.x * 4.0 + c.y * 7.0 + c.x * c.y * 3.0, 16.0) / 16.0, o = 0.0;
    for (int i = 0; i < 14; i++) {
      float k = (float(i) + 0.5) / 14.0, a = float(i) * 2.39996 + giro * 6.28318, s = sqrt(k * 0.96);
      vec3 q = p + (t * cos(a) * s + b * sin(a) * s + n * sqrt(1.0 - s * s)) * uRadio * mix(0.08, 1.0, fract(k * 7.0 + giro));
      vec4 e = uProy * vec4(q, 1.0); float z = vista(e.xy / e.w * 0.5 + 0.5).z;
      o += step(q.z + 0.012, z) * smoothstep(0.0, 1.0, uRadio / max(abs(p.z - z), 1e-4));
    }
    gl_FragColor = vec4(1.0 - o / 14.0);
  }`;

const COMPONER = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tEscena, tOcl; uniform float uPeso; ${PROFUNDIDAD}
  void main() {
    vec4 c = texture2D(tEscena, vUv); float z = vista(vUv).z, o = 0.0, w = 0.0;
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
      vec2 q = vUv + (vec2(x, y) - 2.0) * uPx; float k = step(abs(vista(q).z - z), 0.12) + 1e-3;
      o += texture2D(tOcl, q).r * k; w += k;
    }
    // En bordes finos apenas hay muestras de la misma superficie: la oclusión se desvanece en vez de parpadear
    o = mix(1.0, pow(o / w, uPeso), smoothstep(6.0, 15.0, w));
    // Las superficies emisivas no se ensucian y la sombra conserva algo del color propio
    float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 tinte = mix(vec3(o), vec3(1.0), c.rgb / (1.0 + c.rgb) * 0.35 * o);
    gl_FragColor = vec4(c.rgb * mix(tinte, vec3(1.0), smoothstep(1.0, 2.2, l)), c.a);
  }`;

/** Dibuja la escena en un destino HDR multimuestra con profundidad y le aplica la oclusión. */
class PasadaEscena extends Pass {
  camara: THREE.Camera = new THREE.Camera();
  readonly destino = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1),
  });
  private ocl = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RedFormat, depthBuffer: false });
  private comun = { tProf: { value: this.destino.depthTexture }, uProy: { value: new THREE.Matrix4() }, uInv: { value: new THREE.Matrix4() }, uPx: { value: new THREE.Vector2() } };
  private mOcl = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: OCLUSION, depthTest: false, uniforms: { ...this.comun, uRadio: { value: 0.55 } } });
  private mComp = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: COMPONER, depthTest: false, blending: THREE.NoBlending, uniforms: { ...this.comun, tEscena: { value: this.destino.texture }, tOcl: { value: this.ocl.texture }, uPeso: { value: 1.7 } } });
  private quad = new FullScreenQuad();

  constructor(private escena: THREE.Scene) { super(); }
  /** Contraste de la oclusión. */
  set peso(k: number) { this.mComp.uniforms.uPeso.value = k; }
  get uniformes() { return this.comun; }
  get materiales() { return [this.mOcl, this.mComp]; }

  setSize(w: number, h: number) {
    this.destino.setSize(w, h);
    this.ocl.setSize(w, h);
    this.comun.uPx.value.set(1 / w, 1 / h);
  }

  render(renderer: THREE.WebGLRenderer, escribe: THREE.WebGLRenderTarget) {
    renderer.setRenderTarget(this.destino);
    renderer.clear();
    renderer.render(this.escena, this.camara);
    this.comun.uProy.value.copy(this.camara.projectionMatrix);
    this.comun.uInv.value.copy(this.camara.projectionMatrixInverse);
    renderer.setRenderTarget(this.ocl);
    this.quad.material = this.mOcl;
    this.quad.render(renderer);
    renderer.setRenderTarget(escribe);
    this.quad.material = this.mComp;
    this.quad.render(renderer);
  }
}

/** Bokeh circular según la distancia de enfoque. Solo ante la prenda: la maqueta se ve nítida entera. */
const DESENFOQUE = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tDiffuse; ${PROFUNDIDAD}
  uniform float uFoco, uApertura, uRadio;
  float cdc(vec2 uv) {
    float z = max(-vista(uv).z, 0.05);
    return clamp(abs(z - uFoco) / z * uApertura, 0.0, 1.0);
  }
  void main() {
    // El reflejo del sol en un charco vale cientos de veces el blanco: sin tope, el halo inunda la imagen
    float c0 = cdc(vUv); vec4 s = min(texture2D(tDiffuse, vUv), vec4(24.0)); float w = 1.0;
    // Espiral fija: girarla por píxel deja un tramado visible en metales y cantos
    for (int i = 1; i < 52; i++) {
      float r = sqrt(float(i) / 52.0), a = float(i) * 2.39996; vec2 q = vUv + vec2(cos(a), sin(a)) * r * uRadio * uPx;
      // Una muestra solo invade este píxel si su propio círculo de confusión llega hasta aquí
      float c = cdc(q), k = smoothstep(r - 0.12, r + 0.02, max(min(c, c0), c0 * 0.999 * step(c0, c + 0.25)));
      s += min(texture2D(tDiffuse, q), vec4(24.0)) * k; w += k;
    }
    gl_FragColor = s / w;
  }`;

const REVELADO = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uTiempo, uCine, uFilo, uPaso; uniform vec2 uPx;
  float azar(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
  vec3 pelicula(vec3 c) {
    #ifdef TONE_MAPPING
      c = toneMapping(c);
    #endif
    return linearToOutputTexel(vec4(c, 1.0)).rgb;
  }
  // Bordes semitransparentes sobre el fondo CSS: se revela el color real, no el ya mezclado
  vec3 revelar(vec4 c) { return mix(pelicula(c.rgb), pelicula(c.rgb / max(c.a, 0.02)) * c.a, smoothstep(0.0, 0.25, c.a)); }
  // El fondo transparente no cuenta como vecino oscuro: el contorno de la maqueta no gana cerco
  vec3 vecino(vec2 q, vec3 f) { vec4 c = texture2D(tDiffuse, vUv + q * uPx * uPaso); return revelar(c) + f * (1.0 - c.a); }
  void main() {
    vec2 d = vUv - 0.5; float r2 = dot(d, d);
    // Aberración cromática: medio píxel en el centro del borde y dos en las esquinas
    vec2 ca = d * r2 * 0.0042 * uCine; vec4 c = texture2D(tDiffuse, vUv);
    c.r = texture2D(tDiffuse, vUv + ca).r; c.b = texture2D(tDiffuse, vUv - ca).b;
    vec3 f = revelar(c);
    if (uFilo > 0.0 && c.a > 0.0) {
      // Enfoque adaptativo (CAS) a un píxel de pantalla: afila lo tenue y se frena donde el contraste ya es alto, así no deja halos
      vec3 n = vecino(vec2(0.0, 1.0), f), s = vecino(vec2(0.0, -1.0), f), e = vecino(vec2(1.0, 0.0), f), o = vecino(vec2(-1.0, 0.0), f);
      vec3 mn = min(f, min(min(n, s), min(e, o))), mx = max(f, max(max(n, s), max(e, o)));
      vec3 k = -0.2 * uFilo * sqrt(clamp(min(mn, 1.0 - mx) / max(mx, 1e-3), 0.0, 1.0));
      f = clamp((f + (n + s + e + o) * k) / (1.0 + 4.0 * k), 0.0, 1.0);
    }
    float grano = azar(gl_FragCoord.xy + fract(uTiempo) * 91.7) + azar(gl_FragCoord.xy * 1.31 + fract(uTiempo) * 47.3) - 1.0;
    float luz = dot(f, vec3(0.333)); f += grano * 0.026 * uCine * (1.0 - 0.6 * luz) * c.a;
    float v = 1.0 - smoothstep(0.16, 0.62, r2) * 0.42;
    gl_FragColor = vec4(max(f, 0.0) * v, 1.0 - (1.0 - c.a) * mix(1.0, v, 0.12));
  }`;

/** Fuerza del enfoque en la maqueta: con 1 las tejas ya salen duras y con cerco. */
const FILO = 0.6;

export function crearPost(renderer: THREE.WebGLRenderer, escena: THREE.Scene) {
  const compositor = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  const base = new PasadaEscena(escena);
  const foco = new ShaderPass(new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: DESENFOQUE, depthTest: false, blending: THREE.NoBlending,
    uniforms: { tDiffuse: { value: null }, ...base.uniformes, uFoco: { value: 5 }, uApertura: { value: 0 }, uRadio: { value: 9 } },
  }));
  // Umbral por encima del blanco: solo brillan rótulos, pantallas, paneles y destellos
  const halo = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.1, 0.55, 1.7);
  // Suma luz sin tocar el alfa, para que el resplandor caiga también sobre el fondo CSS
  Object.assign(halo.blendMaterial, {
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const revelado = new ShaderPass(new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: REVELADO, depthTest: false, blending: THREE.NoBlending,
    uniforms: { tDiffuse: { value: null }, uTiempo: { value: 0 }, uCine: { value: 1 }, uFilo: { value: 0 }, uPaso: { value: 1 }, uPx: base.uniformes.uPx },
  }));
  for (const p of [base, foco, halo, revelado]) compositor.addPass(p);
  const u = foco.uniforms as Record<'uFoco' | 'uApertura' | 'uRadio', { value: number }>;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');

  return {
    /** Parámetros de lente, animables con GSAP. */
    lente: { foco: 5, apertura: 0 },
    /** Peso de la oclusión en rincones, de 0 (el de la calle y la tienda) a 1 (la maqueta). */
    ocluir(k: number) { base.peso = 1.7 + 0.7 * k; },
    /** De 0 (acabado de cine: grano y aberración) a 1 (la maqueta: sin ellos y con enfoque). */
    definir(k: number) { revelado.uniforms.uCine.value = 1 - k; revelado.uniforms.uFilo.value = FILO * k; },
    halo,
    /** Los que dibujan en destinos intermedios, para compilarlos por adelantado. */
    materiales: [...base.materiales, foco.material, halo.materialHighPassFilter, ...halo.separableBlurMaterials, halo.compositeMaterial],
    medir(w: number, h: number, dpr: number) {
      compositor.setPixelRatio(dpr);
      compositor.setSize(w, h);
      // Los vecinos del enfoque están a un píxel de pantalla, no del búfer: con 2x serían la mitad y no se notaría
      revelado.uniforms.uPaso.value = Math.max(1, dpr / devicePixelRatio);
      u.uRadio.value = Math.max(5, h * dpr * 0.0125);
    },
    dibujar(camara: THREE.Camera, t: number) {
      base.camara = camara;
      u.uFoco.value = this.lente.foco;
      u.uApertura.value = this.lente.apertura;
      foco.enabled = this.lente.apertura > 0.01;
      revelado.uniforms.uTiempo.value = quieto.matches ? 0 : t;
      compositor.render();
    },
  };
}
