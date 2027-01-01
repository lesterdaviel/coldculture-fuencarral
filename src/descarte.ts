// Three.js descarta lo que queda fuera de cuadro por su esfera. Un lote que recorre la fachada entera tiene una de 20 m que también
// envuelve la tienda: desde dentro se dibujaba completo, de espaldas y en cada reflejo. Con la caja del lote, no.
import * as THREE from 'three';

const cajas = new WeakMap<THREE.Object3D, THREE.Box3>();
const porEsfera = THREE.Frustum.prototype.intersectsObject;
THREE.Frustum.prototype.intersectsObject = function (o) {
  if (!porEsfera.call(this, o)) return false;
  const caja = cajas.get(o);
  return !caja || this.intersectsBox(caja);
};

/** Anota la caja de todo lo que no se mueve de su sitio. `margen`: lo que puede salirse al mecerse. */
export function encajar(raiz: THREE.Object3D, moviles: THREE.Object3D[] = [], margen = 0.35) {
  raiz.updateMatrixWorld(true);
  const visitar = (o: THREE.Object3D) => {
    if (moviles.includes(o)) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && m.frustumCulled) {
      const lote = m instanceof THREE.InstancedMesh ? m : m.geometry;
      if (!lote.boundingBox) lote.computeBoundingBox();
      cajas.set(m, lote.boundingBox!.clone().applyMatrix4(m.matrixWorld).expandByScalar(margen));
    }
    o.children.forEach(visitar);
  };
  visitar(raiz);
}
