// Modo de diagnóstico: se abre con `?debug` y solo entonces se descarga. Panel en pantalla y `window.ccDiagnostico()` para medir con scripts.
import type * as THREE from 'three';

/** Lo que cada fotograma cuesta; los tiempos de la gráfica necesitan una extensión que no todos los navegadores dan. */
export function crearDiagnostico(renderer: THREE.WebGLRenderer, estado: () => Record<string, string | number>) {
  const gl = renderer.getContext() as WebGL2RenderingContext, ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
  const nombre = gl.getExtension('WEBGL_debug_renderer_info'), grafica = nombre ? String(gl.getParameter(nombre.UNMASKED_RENDERER_WEBGL)) : 'sin datos';
  const panel = document.createElement('pre');
  panel.setAttribute('aria-hidden', 'true');
  panel.style.cssText = 'position:fixed;left:12px;top:72px;z-index:9;margin:0;padding:10px 12px;background:#0a0a0ae0;color:#f2f0e6;font:11px/1.5 ui-monospace,monospace;pointer-events:none;white-space:pre-wrap;max-width:min(360px,80vw)';
  document.body.append(panel);
  renderer.info.autoReset = false; // cada fotograma son varias pasadas: se suman y se ponen a cero aquí

  const N = 240, ms: number[] = [], cpu: number[] = [], gpu: number[] = [];
  const anotar = (l: number[], v: number) => { l.push(v); if (l.length > N) l.shift(); };
  const resumen = (l: number[]) => {
    if (!l.length) return null;
    const o = [...l].sort((a, b) => a - b), q = (k: number) => +o[Math.min(o.length - 1, Math.floor(o.length * k))].toFixed(2);
    return { media: +(l.reduce((a, b) => a + b, 0) / l.length).toFixed(2), p50: q(0.5), p95: q(0.95), max: q(1) };
  };
  let pendiente: WebGLQuery | null = null, midiendo = false, t0 = 0, antes = 0, n = 0, ultimo = { calls: 0, triangles: 0 };

  const foto = () => ({
    fps: ms.length ? +(1000 / resumen(ms)!.media).toFixed(1) : 0, fotograma: resumen(ms), cpu: resumen(cpu), gpu: resumen(gpu),
    llamadas: ultimo.calls, triangulos: ultimo.triangles, geometrias: renderer.info.memory.geometries, texturas: renderer.info.memory.textures, programas: renderer.info.programs?.length ?? 0,
    memoriaJS: Math.round(((performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0) / 1e6), grafica, ...estado(),
  });
  const marcas = () => performance.getEntriesByType('mark').filter((m) => m.name.startsWith('cc:')).map((m) => `${m.name.slice(3)} ${Math.round(m.startTime)}`).join(', ');
  Object.assign(window, { ccDiagnostico: foto, ccReiniciar: () => { ms.length = cpu.length = gpu.length = 0; } });

  return {
    inicio(ahora: number) {
      if (antes) anotar(ms, ahora - antes);
      antes = ahora; t0 = performance.now();
      renderer.info.reset();
      if (ext && pendiente && gl.getQueryParameter(pendiente, gl.QUERY_RESULT_AVAILABLE)) {
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT)) anotar(gpu, gl.getQueryParameter(pendiente, gl.QUERY_RESULT) / 1e6);
        gl.deleteQuery(pendiente); pendiente = null;
      }
      if (ext && !pendiente) { pendiente = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, pendiente!); midiendo = true; }
    },
    fin() {
      if (midiendo) { gl.endQuery(ext.TIME_ELAPSED_EXT); midiendo = false; }
      anotar(cpu, performance.now() - t0);
      ultimo = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
      if (n++ % 20) return;
      const f = foto(), t = (r: ReturnType<typeof resumen>) => r ? `${r.media} ms, p95 ${r.p95}, máx ${r.max}` : 'sin datos';
      panel.textContent = `${f.fps} fps\nfotograma ${t(f.fotograma)}\nCPU ${t(f.cpu)}\nGPU ${t(f.gpu)}\n${f.llamadas} llamadas, ${f.triangulos.toLocaleString('es-ES')} triángulos\n${f.geometrias} geometrías, ${f.texturas} texturas, ${f.programas} programas\nmemoria JS ${f.memoriaJS} MB\n${Object.entries(estado()).map(([k, v]) => `${k} ${v}`).join('\n')}\n${grafica}\n${marcas()}`;
    },
  };
}
