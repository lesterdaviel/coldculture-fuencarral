// Lo que el local pone antes de existir: sus luces y un volumen provisional que se ve por los arcos y por la sección.
import * as THREE from 'three';

const PI2 = Math.PI / 2;
export const X = 3.88;      // cara interior de los muros
export const TECHO = 3.95;
export const Z_ROJO = -6, Z_HORMIGON = -12, Z_FIN = -16.65;

/**
 * Luces de la tienda. Cuántas hay y cuáles dan sombra forma parte de cada shader de la escena: existen desde el primer fotograma para que
 * la llegada del interior no obligue a compilar otra vez la calle.
 */
export function crearFocos(escena: THREE.Scene) {
  const area = (color: string, w: number, h: number, x: number, y: number, z: number, i: number, mira: [number, number, number]) => {
    const l = new THREE.RectAreaLight(color, i, w, h);
    l.position.set(x, y, z);
    l.lookAt(...mira);
    escena.add(l);
    return { l: l as THREE.Light, i };
  };
  const foco = (color: string, i: number, x: number, y: number, z: number, mira: [number, number, number], ang: number, sombra: boolean) => {
    const l = new THREE.SpotLight(color, i, 11, ang, 0.85, 1.9);
    l.position.set(x, y, z);
    l.target.position.set(...mira);
    if (sombra) {
      l.castShadow = true;
      l.shadow.mapSize.set(1024, 1024);
      l.shadow.bias = -0.0006; l.shadow.normalBias = 0.02; l.shadow.radius = 4;
      l.shadow.camera.near = 0.3;
      l.shadow.autoUpdate = false; // la tienda no se mueve: basta con calcular su sombra una vez, cuando la haya
    }
    escena.add(l, l.target);
    return { l: l as THREE.Light, i };
  };
  return [
    area('#ffab95', 6.4, 5, 0, TECHO - 0.06, -3.15, 0.9, [0, 0, -3.15]),
    area('#fff4ec', 6.4, 5, 0, TECHO - 0.06, -9.2, 0.62, [0, 0, -9.2]),
    area('#fff6ec', 5.4, 3.8, 0, 3.58, -14.4, 0.75, [0, 0, -14.4]),
    area('#d8e2ea', 4.6, 2.4, -2.95, 1.7, -3.2, 0.7, [3, 1.5, -3.2]),
    foco('#ffd9c8', 20, 1.1, 3.8, -2.3, [-0.5, 0, -3.4], 1.12, true),
    foco('#fffaf5', 18, 0.15, 3.3, -9, [0, 0, -9.1], 1.18, true),
    foco('#fffaf5', 23, -0.9, 3.34, -9.15, [-3.35, 1.05, -9.15], 0.95, false),
    foco('#fffaf5', 23, 0.9, 3.34, -9.15, [3.35, 1.05, -9.15], 0.95, false),
    // Expositor del fondo: un foco sobre la ropa y otro sobre las baldas, rasantes para que la sombra caiga en la pared y el suelo
    foco('#fff5e8', 40, -1.7, 3.68, -14.55, [-1.05, 0.95, -16.3], 0.78, true),
    foco('#fff5e8', 30, 0.95, 3.68, -14.55, [0.85, 1.05, -16.6], 0.6, true),
  ];
}

/** Suelos, muros y fondos del local en una sola malla de colores planos: ocupa su sitio, desde la maqueta, mientras la tienda se construye. */
export function crearVolumen() {
  const pos: number[] = [], col: number[] = [], c = new THREE.Color();
  const pano = (color: string, w: number, h: number, x: number, y: number, z: number, rx = 0, ry = 0) => {
    const g = new THREE.PlaneGeometry(w, h).rotateX(rx).rotateY(ry).translate(x, y, z).toNonIndexed(), p = g.attributes.position;
    c.set(color);
    // Más oscuro hacia el suelo y hacia el fondo, como lo deja la luz del techo
    for (let i = 0; i < p.count; i++) { const k = 0.62 + 0.1 * p.getY(i); pos.push(p.getX(i), p.getY(i), p.getZ(i)); col.push(c.r * k, c.g * k, c.b * k); }
  };
  const tramo = (z0: number, z1: number, suelo: string, muro: string, techo: string) => {
    const l = z0 - z1, z = (z0 + z1) / 2;
    pano(suelo, X * 2, l, 0, 0.004, z, -PI2); pano(techo, X * 2, l, 0, TECHO, z, PI2);
    pano(muro, l, TECHO, -X, TECHO / 2, z, 0, PI2); pano(muro, l, TECHO, X, TECHO / 2, z, 0, -PI2);
  };
  tramo(-0.42, Z_ROJO, '#960a08', '#6d0806', '#4a0605');
  tramo(Z_ROJO, Z_HORMIGON, '#8d8a87', '#8d8a87', '#b5b0ab');
  tramo(Z_HORMIGON, Z_FIN, '#918e8a', '#6a6a69', '#101011');
  pano('#55514e', X * 2, TECHO, 0, TECHO / 2, Z_FIN);
  // Lo que la sección enseña de canto: el panel de los altavoces, el pórtico y la espalda de los percheros
  pano('#050505', 4.1, 3.25, 3.3, 1.63, -3.2, 0, PI2);
  pano('#840907', 0.7, TECHO, 3.5, TECHO / 2, Z_ROJO + 0.2);
  pano('#242322', 5.7, 3.3, 3.28, 1.65, -9, 0, PI2);
  for (let i = 0; i < 5; i++) pano('#98948f', 1.09, 3.25, 3.3, 1.64, -11.26 + i * 1.13, 0, PI2);
  const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)).setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
}
