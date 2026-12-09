'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, CircleHelp, LoaderCircle, RefreshCw, ShieldCheck } from 'lucide-react';
import { useConfirm } from '@/components/confirm-dialog';

export type VerificationJob = {
  id: string; destination_id: string; status: string; scheduled_at: string;
  last_error?: string | null; telegram_message_id?: number | null;
  telegram_scheduled_ids?: number[] | null; attempted_at?: string | null;
};
type Check = { jobId: string; status: 'scheduled' | 'published' | 'partial' | 'missing' | 'possible' | 'unknown' | 'error'; detail: string };
type Answer = 'found' | 'absent' | null;
const reviewStatuses = ['needs_review', 'telegram_scheduled', 'processing'];
const AUTO_COOLDOWN_MS = 10 * 60_000;
const AUTO_WINDOW_MS = 10 * 60_000;
const MAX_AUTO_CHECKS_PER_WINDOW = 3;
const autoCheckedAt = new Map<string, number>();
const autoAttempts: number[] = [];
function claimAutomaticCheck(campaignId: string, now: number): boolean {
  if (now - (autoCheckedAt.get(campaignId) ?? 0) < AUTO_COOLDOWN_MS) return false;
  while (autoAttempts.length && now - autoAttempts[0] >= AUTO_WINDOW_MS) autoAttempts.shift();
  if (autoAttempts.length >= MAX_AUTO_CHECKS_PER_WINDOW) return false;
  autoCheckedAt.set(campaignId, now);
  autoAttempts.push(now);
  return true;
}
const pretty = (date: string) => Number.isFinite(Date.parse(date))
  ? new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(date))
  : 'horaire non disponible';

