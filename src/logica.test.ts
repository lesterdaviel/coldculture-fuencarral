import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import * as THREE from 'three';
import { Reloj } from './reloj.ts';
import { ESTUDIO, acimut, diaSolar, posicionSol, type DiaSolar } from './solar.ts';
import { MEDIDAS, Resolucion, contener, dprMaqueta, apartar, contraste, encendida, equipar, estadoHora, estancia, formatoHora, momento, holgura, horaArco, kelvin, luminancia, Peldanos, pista, posArco, pixelesRueda, muelle, seguir, separar, vuelta, type Caja } from './logica.ts';
import { LOGO, TRAZOS } from './data/logotipo.ts';
import { Trayectoria, VOLUMENES, abertura, libertadMirada, libertadOrbita, orbitar, type Encuadre } from './trayectoria.ts';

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
const dia = (f: string) => diaSolar(new Date(`${f}T10:00:00Z`));
const abril = dia('2027-04-23'), min = (h: number, m: number) => h + m / 60;
const cerca = (a: number, b: number, e: number, q = '') => assert.ok(Math.abs(a - b) <= e, `${q} ${a} ≠ ${b}`);

test('avance: igual a 30 que a 144 fotogramas, sin rebasar la meta ni el tope, y se detiene del todo', () => {
  const correr = (fps: number, seg: number) => {
    const e = { x: 0, v: 0 }; let punta = 0;
    for (let i = 0; i < fps * seg; i++) { const x = e.x; seguir(e, 6, 10, 2.7, 1 / fps); assert.ok(e.x >= x && e.x <= 6); punta = Math.max(punta, (e.x - x) * fps); }
    return { ...e, punta };
  };
  for (const seg of [0.5, 1, 2]) for (const fps of [30, 60, 144]) assert.ok(Math.abs(correr(fps, seg).x - correr(120, seg).x) < 0.03, `${fps} fps a los ${seg} s`);
  const fin = correr(60, 5);
  assert.ok(Math.abs(fin.x - 6) < 1e-3 && Math.abs(fin.v) < 1e-2);
  assert.ok(fin.punta < 2.75 && correr(60, 0.2).x > 0.15);
  // Frenar en seco: si la meta pasa a estar detrás, no sigue de largo
  const e = { x: 0, v: 2.7 };
  seguir(e, 0, 10, 2.7, 1 / 60);
  assert.ok(e.x < 0.05);
});

test('recorrido en metros: ida y vuelta exactas y la velocidad no salta entre tramos', () => {
  const t = new Trayectoria(puffer);
  for (const aspecto of [16 / 9, 390 / 844]) {
    t.medir(aspecto);
    for (let i = 0; i <= 500; i++) assert.ok(Math.abs(t.avance(t.metros(i / 500)) - i / 500) < 1e-5);
    // Metros por segundo reales dentro de la tienda, al tope de velocidad
    const a = new THREE.Vector3(), b = new THREE.Vector3(), m = new THREE.Vector3(), paso = 0.05, v: number[] = [];
    for (let s = t.metros(0.6); s < t.metros(1) - paso; s += paso) { t.muestra(t.avance(s), a, m); t.muestra(t.avance(s + paso), b, m); v.push((a.distanceTo(b) / paso) * 2.7); }
    assert.ok(Math.max(...v) < 4, `${Math.max(...v)}`);
    for (let i = 4; i < v.length; i++) assert.ok(Math.abs(v[i] - v[i - 4]) < 1.5, `salto de ${v[i - 4]} a ${v[i]} m/s`);
  }
});

test('tres cámaras: órbita en la maqueta, recorrido en la calle y mirada libre solo dentro', () => {
  cerca(vuelta(7 * Math.PI + 0.1), -Math.PI + 0.1, 1e-9);
  cerca(vuelta(-0.3), -0.3, 1e-12);
  for (const p of [0.7, 0.75, 0.9, 1]) assert.ok(libertadMirada(p) === 1 && Math.abs(contener(3, abertura(1)) - 3) < 1e-9);
  // Regla del proyecto: la maqueta da la vuelta entera, llega de frente a la fachada y no se mira alrededor hasta haber cruzado la puerta
  const t = new Trayectoria(puffer), pos = new THREE.Vector3(), m = new THREE.Vector3();
  let antes = 0;
  for (const aspecto of [16 / 9, 390 / 844]) {
    t.medir(aspecto);
    for (let p = 0; p <= 1; p += 0.0025) {
      const visto = contener(Math.PI, abertura(libertadMirada(p)));
      t.muestra(p, pos, m);
      if (p <= 0.1) assert.equal(libertadOrbita(p), 1);
      if (p >= 0.34) assert.equal(libertadOrbita(p), 0, `la maqueta gira en la calle, en ${p}`);
      if (pos.z > -0.5) assert.equal(visto, 0, `mirada libre fuera, en ${p}`);
      assert.ok(Math.abs(visto - antes) < 0.3 || p === 0, `se abre de golpe en ${p}`);
      antes = visto;
    }
  }
});

