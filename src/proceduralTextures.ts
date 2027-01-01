// Texturas PBR 100 % procedurales, horneadas en la GPU.
// Cada superficie es una función GLSL que da color, altura (en METROS), rugosidad, metal y oclusión.
// De la altura salen el mapa de normales (Sobel) y la oclusión de cavidad, así que todos los mapas casan.
import * as THREE from 'three';
import { LOGO, TRAZOS } from './data/logotipo';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Ruido repetible: `per` es el periodo entero, para que la textura case en los bordes. */
const RUIDO = /* glsl */ `
  float h21(vec2 p) { vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
  vec2 h22(vec2 p) { return vec2(h21(p), h21(p + 71.7)); }
  vec3 h23(vec2 p) { return vec3(h21(p), h21(p + 71.7), h21(p + 143.1)); }
  // El medio de margen es por la GPU: mod(110., 110.) puede dar 110 en vez de 0, y la textura no cerraría
  vec2 vuelta(vec2 i, vec2 per) { return floor(mod(i + 0.5, per)); }
  float vn(vec2 p, vec2 per) {
    vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 a = vuelta(i, per), b = vuelta(i + 1.0, per);
    return mix(mix(h21(a), h21(vec2(b.x, a.y)), f.x), mix(h21(vec2(a.x, b.y)), h21(b), f.x), f.y);
  }
  float fbm(vec2 uv, vec2 per, int oct) {
    float v = 0.0, a = 0.5, s = 0.0;
    for (int i = 0; i < oct; i++) { v += a * vn(uv * per, per); s += a; per *= 2.0; a *= 0.5; }
    return v / s;
  }
  // Worley: x = F1, y = F2, z = identidad de la celda
  vec3 worley(vec2 uv, vec2 per) {
    vec2 p = uv * per, i = floor(p), f = fract(p); vec3 r = vec3(8.0, 8.0, 0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y), c = vuelta(i + g, per); vec2 o = g + h22(c) - f; float d = dot(o, o);
      if (d < r.x) r = vec3(d, r.x, h21(c + 5.0)); else if (d < r.y) r.y = d;
    }
    return vec3(sqrt(r.xy), r.z);
  }
  vec3 S(float r, float g, float b) { return pow(vec3(r, g, b) / 255.0, vec3(2.2)); }
  // Aparejo de piezas: devuelve la distancia (m) a la junta e informa de la pieza
  float aparejo(vec2 uv, vec2 n, vec2 metros, float traba, out vec2 id, out vec2 f) {
    vec2 p = uv * n; float fila = floor(p.y); p.x += traba * mod(fila, 2.0);
    id = vec2(mod(floor(p.x), n.x), fila); f = fract(p);
    vec2 t = metros / n, d = min(f, 1.0 - f) * t;
    return min(d.x, d.y);
  }
`;

interface Receta { metros: [number, number]; lado?: number; glsl: string }

const GRANITO = /* glsl */ `
    float macro = fbm(uv, vec2(5.0), 6), fino = fbm(uv, vec2(60.0), 4), nube = fbm(uv + 0.23, vec2(17.0), 4);
    d += (fbm(uv, vec2(40.0), 3) - 0.5) * 0.007;                       // aristas mordidas
    float junta = smoothstep(0.002, 0.009, d), filo = junta * smoothstep(0.03, 0.009, d);
    // Cada celda es un cristal: feldespato claro, cuarzo gris o mica negra
    vec3 w = worley(uv, vec2(520.0, 455.0)), w2 = worley(uv, vec2(46.0)); float veta = w.z + (nube - 0.5) * 0.5;
    float mica = step(0.86, veta), cuarzo = step(0.42, veta) - mica;
    float poro = smoothstep(0.3, 0.05, worley(uv + 0.4, vec2(150.0)).x) * step(0.55, h21(floor(uv * 150.0)));
    float desconchon = smoothstep(0.24, 0.1, w2.x) * step(0.93, w2.z);
    h = junta * 0.009 + (h21(id) - 0.5) * 0.0016 + macro * 0.003 + fino * 0.0009 + w.z * 0.0004 - poro * 0.0009 - desconchon * 0.002;
    col = mix(S(138., 135., 130.), S(172., 168., 160.), macro * 0.55 + h21(id + 3.0) * 0.45);
    col *= mix(1.08, 0.86, cuarzo); col = mix(col, S(62., 60., 61.), mica * 0.45);
    col *= (0.9 + 0.2 * nube) * (1.0 - 0.25 * poro - 0.16 * desconchon); col = mix(col, S(190., 186., 178.), filo * 0.22 * fino * 2.0);
    col = mix(S(86., 81., 74.) * (0.8 + 0.4 * fino), col, junta);
    ru = mix(0.95, 0.6 + 0.24 * fino + 0.12 * poro, junta) - mica * 0.2 - cuarzo * 0.06;`;

