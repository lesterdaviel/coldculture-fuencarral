// Rótulo de letra corpórea: extruye los trazos del logotipo, siempre con la línea base recta.
import * as THREE from 'three';
import { LOGO, TRAZOS } from '../data/logotipo';
import { alisarBisel } from '../recursos';

/** Recorre un lazo M/L/C del logotipo, ya en metros y con la `y` hacia arriba. */
function lazo<T extends THREE.Path>(p: T, d: string, k: number): T {
  for (const [, orden, resto] of d.matchAll(/([MLC])([^MLC]*)/g)) {
    const v = resto.trim().split(/\s+/).map((n, i) => (i % 2 ? LOGO.base - +n : +n - (LOGO.x0 + LOGO.x1) / 2) * k) as [number, number, number, number, number, number];
    if (orden === 'M') p.moveTo(v[0], v[1]);
    else if (orden === 'L') p.lineTo(v[0], v[1]);
    else p.bezierCurveTo(...v);
  }
  return p;
}

/** Letras de `ancho` metros, centradas y apoyadas en y = 0. Grupo 0 = frente, grupo 1 = bisel y cantos. */
export function geometriaRotulo(ancho: number, grueso: number) {
  const k = ancho / (LOGO.x1 - LOGO.x0);
  const formas = TRAZOS.map((t) => {
    const [fuera, ...huecos] = t.split('Z').filter(Boolean), s = lazo(new THREE.Shape(), fuera, k);
    s.holes.push(...huecos.map((h) => lazo(new THREE.Path(), h, k)));
    return s;
  });
  // El bisel se come el borde en vez de sumarse: la letra no engorda y los huecos siguen abiertos
  return alisarBisel(new THREE.ExtrudeGeometry(formas, { depth: grueso, bevelSize: 0.005, bevelOffset: -0.005, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 14 }));
}