test('sol de Madrid: solsticios, equinoccio y altura al mediodía', () => {
  // Valores de efemérides para Madrid, con dos o tres minutos de margen
  for (const [f, alba, ocaso, alto] of [['2027-06-21', min(6, 45), min(21, 49), 73], ['2027-12-21', min(8, 34), min(17, 51), 26.1]] as const) {
    const d = dia(f), v = [0, 0, 0];
    cerca(d.alba, alba, 0.06, `alba ${f}`); cerca(d.ocaso, ocaso, 0.06, `ocaso ${f}`);
    cerca(posicionSol(d.mediodia, d, v), alto, 0.5, `culminación ${f}`); cerca(acimut(v), 180, 0.01, 'acimut a mediodía');
    cerca(posicionSol(d.ocaso, d, v), -0.833, 0.01);
    assert.ok(d.albaAstro < d.albaCivil && d.albaCivil < d.alba && d.ocaso < d.ocasoCivil && d.ocasoCivil < d.ocasoAstro && d.ocasoAstro < 24);
  }
  // En el equinoccio el día dura doce horas (más unos minutos por la refracción) y el sol sale por el este
  const e = dia('2027-03-21'), w = [0, 0, 0];
  cerca(e.ocaso - e.alba, 12.15, 0.05); posicionSol(e.alba, e, w); cerca(acimut(w), 90, 1.5);
  assert.ok(abril.huso === 2 && dia('2027-01-10').huso === 1);
  // La fachada (+z) mira al este y +x es el norte: sol de cara por la mañana y a la espalda por la tarde
  const v = [0, 0, 0];
  posicionSol(9, abril, v); assert.ok(v[2] > 0.5 && acimut(v) > 80 && acimut(v) < 110);
  posicionSol(18.5, abril, v); assert.ok(v[2] < -0.5 && acimut(v) > 240 && acimut(v) < 280);
  posicionSol(abril.mediodia, abril, v); assert.ok(v[0] < -0.3, 'a mediodía el sol está al sur, en -x');
});

test('la luz del día es continua, también a medianoche, y la sombra se acorta hasta mediodía', () => {
  for (const f of ['estudio', '2027-04-23', '2027-06-21', '2027-12-21']) {
    const d = f === 'estudio' ? ESTUDIO : dia(f), n = 24 * 60;
    let a = estadoHora(24 - 1 / 60, d);
    for (let i = 0; i <= n; i++) {
      const e = estadoHora((i % n) / 60, d), q = `${f} ${formatoHora(i / 60)}`;
      cerca(Math.hypot(...e.dir), 1, 1e-3, q);
      assert.ok(e.intensidad === 0 || e.dir[1] > -0.02, `luz desde abajo ${q}`);
      cerca(e.intensidad, a.intensidad, 0.12, q); cerca(e.dia, a.dia, 0.02, q); cerca(e.luces, a.luces, 0.02, q);
      if (e.intensidad > 0.02 && a.intensidad > 0.02) cerca(e.dir[0] * a.dir[0] + e.dir[1] * a.dir[1] + e.dir[2] * a.dir[2], 1, 1e-4, `salto de dirección ${q}`);
      for (const c of ['alto', 'horizonte'] as const) for (let j = 0; j < 3; j++) cerca(e[c][j], a[c][j], 0.03, `${c} ${q}`);
      for (let j = 0; j < 3; j++) { cerca(e.fondo[j], a.fondo[j], 6, `fondo ${q}`); assert.ok(e.fondo[j] >= 0 && e.fondo[j] <= 255); }
      a = e;
    }
  }
  const larga = [8, 10, 12, 14.2].map((h) => 1 / Math.tan((estadoHora(h, abril).elevacion * Math.PI) / 180));
  assert.ok(larga.every((l, i) => !i || l < larga[i - 1]) && larga[0] > 4 && larga[3] < 0.6, larga.join());
  assert.equal(estadoHora(3, abril).luces, 1);
  assert.equal(estadoHora(13, abril).luces, 0);
});

