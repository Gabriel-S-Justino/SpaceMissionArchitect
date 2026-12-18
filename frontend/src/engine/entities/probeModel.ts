/**
 * Modelo 3D modular da sonda, gerado proceduralmente a partir dos componentes instalados.
 * Cada componente vira um nó com metadados (instanceId, componentId) e é posicionado em um ponto de montagem.
 *
 * Referências de engenharia (ver docs/visual-references.md): kit de imprensa da Juno (JPL: corpo de 3,5 m,
 * 3 asas com 11 painéis, cofre de titânio de ~1 m de aresta e 1 cm de parede, motor Leros-1b de 645 N e
 * 12 propulsores em 4 módulos), LRO e Landsat 8 do NASA 3D Resources (exposição no hangar). Dimensões de
 * cada componente vêm do catálogo do jogo; detalhes sem cota pública (nervuras, suportes, abraçadeiras,
 * perfil da tubeira) são aproximações visuais.
 */
import { Color3, Mesh, MeshBuilder, Quaternion, type Scene, TransformNode, Vector3, VertexData } from '@babylonjs/core';
import type { ComponentSpec, MissionId } from '../../types/catalog';
import type { InstalledComponent } from '../../types/campaign';
import { getComponent } from '../catalog';
import type { MaterialLibrary } from './materials';

export interface PartNode {
  instanceId: string;
  componentId: string;
  node: TransformNode;
  mount: Vector3;
  /** Direção normal da face de montagem (para aproximação do braço). */
  normal: Vector3;
  extent: Vector3;
}

interface MountPoint { mount: Vector3; normal: Vector3; cell?: Vector3 }

const DEFAULT_BUS: [number, number, number] = [1.6, 1.6, 2.0];

/** Asa de painel solar: cadeia de dobradiças (0 = raiz do braço, 1..n = painéis). */
interface SolarWing { side: number; hinges: TransformNode[]; node: TransformNode; width: number; azimuth: number }

/** Espaço entre camadas da sanfona recolhida (m). */
const STOW_GAP = 0.07;

function tag(mesh: Mesh, instanceId: string, componentId: string): Mesh {
  mesh.metadata = { instanceId, componentId };
  mesh.isPickable = true;
  return mesh;
}

// Coordenadas locais em metros, uma estação por instância. A face +Z aponta ao nadir.
type Stations = Record<string, [number, number, number][]>;
const STATIONS: Record<MissionId, Stations> = {
  'leo-climate': {
    'imager-multispectral': [[0,.49,.8]], 'sounder-ir-mw': [[0,1.13,.8]],
    'radiometer-erb': [[-.14,1.73,.8]], 'xband-tx': [[.27,1.73,.8]],
    'battery-liion': [[-.23,.57,-.8]], 'reaction-wheels': [[.2,1.12,-.8]],
    'magnetorquers': [[0,1.87,-.8]], gyroscopes: [[-.28,1.12,-.8]],
    'obc-moderate': [[-.21,1.59,-.8]], heaters: [[.22,1.59,-.8]],
    radiators: [[-.608,.92,0]],
  },
  'lunar-he3': {
    'neutron-spectrometer': [[-.51,.79,1]], 'gamma-spectrometer': [[0,.79,1]],
    'nir-spectrometer': [[.53,.79,1]], 'hires-camera': [[-.25,1.36,1]],
    'laser-altimeter': [[.29,1.36,1]], 'sar-sl': [[1,.92,0]], radiators: [[-1,1,0]],
    'battery-liion': [[-.52,.67,-1],[0,.67,-1]], 'reaction-wheels': [[.57,.82,-1]],
    gyroscopes: [[-.52,1.15,-1]], 'ranging-transponder': [[0,1.15,-1]],
    'obc-moderate': [[.54,1.48,-1]], heaters: [[0,1.51,-1]],
    'star-tracker': [[.48,2.6,.35]],
  },
  'jupiter-system': {
    'gravity-transponder': [[-.25,.65,-1]], 'battery-liion': [[.19,.65,-1]],
    'reaction-wheels': [[0,1.18,-1]], gyroscopes: [[.26,1.73,-1]],
    'obc-radhard': [[-.19,1.73,-1]], heaters: [[.24,2.14,-1]],
    'microwave-radiometer': [[1,.98,0]], 'particles-plasma': [[.72,2.6,.08]],
    'star-tracker': [[-.72,2.6,-.08]], 'context-camera': [[0,1.38,1]],
    'planetary-protection': [[0,1.82,1]],
  },
};

export class ProbeModel {
  readonly root: TransformNode;
  private parts = new Map<string, PartNode>();
  private busNode: TransformNode | null = null;
  private busMeshes: Mesh[] = [];
  private bus: [number, number, number] = DEFAULT_BUS;
  private skin: 'none' | 'gold' | 'silver' = 'none';
  private arrays = new Map<string, SolarWing[]>();
  private booms = new Map<string, { len: number; truss: Mesh; sensor: Mesh; sensor2: Mesh }>();
  private deployment = 1;

  constructor(private scene: Scene, private mats: MaterialLibrary, parent?: TransformNode, private mission?: MissionId) {
    this.root = new TransformNode('probe-root', scene);
    if (parent) this.root.parent = parent;
  }

  get busSize(): [number, number, number] { return this.bus; }
  get height(): number { return this.bus[2]; }
  getPart(instanceId: string): PartNode | undefined { return this.parts.get(instanceId); }
  get partNodes(): PartNode[] { return [...this.parts.values()]; }
  /** Há painéis solares instalados (que precisam ser estendidos em órbita)? */
  get hasSolarArrays(): boolean { return this.arrays.size > 0; }
  /** Há apêndices dobráveis (painéis ou mastro)? */
  get hasDeployables(): boolean { return this.arrays.size > 0 || this.booms.size > 0; }
  get deploymentFraction(): number { return this.deployment; }

  /**
   * Abre (1) ou recolhe (0) os painéis solares. Recolhida, cada asa desce pelo braço junto à lateral e os
   * painéis ficam empilhados em sanfona (dobras alternadas de 180°); a abertura acontece de forma coordenada, do
   * braço para a ponta, como no desdobramento real.
   */
  setDeployment(fraction: number): void {
    this.deployment = Math.max(0, Math.min(1, fraction));
    // Mastro do magnetômetro: estende depois dos painéis (último terço da sequência)
    const b = Math.max(0, Math.min(1, (this.deployment - 0.6) / 0.4));
    const k = 0.06 + 0.94 * b * b * (3 - 2 * b);
    for (const boom of this.booms.values()) {
      boom.truss.scaling.y = k;
      boom.truss.position.z = -boom.len * k / 2;
      boom.sensor.position.z = -Math.max(0.3, boom.len * k);
      boom.sensor2.position.z = -Math.max(0.25, boom.len * 0.7 * k);
    }
    for (const wings of this.arrays.values()) {
      for (const { side, hinges } of wings) {
        hinges.forEach((h, k) => {
          // Fases sincronizadas mantêm cada segmento voltado para fora da estrutura.
          const local = this.deployment;
          const e = local * local * (3 - 2 * local);
          const closed = 1 - e;
          if (k === 0) {
            h.rotation.z = -side * (Math.PI / 2) * closed;
          } else {
            h.rotation.z = side * (k % 2 === 1 ? Math.PI : -Math.PI) * closed;
            // Afastamento entre as camadas da pilha (no referencial do segmento anterior)
            h.position.y = (k % 2 === 1 ? STOW_GAP : -STOW_GAP) * closed;
          }
        });
      }
    }
  }

