// Ayudas de geometría compartidas por la calle y la tienda. Todas las UV van en metros.
import * as THREE from 'three';
import { mergeGeometries, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

export type P3 = [number, number, number];

export function malla(g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) {
  const o = new THREE.Mesh(g, m);
  o.position.set(x, y, z);
  o.castShadow = o.receiveShadow = true;
  return o;
}

/** Extrusión con las curvas alisadas y las aristas vivas intactas. */
export const alisar = (g: THREE.BufferGeometry) => toCreasedNormals(g, 0.6);

/** Extrusión con el bisel suave y las tapas planas: al alisar, el bisel tuerce las normales de la cara y el reflejo sale a triángulos. */
export function alisarBisel(e: THREE.ExtrudeGeometry) {
  const g = alisar(e), n = g.attributes.normal;
  for (const { start, count, materialIndex } of e.groups) if (!materialIndex) for (let i = start; i < start + count; i++) n.setXYZ(i, 0, 0, Math.sign(n.getZ(i)));
  return g;
}

/** UV en metros proyectadas según la cara dominante, para geometría extruida o torneada. */
export function uvCaja<G extends THREE.BufferGeometry>(g: G): G {
  const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    if (ny > nx && ny > nz) uv.setXY(i, p.getX(i), -p.getZ(i));
    else if (nx > nz) uv.setXY(i, -p.getZ(i) * Math.sign(n.getX(i)), p.getY(i));
    else uv.setXY(i, p.getX(i) * Math.sign(n.getZ(i)), p.getY(i));
  }
  return g;
}

/** Caja con UV en metros. `y` es la base, no el centro. */
export function caja(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const caras = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  // El desfase por posición evita que dos piezas vecinas repitan la misma mancha
  const [ox, oy] = [x * 0.71 + z * 0.37, y];
  for (let i = 0; i < 24; i++) {
    const [a, b] = caras[i >> 2];
    uv.setXY(i, uv.getX(i) * a + ox, uv.getY(i) * b + oy);
  }
  return malla(g, m, x, y + h / 2, z);
}

/** Plano de una cara con UV en metros; no proyecta sombra y desaparece visto por detrás. */
export function plano(w: number, h: number, m: THREE.Material, x: number, y: number, z: number, rx = 0, ry = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * w, uv.getY(i) * h);
  const o = malla(g, m, x, y, z);
  o.rotation.set(rx, ry, 0);
  o.castShadow = false;
  return o;
}

/**
 * Moldura corrida a inglete alrededor de una planta rectangular.
 * `perfil` son puntos [vuelo, altura] de abajo arriba.
 */
export function moldura(perfil: [number, number][], x0: number, x1: number, z0: number, z1: number, m: THREE.Material, y = 0) {
  const pos: number[] = [], uv: number[] = [];
  const esquinas = [[x0, z1, -1, 1], [x1, z1, 1, 1], [x1, z0, 1, -1], [x0, z0, -1, -1]];
  for (let e = 0; e < 4; e++) {
    const a = esquinas[e], b = esquinas[(e + 1) % 4];
    let s = 0;
    for (let i = 0; i < perfil.length - 1; i++) {
      const [v0, h0] = perfil[i], [v1, h1] = perfil[i + 1];
      const s1 = s + Math.hypot(v1 - v0, h1 - h0);
      const pt = (c: number[], v: number, h: number) => [c[0] + c[2] * v, h, c[1] + c[3] * v];
      const q = [pt(a, v0, h0), pt(b, v0, h0), pt(b, v1, h1), pt(a, v1, h1)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const u = [[0, s], [l, s], [l, s1], [0, s1]];
      for (const k of [0, 1, 2, 0, 2, 3]) { pos.push(...q[k]); uv.push(...u[k]); }
      s = s1;
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return malla(g, m, 0, y, 0);
}

/** Acumula barras (de A a B) y las dibuja en una sola llamada instanciada. */
export class Barras {
  private lista: THREE.Matrix4[] = [];
  private static Z = new THREE.Vector3(0, 0, 1);

  barra(a: P3, b: P3, ancho: number, alto = ancho) {
    const va = new THREE.Vector3(...a), dir = new THREE.Vector3(...b).sub(va);
    const largo = dir.length();
    this.lista.push(new THREE.Matrix4().compose(
      va.addScaledVector(dir, 0.5),
      new THREE.Quaternion().setFromUnitVectors(Barras.Z, dir.normalize()),
      new THREE.Vector3(ancho, alto, largo),
    ));
    return this;
  }

  /** Barras encadenadas por una lista de puntos. */
  linea(puntos: P3[], ancho: number) {
    for (let i = 1; i < puntos.length; i++) this.barra(puntos[i - 1], puntos[i], ancho);
    return this;
  }

  /** `redonda`: sección circular en vez de cuadrada. */
  crear(m: THREE.Material, redonda = false) {
    const g = redonda
      ? new THREE.CylinderGeometry(0.5, 0.5, 1, 10).rotateX(Math.PI / 2)
      : new THREE.BoxGeometry(1, 1, 1);
    return instancias(g, m, this.lista);
  }
}

export function instancias(g: THREE.BufferGeometry, m: THREE.Material, matrices: THREE.Matrix4[], colores?: string[]) {
  const o = new THREE.InstancedMesh(g, m, matrices.length);
  const c = new THREE.Color();
  matrices.forEach((mt, i) => {
    o.setMatrixAt(i, mt);
    if (colores) o.setColorAt(i, c.set(colores[i % colores.length]));
  });
  o.castShadow = o.receiveShadow = true;
  return o;
}

export const matriz = (x: number, y: number, z: number, ry = 0, rx = 0, s: P3 = [1, 1, 1]) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0, 'YXZ')),
    new THREE.Vector3(...s),
  );

/** Une las mallas estáticas de un grupo que comparten material: una llamada de dibujo por material. */
export function fundir(grupo: THREE.Group, excepto: THREE.Object3D[] = []) {
  const lotes = new Map<string, THREE.Mesh[]>();
  for (const o of grupo.children) {
    if (Object.getPrototypeOf(o) !== THREE.Mesh.prototype || excepto.includes(o) || o.children.length || !o.visible || o.renderOrder) continue;
    const m = o as THREE.Mesh;
    if (Array.isArray(m.material) || m.material.transparent) continue;
    const k = `${m.material.uuid}${m.castShadow}${m.receiveShadow}`;
    lotes.set(k, [...(lotes.get(k) ?? []), m]);
  }
  for (const lote of lotes.values()) {
    if (lote.length < 2) continue;
    const g = mergeGeometries(lote.map((o) => {
      o.updateMatrix();
      const c = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrix);
      for (const a of Object.keys(c.attributes)) if (!['position', 'normal', 'uv', 'cuarto'].includes(a)) c.deleteAttribute(a);
      c.clearGroups();
      return c;
    }))!;
    const o = malla(g, lote[0].material);
    o.castShadow = lote[0].castShadow;
    o.receiveShadow = lote[0].receiveShadow;
    for (const l of lote) { grupo.remove(l); l.geometry.dispose(); }
    grupo.add(o);
  }
}