/** Cuerpo de cada superficie. Variables de salida: col, h, ru, me, ao. `uv` va de 0 a 1 y `M` son los metros. */
const RECETAS = {
  granito: { metros: [2.4, 2.1], glsl: 'vec2 id, f; float d = aparejo(uv, vec2(2.0, 3.0), M, 0.5, id, f);' + GRANITO },
  // El mismo granito sin juntas pintadas, para los sillares que ya son piezas sueltas
  sillar: { metros: [2.4, 2.1], lado: 2048, glsl: 'vec2 id = vec2(0.0); float d = 1.0;' + GRANITO + /* glsl */ `
    col = mix(vec3(dot(col, vec3(0.3333))), col, 0.4) * 0.92;                 // gris de verdad y más sal y pimienta
    col = mix(col, S(44., 44., 47.), mica * 0.5); col = mix(col, S(206., 206., 203.), step(veta, 0.16) * 0.5);` },
  azulejo: { metros: [1.2, 0.6], lado: 512, glsl: /* glsl */ `
    vec2 id, f; float d = aparejo(uv, vec2(8.0), M, 0.5, id, f), l = smoothstep(0.0012, 0.003, d), mugre = fbm(uv, vec2(6.0), 5);
    h = l * 0.003 * smoothstep(0.0, 0.012, d); col = mix(S(120., 114., 104.), mix(S(232., 230., 222.), S(206., 200., 186.), h21(id) * 0.5 + smoothstep(0.5, 0.8, mugre)), l);
    ru = mix(0.9, 0.12 + 0.25 * mugre, l);`,
  },
  ladrillo: { metros: [2.08, 1.76], glsl: /* glsl */ `
    vec2 id, f; float d = aparejo(uv, vec2(8.0, 22.0), M, 0.5, id, f);
    d += (fbm(uv, vec2(46.0), 3) - 0.5) * 0.009; vec3 r = h23(id);
    vec3 mord = worley(uv, vec2(30.0)); d -= 0.012 * smoothstep(0.35, 0.1, mord.x) * step(0.8, mord.z);
    float l = smoothstep(0.003, 0.0085, d), fino = fbm(uv, vec2(70.0), 4), macro = fbm(uv, vec2(4.0), 5);
    float poro = smoothstep(0.3, 0.08, worley(uv, vec2(120.0)).x);
    h = l * (0.0085 + (r.x - 0.5) * 0.004) + fino * 0.002 - poro * l * 0.0016 + (1.0 - l) * fino * 0.002;
    col = mix(S(158., 104., 76.), S(196., 152., 116.), r.x); col = mix(col, S(122., 74., 58.), step(0.86, r.y) * 0.75);
    col = mix(col, S(206., 186., 158.), step(mod(floor(id.y / 2.0) + id.x, 4.0), 0.5) * 0.55);
    col *= 0.72 + 0.5 * fino; col *= 1.0 - 0.35 * poro;
    vec3 mortero = S(176., 164., 146.) * (0.65 + 0.5 * fino); col = mix(mortero, col, l);
    col = mix(col, S(222., 214., 200.), smoothstep(0.62, 0.85, macro) * 0.3);  // eflorescencias
    ru = mix(0.97, 0.78 + 0.16 * fino, l);`,
  },
  /**
   * Azulejo de las viviendas: piezas de 20 cm. Dos forman un octógono alargado con tres rombos, y cada hilada se traba
   * media pieza. El paño lleva 8 × 8 para que el tono y los defectos de cada una no se repitan enseguida.
   */
  ceramica: { metros: [1.6, 1.6], lado: 2048, glsl: /* glsl */ `
    vec2 p = uv * 8.0, id = floor(p), f = p - id; vec3 r = h23(id), r2 = h23(id + 31.0);
    float fino = fbm(uv, vec2(110.0), 3), nube = fbm(uv, vec2(24.0), 4);
    vec2 e = min(f, 1.0 - f) * 0.2; float d = min(e.x, e.y) + (fbm(uv, vec2(90.0), 2) - 0.5) * 0.0011;
    float l = smoothstep(0.0009, 0.0021, d);
    // El dibujo va estarcido a mano: en cada pieza cae unas décimas fuera de sitio
    vec2 q = vec2(mod(p.x + id.y, 2.0) - 1.0, f.y - 0.5) * 0.2 + (r.xy - 0.5) * 0.0013, a = abs(q);
    float t = -max(max(a.x - 0.2, a.y - 0.1), (a.x + a.y - 0.262) * 0.7071);
    vec3 marfil = S(229., 220., 201.), ocre = S(199., 170., 129.), barro = S(152., 104., 84.), oliva = S(112., 117., 95.), azul = S(118., 128., 139.), linea = S(78., 72., 70.);
    #define AA(x) smoothstep(-0.0005, 0.0005, x)
    #define TRAZO(x, g) (1.0 - smoothstep(g - 0.0005, g + 0.0005, abs(x)))
    col = mix(marfil, ocre, AA(t - 0.0175));
    col = mix(col, mix(ocre, barro, 0.35), AA(t - 0.0175) * AA(0.0225 - t));
    col = mix(col, linea, max(TRAZO(t - 0.0068, 0.0011), TRAZO(t - 0.0168, 0.0010)));
    // Rombos anidados: barro en los extremos, oliva en el centro, que cae justo sobre la junta
    float lado = step(0.0565, a.x), dx = abs(a.x - 0.113 * lado), k = dx / 0.0565 + a.y / 0.064, m = 0.03;
    float dentro = AA(t - 0.0185);
    // Hojas gris azulado en los huecos que dejan los rombos
    vec2 g = vec2(abs(a.x - 0.0565), a.y - 0.059); float hoja = AA(0.0125 - g.x * 1.15 - abs(g.y) * 0.9);
    vec2 g2 = vec2(a.x - 0.166, a.y - 0.036); hoja = max(hoja, AA(0.0085 - length(g2 * vec2(1.0, 0.7))));
    col = mix(col, azul, hoja * dentro); col = mix(col, marfil, AA(0.0036 - g.x - abs(g.y)) * dentro);
    col = mix(col, linea, smoothstep(1.06 + m, 1.06, k) * dentro); col = mix(col, marfil, smoothstep(1.0, 1.0 - m, k));
    col = mix(col, linea, smoothstep(0.76, 0.76 - m, k)); col = mix(col, mix(oliva, barro, lado), smoothstep(0.7, 0.7 - m, k));
    col = mix(col, marfil, smoothstep(0.42, 0.42 - m, k)); col = mix(col, mix(barro, azul, lado), smoothstep(0.27, 0.27 - m, k));
    // Tacos oscuros en los encuentros de tres octógonos
    vec2 c = vec2(min(a.x, 0.2 - a.x), 0.1 - a.y); float taco = c.x + c.y;
    col = mix(col, marfil, AA(0.0245 - taco)); col = mix(col, mix(oliva, S(52., 58., 56.), 0.6), AA(0.0165 - taco));
    // Vidriado: aguas dentro de la pieza, tono propio de cada una y craquelado que solo se ve de cerca
    float agua = vn(uv * vec2(64.0, 96.0) + r.z * 7.0, vec2(4096.0)); vec3 cr = worley(uv + 0.17, vec2(170.0));
    float craq = smoothstep(0.05, 0.0, cr.y - cr.x) * step(0.55, r2.x) * smoothstep(0.45, 0.65, nube);
    col *= 0.93 + 0.1 * r.x + 0.06 * agua; col *= mix(vec3(1.0), vec3(1.03, 0.99, 0.92), r.y * 0.8); col *= 1.0 - 0.13 * craq;
    // Canto mellado: salta el vidriado y asoma el bizcocho
    vec3 s = worley(uv, vec2(58.0)); float mella = smoothstep(0.012, 0.004, d + s.x * 0.016) * step(0.8, s.z);
    col = mix(col, S(186., 150., 122.) * (0.8 + 0.4 * fino), mella);
    col = mix(S(168., 158., 141.) * (0.7 + 0.5 * fino) * (0.85 + 0.3 * nube), col, l);
    float canto = 1.0 - exp(-max(d - 0.0009, 0.0) / 0.0016);
    h = l * canto * 0.0017 + (r.z - 0.5) * 0.0005 + dot(f - 0.5, r2.yz - 0.5) * 0.0016 + agua * 0.00022 - mella * 0.0009 + (1.0 - l) * fino * 0.0004;
    ru = mix(0.93, 0.36 + 0.1 * r2.y + 0.16 * nube * fino + 0.06 * craq, l); ru = mix(ru, 0.88, mella);`,
  },
  /**
   * Tiras cerámicas, en columnas de una misma textura: cenefa de los huecos (0-24 cm: cadeneta de barro, roleo y listel azul)
   * y friso de la cornisa (32-72 cm: panel de estrella y panel de roseta). Entre columnas hay margen para los mipmaps.
   */
  cenefa: { metros: [0.84, 0.84], glsl: /* glsl */ `
    float x = uv.x * 0.84, s = uv.y * 0.84, fino = fbm(uv, vec2(70.0), 3), nube = fbm(uv, vec2(12.0), 4), d = 1.0;
    vec3 marfil = S(229., 220., 201.), ocre = S(204., 160., 102.), barro = S(148., 88., 68.), oliva = S(119., 126., 101.), azul = S(155., 163., 172.), tinta = S(84., 100., 128.), linea = S(72., 68., 68.);
    #define AA(x) smoothstep(-0.0006, 0.0006, x)
    #define TRAZO(x, g) (1.0 - smoothstep(g - 0.0006, g + 0.0006, abs(x)))
    if (x > 0.28 && x < 0.76) {
      float y = clamp(x - 0.32, 0.0, 0.4) - 0.2, pz = floor(s / 0.42 + 0.5), u = s - pz * 0.42, roseta = mod(pz, 2.0); vec2 a = abs(vec2(u, y));
      float marco = min(0.21 - a.x, 0.158 - a.y);
      col = mix(ocre, mix(marfil, ocre, 0.4), AA(marco - 0.014) * (1.0 - roseta * 0.75));
      col = mix(col, barro, max(TRAZO(marco - 0.014, 0.0022), TRAZO(marco - 0.022, 0.0012)));
      float estrella = sqrt(a.x) + sqrt(a.y); // cuatro puntas, de lados cóncavos
      float est = (1.0 - roseta) * smoothstep(0.372, 0.366, estrella);
      col = mix(col, barro, est); col = mix(col, ocre, (1.0 - roseta) * smoothstep(0.236, 0.23, estrella));
      col = mix(col, marfil, (1.0 - roseta) * AA(0.007 - length(a)));
      vec2 q = a - vec2(0.155, 0.103); col = mix(col, mix(barro, oliva, 0.4), AA(0.021 - abs(q.x) - abs(q.y))); col = mix(col, marfil, AA(0.008 - abs(q.x) - abs(q.y)));
      // Ovas y dardos en los dos bordes
      vec2 o = vec2(mod(s, 0.042) - 0.021, a.y - 0.181); float borde = AA(a.y - 0.162);
      col = mix(col, mix(ocre, barro, 0.35), borde); float ova = AA(0.0155 - length(o * vec2(1.15, 1.0))); col = mix(col, mix(marfil, ocre, 0.35), ova * borde);
      h = est * 0.0012 + ova * borde * 0.005 + AA(marco - 0.014) * -0.0012; d = min(min(0.21 - a.x, a.x + 1.0), abs(a.y - 0.16));
    } else {
      float y = x > 0.5 ? 0.0 : min(x, 0.24);
      if (y < 0.0485) {
        vec2 q = abs(vec2(y - 0.022, mod(s, 0.042) - 0.021)); float k = q.x / 0.017 + q.y / 0.021;
        col = mix(barro, marfil, smoothstep(1.0, 0.94, k)); col = mix(col, linea, smoothstep(0.62, 0.56, k)); col = mix(col, ocre, smoothstep(0.5, 0.44, k));
      } else if (y < 0.1615) {
        float c = y - 0.105, w = s / 0.21 * 6.28318; col = mix(marfil, oliva, 0.16);
        col = mix(col, oliva, TRAZO(c - 0.026 * sin(w), 0.0034));
        for (int i = 0; i < 4; i++) { // roleo: una hoja por cuarto de onda, a uno y otro lado del tallo
          float g = float(i) * 0.0525 + 0.026, z = i % 2 == 0 ? 1.0 : -1.0; vec2 q = vec2(c + z * 0.021, mod(s - g + 0.105, 0.21) - 0.105);
          q = mat2(0.8, 0.6, -0.6, 0.8) * q; float n = length(q * vec2(1.9, 1.0)); col = mix(col, mix(oliva, S(150., 158., 118.), float(i % 2)), AA(0.021 - n)); col = mix(col, marfil, AA(0.0016 - abs(q.x)) * AA(0.013 - n));
        }
        vec2 q = vec2(c, mod(s, 0.21) - 0.105); float an = atan(q.y, q.x), ro = length(q);
        col = mix(col, tinta, AA(0.026 * (0.72 + 0.28 * cos(an * 6.0)) - ro)); col = mix(col, ocre, AA(0.0065 - ro));
      } else {
        col = azul; vec2 q = vec2(min(abs(y - 0.169), abs(y - 0.233)), abs(mod(s, 0.105) - 0.0525)); col = mix(col, S(66., 74., 76.), AA(0.0105 - q.x - q.y));
      }
      col = mix(col, marfil, max(TRAZO(y - 0.0485, 0.0045), TRAZO(y - 0.1615, 0.0045))); col = mix(col, linea, max(TRAZO(abs(y - 0.0485) - 0.0045, 0.0008), TRAZO(abs(y - 0.1615) - 0.0045, 0.0008)));
      d = min(min(abs(y - 0.0485), abs(y - 0.1615)), min(mod(s, 0.21), 0.21 - mod(s, 0.21)));
    }
    float pieza = h21(vec2(floor(s / 0.21), floor(x / 0.12))), l = smoothstep(0.0009, 0.0021, d);
    col *= 0.92 + 0.1 * pieza + 0.08 * nube; col = mix(S(168., 158., 141.) * (0.7 + 0.5 * fino), col, l);
    h += l * (1.0 - exp(-max(d - 0.0009, 0.0) / 0.0016)) * 0.0016 + nube * 0.0004; ru = mix(0.93, 0.38 + 0.1 * pieza + 0.14 * fino, l);`,
  },
  /** Piedra de balcones, recercados y molduras: caliza de grano fino, con cantos comidos y algún hueco. */
  caliza: { metros: [1.6, 1.6], glsl: /* glsl */ `
    float macro = fbm(uv, vec2(4.0), 6), medio = fbm(uv + 0.31, vec2(15.0), 5), fino = fbm(uv, vec2(130.0), 3), lecho = fbm(uv + 0.6, vec2(3.0, 34.0), 4);
    vec3 g = worley(uv, vec2(330.0)), v = worley(uv, vec2(130.0)), c = worley(uv + 0.2, vec2(26.0));
    float poro = smoothstep(0.32, 0.08, v.x) * step(0.72, v.z), hueco = smoothstep(0.2, 0.05, c.x) * step(0.9, c.z), comido = smoothstep(0.56, 0.74, medio);
    h = macro * 0.003 + fino * 0.0009 + g.z * 0.00025 - poro * 0.0008 - hueco * 0.0022 - comido * 0.0011 - lecho * 0.0008;
    col = mix(S(160., 155., 144.), S(201., 196., 184.), macro * 0.55 + lecho * 0.45);
    col *= 0.93 + 0.12 * g.z; col = mix(col, S(120., 112., 100.), step(0.93, g.z) * 0.35); col = mix(col, S(232., 227., 214.), step(g.z, 0.06) * 0.5);
    col *= 1.0 - 0.22 * poro - 0.3 * hueco - 0.09 * comido; ru = 0.76 + 0.16 * fino + 0.06 * comido;`,
  },
  revoco: { metros: [8.5, 8.5], lado: 2048, glsl: /* glsl */ `
    float macro = fbm(uv, vec2(6.0), 7), fino = fbm(uv, vec2(140.0), 4), medio = fbm(uv + 0.37, vec2(22.0), 5);
    vec2 id, f; float d = aparejo(uv, vec2(34.0, 106.0), M, 0.5, id, f) + (fbm(uv, vec2(180.0), 2) - 0.5) * 0.008;
    float l = smoothstep(0.003, 0.009, d); vec3 r = h23(id);
    float borde = macro * 0.72 + medio * 0.28, roto = smoothstep(0.645, 0.655, borde);
    float grieta = smoothstep(0.018, 0.0, abs(fbm(uv + 0.11, vec2(10.0), 6) - 0.5)) * smoothstep(0.42, 0.6, borde);
    float hl = 0.006 * l + fino * 0.002, hp = 0.022 + medio * 0.006 + fino * 0.0016 - grieta * 0.004;
    h = mix(hp, hl, roto);
    vec3 cl = mix(S(150., 96., 72.), S(178., 128., 98.), r.x) * (0.7 + 0.5 * fino); cl = mix(S(158., 146., 128.), cl, l);
    vec3 cp = mix(S(196., 178., 148.), S(224., 208., 180.), medio); cp *= 0.86 + 0.2 * fino;
    cp = mix(cp, S(140., 124., 104.), smoothstep(0.45, 0.75, fbm(uv + 0.6, vec2(12.0, 4.0), 5)) * 0.35);
    cp *= 1.0 - 0.55 * grieta; col = mix(cp, cl, roto);
    col = mix(col, S(236., 226., 206.), smoothstep(0.012, 0.0, abs(borde - 0.643)) * 0.5);
    ru = mix(0.9 + 0.08 * fino, 0.94, roto);`,
  },
  cal: { metros: [2, 2], glsl: /* glsl */ `
    float macro = fbm(uv, vec2(4.0), 6), fino = fbm(uv, vec2(90.0), 4);
    float poro = smoothstep(0.25, 0.06, worley(uv, vec2(70.0)).x) * step(0.6, worley(uv, vec2(70.0)).z);
    h = macro * 0.004 + fino * 0.0016 - poro * 0.002;
    col = mix(S(196., 184., 164.), S(226., 217., 200.), macro) * (0.88 + 0.16 * fino) * (1.0 - poro * 0.3); ru = 0.8 + 0.16 * fino;`,
  },
  /** Hierro forjado con capas de pintura: solo es metal donde la raya la ha levantado, y el óxido nace en sus bordes. */
  forja: { metros: [0.5, 0.5], lado: 512, glsl: /* glsl */ `
    float macro = fbm(uv, vec2(5.0), 6), fino = fbm(uv, vec2(50.0), 4), brocha = fbm(uv, vec2(60.0, 5.0), 3); vec3 golpe = worley(uv, vec2(16.0));
    float raya = smoothstep(0.84, 0.95, vn(uv * vec2(14.0, 380.0), vec2(14.0, 380.0))) * smoothstep(0.5, 0.72, fbm(uv + 0.2, vec2(7.0), 3));
    float salto = macro + 0.2 * (fino - 0.5), oxido = smoothstep(0.655, 0.7, salto), burbuja = smoothstep(0.6, 0.655, salto) - oxido;
    h = golpe.x * 0.0006 + brocha * 0.00012 + burbuja * 0.00022 - oxido * 0.0003 + oxido * fino * 0.0005 - raya * 0.0001;
    col = mix(S(33., 35., 39.), S(48., 50., 54.), brocha * 0.6 + fino * 0.4); col = mix(col, S(128., 125., 121.), raya * 0.7);
    col = mix(col, mix(S(84., 48., 30.), S(124., 76., 46.), fino), oxido * 0.7);
    me = raya * 0.85 * (1.0 - oxido); ru = mix(0.4 + 0.2 * fino + 0.08 * brocha, 0.9, oxido) - raya * 0.08;`,
  },
  losas: { metros: [3, 2.5], glsl: /* glsl */ `
    vec2 id, f; float d = aparejo(uv, vec2(4.0, 5.0), M, 0.5, id, f); d += (fbm(uv, vec2(50.0), 3) - 0.5) * 0.007;
    float l = smoothstep(0.002, 0.011, d), macro = fbm(uv, vec2(6.0), 6), fino = fbm(uv, vec2(110.0), 3);
    float poro = smoothstep(0.3, 0.08, worley(uv, vec2(170.0)).x);
    h = l * (0.008 + (h21(id) - 0.5) * 0.004) + fino * 0.0009 - poro * 0.0009 * l;
    col = mix(S(98., 96., 92.), S(142., 138., 132.), h21(id + 2.0) * 0.65 + macro * 0.35);
    col = mix(col, S(48., 47., 47.), smoothstep(0.76, 0.9, vn(uv * 380.0, vec2(380.0))) * 0.6); col *= 0.84 + 0.25 * fino;
    vec3 chicle = worley(uv + 0.3, vec2(7.0)); col = mix(col, S(52., 50., 48.), smoothstep(0.075, 0.06, chicle.x) * step(0.72, chicle.z) * 0.7);
    col = mix(S(38., 36., 33.), col, l); ru = mix(0.95, 0.56 + 0.3 * fino, l);`,
  },
  adoquin: { metros: [1.8, 1.65], glsl: /* glsl */ `
    vec2 id, f; vec2 t = uv + (vec2(fbm(uv, vec2(7.0), 3), fbm(uv + 0.5, vec2(7.0), 3)) - 0.5) * 0.012;
    float d = aparejo(t, vec2(10.0, 15.0), M, 0.5, id, f); float l = smoothstep(0.004, 0.02, d);
    float fino = fbm(uv, vec2(90.0), 4), macro = fbm(uv, vec2(5.0), 5); vec3 r = h23(id);
    float domo = 1.0 - pow(length((f - 0.5) * vec2(1.7, 1.55)), 3.0);
    h = l * (0.012 + domo * 0.009 + (r.x - 0.5) * 0.007) + fino * 0.0025;
    col = mix(S(58., 57., 58.), S(98., 95., 92.), r.y) * (0.72 + 0.5 * fino); col = mix(col, S(104., 82., 72.), step(0.9, r.z) * 0.35);
    vec3 tierra = mix(S(34., 31., 28.), S(58., 52., 44.), macro); col = mix(tierra, col, l);
    ru = mix(0.95, 0.42 + 0.35 * fino, l);`,
  },
  arcilla: { metros: [0.9, 0.9], lado: 512, glsl: /* glsl */ `
    float macro = fbm(uv, vec2(4.0), 6), fino = fbm(uv, vec2(60.0), 4), veta = fbm(uv, vec2(26.0, 3.0), 4);
    float liquen = smoothstep(0.6, 0.72, fbm(uv + 0.4, vec2(9.0), 5));
    h = fino * 0.0018 + veta * 0.0012 + liquen * 0.0012;
    col = mix(S(142., 78., 52.), S(204., 136., 96.), macro * 0.6 + veta * 0.5) * (0.78 + 0.35 * fino);
    col = mix(col, S(152., 146., 116.), liquen * 0.55); ru = 0.82 + 0.15 * fino;`,
  },
  hormigon: { metros: [2.4, 1.3], glsl: /* glsl */ `
    vec2 m = uv * M, dj = min(uv, 1.0 - uv) * M; float junta = smoothstep(0.0015, 0.007, min(dj.x, dj.y));
    float macro = fbm(uv, vec2(3.0, 2.0), 7), fino = fbm(uv, vec2(120.0, 66.0), 4);
    vec3 b = worley(uv, vec2(84.0, 46.0)); float poro = smoothstep(0.24, 0.12, b.x) * step(0.72, b.z);
    vec2 q = abs(abs(uv - 0.5) - vec2(0.38, 0.31)) * M; float r = length(q);
    float hueco = smoothstep(0.019, 0.016, r), aro = smoothstep(0.034, 0.031, r) - hueco;
    // Chorretones bajo los huecos de encofrado
    float bajo = smoothstep(0.035, 0.0, q.x) * smoothstep(0.5, 0.0, fract(0.81 - uv.y));
    float churro = fbm(uv, vec2(34.0, 2.0), 4) * smoothstep(0.35, 0.65, fbm(uv + 0.2, vec2(5.0, 1.0), 3));
    float tabla = vn(uv * vec2(3.0, 210.0), vec2(3.0, 210.0));
    h = 0.006 + macro * 0.003 + fino * 0.0006 + tabla * 0.0003 - (1.0 - junta) * 0.005 - poro * 0.003 - hueco * 0.018 - aro * 0.0014;
    col = mix(S(112., 110., 106.), S(168., 165., 159.), macro) * (0.9 + 0.16 * fino);
    col *= 1.0 - churro * 0.3 - bajo * 0.16 * vn(uv * vec2(160.0, 9.0), vec2(160.0, 9.0));
    col *= 1.0 - poro * 0.5 - hueco * 0.82 - aro * 0.1; col *= mix(0.5, 1.0, junta);
    ru = 0.7 + 0.2 * fino + 0.1 * poro - churro * 0.12;`,
  },
  /** Hormigón visto del interior: vetas verticales del encofrado, poro fino y una junta discreta cada 1,25 m. */
  encofrado: { metros: [1.25, 1.95], glsl: /* glsl */ `
    float junta = smoothstep(0.0008, 0.0035, min(uv.x, 1.0 - uv.x) * M.x);
    float macro = fbm(uv, vec2(3.0, 2.0), 5), veta = fbm(uv + 0.02 * fbm(uv, vec2(4.0), 2), vec2(26.0, 3.0), 5), fina = fbm(uv, vec2(210.0, 24.0), 3), grano = fbm(uv, vec2(170.0, 265.0), 3);
    vec3 b = worley(uv, vec2(64.0, 100.0)); float poro = smoothstep(0.16, 0.06, b.x) * step(0.94, b.z), nube = fbm(uv + 0.37, vec2(9.0, 12.0), 5);
    h = 0.004 + macro * 0.0016 + veta * 0.0004 + nube * 0.0005 + fina * 0.00012 + grano * 0.00025 - (1.0 - junta) * 0.0022 - poro * 0.0014;
    col = mix(S(112., 111., 108.), S(160., 159., 155.), 0.26 * veta + 0.3 * macro + 0.3 * nube + 0.14 * fina) * (0.9 + 0.18 * grano);
    col *= (1.0 - poro * 0.35) * mix(0.68, 1.0, junta);
    ru = 0.46 + 0.22 * fina + 0.14 * macro + 0.08 * poro;`,
  },
  microcemento: { metros: [3, 3], glsl: /* glsl */ `
    vec2 w = vec2(fbm(uv, vec2(4.0), 4), fbm(uv + 0.31, vec2(4.0), 4)) - 0.5;
    float llana = fbm(uv + w * 0.22, vec2(5.0, 14.0), 6), macro = fbm(uv, vec2(3.0), 5), fino = fbm(uv, vec2(130.0), 3);
    // La pasada de la llana deja arcos finos y el árido asoma en motas: de pie, es lo que distingue el suelo de una pared pintada
    float arco = fbm(uv + w * 0.5, vec2(26.0, 90.0), 3); vec3 g = worley(uv, vec2(150.0)); float arido = smoothstep(0.34, 0.16, g.x) * step(0.8, g.z);
    h = llana * 0.0011 + fino * 0.00025 + arco * 0.0002; col = mix(S(186., 183., 176.), S(222., 219., 212.), llana * 0.6 + macro * 0.3 + 0.15 * arco);
    col *= (0.93 + 0.14 * fino) * (1.0 - arido * 0.16);
    ru = 0.2 + 0.26 * llana + 0.1 * fino + 0.14 * arco;`,
  },
  /** Autonivelante: solo aporta ondulación de décimas de milímetro y huellas en la rugosidad. */
  resina: { metros: [4, 4], glsl: /* glsl */ `
    float onda = fbm(uv, vec2(5.0), 4), piel = fbm(uv, vec2(90.0), 2), huella = smoothstep(0.52, 0.75, fbm(uv + 0.2, vec2(11.0), 5));
    vec3 mota = worley(uv, vec2(38.0)); float grano = smoothstep(0.06, 0.02, mota.x) * step(0.88, mota.z);
    h = onda * 0.0032 + piel * 0.00003 + grano * 0.0004; col = vec3(1.0) * (0.96 + 0.04 * onda); ru = 0.55 + 0.35 * huella + 0.1 * piel;`,
  },
  /** Cono de altavoz: tejido 2/2 tipo carbono. */
  carbono: { metros: [0.06, 0.06], lado: 512, glsl: /* glsl */ `
    vec2 p = uv * 8.0, i = floor(p), f = fract(p); float s = step(1.5, mod(i.x + i.y, 4.0));
    float hilo = s > 0.5 ? sin(f.y * 3.14159) : sin(f.x * 3.14159), a = s > 0.5 ? uv.x : uv.y, b = s > 0.5 ? uv.y : uv.x;
    float fibra = vn(vec2(a * 16.0, b * 190.0), vec2(16.0, 190.0)); h = hilo * 0.0005 + fibra * 0.00006;
    col = mix(S(14., 14., 15.), S(44., 44., 47.), s * 0.6 + fibra * 0.4) * (0.55 + 0.45 * hilo); ru = 0.34 + 0.25 * fibra; me = 0.1;`,
  },
  goma: { metros: [0.2, 0.2], lado: 512, glsl: /* glsl */ `
    float g = fbm(uv, vec2(70.0), 3); h = g * 0.00025; col = S(22., 22., 23.) * (0.8 + 0.4 * g); ru = 0.62 + 0.25 * g;`,
  },
  cepillado: { metros: [0.4, 0.4], lado: 512, glsl: /* glsl */ `
    float r = fbm(uv, vec2(6.0, 230.0), 3), m = fbm(uv, vec2(5.0), 4); h = r * 0.00007; col = vec3(0.62 + 0.2 * r); ru = 0.16 + 0.2 * r + 0.1 * m; me = 1.0;`,
  },
  /** Felpa y algodón: columnas de punto en V de 1,1 mm, algún hilo más grueso y pelusa suelta. `me` guarda la fibra clara. */
  punto: { metros: [0.18, 0.18], lado: 2048, glsl: /* glsl */ `
    vec2 p = uv * vec2(160.0, 190.0); float x = abs(fract(p.x) * 2.0 - 1.0), y = fract(p.y + x * 0.75);
    float lazo = sin((0.12 + 0.76 * x) * 3.14159) * (0.45 + 0.55 * sin(y * 3.14159)), gordo = vn(uv * vec2(160.0, 5.0), vec2(160.0, 5.0));
    vec2 rizo = uv + 0.012 * (vec2(fbm(uv, vec2(34.0), 2), fbm(uv + 0.31, vec2(34.0), 2)) - 0.5);
    float pelo = fbm(rizo, vec2(230.0), 3), hebra = smoothstep(0.05, 0.0, abs(vn(rizo * vec2(120.0), vec2(120.0)) - 0.5)) * smoothstep(0.45, 0.7, vn(uv * 40.0, vec2(40.0)));
    h = lazo * 0.00015 * (0.88 + 0.24 * gordo) + pelo * 0.00011 + hebra * 0.00003; ru = 0.82 + 0.12 * pelo; me = clamp(hebra * 0.45 + 0.3 * lazo * pelo, 0.0, 1.0);`,
  },
  /** Sarga 3/1: hilos de medio milímetro; la trama cruda asoma en diagonal. `me` marca lo que no lleva índigo. */
  denim: { metros: [0.08, 0.08], glsl: /* glsl */ `
    vec2 n = vec2(152.0, 136.0), p = uv * n, i = floor(p), f = fract(p); float trama = step(mod(i.x + i.y, 4.0), 0.5);
    float hebra = h21(vec2(i.x, 3.0)), gordo = vn(uv * vec2(152.0, 6.0), vec2(152.0, 6.0)), pelo = fbm(uv, vec2(150.0), 3);
    float u = sin(f.x * 3.14159), t = sin(f.y * 3.14159), lomo = 0.5 + 0.5 * cos((mod(i.x + p.y, 4.0) - 2.0) * 1.5708);
    h = mix(u * (0.7 + 0.5 * gordo) * 0.00016 + lomo * 0.00012, t * 0.00007, trama) + pelo * 0.00005;
    col = vec3(mix(0.62 + 0.3 * u * lomo + 0.24 * (hebra - 0.5) + 0.24 * (gordo - 0.5), 0.9, trama) * (0.85 + 0.3 * pelo));
    ru = 0.82 + 0.14 * pelo - 0.05 * lomo; me = clamp(trama * (0.5 + 0.5 * t) + 0.5 * smoothstep(0.55, 0.8, pelo) * u, 0.0, 1.0);`,
  },
  /** Tela arrugada a gran escala: quiebros largos y finos, sobre todo en diagonal. Se suma al tejido. */
  arrugas: { metros: [0.7, 0.7], glsl: /* glsl */ `
    vec2 w = vec2(fbm(uv, vec2(3.0), 4), fbm(uv + 0.41, vec2(3.0), 4)) - 0.5, q = uv + w * 0.34;
    float a = 1.0 - abs(2.0 * vn(vec2(q.x + q.y, q.y) * vec2(5.0, 6.0), vec2(5.0, 6.0)) - 1.0), b = 1.0 - abs(2.0 * vn(vec2(q.x, q.y - q.x) * vec2(7.0, 11.0) + 0.5, vec2(7.0, 11.0)) - 1.0);
    float c = 1.0 - abs(2.0 * vn((uv + w * 0.2) * vec2(17.0, 21.0), vec2(17.0, 21.0)) - 1.0);
    h = 0.010 * a * a * a + 0.0065 * b * b * b * smoothstep(0.3, 0.6, fbm(uv + 0.7, vec2(4.0), 3)) + 0.0016 * c * c + 0.001 * fbm(uv, vec2(40.0), 3);
    // De paso, lo que la tela no repite: ru son manchas de tinte y lavado, y me motas de pelusa
    ru = clamp((fbm(uv + 0.17, vec2(4.0), 6) - 0.5) * 1.9 + 0.5, 0.03, 1.0); vec3 mota = worley(uv, vec2(90.0)); me = smoothstep(0.3, 0.05, mota.x) * step(0.88, mota.z) * 0.45;`,
  },
  /** Borrego: rizos apretados de unos 6 mm. */
  borrego: { metros: [0.15, 0.15], lado: 512, glsl: /* glsl */ `
    vec2 q = uv + 0.012 * (vec2(fbm(uv, vec2(14.0), 2), fbm(uv + 0.4, vec2(14.0), 2)) - 0.5); vec3 w = worley(q, vec2(24.0)); float rizo = 1.0 - smoothstep(0.0, 0.75, w.x), pelo = fbm(uv, vec2(80.0), 3);
    h = rizo * 0.0034 + pelo * 0.0008; col = vec3(0.4 + 0.7 * rizo) * (0.75 + 0.4 * pelo); ru = 0.92;`,
  },
  /** Tafetán sintético de hilo fino, con cuadrícula antidesgarro cada 8 mm y microarrugas de tela tersa. */
  nailon: { metros: [0.1, 0.1], lado: 2048, glsl: /* glsl */ `
    vec2 p = uv * 288.0, i = floor(p), f = fract(p); float s = mod(i.x + i.y, 2.0), hilo = mix(sin(f.x * 3.14159), sin(f.y * 3.14159), s);
    vec2 rip = smoothstep(vec2(0.075), vec2(0.035), abs(fract(uv * 12.0) - 0.5)); vec2 w = uv + 0.05 * (vec2(fbm(uv, vec2(5.0), 3), fbm(uv + 0.37, vec2(5.0), 3)) - 0.5);
    float a = 1.0 - abs(2.0 * vn(w * vec2(13.0, 6.0), vec2(13.0, 6.0)) - 1.0), b = 1.0 - abs(2.0 * vn((w + 0.3) * vec2(21.0, 27.0), vec2(21.0, 27.0)) - 1.0);
    h = hilo * 0.000022 + max(rip.x, rip.y) * 0.00003 + a * a * a * 0.00022 + b * b * 0.00005; ru = 0.27 + 0.05 * (1.0 - hilo) + 0.05 * b; me = max(rip.x, rip.y);`,
  },
  /** Lona: tafetán de hilo grueso de 1,1 mm, con nudos y pasadas desiguales. */
  lona: { metros: [0.08, 0.08], glsl: /* glsl */ `
    vec2 p = uv * 72.0, i = floor(p), g = vec2(vn(uv * vec2(72.0, 7.0), vec2(72.0, 7.0)), vn(uv * vec2(7.0, 72.0), vec2(7.0, 72.0)));
    vec2 f = fract(p); float s = mod(i.x + i.y, 2.0), pelo = fbm(uv, vec2(130.0), 3);
    vec2 a = sin(f * 3.14159); float hilo = mix(a.x * (0.65 + 0.35 * a.y) * (0.6 + 0.7 * g.x), a.y * (0.65 + 0.35 * a.x) * (0.6 + 0.7 * g.y), s);
    float nudo = smoothstep(0.72, 0.9, mix(g.x, g.y, s)); h = hilo * 0.0003 + nudo * 0.00012 + pelo * 0.00005; ru = 0.86 + 0.1 * pelo; me = clamp(nudo * 0.7 + 0.5 * smoothstep(0.6, 0.8, pelo), 0.0, 1.0);`,
  },
  /** Corte del terreno: pavimento, arena, relleno con cascotes, arcilla y roca. */
  estratos: { metros: [8, 5.6], glsl: /* glsl */ `
    float p = (1.0 - uv.y) * M.y + (fbm(vec2(uv.x, 0.3), vec2(7.0, 1.0), 5) - 0.5) * 0.5;
    float fino = fbm(uv, vec2(120.0, 84.0), 4), macro = fbm(uv, vec2(8.0, 6.0), 6), capa = fbm(uv, vec2(3.0, 60.0), 4);
    vec3 c1 = worley(uv, vec2(40.0, 28.0)), c2 = worley(uv, vec2(15.0, 10.0));
    float canto = smoothstep(0.42, 0.25, c1.x) * step(0.4, c1.z), roca = smoothstep(0.02, 0.12, c2.y - c2.x);
    float a = smoothstep(0.28, 0.33, p), b = smoothstep(0.6, 0.72, p), c = smoothstep(1.75, 1.95, p), e = smoothstep(3.5, 3.8, p);
    vec3 horm = S(120., 116., 110.) * (0.75 + 0.4 * fino), arena = mix(S(178., 146., 98.), S(206., 178., 128.), capa) * (0.8 + 0.3 * fino);
    vec3 rell = mix(S(84., 62., 44.), S(124., 94., 66.), macro) * (0.7 + 0.5 * fino); rell = mix(rell, mix(S(150., 138., 122.), S(166., 92., 66.), step(0.8, c1.z)), canto * 0.85);
    vec3 arci = mix(S(134., 78., 50.), S(168., 108., 70.), capa) * (0.75 + 0.4 * fino), rocc = mix(S(66., 62., 60.), S(112., 104., 96.), c2.z * 0.7 + fino * 0.3) * mix(0.45, 1.0, roca);
    col = mix(mix(mix(mix(horm, arena, a), rell, b), arci, c), rocc, e);
    h = fino * 0.008 + capa * 0.006 + b * (1.0 - c) * canto * 0.028 + e * roca * 0.045; ru = 0.95 - e * 0.1;`,
  },
} satisfies Record<string, Receta>;

