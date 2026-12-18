/** As mudanças de representação (mapa/relatório) não são deslocamentos físicos da nave. */
export type SceneKind = 'menu' | 'probe-hangar' | 'rocket-hangar' | 'planning' | 'briefing' | 'pad' | 'orbit' | 'unknown';
export type TransitKind = 'arrival' | 'corridor' | 'console' | 'rollout' | 'debrief' | 'orbital' | 'cut';
export interface TransitionPlan {
  kind: TransitKind;
  label: string;
  duration: number;
  reverse: boolean;
}

export function sceneKind(key: string): SceneKind {
  if (key === 'start') return 'menu';
  if (key.startsWith('probe-hangar-')) return 'probe-hangar';
  if (key === 'rocket-hangar') return 'rocket-hangar';
  if (key === 'orbit-planning') return 'planning';
  if (key.startsWith('briefing-')) return 'briefing';
  if (key.startsWith('launch-pad-')) return 'pad';
  if (key === 'orbit-ops') return 'orbit';
  return 'unknown';
}

export function transitionPlan(fromKey: string, toKey: string): TransitionPlan {
  const from = sceneKind(fromKey), to = sceneKind(toKey);
  const plan = (kind: TransitKind, label: string, duration: number, reverse = false): TransitionPlan => ({ kind, label, duration, reverse });
  if (fromKey === toKey || from === to || from === 'unknown' || to === 'unknown') return plan('cut', '', 0);
  if (from === 'pad' && to === 'orbit') return plan('orbital', 'Inserção orbital · câmera de acompanhamento', 0);
  if (to === 'menu') return plan('debrief', 'Encerramento · controle da missão', 2.8);
  if (from === 'menu') return plan('arrival', 'Complexo de integração · chegada', 5.6);
  if (from === 'planning' || to === 'planning') return plan('console', to === 'planning' ? 'Centro de controle · visualização da trajetória' : 'Centro de controle · retorno às instalações', 3.3, from === 'planning');
  if (to === 'pad' || from === 'pad') return plan('rollout', to === 'pad' ? 'Transporte terrestre · tempo comprimido' : 'Retorno às instalações', 4.5, from === 'pad');
  if (from === 'orbit' || to === 'orbit') return plan('debrief', 'Controle da missão', 2.8);
  return plan('corridor', 'Complexo de integração · transferência interna', 6.2, from === 'rocket-hangar' && to === 'probe-hangar');
}

/** Interpolação com velocidade e aceleração nulas nas extremidades. */
export function smootherStep(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * x * (x * (x * 6 - 15) + 10);
}

/** O escurecimento só oculta as fronteiras entre referenciais, nunca é o percurso. */
export function transitFrame(t: number) {
  const p = Math.max(0, Math.min(1, t));
  const enter = 0.25, leave = 0.75, edge = 0.032;
  const shutter = (threshold: number) => 1 - smootherStep(Math.abs(p - threshold) / edge);
  if (p < enter) return { phase: 'outgoing' as const, progress: p / enter, occlusion: shutter(enter) };
  if (p < leave) return { phase: 'transit' as const, progress: (p - enter) / (leave - enter), occlusion: Math.max(shutter(enter), shutter(leave)) };
  return { phase: 'incoming' as const, progress: (p - leave) / (1 - leave), occlusion: shutter(leave) };
}
