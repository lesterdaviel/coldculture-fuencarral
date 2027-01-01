// Biblioteca de materiales PBR. Todas las texturas salen de `proceduralTextures.ts`.
import * as THREE from 'three';
import { MEDIDAS } from './logica';
import { RUIDO_GLSL, superficie, type Superficie } from './proceduralTextures';

export const PALETA = {
  rojo: '#e63329', negro: '#0a0a0a', roto: '#f2f0e6', hormigon: '#8c8c8c',
} as const;

/**
 * Filtrado de toda la escena. El relieve que ya no cabe en un píxel no se pierde: al promediarse, su normal se acorta, y ese hueco pasa a
 * rugosidad (Toksvig). Así un metal cepillado o una piedra se ven igual de lejos que de cerca, sin destellos que saltan.
 * Parada, además, el color y el relieve se leen más finos (`uMuestra[1]`, en niveles de mapa): lo que en movimiento bailaría lo alisa la suma.
 */
const trozos = THREE.ShaderChunk;
/**
 * [0]: muestra de la acumulación, de 0 a 1. Gira los filtros con grano por píxel (sombras, oclusión, reflejos) para que, parada, la suma los
 * deje lisos. [1]: cuánto más finos se leen los mapas. En una matriz tipada, que al clonar los uniformes de cada material se comparte en vez de copiarse.
 */
export const muestra = { value: new Float32Array(2) };
Object.assign(THREE.ShaderLib.physical.uniforms, { uMuestra: muestra });
trozos.shadowmap_pars_fragment = trozos.shadowmap_pars_fragment
  .replace('return fract( 52.9829189', '#ifdef STANDARD\nposition.x += uMuestra[0] * 97.0;\n#endif\nreturn fract( 52.9829189');
trozos.map_pars_fragment += '\n#ifdef STANDARD\nuniform float uMuestra[2];\n#define FINO , uMuestra[1]\n#else\n#define FINO\n#endif\n';
trozos.map_fragment = trozos.map_fragment.replace('texture2D( map, vMapUv )', 'texture2D( map, vMapUv FINO )');
trozos.normal_fragment_maps = trozos.normal_fragment_maps
  .replace('vec3 mapN = texture2D( normalMap, vNormalMapUv )', 'vec3 mapN = texture2D( normalMap, vNormalMapUv FINO )')
  .replace('mapN.xy *= normalScale;', /* glsl */ `
    #ifdef STANDARD
      float corta = min(dot(mapN, mapN), 1.0), falta = max(1.0 - corta - 0.012, 0.0); // menos de eso es redondeo de 8 bits
      roughnessFactor = pow(pow(roughnessFactor, 4.0) + min(falta / (sqrt(corta) * (3.0 - corta)) * dot(normalScale, normalScale) * 0.5, 0.25), 0.25);
    #endif
    mapN.xy *= normalScale;`);

type Std = THREE.MeshStandardMaterialParameters;
type Fis = THREE.MeshPhysicalMaterialParameters;
const std = (p: Std) => new THREE.MeshStandardMaterial(p);
const fis = (p: Fis) => new THREE.MeshPhysicalMaterial(p);

/**
 * Three escribe el cálculo del brillo entero una vez por luz. Con seis focos y cuatro superficies luminosas, cada material de la tienda tardaba
 * de medio segundo a dos en compilarse. Aquí solo se despliega la sombra de cada foco, que no puede ir en un bucle, y el brillo se calcula en
 * uno de verdad: la misma cuenta, con una sola copia. De paso, el foco que no llega a un punto no se calcula.
 */
