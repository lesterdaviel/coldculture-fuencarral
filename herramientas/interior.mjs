// Medidas de INTERIOR-01 e INTERIOR-08 sobre una build: aperturas, recorrido completo y capturas con la misma cámara y hora.
// node herramientas/interior.mjs <carpeta|url> aperturas|recorrido|gestos|fotos [movil] [apaisado] [cpu=4] [sinred] [s=60] [en=carpeta]
// «movil» emula pantalla, dedo y densidad sobre la gráfica de este ordenador: no dice cómo irá en un teléfono de verdad.
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { join } from 'node:path';
import { abrir, espera, servir } from './chrome.mjs';

const [destino, que, ...op] = process.argv.slice(2), movil = op.includes('movil'), apaisado = op.includes('apaisado'), opcion = (k, d) => op.find((x) => x.startsWith(k + '='))?.slice(k.length + 1) ?? d;
const url = /^http/.test(destino) ? destino : await servir(destino), cpu = +opcion('cpu', 1), red = op.includes('sinred') ? null : { mbps: 10, ms: 80 };
const [w, h] = !movil ? [1440, 900] : apaisado ? [844, 390] : [390, 844], equipo = `${movil ? `móvil emulado ${apaisado ? 'apaisado' : 'vertical'}` : 'escritorio'}${cpu > 1 ? `, procesador ÷${cpu}` : ''}`;
// Con otros programas trabajando a la vez, los tiempos no valen: cada medida dice cuánto procesador gastaba ya el equipo
const reloj = () => os.cpus().reduce((a, { times: t }) => [a[0] + t.idle, a[1] + t.idle + t.user + t.nice + t.sys + t.irq], [0, 0]);
const ocupado = async () => { const a = reloj(); await espera(2000); const b = reloj(); return Math.round(100 * (1 - (b[0] - a[0]) / (b[1] - a[1]))); };
if (que !== 'fotos') console.log(`equipo ocupado al ${await ocupado()} % antes de empezar`);
const mediana = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
// Lo que se anota dentro de la página: pintado, tareas largas y el fotograma en el que la cámara obedece por primera vez (el lienzo pasa a `arrastrando`)
const SONDA = `{const m=window.__m={util:0,lcp:0,cls:0,gesto:0,baja:0,larga:0};const ver=(t,f)=>new PerformanceObserver(l=>l.getEntries().forEach(f)).observe({type:t,buffered:true});
ver('paint',e=>{if(e.name==='first-contentful-paint')m.fcp=e.startTime});ver('largest-contentful-paint',e=>{m.lcp=e.startTime;if(e.element?.tagName==='IMG'&&!m.util)m.util=e.startTime});ver('layout-shift',e=>{if(!e.hadRecentInput)m.cls+=e.value});ver('longtask',e=>{m.larga=Math.max(m.larga,e.duration)});
addEventListener('pointerdown',e=>{m.baja=e.timeStamp;m.intentos=(m.intentos||0)+1},true);
addEventListener('DOMContentLoaded',()=>{const l=document.querySelector('#escena');new MutationObserver(()=>{if(!m.gesto&&l.classList.contains('arrastrando'))requestAnimationFrame(t=>{m.gesto=t;m.ultima=m.baja})}).observe(l,{attributes:true,attributeFilter:['class']})})}`;
const marca = (b, n) => b.js(`performance.getEntriesByName('cc:${n}')[0]?.startTime|0`).catch(() => 0);
const hasta = async (b, f, s = 60) => { for (const fin = Date.now() + s * 1000; Date.now() < fin;) { if (await f().catch(() => 0)) return true; await espera(60); } return false; };
/** Centro en pantalla del botón del plumífero, si ya se puede elegir. */
const plumifero = (b) => b.js("(()=>{const b=[...document.querySelectorAll('.hotspot')].find(x=>!x.hidden&&/PUFFER/i.test(x.ariaLabel));const r=b?.getBoundingClientRect();return r&&[r.x+r.width/2,r.y+r.height/2]})()");

