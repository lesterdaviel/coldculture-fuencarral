// Maqueta horneada en Blender (opcional). Si `public/modelos/exterior.glb` no está, manda la versión procedural.
import * as THREE from 'three';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/**
 * El mapa emisivo ya trae la luz nocturna difusa de Cycles: de las luces puntuales solo se queda el brillo.
 * El canal azul del ORM no es metal sino agua, y decide dónde hay barniz de charco.
 */
function adaptar(origen: THREE.MeshStandardMaterial) {
  const m = new THREE.MeshPhysicalMaterial({
    name: `horneado-${origen.name}`, map: origen.map, normalMap: origen.normalMap, emissiveMap: origen.emissiveMap,
    aoMap: origen.aoMap, roughnessMap: origen.roughnessMap, metalnessMap: origen.roughnessMap,
    roughness: 1, metalness: 0, emissive: '#fff', emissiveIntensity: 0,
    clearcoat: origen.name === 'firme' ? 1 : 0, clearcoatRoughness: 0.02,
  });
  const luces = THREE.ShaderChunk.lights_fragment_begin
    // Las puntuales van primero en este bloque: justo después se descarta su parte difusa
    .replace('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )', 'reflectedLight.directDiffuse = vec3( 0.0 );\n#if 0')
    .replace('#if ( NUM_RECT_AREA_LIGHTS > 0 ) && defined( RE_Direct_RectArea )', '#if 0');
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= texelMetalness.b;\n#endif')
      .replace('#include <lights_fragment_begin>', luces);
  };
  m.customProgramCacheKey = () => 'horneado';
  return m;
}

/** `ligero`: el mismo modelo con el relieve y la rugosidad a la mitad de resolución (`blender/aligerar.mjs`), 7 MB en vez de 18. */
export async function cargarHorneado(renderer: THREE.WebGLRenderer, ligero = false) {
  const draco = new DRACOLoader(), ktx2 = new KTX2Loader().detectSupport(renderer);
  try {
    const { scene } = await new GLTFLoader().setDRACOLoader(draco).setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder)
      .loadAsync(`${import.meta.env.BASE_URL}modelos/exterior${ligero ? '-movil' : ''}.glb`);
    const materiales = new Map<THREE.Material, THREE.MeshPhysicalMaterial>();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const origen = m.material as THREE.MeshStandardMaterial;
      if (!materiales.has(origen)) materiales.set(origen, adaptar(origen));
      m.material = materiales.get(origen)!;
      for (const t of [origen.map, origen.normalMap, origen.roughnessMap, origen.emissiveMap]) if (t) t.anisotropy = 16; // three lo limita a lo que admita la gráfica
      m.castShadow = m.receiveShadow = true;
    });
    return {
      raiz: scene,
      /** Luz nocturna horneada, de 0 a 1. */
      luces(n: number) { for (const m of materiales.values()) m.emissiveIntensity = n * NOCHE; },
    };
  } catch (e) {
    console.info('Sin maqueta horneada: se usa la procedural.', e);
    return null;
  } finally {
    draco.dispose();
    ktx2.dispose();
  }
}
/** El script normaliza el mapa nocturno; esta es su ganancia en la escena. */
const NOCHE = 2.2;