trozos.lights_fragment_begin = trozos.lights_fragment_begin
  .replace(/#if \( NUM_SPOT_LIGHTS > 0 \) && defined\( RE_Direct \)[\s\S]*?#pragma unroll_loop_end\s*#endif/, /* glsl */ `#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )
    vec4 tapado = vec4(1.0);
    #if defined( USE_SHADOWMAP ) && NUM_SPOT_LIGHT_SHADOWS > 0
      if (receiveShadow) {
        #pragma unroll_loop_start
        for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
          tapado[ i ] = getShadow( spotShadowMap[ i ], spotLightShadows[ i ].shadowMapSize, spotLightShadows[ i ].shadowIntensity, spotLightShadows[ i ].shadowBias, spotLightShadows[ i ].shadowRadius, vSpotLightCoord[ i ] );
        }
        #pragma unroll_loop_end
      }
    #endif
    #ifdef SIN_BRILLO_DE_FOCO
      vec3 sinFoco = reflectedLight.directSpecular, sinFocoLaca = clearcoatSpecularDirect;
    #endif
    for (int j = 0; j < NUM_SPOT_LIGHTS; j ++) {
      getSpotLightInfo( spotLights[ j ], geometryPosition, directLight );
      if (!directLight.visible) continue;
      #if NUM_SPOT_LIGHT_SHADOWS > 0
        if (j < NUM_SPOT_LIGHT_SHADOWS) directLight.color *= dot(tapado, vec4(equal(ivec4(j), ivec4(0, 1, 2, 3))));
      #endif
      RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    }
    #ifdef SIN_BRILLO_DE_FOCO
      reflectedLight.directSpecular = sinFoco; clearcoatSpecularDirect = sinFocoLaca;
    #endif
  #endif`)
  // Las de área no llevan sombra: caben en un bucle de verdad
  .replace(/(RectAreaLight rectAreaLight;\s*)#pragma unroll_loop_start([\s\S]*?)#pragma unroll_loop_end/, '$1$2');
trozos.lights_physical_pars_fragment = trozos.lights_physical_pars_fragment.replace('texture2D( ltc_2, uv )', 'textureLod( ltc_2, uv, 0.0 )'); // no tiene niveles, y una derivada obligaría a desplegarlo

/** Color + normal + rugosidad + oclusión de una superficie. La rugosidad del mapa manda (factor 1). */
export function pbr(nombre: Superficie, relieve = 1): Std {
  const { map, normalMap, roughnessMap, aoMap } = superficie(nombre);
  return { map, normalMap, roughnessMap, aoMap, roughness: 1, normalScale: new THREE.Vector2(relieve, relieve) };
}
/** Solo microrrelieve y rugosidad: el color lo pone el material. */
export function piel(nombre: Superficie, relieve = 1): Std {
  const { normalMap, roughnessMap } = superficie(nombre);
  return { normalMap, roughnessMap, roughness: 1, normalScale: new THREE.Vector2(relieve, relieve) };
}
const metal = (nombre: Superficie, relieve = 1): Std =>
  ({ ...piel(nombre, relieve), metalnessMap: superficie(nombre).metalnessMap, metalness: 1 });

/* ---------- Envejecido en coordenadas de mundo ---------- */

/**
 * Suciedad que no se repite con la textura: depende de la posición real en el edificio.
 * `glsl` puede modificar `diffuseColor`, `roughnessFactor` y `gCharco` (1 = agua: alisa la normal).
 */
/** Segundos de brisa. Todo lo que se mece lee este reloj; si se pide menos movimiento, no avanza. */
export const brisa = { value: 0 };

/** Alumbrado público cálido, de unos 3000 K. */
export const LAMPARA = '#ffb46b';

export function envejecer<T extends THREE.MeshStandardMaterial>(m: T, clave: string, glsl = ''): T {
  // Fuera no llegan los focos ni las luces de área del local: se quitan del shader y salen gratis
  const luces = THREE.ShaderChunk.lights_fragment_begin
    .replace('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0')
    .replace('#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )', '#if 0');
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vMundo;')
      .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
        #ifdef USE_INSTANCING
          vMundo = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).xyz;
        #else
          vMundo = (modelMatrix * vec4(transformed, 1.0)).xyz;
        #endif`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vMundo;\n${glsl ? RUIDO_GLSL : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nfloat gCharco = 0.0;\n${glsl ? `{ ${glsl} }` : ''}`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(mix(normal, nonPerturbedNormal, gCharco));')
      .replace('#include <lights_fragment_begin>', luces);
  };
  m.customProgramCacheKey = () => clave;
  return m;
}

