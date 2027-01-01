// Reflejo planar sobre la resina: Fresnel, distorsión orgánica de décimas de milímetro y leve desenfoque con la altura.
uniform sampler2D tDiffuse;
uniform vec3 color;
uniform float uFuerza, uMuestra[2];
varying vec4 vProy;
varying vec3 vMundo;

void main() {
  vec2 p = vMundo.xz;
  vec2 onda = vec2(fbm(p * 0.09, vec2(8.0), 4), fbm(p * 0.09 + 0.4, vec2(8.0), 4)) - 0.5;
  onda += 0.12 * (vec2(vn(p * 7.0, vec2(256.0)), vn(p.yx * 7.0 + 31.0, vec2(256.0))) - 0.5);
  vec2 uv = vProy.xy / vProy.w + onda * 0.021;
  float giro = (h21(gl_FragCoord.xy) + uMuestra[0]) * 6.28318, d = 0.0034;
  vec3 r = min(texture2D(tDiffuse, uv).rgb, vec3(8.0)) * 0.3;
  for (int i = 0; i < 7; i++) {
    float a = giro + float(i) * 2.39996, s = sqrt((float(i) + 0.5) / 7.0) * d;
    r += min(texture2D(tDiffuse, uv + vec2(cos(a), sin(a)) * s).rgb, vec3(8.0)) * 0.1;
  }
  float f = pow(1.0 - clamp(normalize(cameraPosition - vMundo).y, 0.0, 1.0), 2.6);
  gl_FragColor = vec4(r * mix(color, vec3(1.0), f * 0.8), mix(0.22, 0.9, f) * uFuerza);
}
