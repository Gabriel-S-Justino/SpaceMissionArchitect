import { describe, expect, it } from 'vitest';
import { ArcRotateCamera, NullEngine, Scene, StandardMaterial, Vector3 } from '@babylonjs/core';
import { fromOrbitalFrame, intoOrbitalFrame, orbitalCamera, orbitalBasis } from '../core/orbitalHandoff';
import { smootherStep, transitFrame, transitionPlan } from '../core/transitionPlan';
import { createTransitScene } from '../scenes/transitScene';
import { SceneTransitionDirector } from '../core/SceneTransitionDirector';
import { findVehicle } from '../catalog';
import type { MaterialLibrary } from '../entities/materials';

describe('transições por contexto', () => {
  it.each([
    ['start','probe-hangar-leo-climate','arrival'],
    ['probe-hangar-leo-climate','rocket-hangar','corridor'],
    ['rocket-hangar','orbit-planning','console'],
    ['orbit-planning','briefing-leo-climate','console'],
    ['briefing-leo-climate','launch-pad-1-0','rollout'],
    ['launch-pad-1-0','orbit-ops','orbital'],
    ['orbit-ops','start','debrief'],
    ['launch-pad-1-0','launch-pad-1-1','cut'],
    ['orbit-ops','orbit-ops','cut'],
  ])('%s → %s: %s', (from,to,kind) => expect(transitionPlan(from,to).kind).toBe(kind));
  it('não confunde a passagem a operações com um transporte terrestre', () => {
    expect(transitionPlan('launch-pad-1-0','orbit-ops').duration).toBe(0);
  });
  it('oculta somente as duas fronteiras e não o percurso', () => {
    expect(transitFrame(0).occlusion).toBe(0);
    expect(transitFrame(0.25).occlusion).toBe(1);
    expect(transitFrame(0.5)).toMatchObject({phase:'transit',occlusion:0});
    expect(transitFrame(0.75).occlusion).toBe(1);
    expect(transitFrame(1).occlusion).toBe(0);
  });
  it('interpola monotonamente, sem overshoot e com derivada quase nula nos extremos', () => {
    expect(smootherStep(-1)).toBe(0); expect(smootherStep(2)).toBe(1);
    for(let i=1;i<=100;i++) expect(smootherStep(i/100)).toBeGreaterThanOrEqual(smootherStep((i-1)/100));
    expect(smootherStep(0.001)).toBeLessThan(1e-7);
    expect(1-smootherStep(0.999)).toBeLessThan(1e-7);
  });
});

describe('handoff da ascensão', () => {
  it('preserva os componentes relativos ao plano orbital entre referenciais diferentes', () => {
    const offset:[number,number,number]=[24,35,-17];
    const local=intoOrbitalFrame(offset,[0,6578000,0],[7600,0,0]);
    const transformed=fromOrbitalFrame(local,[3300000,0,5700000],[0,7600,0]);
    expect(intoOrbitalFrame(transformed,[3300000,0,5700000],[0,7600,0])).toEqual(expect.arrayContaining(local.map(v=>expect.closeTo(v,8))));
    expect(Math.hypot(...transformed)).toBeCloseTo(Math.hypot(...offset),8);
  });
  it('trata bases degeneradas sem valores não finitos', () => {
    expect(orbitalBasis([0,0,0],[0,0,0]).flat().every(Number.isFinite)).toBe(true);
  });
  it('preserva um enquadramento local e limita câmeras extremas de solo e embarcadas', () => {
    expect(orbitalCamera([20,10,30],0.8)).toEqual({offset:[20,10,30],fov:0.8});
    expect(Math.hypot(...orbitalCamera([1e6,1e7,0],0.001).offset)).toBeCloseTo(320);
    expect(Math.hypot(...orbitalCamera([0,1,0],1.2).offset)).toBeCloseTo(10);
    expect(orbitalCamera([NaN,0,0],NaN).fov).toBe(0.8);
  });
});

describe('percurso em tempo real e descarte', () => {
  it('a câmera atravessa o corredor e o portão se abre antes de cruzá-lo', () => {
    const engine=new NullEngine();
    const path=createTransitScene(engine,transitionPlan('probe-hangar-leo-climate','rocket-hangar'));
    const position=path.scene.activeCamera!.position.clone();
    path.sample(0.5);
    const doors=path.scene.meshes.filter(m=>m.name==='sliding-door');
    expect(doors.every(d=>Math.abs(d.position.x)>4)).toBe(true);
    expect(path.scene.activeCamera!.position.z).toBeGreaterThan(position.z+15);
    path.sample(1);
    expect(path.scene.activeCamera!.position.z).toBeGreaterThan(40);
    path.dispose();
    expect(engine.scenes).toHaveLength(0);
    engine.dispose();
  });
  it('transporta o lançador escolhido sobre a via', () => {
    const engine=new NullEngine();
    const path=createTransitScene(engine,transitionPlan('briefing-leo-climate','launch-pad-1-0'),findVehicle('falcon-9'),scene=>{
      const mat=new StandardMaterial('test-rocket',scene);
      return {get:()=>mat,variant:()=>mat} as unknown as MaterialLibrary;
    });
    const carrier=path.scene.getMeshByName('rollout-carrier')!;
    const z=carrier.position.z;
    path.sample(0.7); expect(carrier.position.z).toBeGreaterThan(z+65);
    path.dispose(); expect(engine.scenes).toHaveLength(0);
    engine.dispose();
  });
  it('usa uma câmera de passagem real e fecha o portão após cancelar', () => {
    const engine=new NullEngine();
    const old=new Scene(engine), next=new Scene(engine);
    const a=new ArcRotateCamera('old',0,1,18,Vector3.Zero(),old);
    new ArcRotateCamera('next',0,1,18,Vector3.Zero(),next);
    const plan=transitionPlan('probe-hangar-leo-climate','rocket-hangar');
    const transit=createTransitScene(engine,plan);
    let door=0;
    const director=new SceneTransitionDirector(plan,old,next,transit,{style:{opacity:'0'}} as HTMLElement,()=>{},{
      position:new Vector3(0,2,27),outward:Vector3.Forward(),
      waypoints:[new Vector3(0,9.5,15),new Vector3(0,2,20)],setOpen:f=>{door=f;},
    });
    director.render(plan.duration*0.20);
    expect(old.activeCamera!.name).toBe('portal-transfer-camera');
    expect(door).toBeGreaterThan(0.9);
    director.dispose();
    expect(old.activeCamera).toBe(a); expect(door).toBe(0);
    expect(old.cameras).toHaveLength(1);
    old.dispose(); next.dispose(); engine.dispose();
  });
  it('pular/restaurar é idempotente e remove apenas a cena de ligação', () => {
    const engine=new NullEngine();
    const old=new Scene(engine), next=new Scene(engine);
    const makeCamera=(scene:Scene) => new ArcRotateCamera('camera',0,1,18,Vector3.Zero(),scene);
    const a=makeCamera(old); makeCamera(next);
    const plan=transitionPlan('probe-hangar-leo-climate','rocket-hangar');
    const transit=createTransitScene(engine,plan);
    const curtain={style:{opacity:'0'}} as HTMLElement;
    let finished=0;
    const director=new SceneTransitionDirector(plan,old,next,transit,curtain,()=>finished++);
    director.render(0.4); expect(a.radius).toBeLessThan(18);
    director.finish(); director.dispose(); director.dispose();
    expect(a.radius).toBe(18); expect(curtain.style.opacity).toBe('0');
    expect(finished).toBe(1); expect(engine.scenes).toHaveLength(2);
    old.dispose(); next.dispose(); engine.dispose();
  });
});
