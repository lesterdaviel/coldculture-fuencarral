// Mural LED: retrato abstracto en blanco y negro que se alterna con un paisaje.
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
  for (int i = 0; i < 5; i++) { v += a * ruido(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return v;
}
float mancha(vec2 p, vec2 c, vec2 r) { p = (p - c) / r; return exp(-dot(p, p)); }

float retrato(vec2 p) {
  p.x += 0.03 * sin(uTiempo * 0.35);
  float fondo = 0.42 + 0.2 * p.y + 0.12 * fbm(p * 2.0);
  // Cráneo como esferoide con luz lateral dura
  vec2 q = (p - vec2(0.0, 0.02)) / vec2(0.66 - 0.13 * smoothstep(0.1, -0.9, p.y), 0.95);
  float r2 = dot(q, q);
  vec3 n = vec3(q, sqrt(max(0.0, 1.0 - r2)));
  float luz = max(0.0, dot(n, normalize(vec3(0.75, 0.32, 0.55))));
  float piel = 0.09 + 0.85 * luz + 0.05 * (fbm(p * 14.0) - 0.5);
  vec2 s = vec2(abs(p.x), p.y);
  piel -= 0.5 * mancha(s, vec2(0.27, 0.13), vec2(0.17, 0.085));                 // cuencas
  piel -= 0.75 * mancha(s, vec2(0.29, 0.265 - 0.16 * abs(s.x - 0.27)), vec2(0.17, 0.032)); // cejas
  piel += 0.24 * mancha(p, vec2(0.05, -0.04), vec2(0.045, 0.22));               // tabique
  piel -= 0.34 * mancha(p, vec2(-0.09, -0.08), vec2(0.06, 0.2));
  piel -= 0.45 * mancha(s, vec2(0.06, -0.255), vec2(0.045, 0.022));             // aletas
  piel -= 0.42 * mancha(p, vec2(0.0, -0.455), vec2(0.2, 0.045));                // boca
  piel -= 0.45 * mancha(p, vec2(0.0, -0.45), vec2(0.21, 0.012));
  piel += 0.15 * mancha(p, vec2(0.03, -0.52), vec2(0.12, 0.03));
  piel -= 0.2 * mancha(p, vec2(0.0, -0.61), vec2(0.13, 0.035));
  // Ojos, con parpadeo
  vec2 e = (s - vec2(0.27, 0.12));
  float abre = 0.055 * (1.0 - smoothstep(0.985, 1.0, sin(uTiempo * 0.9)));
  float parpado = smoothstep(0.0, 0.014, abre * (1.0 - pow(e.x / 0.125, 2.0)) - abs(e.y));
  vec2 iris = p - vec2(sign(p.x) * 0.27 + 0.018 * sin(uTiempo * 0.23), 0.122);
  float ojo = 0.72 - 0.62 * smoothstep(0.058, 0.046, length(iris)) + 0.8 * smoothstep(0.014, 0.006, length(iris - vec2(0.016, 0.018)));
  piel = mix(piel, ojo * (0.45 + 0.6 * luz), parpado);
  // Pelo rizado con contorno irregular
  float borde = 0.52 + 0.1 * fbm(p * 7.0) - 0.42 * p.x * p.x;
  float pelo = smoothstep(borde - 0.03, borde + 0.03, p.y);
  piel = mix(piel, 0.03 + 0.22 * pow(fbm(p * vec2(20.0, 16.0)), 2.0) * (0.4 + luz), pelo);
  float cabeza = smoothstep(1.03, 0.98, r2 - 0.14 * pelo * fbm(p * 9.0));
  float hombros = smoothstep(0.02, -0.02, p.y + 0.86 + 0.35 * p.x * p.x - 0.15 * smoothstep(0.4, 0.2, abs(p.x)));
  return mix(mix(fondo, 0.05 + 0.1 * fbm(p * 8.0), hombros), piel, cabeza);
}

vec3 paisaje(vec2 p) {
  float h = p.y * 0.5 + 0.5;
  vec3 c = mix(vec3(0.75, 0.83, 0.86), vec3(0.2, 0.42, 0.55), h);
  c = mix(c, vec3(0.95), 0.6 * smoothstep(0.45, 0.8, fbm(p * vec2(1.6, 3.4) + vec2(uTiempo * 0.03, 0.0))));
  for (float i = 0.0; i < 4.0; i++) {
    float cima = 0.1 - i * 0.27 + 0.55 * (fbm(vec2(p.x * (1.2 + i * 0.5) + i * 9.0, i)) - 0.5);
    c = mix(c, mix(vec3(0.55, 0.65, 0.7), vec3(0.03, 0.04, 0.05), (i + 1.0) / 4.0), smoothstep(0.015, -0.015, p.y - cima));
  }
  return c;
}

void main() {
  vec2 p = vMural * 2.0 - 1.0;
  // Cambio de plano que recorre el muro pantalla a pantalla
  float turno = floor(vMural.x * 4.0) * 0.12 + floor(vMural.y * 4.0) * 0.07;
  float ciclo = mod(uTiempo + 1.0 - turno, 22.0);
  float m = smoothstep(14.0, 14.15, ciclo) * (1.0 - smoothstep(21.0, 21.15, ciclo));
  vec3 c = mix(vec3(smoothstep(0.04, 0.9, retrato(p * vec2(0.92, 1.0)))), paisaje(p), m);
  c *= 0.93 + 0.07 * sin(vLocal.y * 380.0);
  c += (azar(floor(vLocal * 160.0) + fract(uTiempo) * 17.0) - 0.5) * 0.12 * (0.06 + c);
  // Matriz de LED: se aprecia de cerca y se funde al alejarse
  vec2 led = abs(fract(vLocal * 80.0) - 0.5);
  float cerca = 1.0 - smoothstep(0.15, 0.5, fwidth(vLocal.x) * 80.0);
  c *= 1.0 - 0.55 * cerca * smoothstep(0.32, 0.5, max(led.x, led.y));
  vec2 b = smoothstep(vec2(0.0), vec2(0.02), vLocal) * smoothstep(vec2(0.0), vec2(0.02), 1.0 - vLocal);
  gl_FragColor = vec4(max(c, 0.0) * b.x * b.y * 1.7, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