test('reloj: 240 s por día, a cualquier tasa de refresco, y pasa de 23:59 a 00:00', () => {
  for (const fps of [10, 60, 144]) {
    const r = new Reloj(18.5, abril); r.activo = true;
    for (let i = 0; i < 60 * fps; i++) r.avanzar(1 / fps);
    cerca(r.hora, 0.5, 1e-6, `${fps} fps`);
    r.velocidad = 4; for (let i = 0; i < 60 * fps; i++) r.avanzar(1 / fps);
    cerca(Math.min(r.hora, 24 - r.hora), 0.5, 1e-6);
  }
  const r = new Reloj(12, abril); r.avanzar(5); assert.equal(r.hora, 12, 'en pausa no avanza');
  r.fijar(30); assert.equal(r.hora, 6); r.fijar(24); assert.equal(r.hora, 0);
  r.activo = r.sujeto = true; r.avanzar(5); assert.equal(r.hora, 0, 'arrastrando espera');
});

test('directo: hora y fecha de Madrid, y vuelta al día de la escena', () => {
  let t = Date.parse('2027-12-21T22:59:00Z'); // 23:59 en Madrid
  const r = new Reloj(18.5, abril, () => t);
  r.sincronizar(true);
  r.avanzar(0.6); assert.ok(r.dia.decl < abril.decl && r.dia.decl > dia('2027-12-21').decl, 'a medio camino');
  r.avanzar(0.7); assert.equal(formatoHora(r.hora), '23:59'); cerca(r.dia.ocaso, dia('2027-12-21').ocaso, 1e-9);
  t += 60_000; r.avanzar(0.016); assert.equal(formatoHora(r.hora), '00:00');
  r.fijar(9); assert.ok(!r.directo && r.hora === 9); r.sujeto = true; r.avanzar(2); assert.ok(r.hora === 9); cerca(r.dia.ocaso, abril.ocaso, 1e-9);
});
test('formato de reloj', () => {
  assert.equal(formatoHora(24), '00:00');
  assert.equal(formatoHora(9.0833), '09:05');
});
test('arco: 06 a 06, con las 18 en el centro y sin salto a medianoche', () => {
  assert.deepEqual([6, 12, 18, 19.5, 0, 5.5].map(posArco), [0, 0.25, 0.5, 0.5625, 0.75, 23.5 / 24]);
  cerca(posArco(0.01) - posArco(23.99), 0.02 / 24, 1e-9);
  for (const k of [0, 0.3, 0.75, 0.999]) cerca(posArco(horaArco(k) % 24), k, 1e-9);
});
test('momento del día sigue al sol de la fecha', () => {
  assert.deepEqual([0, 7.2, 9, 16, 20, 23].map((h) => momento(h, abril)), ['Madrugada', 'Amanecer', 'Mañana', 'Tarde', 'Atardecer', 'Noche']);
  assert.equal(momento(18.5, dia('2027-12-21')), 'Noche');
});
test('kelvin: cálido abajo, neutro a 6600 y frío arriba', () => {
  const [r, , b] = kelvin(2000);
  assert.ok(r > 0.99 && b < 0.05);
  assert.ok(kelvin(6600).every((v) => v > 0.95));
  assert.ok(kelvin(9500)[0] < kelvin(9500)[2]);
});


