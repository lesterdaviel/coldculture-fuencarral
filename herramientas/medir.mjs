// Mide la web en un Chrome sin ventana: carga, fluidez del recorrido y, con `?debug`, lo que cuesta cada zona.
// node herramientas/medir.mjs <url> [movil] [fria] [cpu=4] [red=rapida3g|4g] [calidad=ligera|alta] [foto=carpeta]
// «movil» emula pantalla, dedo y densidad de un teléfono sobre la gráfica de este ordenador: no dice cómo irá en un teléfono de verdad.
import { spawn, execSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [url, ...op] = process.argv.slice(2), movil = op.includes('movil'), fria = op.includes('fria'), opcion = (k) => op.find((x) => x.startsWith(k + '='))?.slice(k.length + 1);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
setTimeout(() => { console.error('Sin respuesta en 110 s'); process.exit(1); }, 110_000);
const exe = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((x) => x && existsSync(x));
const [w, h] = movil ? [390, 844] : [1440, 900], puerto = 9700 + Math.floor(Math.random() * 250);
const p = spawn(exe, ['--headless=new', `--remote-debugging-port=${puerto}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'cc-medir-'))}`, '--no-first-run', '--enable-gpu', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
process.on('exit', () => { try { process.platform === 'win32' ? execSync(`taskkill /PID ${p.pid} /T /F`, { stdio: 'ignore' }) : p.kill(); } catch { /* ya cerrado */ } });

let t; for (let i = 0; i < 60 && !t; i++) { await espera(200); try { t = (await (await fetch(`http://127.0.0.1:${puerto}/json`)).json()).find((x) => x.type === 'page'); } catch { /* aún arranca */ } }
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
let id = 0; const pend = new Map(), errores = [];
ws.onmessage = (e) => {
  const m = JSON.parse(e.data);
  if (m.id) { const [ok, no] = pend.get(m.id); pend.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
  else if (m.method === 'Runtime.exceptionThrown') errores.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errores.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
};
const c = (method, params = {}) => new Promise((ok, no) => { pend.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
const js = async (x) => { const r = await c('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
for (const d of ['Runtime', 'Page', 'Network']) await c(d + '.enable');
await c('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: movil ? 2 : 1, mobile: movil });
if (movil) await c('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
if (opcion('cpu')) await c('Emulation.setCPUThrottlingRate', { rate: +opcion('cpu') });
if (opcion('red')) await c('Network.emulateNetworkConditions', { offline: false, ...({ rapida3g: { latency: 150, downloadThroughput: 200e3, uploadThroughput: 94e3 }, '4g': { latency: 60, downloadThroughput: 1.15e6, uploadThroughput: 4e5 } })[opcion('red')] });
await c('Page.addScriptToEvaluateOnNewDocument', { source: `window.__m={lcp:0,cls:0,bloqueo:0,peor:0};const ver=(t,f)=>new PerformanceObserver(l=>l.getEntries().forEach(f)).observe({type:t,buffered:true});
ver('largest-contentful-paint',e=>{__m.lcp=e.startTime});ver('layout-shift',e=>{if(!e.hadRecentInput)__m.cls+=e.value});ver('longtask',e=>{__m.bloqueo+=e.duration-50;__m.peor=Math.max(__m.peor,e.duration)});` });
if (opcion('calidad')) await c('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage['cc-calidad']='${opcion('calidad')}'}catch{}` });
await c('Page.navigate', { url });
if (!fria) { await espera(9000); await c('Page.reload'); }
const marca = (n) => js(`performance.getEntriesByName('cc:${n}')[0]?.startTime|0`).catch(() => 0);
for (let i = 0; i < 300 && !(await marca('definitiva')); i++) await espera(200);

const r = await js(`({...__m,mb:performance.getEntriesByType('resource').reduce((s,r)=>s+r.transferSize,0)/1e6,n:performance.getEntriesByType('resource').length})`);
console.log(`${movil ? 'móvil emulado' : 'escritorio'}, caché ${fria ? 'vacía' : 'llena'}: LCP ${Math.round(r.lcp)} ms, CLS ${r.cls.toFixed(3)}, bloqueo ${Math.round(r.bloqueo)} ms (peor tarea ${Math.round(r.peor)}), ${r.mb.toFixed(1)} MB en ${r.n} ficheros; interactiva ${await marca('interactiva')} ms, interior ${await marca('interior')}, definitiva ${await marca('definitiva')}`);
await espera(2500);
// El mismo recorrido dos veces; la primera aún estrena cosas
for (const paso of ['primera', 'segunda']) {
  console.log(`  ${paso} pasada: ` + await js(`(async()=>{const s=document.querySelector('#avance'),D=10000,t0=performance.now();let u=t0;const a=[];for(;;){await new Promise(requestAnimationFrame);const t=performance.now();a.push(t-u);u=t;const k=Math.min(1,(t-t0)/D);s.value=Math.round(k*1000);s.dispatchEvent(new Event('input',{bubbles:true}));if(k>=1)break}
const q=f=>a[Math.floor(a.length*f)].toFixed(1),n=a.filter(x=>x>50).length;a.sort((x,y)=>x-y);return (1000*a.length/D).toFixed(1)+' fps, p50 '+q(.5)+', p95 '+q(.95)+', p99 '+q(.99)+', máx '+a.at(-1).toFixed(0)+' ms, '+n+' pausas de más de 50 ms, memoria JS '+Math.round((performance.memory?.usedJSHeapSize??0)/1e6)+' MB'})()`));
}
if (await js('!!window.ccDiagnostico')) for (const [n, k] of Object.entries({ maqueta: 0, fachada: 0.5, puerta: 0.57, tienda: 0.75, fondo: 1 })) {
  await js(`{const s=document.querySelector('#avance');s.value=${k * 1000};s.dispatchEvent(new Event('input',{bubbles:true}))}0`);
  for (let i = 0; i < 60 && Math.abs(await js("+document.querySelector('#avance').value") - k * 1000) > 3; i++) await espera(100);
  await espera(600); await js('ccReiniciar()'); await espera(1500);
  const d = await js('ccDiagnostico()');
  console.log(`  ${n}: CPU ${d.cpu?.p50} ms, GPU ${d.gpu?.p50 ?? '—'} ms, ${d.llamadas} llamadas, ${(d.triangulos / 1e6).toFixed(2)} M triángulos, ${d.texturas} texturas, ${d.geometrias} geometrías, ${d.programas} programas, calidad ${d.calidad}, escala ${d.escala}`);
  if (opcion('foto')) { mkdirSync(opcion('foto'), { recursive: true }); writeFileSync(join(opcion('foto'), `${movil ? 'm' : 'd'}-${n}.jpg`), Buffer.from((await c('Page.captureScreenshot', { format: 'jpeg', quality: 88 })).data, 'base64')); }
}
console.log(errores.length ? `  ERRORES: ${errores.slice(0, 5).join(' | ')}` : '  sin errores de consola');
process.exit(0);
