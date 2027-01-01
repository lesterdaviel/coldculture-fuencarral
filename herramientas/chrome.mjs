// Un Chrome sin ventana manejado por su protocolo, y un servidor para probar `dist` como lo sirve GitHub Pages. Sin dependencias.
import { spawn, execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { extname, join, normalize } from 'node:path';
import { gzipSync } from 'node:zlib';

export const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.wasm': 'application/wasm', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };

/** Sirve una carpeta con compresión y diez minutos de caché, como GitHub Pages. `tarda(ruta)`: milisegundos de más para ese fichero. */
export async function servir(carpeta, tarda = () => 0) {
  const s = createServer(async (q, r) => {
    const ruta = normalize(new URL(q.url, 'http://x').pathname).replace(/^[\\/]+/, '') || 'index.html', f = join(carpeta, ruta);
    if (ruta.startsWith('..') || !existsSync(f) || !statSync(f).isFile()) { r.statusCode = 404; return r.end(); }
    await espera(tarda(ruta));
    const tipo = TIPOS[extname(f)] ?? 'application/octet-stream', etag = `"${statSync(f).size}-${statSync(f).mtimeMs | 0}"`;
    if (q.headers['if-none-match'] === etag) { r.statusCode = 304; return r.end(); }
    let b = readFileSync(f);
    if (/text|wasm|octet|gltf/.test(tipo)) { b = gzipSync(b, { level: 6 }); r.setHeader('Content-Encoding', 'gzip'); }
    r.writeHead(200, { 'Content-Type': tipo, 'Content-Length': b.length, 'Cache-Control': 'max-age=600', ETag: etag });
    r.end(b);
  });
  await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  return `http://127.0.0.1:${s.address().port}/`;
}

export async function abrir({ w, h, movil = false, dpr = movil ? 2 : 1, cpu = 1, red = null, antes = '' }) {
  const exe = [process.env.CHROME, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((x) => x && existsSync(x));
  const perfil = mkdtempSync(join(tmpdir(), 'cc-medir-')); // puerto 0: lo elige Chrome y lo escribe en su perfil, así dos pruebas a la vez nunca comparten navegador
  const p = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, '--no-first-run', '--enable-gpu', ...(process.platform === 'win32' ? ['--use-angle=d3d11'] : []), `--window-size=${w},${h}`, 'about:blank'], { stdio: 'ignore' });
  process.on('exit', () => { try { process.platform === 'win32' ? execSync(`taskkill /PID ${p.pid} /T /F`, { stdio: 'ignore' }) : p.kill(); } catch { /* ya cerrado */ } });
  let t; for (let i = 0; i < 60 && !t; i++) { await espera(200); try { t = (await (await fetch(`http://127.0.0.1:${readFileSync(join(perfil, 'DevToolsActivePort'), 'utf8').split('\n')[0]}/json`)).json()).find((x) => x.type === 'page'); } catch { /* aún arranca */ } }
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r) => { ws.onopen = r; });
  let id = 0; const pend = new Map(), errores = [], trafico = [];
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) { const [ok, no] = pend.get(m.id); pend.delete(m.id); m.error ? no(new Error(m.error.message)) : ok(m.result); }
    else if (m.method === 'Runtime.exceptionThrown') errores.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    else if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errores.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
    else if (m.method === 'Network.dataReceived') trafico.push([Date.now(), m.params.encodedDataLength]);
  };
  const c = (method, params = {}) => new Promise((ok, no) => { pend.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (x) => { const r = await c('Runtime.evaluate', { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description); return r.result.value; };
  for (const d of ['Runtime', 'Page', 'Network']) await c(d + '.enable');
  const medida = (a, b) => c('Emulation.setDeviceMetricsOverride', { width: a, height: b, deviceScaleFactor: dpr, mobile: movil });
  await medida(w, h);
  if (movil) await c('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  if (cpu > 1) await c('Emulation.setCPUThrottlingRate', { rate: cpu });
  if (red) await c('Network.emulateNetworkConditions', { offline: false, latency: red.ms, downloadThroughput: (red.mbps * 1e6) / 8, uploadThroughput: 5e5 });
  if (antes) await c('Page.addScriptToEvaluateOnNewDocument', { source: antes });
  const dedos = (tipo, ...ps) => c('Input.dispatchTouchEvent', { type: 'touch' + tipo, touchPoints: ps.map(([x, y], i) => ({ x, y, id: i })) });
  const raton = (tipo, x, y, pulsado = 0) => c('Input.dispatchMouseEvent', { type: 'mouse' + tipo, x, y, button: pulsado || tipo !== 'Moved' ? 'left' : 'none', buttons: pulsado, clickCount: 1 });
  /** Arrastra `n` punteros a la vez, a la cadencia de la pantalla. */
  const arrastrar = async (dx, dy, { n = 1, ms = 350, x = w / 2 - dx / 2, y = h * 0.45 - dy / 2 } = {}) => {
    const en = (k) => Array.from({ length: n }, (_, i) => [x + dx * k + i * 70 - (n - 1) * 35, y + dy * k]), t0 = Date.now();
    if (movil) await dedos('Start', ...en(0)); else { await raton('Moved', ...en(0)[0]); await raton('Pressed', ...en(0)[0], 1); }
    for (let k = 0; k < 1;) { k = Math.min(1, (Date.now() - t0) / ms); if (movil) await dedos('Move', ...en(k)); else await raton('Moved', ...en(k)[0], 1); await espera(12); }
    if (movil) await dedos('End'); else await raton('Released', ...en(1)[0]);
  };
  const pulsar = async (x, y) => { if (movil) { await dedos('Start', [x, y]); await espera(50); await dedos('End'); } else { await raton('Moved', x, y); await raton('Pressed', x, y, 1); await espera(50); await raton('Released', x, y); } };
  const rueda = (d) => c('Input.dispatchMouseEvent', { type: 'mouseWheel', x: w / 2, y: h * 0.45, deltaX: 0, deltaY: d });
  const foto = async () => Buffer.from((await c('Page.captureScreenshot', { format: 'jpeg', quality: 90 })).data, 'base64');
  return { c, js, errores, trafico, dedos, raton, arrastrar, pulsar, rueda, foto, medida, w, h, movil };
}
