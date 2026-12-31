// Texturas PBR 100 % procedurales, horneadas en la GPU.
// Cada superficie es una función GLSL que da color, altura (en METROS), rugosidad, metal y oclusión.
// De la altura salen el mapa de normales (Sobel) y la oclusión de cavidad, así que todos los mapas casan.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

/** Ruido repetible: `per` es el periodo entero, para que la textura case en los bordes. */
const RUIDO = /* glsl */ `
  float h21(vec2 p) { vec3 a = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973)); a += dot(a, a.yzx + 33.33); return fract((a.x + a.y) * a.z); }
  vec2 h22(vec2 p) { return vec2(h21(p), h21(p + 71.7)); }
  vec3 h23(vec2 p) { return vec3(h21(p), h21(p + 71.7), h21(p + 143.1)); }
  float vn(vec2 p, vec2 per) {
    vec2 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 a = mod(i, per), b = mod(i + 1.0, per);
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
      vec2 g = vec2(x, y), c = mod(i + g, per); vec2 o = g + h22(c) - f; float d = dot(o, o);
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
    float macro = fbm(uv, vec2(5.0), 6), fino = fbm(uv, vec2(60.0), 4);
    d += (fbm(uv, vec2(40.0), 3) - 0.5) * 0.012;                       // aristas mordidas
    float junta = smoothstep(0.004, 0.017, d);
    vec3 w = worley(uv, vec2(150.0)), w2 = worley(uv, vec2(46.0));
    float poro = smoothstep(0.32, 0.05, w.x) * step(0.45, w.z);
    float desconchon = smoothstep(0.28, 0.1, w2.x) * step(0.84, w2.z);
    h = junta * 0.014 + (h21(id) - 0.5) * 0.002 + macro * 0.004 + fino * 0.0012 - poro * 0.0022 - desconchon * 0.0035;
    float mica = smoothstep(0.78, 0.9, vn(uv * 330.0, vec2(330.0))), cuarzo = smoothstep(0.74, 0.88, vn(uv * 260.0 + 9.0, vec2(260.0)));
    col = mix(S(112., 109., 105.), S(156., 152., 145.), macro * 0.7 + h21(id + 3.0) * 0.45);
    col = mix(col, S(34., 33., 34.), mica * 0.75); col = mix(col, S(205., 199., 190.), cuarzo * 0.55);
    col *= 1.0 - 0.45 * poro - 0.25 * desconchon; col = mix(S(46., 43., 40.), col, junta);
    ru = mix(0.96, 0.5 + 0.34 * fino + 0.25 * poro, junta); ru -= mica * 0.18;`;

