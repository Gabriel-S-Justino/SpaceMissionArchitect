import type { Campaign, CampaignStage, SpacecraftConfig } from '../../types/campaign';
import type { MissionId } from '../../types/catalog';
import { getMission } from '../../engine/catalog';
import { buildContext, vehicleCapacity } from '../../engine/rules/validation';

const departureAdvice: Record<MissionId, string> = {
  'leo-climate': 'Ajuste a órbita antes de coletar dados. Altitude e iluminação influenciam as observações.',
  'lunar-he3': 'A volta de estacionamento antecede a partida. A queima de captura permite trocar o sobrevoo por uma órbita lunar.',
  'jupiter-system': 'A transferência e a captura são etapas distintas. Preserve propelente para as correções e a inserção em Júpiter.',
};

export function missionAdvice(stage: CampaignStage, missionId: MissionId, config: SpacecraftConfig,
  vehicleId: Campaign['vehicleId'], plan: Campaign['plan']): string | null {
  if (stage === 'identification' || stage === 'mission-select') return null;
  if (stage === 'launch-pad') return 'A pressão dinâmica varia com a densidade do ar e a velocidade. Observe o pico indicado na telemetria.';
  if (stage === 'flight') return departureAdvice[missionId];
  if (stage === 'science') return 'Dados coletados só contam como recebidos quando o enlace com a Terra os transmite.';
  if (stage === 'report') return 'Compare os resultados aos objetivos e identifique qual decisão mais limitou a missão.';
  if (!config.installed.length) return 'O barramento fornece os pontos de montagem da sonda. Instale-o primeiro.';
  if (!plan) return 'Trajetória, massa e energia devem ser avaliadas em conjunto antes do lançamento.';

  const { summary, profile, vehicle } = buildContext({ mission: getMission(missionId), config, vehicleId, plan, assistance: 'iniciante' });
  const capacity = vehicleCapacity(vehicle, profile.launchProfile);
  if (stage === 'vehicle' && capacity?.massKg != null && summary.wetMassKg > capacity.massKg) {
    return 'A massa úmida inclui o propelente e excede a capacidade documentada para esta trajetória.';
  }
  if (stage === 'planning' && missionId === 'jupiter-system') return 'A data de partida muda a geometria Terra–Júpiter e o custo da transferência.';
  if (stage === 'briefing' && summary.deltaVAvailableMS < profile.requiredDvMS) return 'Compare o Δv disponível ao necessário e à margem antes de autorizar a partida.';
  if (summary.powerGenerationW < summary.powerConsumptionW) return 'A geração prevista está abaixo do consumo. Compare as fontes de energia e a carga dos instrumentos.';
  return 'Verifique se massa, energia e enlace atendem às necessidades dos instrumentos da missão.';
}
