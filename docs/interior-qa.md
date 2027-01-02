# Interior móvil · Informe final

INTERIOR-08, 2 de enero de 2027. «Antes» es la versión publicada, `v1.0.0` (`24e191f`). «Después» es la rama `feat/interior-movil`. Las condiciones y los comandos están en la [medición inicial](interior-baseline.md); las salidas completas, en [medidas/](medidas/).

**Todas las cifras de «móvil» son emuladas en un ordenador.** En un teléfono físico hay una sola prueba, a la vista: el 2-1-2027 la persona responsable del proyecto abrió la web publicada en un iPhone y la encontró fluida. Modelo exacto y navegador sin anotar, y sin cifras. El ordenador trabajaba a la vez en otro render y su carga cambiaba de una prueba a otra, así que solo cuentan las diferencias grandes o las que se repiten.

## Resumen de objetivos

| Objetivo | Resultado |
|---|---|
| Vista útil ≤ 1,5 s, caché vacía | **Irregular.** Entre 0,8 y 2,4 s según la carga del equipo. Igual que antes en móvil |
| LCP ≤ 2,5 s | **Cumplido** en las medianas |
| Maqueta interactiva ≤ 3 s, caché vacía | **Por debajo.** 4,5–5,5 s en móvil y ordenador, 5–6,8 s con el procesador ÷4, y 8–9 s la primera vez que un navegador la abre |
| Maqueta interactiva ≤ 3 s, caché llena | **Cumplido**: 0,6–2,0 s |
| El primer gesto no se pierde | **Cumplido**: el que se hace antes de que llegue el 3D se recoge y se aplica |
| Respuesta al gesto ≈ 100 ms | **Cumplido en ordenador. En móvil emulado, 112–130 ms**, que incluyen lo que tarda el dedo en superar el umbral de arrastre |
| 60 fps | **Casi** en ordenador y móvil emulado: 57–59 de media con mediana de 16,7 ms. **Por debajo** con el procesador ÷4: 33 |
| Cinco minutos sin degradarse | **Cumplido** en emulación |
| Fluidez en un teléfono | **Fluida a la vista** en un iPhone. Sin cifras. Android, sin probar |
| Calentamiento en un teléfono | **Sin medir** |

## Recorrido: antes y después

| | fps | Mediana | p95 | Peor | Pausas > 50 ms | Memoria JS | Descarga |
|---|---|---|---|---|---|---|---|
| Móvil emulado, antes | 57,3 | 16,7 | 17,0 | 133 ms | 11 | 88 MB | 10,9 MB |
| Móvil emulado, después | 57,2 | 16,7 | 17,1 | 100 ms | 24 | 88 MB | 10,8 MB |
| Móvil ÷4, antes | 22,9 | 33,4 | 100,1 | 551 ms | 414 | 88 MB | 10,9 MB |
| Móvil ÷4, después | **32,8** | 33,3 | **66,7** | **234 ms** | **161** | 88 MB | 10,8 MB |
| Ordenador, antes | 59,1 | 16,7 | 16,8 | 117 ms | 2 | 116 MB | 21,2 MB |
| Ordenador, después | 59,0 | 16,7 | 16,8 | 117 ms | 4 | 116 MB | 21,1 MB |

- **No es exactamente la misma prueba.** En los dos recorridos de móvil «antes» el plumífero no llegó a abrirse, y en los de «después» sí. Parte de las pausas de más salen de abrir la ficha.
- A velocidad normal no hay mejora medible: ya iba al ritmo de la pantalla. La mejora aparece cuando el procesador es lento.

### Cinco minutos seguidos, móvil emulado

318 s, cinco vueltas, cuatro fichas: 57,2 fps, mediana 16,7 ms, p95 17,0 ms, 83 pausas, 89 MB al terminar. Por quintos: 59,0 · 55,8 · 55,2 · **59,9** · 56,2 fps. No empeora con el tiempo: el cuarto quinto es el mejor, sin una sola pausa. Las bajadas no siguen un orden; al terminar, el otro render ocupaba el 70 % del procesador, y es la causa más probable, sin demostrar.

## Aperturas con caché vacía

Las comparaciones fiables son las intercaladas, antes y después por turnos. Medianas en milisegundos.

| Tanda intercalada | LCP antes → después | Maqueta antes → después |
|---|---|---|
| Móvil vertical, 3 parejas, 2-1 a mediodía | 1496 → 1244 | 4941 → 4479 |
| Móvil vertical ÷4, 5 parejas | 1080 → 1096 | 5298 → 4985 |
| Móvil apaisado ÷4, 3 parejas | 980 → 1160 | 6247 → 6815 |
| Móvil vertical, 5 parejas, de madrugada | 1424 → 2400 | 4571 → 8052 |

