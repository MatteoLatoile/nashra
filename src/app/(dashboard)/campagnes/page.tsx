'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {ArrowRight,CalendarDays,ChevronLeft,ChevronRight,CheckCircle2,Clock3,MoreHorizontal,Plus,Send,ShieldCheck,AlertTriangle} from 'lucide-react';
import {Modal} from '@/components/ui';
import {useConfirm} from '@/components/confirm-dialog';
import {ScheduleVerification} from '@/components/schedule-verification';
import {useApp,type Campaign,type AppData} from '@/lib/store';
import {campaignStatus,type Job,type Rule} from '@/lib/automation/campaign-status';
import {CampaignEditor,draftKey} from './editor';
import './campaigns.css';
import './campaigns-v2.css';

type Snapshot={owner:string;jobs:Job[];rules:Rule[];enabled:boolean;connected:boolean|null;complete:boolean};
type Editor={initial?:Campaign;duplicate?:Campaign;ad?:string};
const initialSnapshot:Snapshot={owner:'',jobs:[],rules:[],enabled:false,connected:null,complete:false};
const labelDate=(s:string)=>Number.isFinite(Date.parse(s))?new Intl.DateTimeFormat('fr-FR',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}).format(new Date(s)):'Horaire inconnu';
const dayKey=(d:Date)=>[d.getFullYear(),d.getMonth()+1,d.getDate()].join('-');
function frequency(c:Campaign){
  if(c.recurrence?.mode==='interval')return c.recurrence.intervalDays===1?'Chaque jour':`Tous les ${c.recurrence.intervalDays} jours`;
  if(c.recurrence?.mode==='weekly')return 'Chaque semaine';
  return (c.scheduledDates?.length||0)>1?`${c.scheduledDates!.length} dates`:'Une seule fois';
}
async function get(path:string){
  const response=await fetch(path,{cache:'no-store'});
  if(!response.ok)throw new Error('Suivi indisponible.');
  return response.json();
}
export default function CampaignsPage(){
  const {data,cloudMode,syncStatus,acceptServerWorkspace,notify}=useApp();
  const confirm=useConfirm();
  const [snapshot,setSnapshot]=useState(initialSnapshot);
  const [loadingFollowup,setLoadingFollowup]=useState(true);
  const [refreshingFollowup,setRefreshingFollowup]=useState(false);
  const [editor,setEditor]=useState<Editor|null>(null);
  const [filter,setFilter]=useState('all');
  const [resolution,setResolution]=useState<string|null>(null);
  const [rename,setRename]=useState<{campaign:Campaign;name:string}|null>(null);
  const [renameError,setRenameError]=useState('');
  const [editOptions,setEditOptions]=useState<string|null>(null);
  const [resolutionIntent,setResolutionIntent]=useState<'fix'|'delete'|'edit'|'resume'>('fix');
  const [detail,setDetail]=useState<string|null>(null);
  const [month,setMonth]=useState(()=>new Date(new Date().getFullYear(),new Date().getMonth(),1));
  const [cardFeedback,setCardFeedback]=useState<{id:string;text:string}|null>(null);
  const [runningAction,setRunningAction]=useState('');
  const [draftAvailable,setDraftAvailable]=useState(false);
  const lock=useRef(false);
  const requestVersion=useRef(0);
  const refreshInFlight=useRef<Promise<void>|null>(null);
  const editorOpen=useRef(false);
  editorOpen.current=!!editor;
  const safeRepairAttempts=useRef(new Set<string>());
  const autoCheckTimes=useRef(new Map<string,number>());
  const autoCheckWindow=useRef<number[]>([]);
  const autoCheckBusy=useRef(false);
  const refresh=useCallback(async()=>{
    if(refreshInFlight.current) {
      await refreshInFlight.current;
    }
    if(refreshInFlight.current) return refreshInFlight.current;
    const task=(async()=>{
    const version=++requestVersion.current;
    setRefreshingFollowup(true);
    try{
      const [first,rec,account]=await Promise.all([get('/api/automation/campaigns'),get('/api/automation/recurring'),
        get('/api/telegram/user/status').catch(()=>({connected:null}))]);
      const jobs:Job[]=[...first.jobs];let cursor=first.next;
      while(cursor){
        const page=await get('/api/automation/campaigns?after='+encodeURIComponent(cursor));
        if(page.owner!==first.owner||page.next===cursor)throw new Error('Suivi interrompu.');
        if(version!==requestVersion.current)return;
        jobs.push(...page.jobs);cursor=page.next;
      }
      if(version===requestVersion.current)setSnapshot({owner:first.owner,jobs,rules:rec.rules,enabled:rec.enabled,connected:account.connected,complete:true});
    }catch{
      if(version===requestVersion.current)
        setSnapshot(s=>({...s,complete:false}));
    }finally{
      if(version===requestVersion.current){
        setLoadingFollowup(false);
        setRefreshingFollowup(false);
      }
    }
    })();
    refreshInFlight.current=task;
    try{
      await task;
    }finally{
      if(refreshInFlight.current===task)refreshInFlight.current=null;
    }
  },[]);
  useEffect(()=>{
    if(!cloudMode)return;
    void refresh();
    const visible=()=>{
      if(!document.hidden &&
         navigator.onLine &&
         !editorOpen.current &&
         !refreshInFlight.current &&
         !autoCheckBusy.current &&
         !lock.current)void refresh();
    };
    const timer=setInterval(visible,30000);
    document.addEventListener('visibilitychange',visible);
    return()=>{requestVersion.current++;clearInterval(timer);document.removeEventListener('visibilitychange',visible);};
  },[cloudMode,refresh]);
  useEffect(()=>{
    if(!snapshot.owner||editor)return;
    try{setDraftAvailable(!!localStorage.getItem(draftKey(snapshot.owner)));}catch{}
    const ad=new URLSearchParams(window.location.search).get('annonce');
    if(ad&&data.announcements.some(x=>x.id===ad)){setEditor({ad});history.replaceState(history.state,'','/campagnes');}
  },[snapshot.owner,editor,data.announcements]);
  const names=useMemo(()=>Object.fromEntries(data.destinations.map(d=>[d.id,d.name])),[data.destinations]);
  const rows=useMemo(()=>{
    const groups=new Map<string,Job[]>();
    for(const job of snapshot.jobs){const list=groups.get(job.campaign_id)||[];list.push(job);groups.set(job.campaign_id,list);}
    const rules=new Map(snapshot.rules.map(r=>[r.id,r]));
    return data.campaigns.map(c=>{
      const jobs=groups.get(c.id)||[],rule=rules.get(c.id);
      return {c,jobs,rule,state:campaignStatus(c,jobs,rule,data.destinations,snapshot.complete,snapshot.enabled,Date.now(),snapshot.connected)};
    }).sort((a,b)=>Number(b.state.phase==='review')-Number(a.state.phase==='review')||
      (a.state.next?Date.parse(a.state.next.scheduled_at):Infinity)-(b.state.next?Date.parse(b.state.next.scheduled_at):Infinity)||
      b.c.createdAt.localeCompare(a.c.createdAt));
  },[data.campaigns,data.destinations,snapshot]);
  const attention=rows.filter(r=>r.state.phase==='review').length;
  const events=rows.flatMap(({c,jobs})=>jobs.filter(j=>['telegram_scheduled','approved'].includes(j.status)&&Date.parse(j.scheduled_at)>Date.now()).map(j=>({c,job:j})));
  const upcoming=rows.filter(r=>r.state.next?.status==='telegram_scheduled').sort((a,b)=>Date.parse(a.state.next!.scheduled_at)-Date.parse(b.state.next!.scheduled_at))[0];
  const visible=rows.filter(r=>filter==='all'||(filter==='review'?r.state.phase==='review':filter==='active'?['scheduled','waiting'].includes(r.state.phase):r.state.phase===filter));
  const isPaused=(c:Campaign)=>c.status==='paused'||snapshot.rules.some(r=>r.id===c.id&&r.status==='paused');
  async function mutate(c:Campaign,action:'pause'|'resume'|'delete'|'repair_safe'|'repair',automatic=false){
    if(lock.current||!cloudMode||syncStatus!=='synced'||!snapshot.complete)return;
    const row=rows.find(r=>r.c.id===c.id);
    if(action==='resume'&&!row?.state.resume)return;
    if(action==='delete'&&!row?.state.remove){actionFor(c,'delete');return;}
    lock.current=true;
    try{
      if(!automatic&&!await confirm({title:action==='delete'?'Supprimer cette campagne ?':action==='resume'?'Reprendre les publications ?':action==='pause'?'Arrêter les prochaines publications ?':'Restaurer les réglages ?',
        description:action==='delete'?'Les envois futurs seront annulés avant le retrait de la campagne. Les messages déjà publiés resteront dans Telegram.':action==='resume'?'Nashra préparera les prochains créneaux disponibles. Les créneaux passés resteront dans l’historique.':action==='pause'?'Nashra arrêtera les répétitions et vérifiera l’annulation des prochains messages.':'La configuration sera restaurée et la campagne restera en pause.',
        item:c.name,confirmText:action==='delete'?'Supprimer':action==='resume'?'Reprendre':action==='pause'?'Arrêter':'Restaurer',tone:action==='delete'?'danger':'warning'}))return;
      setRunningAction(c.id);setCardFeedback(null);
      const recurring=c.recurrence?.mode==='interval';
      const path=recurring?'recurring':c.nativeTelegram?'native-schedule':'calendar';
      const response=await fetch('/api/automation/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
        action:!recurring&&c.nativeTelegram&&action==='delete'?'cancel':action,campaignId:c.id,confirmed:!automatic})});
      const result=await response.json();
      if(result.workspace)acceptServerWorkspace(result.workspace as AppData);
      if(!result.ok||!response.ok)throw new Error(result.error);
      if(result.partial&&!automatic)setCardFeedback({id:c.id,text:result.warning||'L’arrêt reste à confirmer. Ouvrez le suivi de la campagne.'});
      else if(!automatic){notify(action==='delete'?'Campagne supprimée.':action==='resume'?'Reprise enregistrée.':action==='pause'?'Campagne en pause.':'Configuration restaurée.');if(resolution===c.id)setResolution(null);}
    }catch(e){if(!automatic)setCardFeedback({id:c.id,text:e instanceof TypeError?'La connexion a été interrompue. Actualisez le suivi.':e instanceof Error?e.message:'Action interrompue.'});}
    finally{lock.current=false;setRunningAction('');await refresh();}
  }
  useEffect(()=>{
    if(!snapshot.complete||syncStatus!=='synced'||lock.current||editor||document.hidden)return;
    const row=rows.find(({c,state})=>state.action==='repair'&&isPaused(c)&&!safeRepairAttempts.current.has(c.id));
    if(row){safeRepairAttempts.current.add(row.c.id);void mutate(row.c,'repair_safe',true);}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[rows,snapshot.complete,syncStatus,editor]);
  // Proactive, read-only reconciliation: never creates or re-sends a Telegram message.
  // At most three calls per 10 minutes, one per campaign during that window.
  useEffect(()=>{
    if(!snapshot.complete||snapshot.connected!==true||syncStatus!=='synced'||editor||resolution||lock.current||autoCheckBusy.current||
      typeof document==='undefined'||document.hidden||!navigator.onLine)return;
    const now=Date.now();
    autoCheckWindow.current=autoCheckWindow.current.filter(t=>now-t<600_000);
    if(autoCheckWindow.current.length>=3)return;
    const candidate=rows.find(r=>r.state.action==='verify'&&
      now-(autoCheckTimes.current.get(r.c.id)||0)>=600_000);
    if(!candidate)return;
    autoCheckTimes.current.set(candidate.c.id,now);
    autoCheckWindow.current.push(now);
    autoCheckBusy.current=true;
    void (async()=>{
      try{
        const response=await fetch('/api/automation/verify',{
          method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({campaignId:candidate.c.id,action:'check'}),
        });
        if(response.ok)await refresh();
      }catch{/* Network failure: the user can still open the guided resolution. */}
      finally{autoCheckBusy.current=false;}
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[snapshot.complete,snapshot.connected,snapshot.jobs,rows,syncStatus,editor,resolution,refresh]);
  const selected=rows.find(r=>r.c.id===detail);
  const help=rows.find(r=>r.c.id===resolution);
  const editChoice=rows.find(r=>r.c.id===editOptions);
  const firstIssue=rows.find(r=>r.state.phase==='review');
  const needsAttention=rows.filter(r=>r.state.phase==='review');
  const initialLoading=cloudMode &&
    !snapshot.complete &&
    (loadingFollowup || refreshingFollowup);

  const create=<button type="button" data-tour="campaign-create" className="btn btn-primary nc-create" disabled={!snapshot.owner||!snapshot.complete||!!runningAction||syncStatus!=='synced'} onClick={()=>setEditor({})}>
    <Plus size={18}/>{draftAvailable?'Reprendre mon brouillon':'Nouvelle campagne'}
  </button>;
  const safeToEdit=syncStatus==='synced'&&snapshot.complete&&!runningAction;
  function actionFor(c:Campaign,intent:'fix'|'delete'|'edit'|'resume'='fix'){setResolutionIntent(intent);setResolution(c.id);}
  return <main className="nc-page">
    <header className="nc-heading"><div><p className="nc-overline">VOS PUBLICATIONS TELEGRAM</p><h1>Campagnes</h1><p>Choisissez quoi publier et quand. Nashra s'occupe de la suite.</p></div>{create}</header>

    {!cloudMode?<section className="nc-service" role="status"><span className="nc-service-icon"><ShieldCheck size={23}/></span><div><strong>Connectez-vous pour commencer</strong><p>Vos campagnes sont liées à votre compte Nashra.</p></div><Link className="nc-primary-link" href="/connexion">Se connecter <ArrowRight size={16}/></Link></section>:
    initialLoading?<section className="nc-service nc-service-loading" role="status" aria-live="polite">
      <span className="nc-service-icon"><span className="nc-sync-spinner"/></span>
      <div>
        <strong>Synchronisation de vos campagnes</strong>
        <p>Nous recuperons les dernieres informations de vos programmations.</p>
        <div className="nc-sync-track" aria-hidden="true"><span/></div>
      </div>
    </section>:
    snapshot.connected===false?<section className="nc-service nc-service-warn" role="status"><span className="nc-service-icon"><AlertTriangle size={23}/></span><div><strong>Reliez votre Telegram une seule fois</strong><p>Vous pourrez ensuite programmer vos annonces depuis cette page.</p></div><Link className="nc-primary-link" href="/telegram">Connecter Telegram <ArrowRight size={16}/></Link></section>:
    !snapshot.complete?<section className="nc-service nc-service-warn" role="status"><span className="nc-service-icon"><Clock3 size={23}/></span><div><strong>On vérifie vos programmations</strong><p>Les informations sont temporairement indisponibles. Aucune relance de message n'est effectuée.</p></div><button className="nc-primary-link" type="button" onClick={()=>void refresh()}>Réessayer <ArrowRight size={16}/></button></section>:
    syncStatus!=='synced'?<section className="nc-service" role="status"><span className="nc-service-icon"><Clock3 size={23}/></span><div><strong>Synchronisation en cours</strong><p>Vos campagnes restent visibles. Les modifications reprendront après synchronisation.</p></div></section>:
    firstIssue?<section className="nc-service nc-service-warn" role="status"><span className="nc-service-icon"><AlertTriangle size={23}/></span><div><strong>{needsAttention.length} campagne{needsAttention.length>1?'s':''} a besoin de votre aide</strong><p>Nashra a suspendu les relances risquées. Nous allons vous guider pour régler le problème sans publier deux fois.</p></div><button className="nc-primary-link" type="button" onClick={()=>actionFor(firstIssue.c)}>Résoudre maintenant <ArrowRight size={16}/></button></section>:
    upcoming?<section className="nc-service nc-service-ok" role="status"><span className="nc-service-icon"><CheckCircle2 size={23}/></span><div><strong>Vos publications sont programmées</strong><p>Prochain envoi confirmé pour le <b>{labelDate(upcoming.state.next!.scheduled_at)}</b> · {names[upcoming.state.next!.destination_id]||'Groupe sélectionné'}.</p></div><span className="nc-service-side">Vous n'avez rien à faire</span></section>:
    rows.length?<section className="nc-service" role="status"><span className="nc-service-icon"><ShieldCheck size={23}/></span><div><strong>Vos campagnes sont enregistrées</strong><p>Aucune prochaine programmation n'est confirmée pour le moment. Nashra garde leur état sous surveillance.</p></div></section>:null}

    {initialLoading?<section className="nc-section" aria-busy="true" aria-label="Chargement des campagnes">
      <div className="nc-section-head">
        <div><h2>Vos campagnes</h2><p>Chargement en cours...</p></div>
      </div>
      <div className="nc-campaigns">
        {Array.from({length:Math.min(3,Math.max(2,rows.length))},(_,i)=>
          <article className="nc-campaign nc-skeleton-card" key={i} aria-hidden="true">
            <div className="nc-skeleton-line" style={{width:'35%',height:24}}/>
            <div className="nc-skeleton-line" style={{width:'55%'}}/>
            <div className="nc-skeleton-line" style={{width:'70%'}}/>
          </article>
        )}
      </div>
    </section>:rows.length>0?<section className="nc-section" aria-label="Vos campagnes">
      <div className="nc-section-head"><div><h2>Vos campagnes <span>{rows.length}</span></h2><p>Les situations qui demandent votre aide apparaissent d'abord.</p></div>
      {rows.length>5&&<div className="nc-filters" aria-label="Filtrer les campagnes">{[['all','Toutes'],['review','À résoudre'],['active','En cours'],['paused','En pause']].map(([k,label])=><button type="button" key={k} aria-pressed={filter===k} onClick={()=>setFilter(k)}>{label}</button>)}</div>}</div>
      <div className="nc-campaigns">
      {visible.map(({c,jobs,state})=>{
        const blocked=!safeToEdit;
        const recurring=c.recurrence?.mode==='interval';
        const canPause=!isPaused(c)&&state.phase!=='ended'&&(recurring||!c.nativeTelegram);
        const canResume=isPaused(c)&&state.phase!=='ended';
        const warning=state.phase==='review';
        return <article className={`nc-campaign${warning?' nc-campaign-warn':''}`} key={c.id} aria-busy={runningAction===c.id}>
          <div className="nc-campaign-top"><div className="nc-campaign-title"><span className={`nc-status nc-status-${state.phase}`}>{state.label}</span><h3>{c.name}</h3></div>
            <details className="nc-menu"><summary aria-label={'Actions de '+c.name}><MoreHorizontal size={21}/></summary><div onClick={e=>{const menu=e.currentTarget.closest('details');if(menu)menu.open=false;}}>
              <button type="button" disabled={blocked} onClick={()=>setEditOptions(c.id)}>Modifier la campagne</button>
              <button type="button" disabled={blocked} onClick={()=>setEditor({duplicate:c})}>Dupliquer la campagne</button>
              {canPause&&<button type="button" disabled={blocked} onClick={()=>void mutate(c,'pause')}>Mettre en pause</button>}
              {canResume&&<button type="button" disabled={blocked} onClick={()=>state.resume?void mutate(c,'resume'):actionFor(c,'resume')}>{state.resume?'Reprendre les publications':'Vérifier avant de reprendre'}</button>}
              <button type="button" onClick={()=>setDetail(c.id)}>Voir le suivi</button>
              <button type="button" className="nc-danger-action" disabled={blocked} onClick={()=>state.remove?void mutate(c,'delete'):actionFor(c,'delete')}>Supprimer la campagne</button>
            </div></details></div>
          <p className="nc-summary"><Send size={15}/><span>{c.destinationIds.length} groupe{c.destinationIds.length>1?'s':''} ou canal{c.destinationIds.length>1?'ux':''}</span><span className="nc-dot">·</span><Clock3 size={15}/><span>{frequency(c)}</span></p>
          {warning?<div className="nc-campaign-bottom"><p>{state.message||'Une vérification est nécessaire avant de continuer.'}</p><button className="nc-main-action" type="button" disabled={blocked} onClick={()=>actionFor(c)}>Résoudre <ArrowRight size={17}/></button></div>:
            state.next?<div className="nc-campaign-bottom"><p>{state.next.status==='telegram_scheduled'?'Prochaine publication programmée':'Prochain créneau en préparation'} : <strong>{labelDate(state.next.scheduled_at)}</strong></p><button className="nc-subtle-action" type="button" onClick={()=>setDetail(c.id)}>Voir le suivi <ArrowRight size={16}/></button></div>:
            <div className="nc-campaign-bottom"><p>{state.phase==='ended'?(state.label==='Annulée'?'Cette campagne a été annulée. Aucun nouvel envoi n’est prévu.':'Cette campagne est terminée. Aucune autre publication n’est prévue.'):state.message||(state.phase==='paused'?'Cette campagne est en pause.':'Nashra surveille les prochaines publications.')}</p>
              {state.resume?<button className="nc-main-action" type="button" disabled={blocked} onClick={()=>void mutate(c,'resume')}>Réactiver <ArrowRight size={16}/></button>:
              state.action&&!(state.phase==='waiting'&&state.action==='verify')?<button className="nc-subtle-action" type="button" disabled={blocked} onClick={()=>actionFor(c)}>Que faire ? <ArrowRight size={16}/></button>:null}</div>}
          {runningAction===c.id&&<p className="nc-inline-feedback" role="status">Mise à jour en cours…</p>}
          {cardFeedback?.id===c.id&&<p className="nc-inline-feedback" role="status" aria-live="polite">{cardFeedback.text}</p>}
        </article>;
      })}
      {visible.length===0&&<p className="nc-empty-filter">Aucune campagne dans cette vue. <button onClick={()=>setFilter('all')}>Voir toutes les campagnes</button></p>}
      </div>
    </section>:<section className="nc-empty"><span><Send size={26}/></span><h2>Votre première campagne commence ici</h2><p>Une annonce, quelques groupes et un horaire. C'est tout ce dont Nashra a besoin.</p>{create}</section>}

    {!initialLoading&&!!rows.length&&<details className="nc-calendar"><summary><CalendarDays size={18}/> Consulter le calendrier <ChevronRight size={17}/></summary><p className="nc-calendar-caption">Seules les programmations confirmées ou en attente d'exécution apparaissent ici. Le calendrier ne prouve pas qu'un message a été publié.</p><div className="nc-month"><button aria-label="Mois précédent" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()-1,1))}><ChevronLeft/></button><strong>{month.toLocaleDateString('fr-FR',{month:'long',year:'numeric'})}</strong><button aria-label="Mois suivant" onClick={()=>setMonth(new Date(month.getFullYear(),month.getMonth()+1,1))}><ChevronRight/></button></div>
      <div className="nc-grid">{['Lu','Ma','Me','Je','Ve','Sa','Di'].map(v=><b key={v}>{v}</b>)}{Array.from({length:42},(_,i)=>{const d=new Date(month.getFullYear(),month.getMonth(),1-(month.getDay()+6)%7+i);
      const day=events.filter(e=>dayKey(new Date(e.job.scheduled_at))===dayKey(d));return <div key={i} data-outside={d.getMonth()!==month.getMonth()}><small>{d.getDate()}</small>{[...new Set(day.map(e=>e.c))].map(c=><button key={c.id} onClick={()=>setDetail(c.id)}>{c.name}</button>)}</div>;})}</div></details>}

    {help&&<Modal title={help.state.phase==='ended'?(help.state.label==='Annulée'?'Campagne annulée':'Campagne terminée'):resolutionIntent==='delete'?'Supprimer en sécurité':resolutionIntent==='edit'?'Vérifier avant modification':resolutionIntent==='resume'?'Vérifier avant reprise':'On vous accompagne'} subtitle={help.c.name} onClose={()=>setResolution(null)}>
      {help.state.phase==='ended'?<div className="nc-help">
        <div className="nc-help-head"><span><CheckCircle2 size={21}/></span><div><h3>{help.state.label}</h3><p>{help.state.label==='Annulée'?'Cette campagne a été annulée. Aucun nouvel envoi n’est prévu.':'Cette campagne est terminée. Aucune autre publication n’est prévue.'}</p></div></div>
        <button type="button" className="nc-primary-link" onClick={()=>setResolution(null)}>Fermer</button>
      </div>:<div className="nc-help">
        {resolutionIntent==='delete'&&<p className="nc-assist-warning">La suppression retire la campagne de Nashra, mais ne peut pas effacer un message déjà publié. Si Telegram n'a pas confirmé un envoi, Nashra doit d'abord vérifier son état pour éviter de laisser une publication programmée à votre insu.</p>}
        {resolutionIntent==='edit'&&<p className="nc-assist-warning">Modifier le nom reste possible. Pour changer les publications, les groupes ou les horaires, il faut d'abord clarifier l'état des envois existants.</p>}
        {resolutionIntent==='resume'&&<p className="nc-assist-warning">La reprise reste bloquée tant qu'une publication risque d'être envoyée deux fois.</p>}
        <div className="nc-help-head"><span><ShieldCheck size={21}/></span><div><h3>{help.state.label}</h3><p>{help.state.action==='verify'?'Nashra vérifie d’abord ce qu’il peut automatiquement. Il ne renverra pas le message sans confirmation.':help.state.message||'Nous allons vérifier cette campagne ensemble.'}</p></div></div>
        {help.state.action==='verify'&&<ScheduleVerification campaignId={help.c.id} jobs={help.jobs} destinations={names} originalHandles={help.c.destinationHandles} onChanged={refresh}/>}
        {help.state.action==='connect'&&<Link className="nc-primary-link" href="/telegram">Reconnecter Telegram <ArrowRight size={16}/></Link>}
        {help.state.action==='groups'&&<><p>Vérifiez que vous pouvez encore publier dans les groupes choisis pour cette campagne.</p><Link className="nc-primary-link" href="/groupes">Voir mes groupes <ArrowRight size={16}/></Link></>}
        {help.state.action==='details'&&<><p>Ouvrez le suivi pour identifier précisément les groupes dont la programmation a été interrompue.</p><button className="nc-primary-link" type="button" onClick={()=>{setResolution(null);setDetail(help.c.id);}}>Voir les groupes concernés <ArrowRight size={16}/></button></>}
        {help.state.action==='stop'&&<><p>La campagne est en pause, mais une publication future peut encore être programmée sur Telegram. Nashra peut tenter de terminer son arrêt.</p><button className="nc-primary-link" type="button" disabled={!safeToEdit} onClick={()=>void mutate(help.c,'pause')}>Terminer l'arrêt <ArrowRight size={16}/></button></>}
        {help.state.action==='repair'&&<><p>Nashra peut remettre en accord les réglages de cette campagne, sans publier de message.</p><button className="nc-primary-link" type="button" disabled={!safeToEdit} onClick={()=>void mutate(help.c,'repair')}>Vérifier les réglages <ArrowRight size={16}/></button></>}
        {help.state.action==='refresh'&&<button className="nc-primary-link" type="button" onClick={()=>void refresh()}>Actualiser le suivi <ArrowRight size={16}/></button>}
        {resolutionIntent==='delete'&&help.state.remove&&<button type="button" className="nc-danger-button" disabled={!safeToEdit} onClick={()=>void mutate(help.c,'delete')}>Supprimer cette campagne</button>}
        {resolutionIntent==='resume'&&help.state.resume&&<button type="button" className="nc-primary-link" disabled={!safeToEdit} onClick={()=>void mutate(help.c,'resume')}>Reprendre la campagne <ArrowRight size={16}/></button>}
        {resolutionIntent==='edit'&&<button type="button" className="nc-option-button" disabled={!safeToEdit} onClick={()=>{setResolution(null);setRenameError('');setRename({campaign:help.c,name:help.c.name});}}>Changer uniquement le nom</button>}
        {cardFeedback?.id===help.c.id&&<p className="nc-inline-feedback" role="status" aria-live="polite">{cardFeedback.text}</p>}
        <p className="nc-help-footnote">Aucun message incertain ne sera renvoyé automatiquement.</p>
      </div>}
    </Modal>}
    {editChoice&&<Modal title="Modifier la campagne" subtitle={editChoice.c.name} onClose={()=>setEditOptions(null)}>
      <div className="nc-option-panel">
        <p>Que souhaitez-vous changer ?</p>
        <button type="button" className="nc-option-button" disabled={!safeToEdit} onClick={()=>{setRenameError('');setRename({campaign:editChoice.c,name:editChoice.c.name});setEditOptions(null);}}><strong>Changer le nom</strong><span>Sans modifier les publications Telegram déjà programmées.</span></button>
        {editChoice.state.edit&&editChoice.c.method==='repost'&&(editChoice.c.announcementIds?.length??1)===1&&
          (editChoice.c.scheduledDates?.length??1)===1&&editChoice.c.recurrence?.mode!=='weekly'?
          <button type="button" className="nc-option-button" disabled={!safeToEdit} onClick={()=>{setEditor({initial:editChoice.c});setEditOptions(null);}}><strong>Changer l'annonce, les groupes ou l'horaire</strong><span>L'ancienne programmation devra d'abord être annulée. Nashra vous demandera confirmation.</span></button>:
          <div className="nc-option-note"><strong>Programmation protégée</strong><p>Cette campagne ne peut pas être reprogrammée sans risque pour le moment. Vous pouvez modifier son nom, en faire une copie ou vérifier son état avant de continuer.</p>
            <button type="button" onClick={()=>{setEditOptions(null);actionFor(editChoice.c,'edit');}}>Vérifier la campagne <ArrowRight size={15}/></button>
          </div>}
      </div>
    </Modal>}
    {rename&&<Modal title="Renommer la campagne" onClose={()=>{if(!lock.current)setRename(null);}}>
      <form className="nc-editor" onSubmit={async e=>{
        e.preventDefault();if(lock.current||!rename.name.trim())return;
        lock.current=true;setRunningAction(rename.campaign.id);
        try{
          const res=await fetch('/api/automation/campaigns',{method:'POST',headers:{'Content-Type':'application/json'},
            body:JSON.stringify({action:'rename',id:rename.campaign.id,previousName:rename.campaign.name,name:rename.name.trim()})});
          const result=await res.json();
          if(!res.ok)throw new Error(result.error);
          acceptServerWorkspace(result.workspace);setRename(null);notify('Nom de campagne enregistré.');
        }catch{setRenameError('La modification n’a pas été confirmée. Actualisez avant de réessayer.');}
        finally{lock.current=false;setRunningAction('');}
      }}><label className="field-label">Nom de la campagne<input required maxLength={90} value={rename.name} onChange={e=>setRename({...rename,name:e.target.value})}/></label>
      {renameError&&<p role="alert">{renameError}</p>}<button className="btn btn-primary" disabled={!!runningAction}>Enregistrer</button></form></Modal>}
    {selected&&<Modal title={selected.c.name} subtitle="Suivi des destinations" onClose={()=>setDetail(null)}><div className="nc-history">{selected.c.destinationIds.map(id=>{
      const entries=selected.jobs.filter(j=>j.destination_id===id).sort((a,b)=>b.scheduled_at.localeCompare(a.scheduled_at));
      const labels:Record<string,string>={telegram_scheduled:'Programmation confirmée',processing:'Vérification en cours',needs_review:'À vérifier avant une nouvelle tentative',sent:'Publié',blocked:'Non programmé',failed:'En échec',cancelled:'Annulé',approved:'En attente',held:'En attente'};
      return <section key={id}><strong>{names[id]||selected.c.destinationHandles?.[id]||'Groupe retiré'}</strong>{entries.length?entries.map(j=><p key={j.id}>{labelDate(j.scheduled_at)} · {j.status==='sent'&&j.last_error?.includes('manuellement')?'Déclaré publié':labels[j.status]||'État inconnu'}</p>):<p>Aucun envoi enregistré.</p>}</section>;})}
      <details className="nc-support"><summary>Détails pour le support</summary><p>Ces états proviennent du suivi Nashra et ne garantissent pas la réception des messages dans Telegram.</p><pre>{JSON.stringify(selected.jobs.map(j=>({id:j.id,destination:j.destination_id,status:j.status,scheduledAt:j.scheduled_at,error:j.last_error})),null,2)}</pre></details>
      </div></Modal>}
    {editor&&<CampaignEditor {...editor} key={editor.initial?'edit-'+editor.initial.id:editor.duplicate?'duplicate-'+editor.duplicate.id:'new'} owner={snapshot.owner} connected={snapshot.connected} recurring={snapshot.enabled} onChanged={refresh} onClose={()=>setEditor(null)}/>}
  </main>;
}
