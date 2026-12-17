import type { AssistanceLevel } from '../../types/catalog';
import type { Campaign } from '../../types/campaign';
import { getMission } from '../../engine/catalog';
import { buildContext, vehicleCapacity } from '../../engine/rules/validation';

const questions = {
  mass: ['Como a massa do propelente entra na carga que o lançador precisa levar?', 'Que margem de carga útil resta após contabilizar a massa úmida da sonda?'],
  power: ['O que acontece com os instrumentos se consumirem mais energia do que a sonda gera?', 'Como a distância heliocêntrica e a degradação dos painéis alteram sua margem de potência?'],
  fuel: ['Como carregar propelente muda ao mesmo tempo a massa e as manobras possíveis?', 'Como a razão entre massa úmida e seca afeta a reserva de Δv após a inserção?'],
  window: ['Onde o planeta de destino estará quando a sonda chegar?', 'Como o ângulo de fase na partida influencia o custo da transferência?'],
  capture: ['Como você distinguiria uma passagem próxima de uma captura orbital?', 'Que mudança na energia orbital específica indicaria uma captura?'],
  science: ['Que fenômeno você quer observar e qual medida deixaria um registro dele?', 'Quais observáveis permitiriam testar a hipótese científica desta missão?'],
  data: ['Que parte dos dados coletados chegará à Terra durante um contato?', 'Como comparar a taxa média de aquisição com a capacidade diária do enlace?'],
  review: ['Que decisão você mudaria se pudesse repetir uma etapa da missão?', 'Qual medida permitiria distinguir uma limitação do projeto de uma incerteza do modelo?'],
} as const;
export type Topic = keyof typeof questions;
export type Frequency = 'normal' | 'baixa';
export interface Entry { id: string; text: string; at: number; stage: string }

export function advisorTopics(c: Campaign): Topic[] {
  if (!c.missionId || !c.plan) return [];
  if (c.stage === 'launch-pad' || c.stage === 'identification' || c.stage === 'mission-select') return [];
  if (c.stage === 'flight') return ['capture', 'fuel'];
  if (c.stage === 'science') return ['data', 'science'];
  if (c.stage === 'report') return ['review', 'science'];
  const { summary, profile, vehicle } = buildContext({
    mission: getMission(c.missionId), config: c.spacecraft, vehicleId: c.vehicleId, plan: c.plan, assistance: c.assistance,
  });
  const cap = vehicleCapacity(vehicle, profile.launchProfile);
  const topics: Topic[] = [];
  if (cap?.massKg != null && summary.wetMassKg > cap.massKg) topics.push('mass');
  if (summary.powerGenerationW < summary.powerConsumptionW) topics.push('power');
  if (summary.mainPropulsion && summary.deltaVAvailableMS < profile.requiredDvMS) topics.push('fuel');
  if (c.stage === 'planning' && c.plan.kind === 'interplanetary') topics.push('window');
  if (summary.dataGeneratedGbPerDay > summary.downlinkGbPerDay) topics.push('data');
  topics.push('science', 'review');
  return topics;
}

export function cooldownMs(level: AssistanceLevel, frequency: Frequency) {
  return (level === 'iniciante' ? 35000 : 90000) * (frequency === 'baixa' ? 2 : 1);
}

export function nextQuestion(topics: Topic[], level: AssistanceLevel, frequency: Frequency, history: Entry[],
  stage: Campaign['stage'], now: number, manual: boolean): Entry | null {
  if (!topics.length || stage === 'launch-pad') return null;
  const last = history.at(-1);
  if (!manual && (level === 'avancado' || stage === 'flight' || (last && now - last.at < cooldownMs(level, frequency)))) return null;
  const variants = level === 'iniciante' ? [0, 1] as const : [1] as const;
  const candidates = topics.flatMap(topic => variants.map(i => ({
    id: topic + '-' + i, text: questions[topic][i], stage, at: now,
  })));
  const seen = new Set(history.filter(h => h.stage === stage).map(h => h.id));
  const fresh = candidates.find(q => !seen.has(q.id));
  if (fresh || !manual) return fresh ?? null;
  return candidates.find(q => q.id !== last?.id) ?? candidates[0] ?? null;
}
