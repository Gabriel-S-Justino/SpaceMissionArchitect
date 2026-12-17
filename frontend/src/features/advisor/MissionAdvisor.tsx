import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { AssistanceLevel } from '../../types/catalog';
import type { Campaign } from '../../types/campaign';
import { useCampaign } from '../../store/campaignStore';
import { advisorTopics, cooldownMs, nextQuestion, type Entry, type Frequency } from './advisorRules';

function read(key: string): unknown {
  try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; }
}
function save(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Disponível em memória. */ }
}
function preferences(defaultLevel: AssistanceLevel) {
  const data = read('sma.advisor.preferences') as { level?: AssistanceLevel; frequency?: Frequency } | null;
  const level = data?.level;
  return {
    level: level === 'iniciante' || level === 'intermediario' || level === 'avancado' ? level : defaultLevel,
    frequency: data?.frequency === 'baixa' ? 'baixa' as const : 'normal' as const,
  };
}
function loadEntries(key: string): Entry[] {
  const entries = read(key);
  return Array.isArray(entries) ? entries.filter((e): e is Entry => e && typeof e.id === 'string'
    && typeof e.text === 'string' && typeof e.stage === 'string' && Number.isFinite(e.at)).slice(-40) : [];
}

function AdvisorPanel({ campaign }: { campaign: Campaign }) {
  const key = 'sma.advisor.' + [campaign.id, campaign.missionId, campaign.attempt].join('.');
  const [prefs, setPrefs] = useState(() => preferences(campaign.assistance));
  const [history, setHistory] = useState<Entry[]>(() => loadEntries(key));
  const [openStage, setOpenStage] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const topics = useMemo(() => advisorTopics(campaign), [campaign]);
  const signature = topics.join(',');
  const stage = campaign.stage;
  const open = openStage === stage;
  const popupId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const portrait = import.meta.env.BASE_URL + 'images/advisor-lia.png';
  useEffect(() => save('sma.advisor.preferences', prefs), [prefs]);
  useEffect(() => save(key, history), [key, history]);
  useEffect(() => {
    if (!signature || open || paused || prefs.level === 'avancado' || stage === 'flight') return;
    const wait = Math.max(6000, (history.at(-1)?.at ?? 0) + cooldownMs(prefs.level, prefs.frequency) - Date.now());
    const timer = window.setTimeout(() => {
      const question = nextQuestion(signature.split(',') as ReturnType<typeof advisorTopics>, prefs.level, prefs.frequency, history, stage, Date.now(), false);
      if (question) {
        setHistory([...history.slice(-39), question]);
        setOpenStage(stage);
      }
    }, wait);
    return () => clearTimeout(timer);
  }, [signature, open, paused, prefs, history, stage]);

  if (!topics.length) return null;
  function ask() {
    const question = nextQuestion(topics, prefs.level, prefs.frequency, history, stage, Date.now(), true);
    if (question) setHistory([...history.slice(-39), question]);
    setOpenStage(stage);
    setShowHistory(false);
    setPaused(false);
  }
  function dismiss(mute = false) {
    if (mute) setPaused(true);
    setOpenStage(null);
    trigger.current?.focus();
  }
  return <section className="advisor" aria-label="Mission Advisor" onKeyDown={e => {
    if (e.key === 'Escape' && open) { e.stopPropagation(); dismiss(); }
  }}>
    <button ref={trigger} className="advisor-trigger" aria-label="Mission Advisor" aria-expanded={open}
      aria-controls={open ? popupId : undefined} onClick={open ? () => dismiss() : ask}>
      <img className="advisor-avatar" src={portrait} alt="" />
      <span><strong>Lia</strong><small>Mission Advisor</small></span>
    </button>
    {open && <div className="advisor-panel" id={popupId} role="region" aria-label="Conversa com Lia">
      <div className="advisor-speaker">
        <img src={portrait} alt="" />
        <div>
          <strong>Lia · Controle da missão</strong>
          <p aria-live="polite">{history.at(-1)?.text}</p>
        </div>
      </div>
      <div className="advisor-actions">
        <label>Nível <select aria-label="Nível" value={prefs.level} onChange={e => setPrefs({ ...prefs, level: e.target.value as AssistanceLevel })}>
          <option value="iniciante">Novato</option><option value="intermediario">Intermediário</option><option value="avancado">Avançado</option>
        </select></label>
        <label>Frequência <select aria-label="Frequência" value={prefs.frequency} onChange={e => setPrefs({ ...prefs, frequency: e.target.value as Frequency })}>
          <option value="normal">Normal</option><option value="baixa">Reduzida</option>
        </select></label>
        <button className="btn small" onClick={ask}>Nova pergunta</button>
        <button className="btn small" aria-expanded={showHistory} onClick={() => setShowHistory(!showHistory)}>Histórico</button>
        <button className="btn small" onClick={() => dismiss()}>Minimizar</button>
        <button className="btn small" onClick={() => dismiss(true)}>Fechar</button>
      </div>
      {showHistory && <ol className="advisor-history">{history.map((item, i) => <li key={i}>{item.text}</li>)}</ol>}
    </div>}
  </section>;
}

export function MissionAdvisor() {
  const campaign = useCampaign(s => s.campaign);
  if (!campaign?.missionId) return null;
  return <AdvisorPanel key={[campaign.id, campaign.missionId, campaign.attempt].join('.')} campaign={campaign} />;
}
