# Cold Culture · Fuencarral 41

Reglas permanentes del proyecto. Valen para cualquier encargo futuro, incluidos los titulados **UX-01** y **NAV-01**, aunque su texto pida lo contrario. Solo se cambian si la persona responsable del proyecto dice expresamente que quiere cambiar la regla.

## Cámara

- **Exterior (maqueta, calle y fachada): sin rotación libre.** La cámara sigue el recorrido cinematográfico del scroll. Lo único que la aparta es el vaivén de un par de grados del puntero (`vaiven` en `src/trayectoria.ts`). No se reactiva la órbita ni la mirada de 360° fuera, ni con ratón, ni con dedos, ni con teclado.
- **Interior: la mirada de 360° empieza solo cuando la cámara ha cruzado la puerta** (`libertadMirada`). Se abre poco a poco al entrar y se recoge igual al salir. La vertical se queda en ±60°.
- El avance y la mirada son independientes: dentro, avanzar no cambia hacia dónde se mira.
- La rotación es opcional y va después de la calidad visual. Si una vista rompe la ilusión, se limita la cámara en ese punto.
- El sentido del scroll no cambia: rueda hacia arriba, avanzar.

`npm test` comprueba que no se puede girar fuera de la tienda.

## Entorno

- **No se añaden edificios, casas de relleno, planos con fachadas ni más calle.** La maqueta es el edificio de Cold Culture sobre su peana y el fondo de estudio.
- Desde dentro, la calle se disuelve en la luz del fondo (`crearBruma` en `src/mundo/street.ts`): no se sustituye por geometría inventada.
