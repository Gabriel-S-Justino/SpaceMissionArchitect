/**
 * Modelos procedurais dos veículos de lançamento, com proporções aproximadas de cada foguete
 * e grupos separáveis por estágio (para a separação visual sincronizada com a simulação).
 */
import { Matrix, Mesh, MeshBuilder, type Scene, TransformNode, Vector3 } from '@babylonjs/core';
import type { LaunchVehicle } from '../../types/catalog';
import type { PlumeKind } from '../effects/exhaust';
import type { MaterialKey, MaterialLibrary } from './materials';

interface Segment { len: number; dia: number; mat: MaterialKey; group: number; topDia?: number }
interface VisualSpec {
  segments: Segment[];
  boosters?: { count: number; len: number; dia: number; mat: MaterialKey; group: number; nose: MaterialKey; offset: number };
  fairing?: { len: number; dia: number; mat: MaterialKey };
  engines: number;
  extras?: ('gridfins' | 'legs' | 'flaps' | 'soyuz-flare')[];
  /** Propelente por grupo (define a cor e a opacidade da pluma). */
  plume?: PlumeKind[];
}

/** Comprimentos aproximados (m) a partir de dados públicos; valores visuais, não de engenharia. */
const SPECS: Record<string, VisualSpec> = {
  'falcon-9': { segments: [{ len: 41.2, dia: 3.66, mat: 'rocketWhite', group: 0 }, { len: 4.5, dia: 3.66, mat: 'rocketBlack', group: 1 }, { len: 11.1, dia: 3.66, mat: 'rocketWhite', group: 1 }], fairing: { len: 13.2, dia: 5.2, mat: 'rocketWhite' }, engines: 9, extras: ['gridfins', 'legs'], plume: ['kerolox', 'kerolox'] },
  'falcon-heavy': { segments: [{ len: 41.2, dia: 3.66, mat: 'rocketWhite', group: 1 }, { len: 4.5, dia: 3.66, mat: 'rocketBlack', group: 2 }, { len: 11.1, dia: 3.66, mat: 'rocketWhite', group: 2 }], boosters: { count: 2, len: 41.2, dia: 3.66, mat: 'rocketWhite', group: 0, nose: 'rocketWhite', offset: 4.27 }, fairing: { len: 13.2, dia: 5.2, mat: 'rocketWhite' }, engines: 9, extras: ['gridfins', 'legs'], plume: ['kerolox', 'kerolox', 'kerolox'] },
  starship: { segments: [{ len: 71, dia: 9, mat: 'rocketGrey', group: 0 }, { len: 42, dia: 9, mat: 'rocketGrey', group: 1 }], engines: 33, extras: ['gridfins', 'flaps'], plume: ['methalox', 'methalox'] },
  soyuz: { segments: [{ len: 27.1, dia: 2.95, mat: 'paintedWhite', group: 1 }, { len: 7.667, dia: 2.66, mat: 'rocketGrey', group: 2 }], boosters: { count: 4, len: 19.6, dia: 2.68, mat: 'paintedWhite', group: 0, nose: 'orangePaint', offset: 2.6 }, fairing: { len: 11.433, dia: 4.11, mat: 'paintedWhite' }, engines: 4, extras: ['soyuz-flare'], plume: ['kerolox', 'kerolox', 'kerolox'] },
  'new-glenn': { segments: [{ len: 57.5, dia: 7, mat: 'rocketWhite', group: 0 }, { len: 18.6, dia: 7, mat: 'rocketWhite', group: 1 }], fairing: { len: 21.9, dia: 7, mat: 'rocketWhite' }, engines: 7, plume: ['methalox', 'hydrolox'] },
  sls: { segments: [{ len: 64.6, dia: 8.4, mat: 'orangePaint', group: 1 }, { len: 4, dia: 8.4, mat: 'paintedWhite', group: 2, topDia: 5 }, { len: 13.7, dia: 5, mat: 'paintedWhite', group: 2 }], boosters: { count: 2, len: 48.1, dia: 3.66, mat: 'paintedWhite', group: 0, nose: 'paintedWhite', offset: 6.3 }, fairing: { len: 15.7, dia: 8.4, mat: 'paintedWhite' }, engines: 4, plume: ['solid', 'hydrolox', 'hydrolox'] },
};

