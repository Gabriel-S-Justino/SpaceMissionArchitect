/**
 * Sala limpa de integração da sonda ("high bay"). Referências (docs/visual-references.md): High Bay 1 do
 * Spacecraft Assembly Facility do JPL (classe 10.000, piso epóxi dissipativo, ponte rolante de 13,6 t com
 * guarda-chuva branco no cabo para reter graxa, macacões "bunny suit", pulseiras antiestáticas), a foto do
 * Amazônia-1 no INPE fornecida pelo usuário (dolly laranja) e fotos do NASA Image Library de integração.
 *
 * Dimensões adotadas (aproximações coerentes com a sonda de ~2–4 m e o pé-direito de um high bay; não são as
 * cotas de uma instalação específica): 40 m × 50 m em planta, 18 m até o banzo inferior das treliças,
 * ponte rolante a 14 m, portão de 10 m × 12 m, mezanino de observação a 4,5 m.
 *
 * Organização funcional: célula robotizada no centro (zona demarcada no piso), área de testes elétricos
 * (EGSE) à direita, inspeção de painéis solares à frente-direita, exposição da nave de referência à
 * esquerda, corredor de circulação junto ao portão e antecâmara com chuveiro de ar.
 */
import {
  Color3, DynamicTexture, type Material, Matrix, Mesh, MeshBuilder, PBRMaterial, Quaternion, type Scene, TransformNode, Vector3,
} from '@babylonjs/core';
import type { MaterialKey, MaterialLibrary } from '../entities/materials';

export const HALL = { width: 40, depth: 50, height: 18, craneY: 14, doorW: 10, doorH: 12 } as const;

/** Lote de peças repetidas desenhadas com instâncias finas (uma chamada de desenho por tipo). */
export class Members {
  private meshes = new Map<string, Mesh>();
  constructor(private scene: Scene, private mats: MaterialLibrary) {}
  private get(kind: 'box' | 'cyl', mat: MaterialKey): Mesh {
    const key = `${kind}|${mat}`;
    let m = this.meshes.get(key);
    if (!m) {
      m = kind === 'box' ? MeshBuilder.CreateBox(`members-${key}`, { size: 1 }, this.scene) : MeshBuilder.CreateCylinder(`members-${key}`, { diameter: 1, height: 1, tessellation: 12 }, this.scene);
      m.material = this.mats.get(mat);
      m.isPickable = false;
      this.meshes.set(key, m);
    }
    return m;
  }
  /** Barra de seção w × d entre os pontos a e b. */
  bar(a: Vector3, b: Vector3, w: number, d: number, mat: MaterialKey, kind: 'box' | 'cyl' = 'box'): void {
    const dir = b.subtract(a);
    const len = dir.length();
    if (len < 1e-6) return;
    const q = new Quaternion();
    Quaternion.FromUnitVectorsToRef(Vector3.Up(), dir.scale(1 / len), q);
    this.get(kind, mat).thinInstanceAdd(Matrix.Compose(new Vector3(w, len, d), q, a.add(b).scale(0.5)), false);
  }
  /** Caixa alinhada aos eixos (centro e tamanho), com giro opcional em Y. */
  block(center: Vector3, size: Vector3, mat: MaterialKey, yaw = 0): void {
    this.get('box', mat).thinInstanceAdd(Matrix.Compose(size, Quaternion.RotationYawPitchRoll(yaw, 0, 0), center), false);
  }
  all(): Mesh[] { return [...this.meshes.values()]; }
  finish(): void {
    for (const mesh of this.meshes.values()) {
      mesh.thinInstanceBufferUpdated('matrix');
      mesh.thinInstanceRefreshBoundingInfo();
    }
  }
}

/** Marcações do piso desenhadas numa única textura transparente sobre o piso. */
function floorMarkings(scene: Scene, robotZones: Vector3[], robotR: number): Mesh {
  const W = HALL.width, D = HALL.depth, px = 2048, py = Math.round((px * D) / W);
  const tex = new DynamicTexture('floorMarks', { width: px, height: py }, scene, true);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, px, py);
  const sx = px / W, sy = py / D;
  // Coordenadas do mundo (x, z) → canvas (u, v)
  const P = (x: number, z: number): [number, number] => [(x + W / 2) * sx, (D / 2 - z) * sy];
  const line = (pts: [number, number][], color: string, widthM: number, dash?: number[]) => {
    ctx.strokeStyle = color; ctx.lineWidth = widthM * sx; ctx.setLineDash(dash ? dash.map((d) => d * sx) : []);
    ctx.beginPath(); pts.forEach(([x, z], i) => { const [u, v] = P(x, z); if (i) ctx.lineTo(u, v); else ctx.moveTo(u, v); }); ctx.stroke();
  };
  // Corredor de circulação (verde) junto ao portão e ao longo da parede direita
  ctx.fillStyle = 'rgba(46,140,88,0.55)';
  { const [u, v] = P(-W / 2 + 1, 13); ctx.fillRect(u, v, (W - 2) * sx, 3 * sy); }
  line([[-W / 2 + 1, 13], [W / 2 - 1, 13]], 'rgba(240,240,240,0.9)', 0.08);
  line([[-W / 2 + 1, 10], [W / 2 - 1, 10]], 'rgba(240,240,240,0.9)', 0.08);
  // Zonas dos robôs: círculos com faixa zebrada amarela e preta (alcance máximo do braço)
  for (const c of robotZones) {
    const [u, v] = P(c.x, c.z);
    for (let k = 0; k < 72; k++) {
      ctx.strokeStyle = k % 2 ? 'rgba(20,20,20,0.85)' : 'rgba(226,182,34,0.95)';
      ctx.lineWidth = 0.15 * sx; ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(u, v, robotR * sx, (k / 72) * Math.PI * 2, ((k + 1) / 72) * Math.PI * 2); ctx.stroke();
    }
  }
  // Área de integração: retângulo branco tracejado em volta do dolly
  line([[-3.4, -3], [3.4, -3], [3.4, 3], [-3.4, 3], [-3.4, -3]], 'rgba(245,245,245,0.85)', 0.07, [0.4, 0.25]);
  // Áreas de trabalho: EGSE e inspeção de painéis (contorno amarelo)
  line([[10, -10], [17, -10], [17, -1.5], [10, -1.5], [10, -10]], 'rgba(226,182,34,0.9)', 0.1);
  line([[8, 3.5], [17, 3.5], [17, 9], [8, 9], [8, 3.5]], 'rgba(226,182,34,0.9)', 0.1);
  // Pontos de aterramento ESD (círculos verdes)
  ctx.fillStyle = 'rgba(40,150,80,0.9)';
  for (const [x, z] of [[-2.8, -2.6], [2.8, 2.6], [11, -2.5], [9, 4.5]] as const) { const [u, v] = P(x, z); ctx.beginPath(); ctx.arc(u, v, 0.18 * sx, 0, Math.PI * 2); ctx.fill(); }
  // Textos de piso
  ctx.fillStyle = 'rgba(30,30,30,0.75)';
  ctx.font = `bold ${Math.round(0.45 * sx)}px sans-serif`;
  const label = (s: string, x: number, z: number) => { const [u, v] = P(x, z); ctx.fillText(s, u, v); };
  label('EGSE / TESTES ELÉTRICOS', 10.3, -9.4);
  label('INSPEÇÃO DE PAINÉIS SOLARES', 8.3, 8.4);
  label('CIRCULAÇÃO', -18, 11.2);
  tex.hasAlpha = true;
  tex.update();
  const plane = MeshBuilder.CreateGround('floorMarkings', { width: W, height: D }, scene);
  plane.position.y = 0.006;
  const m = new PBRMaterial('floorMarkingsMat', scene);
  m.albedoTexture = tex;
  m.useAlphaFromAlbedoTexture = true;
  m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  m.metallic = 0; m.roughness = 0.6;
  m.zOffset = -2; m.zOffsetUnits = -2;
  plane.material = m;
  plane.receiveShadows = true;
  plane.isPickable = false;
  return plane;
}

