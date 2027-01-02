// Acabado de cámara: oclusión ambiental, desenfoque, halo de las luces, ACES y grano.
// Orden: escena HDR con MSAA + oclusión -> asentado en los píxeles de la pantalla -> profundidad de campo -> bloom -> revelado final.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { FullScreenQuad, Pass } from 'three/addons/postprocessing/Pass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { muestra } from './materials';

const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Reconstruye la posición en vista; sirve igual para la cámara ortográfica y la de perspectiva. */
const PROFUNDIDAD = /* glsl */ `
  uniform sampler2D tProf; uniform mat4 uProy, uInv; uniform vec2 uPx;
  vec3 vista(vec2 uv) { vec4 p = uInv * vec4(vec3(uv, texture2D(tProf, uv).r) * 2.0 - 1.0, 1.0); return p.xyz / p.w; }`;

const OCLUSION = /* glsl */ `
  varying vec2 vUv; ${PROFUNDIDAD}
  uniform float uRadio, uMuestra[2];
  void main() {
    if (texture2D(tProf, vUv).r >= 0.99999) { gl_FragColor = vec4(1.0); return; }
    vec3 p = vista(vUv), r = vista(vUv + vec2(uPx.x, 0.0)), l = vista(vUv - vec2(uPx.x, 0.0)), u = vista(vUv + vec2(0.0, uPx.y)), d = vista(vUv - vec2(0.0, uPx.y));
    vec3 dx = abs(r.z - p.z) < abs(p.z - l.z) ? r - p : p - l, dy = abs(u.z - p.z) < abs(p.z - d.z) ? u - p : p - d;
    vec3 n = normalize(cross(dx, dy)), t = normalize(abs(n.y) < 0.9 ? cross(n, vec3(0.0, 1.0, 0.0)) : cross(n, vec3(1.0, 0.0, 0.0))), b = cross(n, t);
    // Giro por píxel en mosaico de 4x4: el filtro posterior lo promedia exacto
    vec2 c = mod(floor(gl_FragCoord.xy), 4.0); float giro = mod(c.x * 4.0 + c.y * 7.0 + c.x * c.y * 3.0, 16.0) / 16.0 + uMuestra[0], o = 0.0;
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
    // En hierros de uno o dos píxeles apenas hay muestras de la misma superficie: la oclusión se desvanece en vez de parpadear.
    // Junto a un borde normal queda la mitad: ahí se mantiene, o cada prenda llevaría un cerco claro sobre la pared
    o = mix(1.0, pow(o / w, uPeso), smoothstep(1.5, 5.0, w));
    // Las superficies emisivas no se ensucian y la sombra conserva algo del color propio
    float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
    vec3 tinte = mix(vec3(o), vec3(1.0), c.rgb / (1.0 + c.rgb) * 0.35 * o);
    gl_FragColor = vec4(c.rgb * mix(tinte, vec3(1.0), smoothstep(1.0, 2.2, l)), c.a);
  }`;

/**
 * Lleva la escena, dibujada a la resolución que aguante el equipo, a los píxeles exactos de la pantalla. Con la cámara parada cada
 * fotograma mira una fracción de píxel más allá (Halton) y se suma en HDR a los anteriores: los bordes y las líneas finas se definen
 * solos, y si la escena va por debajo de la pantalla, las muestras repartidas reconstruyen el detalle que falta.
 */