export type Superficie = keyof typeof RECETAS;
export interface Mapas { map: THREE.Texture; normalMap: THREE.Texture; roughnessMap: THREE.Texture; metalnessMap: THREE.Texture; aoMap: THREE.Texture }

const fragmento = (cuerpo: string) => /* glsl */ `
  precision highp float;
  uniform bool uColor; uniform vec2 M; varying vec2 vUv;
  ${RUIDO}
  void main() {
    vec2 uv = vUv; vec3 col = vec3(0.5); float h = 0.0, ru = 0.8, me = 0.0;
    ${cuerpo}
    gl_FragColor = uColor ? vec4(clamp(col, 0.0, 1.0), 1.0) : vec4(h, clamp(ru, 0.03, 1.0), clamp(me, 0.0, 1.0), 1.0);
  }`;
const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** Segunda pasada: normales por Sobel, o bien oclusión de cavidad + rugosidad + metal en un solo mapa. */
const DERIVA = /* glsl */ `
  precision highp float;
  uniform sampler2D tDatos; uniform bool uNormal; uniform vec2 M; varying vec2 vUv;
  void main() {
    ivec2 n = textureSize(tDatos, 0), p = ivec2(gl_FragCoord.xy);
    #define D(x, y) texelFetch(tDatos, ivec2(mod(vec2(p + ivec2(x, y)), vec2(n))), 0)
    if (uNormal) {
      float gx = D(1, 1).r + 2.0 * D(1, 0).r + D(1, -1).r - D(-1, 1).r - 2.0 * D(-1, 0).r - D(-1, -1).r;
      float gy = D(1, 1).r + 2.0 * D(0, 1).r + D(-1, 1).r - D(1, -1).r - 2.0 * D(0, -1).r - D(-1, -1).r;
      vec2 paso = 8.0 * M / vec2(n);
      gl_FragColor = vec4(normalize(vec3(-gx / paso.x, -gy / paso.y, 1.0)) * 0.5 + 0.5, 1.0);
    } else {
      vec4 c = D(0, 0); float o = 0.0; float texel = M.x / float(n.x);
      for (int i = 0; i < 24; i++) {
        float a = float(i) * 2.39996, r = 1.0 + float(i) * 0.75;
        float dh = D(int(cos(a) * r), int(sin(a) * r)).r - c.r;
        o += clamp(dh / (r * texel), 0.0, 1.0);
      }
      gl_FragColor = vec4(clamp(1.0 - o / 9.0, 0.15, 1.0), c.g, c.b, 1.0);
    }
  }`;

