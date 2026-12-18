import { ArcRotateCamera, type Camera, type Scene, Quaternion, UniversalCamera, Vector3 } from '@babylonjs/core';
import type { TransitionPortal } from './SceneManager';
import { type TransitScene } from '../scenes/transitScene';
import { smootherStep, transitFrame, type TransitionPlan } from './transitionPlan';
import { applyCameraSafety } from './cameraSafety';

/** Move a câmera renderizada de verdade, sem alterar coordenadas do cenário ou a física. */
class CameraDolly {
  private readonly camera: Camera | null;
  private readonly radius: number;
  private readonly alpha: number;
  private readonly position: Vector3;
  private readonly forward: Vector3;
  private readonly fov: number;
  private readonly startRotation = Quaternion.Identity();
  private readonly endRotation = Quaternion.Identity();
  private readonly route: Vector3[] = [];
  private readonly cumulative: number[] = [];
  private transfer: UniversalCamera | null = null;
  constructor(private readonly scene: Scene, private readonly portal?: TransitionPortal, entering = false) {
    this.camera = scene.activeCamera;
    const camera = this.camera;
    if (camera instanceof ArcRotateCamera) applyCameraSafety(camera);
    this.radius = camera instanceof ArcRotateCamera ? camera.radius : 0;
    this.alpha = camera instanceof ArcRotateCamera ? camera.alpha : 0;
    this.position = camera?.position.clone() ?? Vector3.Zero();
    this.forward = camera?.getDirection(Vector3.Forward()) ?? Vector3.Forward();
    this.fov = camera?.fov ?? 0.8;
    if (portal && camera && !camera.parent) {
      camera.getViewMatrix(true);
      const worldPos = Vector3.Zero();
      camera.getWorldMatrix().decompose(undefined,this.startRotation,worldPos);
      const end = portal.outward.scale(entering ? -1 : 1);
      this.endRotation.copyFrom(Quaternion.FromLookDirectionLH(end,Vector3.Up()));
      this.route.push(worldPos, new Vector3(worldPos.x, Math.max(worldPos.y, 9.5), worldPos.z),
        ...portal.waypoints, portal.position);
      this.cumulative.push(0);
      for(let i=1;i<this.route.length;i++) this.cumulative.push(this.cumulative[i-1]!+Vector3.Distance(this.route[i-1]!,this.route[i]!));
      this.transfer = new UniversalCamera('portal-transfer-camera',worldPos.clone(),scene);
      this.transfer.rotationQuaternion = this.startRotation.clone();
      this.transfer.fov=this.fov; this.transfer.minZ=camera.minZ; this.transfer.maxZ=camera.maxZ;
      // Reutiliza o pipeline da cena quando ele existe (exposição e antisserrilhamento).
      try { scene.postProcessRenderPipelineManager.attachCamerasToRenderPipeline('pipeline', this.transfer); } catch { /* sem pipeline */ }
    }
  }
  sample(p: number) {
    const q = smootherStep(p);
    if (this.transfer && this.portal) {
      this.scene.activeCamera=this.transfer;
      const distance=q*this.cumulative.at(-1)!;
      let segment=1;
      while(segment<this.cumulative.length-1 && distance>this.cumulative[segment]!) segment++;
      const start=this.cumulative[segment-1]!, end=this.cumulative[segment]!;
      const progress=end===start?0:(distance-start)/(end-start);
      Vector3.LerpToRef(this.route[segment-1]!,this.route[segment]!,progress,this.transfer.position);
      Quaternion.SlerpToRef(this.startRotation,this.endRotation,smootherStep(Math.min(1,p*1.65)),this.transfer.rotationQuaternion!);
      this.portal.setOpen(smootherStep((p-0.12)/0.60));
    } else if (this.camera instanceof ArcRotateCamera) {
      // Pequeno arco ao redor do alvo; mantém o foco e respeita o limite de zoom do ambiente.
      this.camera.radius = this.radius * (1 - 0.12 * q);
      this.camera.alpha = this.alpha + 0.11 * q;
      applyCameraSafety(this.camera);
    } else if (this.camera instanceof UniversalCamera && !this.camera.parent) {
      this.camera.position.copyFrom(this.position).addInPlace(this.forward.scale(2.4*q));
      this.camera.fov = this.fov * (1 - 0.06*q);
    }
  }
  restore() {
    if (this.transfer) {
      this.scene.activeCamera=this.camera;
      try { this.scene.postProcessRenderPipelineManager.detachCamerasFromRenderPipeline('pipeline',this.transfer); } catch { /* sem pipeline */ }
      this.transfer.dispose(); this.transfer=null;
      this.portal?.setOpen(0);
    }
    if (this.camera instanceof ArcRotateCamera) { this.camera.radius=this.radius; this.camera.alpha=this.alpha; applyCameraSafety(this.camera); }
    else if (this.camera instanceof UniversalCamera && !this.camera.parent) {
      this.camera.position.copyFrom(this.position); this.camera.fov=this.fov;
    }
  }
}

/** Uma única cena é renderizada por quadro; a cena de ligação é descartável e não possui loop próprio. */
export class SceneTransitionDirector {
  private elapsed = 0;
  private readonly exit: CameraDolly;
  private readonly entry: CameraDolly;
  private done = false;
  private disposed = false;
  private phase: ReturnType<typeof transitFrame>['phase'] = 'outgoing';
  constructor(
    readonly plan: TransitionPlan,
    private readonly outgoing: Scene,
    private readonly incoming: Scene,
    private readonly transit: TransitScene,
    private readonly curtain: HTMLElement,
    private readonly resolve: () => void,
    exitPortal?: TransitionPortal,
    entryPortal?: TransitionPortal,
  ) {
    this.exit=new CameraDolly(outgoing,exitPortal);
    this.entry=new CameraDolly(incoming,entryPortal,true);
  }
  get info() { return {kind:this.plan.kind,phase:this.phase,progress:Math.min(1,this.elapsed/this.plan.duration)}; }
  render(dt: number): void {
    if (this.done) return;
    this.elapsed += Math.max(0,dt);
    const progress = this.elapsed / this.plan.duration;
    const frame = transitFrame(progress);
    this.phase=frame.phase;
    this.curtain.style.opacity=String(frame.occlusion);
    if(frame.phase==='outgoing') {
      this.exit.sample(frame.progress);
      this.outgoing.render();
    } else if(frame.phase==='transit') {
      this.transit.sample(frame.progress);
      this.transit.scene.render();
    } else {
      this.entry.sample(1-frame.progress);
      this.incoming.render();
    }
    if(progress>=1) this.finish();
  }
  finish(): void {
    if(this.done) return;
    this.done=true;
    this.exit.restore(); this.entry.restore();
    this.curtain.style.opacity='0';
    this.resolve();
  }
  dispose(): void {
    this.finish();
    if (!this.disposed) { this.disposed=true; this.transit.dispose(); }
  }
}
