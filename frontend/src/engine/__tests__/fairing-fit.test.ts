import { NullEngine, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import { describe, expect, it } from 'vitest';
import type { MissionId } from '../../types/catalog';
import { components, getVehicle } from '../catalog';
import { ProbeModel } from '../entities/probeModel';
import { buildRocket, fitPayload } from '../entities/rocketModel';
import type { MaterialLibrary } from '../entities/materials';
import { referenceConfig } from '../rules/presets';

const MISSIONS: MissionId[] = ['leo-climate', 'lunar-he3', 'jupiter-system'];
const VEHICLES = ['falcon-9', 'falcon-heavy', 'soyuz', 'new-glenn', 'sls', 'starship'];
/** Folga mínima entre a sonda e a parede interna da coifa (m), como a envoltória dinâmica das coifas reais. */
const MARGIN = 0.15;

function setup() {
  const scene = new Scene(new NullEngine());
  const mat = new StandardMaterial('m', scene);
  const mats = { get: () => mat, variant: () => mat } as unknown as MaterialLibrary;
  return { scene, mats };
}

/**
 * Monta o foguete e a sonda exatamente como a cena da plataforma (sonda presa ao suporte de carga, painéis
 * recolhidos) e mede o quanto cada canto das malhas visíveis da sonda passa da superfície interna da coifa.
 */
function worstExcess(vehicleId: string, missionId: MissionId) {
  const { scene, mats } = setup();
  const rocket = buildRocket(scene, mats, getVehicle(vehicleId));
  const probe = new ProbeModel(scene, mats, rocket.payload, missionId);
  probe.rebuild(referenceConfig(missionId).installed);
  probe.setDeployment(0);
  const scale = fitPayload(rocket, probe.root);
  const { baseY: base, len, dia, straightFraction, tipRadius } = rocket.fairingEnvelope!;
  const radius = dia / 2, top = base + len, cyl = base + len * straightFraction;
  const inner = (y: number) => (y < cyl ? radius : radius + (tipRadius - radius) * ((y - cyl) / (top - cyl))) - 0.08 - MARGIN;
  let worst = { name: '', excess: -Infinity, below: Infinity };
  for (const m of probe.root.getChildMeshes()) {
    if (!m.isVisible || !m.isEnabled()) continue;
    m.computeWorldMatrix(true);
    for (const c of m.getBoundingInfo().boundingBox.vectorsWorld) {
      const excess = Math.max(Math.hypot(c.x, c.z) - inner(c.y), c.y - (top - 0.3));
      if (excess > worst.excess) worst = { name: m.name, excess, below: worst.below };
      worst.below = Math.min(worst.below, c.y - base);
    }
  }
  scene.dispose();
  return { ...worst, scale };
}

describe('sonda recolhida cabe na coifa do lançador', () => {
  for (const missionId of MISSIONS) {
    for (const vehicleId of VEHICLES) {
      it(`${missionId} em ${vehicleId}`, () => {
        const w = worstExcess(vehicleId, missionId);
        expect(w.excess, `${w.name} passa ${w.excess.toFixed(2)} m da coifa`).toBeLessThan(0);
        // O bocal do motor principal pode descer até o adaptador de carga, não abaixo dele
        expect(w.below).toBeGreaterThan(-1.2);
        // A sonda só é reduzida o necessário (continua reconhecível dentro da coifa)
        expect(w.scale).toBeGreaterThan(0.6);
      });
    }
  }

  it.each([
    ['leo-climate', 'landsat-chamfer', 1],
    ['lunar-he3', 'lro-rounded', 2],
    ['jupiter-system', 'juno-hex', 3],
  ] as const)('modela o barramento e as asas de %s', (mission, profile, wings) => {
    const { scene, mats } = setup();
    const probe = new ProbeModel(scene, mats, undefined, mission);
    probe.rebuild(referenceConfig(mission).installed);
    expect(probe.root.getChildMeshes().some(mesh => mesh.name.endsWith(profile + '-body'))).toBe(true);
    expect(probe.root.getChildTransformNodes(false, node => /-wing\d+$/.test(node.name))).toHaveLength(wings);
    scene.dispose();
  });

  it.each([
    ['falcon-9', 70, [9, 1]], ['falcon-heavy', 70, [9, 1, 9, 9]], ['starship', 121, [33, 6]],
    ['soyuz', 46.2, [8, 4, 6, 6, 6, 6]], ['new-glenn', 98, [7, 2]], ['sls', 98, [4, 1, 1, 1]],
  ] as const)('preserva altura e bocais de %s', (vehicle, height, counts) => {
    const { scene, mats } = setup();
    const rocket = buildRocket(scene, mats, getVehicle(vehicle));
    expect(rocket.height).toBeCloseTo(height, 2);
    expect(rocket.enginePoints.map(point => point.node.getChildMeshes().filter(mesh => mesh.name.startsWith('bell-')).length))
      .toEqual([...counts]);
    if (vehicle === 'falcon-heavy') expect(rocket.diameter).toBeCloseTo(12.2, 2);
    scene.dispose();
  });

  it.each(MISSIONS)('instala, identifica e remove todo o catálogo em %s', mission => {
    const { scene, mats } = setup();
    const probe = new ProbeModel(scene, mats, undefined, mission);
    for (const bus of components.components.filter(spec => spec.mount === 'bus')) {
      const parts = components.components.filter(spec => spec.mount !== 'bus').flatMap(spec =>
        Array.from({ length: spec.maxInstances }, (_, index) => ({ instanceId: `${spec.id}-${index}`, componentId: spec.id })));
      const installed = [{ instanceId: 'bus', componentId: bus.id }, ...parts];
      probe.rebuild(installed);
      expect(probe.partNodes).toHaveLength(installed.length);
      const layout = probe.layout(installed);
      for (const inst of installed) {
        const part = probe.getPart(inst.instanceId)!;
        expect(part.node.getChildMeshes().some(mesh => mesh.metadata?.instanceId === inst.instanceId)).toBe(true);
        const cell = layout.get(inst.instanceId)?.cell;
        if (cell) for (const axis of ['x', 'y', 'z'] as const) {
          expect(2 * part.extent[axis] * part.node.scaling.x, `${inst.instanceId} no eixo ${axis}`).toBeLessThanOrEqual(cell[axis] + 1e-8);
        }
      }
      for (const fraction of [0, 0.25, 0.5, 0.75, 1]) {
        probe.setDeployment(fraction);
        const firstWings = probe.root.getChildTransformNodes(false, node => node.name.endsWith('-wing1'));
        const bounds = firstWings.map(wing => {
          const points = wing.getChildMeshes().flatMap(mesh => {
            mesh.computeWorldMatrix(true);
            return mesh.getBoundingInfo().boundingBox.vectorsWorld.map(v => v.z);
          });
          return [Math.min(...points), Math.max(...points)] as const;
        }).sort((a, b) => a[0] - b[0]);
        expect(bounds).toHaveLength(3);
        bounds.slice(1).forEach(([min], index) => expect(min).toBeGreaterThan(bounds[index]![1]));
      }
      for (const part of parts.slice().reverse()) probe.remove(part.instanceId);
      expect(probe.partNodes.map(part => part.instanceId)).toEqual(['bus']);
      expect(probe.hasDeployables).toBe(false);
    }
    scene.dispose();
  });

  it.each(MISSIONS)('preserva a escala e as estações de %s na remontagem', mission => {
    const { scene, mats } = setup();
    const probe = new ProbeModel(scene, mats, undefined, mission);
    const installed = referenceConfig(mission).installed;
    probe.rebuild(installed);
    probe.relayout(installed);
    for (const part of probe.partNodes) {
      expect(part.node.scaling.asArray(), part.componentId).toEqual([1,1,1]);
      expect(part.node.position.equals(part.mount)).toBe(true);
      expect(part.normal.length()).toBeCloseTo(1);
    }
    for (const wing of probe.root.getChildTransformNodes(false, n => /-wing\d+$/.test(n.name))) {
      expect(wing.scaling.z).toBe(1);
    }
    scene.dispose();
  });

  it('estendidos, os painéis abrem para fora do barramento', () => {
    const { scene, mats } = setup();
    const probe = new ProbeModel(scene, mats);
    probe.rebuild(referenceConfig('leo-climate').installed);
    const span = (d: number) => {
      probe.setDeployment(d);
      let max = 0;
      for (const m of probe.root.getChildMeshes()) { m.computeWorldMatrix(true); for (const c of m.getBoundingInfo().boundingBox.vectorsWorld) max = Math.max(max, Math.abs(c.x)); }
      return max;
    };
    expect(probe.hasSolarArrays).toBe(true);
    expect(span(1)).toBeGreaterThan(span(0) + 2);
    expect(Vector3.Zero()).toBeTruthy();
  });
});

it.each(MISSIONS)('reutiliza peças compatíveis e descarta as removidas em %s', mission => {
  const { scene, mats } = setup();
  const probe = new ProbeModel(scene, mats, undefined, mission);
  const installed = referenceConfig(mission).installed;
  probe.rebuild(installed);
  const original = probe.partNodes;
  const count = scene.meshes.length;
  probe.rebuild(installed);
  for (const part of original) expect(probe.getPart(part.instanceId)?.node).toBe(part.node);
  expect(scene.meshes.length).toBe(count);
  const removed = original.at(-1)!;
  probe.rebuild(installed.filter(i => i.instanceId !== removed.instanceId));
  expect(removed.node.isDisposed()).toBe(true);
  probe.rebuild(installed);
  expect(scene.meshes.length).toBe(count);
  scene.getEngine().dispose();
});