interface Juego extends Mapas { lado: number; rt: THREE.WebGLRenderTarget[]; mat: THREE.ShaderMaterial; color: boolean }
const juegos = new Map<Superficie, Juego>();

/** Devuelve los mapas de una superficie. Existen desde ya, pero salen vacíos hasta `hornear`. */
export function superficie(nombre: Superficie): Mapas {
  let j = juegos.get(nombre);
  if (!j) {
    const { metros, glsl } = RECETAS[nombre];
    const rt = [true, false, false].map((color) => {
      const r = new THREE.WebGLRenderTarget(4, 4, {
        depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter,
        wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 16,
        colorSpace: color ? THREE.SRGBColorSpace : THREE.NoColorSpace,
      });
      r.texture.repeat.set(1 / metros[0], 1 / metros[1]);
      return r;
    });
    const [c, n, o] = rt.map((r) => r.texture);
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: fragmento(glsl), depthTest: false,
      uniforms: { uColor: { value: false }, M: { value: new THREE.Vector2(...metros) } },
    });
    j = {
      // Muchas superficies solo prestan el relieve: su color no se hornea, ni ocupa memoria, si nadie lo pide
      get map() { this.color = true; return c; }, color: false,
      normalMap: n, roughnessMap: o, metalnessMap: o, aoMap: o, lado: 0, rt, mat,
    };
    juegos.set(nombre, j);
  }
  return j;
}