La tanda de madrugada hizo pensar en una regresión. Repetida a mediodía con la carga anotada en cada apertura (58–93 %), no se reproduce. **La conclusión es que el tiempo de apertura es, como mucho, algo mejor; no se ha ganado un salto.**

Lo que sí cambia de forma clara:

| Mediana de tres aperturas | Antes | Después |
|---|---|---|
| Descargado antes del primer gesto, ordenador | 0,77 MB | 0,44 MB |
| Descargado antes del primer gesto, móvil ÷4 | 0,84 MB | 0,64 MB |
| Peor tarea al abrir, ordenador | 890 ms | 489 ms |
| Peor tarea al abrir, móvil ÷4 | 2026 ms | 1589 ms |
| Primer gesto con caché llena, móvil | 1593 ms | 969 ms |
| Primer gesto con caché llena, móvil ÷4 | 2828 ms | 1991 ms |
| Primer gesto con caché llena, ordenador | 963 ms | 565 ms |

**Por qué no se llega a 3 s:** de los 4,5 s, unos 2,5 son el controlador gráfico compilando los shaders del exterior. Ya se compila cada material una sola vez (85 programas en vez de 91). Bajar de ahí exige materiales más sencillos en la maqueta, y eso cambia su aspecto.

## Qué se ha cambiado

| Fase | Cambio |
|---|---|
| 02 | Los gestos anteriores al 3D se recogen. El cielo se filtra después de compilar. Cada material del exterior se compila una vez |
| 03 | Perchas con el gancho en su sitio y giro más natural de la ropa |
| 04 | Plumífero de nailon mate, sin brillo de plástico, con los canales más suaves |
| 05 | Gorras con visera y botón, prendas dobladas con pliegues, cinturón con hebilla |
| 06 | Sombra de contacto bajo cada pieza de las baldas, en un solo dibujo. Comprobado a las 10, 18:30 y 23 h: sin halos ni doble oscurecido |
| 07 | La marca de selección no tapa la prenda y la etiqueta no se queda encima de la ficha |
| 08 | Los espejos se dibujan antes que la escena: los materiales compartidos dejan de recalcularse en cada fotograma (de unos 740 a 135 ms de procesador al entrar). El indicador de avance ya está pintado al empezar y no para la imagen 130 ms |

`prendas.glb` pasa de 2.562.000 a 2.543.936 bytes, con las mismas 35 mallas.

## Comprobaciones

| Prueba | Resultado |
|---|---|
| Cinco arrastres y cinco toques, móvil emulado | Correcto: 112–130 ms hasta mover la vista; ficha en 1,1–1,2 s, cuando la prenda termina de acercarse |
| Lo mismo con ratón y teclado, ordenador | Correcto: 21–63 ms hasta mover la vista; ficha en 1,1 s; Intro abre, Escape cierra y el foco vuelve a la prenda |
| Aperturas no deseadas, gestos perdidos, cambios de avance | Ninguno |
| Abrir y cerrar el plumífero cinco veces | Sin descargas nuevas |
| Girar la pantalla cuatro veces | Encaja y conserva el punto del recorrido |
| Volver desde segundo plano | Sigue en el mismo punto y se reanuda |
| Entrar y salir repetidas veces | 257 mallas, 160 texturas y 88 MB en cada vuelta: nada se duplica |
| `npm test` y `npm run build` | 36 de 36; correcto |
| Errores de consola | Ninguno |

## Capturas

Izquierda, antes; derecha, después. El giro de la vista en las baldas se hace con un arrastre y varía unos grados.

- [Ordenador, 18:30](capturas/interior-antes-despues.jpg): entrada, perchero, barra y balda.
- [Móvil emulado, 18:30 y 23:00](capturas/interior-movil-antes-despues.jpg): perchero y balda.

## Pendiente

- **Teléfono físico:** apertura, primer gesto, p95, pausas y calentamiento. Con `?debug` en la dirección se ven las cifras en pantalla; hace falta anotar modelo y navegador. En iPhone ya hay una prueba a la vista; en Android, ninguna.
- **Safari y Firefox.**
- **Red móvil real:** todas las cifras usan una red simulada.
- **Entrada con procesador lento:** entre la fachada y la puerta quedan de 250 a 450 dibujos por fotograma, 23 fps con ÷4. Es el siguiente sitio donde ganar.
- **Dos pausas breves** la primera vez que se cruza la puerta (avance 0,64–0,66), de la interfaz y no del 3D. No se ha aislado la causa.
