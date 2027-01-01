# Cold Culture · Fuencarral 41

La tienda de Cold Culture en la calle Fuencarral de Madrid, en 3D y en el navegador: se empieza con la maqueta del edificio sobre su peana, se gira, se baja a la calle y se entra en la tienda para mirar la ropa. La luz sigue la hora del día.

> **Concepto independiente, no encargado por la marca.** Es un proyecto personal de portfolio. No hay relación comercial con Cold Culture; los nombres, la ropa y los enlaces a su web se usan solo para ilustrar el concepto.

- **Demo:** https://lesterdaviel.github.io/coldculture-fuencarral/
- **Ficha en el portfolio:** https://lesterdaviel.github.io/lstr-lab-portfolio/es/work/cold-culture/

## Ejecutarlo

Hace falta Node 24 (el mismo que usa la publicación).

```bash
npm ci            # dependencias exactas del package-lock.json
npm run dev       # servidor de desarrollo de Vite
npm test          # pruebas de la lógica: cámara, reloj, perfiles de equipo…
npm run build     # comprueba los tipos y genera dist/
npm run preview   # sirve dist/ tal como quedará publicado
```

Cada `push` a `main` pasa `npm test` y `npm run build` y publica `dist/` en GitHub Pages (`.github/workflows/pages.yml`).

Con `?fecha=2027-12-21` en la dirección se ve el sol real de ese día en Madrid; sin ella, la luz de estudio. En desarrollo, la consola tiene el objeto `cc` para inspeccionar la escena.

## Qué hay en cada carpeta

| Carpeta | Contenido |
| --- | --- |
| `src/` | El código de la web. `main.ts` arranca la escena y carga la tienda en segundo plano; `recorrido.ts` y `trayectoria.ts` llevan la cámara; `ui.ts` la interfaz; `logica.ts` las cuentas puras que comprueba `logica.test.ts`. |
| `src/mundo/` | Lo que se ve: el edificio y la calle, el interior de la tienda, la ropa colgada y su física, la luz y el fondo de estudio. |
| `src/shaders/` | Shaders GLSL propios: posproceso, reflejos, charcos. |
| `src/data/` | Las prendas que aparecen en la tienda (`products.json`). |
| `src/portada/` | La imagen de la maqueta que se ve mientras el 3D se prepara. |
| `public/modelos/` | Modelos GLB: la maqueta horneada (escritorio y móvil) y la ropa. |
| `blender/` | Guiones para hornear la maqueta y simular la ropa en Blender. Es opcional: ver `blender/LEEME.md`. |
| `versiones/v1/` | Una versión anterior del proyecto, guardada como referencia. |
| `.claude/`, `CLAUDE.md` | Configuración y reglas permanentes para el asistente de IA con el que se escribe el código (ver abajo). |

## Cómo se hizo

Lester Gutiérrez define el concepto, dirige el proyecto, prueba cada versión y decide qué se queda. El código se escribe con ayuda de IA (Claude Code). Por eso `CLAUDE.md` y la carpeta `.claude/` están a la vista: `CLAUDE.md` recoge las reglas de dirección que el asistente debe respetar siempre, como cómo se comporta la cámara o qué no se añade a la escena.
