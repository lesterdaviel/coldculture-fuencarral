// Columna de pantallas del escaparate: agua azul que cae despacio. La primera fila mira a la calle; las otras quedan casi apagadas.
uniform float uTiempo;
varying vec2 vLocal;
varying vec2 vMural;

float azar(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
float ruido(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(azar(i), azar(i + vec2(1, 0)), f.x), mix(azar(i + vec2(0, 1)), azar(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * ruido(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return v;
}

void main() {
  vec2 p = vMural * vec2(16.0, 9.0) + vec2(0.0, uTiempo * 0.12);
  float vela = fbm(p + 1.6 * fbm(p * 0.7 - uTiempo * 0.05)), fila = floor(vMural.x * 4.0);
  vec3 c = mix(vec3(0.004, 0.03, 0.3), vec3(0.03, 0.36, 1.0), smoothstep(0.3, 0.62, vela));
  c = mix(c, vec3(0.42, 0.82, 1.0), 0.75 * smoothstep(0.6, 0.78, vela));
  c *= fila < 0.5 ? 1.0 : fila < 1.5 ? 0.2 : 0.05;
  vec2 b = smoothstep(vec2(0.0), vec2(0.015), vLocal) * smoothstep(vec2(0.0), vec2(0.015), 1.0 - vLocal);
  gl_FragColor = vec4(c * b.x * b.y, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
