import { expect, it } from 'vitest';
import { BODIES, circularVelocity, hohmann, interplanetaryHohmann, lunarTransfer, orbitalPeriod } from '../orbital-mechanics/orbits';
import { propellantForDeltaV } from '../propulsion/rocket';

const { earth, sun, jupiter } = BODIES;
const leo = earth.radius + 400e3;
const geo = hohmann(earth.mu, earth.radius + 300e3, 42164e3);
const lunar = lunarTransfer(200e3, 50e3, 1);
const target = jupiter.semiMajorAxisSun!;
const deep = interplanetaryHohmann(earth.semiMajorAxisSun!, target, orbitalPeriod(sun.mu, target));

it.each([
  ['LEO velocidade (m/s)', 7668.558175407055, circularVelocity(earth.mu, leo), 1e-6],
  ['LEO período (s)', 5553.624271252228, orbitalPeriod(earth.mu, leo), 1e-6],
  ['LEO–GEO partida (m/s)', 2425.7299089463054, geo.dv1, 1e-6],
  ['GEO circularização (m/s)', 1466.8244779445927, geo.dv2, 1e-6],
  ['LEO–GEO duração (s)', 18990.13173812482, geo.transferTimeS, 1e-6],
  ['TLI (m/s)', 3131.345013717723, lunar.tliDeltaV, 1e-6],
  ['Chegada ao apogeu lunar (s)', 430095.303923992, lunar.transferTimeS, 0.03],
  ['LOI circularização (m/s)', 829.2359120139763, lunar.loiDeltaV, 1e-6],
  ['Excesso hiperbólico na chegada a Júpiter (m/s)', 5643.287290204839, deep.vInfArrival, 1e-6],
  ['Terra–Júpiter duração (s)', 86216217.4831619, deep.transferTimeS, 1e-6],
  ['Propelente (kg)', 379.11604597106606, propellantForDeltaV(315, 1500, 900), 1e-6],
] as const)('%s', (_label, expected, measured, tolerance) => {
  const absoluteError = Math.abs(measured - expected);
  console.log(JSON.stringify({ expected, measured, absoluteError, relativeError: absoluteError / expected, tolerance }));
  expect(absoluteError).toBeLessThanOrEqual(tolerance);
});
