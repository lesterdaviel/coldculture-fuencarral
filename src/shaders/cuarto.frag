// Habitación virtual tras un vidrio: paredes, muebles, lámpara, cortinas y persiana. Unidades en metros.
varying vec2 vUv;
varying vec3 vRayo;
flat varying vec4 vCuarto;
uniform float uLuces, uHora;
uniform vec3 uCielo;
#include <common>
#include <fog_pars_fragment>

float az(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float az2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// Tonos textiles apagados: ni un solo primario
vec3 tono(float n) { vec3 c = 0.5 + 0.5 * cos(6.28318 * (n + vec3(0.0, 0.33, 0.67))); return mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.38) * vec3(1.0, 0.92, 0.82); }

/** Baldas con género: `a` recorre la pared y `y` es la altura. */
vec3 baldas(vec2 p, float s, vec3 pared) {
  float fila = floor(p.y / 0.46), y = fract(p.y / 0.46) * 0.46, k = floor(p.x / 0.13);
  if (p.y > 2.3) return pared;
  if (y < 0.03) return vec3(0.22, 0.13, 0.08);
  float r = az2(vec2(k + s, fila)), dentro = step(0.012, abs(fract(p.x / 0.13) - 0.5) * -0.13 + 0.065);
  vec3 c = mix(vec3(0.5, 0.42, 0.33), tono(r * 3.0 + s), 0.6) * (0.12 + 0.75 * az(r * 17.0));
  return mix(pared * 0.32, c, step(y, 0.13 + 0.22 * r) * dentro * step(0.12, r));
}