/** Vuelos que escurren agua: imposta de la planta baja, losas de los balcones y cornisa. */
const VUELOS = [4.2, ...MEDIDAS.niveles.slice(1).map((y) => y - 0.33), MEDIDAS.cornisa - 0.94];
/** Humedad que sube del suelo, chorretones bajo cada vuelo y manchas grandes. `pega`: cuánto agarra la suciedad. */
const fachada = (pega = 1, extra = '') => /* glsl */ `
  float a = vMundo.x + vMundo.z * 1.37;
  float hilo = fbm(vec2(a * 0.11, vMundo.y * 0.012), vec2(64.0, 8.0), 5);
  float mancha = fbm(vec2(a, vMundo.y) * 0.045 + 0.5, vec2(8.0), 5);
  float zocalo = smoothstep(1.15, 0.0, vMundo.y + (mancha - 0.5) * 1.3);
  float caida = 0.0, bajoVuelo = 0.0;
  float losa = smoothstep(1.3, 1.1, abs(abs(vMundo.x) - ${MEDIDAS.arcos[1]})) * step(-0.4, vMundo.z); // los balcones no cruzan la fachada
  ${VUELOS.map((y, i) => `{ float d = ${y.toFixed(2)} - vMundo.y, k = step(0.0, d)${i % 4 ? ' * losa' : ''}; caida = max(caida, smoothstep(1.7, 0.0, d) * k); bajoVuelo = max(bajoVuelo, exp(-d * 4.5) * k); }`).join('\n  ')}
  caida *= smoothstep(0.36, 0.66, hilo);
  float sucio = clamp(zocalo * 0.62 + caida * 0.6, 0.0, 0.8) * ${pega.toFixed(2)};
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.42, 0.38, 0.34), sucio);
  diffuseColor.rgb *= 1.0 + ${(0.36 * pega).toFixed(2)} * (mancha - 0.5);
  roughnessFactor = mix(roughnessFactor, 0.48, zocalo * 0.55);
  ${extra}`;

/** Las caras que miran al suelo no las lava la lluvia: la mugre se queda. */
const PIEDRA = fachada(1, /* glsl */ `
  float boca = smoothstep(0.35, 0.95, -normalize(cross(dFdx(vMundo), dFdy(vMundo))).y);
  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.6, 0.56, 0.5), boca * (0.55 + 0.45 * mancha));`);

/** Vidriado: la suciedad resbala. Cada pieza tiene su tono en el edificio entero, así que la textura repetida no se nota. */
const AZULEJO = fachada(0.75, /* glsl */ `
  vec3 z = h23(floor(vec2(vMundo.x + 0.1, vMundo.y - ${MEDIDAS.bajo}) / 0.2) + 200.0);
  diffuseColor.rgb *= 0.95 + 0.1 * z.x; diffuseColor.rgb *= mix(vec3(1.0), vec3(1.05, 0.96, 0.84), step(0.965, z.y) * 0.8);
  diffuseColor.rgb *= 1.0 - 0.42 * bajoVuelo;                                   // polvo al resguardo del balcón
  float goteo = smoothstep(0.16, 0.0, abs(abs(abs(vMundo.x) - ${MEDIDAS.arcos[1]}) - 1.12)) * caida; // sales donde gotea la losa
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.7, 0.62), goteo * 0.28);
  roughnessFactor = clamp(roughnessFactor + 0.3 * sucio + 0.22 * bajoVuelo + 0.3 * goteo, 0.0, 1.0);`);

/** El óxido asoma donde el hierro entra en la piedra: pies de los balaustres y de lo que pisa la acera. */
const HIERRO = /* glsl */ `
  float pie = smoothstep(0.1, 0.0, vMundo.y) * step(-0.05, vMundo.y);
  ${MEDIDAS.niveles.map((y) => `{ float d = vMundo.y - ${(y - 0.02).toFixed(2)}; pie = max(pie, smoothstep(0.09, 0.0, d) * step(-0.05, d)); }`).join('\n  ')}
  pie *= smoothstep(0.35, 0.6, fbm(vec2(vMundo.x + vMundo.z, vMundo.y) * 0.25, vec2(64.0), 4));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.055, 0.026), pie * 0.75);
  roughnessFactor = mix(roughnessFactor, 0.9, pie);`;