export interface Hall { floor: Mesh; members: Members; updateHoist(dt: number): void; setDoorOpen(fraction: number): void; shadowCasters: Mesh[] }

/** Estrutura do high bay: piso, paredes, treliças, pilares, ponte rolante, portão, mezanino e utilidades. */
export function buildIntegrationHall(scene: Scene, mats: MaterialLibrary, robotZones: Vector3[], robotR: number): Hall {
  const { width: W, depth: D, height: H } = HALL;
  const mem = new Members(scene, mats);
  const floor = MeshBuilder.CreateGround('floor', { width: W, height: D }, scene);
  floor.material = mats.get('floorTile');
  floor.receiveShadows = true;
  floorMarkings(scene, robotZones, robotR);

  // Paredes: painel de sala limpa branco até 6 m, painel metálico acima; parede do fundo com o portão
  const wallLow = mats.get('cleanroomPanel'), wallHigh = mats.get('wallPanel');
  const wall = (name: string, w: number, h: number, y: number, pos: Vector3, rotY: number, mat: Material) => {
    const p = MeshBuilder.CreatePlane(name, { width: w, height: h, sideOrientation: Mesh.DOUBLESIDE }, scene);
    p.position = new Vector3(pos.x, y, pos.z); p.rotation.y = rotY; p.material = mat; p.isPickable = false;
    return p;
  };
  const sides: [string, number, Vector3, number][] = [
    ['N', W, new Vector3(0, 0, -D / 2), Math.PI], ['W', D, new Vector3(-W / 2, 0, 0), -Math.PI / 2], ['E', D, new Vector3(W / 2, 0, 0), Math.PI / 2],
  ];
  for (const [n, w, pos, r] of sides) {
    wall(`wallLow${n}`, w, 6, 3, pos, r, wallLow);
    wall(`wallHigh${n}`, w, H - 6, 6 + (H - 6) / 2, pos, r, wallHigh);
  }
  // Parede do portão (+Z): dois painéis laterais e uma verga sobre o vão
  const sideW = (W - HALL.doorW) / 2;
  for (const s of [-1, 1]) {
    wall(`wallDoorLow${s}`, sideW, 6, 3, new Vector3(s * (HALL.doorW / 2 + sideW / 2), 0, D / 2), 0, wallLow);
    wall(`wallDoorHigh${s}`, sideW, H - 6, 6 + (H - 6) / 2, new Vector3(s * (HALL.doorW / 2 + sideW / 2), 0, D / 2), 0, wallHigh);
  }
  wall('wallLintel', HALL.doorW, H - HALL.doorH, HALL.doorH + (H - HALL.doorH) / 2, new Vector3(0, 0, D / 2), 0, wallHigh);
  // Portão vertical de painéis (fechado, vedado), batentes e guias
  const doorPanels = Array.from({ length: 8 }, (_, k) => {
    const panel = MeshBuilder.CreateBox(`integration-door-panel-${k}`, { width: HALL.doorW, height: 1.45, depth: 0.18 }, scene);
    panel.position.set(0, 0.75 + k * 1.5, D / 2 - 0.15);
    panel.material = mats.get('doorPanel'); panel.isPickable = false;
    return panel;
  });
  // Antecâmara realmente modelada atrás do portão. As folhas recolhem acima da verga,
  // simulando um portão seccional em vez de deixar a câmera atravessar uma parede.
  const vestibule = MeshBuilder.CreateGround('door-vestibule', { width: HALL.doorW, height: 9 }, scene);
  vestibule.position.z = D / 2 + 4.5; vestibule.material = mats.get('floorTile');
  for (const sign of [-1,1]) wall(`vestibule-side-${sign}`, 9, 7, 3.5, new Vector3(sign*HALL.doorW/2,0,D/2+4.5), Math.PI/2, wallLow);
  const vestibuleCeiling = MeshBuilder.CreateBox('vestibule-ceiling',{width:HALL.doorW,height:0.3,depth:9},scene);
  vestibuleCeiling.position.set(0,7,D/2+4.5); vestibuleCeiling.material=mats.get('wallPanel');
  const vestibuleEnd = wall('vestibule-end',HALL.doorW,7,3.5,new Vector3(0,0,D/2+9),0,wallHigh);
  vestibuleEnd.material = mats.get('darkSteel');
  const setDoorOpen = (fraction: number) => {
    for (let k=0;k<doorPanels.length;k++) {
      const panel = doorPanels[k]!;
      panel.position.y = 0.75 + k*1.5 + HALL.doorH*Math.max(0,Math.min(1,fraction));
      panel.setEnabled(panel.position.y < HALL.doorH+0.7);
    }
  };
  for (const s of [-1, 1]) mem.block(new Vector3(s * (HALL.doorW / 2 + 0.25), HALL.doorH / 2, D / 2 - 0.2), new Vector3(0.5, HALL.doorH, 0.5), 'darkSteel');
  mem.block(new Vector3(0, HALL.doorH + 0.3, D / 2 - 0.2), new Vector3(HALL.doorW + 1, 0.6, 0.5), 'darkSteel');
  // Chapas, travas e soleira do portão de vedação.
  for (const x of [-HALL.doorW / 2 + 0.14, HALL.doorW / 2 - 0.14]) {
    mem.block(new Vector3(x, HALL.doorH * 0.5, D / 2 - 0.285), new Vector3(0.12, HALL.doorH, 0.07), 'rubber');
    for (let y = 0.55; y < HALL.doorH; y += 1.5) {
      mem.block(new Vector3(x, y, D / 2 - 0.34), new Vector3(0.25, 0.15, 0.08), 'galvanized');
    }
  }
  mem.block(new Vector3(0, 0.023, D / 2 - 0.32), new Vector3(HALL.doorW, 0.046, 0.22), 'rubber');
  // Teto
  const roof = MeshBuilder.CreatePlane('roof', { width: W, height: D, sideOrientation: Mesh.DOUBLESIDE }, scene);
  roof.rotation.x = Math.PI / 2; roof.position.y = H + 2.2; roof.material = mats.get('wallPanel'); roof.isPickable = false;

  // Parede de filtros HEPA (fluxo horizontal): módulos de 1,2 m na parede oeste, de 0,5 m a 6 m
  for (let z = -D / 2 + 3; z < D / 2 - 3; z += 1.25) for (let y = 0.9; y < 6; y += 1.25) mem.block(new Vector3(-W / 2 + 0.06, y, z), new Vector3(0.08, 1.18, 1.18), 'hepaFilter');
  // Grelhas de retorno junto ao piso na parede leste
  for (let z = -D / 2 + 4; z < D / 2 - 4; z += 3) mem.block(new Vector3(W / 2 - 0.04, 0.35, z), new Vector3(0.05, 0.5, 2.2), 'grating');

  // Pilares (perfil H) a cada 8,3 m nas paredes laterais e treliças de cobertura (Pratt) apoiadas neles
  const bays = 6, bay = D / bays;
  for (let b = 0; b <= bays; b++) {
    const z = -D / 2 + b * bay;
    for (const s of [-1, 1]) {
      const x = s * (W / 2 - 0.5);
      mem.block(new Vector3(x, H / 2, z), new Vector3(0.5, H, 0.08), 'steel');
      mem.block(new Vector3(x - s * 0.21, H / 2, z), new Vector3(0.06, H, 0.5), 'steel');
      mem.block(new Vector3(x + s * 0.21, H / 2, z), new Vector3(0.06, H, 0.5), 'steel');
      mem.block(new Vector3(x, 0.12, z), new Vector3(0.74, 0.19, 0.72), 'concrete');
      mem.block(new Vector3(x, 0.235, z), new Vector3(0.63, 0.045, 0.62), 'galvanized');
      for (const dx of [-0.255, 0.255]) for (const dz of [-0.245, 0.245]) {
        const p = new Vector3(x + dx, 0.25, z + dz);
        mem.bar(p, p.add(new Vector3(0, 0.058, 0)), 0.062, 0.062, 'steel', 'cyl');
      }
      // Consola da viga de rolamento da ponte
      mem.block(new Vector3(x - s * 0.6, HALL.craneY - 0.6, z), new Vector3(0.9, 0.5, 0.45), 'steel');
    }
    // Treliça: banzos superior (inclinado) e inferior, montantes e diagonais
    const yb = H, panels = 10;
    const top = (x: number) => H + 2 - Math.abs(x) / (W / 2) * 1.6;
    mem.bar(new Vector3(-W / 2 + 0.5, yb, z), new Vector3(W / 2 - 0.5, yb, z), 0.22, 0.22, 'galvanized');
    mem.bar(new Vector3(-W / 2 + 0.5, top(-W / 2 + 0.5), z), new Vector3(0, top(0), z), 0.22, 0.22, 'galvanized');
    mem.bar(new Vector3(0, top(0), z), new Vector3(W / 2 - 0.5, top(W / 2 - 0.5), z), 0.22, 0.22, 'galvanized');
    for (let i = 0; i <= panels; i++) {
      const x = -W / 2 + 0.5 + (i / panels) * (W - 1);
      mem.bar(new Vector3(x, yb, z), new Vector3(x, top(x), z), 0.12, 0.12, 'galvanized');
      if (i < panels) {
        const x2 = -W / 2 + 0.5 + ((i + 1) / panels) * (W - 1);
        // Diagonais tracionadas apontando para o centro (Pratt)
        if (x2 <= 0.01) mem.bar(new Vector3(x, top(x), z), new Vector3(x2, yb, z), 0.1, 0.1, 'galvanized');
        else mem.bar(new Vector3(x, yb, z), new Vector3(x2, top(x2), z), 0.1, 0.1, 'galvanized');
      }
    }
    // Luminárias LED de alta baia penduradas sob o banzo inferior
    if (b < bays) for (let i = -3; i <= 3; i++) {
      const p = new Vector3(i * (W / 7.5), yb - 1.2, z + bay / 2);
      mem.bar(p.add(new Vector3(0, 0.25, 0)), new Vector3(p.x, yb, p.z), 0.02, 0.02, 'darkSteel', 'cyl');
      mem.block(p, new Vector3(0.6, 0.1, 0.6), 'lampEmissive');
      mem.block(p.add(new Vector3(0, 0.12, 0)), new Vector3(0.66, 0.14, 0.66), 'darkSteel');
    }
  }
  // Terças longitudinais
  for (let i = -4; i <= 4; i++) mem.bar(new Vector3(i * (W / 9), H + 2 - Math.abs(i * (W / 9)) / (W / 2) * 1.6 - 0.2, -D / 2), new Vector3(i * (W / 9), H + 2 - Math.abs(i * (W / 9)) / (W / 2) * 1.6 - 0.2, D / 2), 0.15, 0.25, 'galvanized');

  // Ponte rolante: vigas de rolamento, viga-caixão da ponte, carro, cabos, moitão com gancho e guarda-chuva
  for (const s of [-1, 1]) mem.block(new Vector3(s * (W / 2 - 1.2), HALL.craneY - 0.1, 0), new Vector3(0.5, 0.9, D - 1), 'yellowSafety');
  const bridgeZ = -6;
  for (const s of [-1, 1]) mem.block(new Vector3(0, HALL.craneY + 0.6, bridgeZ + s * 0.9), new Vector3(W - 2.6, 1.3, 0.5), 'yellowSafety');
  for (const s of [-1, 1]) mem.block(new Vector3(s * (W / 2 - 1.6), HALL.craneY + 0.5, bridgeZ), new Vector3(1, 0.9, 2.6), 'yellowSafety');
  const trolleyX = -4;
  mem.block(new Vector3(trolleyX, HALL.craneY + 1.45, bridgeZ), new Vector3(2.2, 0.8, 2.4), 'darkSteel');
  for (const dx of [-0.8, 0.8]) {
    mem.block(new Vector3(trolleyX + dx, HALL.craneY + 1.05, bridgeZ), new Vector3(0.35, 0.56, 2.65), 'galvanized');
    for (const side of [-1, 1]) {
      const axle = new Vector3(trolleyX + dx, HALL.craneY + 1.08, bridgeZ + side * 1.06);
      mem.bar(axle, axle.add(new Vector3(0, 0, side * 0.32)), 0.42, 0.42, 'darkSteel', 'cyl');
    }
  }
  const hoist = new TransformNode('bridge-crane-hoist', scene);
  hoist.position.set(trolleyX, 9.2, bridgeZ);
  const hoistParts: Mesh[] = [];
  const loadPart = (mesh: Mesh, mat: MaterialKey, pos: Vector3) => {
    mesh.parent = hoist; mesh.position.copyFrom(pos); mesh.material = mats.get(mat);
    mesh.isPickable = false; mesh.receiveShadows = true;
    hoistParts.push(mesh);
    return mesh;
  };
  const loadBox = (name: string, width: number, height: number, depth: number, mat: MaterialKey, pos: Vector3) =>
    loadPart(MeshBuilder.CreateBox(name, { width, height, depth }, scene), mat, pos);
  const cables = [-0.18, 0.18].map(dx => {
    const cable = MeshBuilder.CreateCylinder('bridge-crane-cable-' + dx, { diameter: 0.03, height: 1, tessellation: 8 }, scene);
    cable.material = mats.get('steel'); cable.isPickable = false; cable.position.set(trolleyX + dx, 0, bridgeZ);
    return cable;
  });
  loadBox('crane-pulley-block', 0.6, 0.56, 0.36, 'yellowSafety', new Vector3(0, 0.12, 0));
  for (const x of [-0.165, 0.165]) {
    const pulley = loadPart(MeshBuilder.CreateCylinder('crane-sheave', { diameter: 0.28, height: 0.045, tessellation: 16 }, scene), 'steel', new Vector3(x, 0.14, 0.197));
    pulley.rotation.x = Math.PI / 2;
  }
  loadPart(MeshBuilder.CreateTube('crane-forged-hook', {
    path: [new Vector3(0, -0.1, 0), new Vector3(0, -0.32, 0), new Vector3(0.03, -0.49, 0),
      new Vector3(0.18, -0.56, 0), new Vector3(0.34, -0.51, 0), new Vector3(0.38, -0.37, 0),
      new Vector3(0.32, -0.28, 0)],
    radius: 0.051, tessellation: 10, cap: Mesh.CAP_ALL,
  }, scene), 'steel', Vector3.Zero());
  loadPart(MeshBuilder.CreateCylinder('crane-cleanroom-parasol', { diameterTop: 0.22, diameterBottom: 1.65, height: 0.33, tessellation: 24 }, scene),
    'paintedWhite', new Vector3(0, 0.95, 0));
  loadBox('hoist-load-spreader', 2.9, 0.19, 0.21, 'yellowSafety', new Vector3(0, -1.22, 0));
  const sling = (name: string, start: Vector3, end: Vector3) => loadPart(MeshBuilder.CreateTube(name, {
    path: [start, end], radius: 0.026, tessellation: 8,
  }, scene), 'darkSteel', Vector3.Zero());
  for (const side of [-1, 1]) {
    sling('spreader-bridle', new Vector3(0.13, -0.49, 0), new Vector3(side * 1.35, -1.12, 0));
    for (const z of [-0.58, 0.58]) {
      sling('load-sling', new Vector3(side * 1.35, -1.3, 0), new Vector3(side * 1.09, -2.03, z));
    }
  }
  // Estrutura de voo em berço de manuseio: içada no setor isolado, sem passar sobre a célula.
  loadBox('lift-fixture-skid', 2.68, 0.14, 1.62, 'blueWall', new Vector3(0, -2.78, 0));
  const payload = loadPart(MeshBuilder.CreateCylinder('hoisted-structural-interface', {
    diameterTop: 1.9, diameterBottom: 2.12, height: 0.64, tessellation: 32,
  }, scene), 'mliSilver', new Vector3(0, -2.4, 0));
  for (let k = 0; k < 12; k++) {
    const a = k * Math.PI / 6;
    loadBox('instrument-interface-lug', 0.085, 0.09, 0.14, 'titanium', new Vector3(Math.cos(a) * 0.96, payload.position.y + 0.33, Math.sin(a) * 0.96));
  }
  let hoistTime = 0;
  const updateHoist = (dt: number) => {
    hoistTime += dt;
    // Curso vertical curto, com patamares de inspeção e partida/parada sem salto.
    const phase = (hoistTime % 28) / 28;
    const travel = Math.min(1, Math.max(0, (0.5 - Math.abs(phase - 0.5)) * 4 - 0.42));
    hoist.position.y = 9.2 + 0.85 * travel * travel * (3 - 2 * travel);
    const top = HALL.craneY + 1;
    const bottom = hoist.position.y + 0.4;
    for (const cable of cables) {
      cable.position.y = (top + bottom) / 2;
      cable.scaling.y = top - bottom;
    }
  };
  updateHoist(0);

  // Mezanino de observação na parede norte: laje, pilares, guarda-corpo e escada
  const mezY = 4.5, mezD = 3;
  mem.block(new Vector3(0, mezY, -D / 2 + mezD / 2), new Vector3(W - 4, 0.25, mezD), 'grating');
  for (let x = -W / 2 + 3; x <= W / 2 - 3; x += 5) mem.block(new Vector3(x, mezY / 2, -D / 2 + mezD), new Vector3(0.25, mezY, 0.25), 'steel');
  mem.bar(new Vector3(-W / 2 + 2, mezY + 1.1, -D / 2 + mezD), new Vector3(W / 2 - 2, mezY + 1.1, -D / 2 + mezD), 0.05, 0.05, 'yellowSafety', 'cyl');
  mem.bar(new Vector3(-W / 2 + 2, mezY + 0.55, -D / 2 + mezD), new Vector3(W / 2 - 2, mezY + 0.55, -D / 2 + mezD), 0.04, 0.04, 'yellowSafety', 'cyl');
  for (let x = -W / 2 + 2; x <= W / 2 - 2; x += 1.5) mem.bar(new Vector3(x, mezY + 0.12, -D / 2 + mezD), new Vector3(x, mezY + 1.1, -D / 2 + mezD), 0.04, 0.04, 'yellowSafety', 'cyl');
  // Escada de acesso ao mezanino (degraus de 18 cm × 28 cm)
  const steps = Math.ceil(mezY / 0.18);
  for (let k = 0; k < steps; k++) mem.block(new Vector3(W / 2 - 3, 0.09 + k * 0.18, -D / 2 + mezD + 0.6 + (steps - k) * 0.28), new Vector3(1.2, 0.05, 0.3), 'grating');
  for (const s of [-1, 1]) mem.bar(new Vector3(W / 2 - 3 + s * 0.62, 1, -D / 2 + mezD + 0.6 + steps * 0.28), new Vector3(W / 2 - 3 + s * 0.62, mezY + 1, -D / 2 + mezD + 0.6), 0.05, 0.05, 'yellowSafety', 'cyl');
  // Janela de observação no fundo do mezanino (vidro)
  const glass = MeshBuilder.CreatePlane('mezWindow', { width: W - 8, height: 2 }, scene);
  glass.position = new Vector3(0, mezY + 1.6, -D / 2 + 0.05); glass.rotation.y = Math.PI; glass.material = mats.get('glass');

  // Galeria de observação envidraçada acima do mezanino; montantes, vergas e rodapé lavável.
  for (let k = -5; k <= 5; k++) {
    const x = k * 2.7;
    mem.block(new Vector3(x, 6.54, -D / 2 + 0.08), new Vector3(2.59, 1.71, 0.11), 'darkSteel');
    mem.block(new Vector3(x, 6.54, -D / 2 + 0.145), new Vector3(2.43, 1.54, 0.075), 'glass');
    mem.block(new Vector3(x - 1.27, 6.54, -D / 2 + 0.19), new Vector3(0.09, 1.76, 0.12), 'aluminum');
  }
  for (const y of [5.66, 7.43]) mem.block(new Vector3(0, y, -D / 2 + 0.18), new Vector3(30.1, 0.13, 0.22), 'galvanized');

  // Antecâmara com chuveiro de ar (entrada de pessoas) ao lado do portão
  mem.block(new Vector3(-W / 2 + 3, 1.3, D / 2 - 1.6), new Vector3(2.4, 2.6, 3), 'cleanroomPanel');
  mem.block(new Vector3(-W / 2 + 3, 1.1, D / 2 - 3.12), new Vector3(1.0, 2.1, 0.06), 'glass');

  // Calhas de cabos e tubulações nas paredes leste e oeste a 7 m (energia, rede, nitrogênio, ar comprimido)
  for (const s of [-1, 1]) {
    mem.block(new Vector3(s * (W / 2 - 0.5), 7, 0), new Vector3(0.6, 0.12, D - 2), 'galvanized');
    for (const [dy, mat] of [[0.35, 'paintedWhite'], [0.55, 'blueWall']] as const) mem.bar(new Vector3(s * (W / 2 - 0.4), 7 + dy, -D / 2 + 1), new Vector3(s * (W / 2 - 0.4), 7 + dy, D / 2 - 1), 0.12, 0.12, mat, 'cyl');
  }
  // Dutos de insuflamento, juntas flangeadas e bocas de retorno.
  for (const x of [-15.2, 15.2]) {
    mem.block(new Vector3(x, 11.4, 0), new Vector3(1.35, 0.76, 43), 'galvanized');
    for (let z = -20; z <= 20; z += 4) {
      mem.block(new Vector3(x, 11.4, z), new Vector3(1.44, 0.86, 0.12), 'aluminum');
      mem.block(new Vector3(x, 10.99, z + 1.5), new Vector3(1.14, 0.09, 0.84), 'hepaFilter');
      for (const dx of [-0.66, 0.66]) {
        mem.bar(new Vector3(x + dx, 11.05, z), new Vector3(x + dx, H, z), 0.034, 0.034, 'steel', 'cyl');
      }
    }
  }

  // Pontos de energia e gases descendo da calha leste para a área de testes
  for (const z of [-8, -4]) {
    mem.bar(new Vector3(W / 2 - 0.5, 7, z), new Vector3(W / 2 - 0.5, 1.2, z), 0.12, 0.08, 'galvanized');
    mem.block(new Vector3(W / 2 - 0.55, 1.1, z), new Vector3(0.25, 0.5, 0.4), 'paintedWhite');
  }
  const shadowCasters = [...mem.all(), ...hoistParts, ...doorPanels];
  return { floor, members: mem, updateHoist, setDoorOpen, shadowCasters };
}