const ASENTAR = /* glsl */ `
  varying vec2 vUv; uniform sampler2D tDiffuse, tPrevia; uniform vec2 uDentro, uFuera, uSalto; uniform float uCuantas;
  void main() {
    vec2 e = uDentro / uFuera, p = vUv * uDentro, base = floor(p - 0.5) - 1.0;
    // En movimiento y por debajo de la pantalla, el filtro se abre para no enseñar los píxeles gordos
    float k = 4.5 * (uCuantas < 0.5 ? min(1.0, e.x * e.x) : 1.0), w = 0.0, peso = 0.0;
    vec4 s = vec4(0.0), mn = vec4(1e5), mx = vec4(0.0);
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
      vec2 t = base + vec2(x, y) + 0.5, d = (t + uSalto - p) / e;
      vec4 c = min(texelFetch(tDiffuse, ivec2(clamp(t, vec2(0.0), uDentro - 1.0)), 0), vec4(200.0));
      // Un destello vale cientos de veces el blanco: sin rebajarlo, un solo toque escalona el borde entero
      float g = exp(-k * dot(d, d)), l = g / max(1.0, dot(c.rgb, vec3(0.2126, 0.7152, 0.0722)));
      s += c * l; w += l; peso += g; mn = min(mn, c); mx = max(mx, c);
    }
    s /= max(w, 1e-6);
    if (uCuantas > 0.5) {
      // Lo que se ha movido o ha cambiado de luz no cabe entre los vecinos de ahora: se recorta y no deja estela
      vec4 aire = (mx - mn) * 0.25 + 0.004, h = clamp(texture2D(tPrevia, vUv), mn - aire, mx + aire);
      float a = peso / (peso + uCuantas * 0.698 * e.x * e.y); // peso medio de un fotograma: pi / k por la densidad de muestras
      vec2 v = vec2(a, 1.0 - a) / max(vec2(1.0), vec2(dot(s.rgb, vec3(0.2126, 0.7152, 0.0722)), dot(h.rgb, vec3(0.2126, 0.7152, 0.0722))));
      s = (s * v.x + h * v.y) / (v.x + v.y);
    }
    gl_FragColor = s;
  }`;

const halton = (i: number, b: number) => { let f = 1, r = 0; for (; i > 0; i = Math.floor(i / b)) r += (f /= b) * (i % b); return r; };