/** Cuerpo de cada superficie. Variables de salida: col, h, ru, me, ao. `uv` va de 0 a 1 y `M` son los metros. */
const RECETAS = {
  granito: { metros: [2.4, 2.1], glsl: 'vec2 id, f; float d = aparejo(uv, vec2(2.0, 3.0), M, 0.5, id, f);' + GRANITO },
  // El mismo granito sin juntas pintadas, para los sillares que ya son piezas sueltas
  sillar: { metros: [2.4, 2.1], glsl: 'vec2 id = vec2(0.0); float d = 1.0;' + GRANITO },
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
  forja: { metros: [0.5, 0.5], lado: 512, glsl: /* glsl */ `
    float macro = fbm(uv, vec2(5.0), 6), fino = fbm(uv, vec2(50.0), 4);
    float raya = smoothstep(0.8, 0.95, vn(uv * vec2(14.0, 420.0), vec2(14.0, 420.0))) * smoothstep(0.4, 0.7, fbm(uv + 0.2, vec2(7.0), 3));
    float oxido = smoothstep(0.56, 0.72, macro + 0.16 * (fino - 0.5));
    vec3 golpe = worley(uv, vec2(16.0));
    h = golpe.x * 0.0007 + fino * 0.0003 * (1.0 + 4.0 * oxido) - raya * 0.0001;
    col = mix(S(38., 38., 41.), S(58., 57., 59.), fino); col = mix(col, S(118., 114., 110.), raya * 0.5);
    col = mix(col, mix(S(104., 52., 26.), S(150., 84., 42.), fino), oxido * 0.75);
    me = mix(0.92, 0.15, oxido); ru = mix(0.4 + 0.25 * fino, 0.92, oxido) - raya * 0.1;`,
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
  microcemento: { metros: [3, 3], glsl: /* glsl */ `
    vec2 w = vec2(fbm(uv, vec2(4.0), 4), fbm(uv + 0.31, vec2(4.0), 4)) - 0.5;
    float llana = fbm(uv + w * 0.22, vec2(5.0, 14.0), 6), macro = fbm(uv, vec2(3.0), 5), fino = fbm(uv, vec2(130.0), 3);
    h = llana * 0.0011 + fino * 0.00025; col = mix(S(186., 183., 176.), S(222., 219., 212.), llana * 0.75 + macro * 0.3);
    ru = 0.24 + 0.3 * llana + 0.1 * fino;`,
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
  /** Felpa y algodón: columnas de punto en V con pelusa. */
  punto: { metros: [0.045, 0.045], lado: 512, glsl: /* glsl */ `
    vec2 p = uv * vec2(14.0, 18.0); float c = floor(p.x), lado = step(0.5, fract(p.x)); float x = fract(p.x) * 2.0 - lado;
    float y = fract(p.y + (lado > 0.5 ? x : 1.0 - x) * 0.8); float lazo = sin(x * 3.14159) * pow(sin(y * 3.14159), 0.55);
    float pelo = fbm(uv, vec2(60.0), 3); h = lazo * 0.0004 + pelo * 0.00024; col = vec3(0.7 + 0.3 * lazo) * (0.88 + 0.2 * pelo); ru = 0.88 + 0.1 * pelo;`,
  },
  nailon: { metros: [0.05, 0.05], lado: 512, glsl: /* glsl */ `
    vec2 p = uv * 34.0, i = floor(p), f = fract(p); float s = mod(i.x + i.y, 2.0);
    float hilo = mix(sin(f.x * 3.14159), sin(f.y * 3.14159), s); vec2 rip = smoothstep(vec2(0.06), vec2(0.03), abs(fract(uv * 4.0) - 0.5));
    h = hilo * 0.00009 + max(rip.x, rip.y) * 0.00012; col = vec3(0.86 + 0.14 * hilo); ru = 0.36 + 0.14 * (1.0 - hilo);`,
  },
  lona: { metros: [0.06, 0.06], lado: 512, glsl: /* glsl */ `
    vec2 p = uv * 20.0, i = floor(p), f = fract(p); float s = mod(i.x + i.y, 2.0), g = fbm(uv, vec2(60.0), 3);
    float hilo = mix(sin(f.x * 3.14159) * (0.7 + 0.3 * sin(f.y * 3.14159)), sin(f.y * 3.14159) * (0.7 + 0.3 * sin(f.x * 3.14159)), s);
    h = hilo * 0.0004 + g * 0.00008; col = vec3(0.68 + 0.32 * hilo) * (0.9 + 0.15 * g); ru = 0.93;`,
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
/** Materiales del horneado, para compilarlos por adelantado. Sirven igual para las dos resoluciones. */
export const recetas = () => [deriva, ...[...juegos.values()].map((j) => j.mat)];

/**
 * Hornea las superficies pedidas que aún no tengan esa resolución. `factor` 0,5 da la versión ligera
 * del arranque; la definitiva de 1024 px se genera después, `limite` superficies por fotograma.
 * Devuelve si quedaba algo por hacer.
 */
export function hornear(renderer: THREE.WebGLRenderer, factor = 1, limite = Infinity, maximo = Infinity) {
  const meta = (n: Superficie) => Math.min(maximo, (RECETAS[n] as Receta).lado ?? 1024) * factor;
  if (![...juegos].some(([n, j]) => j.lado < meta(n))) return false;
  const antes = renderer.getRenderTarget(), tono = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  const quad = new FullScreenQuad();
  for (const [nombre, j] of juegos) {
    const receta: Receta = RECETAS[nombre];
    const lado = meta(nombre);
    if (j.lado >= lado) continue;
    if (limite-- <= 0) break;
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

/** Logotipo en minúscula ancha e inclinada, dibujado con Inter 900 estirada. */
export function texturaLogo(color: string) {
  return lienzo(1024, 192, (c, w, h) => {
    c.font = "900 150px 'Inter Variable', sans-serif";
    c.textBaseline = 'middle';
    c.letterSpacing = '-7px';
    const txt = 'coldculture';
    const k = (w * 0.86) / c.measureText(txt).width;
    c.setTransform(k, 0, -0.24, 1.06, w * 0.065 + 22, h * 0.5);
    c.fillStyle = c.strokeStyle = color;
    c.lineWidth = 7; c.lineJoin = 'round';
    c.strokeText(txt, 0, 0); c.fillText(txt, 0, 0);
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.letterSpacing = '0px';
    c.font = "800 26px 'Inter Variable', sans-serif";
    c.fillText('™', w * 0.945, h * 0.27);
  });
}

export const RUIDO_GLSL = RUIDO;