test('fondo: controles, logotipo y dirección siempre legibles', () => {
  const tinta: Record<string, number> = { '#000': 0, '#fff': 1, '#f2f0e6': luminancia([242, 240, 230]), '#ad150e': luminancia([173, 21, 14]), '#8f120d': luminancia([143, 18, 13]), '#f04a3e': luminancia([240, 74, 62]), '#ff8375': luminancia([255, 131, 117]) };
  let sinRojo = 0;
  for (const d of [ESTUDIO, abril, dia('2027-06-21'), dia('2027-12-21')]) for (let m = 0; m < 1440; m++) {
    const e = estadoHora(m / 60, d), l = luminancia(e.fondo), q = `${formatoHora(m / 60)} ${e.fondo}`;
    assert.ok(contraste(tinta[e.tinta], l) >= 4.5, `controles ${q}`);
    assert.ok(contraste(tinta[e.acento], l) >= 4.5, `acento ${q}`);
    if (d === ESTUDIO && e.acento === e.tinta) sinRojo++;
  }
  assert.ok(sinRojo < 150, `${sinRojo} min sin rojo`);
  assert.equal(estadoHora(19.5, ESTUDIO).acento, '#ad150e'); assert.equal(estadoHora(23, ESTUDIO).acento, '#f04a3e');
});
test('estudio: muestras de la paleta, luz principal y fechas reales', () => {
  const muestras: [number, string][] = [[0, '19191b'], [6, 'd8c8b9'], [8, 'f1e6d7'], [12, 'f7f4ee'], [17, 'eee1cf'], [19.5, 'ead9c4'], [21, '383638'], [23, '1c1b1d']];
  for (const [h, c] of muestras) assert.equal(estadoHora(h, ESTUDIO).fondo.map((v) => v.toString(16).padStart(2, '0')).join(''), c, `${h} h`);
  // Vista inicial: cámara girada 29° hacia +x. La luz de las 19:30 llega de su izquierda, de arriba y por delante de la fachada
  const [x, y, z] = estadoHora(19.5, ESTUDIO).dir, g = (29 * Math.PI) / 180;
  assert.ok(x * Math.cos(g) - z * Math.sin(g) < -0.5 && y > 0.45 && z > 0);
  // Con fecha real manda el sol: a las 19:30 es noche en diciembre y pleno día en junio, y la dirección es la geográfica
  assert.ok(luminancia(estadoHora(19.5, dia('2027-12-21')).fondo) < 0.05 && luminancia(estadoHora(19.5, dia('2027-06-21')).fondo) > 0.7);
  const real = [0, 0, 0]; posicionSol(17, abril, real); assert.deepEqual([...estadoHora(17, abril).dir], real);
});
test('vecinos: encienden y apagan de uno en uno', () => {
  const pisos = MEDIDAS.niveles.flatMap((y) => [Math.round(y), Math.round(y + 0.65) + 40]).concat(Math.round(MEDIDAS.cornisa + 0.9)); // balcones, patio y buhardillas
  const casas = pisos.flatMap((v) => [-2, 2].map((i) => estancia(v, i)));
  const cuantas = (h: number) => casas.filter((c) => c.fuerza * encendida(h, estadoHora(h, abril).elevacion, c) > 0.3).length;
  assert.equal(cuantas(14), 0);
  assert.ok(cuantas(22) > casas.length * 0.6 && cuantas(3) > 0 && cuantas(3) < 5 && cuantas(4.5) === 0, `${[22, 3, 4.5].map(cuantas)}`);
  let previas = 0;
  for (let h = 19.5; h <= 28; h += 0.05) {
    const n = cuantas(h % 24);
    assert.ok(Math.abs(n - previas) <= 3, `salto a las ${formatoHora(h % 24)}: ${previas} → ${n}`);
    previas = n;
  }
});
test('tienda: horario publicado de lunes a sábado y de domingo', () => {
  const sabado = dia('2027-04-24'), domingo = dia('2027-04-25'), abierta = (h: number, d: DiaSolar) => estadoHora(h, d).tienda;
  assert.deepEqual([10.4, 11, 21.9, 22.6].map((h) => abierta(h, sabado)), [0, 1, 1, 0]);
  assert.deepEqual([11.4, 12, 20.9, 21.6].map((h) => abierta(h, domingo)), [0, 1, 1, 0]);
  const r = new Reloj(18.5, sabado, () => Date.parse('2027-04-25T10:00:00Z'));
  r.sincronizar(true); r.avanzar(2);
  assert.equal(r.dia.abre, 12);
});
test('fachada: cuatro plantas que menguan sobre los dos accesos', () => {
  const { niveles, cornisa, arcos, bajo, vano, luz } = MEDIDAS, altos = [...niveles.slice(1), cornisa - 0.02].map((y, i) => y - niveles[i]);
  assert.equal(niveles.length * arcos.length, 8);
  assert.ok(altos.slice(1, 3).every((h, i) => h < altos[i]), altos.join());
});
test('accesos: solo es curvo el borde de arriba, con las proporciones de la foto', () => {
  const { arcos, bajo, vano, luz } = MEDIDAS;
  assert.deepEqual([arcos, bajo, vano.w, Object.keys(luz)], [[-1.95, 1.95], 4.3, 2.7, ['w', 'h']]);
  assert.ok(Math.abs(vano.flecha / vano.w - 0.115) < 0.005 && Math.abs((vano.h - luz.h) / vano.w - 0.178) < 0.005);
  assert.ok(vano.h + vano.flecha < bajo - 0.2, 'el marco no toca la imposta');
});
test('rótulo: todas las letras apoyan en la misma línea recta y el ™ queda arriba', () => {
  const pies = TRAZOS.map((d) => Math.max(...[...d.matchAll(/-?[\d.]+ (-?[\d.]+)/g)].map((m) => +m[1])));
  // `rotulo.ts` no entiende la forma abreviada de SVG, con varios puntos tras una sola orden
  for (const [o, orden] of TRAZOS.flatMap((d) => [...d.matchAll(/([MLC])[^MLCZ]*/g)])) assert.equal(o.slice(1).trim().split(/\s+/).length, orden === 'C' ? 6 : 2, o);
  assert.ok(pies.slice(0, -2).every((y) => y >= LOGO.base && y <= LOGO.base + 11), pies.join());
  assert.ok(pies.slice(-2).every((y) => y < LOGO.base - 100));
});

