/**
 * Gerencia o único Engine Babylon.js da aplicação: troca de cenas com descarte de recursos,
 * perda/recuperação de contexto WebGL e redução de qualidade quando a taxa de quadros cai.
 */
import { Engine, WebGPUEngine, type AbstractEngine, type Scene, type Vector3 } from '@babylonjs/core';
import type { LaunchVehicle } from '../../types/catalog';
import type { OrbitalHandoff } from './orbitalHandoff';
import { transitionPlan } from './transitionPlan';
import { SceneTransitionDirector } from './SceneTransitionDirector';
import { createTransitScene, type TransitScene } from '../scenes/transitScene';

export interface TransitionPortal {
  /** Ponto de passagem em coordenadas locais e orientação de saída. */
  position: Vector3;
  outward: Vector3;
  waypoints: Vector3[];
  setOpen(fraction: number): void;
}
export interface SceneController {
  scene: Scene;
  /** Chamado a cada quadro antes do render (dt em segundos de relógio real). */
  update?(dtS: number): void;
  /** Ajuste de qualidade (0 = baixo, 1 = médio, 2 = alto). */
  setQuality?(level: number): void;
  /** Estado da câmera e do instante de inserção para a passagem entre referenciais. */
  captureOrbitalHandoff?(): OrbitalHandoff | null;
  acceptOrbitalHandoff?(handoff: OrbitalHandoff): void;
  transitVehicle?: LaunchVehicle;
  transitionPortal?: TransitionPortal;
  setVisible?(visible: boolean): void;
  dispose(): void;
}

export type SceneFactory<T extends SceneController> = (engine: AbstractEngine) => T | Promise<T>;

export interface EngineStatus {
  backend: 'pending' | 'webgpu' | 'webgl2' | 'unavailable';
  contextLost: boolean;
  fps: number;
  quality: number;
  loading: boolean;
  degraded: boolean;
  transitionLabel: string | null;
}

type Listener = (s: EngineStatus) => void;

class SceneManagerImpl {
  private engine: AbstractEngine | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private curtain: HTMLElement | null = null;
  private director: SceneTransitionDirector | null = null;
  private current: SceneController | null = null;
  private currentKey = '';
  private listeners = new Set<Listener>();
  private lowFpsTime = 0;
  private loadToken = 0;
  private attachToken = 0;
  /** Cena pedida antes de o canvas existir (o efeito da tela roda antes do efeito do App que cria o Engine). */
  private pending: { key: string; factory: SceneFactory<SceneController>; resolve: (c: SceneController | null) => void } | null = null;
  status: EngineStatus = { backend: 'pending', contextLost: false, fps: 60, quality: 2, loading: false, degraded: false, transitionLabel: null };