export interface EnginePoint {
  group: number;
  node: TransformNode;
  /** Diâmetro do conjunto de motores (m) e posição da saída das tubeiras no nó (y local, negativo). */
  clusterDia: number;
  exitY: number;
  plume: PlumeKind;
}

export interface RocketModel {
  root: TransformNode;
  groups: TransformNode[];
  payload: TransformNode;
  fairing: TransformNode | null;
  /** Metades da coifa, articuladas na base (abrem para fora na separação). */
  fairingHalves: TransformNode[];
  /** Envoltória da coifa no referencial do foguete (base, comprimento e diâmetro externo, m). */
  fairingEnvelope: { baseY: number; len: number; dia: number; straightFraction: number; tipRadius: number } | null;
  enginePoints: EnginePoint[];
  /** Suportes das câmeras externas, presos ao último estágio (permanecem até a órbita). */
  cameraMounts: { down: TransformNode; up: TransformNode };
  /**
   * Unidades que se separam juntas em cada grupo de estágio: o próprio grupo, ou um nó por propulsor lateral
   * (cada propulsor sai sozinho, empurrado para fora do núcleo).
   */
  units: TransformNode[][];
  /** Direção radial (no plano XZ do foguete) de cada propulsor lateral. */
  unitOffsets: Map<TransformNode, Vector3>;
  height: number;
  diameter: number;
  boosterOffset?: number;
  dispose(): void;
}

