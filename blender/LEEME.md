# Maqueta horneada en Blender (opcional)

La web funciona sin nada de esto: si no existe `public/modelos/exterior.glb`, usa la versión procedural.
Con el GLB, la maqueta muestra los mapas horneados; al acercarse a la fachada (28-40 % del recorrido) se funde encima el detalle procedural, más fino de cerca.

## Repetir el horneado

1. Arranca la web en desarrollo (`npm run dev`), ábrela y ejecuta en la consola del navegador:

   ```js
   await cc.exportar()
   ```

   Escribe en `blender/entrada/` la geometría y las texturas base.

2. Hornea (Blender 5.x; usa la GPU si la hay):

   ```powershell
   & "C:\Program Files\Blender Foundation\Blender 5.3\blender.exe" -b --factory-startup --python blender/hornear.py
   ```

   Prueba rápida, menos de un minuto: añade `-- --lado 1024 --salida 1024 --muestras 4`.

3. Pasa las texturas a KTX2 (unos dos minutos y medio; usa como mucho la mitad del procesador):

   ```powershell
   node blender/ktx2.mjs
   ```

   Sin este paso la web también funciona, con texturas WebP.

4. Versión para teléfonos (los mapas de relieve y rugosidad a la mitad; hay que repetirla cada vez que cambie `exterior.glb`):

   ```powershell
   node blender/aligerar.mjs
   ```

5. Recarga la web.

## Qué hace `hornear.py`

| Paso | Detalle |
|---|---|
| Importar | Lee `geometria.glb`. Forja, tubos, piedras, ventanas y el azulejo de las viviendas entran solo como testigos: dan sombra, rebote y luz |
| Materiales | Parte de las texturas de la web y añade cantos gastados (nodo Bevel), mugre en rincones (oclusión trazada), chorretones bajo vuelos, humedad de zócalo, musgo en tejas y charcos |
| Desplegar | Smart UV en cuatro atlas: `fachada`, `cubierta`, `firme` y `subsuelo`. Borra las caras que nadie ve |
| Hornear | Color, ORM y normal a 4096; luz nocturna a 2048. Los maestros quedan en `salida/` |
| Exportar | Reduce a 2048 (color, ORM, normal) y 1024 (noche), guarda los mapas reducidos en PNG sin pérdida, comprime la malla con Draco y falla si pasa de 150.000 triángulos |

Canales del ORM: R oclusión, G rugosidad, **B agua** (no metal). La web usa el azul para dar barniz solo a los charcos;
otro visor de glTF los verá metálicos.

El azulejo, sus cenefas y el friso no pasan por el atlas: la web repite su textura (`ceramica` y `cenefa` en `src/proceduralTextures.ts`),
que a cualquier distancia tiene más detalle. Cambiarlos no obliga a repetir el horneado; cambiar la piedra o el granito, sí.

`salida/exterior.blend` guarda la escena lista para retocar a mano.

## Texturas KTX2

`ktx2.mjs` usa el paquete de desarrollo `ktx2-encoder` y parte de los PNG de `salida/`, no del WebP, para no perder calidad dos veces.
El color va en ETC1S; normales, ORM y luz nocturna, en UASTC.

| | WebP | KTX2 |
|---|---|---|
| Fichero | 6,4 MB | 18,2 MB |
| Memoria de vídeo de los atlas | 236 MB | 59 MB |

Para volver a WebP, repite el paso 2 y sáltate el 3. Para probar sin tocar el modelo: `node blender/ktx2.mjs otra-ruta.glb`.

## Ropa

`prendas.py` es independiente de la fachada: corta patrones planos, los cose y los deja caer sobre una percha con la simulación de tela.
Sin argumentos especiales simula las prendas que nombres; `--exportar` reúne las ya simuladas en `public/modelos/prendas.glb`.

```
blender -b --factory-startup --python blender/prendas.py -- hoodie
blender -b --factory-startup --python blender/prendas.py -- --exportar
```

| Fase | Qué hace |
|---|---|
| Patrón | Piezas planas en metros (`superior`, `pantalon`), trianguladas y soldadas por sus costuras |
| Caída | Malla gruesa con peso real y autocolisión; después la fina hereda esa postura y se asienta |
| Remate | Grosor con canto redondo, costuras hundidas, pespuntes, bolsillos, canalé, cremallera, ojales y remaches. Las cámaras del plumífero se hinchan aquí, desde sus costuras |
| Exportar | Oclusión trazada en el color de vértice y tres mallas por prenda: `_0` completa (solo las que cuelgan sueltas), `_1` de percha y `_2` lejana; `_m` lleva el metal |

Color de vértice: R oclusión, G hilo, **A canalé**. Las camisetas, la sudadera con capucha y el plumífero siguen las proporciones que se ven en las fichas oficiales
(sin patrón publicado: son estimaciones); el resto son cortes genéricos sin marca. `camisetaC` es otra caída del mismo patrón, para que dos camisetas no cuelguen idénticas.
La ropa doblada (`doblar`) se modela plegando un tubo de tela: tan apretada, la simulación expulsa unas capas de otras.
Las simulaciones quedan en `salida/prendas/`, fuera del repositorio. `--sombra <prendas>` adelanta su oclusión para que exportar sea rápido.
