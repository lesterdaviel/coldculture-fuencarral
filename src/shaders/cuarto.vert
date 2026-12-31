attribute vec4 cuarto; // ancho, alto, hueco, semilla
uniform vec3 uLuz[HUECOS];
flat varying vec3 vLuz;
varying vec2 vUv;
varying vec3 vRayo;
flat varying vec4 vCuarto;
#include <common>
#include <fog_pars_vertex>

void main() {
  vUv = uv;
  vCuarto = cuarto;
  vLuz = uLuz[int(cuarto.z + 0.5)];
  vec4 mundo = modelMatrix * vec4(position, 1.0);
  // La maqueta usa cámara ortográfica: allí todos los rayos son paralelos al eje de la vista
  vec3 d = isPerspectiveMatrix(projectionMatrix) ? mundo.xyz - cameraPosition
    : -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec3 n = normalize(mat3(modelMatrix) * normal), t = cross(vec3(0.0, 1.0, 0.0), n);
  vRayo = vec3(dot(d, t), d.y, -dot(d, n)); // z positiva = hacia dentro de la casa
  vec4 mvPosition = viewMatrix * mundo;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
