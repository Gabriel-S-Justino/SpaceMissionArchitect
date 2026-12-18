/**
 * Gerencia o único Engine Babylon.js da aplicação: troca de cenas com descarte de recursos,
 * perda/recuperação de contexto WebGL e redução de qualidade quando a taxa de quadros cai.
 */
import { Engine, WebGPUEngine, type AbstractEngine, type Scene } from '@babylonjs/core';

export interface SceneController {
  scene: Scene;
  /** Chamado a cada quadro antes do render (dt em segundos de relógio real). */
  update?(dtS: number): void;
  /** Ajuste de qualidade (0 = baixo, 1 = médio, 2 = alto). */
  setQuality?(level: number): void;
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
}

type Listener = (s: EngineStatus) => void;

class SceneManagerImpl {
  private engine: AbstractEngine | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private outgoingCanvas: HTMLCanvasElement | null = null;
  private dissolve: Animation | null = null;
  private revealNextFrame = false;
  private current: SceneController | null = null;
  private currentKey = '';
  private listeners = new Set<Listener>();
  private lowFpsTime = 0;
  private loadToken = 0;
  private attachToken = 0;
  /** Cena pedida antes de o canvas existir (o efeito da tela roda antes do efeito do App que cria o Engine). */
  private pending: { key: string; factory: SceneFactory<SceneController>; resolve: (c: SceneController | null) => void } | null = null;
  status: EngineStatus = { backend: 'pending', contextLost: false, fps: 60, quality: 2, loading: false, degraded: false };

  async attach(canvas: HTMLCanvasElement, gpuCanvas: HTMLCanvasElement, outgoingCanvas: HTMLCanvasElement): Promise<void> {
    if (this.canvas === canvas) return;
    if (this.canvas) this.detach();
    this.canvas = canvas;
    this.outgoingCanvas = outgoingCanvas;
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
    engine.onContextLostObservable.add(() => this.setStatus({ contextLost: true }));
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
      if (!this.status.loading) ctrl.update?.(Math.min(0.1, elapsed));
      ctrl.scene.render();
      if (this.revealNextFrame) this.revealScene();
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

  /** Mostra uma cena; a cena anterior é descartada (sem múltiplos engines ativos). */
  async show<T extends SceneController>(key: string, factory: SceneFactory<T>): Promise<T | null> {
    if (this.status.backend === 'unavailable') return null;
    if (!this.engine) {
      // Sem Engine ainda: guarda o pedido (o mais recente vale) e cria a cena assim que o canvas for ligado
      this.pending?.resolve(null);
      return new Promise<T | null>((resolve) => { this.pending = { key, factory, resolve: resolve as (c: SceneController | null) => void }; });
    }
    if (this.currentKey === key && this.current) {
      if (this.status.loading) {
        this.loadToken++;
        this.setStatus({ loading: false });
      }
      return this.current as T;
    }
    const token = ++this.loadToken;
    this.setStatus({ loading: true });
    let incoming: T | undefined;
    let readyTimer = 0;
    try {
      incoming = await factory(this.engine);
      if (token !== this.loadToken) return null;
      const scene = incoming.scene;
      await Promise.race([
        scene.whenReadyAsync(),
        new Promise<void>(resolve => {
          readyTimer = window.setTimeout(() => {
            console.warn(`Cena ${key} exibida com recursos pendentes.`);
            resolve();
          }, 20000);
        }),
      ]);
      if (token !== this.loadToken) return null;
      incoming.setQuality?.(this.status.quality);
      const previous = this.current;
      const ready = incoming;
      if (previous) this.captureScene(previous);
      this.current = ready;
      this.currentKey = key;
      incoming = undefined;
      previous?.dispose();
      return ready;
    } catch (error) {
      if (token === this.loadToken) throw error;
      return null;
    } finally {
      window.clearTimeout(readyTimer);
      try { incoming?.dispose(); } finally {
        if (token === this.loadToken) this.setStatus({ loading: false });
      }
    }
  }

  /** Congela o último quadro apenas no momento da troca, sem manter dois engines ou render loops. */
  private captureScene(previous: SceneController): void {
    const outgoing = this.outgoingCanvas;
    const source = this.engine?.getRenderingCanvas();
    if (!outgoing || !source || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    this.clearDissolve();
    try {
      const context = outgoing.getContext('2d');
      if (!context || !source.width || !source.height) return;
      const scale = Math.min(1, 1600 / Math.max(source.width, source.height));
      outgoing.width = Math.max(1, Math.round(source.width * scale));
      outgoing.height = Math.max(1, Math.round(source.height * scale));
      // O buffer WebGL pode ser descartado após a composição. Capture no mesmo turno do render.
      previous.scene.render();
      context.drawImage(source, 0, 0, outgoing.width, outgoing.height);
      outgoing.style.visibility = 'visible';
      this.revealNextFrame = true;
    } catch {
      this.clearDissolve();
    }
  }

  private revealScene(): void {
    this.revealNextFrame = false;
    const outgoing = this.outgoingCanvas;
    if (!outgoing) return;
    const animation = outgoing.animate([
      { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' },
      { opacity: 0, transform: 'scale(1.06)', filter: 'blur(5px)' },
    ], { duration: 560, easing: 'cubic-bezier(.22,.61,.36,1)', fill: 'forwards' });
    this.dissolve = animation;
    animation.onfinish = () => { if (this.dissolve === animation) this.clearDissolve(); };
  }

  private clearDissolve(): void {
    this.revealNextFrame = false;
    this.dissolve?.cancel();
    this.dissolve = null;
    if (!this.outgoingCanvas) return;
    this.outgoingCanvas.style.visibility = 'hidden';
    this.outgoingCanvas.width = 1;
    this.outgoingCanvas.height = 1;
  }

  get controller(): SceneController | null { return this.current; }
  get key(): string { return this.currentKey; }

  clear(): void {
    this.loadToken++;
    this.clearDissolve();
    this.current?.dispose();
    this.current = null;
    this.currentKey = '';
  }

  detach(): void {
    this.attachToken++;
    this.pending?.resolve(null);
    this.pending = null;
    this.setStatus({ backend: 'pending', loading: false, contextLost: false });
    this.clear();
    this.engine?.dispose();
    this.engine = null;
    this.canvas = null;
    this.outgoingCanvas = null;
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
