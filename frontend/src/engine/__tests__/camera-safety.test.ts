import { afterEach, describe, expect, it } from 'vitest';
import { ArcRotateCamera, MeshBuilder, NullEngine, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import { applyCameraSafety, briefingEnvelope, fitCameraFov, fitRocketFov, guardArcCamera, insideCameraBox, meshCameraBox, probeHangarEnvelope, rocketHangarEnvelope, segmentBoxEntry, TransitCameraSafety, type CameraEnvelope } from '../core/cameraSafety';
import { smootherStep, transitionPlan } from '../core/transitionPlan';
import { launchVehicles } from '../catalog';
import { buildRocket } from '../entities/rocketModel';
import { createTransitScene } from '../scenes/transitScene';
import type { MaterialLibrary } from '../entities/materials';

let engine: NullEngine | undefined;
afterEach(() => { engine?.dispose(); engine = undefined; });
const newScene = () => { engine = new NullEngine(); return new Scene(engine); };
const dummyMaterials = (scene: Scene) => {
  const m = new StandardMaterial('test', scene);
  return { get: () => m, variant: () => m } as unknown as MaterialLibrary;
};
function setupCamera(scene: Scene, bounds: CameraEnvelope, minRadius: number, radius: number, alpha: number, beta: number, target: Vector3) {
  const c = new ArcRotateCamera('camera', alpha, beta, radius, target, scene);
  c.lowerRadiusLimit = minRadius; c.upperRadiusLimit = 10000;
  c.lowerBetaLimit = 0.15; c.upperBetaLimit = Math.PI / 2 - 0.02;
  guardArcCamera(scene, c, bounds);
  return c;
}

describe('confinamento do centro óptico', () => {
  it.each([
    ['sonda', probeHangarEnvelope(40, 50, 18), 4],
    ['lançador', rocketHangarEnvelope(120, 140, 143), 20],
    ['briefing', briefingEnvelope(200), 4],
  ] as const)('%s: zoom, rotação, inclinação e deslocamento extremos', (_, bounds, minRadius) => {
    const scene = newScene();
    const c = setupCamera(scene, bounds, minRadius, 10, 0, 1.2, new Vector3(0, 4, 0));
    // Inclui alvos arbitrariamente deslocados, todos os quadrantes e os dois extremos de beta.
    for (const t of [new Vector3(0, 4, 0), new Vector3(-200, 200, 200), new Vector3(200, -200, -200)]) {
      for (let i = 0; i < 72; i++) for (const beta of [0, 0.15, 0.8, 1.32, Math.PI / 2, Math.PI]) {
        c.target.copyFrom(t); c.alpha = i * Math.PI / 36; c.beta = beta; c.radius = 10000;
        applyCameraSafety(c);
        expect(insideCameraBox(c.position, bounds, 1e-5)).toBe(true);
        expect(c.radius).toBeGreaterThanOrEqual(minRadius - 0.002);
      }
    }
  });
  it.each(launchVehicles.vehicles)('enquadra $id dentro do hangar após o cálculo automático e dolly', v => {
    const scene = newScene();
    const rocket = buildRocket(scene, dummyMaterials(scene), v);
    const h = rocket.height + 2;
    const bounds = rocketHangarEnvelope(120, 140, 143);
    const c = setupCamera(scene, bounds, 20, h * 0.62 / Math.tan(0.4), -Math.PI / 2.3, 1.32, new Vector3(0, h / 2, 0));
    const desiredR = h * 0.62 / Math.tan(0.4);
    c.fov = Math.max(fitCameraFov(desiredR, c.radius), fitRocketFov(h, c));
    expect(insideCameraBox(c.position, bounds)).toBe(true);
    // Ponta e base reais ficam dentro do frustum vertical, não apenas o alvo.
    const forward = c.target.subtract(c.position).normalize();
    const cameraRight = Vector3.Cross(Vector3.Up(), forward).normalize();
    const cameraUp = Vector3.Cross(forward, cameraRight).normalize();
    for (const point of [Vector3.Zero(), new Vector3(0, h, 0)]) {
      const delta = point.subtract(c.position);
      expect(Vector3.Dot(delta, forward)).toBeGreaterThan(0);
      expect(Math.abs(Vector3.Dot(delta, cameraUp) / Vector3.Dot(delta, forward))).toBeLessThan(Math.tan(c.fov / 2));
    }
    const r = c.radius, a = c.alpha;
    for(let i=0;i<=100;i++) { c.radius = r * (1 - .12 * i/100); c.alpha = a + .11*i/100; applyCameraSafety(c); expect(insideCameraBox(c.position, bounds)).toBe(true); }
    rocket.dispose();
  });
  it.each(launchVehicles.vehicles)('briefing de $id não sai do piso de 200×200 m', v => {
    const scene = newScene(); const rocket = buildRocket(scene, dummyMaterials(scene), v);
    const h = rocket.height; const bounds = briefingEnvelope(200);
    const c = setupCamera(scene, bounds, 4, Math.max(40,h*1.3), -Math.PI/2.1, 1.25, new Vector3(8,Math.max(3,h*.25),12));
    expect(insideCameraBox(c.position,bounds)).toBe(true);
    rocket.dispose();
  });
  it('aplica a restrição depois dos inputs em um quadro real do Babylon', () => {
    const scene = newScene(), bounds = rocketHangarEnvelope(120,140,143);
    const c = setupCamera(scene,bounds,20,140,-Math.PI/2.3,1.32,new Vector3(0,35,0));
    c.radius = 300; c.inertialAlphaOffset = 1; c.inertialRadiusOffset = -200;
    scene.render();
    expect(insideCameraBox(c.position,bounds)).toBe(true);
  });
});

describe('detecção de estruturas e percurso contínuo', () => {
  it('detecta parede fina mesmo se um quadro saltar para o lado oposto', () => {
    const scene = newScene(); const wall = MeshBuilder.CreateBox('wall',{width: 0.1,height: 10,depth: 10},scene);
    const b = meshCameraBox(wall), start = new Vector3(-5,0,0), end = new Vector3(5,0,0);
    expect(segmentBoxEntry(start,end,b,0.35)).toBeCloseTo(0.46,8);
    const safety = new TransitCameraSafety([wall],[]); const p = Vector3.Zero();
    safety.move(start,p); safety.move(end,p);
    expect(p.x).toBeLessThan(-0.39);
    expect(insideCameraBox(p,b,0.35)).toBe(false);
    expect(segmentBoxEntry(new Vector3(-5,7,0),new Vector3(5,7,0),b,0.35)).toBeNull();
  });
  const routes = [
    { id:'arrival', from:'start', to:'probe-hangar-leo-climate' },
    { id:'corridor', from:'probe-hangar-leo-climate', to:'rocket-hangar' },
    { id:'corridor-reverse', from:'rocket-hangar', to:'probe-hangar-leo-climate' },
    { id:'console', from:'rocket-hangar', to:'orbit-planning' },
    { id:'console-reverse', from:'orbit-planning', to:'briefing-leo-climate' },
    { id:'debrief', from:'orbit-ops', to:'start' },
    ...launchVehicles.vehicles.flatMap(vehicle => [
      { id:`rollout-${vehicle.id}`, from:'briefing-leo-climate', to:'launch-pad-1-0', vehicle },
      { id:`rollout-reverse-${vehicle.id}`, from:'launch-pad-1-0', to:'briefing-leo-climate', vehicle },
    ]),
  ];
  it.each(routes)('$id: 1.001 posições livres e sem parada do percurso', route => {
    engine = new NullEngine();
    const plan=transitionPlan(route.from,route.to);
    const tr=createTransitScene(engine,plan,'vehicle' in route ? route.vehicle : undefined,dummyMaterials);
    const solid = tr.scene.meshes.filter(m => /^(integration-building|building-roof|service-annex|industrial-bay|facade-column|bay-frame|bay-lintel|roof-machinery|corridor-floor|corridor-ceiling|corridor-end|corridor-start|corridor-wall|wall-protection|utility-cabinet|portal-column|portal-beam|door-header|sliding-door|door-side|street-light-pole|perimeter-post|perimeter-rail|service-gate)/.test(m.name));
    const fixed = solid.filter(m => m.name !== 'sliding-door').map(meshCameraBox);
    const moving = solid.filter(m => m.name === 'sliding-door');
    for(let i=0;i<=1000;i++) {
      tr.sample(i/1000); const p=tr.scene.activeCamera!.position;
      const boxes=[...fixed,...moving.map(meshCameraBox)];
      expect(boxes.some(b => insideCameraBox(p,b,.34)),`colisão em ${route.id} @ ${i}`).toBe(false);
      const x=smootherStep(i/1000), q=plan.reverse?1-x:x;
      const expectedZ=plan.kind==='arrival'||plan.kind==='rollout'?17+145*q:3+44*q;
      expect(p.z,`percurso interrompido em ${route.id} @ ${i}`).toBeCloseTo(expectedZ,5);
    }
    tr.dispose();
  });
});
