import { useMemo } from 'react';
import { useCampaign } from '../../store/campaignStore';
import { missionAdvice } from './advisorRules';

export function MissionAdvisor() {
  const stage = useCampaign(s => s.campaign?.stage);
  const missionId = useCampaign(s => s.campaign?.missionId);
  const spacecraft = useCampaign(s => s.campaign?.spacecraft);
  const vehicleId = useCampaign(s => s.campaign?.vehicleId);
  const plan = useCampaign(s => s.campaign?.plan);
  const message = useMemo(() => stage && missionId && spacecraft
    ? missionAdvice(stage, missionId, spacecraft, vehicleId ?? null, plan ?? null)
    : null, [stage, missionId, spacecraft, vehicleId, plan]);
  if (!message) return null;

  return <aside className="advisor" aria-label="Orientação da Lia" data-testid="mission-advisor">
    <img className="advisor-avatar" src={import.meta.env.BASE_URL + 'images/advisor-lia.png'} alt="" />
    <strong>Lia</strong>
    <p aria-live="polite">{message}</p>
  </aside>;
}
