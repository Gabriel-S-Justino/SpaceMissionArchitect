import { describe, expect, it, vi } from 'vitest';
import { nBodyDerivative, propagate, rk4Step } from '../physics/integrator';

describe('integrador RK4', () => {
  it('limita o último passo à duração e não avalia a derivada após o término', () => {
    const derivative = vi.fn(() => Float64Array.of(1, 0, 0));
    const points = propagate(derivative, Float64Array.of(0, 0, 0), 2.5, 1);
    expect(points.map(point => point[0])).toEqual([0, 1, 2, 2.5]);
    expect(points[3]![1]).toBeCloseTo(2.5, 14);
    expect(derivative).toHaveBeenCalledTimes(12);
    expect(propagate(derivative, Float64Array.of(0, 0, 0), 2.5, 1, 2).map(point => point[0])).toEqual([0, 2]);
  });

  it('para duração zero só devolve o estado inicial', () => {
    const derivative = vi.fn(() => Float64Array.of(0, 0, 0));
    expect(propagate(derivative, Float64Array.of(1, 2, 3), 0, 1)).toEqual([[0, 1, 2, 3]]);
    expect(derivative).not.toHaveBeenCalled();
  });

  it('não perde duração subnormal nem repete a amostra final por arredondamento', () => {
    const derivative = vi.fn(() => Float64Array.of(0, 0, 0));
    const state = Float64Array.of(1, 2, 3);
    expect(propagate(derivative, state, Number.MIN_VALUE, 2).map(point => point[0])).toEqual([0, Number.MIN_VALUE]);
    expect(derivative).toHaveBeenCalledTimes(4);
    derivative.mockClear();
    expect(propagate(derivative, state, 0.30000000000000004, 0.1).map(point => point[0]))
      .toEqual([0, 0.1, 0.2, 0.30000000000000004]);
    expect(derivative).toHaveBeenCalledTimes(12);
  });

  it('rejeita duração, passo e intervalo de amostragem inválidos', () => {
    const derivative = () => Float64Array.of(0, 0, 0);
    const state = Float64Array.of(0, 0, 0);
    for (const duration of [-1, NaN, Infinity]) expect(() => propagate(derivative, state, duration, 1)).toThrow(RangeError);
    for (const dt of [0, -1, NaN, Infinity]) expect(() => propagate(derivative, state, 1, dt)).toThrow(RangeError);
    for (const every of [0, -1, 1.5, NaN, Infinity]) expect(() => propagate(derivative, state, 1, 1, every)).toThrow(RangeError);
    expect(() => propagate(derivative, state, 1, Number.MIN_VALUE)).toThrow(RangeError);
  });

  it('converge em quarta ordem para um oscilador harmônico', () => {
    const f = (_t: number, y: Float64Array) => Float64Array.of(y[1]!, -y[0]!);
    const error = (dt: number) => {
      let y = Float64Array.of(1, 0);
      for (let i = 0; i < Math.round(10 / dt); i++) y = rk4Step(f, i * dt, y, dt);
      return Math.hypot(y[0]! - Math.cos(10), y[1]! + Math.sin(10));
    };
    const coarse = error(0.4), medium = error(0.2), fine = error(0.1);
    expect(coarse / medium).toBeGreaterThan(15);
    expect(coarse / medium).toBeLessThan(17);
    expect(medium / fine).toBeGreaterThan(15);
    expect(medium / fine).toBeLessThan(17);
  });

  it('conserva energia específica e momento angular em órbita circular de dois corpos', () => {
    // Unidades normalizadas: mu = r = v = 1; uma volta dura 2π.
    const f = nBodyDerivative(1);
    const dt = 2 * Math.PI / 1000;
    let y = Float64Array.of(1, 0, 0, 0, 1, 0);
    let maxEnergyError = 0, maxAngularError = 0;
    for (let i = 0; i < 10_000; i++) {
      y = rk4Step(f, i * dt, y, dt);
      const [x, yy, z, vx, vy, vz] = y as unknown as [number, number, number, number, number, number];
      const energy = (vx * vx + vy * vy + vz * vz) / 2 - 1 / Math.hypot(x, yy, z);
      const angular = Math.hypot(yy * vz - z * vy, z * vx - x * vz, x * vy - yy * vx);
      maxEnergyError = Math.max(maxEnergyError, Math.abs((energy + 0.5) / 0.5));
      maxAngularError = Math.max(maxAngularError, Math.abs(angular - 1));
    }
    expect(maxEnergyError).toBeLessThan(1e-9);
    expect(maxAngularError).toBeLessThan(1e-9);
  });
});