  /** Reserva células independentes nas superfícies disponíveis das três famílias de barramento. */
  layout(installed: InstalledComponent[]): Map<string, MountPoint> {
    const specs = installed.map(inst => ({ inst, spec: getComponent(inst.componentId) }));
    const bus = specs.find(({ spec }) => spec.mount === 'bus')?.spec;
    const [w, d, h] = this.envelope(bus?.dimensionsM ?? DEFAULT_BUS);
    const bodyHeight = this.mission === 'lunar-he3' ? h * 0.73 : h;
    const flatWidth = w * (this.mission === 'jupiter-system' ? 0.49 : 0.66);
    const out = new Map<string, MountPoint>();
    const byMount = (mount: ComponentSpec['mount']) => specs.filter(({ spec }) => spec.mount === mount);
    const grid = (items: typeof specs, width: number, height: number, place: (x: number, y: number, dx: number, dy: number) => MountPoint) => {
      if (!items.length) return;
      const columns = Math.ceil(Math.sqrt(items.length * width / height));
      const rows = Math.ceil(items.length / columns);
      const dx = width / columns, dy = height / rows;
      items.forEach(({ inst }, i) => {
        const columnsInRow = Math.min(columns, items.length - Math.floor(i / columns) * columns);
        const x = (i % columns - (columnsInRow - 1) / 2) * dx;
        const y = (Math.floor(i / columns) - (rows - 1) / 2) * dy;
        out.set(inst.instanceId, place(x, y, dx * 0.92, dy * 0.92));
      });
    };
    const set = (inst: InstalledComponent, mount: Vector3, normal = Vector3.Up(), cell?: Vector3) => {
      out.set(inst.instanceId, { mount, normal, cell });
    };
    for (const kind of ['nadir', 'internal'] as const) {
      const sign = kind === 'nadir' ? 1 : -1;
      grid(byMount(kind), flatWidth, bodyHeight * 0.62, (x, y, dx, dy) => ({
        mount: new Vector3(x, bodyHeight * 0.53 + y, sign * d / 2), normal: new Vector3(0, 0, sign),
        cell: new Vector3(dx, dy, Infinity),
      }));
    }
    const specialThrusters = new Set(['hydrazine-thrusters', 'rcs-control-thrusters']);
    const thrusters = byMount('bottom');
    const motors = thrusters.filter(({ spec }) => !specialThrusters.has(spec.id));
    grid(motors, w * 0.78, d * 0.74, (x, z, dx, dz) => ({
      mount: new Vector3(x, 0, z), normal: Vector3.Down(), cell: new Vector3(dx, Infinity, dz),
    }));
    thrusters.filter(({ spec }) => specialThrusters.has(spec.id)).forEach(({ inst }, i) => {
      set(inst, new Vector3(0, i * 0.22, 0), Vector3.Down());
    });
    const vault = byMount('vault');
    for (const { inst } of vault) set(inst, new Vector3(0, h, 0));
    const top = byMount('top');
    if (vault.length) {
      top.forEach(({ inst }, i) => {
        const azimuth = 2 * Math.PI * i / top.length + Math.PI / 5;
        set(inst, new Vector3(w * 0.36 * Math.cos(azimuth), h, d * 0.36 * Math.sin(azimuth)), Vector3.Up(), new Vector3(w * 0.18, Infinity, d * 0.18));
      });
    } else {
      grid(top, w * 0.65, d * 0.65, (x, z, dx, dz) => ({
        mount: new Vector3(x, h, z), normal: Vector3.Up(), cell: new Vector3(dx, Infinity, dz),
      }));
    }
    const antennas = byMount('dish').sort((a, b) => b.spec.dimensionsM[0] - a.spec.dimensionsM[0]);
    antennas.forEach(({ inst }, i) => {
      const pedestalHeight = vault.length ? 0.95 : top.length ? 0.55 : 0;
      if (i === 0) set(inst, new Vector3(0, h + pedestalHeight, 0));
      else set(inst, new Vector3(w / 2, bodyHeight * 0.85, -d * 0.2), Vector3.Right());
    });
    byMount('side-panel').forEach(({ inst }, i) => {
      const sign = i % 2 === 0 ? 1 : -1;
      set(inst, new Vector3(sign * w / 2, bodyHeight * (i < 2 ? 0.26 : 0.62), 0), new Vector3(sign, 0, 0),
        new Vector3(Infinity, bodyHeight * 0.32, d * 0.52));
    });
    let rtg = 0;
    for (const { inst, spec } of byMount('boom')) {
      if (spec.id === 'magnetometer-boom') {
        set(inst, new Vector3(0, bodyHeight * 0.85, -d / 2), new Vector3(0, 0, -1));
      } else {
        const sign = rtg % 2 ? -1 : 1;
        set(inst, new Vector3(sign * w / 2, bodyHeight * 0.4, (rtg < 2 ? 1 : -1) * d * 0.33), new Vector3(sign, 0, 0),
          new Vector3(Infinity, bodyHeight * 0.52, d * 0.30));
        rtg++;
      }
    }
    for (const { inst } of byMount('wing')) set(inst, new Vector3(w / 2, bodyHeight * 0.84, 0), Vector3.Right());
    for (const { inst, spec } of specs) {
      if (out.has(inst.instanceId)) continue;
      set(inst, spec.mount === 'bus' ? Vector3.Zero() : new Vector3(0, bodyHeight * 0.7, d / 2), new Vector3(0, 0, 1));
    }
    // Reservas físicas por face. Usar a grade genérica quando há equipamento extra
    // na mesma face ou um barramento diferente do dimensionado para estas estações.
    const stations = this.mission && STATIONS[this.mission];
    if (stations && bus?.id === (this.mission === 'leo-climate' ? 'bus-aluminum' : 'bus-large-tank')) {
      for (const kind of ['internal', 'nadir', 'side-panel', 'top', 'none'] as const) {
        const items = byMount(kind);
        const used = new Map<string, number>();
        const slots = items.map(({ spec }) => {
          const index = used.get(spec.id) ?? 0;
          used.set(spec.id, index + 1);
          return stations[spec.id]?.[index];
        });
        if (slots.some(slot => !slot)) continue;
        items.forEach(({ inst }, i) => {
          const [x,y,z] = slots[i]!;
          const axis = kind === 'side-panel' ? new Vector3(Math.sign(x),0,0)
            : kind === 'top' ? Vector3.Up() : new Vector3(0,0,kind === 'internal' ? -1 : 1);
          set(inst, new Vector3(x,y,z), axis);
        });
      }
    }
    return out;
  }

