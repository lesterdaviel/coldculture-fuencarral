# Cold Culture · Fuencarral 41

Una maqueta 3D del edificio de la calle Fuencarral 41, en Madrid, en la que se puede entrar: se gira por fuera, se cruza la puerta haciendo scroll y se miran las prendas de cerca.

**[Ver la web](https://lesterdaviel.github.io/coldculture-fuencarral/)** · [Ficha en el portfolio](https://lesterdaviel.github.io/lstr-lab-portfolio/es/work/cold-culture/)

> **Concepto independiente, no encargado por la marca.** Es un proyecto personal de portfolio, de LSTR LAB. No hay relación comercial con Cold Culture: los nombres, la ropa y los enlaces a su web se usan solo para ilustrar el concepto, y son de sus titulares. Aquí no se vende nada.

![Maqueta, fachada y tienda en ordenador](docs/capturas/21-escritorio.jpg)
![Maqueta, fachada y tienda en móvil emulado](docs/capturas/21-movil.jpg)

## Objetivo

Comprobar si visitar una tienda en el navegador puede parecerse a visitarla de verdad, sin instalar nada y sin sacrificar la fluidez.

## Cómo se recorre

| Tramo | Ordenador | Móvil |
|---|---|---|
| Maqueta | Arrastrar gira el edificio; la rueda hacia arriba acerca | Un dedo gira o acerca; separar dos dedos acerca |
| Calle | Recorrido guiado hasta la puerta | Igual |
| Tienda | Arrastrar mira alrededor | Un dedo mira, dos avanzan |

El reloj inferior cambia la hora y, con ella, la luz. También se puede usar con teclado, con movimiento reducido y, si no hay WebGL, como lista de prendas.

## Experiencia comercial

Seis prendas reales con precio (fechado el día de la consulta), tallas, detalles y enlace oficial. Se giran 360° y se amplían. Hay recorridos por tema y cada ficha tiene una dirección que se puede compartir.

## Tecnologías

TypeScript, Three.js, GSAP, GLSL y Vite. Modelos hechos con Blender. Sin servidor: es una web estática en GitHub Pages.

## Arquitectura

| Ruta | Qué hay |
|---|---|
| `src/main.ts` | Arranque, carga por etapas y bucle de dibujo |
| `src/recorrido.ts`, `src/trayectoria.ts` | Las tres cámaras y el avance |
| `src/logica.ts` | Cálculos sin 3D, con sus pruebas: calidad, horas, cámara |
| `src/mundo/` | Edificio, calle, tienda, prendas y física de la tela |
| `src/materials.ts`, `src/shaders/` | Materiales y sombreadores |
| `src/postprocessing.ts` | Acabado de la imagen |
| `src/data/` | Productos y recorridos |
| `src/analitica.ts` | Medición, apagada por defecto |
| `blender/` | Guiones que generan los modelos ([guía](blender/LEEME.md)) |
| `versiones/v1/` | Primera versión, como archivo; no se publica |

## Técnicas gráficas

Materiales PBR con tejido, pliegues y costuras; luz solar según la hora; oclusión ambiental; imagen que se afina al parar la cámara; reflejos planos en suelo y espejo; profundidad de campo; y prendas que se mueven al tocarlas.

## Optimización

- La maqueta se puede usar mientras la tienda llega por detrás. Si se pide antes de tiempo, el botón dice cuánto falta; si falla, permite reintentar.
- Geometría comprimida, varios niveles de detalle y un modelo más ligero para móvil: 21 MB en ordenador, 11 MB en móvil.
- La tienda pasó de 3,82 a 1,90 millones de triángulos por fotograma sin cambio visible.
- La calidad baja y sube sola según el equipo, y se puede fijar a mano.

## Resultados medidos

En un ordenador con Radeon RX 6600 y Chrome: 57–60 FPS en todo el recorrido, LCP entre 0,7 y 1,0 s y CLS 0, sirviendo desde el mismo equipo. En móvil **emulado**, 56–60 FPS. Método y cifras: [pruebas](docs/qa-report.md) y [línea base](docs/performance-baseline.md).

## Limitaciones conocidas

- Probada en un solo teléfono físico, a la vista y sin medir FPS. **Firefox y Safari de escritorio, sin probar.**
- Con el procesador reducido a un cuarto, como en un móvil de gama baja, va a 17–23 FPS.
- Las medidas de las prendas se estimaron a partir de fotos, y la capucha del puffer es aproximada por detrás.
- Precios y tallas son una copia con fecha: manda la tienda oficial.

## Analítica

Apagada. Para activarla hace falta un identificador de GA4, y aun así no se carga nada hasta que cada visitante acepta. [Detalle](docs/analitica.md).

## Desarrollo

Hace falta Node 24, el mismo que usa la publicación.

```bash
npm ci            # dependencias exactas del package-lock.json
npm run dev       # servidor local
npm test          # pruebas
npm run build     # comprueba los tipos y genera dist/
npm run preview   # sirve dist/ tal como quedará publicado
```

Con `?fecha=2027-12-21` en la dirección se ve el sol real de ese día en Madrid; sin ella, la luz de estudio. En desarrollo, la consola tiene el objeto `cc` para inspeccionar la escena.

Con `?debug` en la dirección aparece el panel de rendimiento. `node herramientas/medir.mjs <url> [movil] [fria] [cpu=4]` repite las mediciones, y `node herramientas/interior.mjs <url> aperturas|recorrido|gestos|fotos [movil] [cpu=4]`, las del interior ([informe](docs/interior-qa.md)).

Cada `push` a `main` pasa las pruebas, compila y publica `dist/` en GitHub Pages (`.github/workflows/pages.yml`).

## Cómo se hizo

Lester Gutiérrez define el concepto, dirige el proyecto, prueba cada versión y decide qué se queda. El código se escribe con ayuda de IA (Claude Code). Por eso `CLAUDE.md` y la carpeta `.claude/` están a la vista: `CLAUDE.md` recoge las reglas de dirección que el asistente debe respetar siempre, como cómo se comporta la cámara o qué no se añade a la escena.

## Licencias

| Recurso | Licencia |
|---|---|
| Three.js, Vite, ktx2-encoder | MIT |
| TypeScript | Apache 2.0 |
| GSAP | [Licencia estándar sin coste](https://gsap.com/standard-license), propia de GSAP |
| Inter y Anton | SIL OFL 1.1 |
| Modelos, texturas y sombreadores | Hechos para este proyecto |
| Logotipos y estampados | Redibujados a mano; la marca y los diseños son de sus titulares |

No se incluyen fotografías oficiales. El código no lleva licencia de reutilización. El uso público de la marca necesitaría permiso de Cold Culture.
