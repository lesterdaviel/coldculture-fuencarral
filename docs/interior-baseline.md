# Interior móvil · Medición inicial

INTERIOR-01, 2 de enero de 2027. Versión medida: la publicada, `v1.0.0` (`24e191f`), compilada para producción y servida desde el propio ordenador.

## Cómo se ha medido

- Ordenador: Ryzen 5 5500, Radeon RX 6600, 16 GB, Windows 11, Chrome sin ventana.
- **«Móvil» es emulado:** 390×844 y 844×390, densidad 2, dedo y perfil de teléfono, sobre la gráfica del ordenador. «÷4» añade un procesador cuatro veces más lento. Nada de esto equivale a un teléfono.
- Red: 10 Mbps y 80 ms, **simulados** por Chrome. No hay medidas con red móvil real.
- Mediana de tres aperturas; entre corchetes, la mejor. El ordenador estaba haciendo a la vez otro render, con entre el 20 y el 100 % del procesador ocupado: **las diferencias de menos de medio segundo no prueban nada**. La mejor apertura es la menos contaminada.

```
node herramientas/interior.mjs <carpeta|dirección> aperturas [movil] [apaisado] [cpu=4]
node herramientas/interior.mjs <carpeta|dirección> recorrido [movil] [cpu=4] [s=60]
node herramientas/interior.mjs <carpeta|dirección> gestos    [movil]
node herramientas/interior.mjs <carpeta|dirección> fotos     [movil] [hora=18.5,23] [en=carpeta]
```

## Qué bloquea la apertura

| Momento | Lo que espera |
|---|---|
| Primera imagen útil (título y acceso) | Solo HTML, CSS y la letra del título. No depende del 3D |
| Primer fotograma de la maqueta | Three.js, las texturas generadas y, sobre todo, **compilar los shaders** del exterior. Es casi todo procesador y controlador gráfico, no red |
| Primer gesto | El mismo fotograma: antes de él no había nada que girar y **el gesto se perdía**. Hacían falta entre tres y cuatro intentos |
| Tienda | Llega después, en segundo plano: shaders, `prendas.glb`, sombras y reflejos |

La primera vez que un navegador abre la página, el controlador compila desde cero y tarda entre 8 y 9 s. Después usa su propia caché en disco, aunque la del navegador esté vacía.

## Aperturas

Milisegundos. «Vista útil» coincide con el LCP. CLS 0 en todas.

| | Vista útil y LCP | Maqueta 3D | Primer gesto obedecido | Primera vuelta entera | Peor tarea | Descargado antes del gesto |
|---|---|---|---|---|---|---|
| Móvil vertical, caché vacía | 1972 [1196] | 4060 [3643] | 4576 [4172] | 6081 [5728] | 929 | 0,93 MB |
| Móvil vertical, caché llena | 948 [788] | 1293 [1232] | 1593 [1565] | 3165 [3103] | 244 | 0 |
| Móvil vertical ÷4, caché vacía | 900 [848] | 4589 [4213] | 5103 [4699] | 6650 [6537] | 2026 | 0,84 MB |
| Móvil vertical ÷4, caché llena | 1296 [900] | 2277 [1741] | 2828 [2050] | 4602 [3647] | 1137 | 0 |
| Móvil apaisado ÷4, caché vacía | 904 [860] | 4818 [4265] | 5305 [4794] | 6755 [6326] | 1997 | 0,70 MB |
| Móvil apaisado ÷4, caché llena | 884 [868] | 1752 [1709] | 2133 [2086] | 3874 [3732] | 775 | 0 |
| Ordenador, caché vacía | 1980 [1784] | 3745 [3430] | 4114 [3827] | 5247 [5210] | 890 | 0,77 MB |
| Ordenador, caché llena | 448 [332] | 859 [636] | 963 [897] | 2453 [2298] | 350 | 0 |

## Recorrido

Girar la maqueta, entrar, mirar los altavoces, avanzar al fondo y volver.

| | fps | Mediana | p95 | Peor | Pausas > 50 ms | Descarga total | Memoria JS |
|---|---|---|---|---|---|---|---|
| Móvil emulado | 57,3 | 16,7 ms | 17,0 ms | 133 ms | 11 | 10,9 MB | 88 MB |
| Móvil emulado ÷4 | 22,9 | 33,4 ms | 100,1 ms | 551 ms | 414 | 10,9 MB | 88 MB |
| Ordenador | 59,1 | 16,7 ms | 16,8 ms | 117 ms | 2 | 21,2 MB | 116 MB |

## Capturas de partida

Entrada, perchero, barra y balda a las 18:30, a la izquierda en [el antes y después](capturas/interior-antes-despues.jpg).

## Lo que falta

- Teléfono físico: ninguna cifra. La única prueba real es a la vista, del 1-1-2027, sin modelo anotado.
- Red móvil real, iOS, Safari y Firefox.
- Consumo de la gráfica y temperatura: Chrome no los da.
