import { afterEach, expect, it, vi } from 'vitest';
import { resolveTimeline } from '../../features/mission-planning/orbitView';
import type { TimelineInput } from '../orbital-mechanics/missionTrajectory';

const input = (day: number): TimelineInput => ({
  kind: 'interplanetary', trajectory: 'direct', launchDate: '2031-03-' + day,
  insertion: { altitudeM: 200000, speedMS: 7784, flightPathDeg: 0, inclinationDeg: 28.5, downrangeM: 1.9e6 },
  parkingAltitudeKm: 200, launchInclinationDeg: 28.5, maneuverIds: [],
});
afterEach(() => vi.unstubAllGlobals());

it('termina o worker ao cancelar sem armazenar o resultado', async () => {
  const terminate = vi.fn();
  vi.stubGlobal('Worker', class { terminate = terminate; postMessage() {} });
  const job = new AbortController();
  const request = resolveTimeline(input(10), job.signal);
  job.abort();
  await expect(request).rejects.toMatchObject({ name: 'AbortError' });
  expect(terminate).toHaveBeenCalledOnce();
});

it('mantém as 12 entradas mais recentes inclusive após releitura', async () => {
  const started = vi.fn();
  vi.stubGlobal('Worker', class {
    onmessage!: (event: unknown) => void;
    postMessage(data: TimelineInput) {
      started();
      this.onmessage({ data: { timeline: { notes: [data.launchDate] } } });
    }
    terminate() {}
  });
  for (let i = 10; i < 22; i++) await resolveTimeline(input(i));
  await resolveTimeline(input(10));
  await resolveTimeline(input(22));
  expect((await resolveTimeline(input(10))).notes).toEqual(['2031-03-10']);
  expect(started).toHaveBeenCalledTimes(13);
  await resolveTimeline(input(11));
  expect(started).toHaveBeenCalledTimes(14);
});
