// Puente hacia Blender (solo desarrollo): saca la maqueta y sus texturas a `blender/entrada/`.
// Se llama desde la consola con `await cc.exportar()`.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HORNEADAS } from './mundo/street';
import { exportarSuperficies } from './proceduralTextures';

/** Piezas que no se hornean, pero que dan sombra, rebote o luz dentro de Cycles. */
const TESTIGOS = ['forja', 'zinc', 'plastico', 'cable', 'piedra', 'rojo', 'cuarto', 'carpinteria', 'ceramica', 'cenefa'];

const enviar = async (nombre: string, cuerpo: BodyInit) => {
  const r = await fetch(`/__blender/${nombre}`, { method: 'POST', body: cuerpo });
  if (!r.ok) throw new Error(`No se pudo guardar ${nombre}: ${r.status}`);
};

export async function exportar(renderer: THREE.WebGLRenderer, raiz: THREE.Object3D) {
  raiz.updateMatrixWorld(true);
  const lotes = new Map<string, THREE.BufferGeometry[]>();
  const recorrer = (o: THREE.Object3D) => {
    // Lo sustituido por el GLB está oculto pero hay que exportarlo; la medianera no se dibuja y no entra
    if (!o.visible && !o.userData.sustituida) return;
    o.children.forEach(recorrer);
    const m = o as THREE.InstancedMesh, nombre = (m.material as THREE.Material | undefined)?.name ?? '';
    if (!m.isMesh || ![...HORNEADAS, ...TESTIGOS].includes(nombre)) return;
    const base = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    for (const a of Object.keys(base.attributes)) if (!['position', 'normal', 'uv'].includes(a)) base.deleteAttribute(a);
    const mt = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < (m.isInstancedMesh ? m.count : 1); i++) {
      const g = base.clone();
      c.set(1, 1, 1);
      if (m.isInstancedMesh) { m.getMatrixAt(i, mt); g.applyMatrix4(mt); if (m.instanceColor) m.getColorAt(i, c); }
      g.applyMatrix4(m.matrixWorld);
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => [c.r, c.g, c.b]).flat(), 3));
      g.clearGroups();
      lotes.set(nombre, [...(lotes.get(nombre) ?? []), g]);
    }
  };
  recorrer(raiz);
  const escena = new THREE.Scene();
  for (const [nombre, gs] of lotes) {
    const o = new THREE.Mesh(mergeGeometries(gs), new THREE.MeshStandardMaterial({ name: nombre, vertexColors: true }));
    o.name = nombre;
    escena.add(o);
  }
  await enviar('geometria.glb', await new GLTFExporter().parseAsync(escena, { binary: true }) as ArrayBuffer);
  const metros = await exportarSuperficies(renderer, enviar);
  await enviar('superficies.json', JSON.stringify(metros));
  return [...lotes].map(([n, g]) => `${n}: ${g.reduce((s, x) => s + x.attributes.position.count / 3, 0)}`);
}