const deriva = new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader: DERIVA, depthTest: false,
  uniforms: { tDatos: { value: null as THREE.Texture | null }, uNormal: { value: true }, M: { value: new THREE.Vector2() } },
});
export type Superficies = ReadonlySet<Superficie>;
/** Las superficies que gastan los materiales de una lista. */
export function usadas(materiales: Iterable<THREE.Material>): Superficies {
  const mapas = new Set<unknown>();
  for (const m of materiales) for (const v of Object.values(m)) if (v instanceof THREE.Texture) mapas.add(v);
  return new Set([...juegos].filter(([, j]) => j.rt.some((r) => mapas.has(r.texture))).map(([n]) => n));
}
/** Materiales del horneado, para compilarlos por adelantado. Sirven igual para las dos resoluciones. */
export const recetas = (solo?: Superficies) => [deriva, ...[...juegos].filter(([n]) => solo?.has(n) ?? true).map(([, j]) => j.mat)];

/**
 * Hornea las superficies pedidas que aún no tengan esa resolución. `factor` 0,5 da la versión ligera
 * del arranque; la definitiva de 1024 px se genera después, `limite` superficies por fotograma.
 * Devuelve si quedaba algo por hacer. Con `solo`, no toca las demás superficies.
 */
export function hornear(renderer: THREE.WebGLRenderer, factor = 1, limite = Infinity, maximo = Infinity, solo?: Superficies) {
  const meta = (n: Superficie) => Math.min(maximo, (RECETAS[n] as Receta).lado ?? 1024) * factor;
  const falta = [...juegos].filter(([n, j]) => j.lado < meta(n) && (solo?.has(n) ?? true));
  if (!falta.length) return false;
  const antes = renderer.getRenderTarget(), tono = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  const quad = new FullScreenQuad();
  for (const [nombre, j] of falta.slice(0, limite)) {
    const receta: Receta = RECETAS[nombre];
    const lado = meta(nombre);
    j.lado = lado;
    const datos = new THREE.WebGLRenderTarget(lado, lado, {
      depthBuffer: false, type: THREE.FloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter,
    });
    const { mat } = j;
    mat.uniforms.uColor.value = false;
    const pinta = (m: THREE.ShaderMaterial, destino: THREE.WebGLRenderTarget) => {
      quad.material = m;
      renderer.setRenderTarget(destino);
      quad.render(renderer);
    };
    for (const r of j.color ? j.rt : j.rt.slice(1)) r.setSize(lado, lado);
    pinta(mat, datos);
    if (j.color) {
      mat.uniforms.uColor.value = true;
      pinta(mat, j.rt[0]);
    }
    deriva.uniforms.tDatos.value = datos.texture;
    deriva.uniforms.M.value.set(...receta.metros);
    deriva.uniforms.uNormal.value = true;
    pinta(deriva, j.rt[1]);
    deriva.uniforms.uNormal.value = false;
    pinta(deriva, j.rt[2]);
    datos.dispose();
  }
  quad.dispose();
  renderer.setRenderTarget(antes);
  renderer.toneMapping = tono;
  return true;
}

