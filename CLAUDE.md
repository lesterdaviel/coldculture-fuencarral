# Cold Culture · Fuencarral 41

Reglas permanentes del proyecto. Valen para cualquier encargo futuro, aunque su texto no las mencione. Solo se cambian si la persona responsable del proyecto dice expresamente que quiere cambiar la regla.

## Cámara: tres comportamientos con relevo gradual

1. **Maqueta, cámara orbital** (`libertadOrbita` en `src/trayectoria.ts`). Arrastrar da la vuelta entera al edificio, que siempre es el centro; la inclinación va de 8° a 62°; hay inercia suave. Es la experiencia original del proyecto: no se quita ni se cambia por una cámara en primera persona.
2. **Calle, cámara cinematográfica.** Maqueta → fachada → escaparate → entrada → interior, por la trayectoria del scroll. Al acercarse desde cualquier orientación, el giro se recoge poco a poco y se llega de frente a la fachada. Aquí no se gira.
3. **Interior, mirar alrededor** (`libertadMirada`). Se abre poco a poco tras cruzar la puerta: 360° en horizontal y ±60° en vertical, desde el punto del recorrido en el que se está. Si una vista rompe la ilusión, se limita solo ese ángulo.

- Al retroceder se deshace el camino: la mirada vuelve al recorrido y la maqueta recupera la orientación que tenía y se puede girar otra vez.
- Rueda hacia arriba acerca; hacia abajo aleja. En móvil: fuera, un dedo en vertical se acerca o se aleja, en horizontal gira la maqueta, y separar dos dedos acerca; dentro, un dedo mira y dos avanzan.
- Sin WASD, joysticks, personajes ni desplazamiento libre.
- Mirar o girar nunca cambia el avance, y cambiar la hora no mueve la cámara.

`npm test` comprueba los tres tramos.

## Entorno

- **No se añaden edificios, casas de relleno, planos con fachadas ni más calle.** La maqueta es el edificio de Cold Culture sobre su peana y el fondo de estudio.
- Desde dentro, la calle se disuelve en la luz del fondo (`crearBruma` en `src/mundo/street.ts`): no se sustituye por geometría inventada.