if (que === 'aperturas') {
  const filas = { fria: [], caliente: [] };
  for (let n = 0; n < 3; n++) {
    const b = await abrir({ w, h, movil, cpu, red, antes: SONDA });
    for (const cache of ['fria', 'caliente']) {
      b.trafico.length = 0;
      const t0 = Date.now(); await b.c('Page.navigate', { url });
      await hasta(b, () => b.js('__m.fcp||__m.util'), 20);
      // El visitante lo intenta desde que ve la maqueta: un gesto horizontal tras otro hasta que responde
      for (let k = 0; k < 40 && !(await b.js('__m.gesto')); k++) await b.arrastrar(w * 0.4 * (k % 2 ? -1 : 1), 0, { ms: 400 });
      const m = await b.js('({...__m,ahora:performance.now()})'), peso = b.trafico.filter(([t]) => t - t0 <= m.gesto + 100).reduce((s, [, x]) => s + x, 0);
      // Una vuelta entera son 1,5 anchos de pantalla arrastrados
      for (let k = 0; k < 3; k++) await b.arrastrar(-w * 0.5, 0, { ms: 300 });
      filas[cache].push({ util: m.util || m.fcp, lcp: m.lcp, modelo: await marca(b, 'interactiva'), gesto: m.gesto, intentos: m.intentos, peso: peso / 1e6, vuelta: await b.js('performance.now()'), larga: m.larga, cls: m.cls });
      if (cache === 'fria') await espera(1500); // lo que pide el primer gesto ya está guardado
    }
    await b.c('Browser.close').catch(() => {});
  }
  for (const [cache, l] of Object.entries(filas)) {
    const de = (k, d = 0) => `${mediana(l.map((x) => x[k])).toFixed(d)} [${l.map((x) => x[k].toFixed(d)).join(' ')}]`;
    console.log(`${equipo}, caché ${cache === 'fria' ? 'vacía' : 'llena'}, ${red ? '10 Mbps y 80 ms simulados' : 'sin límite de red'} · mediana [tres aperturas]\n  vista útil ${de('util')} ms · LCP ${de('lcp')} · maqueta 3D ${de('modelo')} · primer gesto obedecido ${de('gesto')} (gestos hasta lograrlo ${de('intentos')})\n  descargado hasta ese gesto ${de('peso', 2)} MB · primera vuelta completa ${de('vuelta')} ms · peor tarea ${de('larga')} ms · CLS ${de('cls', 3)}`);
  }
}

if (que === 'recorrido') {
  const S = +opcion('s', 60), b = await abrir({ w, h, movil, cpu, red: null, antes: SONDA });
  await b.c('Page.navigate', { url });
  await hasta(b, () => marca(b, 'definitiva'), 100);
  const bajado = b.trafico.reduce((s, [, x]) => s + x, 0) / 1e6;
  await espera(1500);
  await b.js(`{const a=window.__f=[];let u=performance.now();const s=document.querySelector('#avance');(function f(t){a.push([t,t-u,+s.value]);u=t;requestAnimationFrame(f)})(u)}0`);
  const avance = () => b.js("+document.querySelector('#avance').value/1000"), t0 = Date.now(), queda = () => Date.now() - t0 < S * 1000, tramos = [];
  const ficha = () => b.js("document.querySelector('.ficha').classList.contains('abierta')");
  const andar = async (meta) => { // con la rueda o con los dedos que tocan en cada sitio
    for (let k = 0; k < 60; k++) {
      const p = await avance(), s = Math.sign(meta - p); if (Math.abs(meta - p) < 0.012 || (meta >= 1 && p > 0.995)) break;
      if (movil) await b.arrastrar(0, -s * h * 0.3, { n: p > 0.61 ? 2 : 1, ms: 220 }); else for (let i = 0; i < 4; i++) { await b.rueda(-s * 100); await espera(50); }
      if (s !== Math.sign(meta - (await avance()))) break;
    }
  };
  let vueltas = 0, fichas = 0;
  while (queda() || !vueltas) {
    const paso = async (n, f) => { const a = await b.js('__f.length'); await f(); tramos.push([n, a, await b.js('__f.length')]); };
    await paso('girar maqueta', async () => { for (let k = 0; k < 4; k++) await b.arrastrar(-w * 0.5, 0, { ms: 500 }); });
    await paso('entrar', () => andar(0.68));
    await paso('altavoces', async () => { for (const s of [1, -1]) await b.arrastrar(s * w * 0.4, 0, { ms: 500 }); });
    await paso('avanzar al fondo', () => andar(1));
    await espera(900);
    await paso('ficha del plumífero', async () => {
      // La mirada elegida a mano se conserva al avanzar: se gira hasta encontrarlo, como haría cualquiera
      for (let k = 0; k < 30 && !(await hasta(b, async () => !!(await plumifero(b)), 0.5)); k++) await b.arrastrar(-w * 0.18, 0, { ms: 250 });
      if (!(await plumifero(b))) return;
      const caja = await plumifero(b);
      await b.pulsar(...caja); if (await hasta(b, ficha, 6)) fichas++;
      await b.arrastrar(w * 0.4, 0, { ms: 500, y: h * 0.25 });
      await b.js("document.querySelector('.ficha .cerrar')?.click()"); await espera(1000);
    });
    await paso('volver', () => andar(0));
    vueltas++;
  }
  const f = await b.js('__f'), q = (l, k) => [...l].sort((x, y) => x - y)[Math.min(l.length - 1, Math.floor(l.length * k))];
  const resumen = (l) => { if (!l.length) return 'sin fotogramas'; const d = l.map((x) => x[1]), t = d.reduce((a, x) => a + x, 0); return `${((1000 * d.length) / t).toFixed(1)} fps, p50 ${q(d, 0.5).toFixed(1)}, p95 ${q(d, 0.95).toFixed(1)}, máx ${Math.max(...d).toFixed(0)} ms, ${d.filter((x) => x > 50).length} pausas >50 ms`; };
  console.log(`${equipo}: recorrido de ${((f.at(-1)[0] - f[0][0]) / 1000).toFixed(0)} s, ${vueltas} vueltas, ${fichas} fichas abiertas, ${bajado.toFixed(1)} MB transferidos\n  total: ${resumen(f.slice(1))}`);
  for (const n of new Set(tramos.map((t) => t[0]))) console.log(`  ${n}: ${resumen(tramos.filter((t) => t[0] === n).flatMap(([, a, z]) => f.slice(a + 1, z)))}`);
  if (S > 120) { const k = Math.floor(f.length / 5); for (let i = 0; i < 5; i++) console.log(`  quinto ${i + 1}: ${resumen(f.slice(i * k + 1, (i + 1) * k))}`); }
  const lentos = f.filter((x) => x[1] > 50).slice(0, 12).map((x) => `${x[1].toFixed(0)} ms en ${(x[2] / 1000).toFixed(2)}`); if (lentos.length) console.log('  pausas:', lentos.join(', '));
  await b.c('HeapProfiler.collectGarbage'); console.log(`  memoria JS tras limpiar: ${Math.round((await b.js('performance.memory.usedJSHeapSize')) / 1e6)} MB`);
  console.log(b.errores.length ? `  ERRORES: ${b.errores.slice(0, 5).join(' | ')}` : '  sin errores de consola');
}

