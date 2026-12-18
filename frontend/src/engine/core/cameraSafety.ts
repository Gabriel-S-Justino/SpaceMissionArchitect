import { ArcRotateCamera, type AbstractMesh, type Scene, Vector3 } from '@babylonjs/core';

/** Limites do centro óptico, já descontada a margem para o plano de recorte próximo. */
export interface CameraBox { min: Vector3; max: Vector3 }
export interface CameraEnvelope extends CameraBox { targetMin: Vector3; targetMax: Vector3 }
const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));
const guards = new WeakMap<ArcRotateCamera, CameraEnvelope>();

/** Geometria compartilhada com a cena e com os testes de limites. */
export function rocketHangarEnvelope(width: number, depth: number, height: number): CameraEnvelope {
  return {
    min: new Vector3(-width / 2 + 2, 1, -depth / 2 + 2),
    max: new Vector3(width / 2 - 2, height - 4, depth / 2 - 2),
    targetMin: new Vector3(-width / 2 + 22, 1, -depth / 2 + 22),
    targetMax: new Vector3(width / 2 - 22, height - 24, depth / 2 - 22),
  };
}
export function briefingEnvelope(size: number): CameraEnvelope {
  return {
    min: new Vector3(-size / 2 + 2, 0.5, -size / 2 + 2), max: new Vector3(size / 2 - 2, 155, size / 2 - 2),
    targetMin: new Vector3(-size / 2 + 6, 0.5, -size / 2 + 6), targetMax: new Vector3(size / 2 - 6, 151, size / 2 - 6),
  };
}
export function probeHangarEnvelope(width: number, depth: number, height: number): CameraEnvelope {
  return {
    min: new Vector3(-width / 2 + 1, 0.3, -depth / 2 + 1), max: new Vector3(width / 2 - 1, height - 1, depth / 2 - 1),
    targetMin: new Vector3(-width / 2 + 5, 0.5, -depth / 2 + 5), targetMax: new Vector3(width / 2 - 5, 8, depth / 2 - 5),
  };
}

export function insideCameraBox(p: Vector3, b: CameraBox, margin = 0): boolean {
  return p.x >= b.min.x - margin && p.x <= b.max.x + margin &&
    p.y >= b.min.y - margin && p.y <= b.max.y + margin &&
    p.z >= b.min.z - margin && p.z <= b.max.z + margin;
}

/** Raio permitido na direção atual da câmera Y-up, sem atravessar o envelope. */
export function maxArcRadius(camera: ArcRotateCamera, bounds: CameraEnvelope): number {
  const t = camera.target;
  const sin = Math.sin(camera.beta);
  const d = new Vector3(Math.cos(camera.alpha) * sin, Math.cos(camera.beta), Math.sin(camera.alpha) * sin);
  let limit = camera.upperRadiusLimit ?? Infinity;
  for (const axis of ['x', 'y', 'z'] as const) {
    if (Math.abs(d[axis]) > 1e-9) limit = Math.min(limit, ((d[axis] > 0 ? bounds.max[axis] : bounds.min[axis]) - t[axis]) / d[axis]);
  }
  // Pequena folga numérica para jamais atingir a superfície de segurança.
  return Math.max(0.01, limit - 0.001);
}

export function constrainArcCamera(camera: ArcRotateCamera, bounds: CameraEnvelope): void {
  const t = camera.target;
  for (const axis of ['x', 'y', 'z'] as const) t[axis] = clamp(t[axis], bounds.targetMin[axis], bounds.targetMax[axis]);
  camera.beta = clamp(camera.beta, camera.lowerBetaLimit ?? 0.01, camera.upperBetaLimit ?? Math.PI - 0.01);
  const max = maxArcRadius(camera, bounds);
  if (camera.radius > max) {
    camera.radius = max;
    // A inércia do zoom não deve insistir em ultrapassar uma parede.
    camera.inertialRadiusOffset = 0;
  }
  // A posição do ArcRotateCamera só é atualizada ao calcular a matriz de vista.
  camera.getViewMatrix(true);
}