void main() {
  float w = vCuarto.x, h = vCuarto.y, s = vCuarto.w;
  bool local = vCuarto.z > 0.5;
  vec3 p = vec3((vUv.x - 0.5) * w, vUv.y * h, 0.0), d = normalize(vRayo);
  d = vec3(abs(d.x) < 1e-4 ? 1e-4 : d.x, abs(d.y) < 1e-4 ? 1e-4 : d.y, max(d.z, 2e-3));
  float W = w + (local ? 0.5 : 1.9), H = h + (local ? 0.15 : 0.5), D = local ? 4.2 : 3.4;

  // Horario: los vecinos se van acostando entre las 22 y las 3; las tiendas cierran y dejan una luz de paso
  float hora = uHora < 12.0 ? uHora + 24.0 : uHora, cierre = local ? 21.0 + az(s + 1.0) * 1.5 : 22.0 + az(s + 1.0) * 5.0;
  float abierto = 1.0 - smoothstep(cierre - 0.15, cierre + 0.15, hora);
  float on = uLuces * (local ? mix(0.16, 1.0, abierto) : abierto * step(0.24, az(s + 2.0)));
  vec3 luz = local ? mix(vec3(1.0, 0.7, 0.42), vec3(0.95, 0.93, 0.9), az(s + 3.0)) : mix(vec3(1.0, 0.5, 0.2), vec3(1.0, 0.72, 0.44), az(s + 3.0));
  if (!local && az(s + 4.0) < 0.13) luz = vec3(0.32, 0.52, 1.0); // televisor

  /* Paredes de la caja */
  vec3 t3 = (mix(vec3(-W * 0.5, -0.03, 0.0), vec3(W * 0.5, H, D), step(0.0, d)) - p) / d;
  float t = min(t3.x, min(t3.y, t3.z)), v = az(s + 9.0);
  vec3 q = p + d * t, n, alb, pared = mix(mix(vec3(0.74, 0.68, 0.58), vec3(0.5, 0.56, 0.5), step(0.5, v)), vec3(0.66, 0.47, 0.38), step(0.78, v));
  if (local) pared = mix(vec3(0.6, 0.54, 0.46), vec3(0.2, 0.2, 0.22), step(0.6, v));
  if (t == t3.z) {
    n = vec3(0.0, 0.0, -1.0); alb = pared;
    if (local) alb = baldas(q.xy + vec2(40.0, 0.0), s, pared);
    else {
      vec2 c = abs(q.xy - vec2((az(s + 5.0) - 0.5) * 1.1, H * 0.56)) - vec2(0.36, 0.27);
      float m = max(c.x, c.y);
      alb = m < -0.03 ? tono(az(s + 6.0)) * 0.4 : m < 0.0 ? vec3(0.06) : pared;
      if (!local && abs(q.x - W * 0.34) < 0.4 && q.y < 2.05) alb = vec3(0.3, 0.2, 0.13);
    }
  } else if (t == t3.x) {
    n = vec3(-sign(d.x), 0.0, 0.0); alb = local ? baldas(q.zy + vec2(20.0, 0.0), s + 3.0, pared) : pared * 0.9;
  } else if (d.y > 0.0) { n = vec3(0.0, -1.0, 0.0); alb = vec3(0.8, 0.78, 0.74); }
  else {
    n = vec3(0.0, 1.0, 0.0);
    alb = mix(vec3(0.3, 0.17, 0.09), vec3(0.42, 0.26, 0.15), az2(vec2(floor(q.x / 0.12), floor(q.z / 0.9 + az(floor(q.x / 0.12)))))) * smoothstep(-0.2, 0.012, 0.06 - abs(fract(q.x / 0.12) - 0.5) * 0.12);
  }

  /* Un mueble por estancia: sofá o mostrador, como lámina frontal con tapa */
  float zf = local ? 1.9 : D - 1.0, tf = zf / d.z, mx = local ? w * 0.27 : 0.85, my = local ? 1.02 : 0.72, ox = (az(s + 7.0) - 0.5) * 0.7;
  vec3 qf = p + d * tf;
  if (tf < t && abs(qf.x - ox) < mx && qf.y < my) {
    q = qf; t = tf; n = vec3(0.0, 0.0, -1.0);
    alb = (local ? vec3(0.34, 0.2, 0.11) : tono(az(s + 8.0)) * 0.22 + 0.06) * (qf.y > my - 0.06 ? 1.5 : 1.0);
  }

  /* Luz: lámpara colgante en casa, techo continuo en la tienda, y el cielo entrando por el hueco */
  vec3 L = vec3(ox * 0.6, H - (local ? 0.5 : 0.85), D * 0.45), l = L - q;
  float r2 = dot(l, l), difusa = max(dot(n, l) / sqrt(r2), 0.0);
  vec3 lum = on * luz * (local ? 0.42 + 0.4 * q.y / H : 0.3 + 2.1 * difusa / (0.6 + r2));
  lum *= smoothstep(-0.05, 0.4, q.y + 0.2) * mix(0.62, 1.0, smoothstep(0.0, 0.35, min(W * 0.5 - abs(q.x), D - q.z + 0.12))); // rincones
  vec3 dia = uCielo * 0.42 * exp(-q.z * 0.55) * (0.5 + 0.5 * max(-n.z, abs(n.y)));
  vec3 c = alb * (lum + dia);
  // Pantallas encendidas y su halo; en la tienda, tres en fila
  for (int i = -1; i <= 1; i++) {
    if (!local && i != 0) continue;
    vec3 o = L + vec3(float(i) * w * 0.3, 0.0, 0.0) - p; float b = dot(o, d), e = length(o - d * b);
    if (b > 0.0 && b < t + 0.2) c += on * luz * (2.6 * smoothstep(0.13, 0.11, e) + 0.02 / (e * e + 0.05));
  }

  if (!local) {
    /* Cortinas recogidas a los lados y, a veces, visillo corrido */
    vec3 k = p + d * (0.1 / d.z);
    float vano = w * mix(0.16, 0.44, az(s + 10.0)) + 0.04 * sin(k.y * 1.7 + s), pliegue = 0.62 + 0.38 * sin(k.x * 78.0 + sin(k.y * 2.3) * 1.3);
    vec3 tela = mix(vec3(0.78, 0.74, 0.67), tono(az(s + 11.0)) * 0.45 + 0.2, step(0.6, az(s + 12.0)));
    vec3 cort = tela * pliegue * (on * luz * 0.62 + uCielo * 0.36);
    c = mix(c, vec3(0.85, 0.82, 0.77) * (0.8 + 0.2 * sin(k.x * 55.0)) * (on * luz * 0.6 + uCielo * 0.32), step(az(s + 13.0), 0.35) * 0.66);
    c = mix(c, cort, smoothstep(vano - 0.02, vano + 0.02, abs(k.x)));
    /* Persiana enrollable de lamas */
    float baja = step(az(s + 14.0), 0.42) * (0.2 + 0.75 * az(s + 15.0)), lama = fract(p.y / 0.052), aa = min(fwidth(p.y / 0.052), 1.0);
    vec3 pers = vec3(0.46, 0.41, 0.34) * uCielo * 0.6 * (0.45 + 0.55 * lama) + on * luz * 0.55 * mix(smoothstep(0.86 - aa, 0.94, lama) * (1.0 - smoothstep(1.0 - aa * 0.5, 1.0, lama)), 0.1, smoothstep(0.25, 0.7, aa));
    c = mix(c, pers, step(h * (1.0 - baja), p.y));
  }
  gl_FragColor = vec4(c, 1.0);
  #include <fog_fragment>
}
