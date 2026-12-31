import { mkdirSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

/** Solo en desarrollo: `cc.exportar()` deja aquí la geometría y las texturas que lee `blender/hornear.py`. */
const buzonBlender = {
  name: 'buzon-blender',
  apply: 'serve',
  configureServer(servidor) {
    servidor.middlewares.use('/__blender/', (q, s) => {
      const nombre = basename(new URL(q.url, 'http://x').pathname);
      // Misma página y nombres conocidos: ninguna otra web abierta puede escribir en el proyecto
      const propia = q.headers.origin === `http://${q.headers.host}`;
      if (q.method !== 'POST' || !propia || !/^[a-z]+(_[a-z]+)?\.(glb|png|json)$/.test(nombre)) { s.statusCode = 403; return s.end(); }
      const partes = [];
      q.on('data', (d) => partes.push(d));
      q.on('end', () => {
        mkdirSync('blender/entrada', { recursive: true });
        writeFileSync(`blender/entrada/${nombre}`, Buffer.concat(partes));
        s.end('ok');
      });
    });
  },
};

// Rutas relativas: la web funciona igual en la raíz de un dominio y en la subcarpeta de GitHub Pages
export default { base: './', plugins: [buzonBlender] };
