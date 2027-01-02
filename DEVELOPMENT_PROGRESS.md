# Progreso · Camino a la versión 1.0

Registro de las fases de `ColdCulture-Prompts-07-21.pdf`. Rama de trabajo: `feat/v1`. Nada se sube, se publica ni se etiqueta sin el visto bueno de la persona responsable.

Las mediciones son de un ordenador (Ryzen 5 5500, Radeon RX 6600, 16 GB, Chrome sin ventana). «Móvil» quiere decir **emulado** en ese ordenador: pantalla, dedo y densidad de un teléfono, pero no su potencia. La única prueba en un teléfono físico es la del 1-1-2027: la persona responsable del proyecto probó la web publicada en su móvil y la encontró fluida. Es una valoración a la vista, sin cifras, en un solo teléfono (modelo sin anotar).

## Dudas y bloqueos abiertos

| Tema | Estado |
|---|---|
| «Tres tareas previas» que el protocolo no nombra | Identificadas por el historial: GFX-01 (#25), MOB-01 (#26) y NAV-01 (#27, #28 y #29). Publicadas; se verifican, no se repiten |
| Ficheros de PRODUCT-02 | No están en el repositorio, en Descargas ni en Notion. Se han usado las fichas públicas de la tienda oficial, consultadas el 1-1-2027 |
| Fotografías oficiales | No consta autorización para usarlas. No se guardan ni se muestran: los gráficos se han redibujado a mano como vectores y cada ficha enlaza a la oficial |
| Medidas de las prendas | La ficha no publica patrón. Contorno (59 cm), largo (65 cm) y manga son estimaciones sobre las fotos |
| Teléfonos, Safari y Firefox | Un móvil físico probado, modelo sin anotar. Falta el otro sistema (iOS o Android), Safari de escritorio y Firefox |

## 07.1 · TEXTILE-02 · Camiseta FLAG TEE WHITE

- **Hecho:** patrón nuevo (recto y ancho, hombro caído, manga que cae por su peso, cuello de canalé con grueso, bajo y costuras), simulado a tamaño real en Blender y exportado a GLB con tres niveles de detalle. Fuera el copo de nieve. Bandera en la espalda y bordado en el pecho, redibujados como vectores en `src/mundo/grafico.ts`. Segunda caída (`camisetaC`) para la FLAG TEE BLACK.
- **Iteraciones:** manga inflada (se quitó relleno), bajo enrollado (canto rígido), espalda en espejo, bordado cortado en un pliegue, canalé en zigzag y marcas en arco en el pecho. Todo corregido y vuelto a capturar.
- **Pruebas:** seis vistas antes y después con la misma cámara y hora: [captura](docs/capturas/07-camiseta-antes-despues.jpg). 33 de 33 pruebas.
- **Límite:** las texturas de la ropa se generan en el navegador, así que no hay ficheros que pasar a KTX2; la geometría va comprimida con Draco.

## 07 · TEXTILE-01 · Colección real

- **Hecho:** los seis productos con ficha son artículos de la tienda oficial, con precio, tallas y estado comprobados ese día. Se retiraron todos los inventados. Sudadera y plumífero con capucha rehechos con las proporciones de la ficha; gorra con sus ojales rojos y el rótulo en dos líneas; montones de ropa doblada con pliegues de tela y canto blando. [Captura de los seis](docs/capturas/07-prendas.jpg).
- **Ropa sin ficha:** la que llena barras y baldas es genérica y sin marca, con los colores de la foto de la tienda. No se presenta como producto.
- **Nitidez:** ya resuelta en GFX-01 (suma de 8 a 16 muestras con la cámara parada, MSAA, anisotropía, enfoque adaptativo, grano mínimo). Se verifica y no se repite.
- **Aproximaciones:** la segunda línea diminuta del bordado de las sudaderas no se reproduce (ilegible en la ficha) y la letra de la gorra es parecida, no la original.

## CC-08 · Auditoría técnica

- **Hecho:** [línea base](docs/performance-baseline.md) con método, equipo, resultados, recuentos por pasada, cuellos de botella y prioridades. Modo `?debug` y medidor repetible en `herramientas/medir.mjs`.
- **Control:** superado. 60 fps estables en escritorio antes de tocar nada; sin errores de consola.

## CC-09 · Optimización de dibujo

- **Hecho:** descarte por caja, ropa ligera en reflejos y sombras lejanas, piedras ocultas desde dentro. En la tienda, de 3,82 a 1,90 millones de triángulos por fotograma.
- **Pruebas:** siete vistas antes y después con la misma cámara y hora, sin diferencias apreciables. Navegación completa repetida en escritorio y móvil emulado.

## CC-10 · Carga progresiva

- **Verificado, no repetido:** MOB-01 ya carga por etapas, no duplica descargas (16 ficheros; el descompresor de geometría se pide dos veces, y la segunda es una consulta a la caché de 300 bytes) y deja usar la maqueta mientras llega la tienda.

## CC-11 · Calidad adaptativa

- **Hecho:** escalera en los dos sentidos con espera creciente, control «Calidad» y preferencia guardada. La simulación de carga sacó a la luz dos fallos reales: la calidad no bajaba por debajo de 10 fps ni en teléfonos limitados por el procesador. Corregidos y con prueba.
- **Control:** superado en ordenador y emulación. Fluida en un teléfono físico; no se comprobó qué calidad eligió.

## CC-12 a CC-14 · Arquitectura, iluminación, interior y producto

- **Verificado, no repetido:** la fachada, los arcos, la cerámica, los percheros, el expositor y los altavoces se reconstruyeron contra fotografías en las PR #7 a #21. Siete vistas comparadas antes y después de las optimizaciones: sin diferencias visibles. El entorno no se amplía (regla del proyecto).
- **Luz auditada** en 8 vistas y 5 horas (7, 13, 19, 21 y 1 h): zonas quemadas ≤ 0,1 %, negros cerrados ≤ 2,5 % (huecos de altavoz y ropa negra).
- **Corregido:** columnas y cerchas salían rosas porque la luz de la zona roja atravesaba el muro. Ahora son blancas, y conservan el rebote rojo real. [Antes y después](docs/capturas/13-columnas-antes-despues.jpg).
- **Control:** superado en ordenador. **Límite:** la capucha del puffer es aproximada vista por detrás.

## CC-15 a CC-17 · Catálogo real, experiencia de compra, navegación y accesibilidad

- **Hecho:** ficha con la prenda en 3D (girar 360°, ampliar, detalles), tallas, precio con fecha de consulta, enlace a la ficha oficial, compartir y siguiente prenda. Cada ficha tiene su dirección (`?prenda=`). [Fichas](docs/capturas/16-fichas.jpg).
- **Decisión:** no hay cesta ni compra. Es un proyecto no oficial: la compra se hace en la tienda oficial.
- **Probado:** botones atrás y adelante, enlace compartido, seis prendas en ordenador y tres en móvil emulado, teclado, foco, contraste, tamaños táctiles, movimiento reducido, y lista con enlaces si no hay WebGL.
- **Control:** superado en ordenador y emulación. Sin probar con un lector de pantalla real.

## CC-18 · Analítica

- **Hecho:** eventos propios y conexión con GA4 preparada, **apagada**: necesita un identificador (`VITE_GA4_ID`) y el permiso de cada visitante. Detalle en [docs/analitica.md](docs/analitica.md).
- **Probado** con identificador falso y Google bloqueado: antes de aceptar no se carga nada; «No medir» se recuerda.
- **Bloqueo:** falta el identificador real. Lo aporta la persona responsable.

## CC-19 · Descubrimiento dentro de la tienda

- **Hecho:** tres recorridos opcionales (Flag, french terry y verde) que llevan de una prenda a la siguiente. Sin puntos, premios ni avisos: no interrumpen a quien solo mira. Se definen en `src/data/recorridos.json`.
- **Probado:** empezar, avanzar y volver atrás, en ordenador y móvil emulado.

## CC-20 · Pruebas

- **Hecho:** [docs/qa-report.md](docs/qa-report.md).
- **Crítico encontrado y corregido:** si `prendas.glb` no llegaba, la página se quedaba congelada. Ahora la tienda abre con las perchas vacías.
- **Mejorado:** en teléfonos modestos el reflejo del suelo se rehace cada dos o tres fotogramas.
- **Control:** sin críticos abiertos en lo probado. Fluida en un teléfono físico. **Pendientes Safari de escritorio y Firefox.**

## CC-21 · Cierre

- **Hecho:** README, imagen para compartir, capturas de ordenador y móvil, aviso de proyecto no oficial, revisión de dependencias, licencias, enlaces, código sin uso y secretos.
- **Integrado con `main`:** el cambio `dde4a72` (porcentaje de carga, reintento, modo ligero y enlace al portfolio) llegó mientras se trabajaba en esta rama. Se conservan las dos partes; una prenda pedida durante la carga también espera en la portada.
- **v1.0.0 preparada, sin etiquetar:** versión y [notas](docs/notas-v1.0.0.md) listas. La etiqueta necesita autorización.

| Criterio de la versión 1.0 | Estado |
|---|---|
| Arquitectura fiel a Fuencarral | Cumplido contra las fotografías recibidas |
| Interior visualmente premium | Cumplido; juicio final de la persona responsable |
| Catálogo de productos reales | Cumplido: seis, con ficha oficial |
| Experiencia comercial funcional | Cumplido, con compra en la tienda oficial |
| Scrolling fluido | Cumplido en ordenador |
| Rendimiento validado en ordenador | Cumplido |
| Rendimiento validado en móviles físicos | Validado a la vista en un móvil; sin cifras ni segundo sistema |
| Carga progresiva funcional | Cumplido |
| Renderizado adaptativo | Cumplido en ordenador y emulación |
| Analítica preparada | Cumplido; falta el identificador |
| Sin errores críticos | Cumplido. El del cuelgue se publicó corregido en la PR #30 |
| GitHub Pages operativo | Operativo con esta versión, comprobado el 1-1-2027 |
| Recursos y licencias revisados | Cumplido; queda el uso de la marca (ver README) |
| Documentación profesional | Cumplido |

**Siguiente paso:** etiquetar v1.0.0 con autorización. Después, probar en el otro sistema móvil, Safari de escritorio y Firefox.

## INTERIOR-01 a 08 · En pausa desde el 2-1-2027

Rama local `feat/interior-movil`, sin subir. El código de las fases 01 a 07 está hecho y guardado; falta cerrar la 08.

- **Medido** (`docs/medidas/`, «base-v1» es la v1.0.0 y «nueva4» la versión nueva): aperturas, recorridos en móvil emulado y ordenador, y cinco minutos seguidos. También giros de pantalla, vuelta desde segundo plano y entradas repetidas: 257 mallas, 160 texturas y 88 MB en cada vuelta, sin errores.
- **Aperturas intercaladas, móvil ÷4, caché vacía, mediana de cinco:** LCP 1080 → 1096 ms; maqueta 5298 → 4985 ms.
- **Posible regresión, sin aclarar:** las mismas aperturas intercaladas a velocidad normal salen peor en la versión nueva: LCP 1424 → 2400 ms y maqueta 4571 → 8052 ms (mediana de cinco). Contradice la tanda ÷4 y puede ser carga ajena del equipo, pero hay que repetirla antes de dar la fase 02 por buena.
- **Sin medir:** la versión nueva en apaisado ÷4 (la prueba se cortó por tiempo) y cualquier cifra en un teléfono físico.
- **Siguiente paso:** repetir y aclarar esas aperturas, medir ese apaisado, repetir las fotos finales, montar `docs/capturas/interior-antes-despues.jpg` (ya enlazada en `docs/interior-baseline.md`), escribir `docs/interior-qa.md`, corregir aquí las líneas que dan la v1.0.0 por no etiquetada, añadir `interior.mjs` al README y pasar pruebas y build.