/** Equipamentos de integração e teste, posicionados por área de trabalho. Devolve as malhas (para sombras). */
export function buildHallEquipment(scene: Scene, mats: MaterialLibrary, mem: Members): Mesh[] {
  const out: Mesh[] = [];
  const screenMat = (name: string, c: Color3) => {
    const m = mats.variant('blackAnodized', name);
    m.emissiveColor = c;
    m.emissiveIntensity = 0.8;
    return m;
  };
  const screenA = screenMat('egseScreenA', new Color3(0.12, 0.32, 0.45));
  const screenB = screenMat('egseScreenB', new Color3(0.1, 0.38, 0.22));
  const screen = (p: Vector3, yaw: number, w: number, h: number, mat: PBRMaterial) => {
    const s = MeshBuilder.CreatePlane(`screen${p.x.toFixed(1)}${p.z.toFixed(1)}${p.y.toFixed(1)}`, { width: w, height: h }, scene);
    s.position = p; s.rotation.y = yaw; s.material = mat; s.isPickable = false;
    out.push(s);
  };

  // ── EGSE: 4 racks de 19" (0,6 × 1,0 × 2,0 m) com telas e painéis, bancada com monitores, cadeira
  for (let k = 0; k < 4; k++) {
    const z = -9 + k * 0.65;
    mem.block(new Vector3(16.3, 1.0, z), new Vector3(1.0, 2.0, 0.6), 'rackGrey');
    mem.block(new Vector3(15.78, 1.0, z), new Vector3(0.04, 1.9, 0.56), 'blackAnodized');
    screen(new Vector3(15.75, 1.45, z), -Math.PI / 2, 0.48, 0.32, k % 2 ? screenA : screenB);
    for (let u = 0; u < 5; u++) mem.block(new Vector3(15.74, 0.35 + u * 0.18, z), new Vector3(0.02, 0.12, 0.5), u % 2 ? 'aluminum' : 'darkSteel');
  }
  for (let rack = 0; rack < 4; rack++) {
    const z = -9 + rack * 0.65;
    for (let row = 0; row < 5; row++) {
      mem.block(new Vector3(15.717, 0.36 + row * 0.18, z - 0.13), new Vector3(0.014, 0.013, 0.20), 'grating');
      mem.block(new Vector3(15.715, 0.36 + row * 0.18, z + 0.16), new Vector3(0.012, 0.017, 0.022), row % 2 ? 'lampEmissive' : 'padGreen');
    }
  }
  // Bancada de controle com dois monitores e teclado
  mem.block(new Vector3(13, 0.74, -5.2), new Vector3(2.4, 0.05, 0.8), 'paintedWhite');
  for (const dx of [-1.1, 1.1]) mem.block(new Vector3(13 + dx, 0.37, -5.2), new Vector3(0.06, 0.74, 0.7), 'darkSteel');
  for (const dx of [-0.5, 0.5]) {
    mem.block(new Vector3(13 + dx, 0.9, -5.45), new Vector3(0.08, 0.3, 0.08), 'darkSteel');
    mem.block(new Vector3(13 + dx, 1.12, -5.45), new Vector3(0.62, 0.38, 0.04), 'blackAnodized');
    screen(new Vector3(13 + dx, 1.12, -5.425), Math.PI, 0.58, 0.34, dx < 0 ? screenA : screenB);
  }
  mem.block(new Vector3(13, 0.78, -5.05), new Vector3(0.45, 0.02, 0.15), 'darkSteel');
  // Cabos do EGSE até a sonda, em protetores de piso
  mem.block(new Vector3(8.2, 0.03, -3.6), new Vector3(9.5, 0.05, 0.3), 'rubber', 0.18);

  // ── Inspeção de painel solar: mesa de granito com um painel deitado, luminária de inspeção
  mem.block(new Vector3(12.5, 0.45, 6.4), new Vector3(3.4, 0.9, 1.6), 'darkSteel');
  mem.block(new Vector3(12.5, 0.93, 6.4), new Vector3(3.3, 0.06, 1.5), 'concrete');
  const panel = MeshBuilder.CreateBox('inspectionPanel', { width: 2.6, height: 0.03, depth: 1.1 }, scene);
  panel.position = new Vector3(12.5, 0.975, 6.4); panel.material = mats.get('solarCell'); out.push(panel);
  const lampArm = MeshBuilder.CreateCylinder('inspectionLampArm', { diameter: 0.05, height: 1.4 }, scene);
  lampArm.position = new Vector3(14.1, 1.6, 7.1); lampArm.material = mats.get('aluminum');
  mem.block(new Vector3(13.6, 2.3, 6.8), new Vector3(1.0, 0.06, 0.25), 'lampEmissive');
  // Suporte vertical de painéis (aguardando instalação)
  for (let k = 0; k < 2; k++) {
    const p = MeshBuilder.CreateBox(`storedPanel${k}`, { width: 0.03, height: 1.1, depth: 2.4 }, scene);
    p.position = new Vector3(9.4 + k * 0.25, 1.05, 6.3); p.material = mats.get('carbon'); out.push(p);
  }
  mem.block(new Vector3(9.5, 0.25, 6.3), new Vector3(0.9, 0.5, 2.6), 'orangePaint');

  // ── Carrinho de purga de nitrogênio (cilindros de gás) com mangueira até a sonda
  mem.block(new Vector3(3.6, 0.35, -4.2), new Vector3(1.0, 0.5, 0.6), 'blueWall');
  for (const dx of [-0.25, 0.25]) {
    const cyl = MeshBuilder.CreateCylinder(`n2bottle${dx}`, { diameter: 0.23, height: 1.45, tessellation: 18 }, scene);
    cyl.position = new Vector3(3.6 + dx, 1.3, -4.2); cyl.material = mats.get('darkSteel'); out.push(cyl);
  }
  const hose = MeshBuilder.CreateTube('n2hose', { path: [new Vector3(3.6, 2.05, -4.2), new Vector3(3.0, 1.2, -3.6), new Vector3(1.6, 0.05, -2.6), new Vector3(1.0, 0.6, -1.4)], radius: 0.02, tessellation: 8 }, scene);
  hose.material = mats.get('blueWall'); out.push(hose);

  // ── Carrinhos de ferramentas e bancadas na borda da célula
  const cart = (x: number, z: number, yaw: number) => {
    mem.block(new Vector3(x, 0.55, z), new Vector3(0.9, 0.85, 0.55), 'robotOrange', yaw);
    mem.block(new Vector3(x, 1.0, z), new Vector3(0.95, 0.04, 0.6), 'darkSteel', yaw);
    for (let k = 0; k < 4; k++) mem.block(new Vector3(x, 0.32 + k * 0.17, z + 0.28 * Math.cos(yaw)), new Vector3(0.8, 0.02, 0.02), 'aluminum', yaw);
  };
  cart(-7.8, -6.5, 0.2);
  cart(7.5, 2.8, -0.3);
  // Postos de conferência junto ao corredor de inspeção: leitor, estojo ESD e alça.
  for (const x of [-12, -4, 4, 12]) {
    mem.block(new Vector3(x, 0.47, 9.65), new Vector3(0.08, 0.94, 0.08), 'galvanized');
    mem.block(new Vector3(x, 0.95, 9.65), new Vector3(0.5, 0.05, 0.34), 'aluminum');
    mem.block(new Vector3(x, 1.02, 9.65), new Vector3(0.36, 0.1, 0.24), 'blackAnodized');
    mem.block(new Vector3(x, 1.075, 9.65), new Vector3(0.24, 0.012, 0.13), 'glass');
    mem.block(new Vector3(x, 0.03, 9.65), new Vector3(0.42, 0.06, 0.38), 'darkSteel');
  }
  // Bancada de preparação com microscópio/estereoscópio e tela
  mem.block(new Vector3(-9.5, 0.88, 6.2), new Vector3(2.4, 0.05, 0.9), 'paintedWhite');
  for (const dx of [-1.1, 1.1]) mem.block(new Vector3(-9.5 + dx, 0.44, 6.2), new Vector3(0.06, 0.88, 0.8), 'darkSteel');
  mem.block(new Vector3(-9.9, 1.12, 6.0), new Vector3(0.25, 0.4, 0.25), 'paintedWhite');
  mem.block(new Vector3(-8.9, 1.15, 6.4), new Vector3(0.5, 0.35, 0.04), 'blackAnodized');
  screen(new Vector3(-8.9, 1.15, 6.42), 0, 0.46, 0.3, screenA);

  // ── Plataforma elevatória tesoura (diante da face frontal da sonda, fora do dolly) com guarda-corpo: piso a 2,4 m
  const lift = new Vector3(-1.2, 0, -3.25), liftH = 2.4;
  mem.block(lift.add(new Vector3(0, 0.35, 0)), new Vector3(1.2, 0.5, 2.2), 'orangePaint');
  for (const s of [-1, 1]) for (let k = 0; k < 3; k++) {
    const y0 = 0.6 + (k * (liftH - 0.6)) / 3, y1 = 0.6 + ((k + 1) * (liftH - 0.6)) / 3;
    mem.bar(new Vector3(lift.x + s * 0.5, y0, lift.z - 0.9), new Vector3(lift.x + s * 0.5, y1, lift.z + 0.9), 0.08, 0.06, 'darkSteel');
    mem.bar(new Vector3(lift.x + s * 0.5, y0, lift.z + 0.9), new Vector3(lift.x + s * 0.5, y1, lift.z - 0.9), 0.08, 0.06, 'darkSteel');
  }
  mem.block(lift.add(new Vector3(0, liftH, 0)), new Vector3(1.2, 0.08, 2.2), 'grating');
  for (const [dx, dz, w, d] of [[0.58, 0, 0.04, 2.2], [-0.58, 0, 0.04, 2.2], [0, 1.08, 1.2, 0.04], [0, -1.08, 1.2, 0.04]] as const) {
    mem.block(lift.add(new Vector3(dx, liftH + 1.1, dz)), new Vector3(w, 0.04, d), 'yellowSafety');
    mem.block(lift.add(new Vector3(dx, liftH + 0.55, dz)), new Vector3(w, 0.03, d), 'yellowSafety');
  }
  for (const dx of [-0.58, 0.58]) for (const dz of [-1.08, 1.08]) mem.block(lift.add(new Vector3(dx, liftH + 0.55, dz)), new Vector3(0.04, 1.1, 0.04), 'yellowSafety');

  // Cilindros hidráulicos, cabeças dos pinos e conjunto de translação da plataforma.
  for (const x of [-0.36, 0.36]) {
    mem.bar(lift.add(new Vector3(x, 0.53, 0.6)), lift.add(new Vector3(x, 1.25, -0.34)), 0.14, 0.14, 'darkSteel', 'cyl');
    mem.bar(lift.add(new Vector3(x, 1.25, -0.34)), lift.add(new Vector3(x, 1.63, -0.86)), 0.074, 0.074, 'steel', 'cyl');
  }
  for (const side of [-1, 1]) {
    for (let tier = 0; tier < 3; tier++) {
      const y = 0.9 + tier * 0.6;
      mem.bar(lift.add(new Vector3(side * 0.48, y, 0)), lift.add(new Vector3(side * 0.58, y, 0)), 0.13, 0.13, 'titanium', 'cyl');
    }
    for (const z of [-0.81, 0.81]) {
      const x = side * 0.57;
      mem.bar(lift.add(new Vector3(x * 0.82, 0.226, z)), lift.add(new Vector3(x * 1.21, 0.226, z)), 0.42, 0.42, 'rubber', 'cyl');
      mem.bar(lift.add(new Vector3(x * 1.21, 0.226, z)), lift.add(new Vector3(x * 1.25, 0.226, z)), 0.19, 0.19, 'aluminum', 'cyl');
    }
  }
  mem.block(lift.add(new Vector3(0.58, liftH + 0.87, 0.69)), new Vector3(0.19, 0.27, 0.42), 'darkSteel');
  mem.block(lift.add(new Vector3(0.58, liftH + 1.02, 0.65)), new Vector3(0.13, 0.026, 0.18), 'glass');

  // ── Escada de plataforma móvel (atrás da sonda) com degraus e corrimão
  const st = new Vector3(2.2, 0, 4.6);
  for (let k = 0; k < 8; k++) mem.block(st.add(new Vector3(0, 0.2 + k * 0.22, -k * 0.25)), new Vector3(0.8, 0.04, 0.26), 'grating');
  mem.block(st.add(new Vector3(0, 1.82, -2.2)), new Vector3(0.9, 0.06, 0.9), 'grating');
  for (const s of [-1, 1]) {
    mem.bar(st.add(new Vector3(s * 0.43, 0, 0.1)), st.add(new Vector3(s * 0.43, 1.85, -1.9)), 0.05, 0.08, 'aluminum');
    mem.bar(st.add(new Vector3(s * 0.43, 1.0, 0.1)), st.add(new Vector3(s * 0.43, 2.85, -1.9)), 0.04, 0.04, 'yellowSafety', 'cyl');
    mem.bar(st.add(new Vector3(s * 0.45, 0, -2.65)), st.add(new Vector3(s * 0.45, 1.85, -2.65)), 0.06, 0.06, 'aluminum');
  }
  // Área de logística atrás do posto de integração: estantes, contentores e suportes de transporte.
  const caseAt = (x: number, y: number, z: number, w: number, h: number, d: number, mat: MaterialKey) => {
    mem.block(new Vector3(x, y + h / 2, z), new Vector3(w, h, d), mat);
    for (const side of [-1, 1]) {
      mem.block(new Vector3(x + side * w * 0.31, y + h * 0.76, z + d / 2 + 0.018), new Vector3(0.1, 0.14, 0.042), 'steel');
      mem.block(new Vector3(x + side * w * 0.46, y + h * 0.49, z + d / 2), new Vector3(0.072, h, 0.08), 'darkSteel');
    }
    mem.block(new Vector3(x, y + h * 0.88, z), new Vector3(w + 0.025, 0.045, d + 0.025), 'rubber');
    mem.block(new Vector3(x, y + h * 0.51, z + d / 2 + 0.026), new Vector3(w * 0.22, h * 0.19, 0.022), 'paintedWhite');
  };
  for (const [x, z] of [[-13.9, -11.8], [13.1, -13.6], [-14.2, 15.7], [13.8, 15.7]] as const) {
    for (const dx of [-1.63, 1.63]) for (const dz of [-0.47, 0.47]) {
      mem.block(new Vector3(x + dx, 1.18, z + dz), new Vector3(0.08, 2.36, 0.08), 'blueWall');
    }
    for (const y of [0.27, 1.01, 1.75]) {
      mem.block(new Vector3(x, y, z), new Vector3(3.34, 0.11, 1.02), 'galvanized');
      caseAt(x - 0.83, y + 0.055, z, 1.4, 0.45, 0.75, 'rackGrey');
      caseAt(x + 0.78, y + 0.055, z, 1.29, 0.4, 0.72, 'darkSteel');
    }
    for (const side of [-1, 1]) {
      mem.bar(new Vector3(x - 1.59 * side, 0.3, z - 0.46), new Vector3(x + 1.59 * side, 2.28, z - 0.46), 0.042, 0.042, 'steel');
    }
  }

  // Pórtico móvel de apoio e berço para a peça suspensa. Permanecem atrás da zona de trabalho.
  const gantryX = -5.3, gantryZ = -10.3;
  mem.block(new Vector3(gantryX, 4.27, gantryZ), new Vector3(4.65, 0.34, 0.28), 'yellowSafety');
  for (const side of [-1, 1]) {
    const x = gantryX + side * 2.12;
    mem.block(new Vector3(x, 0.29, gantryZ), new Vector3(0.3, 0.19, 2.03), 'blueWall');
    mem.bar(new Vector3(x, 0.39, gantryZ), new Vector3(x, 4.3, gantryZ), 0.23, 0.26, 'blueWall');
    for (const dz of [-0.69, 0.69]) {
      mem.bar(new Vector3(x, 0.42, gantryZ + dz), new Vector3(x, 1.39, gantryZ), 0.12, 0.12, 'steel');
      mem.bar(new Vector3(x - 0.14, 0.16, gantryZ + dz), new Vector3(x + 0.14, 0.16, gantryZ + dz), 0.26, 0.26, 'rubber', 'cyl');
    }
  }
  for (const side of [-1, 1]) {
    mem.block(new Vector3(-4 + side * 1.24, 0.38, -6.9), new Vector3(0.15, 0.67, 1.4), 'blueWall');
    mem.block(new Vector3(-4 + side * 1.24, 0.74, -6.9), new Vector3(0.28, 0.08, 1.45), 'rubber');
  }
  caseAt(4.5, 0.14, -7.1, 1.9, 0.81, 1.22, 'rackGrey');
  caseAt(7.4, 0.11, 6.6, 1.18, 0.54, 0.82, 'blueWall');
  return out;
}
