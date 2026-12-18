import { Constants, MeshBuilder, type Scene, ShaderMaterial, type TransformNode, Vector3 } from '@babylonjs/core';
import { atmosphericAppearance } from '../atmosphere/aerodynamics';

const vertex = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 world;
uniform mat4 worldViewProjection;
varying vec3 vPosition;
varying vec3 vCenter;
varying vec2 vUV;
void main() {
  vPosition = (world * vec4(position, 1.0)).xyz;
  vCenter = world[3].xyz;
  vUV = uv;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}
`;

const fragment = `
precision highp float;
varying vec3 vPosition;
varying vec3 vCenter;
varying vec2 vUV;
uniform vec3 cameraPosition;
uniform vec3 velocityDir;
uniform vec3 levels;
uniform float age;
void main() {
  vec3 radial = normalize(vPosition - vCenter);
  vec3 view = normalize(cameraPosition - vPosition);
  float leading = dot(radial, velocityDir);
  // A luz e a esteira se orientam pelo escoamento relativo, inclusive quando o estágio gira.
  float rim = 1.0 - abs(dot(radial, view));
  float cover = smoothstep(0.08, 0.74, rim) * (1.0 - smoothstep(0.91, 1.0, rim));
  float band = smoothstep(-0.26, 0.04, leading) * (1.0 - smoothstep(0.33, 0.71, leading));
  float bow = smoothstep(0.08, 0.86, leading);
  float tail = smoothstep(0.03, 0.77, -leading);
  float shear = sin(vUV.x * 44.0 + vUV.y * 13.0 + sin(vUV.x * 15.0 - age * 9.0));
  float striation = 0.65 + 0.35 * shear * shear;
  float haze = levels.x * band * 0.36 + levels.y * tail * striation * 0.16;
  float glow = levels.z * (bow * 0.72 + tail * striation * 0.22);
  vec3 cold = vec3(0.66, 0.82, 0.95);
  vec3 hot = mix(vec3(1.0, 0.28, 0.05), vec3(1.0, 0.83, 0.46), bow * levels.z);
  gl_FragColor = vec4(mix(cold, hot, glow / max(0.001, glow + haze)), cover * min(0.64, glow + haze));
}
`;

/** Camada translúcida na dianteira e na esteira, separada da exaustão do motor. */
export function createAirSheath(scene: Scene, body: TransformNode, center: Vector3, diameter: number, length: number, group: number) {
  const mesh = MeshBuilder.CreateSphere('air-sheath', { segments: 20, diameter: 1 }, scene);
  mesh.parent = body;
  mesh.position.copyFrom(center);
  mesh.scaling.set(diameter * 1.30, length * 1.14, diameter * 1.30);
  mesh.isPickable = false;
  mesh.renderingGroupId = group;
  const material = new ShaderMaterial('air-sheath', scene, { vertexSource: vertex, fragmentSource: fragment }, {
    attributes: ['position', 'uv'],
    uniforms: ['world', 'worldViewProjection', 'cameraPosition', 'velocityDir', 'levels', 'age'],
    needAlphaBlending: true,
  });
  material.disableDepthWrite = true;
  material.alphaMode = Constants.ALPHA_COMBINE;
  mesh.material = material;
  mesh.setEnabled(false);
  const direction = Vector3.Up();
  const levels = Vector3.Zero();
  let age = 0;

  return (altitude: number, velocity: { x: number; y: number; z: number }, descending: boolean, dt: number) => {
    const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
    const { compression, wake, heating } = atmosphericAppearance(altitude, speed, descending);
    if (speed > 0.001) direction.set(velocity.x / speed, velocity.y / speed, velocity.z / speed);
    const response = 1 - Math.exp(-5 * Math.min(dt, 1));
    levels.addInPlaceFromFloats((compression - levels.x) * response, (wake - levels.y) * response, (heating - levels.z) * response);
    mesh.setEnabled(Math.max(levels.x, levels.y, levels.z) > 0.014);
    if (!mesh.isEnabled()) return;
    age += Math.min(dt, 0.15);
    material.setVector3('levels', levels);
    material.setVector3('velocityDir', direction);
    material.setFloat('age', age);
  };
}
