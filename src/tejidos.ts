// Tejidos de la ropa: algodón, nailon, denim, lona y borrego, más lo que va cosido o impreso encima.
// El dibujo de la fibra sale de `proceduralTextures.ts`; aquí se decide cómo responde a la luz.
import * as THREE from 'three';
import { bajoTecho, brisa, pbr, piel } from './materials';
import { superficie, type Superficie } from './proceduralTextures';

type Fis = THREE.MeshPhysicalMaterialParameters;
/** Serigrafía: máscara de un solo canal sobre un cuadrado de 0,9 m, y el color de la tinta. */
export interface Tinta { mascara: THREE.Texture; color: string }

/** Las UV 1 de puños, cinturilla y cuello llegan desplazadas esta cantidad: ahí la tela es canalé. */
export const CANALE = 50;

/**
 * Lo propio de cada tela. Disponible en `color`: `orm` (r hueco entre hilos, b hilo claro), `veta` (g manchas grandes, b pelusa),
 * `hilo` pespunte, `junto` cercanía a una costura, `hueco` pliegue o cavidad de la prenda. `rel` inclina la normal.
 */
const TELAS = {
  algodon: { arruga: 0.09, color: /* glsl */ `
    diffuseColor.rgb *= (0.9 + 0.2 * veta.g) * mix(0.5, 1.0, orm.r);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.3 + 0.012, orm.b * 0.45 + veta.b * 0.25);
    roughnessFactor = clamp(roughnessFactor + 0.1 * (veta.g - 0.5), 0.8, 0.95);
    // Puños y cuello: un cordón elástico cada 4,5 mm, que se apaga antes de ser más fino que un píxel
    float canal = vTela.x * 222.0, hayCanal = step(${(CANALE / 2).toFixed(1)}, vTela.y) * (1.0 - smoothstep(0.25, 0.7, fwidth(canal)));
    diffuseColor.rgb *= 1.0 - 0.36 * hayCanal * (0.5 - 0.5 * cos(canal * 6.2832));
    rel.x += 0.6 * hayCanal * sin(canal * 6.2832); rel.y += 0.35 * hayCanal * (veta.g - 0.5);
    // Cordones de la capucha: trenza en espiga
    float cordon = 1.0 - vCostura.w; vec2 tr = vTela * vec2(520.0, 330.0); float nitido = 1.0 - smoothstep(0.3, 0.9, fwidth(tr.y));
    float trenza = sin((tr.y + abs(fract(tr.x) - 0.5) * 2.0) * 6.2832);
    diffuseColor.rgb *= 1.0 + cordon * nitido * 0.22 * trenza; rel.y += cordon * nitido * 0.45 * trenza;
    roughnessFactor = mix(roughnessFactor, 0.7, cordon);` },
  nailon: { arruga: 0.16, color: /* glsl */ `
    // La guata tira de la tela hacia el pespunte: junto a él se frunce, pierde brillo y se oscurece
    float prieto = smoothstep(0.22, 0.62, hueco); vec4 f = texture2D(tVeta, vArruga * vec2(5.0, 0.7));
    rel.x += prieto * 1.5 * (f.g - 0.5); rel += 0.12 * (veta.g - 0.5);
    diffuseColor.rgb *= (0.96 + 0.08 * veta.g) * mix(0.86, 1.0, orm.r) * (1.0 - 0.2 * prieto);
    roughnessFactor = clamp(roughnessFactor + 0.1 * prieto + 0.06 * (veta.g - 0.5), 0.25, 0.45);` },
  denim: { arruga: 0.12, color: /* glsl */ `
    // Índigo: la urdimbre destiñe por fuera, así que se aclara donde roza, sobre los cantos de cada costura, y a manchas
    float gasto = clamp(junto * (0.1 + 1.3 * smoothstep(0.35, 0.7, veta.g)) + 0.32 * smoothstep(0.5, 0.75, veta.g) - 0.5 * hueco, 0.0, 1.0);
    vec3 crudo = mix(vec3(0.5), 0.55 * liso / max(0.02, max(max(liso.r, liso.g), liso.b)), 0.55); // el algodón de debajo conserva algo del tinte
    diffuseColor.rgb *= (0.82 + 0.4 * veta.g) * mix(0.6, 1.0, orm.r);
    diffuseColor.rgb = mix(diffuseColor.rgb, crudo, orm.b * (0.3 + 0.35 * gasto) + 0.15 * gasto + 0.12 * veta.b);
    roughnessFactor = clamp(roughnessFactor - 0.14 * gasto + 0.12 * (veta.g - 0.5), 0.68, 0.97);` },
  lona: { arruga: 0.0, color: /* glsl */ `
    // Los gajos de la gorra van con doble pespunte a cada lado de la costura; la visera, con cinco vueltas
    float vuelta = vCostura.x * 15.0, raya = mix(smoothstep(0.16, 0.05, abs(junto - 0.62)), smoothstep(0.2, 0.07, abs(fract(vuelta) - 0.5)) * step(0.55, vCostura.x) * step(vCostura.x, 0.94), 1.0 - vCostura.w);
    float punt = vTela.x * 1.0 + vTela.y * vCostura.w; raya *= smoothstep(0.42, 0.34, abs(fract(punt * 300.0) - 0.5)) * (1.0 - smoothstep(0.3, 0.8, fwidth(punt * 300.0)));
    diffuseColor.rgb *= (0.86 + 0.28 * veta.g) * mix(0.55, 1.0, orm.r) * (1.0 - 0.45 * smoothstep(0.86, 1.0, junto));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.5 + 0.02, orm.b * 0.5);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.7 + 0.035, raya); roughnessFactor = mix(roughnessFactor, 0.6, raya);` },
  borrego: { arruga: 0.1, color: 'diffuseColor.rgb *= 0.9 + 0.2 * veta.g;' },
};
type Tela = keyof typeof TELAS;

