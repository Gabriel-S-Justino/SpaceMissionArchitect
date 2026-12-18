import { Color3, Constants, FresnelParameters, MeshBuilder, type Scene, StandardMaterial, type TransformNode, Vector3 } from '@babylonjs/core';
import { atmosphericAppearance } from '../atmosphere/aerodynamics';

/** Contorno de compressão e brilho de entrada, independente das plumas dos motores. */
export function createAirSheath(scene: Scene, body: TransformNode, center: Vector3, diameter: number, length: number, group: number) {
  const mesh = MeshBuilder.CreateSphere('air-sheath', { segments: 16, diameter: 1 }, scene);
  mesh.parent = body;
  mesh.position.copyFrom(center);
  mesh.scaling.set(diameter * 1.16, length * 1.08, diameter * 1.16);
  mesh.isPickable = false;
  mesh.renderingGroupId = group;
  const material = new StandardMaterial('air-sheath', scene);
  material.disableLighting = true;
  material.disableDepthWrite = true;
  material.alphaMode = Constants.ALPHA_ADD;
  material.opacityFresnelParameters = new FresnelParameters({ leftColor: Color3.Black(), rightColor: Color3.White(), power: 2 });
  const cool = new Color3(0.43, 0.69, 0.92), hot = new Color3(1.0, 0.25, 0.035);
  mesh.material = material;
  mesh.setEnabled(false);
  return (altitude: number, speed: number, descending: boolean) => {
    const { compression, heating } = atmosphericAppearance(altitude, speed, descending);
    const on = Math.max(compression, heating) > 0.018;
    mesh.setEnabled(on);
    if (!on) return;
    Color3.LerpToRef(cool, hot, heating, material.emissiveColor);
    material.alpha = Math.max(compression * 0.24, heating * 0.42);
  };
}