/** Firme mojado: el agua oscurece la piedra, cierra el poro y se acumula en los charcos. */
const MOJADO = /* glsl */ `
  float g = smoothstep(0.54, 0.66, fbm(vMundo.xz * 0.052 + 0.37, vec2(16.0), 5));
  float arriba = step(vMundo.y, 0.02);
  diffuseColor.rgb *= mix(1.0, 0.58, arriba * (0.6 + 0.4 * g));
  roughnessFactor = mix(roughnessFactor * 0.8, 0.045, g * arriba); gCharco = g * arriba * 0.94;`;

/** Los sillares guardan sombra y mugre contra cada marco, y cada placa trae su tono de la cantera. */
const SILLAR = fachada(1, /* glsl */ `
  vec2 h = vec2(abs(abs(vMundo.x) - ${MEDIDAS.arcos[1]}), vMundo.y);
  float borde = h.y < ${MEDIDAS.vano.h.toFixed(2)} ? h.x - ${(MEDIDAS.vano.w / 2).toFixed(2)} : h.y - ${MEDIDAS.vano.h.toFixed(2)} - ${MEDIDAS.vano.flecha} * (1.0 - pow(h.x / ${(MEDIDAS.vano.w / 2).toFixed(2)}, 2.0));
  diffuseColor.rgb *= 1.0 - 0.45 * exp(-max(borde, 0.0) * 16.0);
  vec2 cual = vec2(step(-1.95, vMundo.x) + step(1.95, vMundo.x), floor((vMundo.y - 0.66) / 0.9));
  diffuseColor.rgb *= 0.93 + 0.14 * fract(sin(dot(cual, vec2(12.99, 78.23))) * 43758.5);
  float junta = smoothstep(-0.006, -0.0045, vMundo.z) * smoothstep(-0.0035, -0.0045, vMundo.z);                             // mortero al fondo de la llaga
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.12, 0.105), junta * 0.7);
  roughnessFactor = mix(roughnessFactor, 0.95, junta);`);

/** Chapa lacada en la calle: aguas en el barniz, huellas, polvo en la parte baja y algún goteo. */
const LACA = /* glsl */ `
  vec2 q = vec2(vMundo.x + vMundo.z, vMundo.y);
  float velo = smoothstep(0.48, 0.72, fbm(q * 0.23, vec2(64.0), 5));
  float gota = smoothstep(0.58, 0.72, fbm(vec2(q.x * 0.6, q.y * 0.035), vec2(64.0), 4));
  float polvo = smoothstep(0.7, 0.0, vMundo.y);
  gVelo = 0.09 * velo + 0.04 * gota + 0.2 * polvo;
  roughnessFactor = clamp(roughnessFactor + 0.08 * velo + 0.3 * polvo, 0.0, 1.0);
  diffuseColor.rgb *= 1.0 - 0.04 * gota; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.2, 0.13, 0.11), polvo * 0.16);`;

