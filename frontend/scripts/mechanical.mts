/** Exporta triângulos no referencial da sonda, sem texturas ou escala da coifa. */
import { NullEngine, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import { ProbeModel } from '../src/engine/entities/probeModel';
import { referenceConfig } from '../src/engine/rules/presets';
import { getComponent } from '../src/engine/catalog';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { MaterialLibrary } from '../src/engine/entities/materials';

const engine = new NullEngine();
for (const mission of ['leo-climate','lunar-he3','jupiter-system'] as const) {
  const scene = new Scene(engine);
  const mat = new StandardMaterial('test',scene);
  const probe = new ProbeModel(scene,{get:()=>mat,variant:()=>mat} as unknown as MaterialLibrary,undefined,mission);
  probe.rebuild(referenceConfig(mission).installed);
  for (let step=0; step<=40; step++) {
    probe.setDeployment(step/40);
    const parts = probe.partNodes.filter(part => {
      const kind = getComponent(part.componentId).mount;
      return kind !== 'skin' && (!step || kind === 'wing' || kind === 'boom');
    }).map(part => {
      const meshes = part.node.getChildMeshes().filter(m=>m.isEnabled() && m.isVisible && m.getTotalVertices()).map(mesh=>{
        const matrix = mesh.computeWorldMatrix(true);
        const coords = mesh.getVerticesData('position')!;
        const points = [];
        for (let i=0; i<coords.length; i+=3) points.push(Vector3.TransformCoordinates(Vector3.FromArray(coords,i),matrix).asArray());
        return [points,Array.from(mesh.getIndices()!)];
      });
      return [part.instanceId,part.componentId,meshes];
    });
    writeFileSync(join(process.argv[2],mission+'-'+step+'.json'),JSON.stringify(parts));
  }
  scene.dispose();
}
engine.dispose();