  async attach(canvas: HTMLCanvasElement, gpuCanvas: HTMLCanvasElement, curtain: HTMLElement): Promise<void> {
    if (this.canvas === canvas) return;
    if (this.canvas) this.detach();
    this.canvas = canvas;
    this.curtain = curtain;
    const token = ++this.attachToken;
    this.setStatus({ backend: 'pending', contextLost: false });
    let engine: AbstractEngine | undefined;
    let backend: EngineStatus['backend'] = 'webgl2';
    await Promise.resolve();
    if (token !== this.attachToken) return;
    if (navigator.gpu && !new URLSearchParams(location.search).has('webgl2')) {
      let candidate: WebGPUEngine | undefined;
      let timer = 0;
      try {
        candidate = new WebGPUEngine(gpuCanvas, { useHighPrecisionMatrix: true, antialias: true, stencil: true });
        await Promise.race([
          candidate.initAsync(),
          new Promise<never>((_, reject) => { timer = window.setTimeout(() => reject(new Error('WebGPU timeout')), 4000); }),
        ]);
        engine = candidate;
        backend = 'webgpu';
      } catch {
        try { candidate?.dispose(); } catch { /* A inicialização pode ter parado antes de criar o dispositivo. */ }
      } finally {
        window.clearTimeout(timer);
      }
    }
    if (token !== this.attachToken) {
      engine?.dispose();
      return;
    }
    if (!engine) {
      try {
        const gl = new Engine(canvas, true, { stencil: true, useHighPrecisionMatrix: true }, true);
        if (gl.webGLVersion < 2) {
          gl.dispose();
          throw new Error('WebGL 2 indisponível');
        }
        engine = gl;
      } catch {
        this.setStatus({ backend: 'unavailable' });
        this.pending?.resolve(null);
        this.pending = null;
        return;
      }
    }
    this.lowFpsTime = 0;
    this.engine = engine;
    gpuCanvas.style.visibility = backend === 'webgpu' ? 'visible' : 'hidden';
    canvas.style.visibility = backend === 'webgl2' ? 'visible' : 'hidden';
    engine.onContextLostObservable.add(() => {
      this.skipTransition();
      this.setStatus({ contextLost: true });
    });
    engine.onContextRestoredObservable.add(() => this.setStatus({ contextLost: false }));
    const onResize = () => this.engine?.resize();
    window.addEventListener('resize', onResize);
    this.engine.onDisposeObservable.add(() => window.removeEventListener('resize', onResize));
    let last = performance.now();
    this.engine.runRenderLoop(() => {
      const now = performance.now();
      const elapsed = (now - last) / 1000;
      last = now;
      const ctrl = this.current;
      if (!ctrl || this.status.contextLost) return;
      if (this.director) {
        try { this.director.render(Math.min(0.35, elapsed)); }
        catch (error) {
          console.warn('Transição 3D interrompida; retornando ao enquadramento estável.', error);
          this.skipTransition();
        }
      } else {
        if (!this.status.loading) ctrl.update?.(Math.min(0.1, elapsed));
        ctrl.scene.render();
      }
      this.monitorPerformance(Math.min(1, elapsed));
    });
    this.setStatus({ backend, quality: 2, degraded: false, fps: 60 });
    const queued = this.pending;
    this.pending = null;
    if (queued) void this.show(queued.key, queued.factory).then(queued.resolve, () => queued.resolve(null));
  }

  private monitorPerformance(dt: number): void {
    const fps = this.engine?.getFps() ?? 60;
    if (fps < 28 && this.status.quality > 0) {
      this.lowFpsTime += dt;
      if (this.lowFpsTime > 3) {
        const q = this.status.quality - 1;
        this.current?.setQuality?.(q);
        this.lowFpsTime = 0;
        this.setStatus({ quality: q, degraded: true, fps });
      }
    } else {
      this.lowFpsTime = 0;
    }
    if (Math.abs(fps - this.status.fps) > 5) this.setStatus({ fps: Math.round(fps) });
  }

  /** Cancela qualquer percurso anterior antes de preparar o mais recente. */
  private cancelTransition(): void {
    const director = this.director;
    this.director = null;
    director?.dispose();
    this.current?.setVisible?.(true);
    if (this.curtain) this.curtain.style.opacity = '0';
  }

  /** Pular o percurso não muda o estado da missão nem impede a preparação da cena. */
  skipTransition(): void { this.director?.finish(); }
  get transitionInfo() { return this.director?.info ?? null; }

