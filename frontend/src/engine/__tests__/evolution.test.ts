import { describe, expect, it } from 'vitest';
import { createCrewBehavior } from '../entities/crewBehavior';
import { beltPosition, sampleBelt } from '../scenes/asteroidBelt';
import { AU } from '../orbital-mechanics/orbits';
import { missionAdvice } from '../../features/advisor/advisorRules';
import { findVehicle, getMission } from '../catalog';
import { defaultPlan } from '../rules/mission-profile';
import { referenceConfig } from '../rules/presets';
import { validateMission } from '../rules/validation';
import { LaunchController } from '../simulation/launchController';
import { atmosphericAppearance, detachedDragFactor, dynamicPressure } from '../atmosphere/aerodynamics';

describe('integração da evolução do simulador', () => {
  it('propaga uma população reproduzível no cinturão principal', () => {
    const population = sampleBelt(160, 18);
    expect(population).toEqual(sampleBelt(160, 18));
    expect(population).not.toEqual(sampleBelt(160, 19));
    for (const body of population) {
      for (const time of [0, 1e8, 2e8]) {
        const r = Math.hypot(...beltPosition(body, time)) / AU;
        expect(r).toBeGreaterThanOrEqual(2.1);
        expect(r).toBeLessThanOrEqual(3.3);
      }
    }
  });

  it('respeita a zona de movimento dos equipamentos e usa estações adjacentes', () => {
    const worker = createCrewBehavior('walk', 11, 4);
    for (let i = 0; i < 500; i++) expect(worker.update(1 / 60, true)).toBe('stand');
    const states = Array.from({ length: 600 }, () => worker.update(1 / 60, false));
    expect(states).toContain('walk');
    expect(worker.nextStation).toBe(1);
    worker.arrive();
    expect(worker.nextStation).toBeLessThanOrEqual(2);
  });

  it('prioriza uma tarefa durante a montagem e respeita o bloqueio de segurança', () => {
    const operator = createCrewBehavior('stand', 31, 0, [
      { activity: 'inspect', seconds: 6 },
      { activity: 'console', seconds: 8, priority: 'assembly' },
    ]);
    const observer = createCrewBehavior('stand', 59, 0, [{ activity: 'clipboard', seconds: 6 }]);
    expect(operator.update(0.1, false, true)).toBe('console');
    expect(observer.update(0.1, false, true)).toBe('stand');
    expect(operator.update(0.1, true, true)).toBe('stand');
    expect(operator.update(0.1, false, true)).toBe('console');
  });

  it('a Lia informa automaticamente e contextualiza a trajetória de cada missão', () => {
    const missions = ['leo-climate', 'lunar-he3', 'jupiter-system'] as const;
    const messages = missions.map(id => {
      const config = referenceConfig(id);
      const plan = defaultPlan(getMission(id));
      expect(missionAdvice('mission-select', id, config, null, plan)).toBeNull();
      expect(missionAdvice('launch-pad', id, config, null, plan)).toMatch(/pressão dinâmica/i);
      return missionAdvice('flight', id, config, null, plan);
    });
    expect(new Set(messages).size).toBe(3);
  });

  it('reduz a assinatura atmosférica com a altitude e a pressão', () => {
    expect(dynamicPressure(1.225, 100)).toBeCloseTo(6125);
    expect(atmosphericAppearance(8000, 310, false).compression).toBeGreaterThan(0.2);
    expect(atmosphericAppearance(80000, 310, false).compression).toBeLessThan(0.01);
    expect(atmosphericAppearance(12000, 850, false).wake).toBeGreaterThan(0.3);
    expect(atmosphericAppearance(100000, 850, false).wake).toBeLessThan(0.01);
    expect(atmosphericAppearance(0, 0, false).wake).toBe(0);
    expect(atmosphericAppearance(36000, 2400, true).heating).toBeGreaterThan(0.1);
    expect(atmosphericAppearance(36000, 2400, false).heating).toBe(0);
    expect(atmosphericAppearance(180000, 2400, true).heating).toBeLessThan(0.001);
    expect(detachedDragFactor(22000, 3.66, 41, 0)).toBeGreaterThan(detachedDragFactor(22000, 3.66, 41, 1));
  });

  it.each([[30, 1], [60, 5], [144, 20]])('registra ignição e falha uma vez a %i FPS e %i×', (fps, warp) => {
    const mission = getMission('leo-climate');
    const config = referenceConfig(mission.id);
    const vehicle = findVehicle('falcon-9')!;
    const plan = defaultPlan(mission);
    const validation = validateMission({ mission, config, vehicleId: vehicle.id, plan, assistance: 'iniciante' });
    const ctrl = new LaunchController({ mission, config, vehicle, plan, validation, profile: validation.context.profile, seed: 1, attempt: 1 });
    Object.assign(ctrl, { ignitionFailure: true, issues: [] });
    ctrl.startProcedures();
    for (let i = 0; i < 12 * fps; i++) ctrl.tick(1 / fps);
    ctrl.confirmLaunch();
    ctrl.setTimeWarp(warp);
    for (let i = 0; i < 12 * fps; i++) ctrl.tick(1 / fps);
    const events = ctrl.flightEvents.map(e => e.id);
    expect(events.filter(e => e === 'ignition')).toHaveLength(1);
    expect(events.filter(e => e === 'fail-ignition')).toHaveLength(1);
    expect(events).not.toContain('liftoff');
    expect(ctrl.sim.t).toBeCloseTo(1.6, 8);
    expect(ctrl.flightOutcome).toBe('pad-abort');
  });
});
