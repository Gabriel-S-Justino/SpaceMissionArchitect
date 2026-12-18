import { useEffect, useState } from 'react';
import { sceneManager, type SceneController, type SceneFactory } from '../engine/core/SceneManager';

/** Mostra uma cena Babylon para a tela atual; a troca descarta a cena anterior. */
export function useScene<T extends SceneController>(key: string, factory: SceneFactory<T>): T | null {
  const [result, setResult] = useState<{ key: string; ctrl: T | null; error?: Error }>();
  useEffect(() => {
    let alive = true;
    void sceneManager.show(key, factory).then(ctrl => {
      if (alive) setResult({ key, ctrl });
    }, cause => {
      if (alive) setResult({ key, ctrl: null, error: cause instanceof Error ? cause : new Error('Falha ao carregar a cena.') });
    });
    return () => { alive = false; };
    // a fábrica é estável por chave
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (result?.key !== key) return null;
  if (result.error) throw result.error;
  return result.ctrl;
}