/** Exterior: recibe el entorno de cielo (`scene.environment`). */
export const ext = {
  granito: envejecer(std(pbr('granito')), 'fachada', fachada()),
  sillar: envejecer(std(pbr('sillar', 1.25)), 'sillar', SILLAR),
  azulejo: envejecer(std(pbr('azulejo')), 'liso'),
  ladrillo: envejecer(std(pbr('ladrillo')), 'fachada', fachada()),
  revoco: envejecer(std(pbr('revoco')), 'fachada', fachada()),
  moldura: envejecer(std(pbr('caliza')), 'piedra', PIEDRA),
  // Azulejo de las viviendas y sus cenefas. No se hornean: la textura repetida es más nítida que el atlas a cualquier distancia
  ceramica: envejecer(fis({ ...pbr('ceramica'), clearcoat: 0.14, clearcoatRoughness: 0.3 }), 'ceramica', AZULEJO),
  cenefa: envejecer(fis({ ...pbr('cenefa'), clearcoat: 0.14, clearcoatRoughness: 0.3 }), 'ceramica', AZULEJO),
  losas: envejecer(std(pbr('losas')), 'mojado', MOJADO),
  adoquin: envejecer(std(pbr('adoquin')), 'mojado', MOJADO),
  bordillo: envejecer(std({ ...pbr('cal'), color: '#a5a29d' }), 'mojado', MOJADO),
  // El color va por instancia: cada teja sale del horno con su tono
  teja: envejecer(std({ ...pbr('arcilla'), side: THREE.DoubleSide }), 'liso'),
  forja: envejecer(std({ ...pbr('forja'), ...metal('forja') }), 'hierro', HIERRO),
  zinc: envejecer(std({ ...metal('cepillado'), color: '#8d9296', roughness: 1.6, metalness: 0.75 }), 'liso'),
  // Madera pintada de balcones y contraventanas; el matiz de cada hoja va por instancia
  carpinteria: envejecer(std({ ...piel('cal', 0.5), color: '#3a4349' }), 'liso'),
  hoja: envejecer(std({ color: '#ffffff', roughness: 0.8 }), 'liso'),
  plastico: envejecer(std({ color: '#d5d3cb', roughness: 0.55 }), 'liso'),
  cable: envejecer(std({ color: '#141414', roughness: 0.7 }), 'liso'),
  estratos: envejecer(std(pbr('estratos')), 'liso'),
  hormigon: envejecer(std(pbr('hormigon')), 'liso'),
  piedra: envejecer(std({ ...piel('sillar', 1.4), flatShading: true }), 'liso'),
  rojo: envejecer(fis({
    ...piel('resina', 0.35), color: '#de120c', roughness: 0.9, metalness: 0.04, clearcoat: 0.5, clearcoatRoughness: 0.24,
    clearcoatNormalMap: superficie('resina').normalMap, clearcoatNormalScale: new THREE.Vector2(0.2, 0.2),
  }), 'laca', LACA),
  /**
   * Luna de escaparate: sin `transmission`, que obligaría a dibujar la escena dos veces.
   * Se suma el reflejo entero, que crece con el ángulo, y el fondo pierde lo que absorbe un laminado.
   * El índice cuenta las dos caras de la hoja: 1,52 en cada una reflejan juntas lo que una sola de 1,85.
   */
  vidrio: envejecer(fis({
    color: '#000000', roughness: 0.02, ior: 1.85, transparent: true, opacity: 0.14, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, envMapIntensity: 2.4,
  }), 'liso'),
};

const lacado = ext.rojo.onBeforeCompile;
ext.rojo.onBeforeCompile = (s, r) => {
  lacado(s, r);
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nfloat gVelo = 0.0;')
    .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoatRoughness = min(material.clearcoatRoughness + gVelo, 1.0);')
    // Las dos primeras puntuales son el rebote de los propios rótulos en la acera: a un metro del dintel lo quemaban en naranja
    .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight );\nif ( UNROLLED_LOOP_INDEX < 2 ) directLight.color *= 0.04;');
};

// Vidrio antiguo: aguas fijas que deforman el reflejo y una vibración mínima, la de una hoja con el paso de la calle
const liso = ext.vidrio.onBeforeCompile;
ext.vidrio.onBeforeCompile = (s, r) => {
  liso(s, r);
  s.uniforms.uBrisa = brisa;
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform float uBrisa;')
    .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
      nonPerturbedNormal = normalize(nonPerturbedNormal + vec3(
        0.011 * sin(vMundo.y * 2.3 + vMundo.x * 1.1) + 0.004 * sin(uBrisa * 0.42 + vMundo.y * 1.3 + vMundo.x),
        0.008 * sin(vMundo.x * 2.9 + vMundo.y * 0.7) + 0.003 * sin(uBrisa * 0.31 + vMundo.x * 1.7), 0.0));`)
    .replace('normal = normalize(mix(normal, nonPerturbedNormal, gCharco));', 'normal = nonPerturbedNormal;')
    // El rebote de los rótulos es una superficie, no una bombilla: en la luna se veía como un punto de luz flotando ante la ropa
    .replace('getPointLightInfo( pointLight, geometryPosition, directLight );', 'getPointLightInfo( pointLight, geometryPosition, directLight );\nif ( UNROLLED_LOOP_INDEX < 2 ) directLight.color *= 0.0;')
    // El entorno está en el infinito y no sabe que delante hay una calle: donde el reflejo cae sobre el asfalto, se apaga
    .replace('#include <opaque_fragment>', /* glsl */ `
      vec3 rayo = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
      vec2 cae = vMundo.xz + rayo.xz * (vMundo.y + 0.12) / max(-rayo.y, 1e-3);
      outgoingLight *= mix(0.35, 1.0, max(step(-1e-3, rayo.y), smoothstep(6.9, 7.5, max(cae.y, abs(cae.x) + 1.7))));
      #include <opaque_fragment>`);
};
ext.vidrio.customProgramCacheKey = () => 'vidrio';

