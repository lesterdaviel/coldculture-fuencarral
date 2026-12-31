// Exterior de la maqueta: acera, calzada, mobiliario y reflejo del firme mojado, sobre la peana.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Caja } from '../logica';
import { envejecer, ext } from '../materials';
import { RUIDO_GLSL } from '../proceduralTextures';
import { Barras, caja, fundir, instancias, malla, matriz, uvCaja } from '../recursos';
import { BOCA, crearEdificio, P, type Solido } from './exteriorDiorama';
import type { cargarHorneado } from './horneado';
import { cuarto } from './ventanas';
import reflejoVert from '../shaders/reflejo.vert?raw';
import charcoFrag from '../shaders/charco.frag?raw';

const PI2 = Math.PI / 2;

export function crearExterior(colisiones: Caja[]) {
  const raiz = new THREE.Group();
  const solido: Solido = (x0, x1, z0, z1, alto, opaca = true) => colisiones.push({ x0, x1, z0, z1, alto, opaca });
  const { medianera, corte, trasdos, rotulos, haloMat, tiraMat, lucernario, luzTren } = crearEdificio(raiz, solido);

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
  const farolMat = envejecer(new THREE.MeshStandardMaterial({ color: '#fff3dc', emissive: '#ffb45e', emissiveIntensity: 0, roughness: 0.3 }), 'liso');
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
    uniforms: { uFuerza: { value: 0 } },
    vertexShader: 'varying float vY; varying vec3 vN, vV; void main() { vY = uv.y; vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = isPerspectiveMatrix(projectionMatrix) ? -p.xyz : vec3(0.0, 0.0, 1.0); gl_Position = projectionMatrix * p; }'.replace('void main', 'bool isPerspectiveMatrix(mat4 m) { return m[2][3] == -1.0; } void main'),
    fragmentShader: 'uniform float uFuerza; varying float vY; varying vec3 vN, vV; void main() { float b = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(vec3(1.0, 0.56, 0.22) * uFuerza * b * b * vY * vY, 1.0); }',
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
      uniforms: { color: { value: null }, tDiffuse: { value: null }, textureMatrix: { value: null }, uFuerza: { value: 0 } },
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
  medianera.material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  corte.visible = true;

  // Con el GLB cargado, la maqueta usa sus mapas horneados. Al acercarse, el detalle procedural, más fino, se funde
  // encima de la misma geometría: los dos se dibujan a la vez solo durante ese tramo.
  let horneado: Awaited<ReturnType<typeof cargarHorneado>> = null, encendido = 0;
  let finas: THREE.Object3D[] = [], materiales: THREE.Material[] = [];

  return {
    raiz, espejo,
    /** Detalle procedural sobre la maqueta horneada, de 0 a 1. */
    detalle(k: number) {
      if (!horneado) return;
      horneado.raiz.visible = k < 1;
      for (const o of finas) o.visible = k > 0;
      for (const m of materiales) m.opacity = k;
    },
    /** Carga la maqueta de Blender si existe. Devuelve si ha habido cambio. */
    async mejorar(renderer: THREE.WebGLRenderer) {
      const { HORNEADAS, cargarHorneado } = await import('./horneado');
      horneado = await cargarHorneado(renderer);
      if (!horneado) return false;
      finas = raiz.children.filter((o) => HORNEADAS.includes(((o as THREE.Mesh).material as THREE.Material | undefined)?.name ?? ''));
      materiales = [...new Set(finas.map((o) => (o as THREE.Mesh).material as THREE.Material))];
      for (const o of finas) { o.userData.sustituida = true; o.renderOrder = -1; } // antes que vidrios y halos
      for (const m of materiales) Object.assign(m, { transparent: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4, needsUpdate: true });
      raiz.add(horneado.raiz);
      horneado.luces(encendido);
      return true;
    },
    /** Enciende rótulos, ventanas y farolas. */
    luces(n: number) {
      encendido = n;
      horneado?.luces(n);
      rotulos.color.setScalar(1.05 + n * 0.6);
      tiraMat.color.setRGB(1, 0.34, 0.24).multiplyScalar(0.7 + n * 2.2);
      banda.emissiveIntensity = n * 0.16;
      conoMat.uniforms.uFuerza.value = n * 0.2;
      haloMat.opacity = n * 0.2;
      cuarto.uniforms.uLuces.value = n;
      farolMat.emissiveIntensity = n * 7;
      ext.rojo.emissive.set('#e01808');
      ext.rojo.emissiveIntensity = n * 0.1;
      lucernario.color.set('#ffe2d8').multiplyScalar(0.55 + n * 1.3);
      luzTren.color.set('#ffe2b4').multiplyScalar(1.1 + n * 1.2);
    },
  };
}
