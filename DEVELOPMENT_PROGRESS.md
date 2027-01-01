# Progreso · Camino a la versión 1.0

Registro de las fases de `ColdCulture-Prompts-07-21.pdf`. Rama de trabajo: `feat/v1`. Nada se sube, se publica ni se etiqueta sin el visto bueno de la persona responsable.

Las mediciones son de un ordenador (Ryzen 5 5500, Radeon RX 6600, 16 GB, Chrome sin ventana). «Móvil» quiere decir **emulado** en ese ordenador: pantalla, dedo y densidad de un teléfono, pero no su potencia. **Ninguna prueba se ha hecho en un teléfono físico.**

## Dudas y bloqueos abiertos

| Tema | Estado |
|---|---|
| «Tres tareas previas» que el protocolo no nombra | Identificadas por el historial: GFX-01 (#25), MOB-01 (#26) y NAV-01 (#27, #28 y #29). Publicadas; se verifican, no se repiten |
| Ficheros de PRODUCT-02 | No están en el repositorio, en Descargas ni en Notion. Se han usado las fichas públicas de la tienda oficial, consultadas el 1-1-2027 |
| Fotografías oficiales | No consta autorización para usarlas. No se guardan ni se muestran: los gráficos se han redibujado a mano como vectores y cada ficha enlaza a la oficial |
| Medidas de las prendas | La ficha no publica patrón. Contorno (59 cm), largo (65 cm) y manga son estimaciones sobre las fotos |
| Teléfonos, Safari e iOS | No hay dispositivo físico disponible. Pendiente |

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

- **Verificado, no repetido:** MOB-01 ya carga por etapas, no duplica descargas (16 ficheros, ninguno dos veces) y deja usar la maqueta mientras llega la tienda.

## CC-11 · Calidad adaptativa

- **Hecho:** escalera en los dos sentidos con espera creciente, control «Calidad» y preferencia guardada. La simulación de carga sacó a la luz dos fallos reales: la calidad no bajaba por debajo de 10 fps ni en teléfonos limitados por el procesador. Corregidos y con prueba.
- **Control:** superado en ordenador y emulación. **Pendiente en teléfono físico.**
