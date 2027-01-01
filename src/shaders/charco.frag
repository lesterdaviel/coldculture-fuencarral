// Firme mojado: reflejo planar de la fachada, nítido en los charcos y roto en la piedra húmeda.
uniform sampler2D tDiffuse;
uniform vec3 color;
uniform float uFuerza, uMuestra[2];
varying vec4 vProy;
varying vec3 vMundo;

void main() {
  float charco = smoothstep(0.54, 0.66, fbm(vMundo.xz * 0.052 + 0.37, vec2(16.0), 5));
  vec3 v = cameraPosition - vMundo;
  float dist = length(v);
  float f = pow(1.0 - clamp(v.y / dist, 0.0, 1.0), 3.0);
  vec2 onda = vec2(vn(vMundo.xz * 9.0, vec2(256.0)), vn(vMundo.zx * 9.0 + 40.0, vec2(256.0))) - 0.5;
  vec2 uv = vProy.xy / vProy.w + onda * mix(0.035, 0.0035, charco);
  // La piedra mojada estira el reflejo en vertical; el agua quieta no
  float largo = mix(0.045, 0.003, charco), ancho = mix(0.012, 0.0015, charco);
  vec3 r = vec3(0.0);
  float g = fract(h21(gl_FragCoord.xy) + uMuestra[0]);
  for (int i = 0; i < 16; i++) {
    float t = (float(i) + g) / 16.0 - 0.5;
    r += min(texture2D(tDiffuse, uv + vec2(ancho * sin(t * 37.0), largo * t * 2.0)).rgb, vec3(6.0));
  }
  r *= color / 16.0;
  float a = mix(0.04 + 0.34 * f, 0.1 + 0.85 * f, charco);
  gl_FragColor = vec4(r, a * uFuerza);
}