// El nombre identifica cada material en la exportación a Blender (`blender/hornear.py`)
for (const [k, m] of Object.entries(ext)) m.name = k;

/**
 * El local tiene techo, pero la luz de cielo no proyecta sombra y lo atraviesa. `x`: parte que entra de verdad.
 * `y`: exposición del interior visto desde fuera. `z`: brillo de lacas y resina, que desde arriba devuelven los paneles blancos
 * del techo y vuelven rosa el rojo. Dentro de la tienda los tres valen 1 y no cambian nada.
 */
export const techo = { value: new THREE.Vector3(1, 1, 1) };
export function bajoTecho(s: THREE.WebGLProgramParametersWithUniforms, luces: string = THREE.ShaderChunk.lights_fragment_begin) {
  s.uniforms.uTecho = techo;
  s.fragmentShader = s.fragmentShader
    .replace('#include <common>', '#include <common>\nuniform vec3 uTecho;')
    .replace('#include <lights_fragment_begin>', luces.replace(/(getHemisphereLightIrradiance|getIndirectLightRadiance)\(/g, 'uTecho.x * $1('))
    .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
      float brillo = mix(uTecho.z, 1.0, metalnessFactor);
      // Desde la calle, el foco reflejado en la resina era una mancha blanca en mitad de la puerta: se le pone tope
      vec3 tope = vec3(0.04 / (1.001 - brillo));
      reflectedLight.directSpecular = min(reflectedLight.directSpecular * brillo, tope); reflectedLight.indirectSpecular *= brillo;
      #ifdef USE_CLEARCOAT
        clearcoatSpecularDirect = min(clearcoatSpecularDirect * brillo, tope); clearcoatSpecularIndirect *= brillo;
      #endif`)
    .replace('#include <opaque_fragment>', 'outgoingLight *= uTecho.y;\n#include <opaque_fragment>');
}

/** Las luces puntuales son todas de la calle: dentro solo dejarían destellos a través del muro. */
function sinCalle<T extends Record<string, THREE.Material>>(lista: T): T {
  const luces = THREE.ShaderChunk.lights_fragment_begin.replace('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0');
  for (const m of Object.values(lista)) {
    m.onBeforeCompile = (s) => bajoTecho(s, luces);
    m.customProgramCacheKey = () => 'interior';
  }
  return lista;
}

/** Interior: con su propio entorno capturado, independiente de la hora. */
export const int = sinCalle({
  rojoSuelo: fis({
    color: '#b80f09', roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, fog: false,
    normalMap: superficie('resina').normalMap, normalScale: new THREE.Vector2(0.5, 0.5),
    clearcoatNormalMap: superficie('resina').normalMap, clearcoatNormalScale: new THREE.Vector2(0.7, 0.7),
  }),
  rojo: fis({ ...piel('resina', 0.7), color: '#bd130c', roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.06, fog: false }),
  // Instalación de altavoces: laca de alto brillo, firma en rojo oscuro y piezas negras
  laca: fis({ color: '#b50012', metalness: 0.12, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.07, ior: 1.5, fog: false }),
  firma: fis({ color: '#3a0207', metalness: 0.12, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12, side: THREE.DoubleSide, fog: false }),
  cono: std({ color: '#5a5a61', roughness: 0.5, vertexColors: true, side: THREE.DoubleSide, fog: false }),
  guardapolvo: std({ color: '#0e0e10', roughness: 0.38, side: THREE.DoubleSide, fog: false }),
  aro: std({ color: '#131415', roughness: 0.55, side: THREE.DoubleSide, fog: false }),
  soporte: std({ color: '#060607', roughness: 0.42, metalness: 0.5, fog: false }),
  cable: std({ color: '#0a0a0b', roughness: 0.35, fog: false }),
  rotulo: fis({ color: '#a5080f', roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.16, fog: false }),
  rojoMate: std({ ...piel('cal', 0.6), color: '#7d0f0b', fog: false }),
  blanco: std({ ...piel('microcemento'), color: '#e9e6de', roughness: 1.7, fog: false }),
  columna: fis({ ...piel('microcemento'), color: '#dcd6cf', roughness: 1.1, clearcoat: 0.3, clearcoatRoughness: 0.3, fog: false }),
  cromo: std({ color: '#d4d4d6', roughness: 0.13, metalness: 1, fog: false }),
  acero: fis({ ...metal('cepillado'), color: '#a9abaf', anisotropy: 0.7, fog: false }),
  // Sala blanca: acero inoxidable cepillado, panel liso y fundición lacada
  inox: fis({ ...metal('cepillado', 0.6), color: '#b4b9bf', metalness: 0.95, roughness: 0.9, anisotropy: 0.65, fog: false }), // el mapa deja la rugosidad real en torno a 0,25
  panel: std({ color: '#fafafa', roughness: 0.55, emissive: '#ffffff', emissiveIntensity: 0.1, side: THREE.DoubleSide, fog: false }),
  fundicion: fis({ color: '#f1efec', roughness: 0.36, clearcoat: 0.6, clearcoatRoughness: 0.14, fog: false }),
  /** Cremalleras, ojales, botones y remaches: níquel satinado, para que no espejee como el mobiliario. */
  herraje: std({ ...piel('cepillado', 0.6), color: '#9d9b97', roughness: 0.95, metalness: 1, fog: false }),
  negro: std({ ...piel('goma'), color: '#0d0d0e', roughness: 0.9, fog: false }),
  goma: std({ ...pbr('goma', 1.4), side: THREE.DoubleSide, fog: false }),
  carbono: fis({ ...pbr('carbono', 1.2), side: THREE.DoubleSide, clearcoat: 0.6, clearcoatRoughness: 0.25, fog: false }),
  hormigon: std({ ...pbr('encofrado', 1.1), fog: false }),
  perfil: std({ color: '#d2d4d7', roughness: 0.3, metalness: 1, fog: false }),
  aceroOscuro: fis({ ...metal('cepillado', 0.6), color: '#6a6c70', metalness: 0.95, anisotropy: 0.5, fog: false }),
  cemento: std({ ...pbr('encofrado'), color: '#c9c7c3', roughness: 0.85, fog: false }),
  microcemento: fis({ ...pbr('microcemento'), roughness: 0.6, clearcoat: 0.5, clearcoatRoughness: 0.16, fog: false }),
});

// Los focos de relleno cuelgan donde en el techo solo hay paneles: mirando al suelo, su brillo era una bombilla que no existe
for (const m of [int.rojoSuelo, int.microcemento]) m.defines = { ...m.defines, SIN_BRILLO_DE_FOCO: '' };

/**
 * Laca de la instalación: solo refleja el local capturado, que trae los paneles del techo con su forma; el foco y las luces de área
 * dejaban una mancha redonda y un velo gris. Los paneles se dibujan topados para no dar halo: aquí lo blanco recupera su intensidad.
 * Los costados se ven entre piezas muy juntas, donde casi no entra luz.
 */
for (const [m, brillo] of [[int.laca, 13], [int.firma, 2]] as const) {
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    base(s, r);
    s.fragmentShader = s.fragmentShader
      .replace('#include <opaque_fragment>', /* glsl */ `
        float hueco = mix(0.16, 1.0, smoothstep(0.5, 0.82, abs(inverseTransformDirection(normal, viewMatrix).x)));
        vec3 reflejo = reflectedLight.indirectSpecular * (1.0 - material.clearcoat * Fcc) + clearcoatSpecularIndirect * material.clearcoat;
        // Solo se refuerza lo que llega del techo, y menos cuanto más rasante: desde la puerta, la sala blanca volvía rosa el panel
        float arriba = smoothstep(0.3, 0.55, inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix).y);
        reflejo *= mix(1.0, max(1.0, ${brillo.toFixed(1)} * 0.05 / max(Fcc.g, 0.05)), smoothstep(0.012, 0.05, reflejo.b) * arriba) * hueco * hueco;
        reflejo = min(reflejo, vec3(0.8)) * mix(1.0, 0.45, smoothstep(0.08, 0.5, Fcc.g) * (1.0 - arriba));
        outgoingLight = ((reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * (1.0 - material.clearcoat * Fcc) + reflejo) * hueco * uTecho.y;
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => `laca${brillo}`;
}

/** Las luces de la sala roja no llevan sombra y tiñen de rosa, a través de la pared, lo que es blanco o de acero. Se deja lo justo para que no parezca gris. */
const NEUTRA = 'outgoingLight = mix(vec3(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722))), outgoingLight, 0.12);';

// Lo rojo tiñe las columnas: la zona de entrada por delante y el banco por el lado del pasillo
const lacaBlanca = int.fundicion.onBeforeCompile;
int.fundicion.onBeforeCompile = (s, r) => {
  lacaBlanca(s, r);
  s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
    vec3 nM = inverseTransformDirection(normal, viewMatrix), pM = cameraPosition - inverseTransformDirection(vViewPosition, viewMatrix) * length(vViewPosition);
    vec3 banco = vec3(0.0, 0.5, clamp(pM.z, -10.4, -8.4)) - pM;
    float rebote = 0.24 * max(nM.z, 0.0) * smoothstep(-7.6, -6.3, pM.z) * (1.0 - 0.6 * smoothstep(0.6, 3.0, pM.y)) + 0.7 * max(dot(nM, normalize(banco)), 0.0) / (1.0 + dot(banco, banco));
    ${NEUTRA} outgoingLight *= vec3(1.02, 1.0, 0.965);
    outgoingLight *= mix(vec3(1.0), vec3(1.0, 0.36, 0.33), clamp(rebote, 0.0, 1.0));
    #include <opaque_fragment>`);
};
int.fundicion.customProgramCacheKey = () => 'fundicion';

// Hormigón: cada tablero fraguó a su tono y hay aguas verticales de varios metros, así que la textura repetida no se nota
const interior = int.hormigon.onBeforeCompile;
int.hormigon.onBeforeCompile = (s, r) => {
  interior(s, r);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${RUIDO_GLSL}`).replace('#include <map_fragment>', /* glsl */ `#include <map_fragment>
    vec3 pH = cameraPosition - inverseTransformDirection(vViewPosition, viewMatrix) * length(vViewPosition); float aH = pH.x + pH.z;
    diffuseColor.rgb *= 0.74 + 0.36 * fbm(vec2(aH * 0.13, pH.y * 0.02), vec2(64.0), 5) + 0.16 * fbm(vec2(aH, pH.y) * 0.03, vec2(64.0), 4) + 0.05 * h21(vec2(floor(aH / 1.25) + 40.0, 3.0));`)
    .replace('#include <opaque_fragment>', 'outgoingLight = mix(dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722)) * vec3(1.035, 1.0, 0.95), outgoingLight, 0.3);\n#include <opaque_fragment>');
};
int.hormigon.customProgramCacheKey = () => 'encofrado';

int.perfil.onBeforeCompile = (s, r) => {
  interior(s, r);
  s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `${NEUTRA}\n#include <opaque_fragment>`);
};
int.perfil.customProgramCacheKey = () => 'perfil';
int.aceroOscuro.onBeforeCompile = int.perfil.onBeforeCompile;
int.aceroOscuro.customProgramCacheKey = int.perfil.customProgramCacheKey;
int.columna.onBeforeCompile = int.perfil.onBeforeCompile; // las cerchas del techo
int.columna.customProgramCacheKey = int.perfil.customProgramCacheKey;