function tejer(cual: Tela, p: Fis, tinta?: Tinta) {
  const { arruga, color } = TELAS[cual], m = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide, fog: false, ...p });
  m.onBeforeCompile = (s) => {
    bajoTecho(s);
    const { normalMap, roughnessMap } = superficie('arrugas');
    Object.assign(s.uniforms, { tArrugas: { value: normalMap }, tVeta: { value: roughnessMap } });
    if (tinta) Object.assign(s.uniforms, { tTinta: { value: tinta.mascara }, uTinta: { value: new THREE.Color(tinta.color) } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 costura; varying vec4 vCostura; varying vec2 vTela, vArruga, vTinta;')
      .replace('#include <uv_vertex>', /* glsl */ `#include <uv_vertex>
        vCostura = costura; vTela = uv1; vTinta = uv / 0.9; vArruga = uv1 / 0.7;
        #ifdef USE_INSTANCING
          vArruga += instanceMatrix[3].x * 3.7; // que dos prendas vecinas no lleven la misma mancha
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec4 vCostura; varying vec2 vTela, vArruga, vTinta; uniform sampler2D tArrugas, tVeta;
        ${tinta ? 'uniform sampler2D tTinta; uniform vec3 uTinta;' : ''}`)
      .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
        vec4 orm = texelRoughness, veta = texture2D(tVeta, vArruga);
        float hilo = smoothstep(0.4, 0.6, vCostura.x) * ${cual === 'lona' ? '0.0' : '1.0'}, junto = vCostura.y, hueco = vCostura.z, tintado = 0.0; vec2 rel = vec2(0.0);
        vec3 liso = diffuseColor.rgb;
        ${color}
        // Pespunte: poliéster retorcido, más terso que la tela
        float torcido = (vTela.x + vTela.y) * 900.0; torcido = sin(torcido * 6.2832) * (1.0 - smoothstep(0.25, 0.8, fwidth(torcido)));
        diffuseColor.rgb = mix(diffuseColor.rgb, ${cual === 'denim' ? 'vec3(0.5, 0.27, 0.085) * (1.0 - 0.6 * hueco)' : 'liso * 0.86'} * (1.0 + 0.2 * torcido), hilo);
        roughnessFactor = mix(roughnessFactor, 0.55, hilo);
        ${tinta ? /* glsl */ `
        // La tinta tapa el poro sin llegar al fondo del punto: canto en relieve, superficie más lisa y sin pelusa
        tintado = texture2D(tTinta, vTinta).r; vec2 canto = tintado - vec2(texture2D(tTinta, vTinta + vec2(0.0007, 0.0)).r, texture2D(tTinta, vTinta + vec2(0.0, 0.0007)).r);
        rel = rel * (1.0 - 0.5 * tintado) + 0.45 * canto; tintado *= 1.0 - 0.45 * smoothstep(0.62, 0.35, orm.r); tintado *= 1.0 - hilo;
        diffuseColor.rgb = mix(diffuseColor.rgb, uTinta * (0.94 + 0.12 * veta.g) * (liso / max(vec3(0.001), diffuse)), tintado);
        roughnessFactor = mix(roughnessFactor, 0.5 + 0.12 * veta.b, tintado);` : ''}`)
      .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
        normal = normalize(mix(normal, nonPerturbedNormal, max(0.5 * tintado, hilo)) + tbn * vec3(rel + (texture2D(tArrugas, vArruga).xy * 2.0 - 1.0) * ${arruga.toFixed(2)}, 0.0));`)
      // La fibra devuelve su propio color, no blanco: una sudadera negra no puede verse gris al trasluz
      .replace('#include <lights_physical_fragment>', /* glsl */ `#include <lights_physical_fragment>
        #ifdef USE_SHEEN
          float claro = max(max(diffuseColor.r, diffuseColor.g), diffuseColor.b);
          material.sheenColor *= mix(vec3(1.0), diffuseColor.rgb / max(claro, 0.001), 0.65) * (1.0 - 0.9 * tintado) * (0.75 + 0.5 * veta.b);
        #endif`)
      // Contacto: en el fondo de un pliegue no llega reflejo del local
      .replace('#include <opaque_fragment>', /* glsl */ `{
          float llega = (1.0 - 0.75 * smoothstep(0.3, 0.9, hueco)) * mix(0.7, 1.0, orm.r);
          outgoingLight -= (1.0 - llega) * (reflectedLight.indirectSpecular + 0.5 * reflectedLight.directSpecular);
          #ifdef USE_SHEEN
            outgoingLight -= (1.0 - llega) * (sheenSpecularIndirect + 0.5 * sheenSpecularDirect);
          #endif
          outgoingLight = max(outgoingLight, 0.0);
        }
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => cual + (tinta ? 'tinta' : '');
  return m;
}

export const tela = {
  /** Felpa y camiseta gruesa: mate, con pelusa que solo se enciende al borde. */
  punto: (p: Fis = {}, tinta?: Tinta) => tejer('algodon', { ...piel('punto', 1.35), specularIntensity: 0.55, sheen: 0.3, sheenRoughness: 0.6, sheenColor: '#ffffff', ...p }, tinta),
  /** Nailon técnico: sin barniz. El brillo es el de los hilos y se estira a lo largo de la trama. */
  nailon: (p: Fis = {}) => tejer('nailon', { ...piel('nailon', 0.9), ior: 1.58, anisotropy: 0.5, clearcoat: 0.22, clearcoatRoughness: 0.34, sheen: 0.1, sheenRoughness: 0.35, sheenColor: '#ffffff', ...p }),
  denim: (p: Fis = {}) => tejer('denim', { ...pbr('denim', 1), aoMap: null, specularIntensity: 0.6, sheen: 0.1, sheenRoughness: 0.8, sheenColor: '#ffffff', ...p }),
  borrego: (p: Fis = {}) => tejer('borrego', { ...pbr('borrego', 1.3), aoMap: null, sheen: 0.2, sheenRoughness: 0.75, sheenColor: '#ffffff', ...p }),
  lona: (p: Fis = {}) => tejer('lona', { ...piel('lona', 1.1), specularIntensity: 0.5, sheen: 0.1, sheenRoughness: 0.8, sheenColor: '#ffffff', ...p }),
};

/** Cremallera de níquel: los dientes se alternan cada 2,6 mm a los dos lados del eje. */
export const cremallera = new THREE.MeshStandardMaterial({ color: '#a9a7a2', roughness: 0.3, metalness: 1, fog: false });
cremallera.onBeforeCompile = (s) => {
  bajoTecho(s);
  s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uv1; varying vec2 vDiente;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvDiente = uv1;');
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vDiente;')
    .replace('#include <roughnessmap_fragment>', /* glsl */ `#include <roughnessmap_fragment>
      float d = vDiente.y / 0.0026, ve = 1.0 - smoothstep(0.3, 0.8, fwidth(d)), diente = smoothstep(0.15, 0.4, abs(fract(d + 0.5 * step(0.0, vDiente.x)) - 0.5));
      diffuseColor.rgb *= mix(0.66, mix(0.32, 1.0, diente), ve); roughnessFactor = mix(0.42, mix(0.7, roughnessFactor, diente), ve);`);
};
cremallera.customProgramCacheKey = () => 'cremallera';

/** Lo que se cose, teje o vulcaniza encima. `map` trae el dibujo y `bumpMap` su grueso. */
const encima = (p: Fis) => {
  const m = new THREE.MeshPhysicalMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: false, ...p });
  m.onBeforeCompile = (s) => bajoTecho(s);
  m.customProgramCacheKey = () => 'encima';
  return m;
};
export const aplique = {
  /** Punto de satén: el hilo de rayón brilla más que la felpa. */
  bordado: (p: Fis) => encima({ roughness: 0.42, bumpScale: 3, sheen: 0.5, sheenRoughness: 0.35, sheenColor: '#ffffff', ...p }),
  /** Silicona moldeada: canto redondo y brillo ancho y apagado. */
  caucho: (p: Fis) => encima({ roughness: 0.52, bumpScale: 5, specularIntensity: 0.8, ...p }),
  /** Etiqueta tejida en telar, plana y satinada. */
  etiqueta: (p: Fis) => encima({ roughness: 0.62, bumpScale: 1.6, sheen: 0.3, sheenRoughness: 0.5, sheenColor: '#ffffff', ...p }),
};

/** Ropa colgada: el bajo se mece unos milímetros y cada percha lleva su compás. La percha está en el origen de la prenda. */
export function mecer<T extends THREE.Material>(m: T): T {
  const antes = m.onBeforeCompile, clave = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    antes(s, r);
    s.uniforms.uBrisa = brisa;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uBrisa;')
      .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
        float fase = instanceMatrix[3].x * 5.0 + instanceMatrix[3].z * 7.0;
        transformed.z -= 0.014 * min(position.y, 0.0) * (sin(uBrisa * 0.8 + fase) + 0.4 * sin(uBrisa * 1.7 + fase * 2.0 + position.x * 4.0));`);
  };
  m.customProgramCacheKey = () => `${clave}mecida`;
  return m;
}

// Las prendas llevan dos juegos de UV: el 0 proyecta el estampado y el 1 sigue el hilo del tejido
for (const t of ['punto', 'nailon', 'lona', 'denim', 'borrego'] satisfies Superficie[]) {
  const m = superficie(t);
  m.normalMap.channel = m.roughnessMap.channel = 1;
  if (t === 'denim' || t === 'borrego') m.map.channel = 1; // pedir el color de las demás obligaría a hornearlo
  m.normalMap.anisotropy = m.roughnessMap.anisotropy = 8;
}
// Las manchas miden centímetros: no necesitan el filtro que pide el hilo
superficie('arrugas').normalMap.anisotropy = superficie('arrugas').roughnessMap.anisotropy = 2;