/** Vuelca los mapas ya horneados a PNG, para usarlos como base de los materiales de Blender. */
export async function exportarSuperficies(renderer: THREE.WebGLRenderer, enviar: (nombre: string, png: Blob) => Promise<void>) {
  const metros: Record<string, number[]> = {};
  for (const [nombre, { rt, lado }] of juegos) {
    metros[nombre] = [...RECETAS[nombre].metros];
    for (const [i, tipo] of ['color', 'normal', 'orm'].entries()) {
      const px = new Uint8Array(lado * lado * 4), im = new ImageData(lado, lado);
      renderer.readRenderTargetPixels(rt[i], 0, 0, lado, lado, px);
      for (let y = 0; y < lado; y++) im.data.set(px.subarray(y * lado * 4, (y + 1) * lado * 4), (lado - 1 - y) * lado * 4);
      for (let k = 3; k < im.data.length; k += 4) im.data[k] = 255;
      const cv = new OffscreenCanvas(lado, lado);
      cv.getContext('2d')!.putImageData(im, 0, 0);
      await enviar(`${nombre.toLowerCase()}_${tipo}.png`, await cv.convertToBlob({ type: 'image/png' }));
    }
  }
  return metros;
}

/* ---------- Texturas de rotulación (canvas 2D) ---------- */