// Cinco arrastres y cinco toques alternados sobre el plumífero, y después lo mismo con el teclado. Falla si algo se abre sin querer o se pierde
if (que === 'gestos') {
  const b = await abrir({ w, h, movil, cpu, antes: SONDA });
  await b.c('Page.navigate', { url }); await hasta(b, () => marca(b, 'definitiva'), 90);
  await b.js("{const s=document.querySelector('#avance');s.value=1000;s.dispatchEvent(new Event('input',{bubbles:true}))}0"); await espera(300);
  await hasta(b, () => b.js("+document.querySelector('#avance').value>998"), 30); await espera(1500);
  await b.js(`{const r=window.__r=[];let t0=0,mira=0;const l=document.querySelector('#escena'),f=document.querySelector('.ficha');
    addEventListener('pointerdown',()=>{mira=0},true);addEventListener('pointermove',e=>{if(!mira)mira=e.timeStamp},true);addEventListener('pointerup',e=>{t0=e.timeStamp},true);
    new MutationObserver(()=>{if(l.classList.contains('arrastrando'))requestAnimationFrame(t=>r.push(['mirar',t-mira]))}).observe(l,{attributes:true,attributeFilter:['class']});
    let abierta=false;new MutationObserver(()=>{const a=f.classList.contains('abierta');if(a&&!abierta)requestAnimationFrame(t=>r.push(['ficha',t-t0]));abierta=a}).observe(f,{attributes:true,attributeFilter:['class']})}0`);
  const abierta = () => b.js("document.querySelector('.ficha').classList.contains('abierta')"), fallos = [];
  const sitio = async () => { await hasta(b, async () => !!(await plumifero(b)), 10); const s = await plumifero(b); if (!s) throw new Error('la prenda no se puede elegir'); return s; };
  const cerrar = async () => { await b.js("document.querySelector('.ficha .cerrar').click()"); await hasta(b, async () => !(await abierta()), 5); await espera(1500); };
  const pedido = b.trafico.length, avance = await b.js("+document.querySelector('#avance').value");
  for (let i = 0; i < 5; i++) {
    const a = await sitio(), n = await b.js("__r.filter(x=>x[0]==='mirar').length");
    await b.arrastrar(w * 0.16 * (i % 2 ? 1 : -1), 0, { ms: 350, x: a[0], y: a[1] }); await espera(700);
    if (await abierta()) { fallos.push(`el arrastre ${i + 1} abrió la ficha`); await cerrar(); }
    if ((await b.js("__r.filter(x=>x[0]==='mirar').length")) === n) fallos.push(`el arrastre ${i + 1} se perdió`);
    await b.pulsar(...(await sitio()));
    if (await hasta(b, abierta, 4)) { if (!(await b.js("document.querySelector('.etiqueta').hidden"))) fallos.push('la etiqueta se queda sobre la ficha'); await espera(1200); await cerrar(); } else fallos.push(`el toque ${i + 1} no abrió la ficha`);
  }
  if (Math.abs((await b.js("+document.querySelector('#avance').value")) - avance) > 1) fallos.push('mirar ha cambiado el avance');
  const tecla = async (key, code, vk) => { for (const type of ['keyDown', 'keyUp']) await b.c('Input.dispatchKeyEvent', { type, key, code, windowsVirtualKeyCode: vk, ...(key === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) }); };
  await b.js("[...document.querySelectorAll('.hotspot')].find(x=>!x.hidden&&/PUFFER/i.test(x.ariaLabel)).focus()");
  await tecla('Enter', 'Enter', 13); if (!(await hasta(b, abierta, 4))) fallos.push('Intro no abre la ficha'); await espera(1200);
  await tecla('Escape', 'Escape', 27); if (!(await hasta(b, async () => !(await abierta()), 4))) fallos.push('Escape no cierra la ficha'); await espera(1500);
  if (!(await b.js("/PUFFER/i.test(document.activeElement.ariaLabel||'')"))) fallos.push('el foco no vuelve a la prenda');
  const r = await b.js('__r'), t = (k) => r.filter((x) => x[0] === k).slice(0, 5).map((x) => x[1].toFixed(0)).join(' ');
  console.log(`${equipo}: cinco arrastres y cinco toques sobre el plumífero\n  ms hasta mover la vista: ${t('mirar')}\n  ms hasta abrir la ficha: ${t('ficha')}\n  descargas durante la prueba: ${b.trafico.length - pedido}\n  ${fallos.length ? 'FALLOS: ' + fallos.join(', ') : 'sin aperturas indeseadas, gestos perdidos ni cambios de avance'} · errores de consola: ${b.errores.length}`);
  if (fallos.length || b.errores.length) process.exit(1);
}

