# Analítica

Mide qué se visita y si se llega a la tienda oficial. Está separada del motor 3D: el resto del código solo llama a `registrar(evento, datos)` en [`src/analitica.ts`](../src/analitica.ts) y nunca espera por ella.

## Estado

- **No hay ningún identificador configurado.** Tal como se compila hoy, la web no carga Google Analytics, no envía nada y no pide permiso.
- Para activarla hace falta una propiedad GA4 propia y compilar con su identificador:

  ```
  VITE_GA4_ID=G-XXXXXXXXXX npm run build
  ```

  En GitHub Pages, como variable del repositorio que se pasa al paso de compilación. El identificador no es secreto, pero no va escrito en el código.
- Al activarla aparece un aviso con «No medir» y «Aceptar», con el mismo peso. **Nada se carga de Google hasta que se acepta**; con «No medir» se borra lo que estuviera en espera y no se vuelve a preguntar.
- Señales de Google y personalización de anuncios, desactivadas. No se envían nombres, correos ni texto escrito por el visitante.

## Eventos

| Evento | Cuándo | Datos |
|---|---|---|
| `experience_start` | La maqueta responde al visitante | `perfil`, `tactil` |
| `street_explored` | La cámara llega a la calle (40 % del recorrido). Una vez por visita | |
| `store_entered` | Se cruza la puerta hacia dentro | |
| `store_exited` | Se cruza hacia fuera | |
| `product_viewed` | Se abre la ficha de una prenda | `item_id` |
| `product_rotated` | Se gira más de 86° desde el frente. Una vez por ficha abierta | `item_id` |
| `product_zoomed` | Se amplía más de 1,3×. Una vez por ficha abierta | `item_id` |
| `product_cta_clicked` | Se pulsa «Ver en Cold Culture» | `item_id` |
| `official_store_redirect` | Tras pulsar, esta pestaña queda oculta en menos de 3 s: la tienda se ha abierto delante | `item_id` |
| `experience_completed` | Se llega al fondo de la tienda. Una vez por visita | |
| `performance_error` | Sin WebGL, gráfica retirada por el sistema o calidad en el escalón más bajo | `motivo` |

## Embudo

`experience_start` → `street_explored` → `store_entered` → `product_viewed` → `product_cta_clicked` → `official_store_redirect`

- Interés por prenda: `product_rotated` o `product_zoomed` entre `product_viewed`, por `item_id`.
- Intención: `product_cta_clicked` entre `product_viewed`.

## Lo que no dice

- **Una salida a la tienda oficial no es una compra.** La compra ocurre en otra web, a la que este proyecto no tiene acceso: no se puede medir ni afirmar una conversión en ventas.
- Las fichas abiertas desde un enlace compartido se saltan pasos del embudo.
- Solo cuenta quien acepta la medición, así que los totales quedan por debajo de las visitas reales.
- `official_store_redirect` es una deducción: abrir el enlace en una pestaña de fondo no lo dispara.

## Comprobar sin enviar nada

Cada evento se anuncia también en la página:

```js
addEventListener('cc:evento', (e) => console.log(e.detail));
```