/** Dibuja la escena en un destino HDR multimuestra con profundidad, le aplica la oclusión y la asienta en los píxeles de la pantalla. */
class PasadaEscena extends Pass {
  previa?: (camara: THREE.Camera) => void;
  camara: THREE.Camera = new THREE.Camera();
  /** Muestras que se acumulan con la cámara parada. */
  muestras = 16;
  /** Fotogramas ya sumados en la imagen. */
  cuantas = 0;
  /** Píxeles que se dibujan por cada uno de la pantalla, en cada eje. */
  escala = 1;
  readonly destino = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1),
  });
  private ocl = new THREE.WebGLRenderTarget(1, 1, { format: THREE.RedFormat, depthBuffer: false });
  private plana = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private historia = [0, 1].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  private comun = { tProf: { value: this.destino.depthTexture }, uProy: { value: new THREE.Matrix4() }, uInv: { value: new THREE.Matrix4() }, uPx: { value: new THREE.Vector2() } };
  private mOcl = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: OCLUSION, depthTest: false, uniforms: { ...this.comun, uRadio: { value: 0.55 }, uMuestra: muestra } });
  private mComp = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: COMPONER, depthTest: false, blending: THREE.NoBlending, uniforms: { ...this.comun, tEscena: { value: this.destino.texture }, tOcl: { value: this.ocl.texture }, uPeso: { value: 1.7 } } });
  private mAsentar = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: ASENTAR, depthTest: false, blending: THREE.NoBlending, uniforms: {
    tDiffuse: { value: this.plana.texture }, tPrevia: { value: null }, uDentro: { value: new THREE.Vector2() }, uFuera: { value: new THREE.Vector2() }, uSalto: { value: new THREE.Vector2() }, uCuantas: { value: 0 },
  } });
  private mCopia = new THREE.ShaderMaterial({ ...CopyShader, uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms), depthTest: false, blending: THREE.NoBlending });
  private quad = new FullScreenQuad();
  private vista = new THREE.Matrix4();
  private antes = new THREE.Matrix4();

  constructor(private escena: THREE.Scene) { super(); }
  /** Contraste de la oclusión. */
  set peso(k: number) { this.mComp.uniforms.uPeso.value = k; }
  get uniformes() { return this.comun; }
  get materiales() { return [this.mOcl, this.mComp, this.mAsentar, this.mCopia]; }

  /** `w` y `h`: píxeles de la pantalla. */
  setSize(w: number, h: number) {
    for (const t of this.historia) t.setSize(w, h);
    const u = this.mAsentar.uniforms, a = Math.round(w * this.escala), b = Math.round(h * this.escala);
    u.uFuera.value.set(w, h);
    u.uDentro.value.set(a, b);
    for (const t of [this.destino, this.ocl, this.plana]) t.setSize(a, b);
    this.comun.uPx.value.set(1 / a, 1 / b);
    this.cuantas = 0;
  }

  /** De 0 (en movimiento) a 1 (la suma ya sostiene un detalle más fino). */
  get calma() { return Math.min(1, Math.min(this.cuantas, this.muestras) / 8); }

  /** ¿Sigue la cámara donde estaba? Devuelve lo que se ha movido la imagen, en píxeles de pantalla aproximados. */
  private deriva() {
    this.vista.multiplyMatrices(this.camara.projectionMatrix, this.camara.matrixWorldInverse);
    const a = this.vista.elements, b = this.antes.elements, lejos = Math.max(1, Math.abs(a[15]));
    let d = 0;
    // Filas x, y de la proyección: giro y zoom en unidades de media pantalla; la última columna, en metros a la distancia del origen
    for (const i of [0, 1, 4, 5, 8, 9, 12, 13]) d = Math.max(d, Math.abs(a[i] - b[i]) / (i > 11 ? lejos : 1));
    return d * this.mAsentar.uniforms.uFuera.value.x / 2;
  }

  render(renderer: THREE.WebGLRenderer, escribe: THREE.WebGLRenderTarget) {
    const u = this.mAsentar.uniforms, salto = u.uSalto.value as THREE.Vector2, P = this.camara.projectionMatrix, dentro = u.uDentro.value as THREE.Vector2;
    const d = this.deriva();
    if (d > 0.03) { this.antes.copy(this.vista); this.cuantas = d > 0.3 ? 0 : this.cuantas >> 1; }
    const n = Math.min(this.cuantas, this.muestras - 1), i = n ? (this.turno = (this.turno % this.muestras) + 1) : 0;
    salto.set(i ? halton(i, 2) - 0.5 : 0, i ? halton(i, 3) - 0.5 : 0);
    muestra.value[0] = i ? (i * 0.618034) % 1 : 0;
    muestra.value[1] = -0.7 * this.calma;
    const [x, y] = [P.elements[8], P.elements[9]];
    P.elements[8] += (2 * salto.x) / dentro.x; P.elements[9] += (2 * salto.y) / dentro.y;
    this.comun.uProy.value.copy(P);
    this.comun.uInv.value.copy(P).invert();

    this.previa?.(this.camara);
    renderer.setRenderTarget(this.destino);
    renderer.clear();
    renderer.render(this.escena, this.camara);
    P.elements[8] = x; P.elements[9] = y;
    const pasar = (m: THREE.ShaderMaterial, t: THREE.WebGLRenderTarget) => { renderer.setRenderTarget(t); this.quad.material = m; this.quad.render(renderer); };
    pasar(this.mOcl, this.ocl);
    pasar(this.mComp, this.plana);
    u.uCuantas.value = n;
    u.tPrevia.value = this.historia[0].texture;
    pasar(this.mAsentar, this.historia[1]);
    this.historia.reverse();
    this.mCopia.uniforms.tDiffuse.value = this.historia[0].texture;
    pasar(this.mCopia, escribe);
    this.cuantas = Math.min(this.cuantas + 1, 64);
  }
  private turno = 0;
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
  varying vec2 vUv; uniform sampler2D tDiffuse; uniform float uTiempo, uCine, uFilo; uniform vec2 uPx;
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
  vec3 vecino(vec2 q, vec3 f) { vec4 c = texture2D(tDiffuse, vUv + q * uPx); return revelar(c) + f * (1.0 - c.a); }
  void main() {
    vec2 d = vUv - 0.5; float r2 = dot(d, d);
    vec4 c = texture2D(tDiffuse, vUv); vec3 f = revelar(c);
    if (uFilo > 0.0 && c.a > 0.0) {
      // Enfoque adaptativo (CAS) a un píxel de pantalla: afila lo tenue y se frena donde el contraste ya es alto, así no deja halos
      vec3 n = vecino(vec2(0.0, 1.0), f), s = vecino(vec2(0.0, -1.0), f), e = vecino(vec2(1.0, 0.0), f), o = vecino(vec2(-1.0, 0.0), f);
      vec3 mn = min(f, min(min(n, s), min(e, o))), mx = max(f, max(max(n, s), max(e, o)));
      vec3 k = -0.2 * uFilo * sqrt(clamp(min(mn, 1.0 - mx) / max(mx, 1e-3), 0.0, 1.0));
      f = clamp((f + (n + s + e + o) * k) / (1.0 + 4.0 * k), 0.0, 1.0);
    }
    float grano = azar(gl_FragCoord.xy + fract(uTiempo) * 91.7) + azar(gl_FragCoord.xy * 1.31 + fract(uTiempo) * 47.3) - 1.0;
    float luz = dot(f, vec3(0.333)); f += grano * mix(0.003, 0.009, uCine) * (1.0 - 0.6 * luz) * c.a; // el justo para que los degradados no hagan bandas
    float v = 1.0 - smoothstep(0.16, 0.62, r2) * 0.3;
    gl_FragColor = vec4(max(f, 0.0) * v, 1.0 - (1.0 - c.a) * mix(1.0, v, 0.12));
  }`;

/** Fuerza del enfoque en la maqueta: con 1 las tejas ya salen duras y con cerco. */
const FILO = 0.6;

export function crearPost(renderer: THREE.WebGLRenderer, escena: THREE.Scene) {
  const compositor = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
  const base = new PasadaEscena(escena), uPx = { value: new THREE.Vector2() };
  const foco = new ShaderPass(new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: DESENFOQUE, depthTest: false, blending: THREE.NoBlending,
    uniforms: { tDiffuse: { value: null }, ...base.uniformes, uPx, uFoco: { value: 5 }, uApertura: { value: 0 }, uRadio: { value: 9 } },
  }));
  // Umbral por encima del blanco: solo brillan rótulos, pantallas, paneles y destellos
  const halo = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.1, 0.55, 1.7);
  // Suma luz sin tocar el alfa, para que el resplandor caiga también sobre el fondo CSS
  Object.assign(halo.blendMaterial, {
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
  });
  const revelado = new ShaderPass(new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: REVELADO, depthTest: false, blending: THREE.NoBlending,
    uniforms: { tDiffuse: { value: null }, uTiempo: { value: 0 }, uCine: { value: 1 }, uFilo: { value: 0 }, uPx },
  }));
  for (const p of [base, foco, halo, revelado]) compositor.addPass(p);
  const u = foco.uniforms as Record<'uFoco' | 'uApertura' | 'uRadio', { value: number }>;
  const quieto = matchMedia('(prefers-reduced-motion: reduce)');
  let finura = 1;

  return {
    /** Parámetros de lente, animables con GSAP. */
    lente: { foco: 5, apertura: 0 },
    /** Peso de la oclusión en rincones, de 0 (el de la calle y la tienda) a 1 (la maqueta). */
    ocluir(k: number) { base.peso = 1.7 + 0.7 * k; },
    /** De 0 (calle y tienda: algo de grano, y enfoque solo al detenerse) a 1 (la maqueta: limpia y siempre enfocada). */
    definir(k: number) { revelado.uniforms.uCine.value = 1 - k; revelado.uniforms.uFilo.value = FILO * (k + (1 - k) * 0.7 * base.calma); },
    halo,
    /** Resolución del halo, de 0 a 1: es un borrón y a la mitad se ve igual. */
    aflojar(k: number) { finura = k; },
    /** Los que dibujan en destinos intermedios, para compilarlos por adelantado. */
    materiales: [...base.materiales, foco.material, halo.materialHighPassFilter, ...halo.separableBlurMaterials, halo.compositeMaterial],
    /** Imagen a `nativo` píxeles por punto; la escena, a `dpr`. */
    medir(w: number, h: number, nativo: number, dpr: number) {
      base.escala = dpr / nativo;
      compositor.setPixelRatio(nativo);
      compositor.setSize(w, h);
      uPx.value.set(1 / (w * nativo), 1 / (h * nativo));
      halo.setSize(w * nativo * finura, h * nativo * finura);
      u.uRadio.value = Math.max(5, h * nativo * 0.0125);
    },
    /** Cambia solo la resolución de la escena: el lienzo no se toca. */
    escalar(dpr: number, w: number, h: number, nativo: number) { base.escala = dpr / nativo; base.setSize(w * nativo, h * nativo); },
    /** Muestras que se suman con la cámara parada. */
    acumular(n: number) { base.muestras = n; },
    /** Lo que hay que dibujar antes que la escena, con su misma cámara: los espejos. */
    set previa(f: (camara: THREE.Camera) => void) { base.previa = f; },
    get cuantas() { return base.cuantas; },
    /** `memoria`: fotogramas que valen como historia. Con la hora o la ropa en movimiento rápido, menos. */
    dibujar(camara: THREE.Camera, t: number, memoria = 64) {
      base.camara = camara;
      base.cuantas = Math.min(base.cuantas, memoria);
      u.uFoco.value = this.lente.foco;
      u.uApertura.value = this.lente.apertura;
      foco.enabled = this.lente.apertura > 0.01;
      revelado.uniforms.uTiempo.value = quieto.matches ? 0 : t;
      compositor.render();
    },
  };
}