export function buildRocket(scene: Scene, mats: MaterialLibrary, vehicle: LaunchVehicle): RocketModel {
  const spec = SPECS[vehicle.id] ?? SPECS['falcon-9']!;
  const root = new TransformNode(`rocket-${vehicle.id}`, scene);
  const groupCount = Math.max(...spec.segments.map((s) => s.group), spec.boosters?.group ?? 0) + 1;
  const groups = Array.from({ length: groupCount }, (_, i) => {
    const g = new TransformNode(`rocket-group-${i}`, scene);
    g.parent = root;
    return g;
  });
  const enginePoints: RocketModel['enginePoints'] = [];
  let y = 0;
  spec.segments.forEach((seg, i) => {
    const m = MeshBuilder.CreateCylinder(`seg-${i}`, { height: seg.len, diameterBottom: seg.dia, diameterTop: seg.topDia ?? seg.dia, tessellation: 48 }, scene);
    m.material = mats.get(seg.mat);
    m.position.y = y + seg.len / 2;
    m.parent = groups[seg.group]!;
    const stage = groups[seg.group]!;
    if (vehicle.id === 'starship') {
      const seamCount = i === 0 ? 21 : 13;
      for (let k = 1; k < seamCount; k++) {
        const ring = MeshBuilder.CreateTorus('steel-panel-seam-' + i + '-' + k, {
          diameter: seg.dia, thickness: 0.028, tessellation: 32,
        }, scene);
        ring.material = mats.get('steel');
        ring.position.y = y + seg.len * k / seamCount;
        ring.parent = stage;
      }
      if (i === 1) {
        const tiles = MeshBuilder.CreateCylinder('starship-windward-tiles', {
          height: seg.len - 0.45, diameter: seg.dia + 0.023, tessellation: 64, arc: 0.5, cap: Mesh.NO_CAP,
        }, scene);
        tiles.material = mats.get('sootBlack'); tiles.position.y = y + seg.len / 2; tiles.parent = stage;
      }
    }
    if (vehicle.id === 'sls' && i === 0) {
      const aft = MeshBuilder.CreateCylinder('sls-white-aft-skirt', { height: 3.7, diameter: seg.dia + 0.08, tessellation: 48 }, scene);
      aft.material = mats.get('rocketWhite'); aft.position.y = y + 1.85; aft.parent = stage;
    }
    // Faixas e detalhes de superfície
    if (seg.len > 10 && vehicle.id !== 'starship') {
      for (const f of [0.15, 0.85]) {
        const band = MeshBuilder.CreateCylinder(`band-${i}-${f}`, { height: 0.3, diameter: seg.dia * 1.01, tessellation: 48 }, scene);
        band.material = mats.get('darkSteel');
        band.position.y = y + seg.len * f;
        band.parent = groups[seg.group]!;
      }
      const raceway = MeshBuilder.CreateBox(`raceway-${i}`, { width: 0.25, depth: 0.25, height: seg.len * 0.9 }, scene);
      raceway.material = mats.get('rocketGrey');
      raceway.position = new Vector3(seg.dia / 2, y + seg.len / 2, 0);
      raceway.parent = groups[seg.group]!;
    }
    if (i === 0 || spec.segments[i - 1]!.group !== seg.group) {
      const engineNode = new TransformNode(`engines-${seg.group}`, scene);
      engineNode.parent = groups[seg.group]!;
      engineNode.position.y = y - 0.2;
      // Boosters têm seu próprio grupo; o núcleo continua sendo o primeiro segmento.
      const count = i === 0 ? spec.engines : vehicle.id === 'new-glenn' ? 2 : vehicle.id === 'starship' ? 6 : vehicle.id === 'soyuz' ? 4 : 1;
      const layout = vehicle.id === 'soyuz' && i === 0 ? 'soyuz-core'
        : vehicle.id === 'starship' && i > 0 ? 'starship-upper' : undefined;
      const bellH = buildEngines(scene, mats, engineNode, count, seg.dia, `g${seg.group}`, layout);
      enginePoints.push({ group: seg.group, node: engineNode, clusterDia: count === 1 ? seg.dia * 0.55 : seg.dia * 0.82, exitY: -bellH, plume: spec.plume?.[seg.group] ?? 'kerolox' });
    }
    y += seg.len;
  });

  const units: TransformNode[][] = groups.map((g) => [g]);
  const unitOffsets = new Map<TransformNode, Vector3>();
  if (spec.boosters) {
    const b = spec.boosters;
    const onlyBoosters = !spec.segments.some((s) => s.group === b.group);
    if (onlyBoosters) units[b.group] = [];
    for (let k = 0; k < b.count; k++) {
      const a = (k / b.count) * Math.PI * 2;
      const pos = new Vector3(Math.cos(a) * b.offset, 0, Math.sin(a) * b.offset);
      // Nó próprio de cada propulsor (origem no eixo do foguete: as posições das peças não mudam)
      const unit = new TransformNode(`booster-unit-${k}`, scene);
      unit.parent = groups[b.group]!;
      if (onlyBoosters) units[b.group]!.push(unit);
      unitOffsets.set(unit, new Vector3(Math.cos(a), 0, Math.sin(a)));
      const body = MeshBuilder.CreateCylinder(`booster-${k}`, { height: b.len, diameterBottom: spec.extras?.includes('soyuz-flare') ? b.dia * 1.15 : b.dia, diameterTop: spec.extras?.includes('soyuz-flare') ? b.dia * 0.45 : b.dia, tessellation: 32 }, scene);
      body.material = mats.get(b.mat);
      body.position = pos.add(new Vector3(0, b.len / 2, 0));
      body.parent = unit;
      const nose = MeshBuilder.CreateCylinder(`booster-nose-${k}`, { height: b.dia * 1.6, diameterBottom: spec.extras?.includes('soyuz-flare') ? b.dia * 0.45 : b.dia, diameterTop: 0.1, tessellation: 32 }, scene);
      nose.material = mats.get(b.nose);
      nose.position = pos.add(new Vector3(0, b.len + b.dia * 0.8, 0));
      nose.parent = unit;
      if (vehicle.id === 'sls' || vehicle.id === 'soyuz') {
        const solid = vehicle.id === 'sls';
        const count = solid ? 5 : 2;
        for (let index = 0; index < count; index++) {
          const fraction = (index + 0.5) / count;
          const diameter = solid ? b.dia : b.dia * (1.15 + (0.45 - 1.15) * fraction);
          const ring = MeshBuilder.CreateTorus('booster-joint-' + k + '-' + index, {
            diameter, thickness: solid ? 0.07 : 0.05, tessellation: 32,
          }, scene);
          ring.material = mats.get(solid ? 'rocketGrey' : 'orangePaint');
          ring.position = pos.add(new Vector3(0, fraction * b.len, 0));
          ring.parent = unit;
        }
      }
      const eng = new TransformNode(`booster-eng-${k}`, scene);
      eng.parent = unit;
      eng.position = pos.add(new Vector3(0, -0.2, 0));
      const count = vehicle.id === 'soyuz' ? 4 : spec.engines === 9 ? 9 : 1;
      const bellH = buildEngines(scene, mats, eng, count, b.dia, `b${k}`, vehicle.id === 'soyuz' ? 'soyuz-booster' : undefined);
      enginePoints.push({ group: b.group, node: eng, clusterDia: count === 1 ? b.dia * 0.55 : b.dia * 0.82, exitY: -bellH, plume: spec.plume?.[b.group] ?? 'kerolox' });
    }
  }

  const payload = new TransformNode('payload-mount', scene);
  payload.parent = root;
  payload.position.y = y + 0.5;
  let fairing: TransformNode | null = null;
  const fairingHalves: TransformNode[] = [];
  let fairingEnvelope: RocketModel['fairingEnvelope'] = null;
  if (spec.fairing) {
    const f = spec.fairing;
    fairingEnvelope = { baseY: y, len: f.len, dia: f.dia, straightFraction: 0.45, tipRadius: 0.3 };
    fairing = new TransformNode('fairing', scene);
    fairing.parent = root;
    const cylLen = f.len * 0.45;
    // Duas metades (arco de 180°) com dobradiça na base, como nas coifas reais
    for (const side of [0, 1]) {
      const hinge = new TransformNode(`fairing-half-${side}`, scene);
      hinge.parent = fairing;
      hinge.position = new Vector3(side ? -f.dia / 2 : f.dia / 2, y, 0);
      const r = f.dia / 2;
      const contour = [new Vector3(r, 0, 0)];
      for (let k = 0; k <= 16; k++) {
        const t = k / 16;
        contour.push(new Vector3(0.3 + (r - 0.3) * Math.sqrt(1 - t * t), cylLen + t * (f.len - cylLen), 0));
      }
      const inner = contour.slice().reverse().map(point => new Vector3(point.x - 0.08, point.y, 0));
      const shell = MeshBuilder.CreateLathe('fairing-shell-' + side, {
        shape: [...contour, ...inner, contour[0]!],
        tessellation: 64, arc: 0.5, closed: false, sideOrientation: Mesh.DOUBLESIDE,
      }, scene);
      shell.material = mats.get(f.mat);
      shell.parent = hinge;
      shell.rotation.y = side ? Math.PI / 2 : -Math.PI / 2;
      shell.position.x = side ? r : -r;
      fairingHalves.push(hinge);
    }
    y += f.len;
  } else {
    const diameter = spec.segments.at(-1)!.dia;
    const r = diameter / 2;
    fairingEnvelope = { baseY: y, len: 8, dia: diameter, straightFraction: 0, tipRadius: 0.02 };
    const nose = MeshBuilder.CreateLathe('nose', {
      shape: Array.from({ length: 17 }, (_, index) => {
        const t = index / 16;
        return new Vector3(0.02 + (r - 0.02) * Math.sqrt(1 - t * t), 8 * t, 0);
      }), tessellation: 64,
    }, scene);
    nose.material = mats.get(spec.segments.at(-1)!.mat);
    nose.position.y = y;
    nose.parent = groups[groups.length - 1]!;
    y += 8;
  }

  const core = spec.segments[0]!;
  const recoveryHardware = (parent: TransformNode, center: Vector3, dia: number, length: number, grid: boolean, legs: number) => {
    const box = (name: string, w: number, h: number, d: number, local: Vector3, yaw = 0) => {
      const mesh = MeshBuilder.CreateBox(name, { width: w, height: h, depth: d }, scene);
      mesh.material = mats.get('rocketBlack');
      mesh.parent = parent;
      mesh.position = center.add(local);
      mesh.rotation.y = yaw;
      return mesh;
    };
    if (grid) for (let k = 0; k < 4; k++) {
      const angle = (k + 0.5) * Math.PI / 2;
      const frame = new TransformNode('grid-fin-' + k, scene);
      frame.parent = parent;
      frame.position = center.add(new Vector3(Math.cos(angle) * (dia / 2 + 0.14), length - dia * 0.35, Math.sin(angle) * (dia / 2 + 0.14)));
      frame.rotation.y = -angle;
      const width = dia * 0.32;
      const depth = dia * 0.22;
      const bars: Mesh[] = [];
      for (let j = 0; j <= 5; j++) {
        const bar = MeshBuilder.CreateBox('lattice-' + j, { width: width * 0.034, height: depth, depth: width * 0.09 }, scene);
        bar.position.x = width * (j / 5 - 0.5);
        bars.push(bar);
        const brace = MeshBuilder.CreateBox('brace-' + j, { width, height: depth * 0.034, depth: width * 0.09 }, scene);
        brace.position.y = depth * (j / 5 - 0.5);
        bars.push(brace);
      }
      const lattice = Mesh.MergeMeshes(bars, true);
      if (lattice) { lattice.parent = frame; lattice.material = mats.get('darkSteel'); }
    }
    for (let k = 0; k < legs; k++) {
      const angle = (k + 0.5) * 2 * Math.PI / legs;
      const cover = box('landing-cover-' + k, dia * 0.15, dia * (legs === 6 ? 0.95 : 2.26), dia * 0.075,
        new Vector3(Math.cos(angle) * (dia / 2 + 0.06), dia * (legs === 6 ? 0.53 : 1.20), Math.sin(angle) * (dia / 2 + 0.06)), -angle + Math.PI / 2);
      if (legs === 4) cover.rotation.z = 0.035;
    }
  };

  if (spec.extras?.includes('gridfins')) recoveryHardware(groups[core.group]!, Vector3.Zero(), core.dia, core.len, true, spec.extras.includes('legs') ? 4 : 0);
  if (vehicle.id === 'falcon-heavy' && spec.boosters) {
    const boosters = spec.boosters;
    for (const unit of units[boosters.group]!) {
      recoveryHardware(unit, unitOffsets.get(unit)!.scale(boosters.offset), boosters.dia, boosters.len, true, 4);
    }
  }
  if (vehicle.id === 'new-glenn') {
    recoveryHardware(groups[core.group]!, Vector3.Zero(), core.dia, core.len, false, 6);
    for (const side of [-1, 1]) {
      const strake = MeshBuilder.CreateCylinder('new-glenn-strake-' + side, {
        height: 5.4, diameterTop: 0.32, diameterBottom: 2.7, tessellation: 3,
      }, scene);
      strake.scaling.z = 0.36; strake.position.set(side * 3.75, 3.2, 0);
      strake.material = mats.get('rocketBlack'); strake.parent = groups[0]!;
    }
    for (let k = 0; k < 4; k++) {
      const angle = k * Math.PI / 2 + Math.PI / 4;
      const fin = MeshBuilder.CreateBox('new-glenn-control-fin-' + k, { width: 1.25, height: 1.8, depth: 0.25 }, scene);
      fin.position.set(Math.cos(angle) * 3.88, core.len - 4.3, Math.sin(angle) * 3.88);
      fin.rotation.y = -angle; fin.rotation.z = 0.38;
      fin.material = mats.get('darkSteel'); fin.parent = groups[0]!;
    }
  }
  if (spec.extras?.includes('flaps')) {
    const upper = spec.segments[1]!;
    const base = spec.segments[0]!.len;
    for (const [dy, size] of [[upper.len - 8, 4], [3, 7]] as const) {
      for (const side of [-1, 1]) {
        const flap = MeshBuilder.CreateBox(`flap-${dy}-${side}`, { width: size * 0.5, height: size, depth: 0.2 }, scene);
        flap.material = mats.get('rocketGrey');
        flap.position = new Vector3(side * (upper.dia / 2 + size * 0.2), base + dy, 0);
        flap.parent = groups[upper.group]!;
      }
    }
  }

  // Câmeras externas no último estágio: uma no topo olhando para baixo (motores, separação, Terra)
  // e outra na base olhando para cima (corpo do estágio e coifa)
  const lastGroup = groups.length - 1;
  const upperSegs = spec.segments.filter((s) => s.group === lastGroup);
  let upperStart = 0;
  for (const s of spec.segments) { if (s.group === lastGroup) break; upperStart += s.len; }
  const upperLen = upperSegs.reduce((a, s) => a + s.len, 0);
  const upperDia = Math.max(...upperSegs.map((s) => s.topDia ?? s.dia));
  // Montadas a 90° do duto de cabos (raceway, em +X). A guinada de 90° deixa o corpo do foguete à
  // esquerda do quadro, como nas câmeras reais presas ao estágio.
  const mount = (name: string, yy: number, look: 1 | -1) => {
    const n = new TransformNode(name, scene);
    n.parent = groups[lastGroup]!;
    n.position = new Vector3(0, yy, -(upperDia / 2 + 0.55));
    n.rotation.y = Math.PI / 2;
    const tilt = new TransformNode(`${name}-tilt`, scene);
    tilt.parent = n;
    tilt.rotation.x = look === -1 ? Math.PI / 2 - 0.05 : -Math.PI / 2 + 0.07;
    // Carenagem da câmera
    const housing = MeshBuilder.CreateBox(`${name}-housing`, { width: 0.35, height: 0.5, depth: 0.35 }, scene);
    housing.material = mats.get('darkSteel');
    housing.parent = groups[lastGroup]!;
    housing.position = new Vector3(0, yy - look * 0.35, -(upperDia / 2 + 0.2));
    return tilt;
  };
  const cameraMounts = {
    down: mount('camera-mount-down', upperStart + upperLen - 0.6, -1),
    up: mount('camera-mount-up', upperStart + Math.min(2, upperLen * 0.1), 1),
  };

  return {
    root, groups, payload, fairing, fairingHalves, fairingEnvelope, enginePoints, cameraMounts, units, unitOffsets, height: y, boosterOffset: spec.boosters?.offset, diameter: Math.max(...spec.segments.map(s => s.dia), spec.fairing?.dia ?? 0,
      spec.boosters ? 2 * spec.boosters.offset + spec.boosters.dia : 0),
    dispose() { root.dispose(false, false); },
  };
}