/** Simula `s` segundos con un coste por fotograma que depende de la resolución. */
function correr(r: Resolucion, desde: number, s: number, quieto: boolean, coste: (dpr: number) => number) {
  let t = desde, cambios = 0;
  while (t < desde + s * 1000) { const ms = coste(r.dpr); t += ms; cambios += +r.medir(ms, quieto, t); }
  return { t, cambios };
}

test('resolución: cede en movimiento y al parar recupera el máximo', () => {
  const r = new Resolucion(2, 1);
  let { t } = correr(r, 0, 5, false, (d) => 16 + 8 * d * d);
  assert.ok(r.dpr < 1.1);
  ({ t } = correr(r, t, 1, true, () => 16.7));
  assert.ok(r.dpr > 1 && r.dpr < 2, 'sube por escalones');
  correr(r, t, 4, true, () => 16.7);
  assert.equal(r.dpr, 2);
});

test('resolución: un tirón suelto no la baja y uno largo no la deja baja', () => {
  const r = new Resolucion(2, 1);
  for (let i = 0; i < 300; i++) r.medir(i % 30 < 5 ? 90 : 16.7, true, i * 17);
  assert.equal(r.dpr, 2);
  const { t } = correr(r, 6000, 2, true, () => 40);
  correr(r, t, 40, true, () => 16.7);
  assert.equal(r.dpr, 2);
});

test('resolución: parada se asienta en la que aguanta, sin oscilar', () => {
  const r = new Resolucion(2, 1), coste = (d: number) => (d > 1.5 ? 28 : 16.7);
  const { t } = correr(r, 0, 6, true, coste), estable = r.dpr;
  assert.ok(estable <= 1.5 && estable > 1);
  assert.ok(correr(r, t, 120, true, coste).cambios <= 8, 'los reintentos se espacian');
});

test('resolución: si bajar no sirve, se queda nítida', () => {
  const r = new Resolucion(2, 1);
  assert.ok(correr(r, 0, 60, true, () => 33.3).cambios <= 12);
  correr(r, 60000, 4, false, () => 16.7);
  assert.equal(correr(r, 70000, 6, true, () => 16.7) && r.dpr, 2);
});

test('resolución: solo da por firme el equipo que aguanta parado al máximo', () => {
  const firmes = (quieto: boolean, ms: number) => { const r = new Resolucion(2, 1); correr(r, 0, 3, quieto, () => ms); return r.firmes; };
  assert.ok(firmes(true, 16.7) >= 2);
  assert.equal(firmes(false, 16.7), 0);
  assert.equal(firmes(true, 20), 0);
});

test('calidad: baja, se recupera de uno en uno y no oscila si el equipo no aguanta', () => {
  const p = new Peldanos(4, 2);
  assert.ok(p.subir(0) && p.i === 3, 'el primer ascenso no espera');
  assert.ok(p.bajar(60000) && p.bajar(61000) && p.i === 1);
  assert.equal(p.subir(70000), false, 'recuperar exige un plazo');
  assert.ok(p.subir(92000) && !p.subir(93000) && p.subir(98000) && p.i === 3, 'de uno en uno');
  // Un equipo que nunca aguanta el último peldaño: cada vez se prueba menos
  const q = new Peldanos(4, 2); let cambios = 0;
  for (let t = 0; t < 3.6e6; t += 2000) cambios += +(q.i === 3 ? q.bajar(t) : q.subir(t));
  assert.ok(cambios <= 24, `${cambios} cambios en una hora`);
});

test('resolución de la maqueta: doble exacto en pantallas corrientes, con tope de 4K y sin bajar de la nativa', () => {
  assert.equal(dprMaqueta(1920, 1080, 1), 2);
  assert.equal(dprMaqueta(1280, 720, 1.5), 3);
  assert.equal(dprMaqueta(2560, 1440, 1), 1.5);
  assert.equal(dprMaqueta(1728, 1117, 2), 2);
  assert.equal(dprMaqueta(3840, 2160, 1), 1);
});

