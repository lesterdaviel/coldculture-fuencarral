# Auditoría técnica y línea base

Fecha: 1-1-2027. «Antes» es la versión publicada (`a40ba3b`, PR #29) o, en los recuentos de geometría, el commit `ca03de7`. «Después» es la rama `feat/v1` tras CC-09 a CC-11.

## Cómo se ha medido

- Ordenador: AMD Ryzen 5 5500, Radeon RX 6600, 16 GB, Windows 11, Chrome sin ventana a 1440×900.
- **«Móvil» es emulado**: 390×844, densidad 2, dedo y perfil de teléfono, sobre la misma gráfica de escritorio. Dice si la ruta móvil funciona y cuánto descarga, **no a cuántos fps irá un teléfono**.
- Repetible con `node herramientas/medir.mjs <dirección> [movil] [fria] [cpu=4] [red=rapida3g|4g] [foto=carpeta]`: una carga y dos pasadas completas del recorrido.
- El equipo compartía procesador con otros programas (22–51 % de uso). Las diferencias pequeñas de tiempo no significan nada; los recuentos de geometría y los tamaños son exactos.
- INP no se mide: exige visitas reales. Se da el bloqueo del hilo principal durante la carga.
- Panel en vivo: añadir `?debug` a la dirección (fps, tiempos, llamadas, triángulos, texturas, memoria, calidad y escala).

## Resultados, caché vacía

| | Objetivo | Escritorio antes | Escritorio después | Móvil emulado antes | Móvil emulado después |
|---|---|---|---|---|---|
| Pasada con todo cargado | 60 / 30–60 fps | 60,0 | 60,0 | 60,0 | 59,9 |
| p95 / p99 de esa pasada | | 19,3 / 20,8 ms | 19,1 / 20,6 ms | 19,1 / 20,4 ms | 19,3 / 21,7 ms |
| Primera pasada | | 58,6 fps, máx. 116 ms | 59,0 fps, máx. 136 ms | 59,1 fps, máx. 116 ms | 57,7 fps, máx. 121 ms |
| LCP | ≤ 2,5 s | 1,16 s | 0,73 s* | 1,87 s | 0,74–2,87 s* |
| CLS | ≤ 0,1 | 0 | 0 | 0 | 0 |
| Interactiva | | 4,0 s | 3,4 s* | 3,3 s | 4,0–5,1 s* |
| Definitiva | | 21,1 s | 14,9 s* | 18,0 s | 19,3–20,8 s* |
| Descarga total | | 20,8 MB | 21,4 MB | 10,5 MB | 11,1 MB |
| Memoria JS | sin crecer | 156 MB | 120 MB | 155 MB | 93 MB |
| Errores de consola | 0 | 0 | 0 | 0 | 0 |

\* «Después» se sirvió desde el propio equipo y «antes» desde GitHub Pages: **los tiempos de carga no son comparables entre columnas**. Los de móvil «después» son dos medidas con el equipo cargado al 51–66 %; la más lenta pasa el objetivo de LCP. Hay que repetirlos tras publicar.

El limitador es la sincronía vertical a 60 Hz en los dos casos: la mejora de CC-09 es margen para gráficas más lentas, no más fps en esta.

## Geometría por fotograma

Triángulos (llamadas) por pasada con la cámara en cada punto:

| Punto | Cámara antes | Cámara después | Reflejos antes | Reflejos después |
|---|---|---|---|---|
| Maqueta | 923 k (215) | 923 k (207) | — | — |
| Fachada | 878 k (264) | 834 k (245) | 785 k (203) | 662 k (173) |
| Tienda | 1,68 M (127) | 0,99 M (102) | 2,14 M (288) | 0,91 M (254) |
| Fondo | 800 k (64) | 580 k (46) | — | — |

Cada refresco de las sombras de los focos dibujaba unos 1,9 M de triángulos y pasa a unos 0,8–0,9 M.

## Arquitectura

- **Vite + TypeScript + Three.js 0.188 + GSAP.** Sin marco de interfaz. `main.ts` monta la escena, `recorrido.ts` y `trayectoria.ts` llevan la cámara, `logica.ts` guarda las cuentas sin gráficos (las que se prueban), `mundo/` construye la maqueta, la calle y la tienda.
- **Cámara:** un avance de 0 a 1 sobre una curva; órbita de la maqueta, calle guiada y mirada libre dentro. Ver `CLAUDE.md`.
- **Bucle:** un solo `setAnimationLoop`. Con la cámara parada suma 8–16 muestras y deja de dibujar lo que no cambia.
- **Imagen:** HDR con MSAA 4×, oclusión ambiental, acumulación, profundidad de campo, halo, ACES y enfoque adaptativo.
- **Luces y sombras:** sol con mapa propio que solo se recalcula al moverse; focos de la tienda; resto de la luz, horneada.
- **Recursos en vídeo con todo cargado:** unas 160 texturas, 255 geometrías y 178 programas.
- **Carga:** imagen de portada → exterior → ya se puede usar → tienda y ropa de fondo → modelo horneado del edificio. En móvil, el modelo ligero espera a la tienda.

| Fichero | Tamaño |
|---|---|
| `exterior.glb` / `exterior-movil.glb` | 17,9 / 7,5 MB (texturas KTX2 dentro). Solo se descarga uno |
| `prendas.glb` | 2,6 MB |
| `index.js` | 907 KB, 262 comprimido. Casi todo es Three.js |
| `store.js`, `horneado.js`, cargadores | 316 + 128 + 53 KB, diferidos |
| Descodificadores de Draco y Basis | Los pide el modelo; solo la variante que usa el navegador |

**Dependencias:** cuatro de ejecución (`three`, `gsap`, dos tipografías) y cuatro de desarrollo. No sobra ninguna.

## Ya resuelto antes de esta auditoría

Se ha verificado que funciona y no se repite: instancias y mezcla de geometría, KTX2 y Draco, niveles de detalle de la ropa, reflejos limitados por zona, resolución adaptativa por zona, acumulación en reposo (GFX-01, PR #25); perfiles de teléfono, carga por etapas y ahorro de datos (MOB-01, PR #26); cámara y gestos (NAV-01, PR #27 a #29).

## Cuellos de botella y qué se hizo

| Hallazgo | Medida | Cambio |
|---|---|---|
| Lotes grandes que se dibujan enteros fuera de cuadro: su esfera envolvente toca la vista aunque la caja no | 20–25 llamadas por pasada | `descarte.ts` prueba también la caja |
| Reflejos y sombras con la ropa a detalle completo | 2,1 M en el espejo, 1,9 M por refresco de sombra | Ropa ligera más allá de 2,5 m en ambos |
| Piedras de la peana dibujadas desde la tienda y en su reflejo | 72 k por pasada | Se ocultan pasada la puerta |
| Por debajo de 10 fps la calidad **no bajaba**: cada fotograma se descartaba como un tirón | Simulación de carga | Corregido, con prueba |
| Un teléfono limitado por el procesador no bajaba de peldaño | Simulación de carga | Corregido, con prueba |
| Primera visita: una tarea de 0,6–1,5 s al compilar sombreadores con la gráfica fría | Con caché, la peor es de 266 ms | Ocurre tras la imagen de portada. Queda como límite conocido |

## Calidad adaptativa

Escalera `basico → movil → alto → ultra` en ordenador y `basico → movil → premium` en teléfono. Cambia, por este orden, resolución de la escena, muestras acumuladas, sombras, distancia de detalle de la ropa, polvo y halo. Ni la composición ni los materiales ni las luces cambian. El visitante puede fijarla con «Calidad auto / alta / ligera».

Simulación con 30 ms de trabajo añadido por cada llamada de dibujo (más de 60 ms por fotograma):

| | Baja | Se recupera al cesar |
|---|---|---|
| Escritorio | `movil` a los 17 s, `basico` a los 32 s | `movil` 18 s, `alto` 25 s, `ultra` 51 s |
| Móvil emulado | `basico` a los 26 s | `movil` 16 s, `premium` 25 s |

Sin oscilaciones ni errores. Si un peldaño recuperado no se aguanta, el siguiente intento tarda el doble, hasta diez minutos.

## Pendiente

- **Cifras en un teléfono de verdad.** Solo hay una prueba a la vista (ver `qa-report.md`).
- Repetir la carga contra la web pública cuando se publique.