/**
 * Garante que a carga útil (sonda recolhida) caiba dentro da coifa: mede as malhas visíveis no referencial do
 * foguete e reduz a escala da sonda, se preciso, até sobrar a folga pedida entre ela e a parede interna (parede
 * de ~8 cm; trecho cilíndrico em 45% do comprimento, depois ogiva). Devolve a escala aplicada.
 */
export function fitPayload(rocket: RocketModel, payload: TransformNode, margin = 0.2): number {
  const env = rocket.fairingEnvelope;
  if (!env) return payload.scaling.x;
  const cyl = env.len * env.straightFraction;
  const rOut = env.dia / 2;
  const inner = (h: number) => (h < cyl ? rOut : rOut + (env.tipRadius - rOut) * ((h - cyl) / (env.len - cyl))) - 0.08 - margin;
  const excess = () => {
    rocket.root.computeWorldMatrix(true);
    const inv = Matrix.Invert(rocket.root.getWorldMatrix());
    let worst = -Infinity;
    for (const m of payload.getChildMeshes()) {
      if (!m.isVisible || !m.isEnabled()) continue;
      m.computeWorldMatrix(true);
      for (const c of m.getBoundingInfo().boundingBox.vectorsWorld) {
        const l = Vector3.TransformCoordinates(c, inv);
        const h = l.y - env.baseY;
        worst = Math.max(worst, Math.hypot(l.x, l.z) - inner(h), h - (env.len - 0.4));
      }
    }
    return worst;
  };
  const requested = payload.scaling.x;
  if (excess() <= 0) return requested;
  let safe = 0;
  let tooLarge = requested;
  // A envoltória diminui com a altura. Mantém a maior escala visual que cabe com folga.
  for (let i = 0; i < 14; i++) {
    const trial = (safe + tooLarge) / 2;
    payload.scaling.setAll(trial);
    if (excess() <= 0) safe = trial;
    else tooLarge = trial;
  }
  payload.scaling.setAll(safe);
  return safe;
}

