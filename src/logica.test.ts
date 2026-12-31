import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { apartar, calcar, estadoHora, formatoHora, holgura, kelvin, pista, pixelesRueda, type Caja } from './logica.ts';
import { Trayectoria, VOLUMENES, libertadOrbita, orbitar, type Encuadre } from './trayectoria.ts';

const muro: Caja = { x0: -1, x1: 1, z0: -0.2, z1: 0.2, alto: 3, opaca: true };

test('apartar saca la cámara del muro por el lado corto y respeta la altura', () => {
  const p = { x: 0.3, y: 1.6, z: 0.1 };
  apartar(p, [muro], 0.2);
  assert.ok(Math.abs(p.z - 0.4) < 1e-9 && holgura(p, [muro]) > 0.199);
  const encima = { x: 0, y: 3.5, z: 0 };
  apartar(encima, [muro], 0.2);
  assert.deepEqual(encima, { x: 0, y: 3.5, z: 0 });
});
test('pista pasa por los puntos sin rebasarlos', () => {
  const f = pista([0, 0.1, 0.5, 1], [1, 1, 0.2, 0]);
  assert.ok([0, 0.05, 0.1].every((x) => f(x) === 1) && Math.abs(f(0.5) - 0.2) < 1e-12);
  for (let x = 0; x < 1; x += 0.01) assert.ok(f(x + 0.01) <= f(x) + 1e-12);
});
test('la rueda se normaliza entre dispositivos', () => {
  assert.equal(pixelesRueda(3, 1, 900), 54);
  assert.equal(pixelesRueda(5000, 0, 900), 120);
  assert.equal(pixelesRueda(-1, 2, 900), -120);
});

const puffer: Encuadre = { centro: new THREE.Vector3(-1.75, 1.3, -16.05), alto: 0.75, ancho: 0.8, vista: new THREE.Vector3(-1.75, 1.5, -14.25) };
for (const [nombre, aspecto] of [['escritorio', 16 / 9], ['móvil', 390 / 844], ['panorámica', 32 / 9]] as const) {
  test(`recorrido continuo y sin choques: ${nombre}`, () => {
    const t = new Trayectoria(puffer), pos = new THREE.Vector3(), mira = new THREE.Vector3(), esf = new THREE.Spherical();
    t.medir(aspecto);
    for (const a of t.anclas) { const f = t.muestra(a.p, pos, mira); assert.ok(pos.distanceTo(a.pos) < 0.05 && mira.distanceTo(a.mira) < 0.05 && Math.abs(f - a.fov) < 1e-6, a.nombre); }
    const previa = new THREE.Vector3(), dir = new THREE.Vector3();
    for (let i = 0; i <= 2000; i++) {
      const p = i / 2000;
      t.muestra(p, pos, mira);
      dir.copy(mira).sub(pos).normalize();
      assert.ok(Math.abs(dir.y) < 0.9, `horizonte en ${p}`);
      if (i) assert.ok(dir.angleTo(previa) < 0.02, `giro brusco en ${p}: ${dir.angleTo(previa)}`);
      previa.copy(dir);
      const w = libertadOrbita(p);
      for (const giro of w ? [-1, -0.5, 0, 0.5, 1] : [0]) for (const alza of w ? [-1, 0, 1] : [0]) {
        const q = pos.clone();
        if (w) orbitar(q, mira, giro * Math.PI * w, alza * w, esf);
        assert.ok(holgura(q, VOLUMENES) > 0.25, `choque en ${p}, giro ${giro}, alza ${alza}: ${q.toArray().map((v) => v.toFixed(2))}`);
      }
    }
  });
}
test('las 24 horas: sol unitario y sobre el horizonte, luces solo de noche', () => {
  for (let h = 0; h <= 24; h += 0.25) {
    const e = estadoHora(h);
    assert.ok(Math.abs(Math.hypot(...e.dir) - 1) < 1e-9 && e.dir[1] >= 0, `sol a las ${h}`);
    assert.ok([...e.fondo, ...e.letra].every((v) => v >= 0 && v <= 255) && [...e.sol, ...e.alto, ...e.horizonte].every((v) => v >= 0 && v <= 1), `color a las ${h}`);
  }
  assert.equal(estadoHora(0).luces, 1);
  assert.equal(estadoHora(24).luces, 1);
  assert.equal(estadoHora(13).luces, 0);
  assert.deepEqual(estadoHora(0).fondo, estadoHora(24).fondo);
});
test('formato de reloj', () => {
  assert.equal(formatoHora(24), '24:00');
  assert.equal(formatoHora(9.0833), '09:05');
});
test('kelvin: cálido abajo, neutro a 6600 y frío arriba', () => {
  const [r, , b] = kelvin(2000);
  assert.ok(r > 0.99 && b < 0.05);
  assert.ok(kelvin(6600).every((v) => v > 0.95));
  assert.ok(kelvin(9500)[0] < kelvin(9500)[2]);
});

test('calcar cierra el contorno exterior y el hueco de una corona', () => {
  const lazos = calcar((x, y) => { const r = Math.hypot(x - 20, y - 20); return Math.max(0, Math.min(1, Math.min(15.53 - r, r - 6.53))); }, 41, 41);
  assert.equal(lazos.length, 2);
  const area = (l: [number, number][]) => Math.abs(l.reduce((s, [x, y], i) => { const [a, b] = l[(i + 1) % l.length]; return s + x * b - a * y; }, 0) / 2);
  const [fuera, hueco] = lazos.map(area).sort((a, b) => b - a);
  assert.ok(Math.abs(fuera / (Math.PI * 15.03 ** 2) - 1) < 0.02 && Math.abs(hueco / (Math.PI * 7.03 ** 2) - 1) < 0.03, `${fuera} ${hueco}`);
});