  /** Cria a geometria de um componente (nó não posicionado). */
  build(spec: ComponentSpec, instanceId: string): TransformNode {
    const s = this.scene, m = this.mats;
    const node = new TransformNode(`part-${instanceId}`, s);
    node.parent = this.root;
    const add = (mesh: Mesh) => { tag(mesh, instanceId, spec.id); mesh.parent = node; return mesh; };
    const [dx, dy, dz] = spec.dimensionsM;
    const box = (name: string, w: number, h: number, d: number, mat: Parameters<MaterialLibrary['get']>[0], pos = Vector3.Zero()) => {
      const b = add(MeshBuilder.CreateBox(`${instanceId}-${name}`, { width: w, height: h, depth: d }, s));
      b.material = m.get(mat); b.position = pos; return b;
    };
    const cyl = (name: string, dia: number, h: number, mat: Parameters<MaterialLibrary['get']>[0], pos = Vector3.Zero(), rotX = 0, diaTop?: number) => {
      const c = add(MeshBuilder.CreateCylinder(`${instanceId}-${name}`, { diameterBottom: dia, diameterTop: diaTop ?? dia, height: h, tessellation: 24 }, s));
      c.material = m.get(mat); c.position = pos; c.rotation.x = rotX; return c;
    };
    /** Sólido de revolução em torno de Y a partir de um perfil (x = raio, y = altura). */
    const lathe = (name: string, profile: [number, number][], mat: Parameters<MaterialLibrary['get']>[0], pos = Vector3.Zero(), tess = 32) => {
      const l = add(MeshBuilder.CreateLathe(`${instanceId}-${name}`, { shape: profile.map(([x, y]) => new Vector3(x, y, 0)), tessellation: tess, sideOrientation: Mesh.DOUBLESIDE }, s));
      l.material = m.get(mat); l.position = pos; return l;
    };
    /** Peça pequena: some além de 80 m (nível de detalhe), onde teria menos de um pixel. */
    const detail = <T extends Mesh>(mesh: T): T => { mesh.addLODLevel(80, null); return mesh; };
    /** Barra entre dois pontos (suportes, treliças, linhas de propelente retas). */
    const strut = (name: string, a: Vector3, b: Vector3, dia: number, mat: Parameters<MaterialLibrary['get']>[0]) => {
      const d = b.subtract(a);
      const c = cyl(name, dia, d.length(), mat, a.add(b).scale(0.5));
      const axis = d.normalize();
      // Alinha o eixo Y do cilindro à direção a→b
      const up = new Vector3(0, 1, 0);
      const ang = Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(up, axis))));
      const ax = Vector3.Cross(up, axis);
      if (ax.length() > 1e-6) c.rotationQuaternion = Quaternion.RotationAxis(ax.normalize(), ang);
      else if (axis.y < 0) c.rotation.x = Math.PI;
      return c;
    };
    switch (spec.id) {
      case 'bus-aluminum': case 'bus-large-tank': {
        this.buildBus(spec, instanceId, node);
        break;
      }
      case 'imager-multispectral': case 'hires-camera': case 'context-camera': {
        const aperture = Math.min(dx, dy);
        const mount = spec.id === 'hires-camera' ? 'carbon' : 'blackAnodized';
        box('carrier', dx * 0.96, dy * 0.87, dz * 0.22, 'aluminum', new Vector3(0, 0, dz * 0.14));
        box('electronics', dx * 0.82, dy * 0.76, dz * 0.34, mount, new Vector3(0, 0, dz * 0.25));
        const tubes = spec.id === 'imager-multispectral' ? 2 : 1;
        for (let index = 0; index < tubes; index++) {
          const x = tubes === 2 ? (index - 0.5) * dx * 0.46 : 0;
          const r = aperture * (tubes === 2 ? 0.18 : 0.33);
          lathe('baffle' + index, [[r * 0.88, -dz * 0.27], [r, -dz * 0.2], [r, dz * 0.23],
            [r * 0.96, dz * 0.24], [r * 0.86, dz * 0.18], [r * 0.84, -dz * 0.16]],
            'blackAnodized', new Vector3(x, 0, dz * 0.66)).rotation.x = Math.PI / 2;
          cyl('lens' + index, r * 1.65, dz * 0.025, 'glass', new Vector3(x, 0, dz * 0.78), Math.PI / 2);
          detail(cyl('barrel-collar' + index, r * 2.1, dz * 0.07, mount === 'carbon' ? 'titanium' : 'aluminum',
            new Vector3(x, 0, dz * 0.53), Math.PI / 2));
        }
        break;
      }
      case 'sounder-ir-mw': case 'radiometer-erb': case 'nir-spectrometer': case 'neutron-spectrometer': case 'gamma-spectrometer': case 'laser-altimeter': {
        const a = Math.min(dx, dy);
        const housing = spec.id === 'neutron-spectrometer' ? 'paintedWhite' : spec.id === 'nir-spectrometer' ? 'carbon' : 'mliSilver';
        box('deck', dx * 0.98, dy * 0.92, dz * 0.11, 'aluminum', new Vector3(0, 0, dz * 0.09));
        box('detector', dx * 0.82, dy * 0.76, dz * 0.58, housing, new Vector3(0, 0, dz * 0.41));
        if (spec.id === 'gamma-spectrometer' || spec.id === 'neutron-spectrometer') {
          const gamma = spec.id === 'gamma-spectrometer';
          cyl('detector-can', a * (gamma ? 0.58 : 0.76), dz * 0.22, gamma ? 'titanium' : 'paintedWhite',
            new Vector3(0, 0, dz * 0.76), Math.PI / 2);
          detail(cyl('detector-collar', a * 0.77, dz * 0.055, 'aluminum', new Vector3(0, 0, dz * 0.72), Math.PI / 2));
        } else if (spec.id === 'nir-spectrometer') {
          box('slit-frame', dx * 0.56, dy * 0.38, dz * 0.13, 'blackAnodized', new Vector3(0, 0, dz * 0.75));
          box('slit-window', dx * 0.43, dy * 0.065, dz * 0.02, 'glass', new Vector3(0, 0, dz * 0.824));
        } else if (spec.id === 'laser-altimeter') {
          for (const x of [-0.22, 0.22]) {
            const d = a * (x < 0 ? 0.25 : 0.41);
            cyl('optics-' + x, d, dz * 0.18, 'blackAnodized', new Vector3(dx * x, 0, dz * 0.76), Math.PI / 2);
            cyl('window-' + x, d * 0.73, dz * 0.015, 'glass', new Vector3(dx * x, 0, dz * 0.857), Math.PI / 2);
          }
        } else {
          const scan = spec.id === 'sounder-ir-mw';
          const rot = scan ? 0.94 : Math.PI / 2;
          cyl('optics-yoke', a * 0.68, dz * 0.19, 'aluminum', new Vector3(0, 0, dz * 0.76), rot);
          cyl('radiometry-window', a * 0.52, dz * 0.045, scan ? 'steel' : 'blackAnodized',
            new Vector3(0, Math.cos(rot) * dz * 0.095, dz * (0.76 + Math.sin(rot) * 0.095)), rot);
        }
        break;
      }
      case 'sar-sl': case 'microwave-radiometer': {
        const radar = spec.id === 'sar-sl';
        box('frame', dy * 0.64, dz, dx, 'carbon', new Vector3(dy * 0.35, 0, 0));
        if (radar) {
          for (let row = 0; row < 4; row++) {
            box('radar-tile-' + row, dy * 0.25, dz * 0.9, dx * 0.235, 'radiatorWhite',
              new Vector3(dy * 0.79, 0, dx * (row - 1.5) / 4));
          }
        } else {
          for (const z of [-0.26, 0.26]) {
            cyl('feed-' + z, dz * 0.38, dy * 0.29, 'aluminum', new Vector3(dy * 0.73, 0, dx * z), 0, dz * 0.28).rotation.z = -Math.PI / 2;
            cyl('aperture-' + z, dz * 0.25, dy * 0.04, 'blackAnodized', new Vector3(dy * 0.9, 0, dx * z)).rotation.z = -Math.PI / 2;
          }
        }
        break;
      }
      case 'radiators': {
        // Radiador com persianas térmicas (lâminas que abrem com a temperatura) sobre o painel branco
        box('panel', 0.05, 1.0, 1.0, 'radiatorWhite', new Vector3(0.05, 0, 0));
        box('louverFrame', 0.04, 0.5, 0.9, 'aluminum', new Vector3(0.1, -0.2, 0));
        for (let k = 0; k < 8; k++) {
          const blade = detail(box(`louver${k}`, 0.012, 0.05, 0.86, 'aluminum', new Vector3(0.13, -0.42 + k * 0.06, 0)));
          blade.rotation.z = 0.5;
        }
        break;
      }
      case 'solar-gaas': case 'solar-articulated': case 'solar-giant': {
        // Asas em sanfona: braço (yoke) + painéis ligados por dobradiças. Recolhidas, as asas ficam dobradas
        // contra a lateral do barramento (cabem na coifa); estendidas, abrem em linha reta para fora.
        const radial = this.mission === 'jupiter-system';
        const single = this.mission === 'leo-climate';
        const span = dx * (radial ? 2 / 3 : 1), width = dz * (single ? 1.2 : 1);
        const panels = spec.id === 'solar-giant' ? 4 : 3;
        const pw = span / panels;
        const yokeLen = 0.9;
        const wings: SolarWing[] = [];
        const positions = radial ? [0, 2 * Math.PI / 3, -2 * Math.PI / 3] : single ? [0] : [0, Math.PI];
        for (const [index, azimuth] of positions.entries()) {
          const side = !radial && index === 1 ? -1 : 1;
          const wingId = index + 1;
          const wing = new TransformNode(`${instanceId}-wing${wingId}`, s);
          wing.parent = node;
          // Mesma geometria espelhada: o ponto de montagem é o lado +x; o lado −x fica no outro lado do barramento
          wing.position.set(
            this.bus[0] * (Math.cos(azimuth) - 1) / 2, 0,
            -this.bus[1] * Math.sin(azimuth) / Math.sqrt(3),
          );
          if (radial) wing.rotation.y = azimuth;
          // Afasta o pivô do volume reservado aos instrumentos laterais.
          const reach = radial ? .52 : .24;
          const spacer = box('outrigger'+wingId,reach+.10,.10,.10,'titanium',new Vector3(-side*reach/2,0,0));
          spacer.parent = wing;
          const hinges: TransformNode[] = [];
          const root = new TransformNode(`${instanceId}-hinge${wingId}-0`, s);
          root.parent = wing;
          hinges.push(root);
          // Braço em V (yoke) de tubos de carbono, da articulação de raiz até os dois cantos internos do painel
          for (const dz of [-1, 1]) {
            const y = strut(`yoke${wingId}${dz}`, new Vector3(side * 0.12, 0, 0), new Vector3(side * yokeLen, 0, dz * width * 0.42), 0.05, 'carbon');
            y.parent = root;
          }
          const yokeBar = cyl(`yokeBar${wingId}`, 0.05, width * 0.84, 'carbon', new Vector3(side * yokeLen, 0, 0), Math.PI / 2);
          yokeBar.parent = root;
          // Acionamento do painel (SADA) na lateral do corpo: carcaça e flange
          const drive = cyl(`drive${wingId}`, spec.id === 'solar-articulated' ? 0.26 : 0.2, 0.18, 'darkSteel', new Vector3(side * 0.06, 0, 0));
          drive.rotation.z = Math.PI / 2;
          drive.parent = wing;
          let prev = root, prevLen = yokeLen;
          for (let p = 0; p < panels; p++) {
            const hinge = new TransformNode(`${instanceId}-hinge${wingId}-${p + 1}`, s);
            hinge.parent = prev;
            hinge.position.x = side * prevLen;
            // Substrato em colmeia de alumínio com faces de carbono (2,5 cm) e células só na face ativa
            const frame = add(MeshBuilder.CreateBox(`${instanceId}-f${wingId}${p}`, { width: pw - 0.02, height: 0.025, depth: width + 0.03 }, s));
            frame.material = m.get('carbon');
            frame.parent = hinge;
            frame.position = new Vector3(side * pw / 2, -0.0125, 0);
            const panel = add(MeshBuilder.CreateBox(`${instanceId}-p${wingId}${p}`, { width: pw - 0.07, height: 0.006, depth: width - 0.03 }, s));
            panel.material = m.get('solarCell');
            panel.parent = hinge;
            panel.position = new Vector3(side * pw / 2, 0.003, 0);
            // Dobradiças com mola entre painéis (duas por linha de dobra)
            for (const dz of [-0.36, 0.36]) {
              const pin = detail(add(MeshBuilder.CreateCylinder(`${instanceId}-hp${wingId}${p}${dz}`, { diameter: 0.045, height: 0.14, tessellation: 10 }, s)));
              pin.material = m.get('titanium');
              pin.parent = hinge;
              pin.rotation.x = Math.PI / 2;
              pin.position = new Vector3(0, -0.01, dz * width);
            }
            hinges.push(hinge);
            prev = hinge;
            prevLen = pw;
          }
          wings.push({ side, hinges, node: wing, width: width + 0.03, azimuth });
        }
        this.arrays.set(instanceId, wings);
        break;
      }
      case 'rtg': {
        cyl('core', 0.4, 1.0, 'darkSteel', new Vector3(0, 0, 0));
        for (let k = 0; k < 8; k++) {
          const fin = box(`fin${k}`, 0.02, 1.0, 0.25, 'darkSteel');
          const a = (k / 8) * Math.PI * 2;
          fin.position = new Vector3(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3);
          fin.rotation.y = -a;
        }
        cyl('strut', 0.06, 1.2, 'titanium', new Vector3(0.5, -0.2, 0), 0).rotation.z = Math.PI / 2.6;
        break;
      }
      case 'battery-liion': {
        box('case', 0.45, 0.32, 0.18, 'darkSteel', new Vector3(0, 0, -0.09));
        for (let k = 0; k < 4; k++) cyl(`cell${k}`, 0.08, 0.24, 'copper', new Vector3(-0.15 + k * 0.1, 0, -0.2), Math.PI / 2);
        break;
      }
      case 'star-tracker': {
        // Cabeça óptica num suporte inclinado e defletor (baffle) cônico contra a luz do Sol
        box('bracket', 0.24, 0.04, 0.24, 'titanium', new Vector3(0, 0.02, 0));
        box('head', 0.18, 0.18, 0.18, 'blackAnodized', new Vector3(0, 0.13, 0));
        cyl('baffle', 0.14, 0.3, 'blackAnodized', new Vector3(0, 0.37, 0), 0, 0.26);
        detail(cyl('baffleRing', 0.27, 0.015, 'aluminum', new Vector3(0, 0.52, 0)));
        break;
      }
      case 'reaction-wheels': {
        for (let k = 0; k < 4; k++) {
          const a = (k / 4) * Math.PI * 2;
          const w = cyl(`wheel${k}`, 0.26, 0.09, 'aluminum', new Vector3(Math.cos(a) * 0.17, Math.sin(a) * 0.17, -0.12));
          w.rotation.x = Math.PI / 2; w.rotation.z = a;
        }
        box('plate', 0.55, 0.55, 0.04, 'darkSteel', new Vector3(0, 0, -0.02));
        break;
      }
      case 'magnetorquers': {
        box('rack',.5,.19,.04,'titanium',new Vector3(0,0,-.02));
        for (let k = 0; k < 3; k++) cyl(`rod${k}`, 0.05, 0.6, 'copper', new Vector3(0, (k-1)*.06, -0.06), 0).rotation.z = Math.PI / 2;
        break;
      }
      case 'sun-sensor': case 'gnss-receiver': {
        const rf = spec.id === 'gnss-receiver';
        box('mounting-flange', dx, dz * 0.23, dy, 'aluminum', new Vector3(0, dz * 0.115, 0));
        box('housing', dx * 0.8, dz * 0.58, dy * 0.8, 'blackAnodized', new Vector3(0, dz * 0.51, 0));
        box(rf ? 'ceramic-patch' : 'photodiode', dx * 0.65, dz * 0.13, dy * 0.65, rf ? 'radiatorWhite' : 'glass', new Vector3(0, dz * 0.875, 0));
        if (!rf) {
          box('mask-x', dx * 0.62, dz * 0.06, dy * 0.045, 'aluminum', new Vector3(0, dz * 0.96, 0));
          box('mask-y', dx * 0.045, dz * 0.06, dy * 0.62, 'aluminum', new Vector3(0, dz * 0.96, 0));
        }
        break;
      }
      case 'heaters': {
        box('kapton', dx, dy, dz * 0.2, 'mliGold', new Vector3(0, 0, -dz * 0.12));
        for (let k = 0; k < 6; k++) {
          box('heater-trace-' + k, dx * 0.73, dy * 0.044, dz * 0.035, 'copper', new Vector3(0, dy * (k - 2.5) * 0.13, -dz * 0.236));
        }
        break;
      }
      case 'gyroscopes': case 'obc-moderate': case 'obc-radhard': case 'ranging-transponder': case 'gravity-transponder': {
        const gyro = spec.id === 'gyroscopes';
        const processor = spec.id.startsWith('obc-');
        const radiation = spec.id === 'obc-radhard';
        const ranging = spec.id === 'ranging-transponder';
        box('mounting-flange', dx, dy, dz * 0.10, 'aluminum', new Vector3(0, 0, -dz * 0.06));
        box('housing', dx * 0.82, dy * 0.80, dz * 0.66, radiation ? 'titanium' : 'blackAnodized', new Vector3(0, 0, -dz * 0.43));
        if (gyro) {
          cyl('sensor-cap', Math.min(dx, dy) * 0.53, dz * 0.14, 'titanium', new Vector3(0, 0, -dz * 0.83), Math.PI / 2);
        } else {
          const count = radiation ? 7 : processor ? 4 : ranging ? 3 : 2;
          for (let k = 0; k < count; k++) {
            detail(box('rib-' + k, dx * 0.72, dy * 0.04, dz * 0.11, 'aluminum', new Vector3(0, dy * (k / (count - 1) - 0.5) * 0.62, -dz * 0.8)));
          }
        }
        for (const x of (gyro ? [-0.28] : [-0.26, 0.26])) {
          const p = new Vector3(dx * x, dy * 0.26, -dz * 0.89);
          cyl('connector-' + x, Math.min(dx, dy) * (processor ? 0.14 : 0.19), dz * 0.16, 'steel', p, Math.PI / 2);
          detail(cyl('contact-' + x, Math.min(dx, dy) * 0.08, dz * 0.035, 'copper', p.add(new Vector3(0, 0, -dz * 0.08)), Math.PI / 2));
        }
        break;
      }
      case 'hydrazine-thrusters': case 'rcs-control-thrusters': {
        // Quatro módulos nos cantos inferiores, cada um com 3 tubeiras em direções diferentes (para baixo e
        // tangenciais), como os 4 módulos de 3 propulsores da Juno; tanque de hidrazina e linhas até os módulos
        const [w, d] = this.bus;
        for (let k = 0; k < 4; k++) {
          const sx = k % 2 ? 1 : -1, sz = k > 1 ? 1 : -1;
          const c = new Vector3(sx * (w / 2 + 0.02), 0.12, sz * (d / 2 + 0.02));
          box(`rem${k}`, 0.16, 0.14, 0.16, 'mliSilver', c);
          // Bocais: um para baixo e dois tangenciais (±x / ±z), com a saída para fora do corpo
          const down = cyl(`nd${k}`, 0.035, 0.1, 'darkSteel', c.add(new Vector3(0, -0.11, 0)), 0, 0.012);
          down.rotation.x = Math.PI;
          const nx = cyl(`nx${k}`, 0.035, 0.1, 'darkSteel', c.add(new Vector3(sx * 0.12, 0, 0)), 0, 0.012);
          nx.rotation.z = sx * Math.PI / 2;
          const nz = cyl(`nz${k}`, 0.035, 0.1, 'darkSteel', c.add(new Vector3(0, 0, sz * 0.12)), 0, 0.012);
          nz.rotation.x = -sz * Math.PI / 2;
          detail(strut(`line${k}`, new Vector3(0, 0.12, 0), c.add(new Vector3(-sx * 0.08, 0, -sz * 0.08)), 0.018, 'titanium'));
        }
        lathe('tank', Array.from({ length: 13 }, (_, i) => { const a = -Math.PI / 2 + (i / 12) * Math.PI; return [Math.cos(a) * 0.19 + 1e-4, 0.25 + Math.sin(a) * 0.19 + (a > 0 ? 0.06 : 0)] as [number, number]; }), 'titanium', Vector3.Zero(), 24);
        break;
      }
      case 'electric-thruster-small': {
        cyl('body', 0.25, 0.2, 'darkSteel', new Vector3(0, -0.1, 0));
        const ring = add(MeshBuilder.CreateTorus(`${instanceId}-ring`, { diameter: 0.2, thickness: 0.03, tessellation: 24 }, s));
        const glow = m.variant('lampEmissive', `${instanceId}-glow`);
        glow.emissiveColor = new Color3(0.4, 0.6, 1);
        ring.material = glow;
        ring.position.y = -0.21;
        break;
      }
      case 'biprop-main': case 'main-engine-large': {
        // Motor bipropelente: placa de montagem, válvulas, câmara e tubeira em sino (perfil parabólico de
        // Rao, razão de áreas ~150 como nos motores de apogeu da classe Leros); tubeira em nióbio escurecido
        const k = spec.id === 'main-engine-large' ? 1.25 : 1;
        cyl('mount', 0.5 * k, 0.06, 'aluminum', new Vector3(0, -0.03, 0));
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          detail(strut(`leg${i}`, new Vector3(Math.cos(a) * 0.2 * k, -0.06, Math.sin(a) * 0.2 * k), new Vector3(Math.cos(a) * 0.07 * k, -0.2 * k, Math.sin(a) * 0.07 * k), 0.025, 'titanium'));
        }
        box('valves', 0.16 * k, 0.08 * k, 0.1 * k, 'aluminum', new Vector3(0.1 * k, -0.12 * k, 0));
        cyl('chamber', 0.12 * k, 0.14 * k, 'titanium', new Vector3(0, -0.22 * k, 0));
        const throatY = -0.3 * k, exitY = -0.85 * k, rExit = 0.27 * k, rThroat = 0.035 * k;
        const bell: [number, number][] = [[0.06 * k, -0.27 * k], [rThroat, throatY]];
        for (let i = 1; i <= 10; i++) { const u = i / 10; bell.push([rThroat + (rExit - rThroat) * Math.sqrt(u), throatY + (exitY - throatY) * u]); }
        lathe('bell', bell, 'sootBlack', Vector3.Zero(), 32);
        lathe('bellLip', [[rExit, exitY], [rExit + 0.012 * k, exitY], [rExit + 0.012 * k, exitY + 0.025 * k], [rExit - 0.002, exitY + 0.03 * k]], 'titanium', Vector3.Zero(), 32);
        break;
      }
      case 'xband-tx': cyl('helix', 0.1, 0.3, 'aluminum', new Vector3(0, 0, 0.15), Math.PI / 2); box('amp', 0.2, 0.15, 0.08, 'darkSteel', new Vector3(0, -0.15, 0.04)); break;
      case 'sband-ttc': cyl('whip', 0.03, 0.6, 'aluminum', new Vector3(0, 0.3, 0)); cyl('base', 0.12, 0.05, 'darkSteel', new Vector3(0, 0.03, 0)); break;
      case 'hga-sx': case 'hga-large': {
        // Refletor parabólico (f/D = 0,35) em compósito com pintura branca térmica, borda reforçada, nervuras
        // radiais no verso, subrefletor Cassegrain em tripé e corneta de alimentação no centro. Montado no
        // deck por uma estrutura cônica de 6 barras (antena fixa, apontada pela atitude da sonda, como na Juno)
        const dia = dx, R = dia / 2, f = 0.35 * dia;
        const base = 0.4; // altura do vértice do refletor sobre o deck
        const depth = (R * R) / (4 * f);
        const prof: [number, number][] = [];
        for (let i = 0; i <= 16; i++) { const r = (i / 16) * R; prof.push([r + 1e-4, base + (r * r) / (4 * f)]); }
        lathe('dish', prof, 'radiatorWhite', Vector3.Zero(), 48);
        // Verso (casca de carbono 2 cm abaixo) e borda
        lathe('dishBack', prof.map(([r, y]) => [r, y - 0.02] as [number, number]), 'carbon', Vector3.Zero(), 48);
        const rim = add(MeshBuilder.CreateTorus(`${instanceId}-rim`, { diameter: dia, thickness: 0.035, tessellation: 64 }, s));
        rim.material = m.get('carbon'); rim.position.y = base + depth - 0.01;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const rib: [number, number][] = [];
          for (let j = 0; j <= 6; j++) { const r = 0.1 + (j / 6) * (R - 0.12); rib.push([r, base + (r * r) / (4 * f) - 0.05]); }
          for (let j = 0; j + 1 < rib.length; j++) {
            const a0 = rib[j]!, a1 = rib[j + 1]!;
            detail(strut(`rib${i}-${j}`, new Vector3(Math.cos(a) * a0[0], a0[1], Math.sin(a) * a0[0]), new Vector3(Math.cos(a) * a1[0], a1[1], Math.sin(a) * a1[0]), 0.03, 'carbon'));
          }
        }
        cyl('support-deck',1.05,.04,'aluminum',new Vector3(0,.02,0));
        // Suporte cônico: 6 barras de titânio do deck ao anel de montagem no verso do refletor
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2, a2 = a + Math.PI / 6;
          strut(`mount${i}`, new Vector3(Math.cos(a) * 0.5, 0.02, Math.sin(a) * 0.5), new Vector3(Math.cos(a2) * 0.18, base - 0.03, Math.sin(a2) * 0.18), 0.04, 'titanium');
        }
        cyl('mountRing', 0.42, 0.05, 'titanium', new Vector3(0, base - 0.03, 0));
        // Subrefletor no tripé (a ~0,8·f do vértice) e corneta de alimentação
        const subY = base + 0.82 * f;
        cyl('subreflector', dia * 0.12, 0.03, 'aluminum', new Vector3(0, subY, 0), 0, dia * 0.09);
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2 + 0.3;
          strut(`tripod${i}`, new Vector3(Math.cos(a) * R * 0.92, base + depth - 0.01, Math.sin(a) * R * 0.92), new Vector3(Math.cos(a) * dia * 0.05, subY, Math.sin(a) * dia * 0.05), 0.025, 'carbon');
        }
        cyl('horn', 0.1, 0.22, 'aluminum', new Vector3(0, base + 0.11, 0), 0, 0.2);
        break;
      }
      case 'magnetometer-boom': {
        // Mastro extensível (tipo "coilable"): recolhido dentro do cilindro da base durante o lançamento,
        // estende-se em órbita levando os magnetômetros para longe do campo da própria sonda
        const len = dz;
        cyl('canister', 0.22, 0.45, 'paintedWhite', new Vector3(0, 0, -0.2), Math.PI / 2);
        const truss = cyl('truss', 0.08, len, 'carbon', new Vector3(0, 0, -len / 2), Math.PI / 2);
        const sensor = box('sensor', 0.2, 0.2, 0.2, 'paintedWhite', new Vector3(0, 0, -len));
        const sensor2 = box('sensor2', 0.16, 0.16, 0.16, 'paintedWhite', new Vector3(0, 0, -len * 0.7));
        this.booms.set(instanceId, { len, truss, sensor, sensor2 });
        break;
      }
      case 'particles-plasma': {
        box('box', 0.35, 0.25, 0.35, 'mliGold', new Vector3(0, 0.12, 0));
        for (let k = 0; k < 3; k++) {
          const dome = add(MeshBuilder.CreateSphere(`${instanceId}-dome${k}`, { diameter: 0.14, slice: 0.5 }, s));
          dome.material = m.get('aluminum'); dome.position = new Vector3(-0.1 + k * 0.1, 0.25, 0.1);
        }
        break;
      }
      case 'radiation-vault': box('vault', 1.0, 0.9, 1.0, 'titanium', new Vector3(0, 0.45, 0)); box('lid', 1.05, 0.06, 1.05, 'steel', new Vector3(0, 0.92, 0)); break;
      case 'mli': case 'thermal-shield': case 'planetary-protection': {
        // Mantas e processos não têm geometria própria: alteram o revestimento do barramento ou exibem um selo.
        if (spec.id === 'planetary-protection') {
          const plate = box('seal', 0.24, 0.1, 0.014, 'lampEmissive', new Vector3(0, 0, 0.01));
          const mat = m.variant('paintedWhite', `${instanceId}-seal`);
          mat.emissiveColor = new Color3(0.2, 0.7, 0.4);
          plate.material = mat;
        } else {
          const marker = box('mli-tag', 0.001, 0.001, 0.001, 'mliGold');
          marker.isVisible = false;
        }
        break;
      }
      default:
        box('generic', Math.max(0.2, dx), Math.max(0.2, dy), Math.max(0.2, dz), 'darkSteel');
    }
    // Sapatas locais ligam as caixas à superfície curva ou chanfrada do chassi.
    if (spec.mount === 'internal' || spec.mount === 'nadir' || spec.id === 'planetary-protection') {
      const sign = spec.mount === 'internal' ? -1 : 1;
      box('foot', .09, .07, .19, 'titanium', new Vector3(0,0,-sign*.025));
    }
    if (spec.mount === 'side-panel') box('bracket',.22,.16,.16,'titanium',new Vector3(-.045,0,0));
    return node;
  }

  private envelope(dimensions: readonly [number, number, number]): [number, number, number] {
    const [w, d, h] = dimensions;
    return this.mission === 'leo-climate' ? [w * 0.76, d, h] : [w, d, h];
  }

  private busLayer(name: string, w: number, d: number, y: number, height: number): Mesh {
    if (!this.mission) {
      const box = MeshBuilder.CreateBox(name, { width: w, depth: d, height }, this.scene);
      box.position.y = y + height / 2;
      return box;
    }
    const outline = this.mission === 'jupiter-system'
      ? [[0.50, 0], [0.25, 0.50], [-0.25, 0.50], [-0.50, 0], [-0.25, -0.50], [0.25, -0.50]]
      : this.mission === 'lunar-he3'
        ? Array.from({ length: 24 }, (_, i) => {
          const a = i * Math.PI / 12;
          const rounded = (t: number) => Math.sign(t) * Math.abs(t) ** 0.57 * 0.5;
          return [rounded(Math.cos(a)), rounded(Math.sin(a))];
        })
        : [[0.50, 0.36], [0.34, 0.50], [-0.34, 0.50], [-0.50, 0.36], [-0.50, -0.36], [-0.34, -0.50], [0.34, -0.50], [0.50, -0.36]];
    const bevel = Math.min(0.028, height / 3);
    const rings = [[0, 0.96], [bevel, 1], [height - bevel, 1], [height, 0.96]];
    const points: number[] = [], indices: number[] = [], uvs: number[] = [];
    const n = outline.length;
    for (let row = 0; row < rings.length; row++) {
      const [dy, ratio] = rings[row]!;
      for (let col = 0; col <= n; col++) {
        const [x, z] = outline[col % n]!;
        points.push(x! * w * ratio!, y + dy!, z! * d * ratio!);
        uvs.push(col / n, dy! / height);
        if (row && col) {
          const b = row * (n + 1) + col;
          const a = b - n - 1;
          indices.push(a - 1, b, b - 1, a - 1, a, b);
        }
      }
    }
    const cap = (offset: number, top: boolean) => {
      const start = points.length / 3;
      for (let i = 0; i < n; i++) {
        const from = (offset + i) * 3;
        points.push(points[from]!, points[from + 1]!, points[from + 2]!);
        const [x, z] = outline[i]!;
        uvs.push(x! + 0.5, z! + 0.5);
        if (i > 1) indices.push(start, start + (top ? i - 1 : i), start + (top ? i : i - 1));
      }
    };
    cap(0, false);
    cap(3 * (n + 1), true);
    const normals: number[] = [];
    VertexData.ComputeNormals(points, indices, normals);
    const data = new VertexData();
    Object.assign(data, { positions: points, indices, normals, uvs });
    const mesh = new Mesh(name, this.scene);
    data.applyToMesh(mesh);
    if (this.mission !== 'lunar-he3') mesh.convertToFlatShadedMesh();
    return mesh;
  }

  private buildBus(spec: ComponentSpec, instanceId: string, node: TransformNode): void {
    const s = this.scene;
    const [w, d, h] = this.envelope(spec.dimensionsM);
    this.bus = [w, d, h];
    const profile = this.mission === 'jupiter-system' ? 'juno-hex' : this.mission === 'lunar-he3' ? 'lro-rounded' : this.mission === 'leo-climate' ? 'landsat-chamfer' : 'standard';
    const mainHeight = this.mission === 'lunar-he3' ? h * 0.73 : h;
    const body = this.busLayer(instanceId + '-' + profile + '-body', w, d, 0, mainHeight);
    tag(body, instanceId, spec.id).parent = node;
    this.busMeshes = [body];
    if (this.mission === 'lunar-he3') {
      const crown = this.busLayer(instanceId + '-propulsion-module', w * 0.78, d * 0.78, mainHeight, h - mainHeight);
      crown.material = this.mats.get('mliGold');
      tag(crown, instanceId, spec.id).parent = node;
    }
    const deckHeight = this.mission === 'lunar-he3' ? mainHeight : h;
    for (const y of [0, deckHeight - 0.044]) {
      const deck = this.busLayer(instanceId + '-deck-' + y, w + 0.03, d + 0.03, y, 0.044);
      deck.material = this.mats.get(this.mission === 'jupiter-system' ? 'carbon' : 'aluminum');
      tag(deck, instanceId, spec.id).parent = node;
    }
    if (this.mission === 'leo-climate') {
      const bay = MeshBuilder.CreateBox(instanceId + '-optical-deck', { width: w * 0.76, depth: 0.10, height: h * 0.44 }, s);
      bay.position = new Vector3(0, h * 0.64, d * 0.49);
      bay.material = this.mats.get('blackAnodized');
      tag(bay, instanceId, spec.id).parent = node;
    }
    this.setSkin(this.skin);
    // Interface com o lançador: anel de separação com cinta de fixação (tipo Marman) sob o deck inferior
    const ringDia = Math.min(w, d) * 0.7;
    const ring = MeshBuilder.CreateCylinder(`${instanceId}-adapter`, { diameterTop: ringDia, diameterBottom: ringDia * 1.04, height: 0.08, tessellation: 48 }, s);
    ring.position.y = -0.04;
    ring.material = this.mats.get('aluminum');
    tag(ring, instanceId, spec.id).parent = node;
    const band = MeshBuilder.CreateTorus(`${instanceId}-clampBand`, { diameter: ringDia * 1.05, thickness: 0.03, tessellation: 48 }, s);
    band.position.y = -0.06;
    band.material = this.mats.get('steel');
    tag(band, instanceId, spec.id).parent = node;
    // Canaletas de chicote elétrico nas arestas verticais das faces ±X (ligam os painéis eletrônicos)
    if (!this.mission || this.mission === 'leo-climate') for (const sx of [-1, 1]) {
      const tray = MeshBuilder.CreateBox(`${instanceId}-tray${sx}`, { width: 0.05, depth: 0.08, height: h * 0.8 }, s);
      tray.position = new Vector3(sx * (w / 2 + 0.03), h / 2, -d / 2 + 0.12);
      tray.material = this.mats.get('darkSteel');
      tray.addLODLevel(80, null);
      tag(tray, instanceId, spec.id).parent = node;
    }
    if (spec.id === 'bus-large-tank') {
      // Tanques de propelente dentro do cilindro central (não visíveis); por fora ficam o tubo de empuxo sob o
      // deck inferior e o painel de propulsão na face −Z: dois tanques de pressurização (hélio), linhas e válvulas
      const tube = MeshBuilder.CreateCylinder(`${instanceId}-thrustTube`, { diameter: Math.min(w, d) * 0.5, height: 0.12, tessellation: 40 }, s);
      tube.position.y = -0.02;
      tube.material = this.mats.get('carbon');
      tag(tube, instanceId, spec.id).parent = node;
      for (const sx of [-1, 1]) {
        const copv = MeshBuilder.CreateCapsule(`${instanceId}-copv${sx}`, { radius: 0.2, height: 0.75, tessellation: 20 }, s);
        copv.position = new Vector3(sx * 0.42, h * 0.32, -d / 2 - 0.24);
        copv.material = this.mats.get('carbon');
        tag(copv, instanceId, spec.id).parent = node;
        for (const y of [-0.22, 0.22]) {
          const strap = MeshBuilder.CreateTorus(`${instanceId}-strap${sx}${y}`, { diameter: 0.42, thickness: 0.025, tessellation: 24 }, s);
          strap.position = copv.position.add(new Vector3(0, y, 0));
          strap.material = this.mats.get('titanium');
          strap.addLODLevel(80, null);
          tag(strap, instanceId, spec.id).parent = node;
        }
        const pipe = MeshBuilder.CreateTube(`${instanceId}-feed${sx}`, { path: [copv.position.add(new Vector3(0, 0.38, 0)), new Vector3(sx * 0.42, h * 0.62, -d / 2 - 0.1), new Vector3(0, h * 0.62, -d / 2 - 0.06)], radius: 0.014, tessellation: 8 }, s);
        pipe.material = this.mats.get('titanium');
        pipe.addLODLevel(80, null);
        tag(pipe, instanceId, spec.id).parent = node;
      }
      const valves = MeshBuilder.CreateBox(`${instanceId}-valvePanel`, { width: 0.5, height: 0.3, depth: 0.08 }, s);
      valves.position = new Vector3(0, h * 0.62, -d / 2 - 0.05);
      valves.material = this.mats.get('aluminum');
      tag(valves, instanceId, spec.id).parent = node;
    }
    this.busNode = node;
  }

  /** Atualiza o revestimento térmico do barramento conforme MLI/blindagem instalados. */
  setSkin(skin: 'none' | 'gold' | 'silver'): void {
    this.skin = skin;
    const body = this.busMeshes[0];
    const fallback = this.mission === 'jupiter-system' ? 'mliGold' : this.mission === 'lunar-he3' ? 'mliSilver' : 'aluminum';
    if (body) body.material = this.mats.get(skin === 'gold' ? 'mliGold' : skin === 'silver' ? 'mliSilver' : fallback);
  }

  /** Adiciona um componente diretamente na posição final (sem animação). */
  place(inst: InstalledComponent, point: MountPoint): PartNode {
    const spec = getComponent(inst.componentId);
    const node = this.build(spec, inst.instanceId);
    const worldToPart = node.computeWorldMatrix(true).clone().invert();
    const extent = Vector3.Zero();
    for (const mesh of node.getChildMeshes()) {
      mesh.computeWorldMatrix(true);
      for (const world of mesh.getBoundingInfo().boundingBox.vectorsWorld) {
        const corner = Vector3.TransformCoordinates(world, worldToPart);
        extent.maximizeInPlace(new Vector3(Math.abs(corner.x), Math.abs(corner.y), Math.abs(corner.z)));
      }
    }
    const part = { instanceId: inst.instanceId, componentId: inst.componentId, node, mount: point.mount, normal: point.normal, extent };
    this.applyMount(part, point);
    this.parts.set(inst.instanceId, part);
    return part;
  }

  private applyMount(part: PartNode, point: MountPoint): void {
    const spec = getComponent(part.componentId);
    const { node, extent } = part;
    const flipSide = spec.mount === 'side-panel' ? point.normal.x < 0 : spec.id === 'rtg' && point.normal.x > 0;
    node.rotation.y = flipSide ? Math.PI : 0;
    node.rotation.z = spec.mount === 'dish' && point.normal.x > 0 ? -Math.PI / 2 : 0;
    let scale = 1;
    if (point.cell) {
      const { x, y, z } = point.cell;
      scale = Math.min(1, x / Math.max(1e-6, 2 * extent.x), y / Math.max(1e-6, 2 * extent.y), z / Math.max(1e-6, 2 * extent.z));
    }
    if (spec.mount === 'dish') {
      const lift = point.mount.y - this.height;
      let post = node.getChildMeshes().find(m => m.name.endsWith('-pedestal'));
      if (!post) {
        post = tag(MeshBuilder.CreateCylinder(part.instanceId+'-pedestal',{diameter:.25,height:1},this.scene),part.instanceId,spec.id);
        post.parent = node; post.material = this.mats.get('titanium');
      }
      post.setEnabled(point.normal.y > 0);
      const length = lift > .8 ? .03 : lift + .03;
      post.scaling.y = Math.max(.03,length); post.position.y = .02 - length/2;
    }
    node.scaling.setAll(scale);
    node.position.copyFrom(point.mount);
  }

  private distributeWings(installed: InstalledComponent[]): void {
    const arrays = installed.flatMap(inst => this.arrays.get(inst.instanceId) ? [this.arrays.get(inst.instanceId)!] : []);
    if (!arrays.length) return;
    const [w, d] = this.bus;
    const lane = d * (this.mission === 'jupiter-system' ? 0.58 : 0.82) / arrays.length;
    arrays.forEach((wings, index) => {
      const offset = lane * (index - (arrays.length - 1) / 2);
      for (const wing of wings) {
        const a = wing.azimuth;
        const tangentX = this.mission === 'jupiter-system' ? Math.sin(a) : 0;
        const tangentZ = this.mission === 'jupiter-system' ? Math.cos(a) : 1;
        const reach = this.mission === 'jupiter-system' ? .52 : .24;
        wing.node.position.set(w * (Math.cos(a) - 1) / 2 + tangentX * offset + reach*Math.cos(a), 0,
          -d * Math.sin(a) / Math.sqrt(3) + tangentZ * offset - reach*Math.sin(a));
        wing.node.scaling.z = arrays.length === 1 ? 1 : Math.min(1, lane * 0.88 / wing.width);
      }
    });
  }

  remove(instanceId: string): void {
    const part = this.parts.get(instanceId);
    if (!part) return;
    if (part.node === this.busNode) { this.busNode = null; this.busMeshes = []; }
    this.arrays.delete(instanceId);
    this.booms.delete(instanceId);
    part.node.dispose(false, false);
    this.parts.delete(instanceId);
  }

  /** Reposiciona componentes existentes após mudança de layout. */
  relayout(installed: InstalledComponent[], inTransit: Set<string> = new Set()): void {
    const lay = this.layout(installed);
    for (const [id, part] of this.parts) {
      const l = lay.get(id);
      if (!l) continue;
      part.mount = l.mount;
      part.normal = l.normal;
      if (!inTransit.has(id)) this.applyMount(part, l);
    }
    this.distributeWings(installed);
  }

  /** Reutiliza a geometria se o barramento e as instâncias forem compatíveis. */
  rebuild(installed: InstalledComponent[], reuse = true): void {
    const bus = installed.find(i => getComponent(i.componentId).mount === 'bus');
    const sameBus = bus && this.parts.get(bus.instanceId)?.componentId === bus.componentId;
    const next = new Map(installed.map(i => [i.instanceId, i.componentId]));
    for (const [id, part] of this.parts) {
      if (!reuse || !sameBus || next.get(id) !== part.componentId) this.remove(id);
    }
    const lay = this.layout(installed);
    const ordered = [...installed].sort((a, b) => Number(getComponent(b.componentId).mount === 'bus') - Number(getComponent(a.componentId).mount === 'bus'));
    for (const inst of ordered) {
      const l = lay.get(inst.instanceId)!;
      const existing = this.parts.get(inst.instanceId);
      if (existing) {
        existing.mount = l.mount;
        existing.normal = l.normal;
        this.applyMount(existing, l);
      } else {
        this.place(inst, l);
      }
    }
    this.distributeWings(installed);
    this.updateSkin(installed);
    this.setDeployment(this.deployment);
  }

  updateSkin(installed: InstalledComponent[]): void {
    const ids = installed.map((i) => i.componentId);
    this.setSkin(ids.includes('mli') ? 'gold' : ids.includes('thermal-shield') ? 'silver' : 'none');
  }

  dispose(): void {
    this.root.dispose(false, false);
    this.parts.clear();
    this.arrays.clear();
    this.booms.clear();
  }
}