  /** O destino é criado e preparado antes de ser mostrado; a cena antiga permanece válida em caso de erro. */
  async show<T extends SceneController>(key: string, factory: SceneFactory<T>): Promise<T | null> {
    if (this.status.backend === 'unavailable') return null;
    if (!this.engine) {
      this.pending?.resolve(null);
      return new Promise<T | null>((resolve) => { this.pending = { key, factory, resolve: resolve as (c: SceneController | null) => void }; });
    }
    if (this.currentKey === key && this.current) {
      if (this.status.loading) {
        this.loadToken++;
        this.cancelTransition();
        this.setStatus({ loading: false, transitionLabel: null });
      }
      return this.current as T;
    }
    const token = ++this.loadToken;
    this.cancelTransition();
    this.setStatus({ loading: true, transitionLabel: null });
    let incoming: T | undefined;
    let transit: TransitScene | undefined;
    let director: SceneTransitionDirector | undefined;
    let readyTimer = 0;
    const ready = async (scene: Scene) => {
      await Promise.race([
        scene.whenReadyAsync(),
        new Promise<never>((_, reject) => {
          readyTimer = window.setTimeout(() => reject(new Error(`Tempo limite na preparação de ${key}.`)), 25000);
        }),
      ]);
      window.clearTimeout(readyTimer);
    };
    try {
      incoming = await factory(this.engine);
      if (token !== this.loadToken) return null;
      incoming.setQuality?.(this.status.quality);
      const previous = this.current;
      const plan = transitionPlan(this.currentKey, key);
      // Transferência espacial: o modelo orbital recebe o referencial local e relógio da ascensão.
      if (plan.kind === 'orbital' && previous) {
        const handoff = previous.captureOrbitalHandoff?.();
        if (handoff) incoming.acceptOrbitalHandoff?.(handoff);
      }
      await ready(incoming.scene);
      if (token !== this.loadToken) return null;
      if (previous && plan.duration > 0 && this.curtain && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        // Uma terceira cena leve e temporária, no mesmo Engine; nunca renderizamos duas cenas no mesmo quadro.
        try {
          transit = createTransitScene(this.engine, plan, incoming.transitVehicle ?? previous.transitVehicle);
          await ready(transit.scene);
        } catch (error) {
          transit?.dispose();
          transit = undefined;
          console.warn('Percurso de ligação indisponível; preservando o destino preparado.', error);
        }
        if (token !== this.loadToken) return null;
        if (transit) {
          const bridge = transit;
          const curtain = this.curtain;
          previous.setVisible?.(false);
          this.setStatus({ transitionLabel: plan.label });
          await new Promise<void>(resolve => {
            director = new SceneTransitionDirector(plan, previous.scene, incoming!.scene, bridge, curtain, resolve, previous.transitionPortal, incoming!.transitionPortal);
            this.director = director;
            transit = undefined;
          });
          if (token !== this.loadToken) return null;
          this.cancelTransition();
        }
      }
      const result = incoming;
      previous?.setVisible?.(false);
      result.setVisible?.(true);
      this.current = result;
      this.currentKey = key;
      incoming = undefined;
      previous?.dispose();
      return result;
    } catch (error) {
      if (token === this.loadToken) throw error;
      return null;
    } finally {
      window.clearTimeout(readyTimer);
      if (director && this.director === director) this.cancelTransition();
      transit?.dispose();
      try { incoming?.dispose(); } finally {
        if (token === this.loadToken) this.setStatus({ loading: false, transitionLabel: null });
      }
    }
  }

  get controller(): SceneController | null { return this.current; }
  get key(): string { return this.currentKey; }

  clear(): void {
    this.loadToken++;
    this.cancelTransition();
    this.current?.dispose();
    this.current = null;
    this.currentKey = '';
    this.setStatus({ loading: false, transitionLabel: null });
  }

  detach(): void {
    this.attachToken++;
    this.pending?.resolve(null);
    this.pending = null;
    this.setStatus({ backend: 'pending', loading: false, contextLost: false, transitionLabel: null });
    this.clear();
    this.engine?.dispose();
    this.engine = null;
    this.canvas = null;
    this.curtain = null;
  }

  subscribe(l: Listener): () => void {
    this.listeners.add(l);
    l(this.status);
    return () => this.listeners.delete(l);
  }

  private setStatus(patch: Partial<EngineStatus>): void {
    this.status = { ...this.status, ...patch };
    this.listeners.forEach((l) => l(this.status));
  }
}

export const sceneManager = new SceneManagerImpl();
// Acesso para os scripts de captura e de teste ponta a ponta (câmera, cena ativa)
(globalThis as { __sceneManager?: SceneManagerImpl }).__sceneManager = sceneManager;
