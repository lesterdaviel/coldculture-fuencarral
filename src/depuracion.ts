// Solo desarrollo. `?journey=0.6` abre en ese punto y `?debugJourney=1` dibuja curvas, anclas y colisiones con sus medidas.
import * as THREE from 'three';
import { formatoHora, type Caja } from './logica';
import type { Recorrido } from './recorrido';

export function depurar(o: { escena: THREE.Scene; renderer: THREE.WebGLRenderer; rec: Recorrido; colisiones: Caja[]; hora(): number }) {
  const { rec, renderer } = o, q = new URLSearchParams(location.search);
  const p = parseFloat(q.get('journey') ?? '');
  if (p >= 0 && p <= 1) { rec.tope = Math.max(rec.tope, p); rec.progreso = rec.meta = p; }
  if (q.get('debugJourney') !== '1') return;

  const g = new THREE.Group(), linea = (color: string) => new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true });
  const bola = new THREE.SphereGeometry(0.09, 10, 8);
  const trazar = () => {
    g.clear();
    for (const [curva, color, campo] of [[rec.tray.curvaPos, '#00e5ff', 'pos'], [rec.tray.curvaMira, '#ffe600', 'mira']] as const) {
      g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(curva.getSpacedPoints(500)), linea(color)));
      const m = new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true });
      for (const a of rec.tray.anclas) { const b = new THREE.Mesh(bola, m); b.position.copy(a[campo]); g.add(b); }
    }
    for (const c of o.colisiones) g.add(new THREE.Box3Helper(new THREE.Box3(new THREE.Vector3(c.x0, c.y0 ?? 0, c.z0), new THREE.Vector3(c.x1, c.alto, c.z1)), new THREE.Color(c.opaca ? '#ff3bd4' : '#7cff6b')));
    g.renderOrder = 99;
  };
  trazar();
  addEventListener('resize', trazar);
  o.escena.add(g);

  const panel = document.createElement('pre');
  panel.style.cssText = 'position:fixed;left:12px;top:80px;z-index:9;margin:0;padding:10px 12px;background:#0a0a0a;color:#f2f0e6;font:12px/1.5 ui-monospace,monospace;pointer-events:none';
  document.body.append(panel);
  renderer.info.autoReset = false;
  let n = 0, t = performance.now(), cuadros = 0, fps = 0;
  const v = (a: THREE.Vector3) => a.toArray().map((x) => x.toFixed(2)).join('  ');
  const pintar = () => {
    const { calls, triangles } = renderer.info.render;
    renderer.info.reset();
    cuadros++;
    const ahora = performance.now();
    if (ahora - t > 500) { fps = (cuadros * 1000) / (ahora - t); t = ahora; cuadros = 0; }
    if (n++ % 6 === 0) {
      const ancla = rec.tray.anclas.filter((a) => a.nombre && a.p <= rec.progreso + 1e-3).at(-1);
      panel.textContent = `journeyProgress ${rec.progreso.toFixed(4)}  (${ancla?.nombre})\ntimeOfDay       ${formatoHora(o.hora())}\ncámara          ${v(rec.camara.position)}\nmira            ${v(rec.mira)}\nFOV             ${rec.camara.fov.toFixed(1)}°  near ${rec.camara.near.toFixed(2)}\nFPS             ${fps.toFixed(0)}\ndraw calls      ${calls}\ntriángulos      ${triangles.toLocaleString('es-ES')}`;
    }
    requestAnimationFrame(pintar);
  };
  pintar();
}
