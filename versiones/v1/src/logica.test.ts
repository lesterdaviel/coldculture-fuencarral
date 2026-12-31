import assert from 'node:assert/strict';
import test from 'node:test';
import { anguloMaqueta, estadoHora, formatoHora, moverConColision, type Caja } from './logica.ts';

const muro: Caja = { x0: -1, x1: 1, z0: -0.2, z1: 0.2, alto: 3, opaca: true };

test('no se atraviesa un muro, ni con un salto grande', () => {
  assert.ok(moverConColision(0, 2, 0, -50, [muro]).z >= 0.5);
});
test('se resbala en paralelo al muro', () => {
  const p = moverConColision(0, 0.55, 0.4, -0.4, [muro]);
  assert.ok(p.x > 0.39 && p.z >= 0.5);
});
test('se pasa por un hueco libre', () => {
  assert.ok(moverConColision(2, 2, 0, -4, [muro]).z < -1.9);
});
test('las 24 horas: sol unitario y sobre el horizonte, luces solo de noche', () => {
  for (let h = 0; h <= 24; h += 0.25) {
    const e = estadoHora(h);
    assert.ok(Math.abs(Math.hypot(...e.dir) - 1) < 1e-9 && e.dir[1] >= 0, `sol a las ${h}`);
    assert.ok([...e.fondo, ...e.letra, ...e.sol].every((v) => v >= 0 && v <= 255), `color a las ${h}`);
  }
  assert.equal(estadoHora(0).luces, 1);
  assert.equal(estadoHora(24).luces, 1);
  assert.equal(estadoHora(13).luces, 0);
  assert.deepEqual(estadoHora(0).fondo, estadoHora(24).fondo);
});
test('giro completo en 24 h y formato de reloj', () => {
  assert.ok(Math.abs(anguloMaqueta(0) - anguloMaqueta(24) - 2 * Math.PI) < 1e-9);
  assert.equal(formatoHora(24), '24:00');
  assert.equal(formatoHora(9.0833), '09:05');
});
