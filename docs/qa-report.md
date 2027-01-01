# Informe de pruebas · CC-20

1 de enero de 2027, rama `feat/v1`. Ordenador: Ryzen 5 5500, Radeon RX 6600, 16 GB, Windows 11. Navegador sin ventana.

**Todas las cifras de «móvil» son emuladas**: pantalla, densidad y dedo de un teléfono sobre la gráfica de este ordenador. En un teléfono físico hay una sola prueba: la persona responsable del proyecto probó la web publicada en su móvil y la encontró fluida. Es una valoración a la vista, sin cifras, en un solo teléfono (modelo sin anotar).

## Navegadores

| Navegador | Resultado |
|---|---|
| Chrome, ordenador | Completo |
| Chrome, móvil emulado | Completo |
| Edge, ordenador | Navegación, fichas, enlaces e historial: correcto |
| Firefox | **Sin probar**: no está instalado |
| Móvil físico, modelo y navegador sin anotar | Fluida, a la vista |
| Safari de escritorio | **Sin probar**: no hay equipo |

## Rendimiento

Recorrido completo de 10 s, dos pasadas. Caché vacía y servidor local, salvo donde se indica.

| Perfil | LCP | CLS | FPS (1.ª → 2.ª) | p95 por fotograma | Memoria JS |
|---|---|---|---|---|---|
| Ordenador | 728 ms | 0 | 59,0 → 60,0 | 19,1 ms | 120 MB |
| Ordenador, última medida, con el equipo al 60 % por otros programas | 1016 ms | 0 | 57,0 → 58,5 | 20,9 ms | 127 MB |
| Móvil emulado, última medida, igual de cargado | 648 ms | 0 | 56,3 → 56,5 | 23,1 ms | 150 MB |
| Móvil emulado, procesador a la mitad, caché llena | 96 ms | 0 | 49,1 → 55,5 | 36,1 ms | 106 MB |
| Móvil emulado, procesador a un cuarto, caché llena | 176 ms | 0 | **16,9 → 17,4** | 130 ms | 102 MB |
| Lo mismo en calidad «ligera» | 144 ms | 0 | **21,0 → 22,8** | 84,7 ms | 122 MB |
| Móvil emulado, procesador a un cuarto y red 4G (antes del último ajuste) | 1984 ms | 0 | 17,2 → 12,2 | 115 ms | 110 MB |

La p95 es la peor de las dos pasadas. INP no se da: solo es fiable con visitas reales. Como referencia, con la caché vacía la carga incluye una tarea larga de hasta 1,8 s, durante la que la página no responde.

Sesión larga: 30 fichas abiertas, memoria de 18,6 a 18,8 MB tras limpiar; texturas, geometrías y programas constantes.

Lighthouse en la web publicada, móvil: accesibilidad 100, buenas prácticas 100, SEO 100.

Web publicada, caché vacía, con el equipo al 57 %: ordenador LCP 1208 ms y 58,4 → 59,9 FPS; móvil emulado LCP 1064 ms y 58,7 → 55,3 FPS. CLS 0 en los dos.

## Comprobaciones

| Prueba | Resultado |
|---|---|
| 360×640, 844×390, 768×1024, 1366×768, 1920×1080, 2560×1080 | Sin cortes ni solapes |
| Tres cámaras, rueda, gestos, cambio de hora | Según las reglas del proyecto |
| Atrás, adelante, enlace compartido, recorridos | Correcto |
| Teclado, foco, contraste, tamaños táctiles, movimiento reducido | Correcto |
| Girar el teléfono con una ficha abierta | La conserva |
| Pérdida del contexto gráfico | Se detecta y la página vuelve a arrancar |
| Página congelada en segundo plano y reanudada (simulado) | Sigue en el mismo sitio |
| Sin WebGL | Lista de prendas con enlaces |
| Sin los modelos 3D | La tienda abre, con perchas vacías |
| Entrar, o pedir una prenda, antes de que cargue la tienda | Espera en la portada con el porcentaje y entra al terminar |
| La tienda no carga | El botón lo dice; reintentar recarga y entra |
| Seis enlaces a la tienda oficial | Responden |
| Errores de consola | Ninguno |
| `npm test` | 36 de 36 |

## Incidencias

| Gravedad | Incidencia | Estado |
|---|---|---|
| Crítica | Si `prendas.glb` no llega, la página se congela | Corregida y publicada (PR #30) |
| Alta | La calidad adaptativa no bajaba en equipos lentos | Corregida, con prueba |
| Media | Un solo teléfono físico probado, sin cifras | Abierta; no bloquea la v1.0.0 |
| Media | Procesador a un cuarto: 17–23 FPS, lejos de los 30 | Abierta. El límite es el número de objetos que dibuja el procesador; el siguiente paso sería fusionar los fijos |
| Media | Al cerrar una ficha se perdía el foco del teclado | Corregida |
| Media | El aviso de medición tapaba «Entrar» | Corregida. En móvil cubre el logotipo hasta que se responde |
| Media | Safari y Firefox sin probar | Abierta |
| Baja | Columnas interiores rosadas | Corregida |
| Baja | Capucha del puffer aproximada por detrás | Abierta |
