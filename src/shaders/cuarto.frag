// Habitación virtual tras un vidrio: paredes, muebles, lámpara, cortinas y persiana. Unidades en metros.
varying vec2 vUv;
varying vec3 vRayo;
flat varying vec4 vCuarto;
flat varying vec3 vLuz; // color e intensidad de la lámpara a esta hora
uniform float uBrisa;
uniform vec3 uCielo;
#include <common>
#include <fog_pars_fragment>

float az(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
float az2(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
// Tonos textiles apagados: ni un solo primario
vec3 tono(float n) { vec3 c = 0.5 + 0.5 * cos(6.28318 * (n + vec3(0.0, 0.33, 0.67))); return mix(vec3(dot(c, vec3(0.3, 0.6, 0.1))), c, 0.38) * vec3(1.0, 0.92, 0.82); }

void main() {
  float w = vCuarto.x, h = vCuarto.y, s = vCuarto.w;
  vec3 p = vec3((vUv.x - 0.5) * w, vUv.y * h, 0.0), d = normalize(vRayo);
  d = vec3(abs(d.x) < 1e-4 ? 1e-4 : d.x, abs(d.y) < 1e-4 ? 1e-4 : d.y, max(d.z, 2e-3));
  float W = w + 1.9, H = h + 0.5, D = 2.7 + 1.9 * az(s + 16.0); // cada habitación, con su fondo

  /* Paredes de la caja */
  vec3 t3 = (mix(vec3(-W * 0.5, -0.03, 0.0), vec3(W * 0.5, H, D), step(0.0, d)) - p) / d;
  float t = min(t3.x, min(t3.y, t3.z)), v = az(s + 9.0);
  vec3 q = p + d * t, n, alb, pared = mix(mix(vec3(0.74, 0.68, 0.58), vec3(0.5, 0.56, 0.5), step(0.5, v)), vec3(0.66, 0.47, 0.38), step(0.78, v));
  if (t == t3.z) {
    n = vec3(0.0, 0.0, -1.0); alb = pared;
    vec2 c = abs(q.xy - vec2((az(s + 5.0) - 0.5) * 1.1, H * 0.56)) - vec2(0.36, 0.27);
    float m = max(c.x, c.y);
    alb = m < -0.03 ? tono(az(s + 6.0)) * 0.4 : m < 0.0 ? vec3(0.06) : pared;
    if (abs(q.x - W * 0.34) < 0.4 && q.y < 2.05) alb = vec3(0.3, 0.2, 0.13);
  } else if (t == t3.x) {
    n = vec3(-sign(d.x), 0.0, 0.0); alb = pared * 0.9;
  } else if (d.y > 0.0) { n = vec3(0.0, -1.0, 0.0); alb = vec3(0.8, 0.78, 0.74); }
  else {
    n = vec3(0.0, 1.0, 0.0);
    alb = mix(vec3(0.3, 0.17, 0.09), vec3(0.42, 0.26, 0.15), az2(vec2(floor(q.x / 0.12), floor(q.z / 0.9 + az(floor(q.x / 0.12)))))) * smoothstep(-0.2, 0.012, 0.06 - abs(fract(q.x / 0.12) - 0.5) * 0.12);
  }

  /* Un sofá por estancia, como lámina frontal con tapa */
  float zf = D - 1.0, tf = zf / d.z, mx = 0.85, my = 0.72, ox = (az(s + 7.0) - 0.5) * 0.7;
  vec3 qf = p + d * tf;
  if (tf < t && abs(qf.x - ox) < mx && qf.y < my) {
    q = qf; t = tf; n = vec3(0.0, 0.0, -1.0);
    alb = (tono(az(s + 8.0)) * 0.22 + 0.06) * (qf.y > my - 0.06 ? 1.5 : 1.0);
  }

  /* Luz: lámpara colgante y el cielo entrando por el hueco */
  vec3 L = vec3(ox * 0.6, H - 0.85, D * 0.45), l = L - q;
  float r2 = dot(l, l), difusa = max(dot(n, l) / sqrt(r2), 0.0);
  vec3 lum = vLuz * (0.3 + 2.1 * difusa / (0.6 + r2));
  lum *= smoothstep(-0.05, 0.4, q.y + 0.2) * mix(0.62, 1.0, smoothstep(0.0, 0.35, min(W * 0.5 - abs(q.x), D - q.z + 0.12))); // rincones
  vec3 dia = uCielo * 0.42 * exp(-q.z * 0.55) * (0.5 + 0.5 * max(-n.z, abs(n.y)));
  vec3 c = alb * (lum + dia);
  // Pantalla encendida y su halo
  vec3 o = L - p; float b = dot(o, d), e = length(o - d * b);
  if (b > 0.0 && b < t + 0.2) c += vLuz * (2.6 * smoothstep(0.13, 0.11, e) + 0.02 / (e * e + 0.05));

  /* Cortinas recogidas a los lados y, a veces, visillo corrido */
  vec3 k = p + d * (0.1 / d.z);
  float aire = (1.0 - k.y / h) * (sin(uBrisa * 0.55 + s * 5.0) + 0.5 * sin(uBrisa * 0.93 + s)); // por la rendija del balcón: mueve el bajo
  k.x += 0.022 * aire;
  float vano = w * mix(0.16, 0.44, az(s + 10.0)) + 0.04 * sin(k.y * 1.7 + s), pliegue = 0.62 + 0.38 * sin(k.x * 78.0 + sin(k.y * 2.3) * 1.3);
  vec3 tela = mix(vec3(0.78, 0.74, 0.67), tono(az(s + 11.0)) * 0.45 + 0.2, step(0.6, az(s + 12.0)));
  vec3 cort = tela * pliegue * (vLuz * 0.62 + uCielo * 0.36);
  c = mix(c, vec3(0.85, 0.82, 0.77) * (0.8 + 0.2 * sin(k.x * 55.0)) * (vLuz * 0.6 + uCielo * 0.32), step(az(s + 13.0), 0.35) * 0.66);
  c = mix(c, cort, smoothstep(vano - 0.02, vano + 0.02, abs(k.x)));
  /* Persiana enrollable de lamas */
  float baja = step(az(s + 14.0), 0.42) * (0.2 + 0.75 * az(s + 15.0)), lama = fract(p.y / 0.052), aa = min(fwidth(p.y / 0.052), 1.0);
  vec3 pers = vec3(0.46, 0.41, 0.34) * uCielo * 0.6 * (0.45 + 0.55 * mix(lama, 0.5, smoothstep(0.12, 0.3, aa))) + vLuz * 0.55 * mix(smoothstep(0.86 - aa, 0.94, lama) * (1.0 - smoothstep(1.0 - aa * 0.5, 1.0, lama)), 0.1, smoothstep(0.25, 0.7, aa));
  c = mix(c, pers, step(h * (1.0 - baja), p.y));
  gl_FragColor = vec4(c, 1.0);
  #include <fog_fragment>
}