export function applyCameraSafety(camera: ArcRotateCamera): void {
  const bounds = guards.get(camera);
  if (bounds) constrainArcCamera(camera, bounds);
}

/** O callback roda depois dos inputs e antes das matrizes do quadro renderizado. */
export function guardArcCamera(scene: Scene, camera: ArcRotateCamera, bounds: CameraEnvelope): void {
  guards.set(camera, bounds);
  constrainArcCamera(camera, bounds);
  scene.onBeforeRenderObservable.add(() => {
    if (scene.activeCamera === camera) constrainArcCamera(camera, bounds);
  });
}

/** Mantém a escala angular aproximada quando não há espaço para recuar a câmera. */
export function fitCameraFov(desiredRadius: number, safeRadius: number, baseFov = 0.8): number {
  return clamp(2 * Math.atan(Math.tan(baseFov / 2) * desiredRadius / Math.max(0.01, safeRadius)), baseFov, 1.95);
}

/** Inclui o topo e a base do lançador no quadro, considerando sua perspectiva vertical. */
export function fitRocketFov(height: number, camera: ArcRotateCamera, baseFov = 0.8): number {
  const half = height * 0.55;
  const angle = Math.atan2(half * Math.sin(camera.beta), camera.radius - half * Math.abs(Math.cos(camera.beta)));
  return clamp(2 * angle, baseFov, 1.95);
}

export function meshCameraBox(mesh: AbstractMesh): CameraBox {
  mesh.computeWorldMatrix(true);
  const b = mesh.getBoundingInfo().boundingBox;
  return { min: b.minimumWorld.clone(), max: b.maximumWorld.clone() };
}

/** Interseção de segmento com AABB expandida (a câmera ocupa uma pequena esfera de segurança). */
export function segmentBoxEntry(from: Vector3, to: Vector3, box: CameraBox, margin: number): number | null {
  let enter = 0, exit = 1;
  for (const axis of ['x', 'y', 'z'] as const) {
    const lo = box.min[axis] - margin, hi = box.max[axis] + margin;
    const delta = to[axis] - from[axis];
    if (Math.abs(delta) < 1e-9) { if (from[axis] < lo || from[axis] > hi) return null; continue; }
    const a = (lo - from[axis]) / delta, b = (hi - from[axis]) / delta;
    enter = Math.max(enter, Math.min(a, b)); exit = Math.min(exit, Math.max(a, b));
    if (enter > exit) return null;
  }
  return enter;
}

/** Proteção de percursos roteirizados: impede atravessar geometria mesmo entre dois quadros lentos. */
export class TransitCameraSafety {
  private previous: Vector3 | null = null;
  private readonly fixed: CameraBox[];
  constructor(staticMeshes: AbstractMesh[], private readonly moving: AbstractMesh[], private readonly margin = 0.35) {
    this.fixed = staticMeshes.map(meshCameraBox);
  }
  move(desired: Vector3, output: Vector3): void {
    const boxes = [...this.fixed, ...this.moving.filter(m => m.isEnabled()).map(meshCameraBox)];
    if (!this.previous) {
      // O ponto inicial é definido pelo roteiro e validado nos testes de todos os percursos.
      if (boxes.some(b => insideCameraBox(desired, b, this.margin))) throw new Error('Câmera de trânsito inicia dentro de uma estrutura.');
      output.copyFrom(desired);
      this.previous = output.clone();
      return;
    }
    let fraction = 1;
    for (const b of boxes) {
      const hit = segmentBoxEntry(this.previous, desired, b, this.margin);
      if (hit !== null) fraction = Math.min(fraction, Math.max(0, hit - 0.001));
    }
    Vector3.LerpToRef(this.previous, desired, fraction, output);
    this.previous.copyFrom(output);
  }
}
