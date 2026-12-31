// Reflejo planar sobre la resina: se suma al MeshPhysicalMaterial del suelo con Fresnel y un leve desenfoque.
uniform sampler2D tDiffuse;
uniform vec3 color;
varying vec4 vProy;
varying vec3 vMundo;

void main() {
  vec2 uv = vProy.xy / vProy.w;
  // Ondulación mínima de la resina autonivelante
  uv += 0.0016 * vec2(sin(vMundo.x * 5.0 + vMundo.z * 2.0), sin(vMundo.z * 4.0 - vMundo.x * 3.0));
  vec3 r = texture2D(tDiffuse, uv).rgb * 0.36;
  float d = 0.0028;
  r += 0.16 * (texture2D(tDiffuse, uv + vec2(d, d)).rgb + texture2D(tDiffuse, uv + vec2(-d, d)).rgb
             + texture2D(tDiffuse, uv + vec2(d, -d)).rgb + texture2D(tDiffuse, uv + vec2(-d, -d)).rgb);
  float f = pow(1.0 - clamp(normalize(cameraPosition - vMundo).y, 0.0, 1.0), 2.4);
  gl_FragColor = vec4(r * mix(color, vec3(1.0), f * 0.75), mix(0.3, 0.88, f));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
