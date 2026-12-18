export type Triple = [number, number, number];
/** Instantâneo visual em coordenadas radial, tangencial e normal ao plano orbital.
 * Não substitui o estado físico de inserção (que continua vindo do LaunchController). */
export interface OrbitalHandoff {
  elapsedS: number;
  offsetRTN: Triple;
  upRTN: Triple;
  fov: number;
  deployment: number;
  deploying: boolean;
}
export const dot3 = (a: Triple, b: Triple) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2];
const norm = (v: Triple) => Math.hypot(...v);
const unit = (v: Triple): Triple => { const n = norm(v); return v.map(x => x / n) as Triple; };
const cross = (a: Triple, b: Triple): Triple => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];

export function orbitalBasis(r: Triple, v: Triple): [Triple, Triple, Triple] {
  const radial = norm(r) > 1e-9 && Number.isFinite(norm(r)) ? unit(r) : [1,0,0] as Triple;
  let n = cross(radial, v);
  if (!(norm(n) > 1e-9) || !Number.isFinite(norm(n))) n = cross(radial, Math.abs(radial[1]) < 0.9 ? [0,1,0] : [0,0,1]);
  const normal = unit(n);
  return [radial, unit(cross(normal, radial)), normal];
}
export function intoOrbitalFrame(offset: Triple, r: Triple, v: Triple): Triple {
  return orbitalBasis(r, v).map(axis => dot3(offset, axis)) as Triple;
}
export function fromOrbitalFrame(offset: Triple, r: Triple, v: Triple): Triple {
  const basis = orbitalBasis(r, v);
  return [0,1,2].map(i => basis.reduce((sum, axis, j) => sum + axis[i]! * offset[j]!, 0)) as Triple;
}
/** Câmeras remotas do solo e montadas no veículo não são transportadas literalmente ao espaço.
 * Limita a distância preservando o tamanho angular aproximado do alvo. */
export function orbitalCamera(offset: Triple, fov: number): { offset: Triple; fov: number } {
  const d = norm(offset);
  if (!Number.isFinite(d) || d < 0.01 || !Number.isFinite(fov)) return { offset: [12, -18, 20], fov: 0.8 };
  const radius = Math.max(10, Math.min(320, d));
  return {
    offset: offset.map(x => x * radius / d) as Triple,
    fov: Math.max(0.28, Math.min(1.35, 2 * Math.atan(Math.tan(fov / 2) * d / radius))),
  };
}
