import { Color3, Matrix, MeshBuilder, Quaternion, type Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import { createRng } from '../core/rng';
import { JULIAN_YEAR } from '../core/units';
import { eccentricAnomaly } from '../orbital-mechanics/ephemeris';
import type { V3 } from '../orbital-mechanics/kepler';
import { AU } from '../orbital-mechanics/orbits';

const TAU = 2 * Math.PI;
const COUNTS = [48, 96, 160] as const;

/** Synthetic elements referenced to J2000, used exclusively by the renderer. */
export function sampleBelt(count: number, seed: number) {
  const random = createRng(seed);
  return Array.from({ length: count }, () => {
    const a = 2.1 + 1.2 * random();
    const e = Math.min(0.17, 1 - 2.1 / a, 3.3 / a - 1) * random();
    const node = random() * TAU;
    const inc = random() ** 2 * 0.35;
    const peri = random() * TAU;
    return {
      a, e, phase: random() * TAU, spin: TAU / (14400 + random() * 72000),
      radiusM: 1500 + random() ** 3 * 60000, rate: TAU / (JULIAN_YEAR * a ** 1.5),
      node, inc, peri,
    };
  });
}

export function beltPosition(body: ReturnType<typeof sampleBelt>[number], seconds: number): V3 {
  const E = eccentricAnomaly((body.phase + body.rate * seconds) % TAU, body.e);
  const x = body.a * AU * (Math.cos(E) - body.e);
  const y = body.a * AU * Math.sqrt(1 - body.e ** 2) * Math.sin(E);
  const along = x * Math.cos(body.peri) - y * Math.sin(body.peri);
  const across = x * Math.sin(body.peri) + y * Math.cos(body.peri);
  return [
    along * Math.cos(body.node) - across * Math.cos(body.inc) * Math.sin(body.node),
    along * Math.sin(body.node) + across * Math.cos(body.inc) * Math.cos(body.node),
    across * Math.sin(body.inc),
  ];
}

export function createAsteroidBelt(scene: Scene) {
  const groups = [new Color3(0.32, 0.30, 0.29), new Color3(0.45, 0.36, 0.30), new Color3(0.48, 0.46, 0.42)].map((color, index) => {
    const mesh = MeshBuilder.CreateIcoSphere('asteroid-belt-' + index, { subdivisions: 2, flat: true }, scene);
    mesh.updateMeshPositions((v) => {
      for (let i = 0; i < v.length; i += 3) {
        const x = v[i]!, y = v[i + 1]!, z = v[i + 2]!;
        const r = 1 + 0.13 * Math.sin(7 * x + index) * Math.cos(5 * z - 3 * y);
        v[i] = x * r; v[i + 1] = y * r * 0.72; v[i + 2] = z * r * 0.85;
      }
    });
    const material = new StandardMaterial('asteroid-rock-' + index, scene);
    material.diffuseColor = color;
    material.specularColor = Color3.Black();
    material.emissiveColor = color.scale(0.16);
    mesh.material = material;
    mesh.isPickable = false;
    mesh.renderingGroupId = 1;
    mesh.alwaysSelectAsActiveMesh = true;
    const matrices = new Float32Array(COUNTS[2] * 16);
    mesh.thinInstanceSetBuffer('matrix', matrices, 16, false);
    mesh.setEnabled(false);
    return { mesh, matrices, bodies: sampleBelt(COUNTS[2], 1801 + index) };
  });
  let level = 2;
  let lastStamp = NaN;
  let lastRadius = NaN;
  const position = new Vector3(), scale = new Vector3(), rotation = new Quaternion(), matrix = Matrix.Identity();
  return {
    setQuality(next: number) { level = next; lastStamp = NaN; },
    update(seconds: number, origin: V3, radiusPerPixel: number, visible: boolean) {
      // Render only in the system overview. Physical-size samples are subpixel at this distance.
      const count = COUNTS[level] ?? COUNTS[1];
      const stamp = Math.floor(seconds / 60) * 60;
      for (const { mesh, matrices, bodies } of groups) {
        mesh.setEnabled(visible);
        if (!visible) continue;
        mesh.position.set(-origin[0], -origin[2], -origin[1]);
        if (stamp === lastStamp && radiusPerPixel === lastRadius) continue;
        mesh.thinInstanceCount = count;
        for (let i = 0; i < count; i++) {
          const body = bodies[i]!;
          const [x, y, z] = beltPosition(body, stamp);
          position.set(x, z, y);
          scale.setAll(Math.max(body.radiusM, radiusPerPixel * (0.7 + body.radiusM / 85000)));
          Quaternion.RotationYawPitchRollToRef(body.spin * stamp % TAU, body.inc, body.node, rotation);
          Matrix.ComposeToRef(scale, rotation, position, matrix);
          matrix.copyToArray(matrices, i * 16);
        }
        mesh.thinInstanceBufferUpdated('matrix');
      }
      if (visible) { lastStamp = stamp; lastRadius = radiusPerPixel; }
    },
  };
}