if (que === 'fotos') {
  const en = opcion('en', 'fotos'), hora = opcion('hora', '18.5').split(',').map(Number), b = await abrir({ w, h, movil, antes: SONDA });
  mkdirSync(en, { recursive: true });
  await b.c('Page.navigate', { url });
  await hasta(b, () => marca(b, 'definitiva'), 90);
  await b.js("document.querySelector('#marcha').getAttribute('aria-pressed')==='true'&&document.querySelector('#marcha').click()");
  const ir = async (p) => { await b.js(`{const s=document.querySelector('#avance');s.value=${p * 1000};s.dispatchEvent(new Event('input',{bubbles:true}))}0`); await espera(300); await hasta(b, async () => Math.abs((await b.js("+document.querySelector('#avance').value")) - p * 1000) < 2, 40); await espera(900); };
  for (const t of hora) {
    await b.js(`{const s=document.querySelector('#hora');s.value=${(t < 6 ? t + 24 : t) * 60};s.dispatchEvent(new Event('input',{bubbles:true}))}0`);
    for (const [n, p, dx, dy] of [['entrada', 0.55, 0, 0], ['perchero', 1, 0, 0], ['barra', 0.95, 0, 0], ['balda', 1, -0.28, 0.03]]) {
      await ir(p); if (dx) await b.arrastrar((movil ? 1.1 : 0.9) * dx * w, dy * h, { ms: 700 });
      await espera(2200); // que termine de sumar muestras
      writeFileSync(join(en, `${movil ? 'm' : 'd'}-${n}-${t}.jpg`), await b.foto());
      if (dx) { await b.js("document.activeElement.blur()"); await ir(0.9); }
    }
  }
  console.log(`capturas en ${en}`, b.errores.join(' | '));
}
process.exit(0);
