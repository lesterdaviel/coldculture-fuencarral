uniform mat4 textureMatrix;
varying vec4 vProy;
varying vec3 vMundo;

void main() {
  vProy = textureMatrix * vec4(position, 1.0);
  vMundo = (modelMatrix * vec4(position, 1.0)).xyz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
