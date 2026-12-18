/** Sequências de ligação em 3D: geometria, perspectiva e movimento reais, não uma captura do canvas.
 * As instalações permanecem em cenas locais distintas; o percurso é uma representação cinematográfica
 * compacta do transporte, não uma reconstrução geográfica do complexo. */
import { AbstractEngine, Color3, Color4, DirectionalLight, HemisphericLight, ImageProcessingConfiguration, type Material, Mesh, MeshBuilder, PBRMaterial, PointLight, Scene, ShaderMaterial, ShadowGenerator, StandardMaterial, Texture, UniversalCamera, Vector3 } from '@babylonjs/core';
import type { LaunchVehicle } from '../../types/catalog';
import { MaterialLibrary, type MaterialKey } from '../entities/materials';
import { environmentCube } from './environment';
import { terrainTextures } from './terrain';
import { buildRocket } from '../entities/rocketModel';
import { smootherStep, type TransitionPlan } from '../core/transitionPlan';
import { TransitCameraSafety } from '../core/cameraSafety';

export interface TransitScene {
  scene: Scene;
  sample(progress: number): void;
  dispose(): void;
}

export function createTransitScene(engine: AbstractEngine, plan: TransitionPlan, vehicle?: LaunchVehicle, materials?: (scene: Scene) => MaterialLibrary): TransitScene {
  const scene = new Scene(engine);
  const exterior = plan.kind === 'rollout' || plan.kind === 'arrival';
  scene.clearColor = exterior ? new Color4(0.48, 0.66, 0.83, 1) : new Color4(0.035,0.045,0.055,1);
  const camera = new UniversalCamera('transit-camera', Vector3.Zero(), scene);
  camera.minZ = 0.08; camera.maxZ = exterior ? 3000 : 200; camera.fov = 0.92;
  scene.activeCamera = camera;
  const textured = !!engine.getRenderingCanvas();
  const library = materials?.(scene) ?? (textured ? new MaterialLibrary(scene) : undefined);
  scene.imageProcessingConfiguration.toneMappingEnabled = textured;
  scene.imageProcessingConfiguration.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
  scene.imageProcessingConfiguration.exposure = exterior ? 1.13 : 1.2;
  if (textured) {
    scene.environmentTexture = environmentCube(scene, exterior ? 'outdoor' : 'hangar');
    scene.environmentIntensity = exterior ? 0.7 : 0.85;
  }
  const ambient = new HemisphericLight('transit-ambient', Vector3.Up(), scene);
  ambient.intensity = exterior ? 0.55 : 0.72;
  ambient.groundColor = new Color3(0.30,0.32,0.35);
  const sun = new DirectionalLight('transit-key', new Vector3(-0.4,-1,0.4), scene);
  sun.intensity = exterior ? 2.4 : 0.9;
  const shadow = textured && exterior ? new ShadowGenerator(1024,sun) : null;
  if (shadow) { shadow.usePercentageCloserFiltering=true; shadow.bias=0.001; }
  const lamps = exterior ? [] : [0,1,2].map(i=>{
    const light=new PointLight(`corridor-light-${i}`,new Vector3(0,4.65,0),scene);
    light.intensity=12; light.range=14; return light;
  });
  const mat = (name: string, rgb: [number,number,number], emissive = false) => {
    const m = new StandardMaterial(name, scene);
    m.diffuseColor = new Color3(...rgb); m.specularColor = new Color3(0.13,0.14,0.15);
    if (emissive) { m.emissiveColor = new Color3(...rgb); m.disableLighting = true; }
    return m;
  };
  const surface = (key: MaterialKey,name: string,rgb:[number,number,number]) => library?.get(key) ?? mat(name,rgb);
  const concrete = surface(exterior?'concrete':'floorTile','transit-concrete',[0.31,0.34,0.37]);
  const steel = surface('darkSteel','transit-steel',[0.18,0.23,0.29]);
  const panel = surface('wallPanel','transit-panel',[0.65,0.70,0.73]);
  const asphalt = surface('asphalt','transit-asphalt',[0.16,0.18,0.20]);
  const yellow = surface('yellowSafety','transit-safety',[0.85,0.58,0.08]);
  const doorMat = surface('doorPanel','transit-door',[0.55,0.59,0.64]);
  const glass = mat('transit-windows',[0.08,0.12,0.17]);
  const lamp = mat('transit-lamp',[0.9,0.95,1],true);
  const blue = mat('transit-display',[0.025,0.12,0.22],true);
  const green = mat('transit-ground',[0.25,0.29,0.20]);
  if (textured && exterior) {
    const terrain=terrainTextures(scene);
    green.diffuseTexture=terrain.albedo; green.diffuseColor=Color3.White();
    green.bumpTexture=terrain.normal; terrain.water.dispose();
  }
  const collisionMeshes: Mesh[] = [];
  const box = (name: string, x: number, y: number, z: number, w: number, h: number, d: number, material: Material) => {
    const m = MeshBuilder.CreateBox(name, {width:w,height:h,depth:d}, scene);
    m.position.set(x,y,z); m.material = material; m.isPickable = false;
    m.receiveShadows=true; collisionMeshes.push(m); return m;
  };
  let doors: ReturnType<typeof box>[] = [];
  let rocket: ReturnType<typeof buildRocket> | undefined;
  let carrier: ReturnType<typeof box> | undefined;
  let horizontal = false;
  if (exterior) {
    scene.fogMode=Scene.FOGMODE_EXP2; scene.fogDensity=0.0013; scene.fogColor=new Color3(0.63,0.74,0.82);
    const terrain=MeshBuilder.CreateGround('site-terrain',{width:2200,height:2200},scene);
    terrain.position.set(0,-0.08,260); terrain.material=green; terrain.receiveShadows=true;
    // Gradiente atmosférico em geometria de céu, sem uma imagem plana de fundo.
    const sky=MeshBuilder.CreateSphere('transit-sky',{diameter:2800,segments:24,sideOrientation:Mesh.BACKSIDE},scene);
    sky.position.set(0,0,100); sky.infiniteDistance=true; sky.applyFog=false;
    const skyMat=new ShaderMaterial('transit-sky-material',scene,{
      vertexSource:`precision highp float;
        attribute vec3 position;
        uniform mat4 worldViewProjection;
        varying vec3 vDirection;
        void main(){vDirection=position;gl_Position=worldViewProjection*vec4(position,1.0);}`,
      fragmentSource:`precision highp float;
        varying vec3 vDirection;
        float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
        float noise(vec2 p){
          vec2 i=floor(p),f=fract(p); f=f*f*(3.0-2.0*f);
          return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
        }
        void main(){
          vec3 d=normalize(vDirection);
          float h=pow(clamp(d.y,0.0,1.0),0.52);
          vec3 color=mix(vec3(0.72,0.82,0.88),vec3(0.22,0.47,0.75),h);
          vec2 uv=d.xz/max(0.13,d.y+0.12)*2.1;
          float clouds=noise(uv)*0.55+noise(uv*2.04)*0.28+noise(uv*4.17)*0.12+noise(uv*8.31)*0.05;
          float w=smoothstep(0.53,0.73,clouds)*smoothstep(0.02,0.24,d.y)*0.8;
          gl_FragColor=vec4(mix(color,vec3(0.93,0.95,0.97),w),1.0);
        }`,
    },{attributes:['position'],uniforms:['worldViewProjection']});
    skyMat.backFaceCulling=false; skyMat.disableDepthWrite=true; sky.material=skyMat;
    sky.renderingGroupId=0; sky.isPickable=false;
    if (asphalt instanceof PBRMaterial) for (const tex of [asphalt.albedoTexture,asphalt.bumpTexture]) {
      if(tex instanceof Texture){tex.uScale=4;tex.vScale=60;}
    }
    box('service-road',0,-0.04,85,23,0.12,360,asphalt);
    for(const x of [-12.3,12.3]) box('road-shoulder',x,0.015,85,2.5,0.15,350,concrete);
    for (const x of [-10.6,10.6]) box('road-edge',x,0.032,85,0.15,0.02,360,yellow);
    for (let z=-40; z<220; z+=18) {
      box('road-marking',0,0.035,z,0.20,0.02,6,panel);
      for (const x of [-15,15]) {
        box('road-post',x,1.2,z,0.24,2.4,0.24,steel);
        box('road-reflector',x,1.9,z,0.28,0.3,0.26,yellow);
      }
    }
    for (const x of [-62,62]) for (let z=20; z<200; z+=65) {
      box('integration-building',x,15,z,36,30,42,panel);
      box('building-roof',x,30.5,z,38,1,44,steel);
      const face=x+(x<0?18:-18);
      box('industrial-bay',face,8,z,0.2,16,22,doorMat);
      for (let k=-2;k<=2;k++) {
        box('facade-column',face+(x<0?0.25:-0.25),15,z+8*k,0.45,30.5,0.5,steel);
        box('clerestory-window',face+(x<0?0.32:-0.32),24,z+8*k+3,0.2,3,5,glass);
      }
      for (const dz of [-12,12]) box('bay-frame',face+(x<0?0.4:-0.4),8,z+dz,0.7,17,0.5,steel);
      box('bay-lintel',face+(x<0?0.4:-0.4),16.8,z,0.6,0.7,24,steel);
      for(const dx of [-9,9]) box('roof-machinery',x+dx,32.5,z+9,4,3,6,panel);
      box('service-annex',x+(x<0?34:-34),3,z+18,13,6,12,panel);
    }
    // Linhas de infraestrutura, perímetro e fachada de destino dão paralaxe e escala.
    for(let z=-20;z<210;z+=14) {
      for(const x of [-25,25]) {
        box('perimeter-post',x,1.5,z,0.15,3,0.15,steel);
        box('perimeter-rail',x,1.65,z+7,0.06,0.1,14,steel);
      }
      if(z%2===0) {
        const x=z%28===0?18:-18;
        box('street-light-pole',x,5.5,z,0.22,11,0.22,steel);
        box('street-light-arm',x+(x>0?-1:1),11,z,2.2,0.15,0.25,steel);
        box('street-luminaire',x+(x>0?-2:2),10.85,z,0.9,0.13,0.4,lamp);
      }
    }
    const towerX=27, towerZ=216;
    for(const x of [towerX-2,towerX+2]) for(const z of [towerZ-2,towerZ+2]) box('service-tower-leg',x,20,z,0.6,40,0.6,steel);
    for(let y=4;y<40;y+=5) {
      box('tower-crossbar',towerX,y,towerZ-2,5,0.45,0.45,steel);
      box('tower-crossbar',towerX,y,towerZ+2,5,0.45,0.45,steel);
      box('tower-platform',towerX,y,towerZ,5.5,0.2,5.5,panel);
    }
    // A montagem escolhida aparece sobre o transportador, sem simular lançamento ou alterar a física.
    if (plan.kind === 'rollout' && vehicle) {
      rocket = buildRocket(scene,library ?? new MaterialLibrary(scene),vehicle);
      horizontal = ['falcon-9','falcon-heavy','soyuz','new-glenn'].includes(vehicle.id);
      const length = horizontal ? rocket.height + 5 : 19;
      carrier = box('rollout-carrier',0,1.2,35,15,2.4,length,steel);
      for (const x of [-6,6]) for (const z of [-length*0.38,length*0.38]) {
        const track = box('crawler-track',x,0.65,35+z,2.5,1.3,5,asphalt);
        track.parent = carrier; track.position.set(x,-0.55,z);
      }
      rocket.root.parent=carrier;
      if (horizontal) {
        rocket.root.rotation.x=Math.PI/2;
        rocket.root.position.set(0,1.2+rocket.diameter*0.65,-rocket.height/2);
      } else rocket.root.position.set(0,1.2,0);
    }
    for (const x of [-6,6]) box('service-gate',x,4,205,0.7,8,0.75,steel);
    box('service-gate-top',0,8,205,13,0.7,0.75,steel);
  } else {
    box('corridor-floor',0,-0.15,25,12,0.3,70,concrete);
    box('corridor-ceiling',0,5.4,25,12,0.3,70,panel);
    box('corridor-end',0,2.65,59,12,5.3,0.3,doorMat);
    box('corridor-start',0,2.65,-9,12,5.3,0.3,doorMat);
    for (const x of [-6,6]) {
      box('corridor-wall',x,2.6,25,0.35,5.2,70,panel);
      box('wall-protection',x*0.97,0.75,25,0.2,0.8,70,steel);
      box('safety-stripe',x*0.75,0.02,25,0.15,0.03,70,yellow);
      for (let z=-2;z<57;z+=9) {
        box('utility-cabinet',x*0.91,1.25,z+3,0.8,2.5,1.4,doorMat);
        box('cabinet-handle',x*0.825,1.45,z+3.36,0.09,0.25,0.1,steel);
        box('cable-tray',x*0.83,4.6,z+3,0.7,0.3,9,steel);
      }
    }
    for (let z=-4; z<58; z+=6) {
      for (const x of [-5.7,5.7]) box('portal-column',x,2.6,z,0.42,5.2,0.5,steel);
      box('portal-beam',0,5.1,z,12,0.4,0.5,steel);
      box('light-fixture',0,4.84,z,4.4,0.12,0.42,lamp);
      if (plan.kind === 'console' || plan.kind === 'debrief') {
        for (const x of [-4.3,4.3]) {
          box('control-desk',x,0.85,z+2,1.6,1.7,3,steel);
          box('display-panel',x,2.05,z+2,0.1,0.8,2.7,blue);
        }
      }
    }
    const doorway = plan.kind === 'console' || plan.kind === 'debrief' ? 28 : 22;
    box('door-header',0,4.9,doorway,12,0.65,0.65,steel);
    doors = [-1,1].map(s=>box('sliding-door',s*1.55,2.3,doorway-0.38,3.1,4.6,0.28,doorMat));
    for (const s of [-1,1]) box('door-side',s*4.55,2.3,doorway,2.9,4.6,0.28,panel);
    if (plan.kind === 'console' || plan.kind === 'debrief') {
      box('mission-display-frame',0,2.7,54,8,4.5,0.5,steel);
      const screen = box('mission-display',0,2.7,53.7,7.6,4.1,0.1,blue);
      // Parâmetros geométricos evocados pelo monitor — não uma trajetória científica fictícia.
      for (let i=0; i<7; i++) box('display-detail',-2.8+i*0.9,1.5+((i%3)*0.76),53.61,0.55,0.038,0.04,lamp);
      screen.isPickable=false;
    }
  }
  if (shadow) for (const mesh of scene.meshes) if (!/site-terrain|transit-sky|service-road|marking|road-edge|road-shoulder/.test(mesh.name)) shadow.addShadowCaster(mesh as Mesh);
  // A geometria sólida está registrada uma vez; portas e transportador são atualizados no quadro.
  const moving = collisionMeshes.filter(m => doors.includes(m) || m === carrier || (!!carrier && m.parent === carrier));
  const fixed = collisionMeshes.filter(m => !moving.includes(m));
  const safety = new TransitCameraSafety(fixed, moving);
  const candidate = new Vector3();
  function sample(progress: number) {
    const p = smootherStep(progress);
    if (exterior) {
      const dir = plan.reverse ? -1 : 1;
      const q = dir>0 ? p : 1-p;
      if(carrier) carrier.position.z=35+95*q;
      const z = 17+145*q;
      const h = rocket && !horizontal ? Math.min(rocket.height*0.43,34) : rocket ? 9 : 3.2;
      // Faixa livre entre as fachadas (x <= -44) e os anexos (x >= -34,5).
      // Mantém vários metros de folga, inclusive nos percursos de retorno.
      candidate.set(rocket ? -38-2*Math.sin(Math.PI*q) : -9+4*Math.sin(Math.PI*q),h,z);
      safety.move(candidate, camera.position);
      const look = rocket ? new Vector3(0,horizontal ? 4 : rocket.height*0.48,carrier!.position.z+7) : new Vector3(0,4,z+30*dir);
      // TargetCamera.setTarget desloca a posição em 1 mm se ambos têm Z idêntico.
      // Ajustamos o alvo (não a câmera já aprovada pelo detector de obstáculos).
      if (look.z === camera.position.z) look.z += 0.001;
      camera.setTarget(look);
    } else {
      const q = plan.reverse ? 1-p : p;
      const z = 3+44*q;
      const open = smootherStep((progress-0.06)/0.29);
      doors.forEach((door,i)=> { door.position.x=(i===0?-1:1)*(1.55+3.3*open); });
      candidate.set(0.38*Math.sin(Math.PI*q),1.75+0.28*Math.sin(Math.PI*q),z);
      safety.move(candidate, camera.position);
      camera.setTarget(new Vector3(0,2.25,z+(plan.reverse?-10:10)));
      const fixture=Math.round(z/6)*6;
      lamps.forEach((light,i)=>light.position.z=fixture+(i-1)*6+2);
    }
  }
  sample(0);
  return {scene,sample,dispose(){rocket?.dispose();scene.dispose();}};
}