/** Cria as tubeiras e devolve a altura da maior (saída das tubeiras abaixo do nó). */
function buildEngines(scene: Scene, mats: MaterialLibrary, parent: TransformNode, count: number, dia: number, key: string,
  layout?: 'starship-upper' | 'soyuz-core' | 'soyuz-booster'): number {
  const bell = (x: number, z: number, size: number, i: number) => {
    // Perfil aberto da campânula com bordo de saída e interior visível.
    const profile = [[0.22, 0], [0.21, -0.13], [0.31, -0.50], [0.45, -0.96], [0.50, -1.20], [0.485, -1.20]];
    const m = MeshBuilder.CreateLathe(`bell-${key}-${i}`, {
      shape: profile.map(([r, h]) => new Vector3(r! * size, h! * size, 0)),
      tessellation: 24, sideOrientation: Mesh.DOUBLESIDE,
    }, scene);
    m.material = mats.get('sootBlack');
    m.position = new Vector3(x, 0, z);
    m.parent = parent;
  };
  if (count === 1) { bell(0, 0, dia * 0.55, 0); return dia * 0.55 * 1.2; }
  const size = Math.min(1.0, dia / Math.sqrt(count) * 0.9);
  if (count === 9 || count === 7) {
    bell(0, 0, size, 0);
    for (let k = 0; k < count - 1; k++) { const a = (k / (count - 1)) * Math.PI * 2; bell(Math.cos(a) * dia * 0.32, Math.sin(a) * dia * 0.32, size, k + 1); }
    return size * 1.2;
  }
  if (layout === 'starship-upper') {
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI / 3;
      const radius = dia * (i % 2 ? 0.29 : 0.1);
      bell(Math.cos(a) * radius, Math.sin(a) * radius, i % 2 ? 1.6 : 0.85, i);
    }
    return 1.6 * 1.2;
  }
  const rings = count > 12 ? [[3, 0.12], [10, 0.28], [20, 0.43]] as const : [[count, 0.3]] as const;
  let idx = 0;
  for (const [n, r] of rings) for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; bell(Math.cos(a) * dia * r, Math.sin(a) * dia * r, Math.min(size, 1.3), idx++); }
  if (layout === 'soyuz-core' || layout === 'soyuz-booster') {
    const verniers = layout === 'soyuz-core' ? 4 : 2;
    for (let k = 0; k < verniers; k++) {
      const a = Math.PI / 4 + k * 2 * Math.PI / verniers;
      bell(Math.cos(a) * dia * 0.41, Math.sin(a) * dia * 0.41, size * 0.32, idx++);
    }
  }
  return Math.min(size, 1.3) * 1.2;
}