test('el muelle de la ropa vuelve al reposo sin ganar energía', () => {
  for (const [w, z] of [[4.4, 0.16], [3.7, 0.3], [14, 0.4], [5.5, 0.6]]) {
    const e = [0, 1];
    let pico = 0;
    for (let i = 0; i < 60 * 12; i++) { muelle(e, 0, w, z, 1 / 60); pico = Math.max(pico, Math.abs(e[0])); }
    assert.ok(pico < 1 / w, `pico ${pico} con w=${w}`);
    assert.ok(Math.abs(e[0]) < 1e-3 && Math.abs(e[1]) < 4e-3, `sigue moviéndose con w=${w}`);
  }
});

test('dos prendas vecinas nunca se cruzan', () => {
  assert.equal(separar(0.01, 0.005, 0.01), null);
  const [a, b] = separar(0.03, -0.01, 0.01)!;
  assert.ok(Math.abs(a - b - 0.01) < 1e-9);
  assert.ok(Math.abs(a + b - 0.02) < 1e-9);
});

test('el teléfono justo de medios no recibe el modelo y el capaz sí', () => {
  const bueno = { memoria: 8, nucleos: 8, textura: 8192, compacta: true, caida: false };
  assert.deepEqual(equipar(bueno), { perfil: 'movil', modelo: true });
  assert.deepEqual(equipar({ ...bueno, memoria: undefined }), { perfil: 'movil', modelo: true }); // Safari no la dice
  for (const peor of [{ memoria: 2 }, { nucleos: 2 }, { textura: 4096 }, { caida: true }]) assert.deepEqual(equipar({ ...bueno, ...peor }), { perfil: 'basico', modelo: false });
  for (const red of [{ ahorro: true }, { red: '3g' }, { compacta: false }]) assert.deepEqual(equipar({ ...bueno, ...red }), { perfil: 'movil', modelo: false });
});

test('catálogo: cada prenda enlaza a su ficha oficial y solo dice lo comprobado', () => {
  const leer = (n: string) => JSON.parse(readFileSync(new URL(`./data/${n}.json`, import.meta.url), 'utf8'));
  const lista: Record<string, any>[] = leer('products'), ids = lista.map((p) => p.id);
  assert.equal(new Set(ids).size, ids.length, 'identificadores repetidos');
  assert.equal(new Set(lista.map((p) => p.lugar)).size, lista.length, 'dos prendas en el mismo sitio');
  for (const p of lista) {
    assert.match(p.id, /^[a-z0-9-]+$/);
    assert.match(p.url, /^https:\/\/coldcultureworldwide\.com\/products\/[a-z0-9-]+$/, p.id);
    assert.match(p.verificado, /^\d{4}-\d\d-\d\d$/, p.id);
    assert.ok(p.nombre && p.categoria && p.precio > 0 && /^[A-Z]{3}$/.test(p.moneda), p.id);
    assert.ok(p.disponibles.every((t: string) => p.tallas.includes(t)), `${p.id}: talla disponible que no existe`);
    assert.equal(p.estado === 'Agotado', p.disponibles.length === 0, `${p.id}: el estado no casa con las tallas`);
    assert.ok(p.detalles.length && p.detalles.every((d: any) => d.zoom >= 1 && d.zoom <= 2.8), p.id);
  }
  for (const r of leer('recorridos')) assert.ok(r.prendas.length > 1 && r.prendas.every((i: string) => ids.includes(i)), r.id);
});

test('calidad adaptativa: baja de peldaño quien va lento de verdad, no quien está fijado a 30 fps', () => {
  const lentas = (ms: number, dpr: number) => {
    const z = new Resolucion(dpr, 1, 34);
    let t = 0, max = 0;
    for (; t < 25000; t += ms) { z.medir(ms, false, t); max = Math.max(max, z.lentas); }
    return max;
  };
  assert.ok(lentas(140, 1) >= 8, '7 fps en escritorio');
  assert.ok(lentas(50, 2) >= 8, '20 fps en un teléfono al que no le ayuda bajar resolución');
  assert.ok(lentas(140, 2) >= 8, '7 fps en un teléfono');
  assert.equal(lentas(33.3, 2), 0, 'ahorro de batería a 30 fps');
  assert.equal(lentas(16.7, 2), 0);
});
