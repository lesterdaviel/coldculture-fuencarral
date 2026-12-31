// Rótulo de letra corpórea. Calca el contorno del logotipo, pintado aparte y sin trazo que lo engorde, y lo extruye:
// así la tipografía sale de la fuente ya cargada, sin ficheros de letra 3D.
import * as THREE from 'three';
import { calcar, type P2 } from '../logica';
import { lienzo } from '../proceduralTextures';
import { alisarBisel } from '../recursos';

const area = (l: P2[]) => l.reduce((s, [x, y], i) => { const [a, b] = l[(i + 1) % l.length]; return s + x * b - a * y; }, 0) / 2;
const dentro = ([x, y]: P2, l: P2[]) => l.reduce((d, [x0, y0], i) => { const [x1, y1] = l[(i + 1) % l.length]; return (y0 > y) !== (y1 > y) && x < ((x1 - x0) * (y - y0)) / (y1 - y0) + x0 ? !d : d; }, false);

/** Quita los puntos que apenas se separan de la recta (Douglas-Peucker). */
function simplificar(l: P2[], tol: number): P2[] {
  if (l.length < 3) return l;
  const [ax, ay] = l[0], [bx, by] = l[l.length - 1], largo = Math.hypot(bx - ax, by - ay) || 1e-6;
  let peor = 0, k = 0;
  for (let i = 1; i < l.length - 1; i++) {
    const cerrado = largo < 1e-3, dist = cerrado ? Math.hypot(l[i][0] - ax, l[i][1] - ay) : Math.abs((bx - ax) * (l[i][1] - ay) - (by - ay) * (l[i][0] - ax)) / largo;
    if (dist > peor) { peor = dist; k = i; }
  }
  return peor < tol ? [l[0], l[l.length - 1]] : [...simplificar(l.slice(0, k + 1), tol).slice(0, -1), ...simplificar(l.slice(k), tol)];
}

/** Eje del rótulo sobre cada arco: corre por el centro del dintel rojo. `x` se mide desde el eje del hueco. */
const CAIDA = 0.24;
export const ejeRotulo = (x: number) => 3.29 - CAIDA * x * x;

/** Letras de `ancho` metros que se doblan con el arco sin deformarse. Grupo 0 = frente luminoso, grupo 1 = bisel y cantos. */
export function geometriaRotulo(ancho: number, grueso: number) {
  // Proporción del rótulo real: altura de la x, un 7,5 % del ancho; letra tumbada y extendida
  const cv = lienzo(2048, 320, (c, w, h) => {
    c.font = "900 256px 'Inter Variable', sans-serif";
    c.letterSpacing = '-13px';
    const txt = 'coldculture', k = (w * 0.915) / c.measureText(txt).width;
    c.setTransform(k, 0, -0.34, 1, w * 0.008, h * 0.8);
    c.fillText(txt, 0, 0);
    c.setTransform(1.15, 0, 0, 1, w * 0.942, h * 0.36);
    c.letterSpacing = '0px';
    c.font = "900 88px 'Inter Variable', sans-serif";
    c.fillText('™', 0, 0);
  }).image as HTMLCanvasElement, { width: w, height: h } = cv;
  const px = cv.getContext('2d')!.getImageData(0, 0, w, h).data;
  const alfa = (x: number, y: number) => x <= 0 || y <= 0 || x >= w - 1 || y >= h - 1 ? 0 : px[(y * w + x) * 4 + 3] / 255;
  const lazos = calcar(alfa, w, h).map((l) => simplificar([...l, l[0]], 0.5).slice(0, -1)).filter((l) => l.length > 3);
  const fuera = lazos.filter((a) => !lazos.some((b) => b !== a && dentro(a[0], b)));
  const k = ancho / w, m = (l: P2[]) => l.map(([x, y]) => new THREE.Vector2((x - w / 2) * k, (h * 0.5 - y) * k));
  const formas = fuera.map((f) => {
    const s = new THREE.Shape(m(f));
    s.holes.push(...lazos.filter((l) => l !== f && Math.abs(area(l)) < Math.abs(area(f)) && dentro(l[0], f)).map((l) => new THREE.Path(m(l))));
    return s;
  });
  // El bisel se come el borde en vez de sumarse: la letra no engorda y los huecos siguen abiertos
  const g = new THREE.ExtrudeGeometry(formas, { depth: grueso, bevelSize: 0.006, bevelOffset: -0.006, bevelThickness: 0.007, bevelSegments: 2, curveSegments: 1 });
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const s = p.getX(i), y = p.getY(i), x = s / (1 + (2 * CAIDA * s) ** 2 / 6), a = Math.atan(-2 * CAIDA * x);
    p.setXY(i, x - Math.sin(a) * y, ejeRotulo(x) + Math.cos(a) * y);
  }
  return alisarBisel(g);
}