/** Never re-sends messages. Only the API can validate a positive Telegram result. */
export function ScheduleVerification({ campaignId, jobs, destinations, originalHandles, onChanged }: {
  campaignId: string; jobs: readonly VerificationJob[];
  destinations: Readonly<Record<string, string>>;
  originalHandles?: Readonly<Record<string, string | undefined>>;
  onChanged: () => Promise<void>;
}) {
  const confirm = useConfirm();
  const [checking, setChecking] = useState(false);
  const checkingLock = useRef(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [resolving, setResolving] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, Check>>({});
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const [answer, setAnswer] = useState<Answer>(null);
  const [step, setStep] = useState(0);
  const affected = useMemo(() => jobs.filter(job =>
    reviewStatuses.includes(job.status) &&
    (job.status !== 'telegram_scheduled' || Date.parse(job.scheduled_at) < Date.now()),
  ).sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)), [jobs]);
  const current = affected[Math.min(step, Math.max(0, affected.length - 1))];
  const checked = current ? results[current.id] : undefined;
  const busy = checking || resolving !== null;
  const name = current ? destinations[current.destination_id] || originalHandles?.[current.destination_id] || 'Groupe concerné' : '';
  const time = current ? Date.parse(current.scheduled_at) : NaN;
  const manualWindowOpen = Number.isFinite(time) && Date.now() - time >= 30 * 60_000;
  const protectedInTelegram = checked?.status === 'scheduled' || checked?.status === 'partial';
  const canResolve = manualWindowOpen && !protectedInTelegram && (!!checked || feedback?.error === true);

  useEffect(() => {
    setResults({});setFeedback(null);setLastCheckedAt(null);setAnswer(null);setStep(0);
  }, [campaignId]);
  useEffect(() => {setAnswer(null);}, [current?.id]);
  useEffect(() => {
    if (!affected.length || document.hidden || !navigator.onLine) return;
    const timer = window.setTimeout(() => {
      if (!document.hidden && claimAutomaticCheck(campaignId, Date.now())) void check(true);
    }, 450);
    return () => window.clearTimeout(timer);
    // Only the campaign ID and count determine whether a new read-only check is useful.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [campaignId, affected.length]);

  async function request(payload: Record<string, unknown>) {
    const response = await fetch('/api/automation/verify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ campaignId, ...payload }),
    });
    const json = await response.json() as {
      ok?: boolean; error?: string; message?: string; results?: Check[]; partial?: boolean;
    };
    if (!response.ok || !json.ok) throw new Error(json.error || 'Nashra ne peut pas vérifier Telegram actuellement.');
    return json;
  }
  async function check(automatic = false) {
    if (checkingLock.current || resolving !== null) return;
    checkingLock.current = true;setChecking(true);setFeedback(null);
    try {
      const result = await request({ action: 'check' });
      setResults(Object.fromEntries((result.results ?? []).map(item => [item.jobId, item])));
      setLastCheckedAt(Date.now());
      if (result.partial) setFeedback({text:'Nashra a pu vérifier seulement une partie des publications. Les autres restent protégées.',error:false});
      await onChanged();
    } catch {
      setFeedback({text:'Nashra ne peut pas consulter Telegram actuellement. Vous pouvez réessayer sans relancer de publication.',error:true});
    } finally {checkingLock.current=false;setChecking(false);}
  }
  async function resolve() {
    if (!current || !answer || busy || !canResolve) return;
    const sent = answer === 'found';
    const approved = await confirm({
      title: sent ? 'Vous avez retrouvé ce message ?' : 'Vous avez vérifié son absence ? ',
      description: sent
        ? 'Nashra enregistrera votre déclaration. Aucun nouveau message ne sera envoyé.'
        : 'Ne choisissez cette réponse que si vous avez vérifié la conversation Telegram. Une absence des programmations ne prouve pas à elle seule que le message n’a jamais été publié. Aucun nouvel envoi ne sera effectué.',
      item: `${name} · ${pretty(current.scheduled_at)}`,
      confirmText: sent ? 'Oui, je l’ai retrouvé' : 'Oui, j’ai tout vérifié', tone: 'warning',
    });
    if (!approved) return;
    setResolving(current.id);setFeedback(null);
    try {
      const result = await request({ action: sent ? 'mark_sent' : 'mark_not_sent', jobId: current.id, confirmed: true });
      setResults(prev => {const next = {...prev};delete next[current.id];return next;});
      setAnswer(null);
      setFeedback({text:result.message || 'Vérification enregistrée, sans nouvel envoi.',error:false});
      await onChanged();
    } catch {
      setFeedback({text:'La confirmation n’a pas été enregistrée. Vérifiez le suivi avant de réessayer.',error:true});
    } finally {setResolving(null);}
  }
  if (!affected.length) return <div className="nc-assist-done"><CheckCircle2 size={18}/><p>Les publications nécessitant une vérification ne figurent plus dans le suivi.</p></div>;

  return <section className="nc-assist" aria-label="Résolution guidée" aria-busy={busy}>
    <div className="nc-assist-progress"><strong>Publication {Math.min(step+1,affected.length)} sur {affected.length}</strong><span>{name}</span></div>
    <div className="nc-assist-section">
      <span className="nc-assist-bullet"><ShieldCheck size={18}/></span>
      <div><h4>1. Nashra vérifie Telegram</h4>
        <p>{checking?'Recherche en cours, sans envoi de message…':
          checked?.status==='published'?'Nashra a retrouvé la publication dans Telegram. Aucun renvoi nécessaire.':
          checked?.status==='scheduled'?'Cette publication apparaît encore dans les messages programmés de Telegram. Nashra ne la renvoie pas.':
          checked?.status==='partial'?'Telegram montre encore une partie de cette programmation. Nashra ne relance rien.':
          checked?.status==='missing'?'Elle n’apparaît plus dans les messages programmés. Cela ne permet pas de savoir si elle a déjà été publiée.':
          checked?.status==='possible'?'Un message similaire pourrait être présent, mais Nashra ne peut pas le confirmer.':
          checked ?'La vérification automatique n’a pas permis de confirmer le résultat.':'Nashra essaie de retrouver cette publication. Aucun message ne sera envoyé pendant la vérification.'}</p>
        {!checking&&<button type="button" className="nc-assist-recheck" disabled={busy} onClick={() => void check(false)}><RefreshCw size={15}/> Vérifier à nouveau</button>}
        {lastCheckedAt&&<small>Dernière vérification : {new Intl.DateTimeFormat('fr-FR',{hour:'2-digit',minute:'2-digit'}).format(lastCheckedAt)}</small>}
      </div>
    </div>
    {!checking&&!protectedInTelegram&&<div className="nc-assist-section">
      <span className="nc-assist-bullet"><CircleHelp size={18}/></span>
      <div><h4>2. Si besoin, vérifiez dans Telegram</h4>
        <ol><li>Ouvrez Telegram et la conversation <strong>« {name} »</strong>.</li>
          <li>{Number.isFinite(time)&&time>Date.now()?'Ouvrez ses messages programmés.':'Regardez les messages autour du'} <strong>{pretty(current.scheduled_at)}</strong>.</li>
          <li>Revenez ici et indiquez ce que vous avez réellement constaté.</li></ol>
        {!manualWindowOpen&&<p className="nc-assist-warning">La confirmation manuelle sera disponible 30 minutes après l’heure prévue. Ce délai protège contre les doublons.</p>}
        {canResolve&&<fieldset className="nc-assist-answers"><legend>Que constatez-vous dans Telegram ?</legend>
          <label><input type="radio" name={'found-'+current.id} checked={answer==='found'} onChange={()=>setAnswer('found')}/> J’ai retrouvé le message publié</label>
          <label><input type="radio" name={'found-'+current.id} checked={answer==='absent'} onChange={()=>setAnswer('absent')}/> J’ai vérifié qu’il n’a pas été publié</label>
          <button type="button" className="nc-main-action" disabled={!answer||busy} onClick={()=>void resolve()}>
            {resolving?<LoaderCircle size={16} className="n48-spin"/>:null} Enregistrer ma vérification <ArrowRight size={15}/>
          </button></fieldset>}
      </div>
    </div>}
    {protectedInTelegram&&<p className="nc-assist-warning">La programmation est toujours présente dans Telegram. Ne créez pas une nouvelle campagne identique.</p>}
    {affected.length>1&&<div className="nc-assist-navigation"><button type="button" disabled={step===0||busy} onClick={()=>setStep(v=>v-1)}>Précédent</button><button type="button" disabled={step>=affected.length-1||busy} onClick={()=>setStep(v=>v+1)}>Message suivant <ArrowRight size={16}/></button></div>}
    {feedback&&<p className={`nc-assist-feedback ${feedback.error?'nc-assist-warning':''}`} role="status" aria-live="polite">{feedback.text}</p>}
  </section>;
}
