// Exterior de la maqueta: acera, calzada, mobiliario y reflejo del firme mojado, sobre la peana.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { compilados, compilar } from '../compilar';
import type { Caja } from '../logica';
import { brisa, envejecer, ext, LAMPARA, muestra } from '../materials';
import { RUIDO_GLSL } from '../proceduralTextures';
import { Barras, caja, fundir, instancias, malla, matriz, uvCaja } from '../recursos';
import { BOCA, crearEdificio, P, type Solido } from './exteriorDiorama';
import type { cargarHorneado } from './horneado';
import reflejoVert from '../shaders/reflejo.vert?raw';
import charcoFrag from '../shaders/charco.frag?raw';

const PI2 = Math.PI / 2;

/** Materiales de `ext` que el GLB sustituye. El resto (forja, vidrio, rótulos) sigue siendo procedural. */
export const HORNEADAS = ['granito', 'sillar', 'ladrillo', 'moldura', 'revoco', 'teja', 'losas', 'adoquin', 'bordillo', 'estratos', 'hormigon', 'azulejo'];

export function crearExterior(colisiones: Caja[], conModelo: boolean) {
  const raiz = new THREE.Group();
  const solido: Solido = (x0, x1, z0, z1, alto, opaca = true) => colisiones.push({ x0, x1, z0, z1, alto, opaca });
  const { medianera, corte, trasdos, rotulos, cantos, apoyo, lamina, distancia, cerca, lejos: lejanos, lucernario, luzTren } = crearEdificio(raiz, solido);

  /* ---- Terreno, acera y calzada ---- */
  // La acera delantera rodea el hueco de la boca de Metro
  const wB = BOCA.x + P, cB = (BOCA.x - P) / 2;
  raiz.add(caja(P - BOCA.x, 0.29, 2.68, ext.losas, (P + BOCA.x) / 2, -0.3, 1.34));
  raiz.add(caja(wB, 0.29, BOCA.z0, ext.losas, cB, -0.3, BOCA.z0 / 2), caja(wB, 0.29, 2.68 - BOCA.z1, ext.losas, cB, -0.3, (2.68 + BOCA.z1) / 2));
  solido(-P, BOCA.x + 0.1, BOCA.z0, BOCA.z1 + 0.12, 1, false);
  raiz.add(caja(P * 2, 0.27, 17.7, ext.losas, 0, -0.31, -8.85));
  const bordillo = (x0: number, x1: number, lista: THREE.Matrix4[]) => {
    for (let x = x0 + 0.5; x < x1; x += 1) lista.push(matriz(x, -0.13, 2.74));
  };
  const piedras: THREE.Matrix4[] = [];
  bordillo(-P, P - 0.3, piedras);
  const gBordillo = uvCaja(new RoundedBoxGeometry(0.985, 0.26, 0.15, 3, 0.022));
  raiz.add(instancias(gBordillo, ext.bordillo, piedras));
  raiz.add(caja(P * 2, 0.18, 4.5, ext.adoquin, 0, -0.3, 5.05));
  // Tapa de registro con relieve antideslizante
  const [tx, ty, tz] = [2.6, -0.112, 4.7], tacos: THREE.Matrix4[] = [];
  raiz.add(malla(new THREE.CylinderGeometry(0.33, 0.33, 0.02, 36), ext.forja, tx, ty, tz));
  for (const [rr, n] of [[0.09, 6], [0.17, 12], [0.25, 18]]) for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; tacos.push(matriz(tx + Math.cos(a) * rr, ty + 0.012, tz + Math.sin(a) * rr, -a)); }
  raiz.add(instancias(new RoundedBoxGeometry(0.045, 0.01, 0.028, 1, 0.004), ext.forja, tacos));
  raiz.add(malla(new THREE.TorusGeometry(0.315, 0.012, 6, 40).rotateX(PI2), ext.forja, tx, ty + 0.01, tz));
  // Sumidero: rejilla de fundición sobre un pozo negro, pegada al bordillo
  const reja = new Barras(), [sx, sz] = [-1.6, 3.02];
  raiz.add(caja(0.62, 0.012, 0.34, ext.cable, sx, -0.121, sz));
  for (let i = 0; i <= 11; i++) reja.barra([sx - 0.3 + i * 0.0545, -0.104, sz - 0.16], [sx - 0.3 + i * 0.0545, -0.104, sz + 0.16], i % 11 ? 0.022 : 0.036);
  for (const l of [-0.165, 0, 0.165]) reja.barra([sx - 0.31, -0.103, sz + l], [sx + 0.31, -0.103, sz + l], l ? 0.034 : 0.022);
  raiz.add(reja.crear(ext.forja));

  // Bolardos y farola fernandina
  const torno = (perfil: number[][], n: number) => new THREE.LatheGeometry(perfil.map(([a, b]) => new THREE.Vector2(a, b)), n);
  const bolardo = torno([[0.085, 0], [0.085, 0.06], [0.07, 0.09], [0.055, 0.12], [0.05, 0.6], [0.06, 0.62], [0.06, 0.66], [0.05, 0.68], [0.052, 0.74], [0.07, 0.78], [0.066, 0.83], [0.04, 0.87], [0, 0.88]], 22);
  const xs = [-2.7, -0.9, 0.9, 2.7];
  raiz.add(instancias(bolardo, ext.forja, xs.map((x) => matriz(x, -0.01, 2.42))));
  for (const x of xs) solido(x - 0.08, x + 0.08, 2.34, 2.5, 0.9, false);
  // Bandas reflectantes: devuelven la luz de los rótulos y de la farola
  const banda = envejecer(new THREE.MeshPhysicalMaterial({ color: '#f4f1e8', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1, emissive: '#fff2dd', emissiveIntensity: 0 }), 'liso');
  raiz.add(instancias(new THREE.CylinderGeometry(0.0535, 0.0535, 0.075, 22, 1, true), banda, xs.flatMap((x) => [0.4, 0.52].map((y) => matriz(x, y, 2.42)))));
  const fuste = torno([[0.21, 0], [0.21, 0.1], [0.18, 0.14], [0.17, 0.26], [0.12, 0.36], [0.13, 0.5], [0.13, 0.86], [0.09, 0.94], [0.1, 1], [0.06, 1.08], [0.05, 2.1], [0.065, 2.14], [0.05, 2.18], [0.042, 3.08], [0.09, 3.16], [0.09, 3.22], [0.03, 3.3]], 24);
  const farolMat = envejecer(new THREE.MeshStandardMaterial({ color: '#fff3dc', emissive: LAMPARA, emissiveIntensity: 0, roughness: 0.3 }), 'liso');
  const farol = malla(new THREE.CylinderGeometry(0.2, 0.11, 0.42, 4), farolMat, 4.6, 3.52, 2.25);
  farol.castShadow = false;
  const jaula = new Barras();
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; jaula.barra([4.6 + Math.sin(a) * 0.115, 3.3, 2.25 + Math.cos(a) * 0.115], [4.6 + Math.sin(a) * 0.205, 3.74, 2.25 + Math.cos(a) * 0.205], 0.016); }
  raiz.add(malla(fuste, ext.forja, 4.6, 0, 2.25), farol, malla(new THREE.ConeGeometry(0.27, 0.24, 4), ext.forja, 4.6, 3.85, 2.25), malla(new THREE.SphereGeometry(0.035, 12, 8), ext.forja, 4.6, 4, 2.25), jaula.crear(ext.forja));
  solido(4.4, 4.8, 2.05, 2.45, 3, false);
  // Cono de luz en el aire húmedo: se desvanece hacia el suelo y en los bordes
  const conoMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uFuerza: { value: 0 }, uBrisa: brisa },
    vertexShader: 'varying float vY; varying vec3 vN, vV; void main() { vY = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = isPerspectiveMatrix(projectionMatrix) ? -p.xyz : vec3(0.0, 0.0, 1.0); gl_Position = projectionMatrix * p; }'.replace('void main', 'bool isPerspectiveMatrix(mat4 m) { return m[2][3] == -1.0; } void main'),
    // La humedad pasa despacio por el haz
    fragmentShader: 'uniform float uFuerza, uBrisa; varying float vY; varying vec3 vN, vV; void main() { float b = abs(dot(normalize(vN), normalize(vV))), a = 1.0 + 0.1 * sin(vY * 9.0 + uBrisa * 0.5) * sin(vY * 4.0 - uBrisa * 0.27 + vN.x * 2.0); gl_FragColor = vec4(vec3(1.0, 0.46, 0.15) * uFuerza * a * b * b * vY * vY, 1.0); }',
  });
  const cono = malla(new THREE.CylinderGeometry(0.16, 1.55, 3.3, 40, 1, true), conoMat, 4.6, 1.68, 2.25);
  cono.castShadow = cono.receiveShadow = false;
  cono.renderOrder = 6;
  raiz.add(cono);

  /* ---- Reflejo del firme mojado ---- */
  const losa = (z0: number, z1: number, alza: number, x0 = -P, x1 = P) => new THREE.PlaneGeometry(x1 - x0, z1 - z0).translate((x0 + x1) / 2, -(z0 + z1) / 2, alza);
  const espejo = new Reflector(mergeGeometries([losa(2.83, 7.3, 0), losa(0.1, 2.66, 0.112, BOCA.x + 0.12)])!, {
    color: '#e6e8ee', textureWidth: 1024, textureHeight: 1024, multisample: 0, clipBias: 0.002,
    shader: {
      name: 'FirmeMojado',
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uFuerza: { value: 0 }, uMuestra: muestra },
      vertexShader: reflejoVert, fragmentShader: RUIDO_GLSL + charcoFrag,
    },
  });
  Object.assign(espejo.material, { transparent: true, depthWrite: false });
  espejo.rotation.x = -PI2;
  espejo.position.y = -0.117;
  espejo.visible = false;
  raiz.add(espejo);

  fundir(raiz, [medianera, corte, trasdos]);

  // La sección del local queda siempre abierta. La medianera no se dibuja, pero sigue dando sombra al interior
  // Suelo del estudio, al nivel inferior real de la peana. No se ve: solo recibe la sombra de la luz principal, leída del mismo mapa
  // que sombrea la maqueta, y el contacto. La penumbra se abre con la distancia, que es lo que hace una luz grande
  const sombra = new THREE.Mesh(new THREE.PlaneGeometry(84, 90).rotateX(-PI2), new THREE.ShaderMaterial({
    name: 'suelo', transparent: true, depthWrite: false, lights: true, defines: { MUESTRAS: conModelo ? 40 : 20 },
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), uFuerza: { value: 1 }, uLuz: { value: 0 }, uDia: { value: 1 }, uMuestra: muestra },
    vertexShader: 'varying vec3 vP; void main() { vec4 p = modelMatrix * vec4(position, 1.0); vP = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `uniform float uFuerza, uLuz, uDia, uMuestra[2]; varying vec3 vP;
      #if NUM_DIR_LIGHT_SHADOWS > 0
        uniform sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS]; uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS];
      #endif
      void main() {
        // Distancia a la planta de la peana, 11,4 × 25,3 m
        float d = length(max(abs(vP.xz - vec2(0.03, -5.21)) - vec2(5.6, 12.55), 0.0)), s = 0.0, lejos = 1.0 - smoothstep(5.0, 27.0, d);
        #if NUM_DIR_LIGHT_SHADOWS > 0
          if (uLuz > 0.0 && lejos > 0.0) {
            // La espiral gira en cada píxel: con una fija, el borde se repite en líneas. El grano que queda es más fino que el del papel
            float r = min(0.1 + 0.17 * d, 3.2), giro = 6.28318 * (uMuestra[0] + fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))));
            for (int i = 0; i < MUESTRAS; i++) {
              float a = float(i) * 2.39996 + giro, k = sqrt((float(i) + 0.5) / float(MUESTRAS)) * r;
              vec4 q = directionalShadowMatrix[0] * vec4(vP + vec3(cos(a) * k, 0.0, sin(a) * k), 1.0);
              // Fuera del mapa no hay maqueta que tape la luz. El suelo queda más allá de su fondo: basta con tocarlo
              if (all(greaterThan(q.xy, vec2(0.0))) && all(lessThan(q.xy, vec2(1.0)))) s += 1.0 - texture(directionalShadowMap[0], vec3(q.xy, min(q.z, 0.9999)));
            }
            s /= float(MUESTRAS);
          }
        #endif
        // Lo único simétrico es el roce con la base, denso y corto; el resto de la sombra lo pone la luz
        float contacto = 0.62 * exp(-d * 4.2) + 0.13 * exp(-d * 0.6);
        float a = 1.0 - (1.0 - 0.5 * uLuz * s * lejos) * (1.0 - contacto);
        gl_FragColor = vec4(vec3(0.05, 0.026, 0.014) * uDia, a * uFuerza);
      }`,
  }));
  sombra.position.y = new THREE.Box3().setFromObject(raiz).min.y;
  sombra.renderOrder = -2;
  raiz.add(sombra);

  // Sombra de contacto: el cielo que tapan el muro, los bolardos y la farola justo donde tocan la acera. No depende del sol
  const contacto = new THREE.Mesh(new THREE.PlaneGeometry(P * 2, 20.38).rotateX(-PI2).translate(0, 0, -7.51), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 vP;
      float pie(vec2 c, float r) { return 1.0 - smoothstep(r * 0.8, r + 0.3, distance(vP, c)); }
      void main() {
        float d = length(max(vec2(abs(vP.x) - 4.2, vP.y), 0.0));
        if (d <= 0.0 || (vP.x < ${(BOCA.x + 0.1).toFixed(2)} && vP.y > ${BOCA.z0.toFixed(2)} && vP.y < ${BOCA.z1.toFixed(2)})) discard;
        float vano = 1.0 - smoothstep(0.7, 1.15, abs(abs(vP.x) - 1.95)), k = 0.5 * exp(-d * 2.6) * (1.0 - 0.7 * vano * step(0.0, vP.y));
        k = max(k, 0.55 * max(pie(vec2(4.6, 2.25), 0.21), max(max(pie(vec2(-2.7, 2.42), 0.085), pie(vec2(-0.9, 2.42), 0.085)), max(pie(vec2(0.9, 2.42), 0.085), pie(vec2(2.7, 2.42), 0.085)))));
        gl_FragColor = vec4(0.0, 0.0, 0.0, k);
      }`,
  }));
  contacto.position.y = 0.002;
  contacto.renderOrder = 1;
  raiz.add(contacto);

  // Derrame de la tienda: la luz blanca del local sale por los dos huecos, se abre sobre la acera y se tiñe de rojo en los bordes
  const derrame = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 2.5).rotateX(-PI2).translate(0, 0, 1.36), new THREE.ShaderMaterial({
    name: 'derrame', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -3, blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uFuerza: { value: 0 } }, vertexShader: contacto.material.vertexShader,
    fragmentShader: `uniform float uFuerza; varying vec2 vP;
      float haz(float c, float a) { return 1.0 - smoothstep(a * 0.55, a, abs(vP.x - c)); }
      void main() {
        if (vP.x < ${(BOCA.x + 0.1).toFixed(2)} && vP.y > ${BOCA.z0.toFixed(2)}) discard;
        float z = vP.y, cae = exp(-z * 0.95) * (1.0 - smoothstep(1.9, 2.6, z)), b = max(haz(-1.95, 0.85 + z * 0.3), haz(1.95, 0.85 + z * 0.3)), r = max(haz(-1.95, 1.3 + z * 0.55), haz(1.95, 1.3 + z * 0.55));
        gl_FragColor = vec4((vec3(1.0, 0.62, 0.45) * b + vec3(0.9, 0.05, 0.02) * r) * cae * uFuerza, 1.0);
      }`,
  }));
  derrame.position.y = 0.004;
  derrame.renderOrder = 2;
  raiz.add(derrame);

  medianera.material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  corte.visible = true;

  // Con el GLB cargado, la maqueta usa sus mapas horneados. Al acercarse, el detalle procedural, más fino, se funde
  // encima de la misma geometría: los dos se dibujan a la vez solo durante ese tramo.
  let horneado: Awaited<ReturnType<typeof cargarHorneado>> = null, encendido = 0, abierta = 0, noche = 0, paso = 0, lejos = 1;
  const finas = conModelo ? raiz.children.filter((o) => HORNEADAS.includes(((o as THREE.Mesh).material as THREE.Material | undefined)?.name ?? '')) : [];
  const materiales = [...new Set(finas.map((o) => (o as THREE.Mesh).material as THREE.Material))];
  const fundible = (si: boolean) => {
    for (const o of finas) o.renderOrder = si ? -1 : 0; // antes que vidrios y halos
    for (const m of materiales) Object.assign(m, { transparent: si, polygonOffset: si, polygonOffsetFactor: -1, polygonOffsetUnits: -4, needsUpdate: true });
  };

  const neon = () => {
    // Por debajo de 1,7, donde empieza el halo: más brillo no se ve más blanco, solo borra el bisel y los huecos de las letras.
    // El puntero no las toca: responden la luz del local, el barniz del marco y, apenas, la que sale a la acera
    rotulos.emissiveIntensity = 0.12 + encendido * (0.7 - 0.1 * lejos);
    cantos.emissiveIntensity = 0.02 + encendido * 0.24;
    // De lejos y de día, a la sombra del balcón, el blanco se queda gris: se levanta un poco
    lamina.emissiveIntensity = rotulos.emissiveIntensity + distancia.value * (0.25 - 0.17 * encendido);
    ext.rojo.clearcoat = 0.5 + 0.3 * paso;
    derrame.material.uniforms.uFuerza.value = 0.34 * encendido * (0.45 + 0.55 * abierta) * (1 + 0.05 * paso);
  };

  return {
    raiz, espejo,
    /** Sombra sobre el suelo del estudio, de 0 a 1. */
    sombrear(k: number) {
      if (k === lejos) return;
      lejos = k;
      sombra.visible = k > 0;
      sombra.material.uniforms.uFuerza.value = k;
      neon();
    },
    /** La sombra proyectada pesa lo que la luz que la causa; el contacto no depende de ella. */
    asentar(intensidad: number, dia: number) { const u = sombra.material.uniforms; u.uLuz.value = Math.min(1, intensidad / 2.6); u.uDia.value = dia; },
    /** Responde al puntero sobre la entrada, de 0 a 1, sin tocar el rótulo. */
    acceso(k: number) { paso = k; neon(); },
    /** Rótulo lejano, de 0 a 1. Devuelve si las letras corpóreas acaban de entrar o salir: su sombra cambia. */
    rotular(k: number) {
      if (k !== distancia.value) { distancia.value = k; apoyo.opacity = 1 - k; neon(); }
      if (cerca[0].visible === !k) return false;
      for (const o of lejanos) o.visible = k > 0;
      for (const o of cerca) o.visible = !k;
      return true;
    },
    /** Detalle procedural sobre la maqueta horneada, de 0 a 1. */
    detalle(k: number) {
      if (!horneado) return;
      horneado.raiz.visible = k < 1;
      for (const o of finas) o.visible = k > 0;
      // El desplazamiento solo desempata con el modelo. Sin él sobra, y con píxeles gruesos sacaba el muro por delante de los paneles de la tienda
      for (const m of materiales) { m.opacity = k; m.polygonOffset = k < 1; }
    },
    /** Encarga ya la variante transparente del detalle: al llegar el modelo no habrá que compilar nada. */
    precompilar(renderer: THREE.WebGLRenderer, escena: THREE.Scene) {
      if (!conModelo) return;
      fundible(true);
      compilar(renderer, raiz, escena);
      fundible(false);
    },
    /** Carga la maqueta de Blender si existe. Devuelve si ha habido cambio. */
    async mejorar(renderer: THREE.WebGLRenderer, escena: THREE.Scene, ligero: boolean) {
      const { cargarHorneado } = await import('./horneado');
      const modelo = await cargarHorneado(renderer, ligero);
      if (!modelo) return false;
      compilar(renderer, modelo.raiz, escena);
      await compilados(renderer);
      horneado = modelo;
      for (const o of finas) o.userData.sustituida = true;
      fundible(true);
      raiz.add(horneado.raiz);
      horneado.luces(noche);
      return true;
    },
    /** `n`: rótulos y neón. `f`: farola. `a`: tienda abierta. Van de 0 a 1. */
    luces(n: number, f: number, a: number) {
      encendido = n; abierta = a;
      // El mapa nocturno trae juntas la farola y la tienda: manda la farola, que es la que más superficie alumbra
      noche = 0.3 * n + 0.7 * f;
      horneado?.luces(noche);
      neon();
      banda.emissiveIntensity = f * 0.16;
      conoMat.uniforms.uFuerza.value = f * 0.2;
      farolMat.emissiveIntensity = f * 5;
      ext.rojo.emissive.set('#e01808');
      ext.rojo.emissiveIntensity = n * 0.025;
      lucernario.color.set('#ffe2d8').multiplyScalar(0.55 + n * (0.5 + 0.8 * a));
      luzTren.color.set('#ffe2b4').multiplyScalar(1.1 + n * 1.2);
    },
  };
}

/**
 * La calle vista desde dentro. La maqueta se acaba a siete metros de la puerta: el suelo se disuelve en el papel del fondo, que es la luz de
 * cada hora, como en una foto expuesta para el interior. No pinta nada: borra, así que siempre casa con el fondo.
 */
export function crearBruma() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 7).rotateX(-Math.PI / 2).translate(0, 0.03, 4.1), new THREE.ShaderMaterial({
    name: 'bruma', transparent: true, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec3 vP; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, max(smoothstep(1.6, 5.6, vP.z), smoothstep(4.0, 5.3, abs(vP.x)))); }',
  }));
  m.visible = false;
  return m;
}
