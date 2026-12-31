// Cada pantalla es una instancia; aCelda dice qué trozo del mural le toca.
attribute vec2 aCelda;
varying vec2 vLocal;
varying vec2 vMural;

void main() {
  vLocal = uv;
  vMural = (aCelda + uv) / 4.0;
  gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
}