/** Azar con semilla: la tienda sale idéntica en cada carga. */
export function azar(semilla: number) {
  return () => {
    semilla = (semilla + 0x6d2b79f5) | 0;
    let t = Math.imul(semilla ^ (semilla >>> 15), 1 | semilla);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function lienzo(w: number, h: number, pinta: (c: CanvasRenderingContext2D, w: number, h: number) => void) {
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  pinta(cv.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 16;
  return t;
}

/** Pinta el logotipo con `ancho` píxeles, centrado en (x, y). */
export function pintarLogo(c: CanvasRenderingContext2D, x: number, y: number, ancho: number, color: string) {
  const k = ancho / (LOGO.x1 - LOGO.x0);
  c.save();
  c.translate(x, y); c.scale(k, k); c.translate(-(LOGO.x0 + LOGO.x1) / 2, -(LOGO.alto + LOGO.base) / 2);
  c.fillStyle = color;
  for (const t of TRAZOS) c.fill(new Path2D(t), 'evenodd');
  c.restore();
}
/**
 * Máscaras del rótulo para verlo de lejos, a tres o cuatro píxeles por letra. Verde: el logotipo tal cual, con las letras tocándose.
 * Rojo: el mismo, adelgazado por todo el contorno, que a ese tamaño deja ver los huecos. El «™» no adelgaza: desaparecería.
 */
export function mascaraLogo() {
  const t = lienzo(1024, 160, (c, w, h) => {
    const k = (w * 0.94) / (LOGO.x1 - LOGO.x0), letras = TRAZOS.map((d) => new Path2D(d)), [panza, palo] = [letras[3], letras[4]];
    c.fillRect(0, 0, w, h);
    c.save();
    c.setTransform(k, 0, 0, k, w / 2 - (k * (LOGO.x0 + LOGO.x1)) / 2, h / 2 - (k * (LOGO.alto + LOGO.base)) / 2);
    c.fillStyle = '#f00'; c.lineWidth = 30;
    for (const l of letras) if (l !== palo) {
      c.fill(l, 'evenodd');
      if (l === panza) c.fill(palo);
      // La «d» son dos trazos solapados: de cada uno solo adelgaza el borde que queda fuera del otro
      for (const [borde, otro] of l === panza ? [[panza, palo], [palo, panza]] : [[l]]) {
        c.save();
        if (otro) { const fuera = new Path2D(); fuera.rect(0, 0, 3000, 400); fuera.addPath(otro); c.clip(fuera, 'evenodd'); }
        if (letras.indexOf(borde) < 12) c.stroke(borde);
        c.restore();
      }
    }
    c.restore();
    c.globalCompositeOperation = 'lighter';
    pintarLogo(c, w / 2, h / 2, w * 0.94, '#0f0');
  });
  t.colorSpace = THREE.NoColorSpace;
  return t;
}
export const texturaLogo = (color: string, ancho = 1024) => lienzo(ancho, ancho * 0.1875, (c, w, h) => pintarLogo(c, w / 2, h / 2, w * 0.94, color));

export const RUIDO_GLSL = RUIDO;
