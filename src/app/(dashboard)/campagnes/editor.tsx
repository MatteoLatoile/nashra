'use client';
import {useEffect,useRef,useState} from 'react';
import Link from 'next/link';
import {Modal} from '@/components/ui';
import {useApp,type AppData,type Campaign} from '@/lib/store';
import {useConfirm} from '@/components/confirm-dialog';
import {localClockToISOString} from '@/lib/automation/recurrence';
import {SearchableSelect} from '@/components/searchable-select';

export type Mode='start'|'once'|'interval';
type Draft={id:string;adKey:string;step:number;source:'saved'|'text';ad:string;text:string;targets:string[];mode:Mode;
  time:string;zone:string;days:number;until:string;name:string;original?:string;pending?:boolean};
type Props={owner:string; initial?:Campaign; duplicate?:Campaign; ad?:string; connected:boolean|null; recurring:boolean; onClose:()=>void; onChanged:()=>Promise<void>};
export const draftKey=(owner:string)=>'nashra.campaign.v3.'+owner;
function readDraft(key:string):Draft|null {
  try {
    const d=JSON.parse(localStorage.getItem(key)||'null');
    if(!d||typeof d.id!=='string'||typeof d.adKey!=='string'||!Array.isArray(d.targets)||!['start','once','interval'].includes(d.mode)||
      !['saved','text'].includes(d.source)||![1,2,3].includes(d.step)||!['ad','text','time','zone','name','until'].every(k=>typeof d[k]==='string')) return null;
    return d;
  } catch {return null;}
}
function wall(ms:number,zone:string) {
  const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(ms).map(x=>[x.type,x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
async function request(path:string,body:unknown) {
  const response=await fetch('/api/automation/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json();
  return {result,ok:response.ok,status:response.status};
}
export function CampaignEditor({owner,initial,duplicate,ad,connected,recurring,onClose,onChanged}:Props) {
  const {data,acceptServerWorkspace,syncStatus,notify}=useApp();
  const confirm=useConfirm();
  const storageKey=draftKey(owner)+(initial?'.edit.'+initial.id:duplicate?'.duplicate.'+duplicate.id:'');
  const eligible=data.destinations.filter(d=>d.authorized&&/^-?\d{3,30}$/.test(d.handle));
  const [draft,setDraft]=useState<Draft>(()=>{
    const saved=readDraft(storageKey);
    if(saved && (saved.pending || !ad && (!initial || saved.original===initial.id))) return saved;
    const template=initial||duplicate;
    const rule=template?.recurrence?.mode==='interval'?template.recurrence:null;
    const local=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
    let zone=rule?.timeZone||local;
    try{wall(Date.now(),zone);}catch{zone=local;}
    const selected=ad||template?.announcementId||data.announcements[0]?.id||'';
    const start=initial && Date.parse(initial.scheduledAt)>Date.now()+180000?Date.parse(initial.scheduledAt):Date.now()+600000;
    const last=data.campaigns.filter(c=>c.destinationIds.some(id=>eligible.some(d=>d.id===id)))
      .sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0];
    const recommended=eligible.filter(d=>last?.destinationIds.includes(d.id)).slice(0,5).map(d=>d.id);
    return {id:crypto.randomUUID(),adKey:crypto.randomUUID(),step:1,source:selected?'saved':'text',ad:selected,text:'',
      targets:template?.destinationIds||recommended,mode:rule?'interval':'once',time:wall(start,zone),zone,days:rule?.intervalDays||1,
      until:rule?.until&&rule.until>=wall(Date.now(),zone).slice(0,10)?rule.until:'',name:duplicate?(duplicate.name+' (copie)').slice(0,90):initial?.name||'',original:initial?.id};
  });
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[query,setQuery]=useState('');
  const [elapsed,setElapsed]=useState(0);
  const [progress,setProgress]=useState<{
    campaignId:string;
    confirmed:string[];
  }|null>(null);

  useEffect(()=>{
    setProgress(null);
    if(!busy || !draft.pending)return;

    let stopped=false;
    let running=false;
    const controller=new AbortController();

    async function poll(){
      if(stopped || running)return;
      running=true;
      try{
        const response=await fetch(
          '/api/automation/campaigns?progress='+encodeURIComponent(draft.id),
          {cache:'no-store',signal:controller.signal}
        );
        if(!response.ok)return;
        const value=await response.json();

        if(!stopped &&
           value.owner===owner &&
           value.campaignId===draft.id &&
           Array.isArray(value.confirmed)){
          setProgress({
            campaignId:draft.id,
            confirmed:value.confirmed.filter(
              (id:unknown)=>typeof id==='string'
            )
          });
        }
      }catch{
        // Read-only polling: never retry a publication.
      }finally{
        running=false;
      }
    }

    void poll();
    const timer=setInterval(poll,2000);

    return()=>{
      stopped=true;
      controller.abort();
      clearInterval(timer);
    };
  },[busy,draft.pending,draft.id,owner]);
  const [dialogs,setDialogs]=useState<{id:string;title:string;forum?:boolean}[]|null>(null);
  const [loadingGroups,setLoadingGroups]=useState(false);
  async function showDialogs(){
    setLoadingGroups(true);setError('');
    try{
      const response=await fetch('/api/telegram/user/dialogs',{cache:'no-store'});
      const value=await response.json();
      if(!response.ok)throw new Error('La liste Telegram est indisponible. Vérifiez votre connexion Telegram.');
      setDialogs(value.dialogs);
    }catch(e){setError(e instanceof Error?e.message:'Réessayez dans un instant.');}
    finally{setLoadingGroups(false);}
  }
  async function authorize(handle:string){
    if(lock.current)return;
    lock.current=true;setLoadingGroups(true);
    try{
      const {ok,result}=await request('campaigns',{action:'authorize_destination',handle,confirmed:true});
      if(!ok)throw new Error(result.error);
      acceptServerWorkspace(result.workspace);change({targets:[...new Set([...draft.targets,result.id])]});
    }catch(e){setError(e instanceof Error?e.message:'Destination indisponible.');}
    finally{lock.current=false;setLoadingGroups(false);}
  }
  const lock=useRef(false);
  const holder=useRef<HTMLFormElement>(null);
  const active=useRef(true);
  useEffect(()=>{active.current=true;return()=>{active.current=false;};},[]);
  function save(d:Draft) {try{localStorage.setItem(storageKey,JSON.stringify(d));}catch{}}
  function change(fields:Partial<Draft>) {
    setDraft(previous=>({...previous,...fields}));setError('');
  }
  useEffect(()=>{save(draft);},[draft,storageKey]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{
    if(!busy)return;
    const start=Date.now();
    const timer=setInterval(()=>setElapsed(Math.floor((Date.now()-start)/1000)),1000);
    return()=>clearInterval(timer);
  },[busy]);
  useEffect(()=>{
    const dialog=holder.current?.closest<HTMLElement>('[role="dialog"]');
    const before=document.activeElement as HTMLElement|null;
    const focusable=()=>Array.from(dialog?.querySelectorAll<HTMLElement>('button:enabled,input:enabled,textarea:enabled,select:enabled,a[href],summary')||[]).filter(el=>el.offsetParent!==null);
    focusable()[1]?.focus();
    const keys=(e:KeyboardEvent)=>{
      if(document.querySelectorAll('[role="dialog"]').length>1)return;
      if(e.key==='Escape'&&!lock.current){e.preventDefault();onClose();}
      if(e.key==='Tab'){const all=focusable();const target=e.shiftKey?all.at(-1):all[0];if(document.activeElement===(e.shiftKey?all[0]:all.at(-1))){e.preventDefault();target?.focus();}}
    };
    dialog?.addEventListener('keydown',keys);
    return()=>{dialog?.removeEventListener('keydown',keys);before?.focus();};
  },[]); // eslint-disable-line react-hooks/exhaustive-deps
  const selectedAd=data.announcements.find(a=>a.id===draft.ad);
  const chosen=eligible.filter(d=>draft.targets.includes(d.id));
  const confirmedCount=progress?.campaignId===draft.id
    ? chosen.filter(d=>progress.confirmed.includes(d.id)).length
    : 0;
  const showRealProgress=draft.mode!=='start' &&
    progress?.campaignId===draft.id &&
    chosen.length>0 &&
    confirmedCount>0;
  const progressPercent=chosen.length
    ? Math.min(100,Math.round(confirmedCount/chosen.length*100))
    : 0;
  const previous=[...data.campaigns].sort((a,b)=>b.createdAt.localeCompare(a.createdAt)).find(c=>c.destinationIds?.some(id=>eligible.some(d=>d.id===id)));
  const previousIds=eligible.filter(d=>previous?.destinationIds.includes(d.id)).map(d=>d.id).slice(0,10);
  const title=(draft.name.trim()||(draft.source==='text'?draft.text.trim().split('\n')[0]:selectedAd?.title)||'Publication').slice(0,90);
  const sourceOK=draft.source==='text'?!!draft.text.trim()&&draft.text.length<=4096:!!selectedAd;
  const limit=draft.mode==='interval'?10:5;
  const recommendedTime=()=>wall(Date.now()+10*60_000,draft.zone);
  function validate():string {
    if(!sourceOK)return 'Choisissez une annonce ou écrivez votre texte.';
    if(!chosen.length||chosen.length!==draft.targets.length)return 'Revenez aux destinations et vérifiez la sélection.';
    if(chosen.length>limit)return `Cette diffusion accepte ${limit} destinations. Revenez à l’étape précédente pour ajuster la sélection.`;
    if(connected===false)return 'Reconnectez votre compte Telegram.';
    if(connected===null)return 'La connexion Telegram reste à vérifier. Actualisez le suivi.';
    if(syncStatus!=='synced')return 'Attendez la synchronisation de votre espace.';
    if(draft.mode==='start')return '';
    if(draft.mode==='interval'&&!recurring)return 'La répétition est indisponible pour le moment.';
    try {
      const when=Date.parse(localClockToISOString(draft.time,draft.zone));
      const max=draft.mode==='interval'?30:90;
      if(when<=Date.now()+180000||when>Date.now()+max*86400000)return `Choisissez un départ entre 3 minutes et ${max} jours.`;
      if(draft.mode==='interval'&&draft.until&&draft.until<draft.time.slice(0,10))return 'La fin doit suivre le début de la campagne.';
    }catch{return 'Vérifiez l’heure choisie et le fuseau horaire.';}
    return '';
  }
  async function reconcile() {
    const response=await fetch('/api/automation/campaigns?workspace=1',{cache:'no-store'});
    if(!response.ok)throw new Error('Le suivi est indisponible. Réessayez dans un instant.');
    const {workspace,owner:account}=await response.json() as {workspace:AppData;owner:string};
    if(owner!==account)throw new Error('Le compte a changé. Rechargez la page.');
    acceptServerWorkspace(workspace);
    await onChanged();
    if(workspace.campaigns.some(c=>c.id===draft.id)){finish('La campagne est enregistrée. Retrouvez chaque destination dans son suivi.');return true;}
    return false;
  }
  function finish(message:string) {
    try{localStorage.removeItem(storageKey);}catch{}
    notify(message,'info');onClose();
  }
  async function submit() {
    if(lock.current)return;
    if(draft.pending) {
      lock.current=true;setBusy(true);
      try{if(!await reconcile()){
        // Keep the same campaign and announcement identities on every retry.
        const same={...draft,pending:false};save(same);setDraft(same);
        setError('Aucune campagne enregistrée. Vous pouvez soumettre à nouveau cette même demande.');
      }}
      catch{setError('Impossible de consulter la campagne pour le moment.');}
      finally{lock.current=false;setBusy(false);}return;
    }
    const hint=validate();if(hint){setError(hint);return;}
    lock.current=true;setBusy(true);setElapsed(0);setError('');
    let current=draft;
    try {
      const old=data.campaigns.find(c=>c.id===draft.original);
      if(old && !await confirm({title:'Remplacer la programmation ?',description:'Nashra annulera les prochains envois avant d’appliquer les nouvelles dates. Si la nouvelle programmation échoue, votre brouillon sera conservé.',item:old.name,confirmText:'Appliquer les modifications',tone:'warning'}))return;
      let id=draft.ad;
      if(draft.source==='text'){
        const prepared=await request('campaigns',{id:draft.adKey,text:draft.text});
        if(!prepared.ok)throw new Error(prepared.result.error);
        acceptServerWorkspace(prepared.result.workspace);
        id=draft.adKey;
        current={...current,source:'saved',ad:id,adKey:crypto.randomUUID()};save(current);setDraft(current);
      }
      const at=draft.mode==='start'?new Date().toISOString():localClockToISOString(draft.time,draft.zone);
      if(old){
        const interval=old.recurrence?.mode==='interval';
        const cancelled=await request(interval?'recurring':old.nativeTelegram?'native-schedule':'calendar',{
          action:interval||!old.nativeTelegram?'delete':'cancel',campaignId:old.id,confirmed:true});
        if(cancelled.result.workspace)acceptServerWorkspace(cancelled.result.workspace);
        if(!cancelled.ok||cancelled.result.partial||!cancelled.result.ok || cancelled.result.workspace?.campaigns.some((c:Campaign)=>c.id===old.id))
          throw new Error('L’ancienne programmation reste à vérifier. Les modifications sont conservées dans votre brouillon.');
        current={...current,original:undefined};save(current);setDraft(current);
      }
      const campaign={id:draft.id,name:title,announcementId:id,announcementIds:[id],destinationIds:draft.targets,
        scheduledAt:at,scheduledDates:[at],method:'repost',recurrence:draft.mode==='interval'?{mode:'interval',intervalDays:draft.days,timeZone:draft.zone,until:draft.until||null}:undefined};
      current={...current,pending:true};save(current);setDraft(current);
      const created=await request(draft.mode==='interval'?'recurring':'native-schedule',{
        action:draft.mode==='interval'?'create':draft.mode==='start'?'start':'schedule',campaign,confirmed:true});
      if(created.result.workspace?.campaigns.some((c:Campaign)=>c.id===draft.id)){
        acceptServerWorkspace(created.result.workspace);
        await onChanged();
        finish(created.result.partial||!created.ok?'Campagne enregistrée avec une interruption. Consultez son suivi.':
          draft.mode==='start'?'Campagne démarrée.':'Campagne programmée.');
      }else if(await reconcile()){return;}
      else{
        if(created.status<500 && !/réserv|déjà|incertain/i.test(created.result.error||'')){current={...current,pending:false};save(current);setDraft(current);}
        setError(created.result.error||'Le résultat reste à vérifier.');
      }
    }catch(e){setError(current.pending?'La réponse a été interrompue. Consultez le suivi de cette demande.':e instanceof Error?e.message:'Action interrompue.');}
    finally{lock.current=false;if(active.current)setBusy(false);}
  }
  const attemptedRecovery=useRef(false);
  useEffect(()=>{
    if(!draft.pending||attemptedRecovery.current||busy)return;
    attemptedRecovery.current=true;
    // Reconcile by the existing id, never submit another Telegram send.
    void submit();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[draft.pending]);
  const hint=draft.step===3&&!draft.pending?validate():'';
  const choices: [Mode,string][]=[['start','Maintenant'],['once','Plus tard'],['interval','Régulièrement']];
  return <Modal title={draft.original?'Modifier la campagne':duplicate?'Dupliquer la campagne':'Créer une campagne'} onClose={()=>{if(!lock.current)onClose();}}>
    <form ref={holder} className="nc-editor form-stack" onSubmit={e=>{e.preventDefault();if(draft.step<3&&!draft.pending){if(draft.step===1?sourceOK:chosen.length>0)change(draft.step===2&&draft.mode!=='start'&&Date.parse(draft.time)<Date.now()?{step:3,time:recommendedTime()}:{step:draft.step+1});}else void submit();}}>
      <fieldset disabled={busy||draft.pending}><ol className="nc-steps">{['Annonce','Destinations','Horaire'].map((v,i)=><li key={v} aria-current={draft.step===i+1?'step':undefined}>{v}</li>)}</ol>
      {draft.step===1&&<><h3>Que voulez-vous publier ?</h3><div className="nc-segment">{data.announcements.length>0&&<button type="button" aria-pressed={draft.source==='saved'} onClick={()=>change({source:'saved'})}>Annonce enregistrée</button>}<button type="button" aria-pressed={draft.source==='text'} onClick={()=>change({source:'text'})}>Écrire une annonce</button></div>
      {draft.source==='text'?<label className="field-label">Votre message<textarea rows={5} maxLength={4096} value={draft.text} onChange={e=>change({text:e.target.value})} placeholder="Écrivez le message qui sera publié…"/></label>:<><SearchableSelect ariaLabel="Annonce à publier" value={draft.ad} options={data.announcements.map(a=>({value:a.id,label:a.title,detail:a.category}))} onChange={ad=>change({ad})} placeholder="Choisir une annonce" searchPlaceholder="Rechercher…"/>{selectedAd&&<blockquote>{selectedAd.body||selectedAd.title}{(selectedAd.videoUrl||selectedAd.imageUrls?.length)?<small>Média joint</small>:null}</blockquote>}</>}</>}
      {draft.step===2&&<><h3>Où publier ?</h3><p className="nc-editor-hint">Vos groupes habituels sont proposés automatiquement. Vous pouvez modifier la sélection.</p>{previousIds.length>0&&<button className="nc-link" type="button" onClick={()=>change({targets:previousIds})}>Réutiliser les dernières destinations</button>}
      {eligible.length>4&&<input aria-label="Rechercher une destination" placeholder="Rechercher un groupe ou un canal" value={query} onChange={e=>setQuery(e.target.value)}/>}
      <div className="nc-targets n40-dest">{eligible.filter(d=>d.name.toLowerCase().includes(query.trim().toLowerCase())).map(d=><label key={d.id}><input type="checkbox" checked={draft.targets.includes(d.id)} disabled={!draft.targets.includes(d.id)&&chosen.length>=10} onChange={e=>change({targets:e.target.checked?[...chosen.map(x=>x.id),d.id]:chosen.filter(x=>x.id!==d.id).map(x=>x.id)})}/><span>{d.name}{d.topicId?<small>{d.topicTitle||'Sujet '+d.topicId}</small>:null}</span></label>)}</div>
      {connected && <div><button type="button" disabled={loadingGroups} className="nc-link" onClick={()=>void showDialogs()}>{loadingGroups?'Chargement…':'Choisir parmi mes conversations Telegram'}</button>
      {dialogs && <div className="nc-targets"><p>Ajoutez uniquement les conversations dans lesquelles vous avez la permission de publier.</p>
      {dialogs.filter(d=>!eligible.some(e=>e.handle===d.id&&!e.topicId)&&d.title.toLowerCase().includes(query.trim().toLowerCase())).map(d=><div key={d.id}><span>{d.title} </span>{d.forum?<Link href="/groupes">Choisir un sujet</Link>:<button className="nc-link" disabled={loadingGroups||chosen.length>=10} type="button" onClick={()=>void authorize(d.id)}>Autoriser et sélectionner</button>}</div>)}</div>}</div>}
      {!eligible.length&&!connected&&<Link href="/telegram">Connecter Telegram pour choisir des groupes</Link>}
      {eligible.length>0&&<small>{chosen.length} sélectionnée(s) · Envoi ponctuel : 5 maximum · Répétition : 10 maximum. <Link href="/groupes">Gérer mes destinations</Link></small>}</>}
      {draft.step===3&&<><h3>Quand publier ?</h3><p className="nc-editor-hint">Choisissez une option. Nashra se charge ensuite de la programmation.</p><div className="nc-segment" data-tour="schedule-mode">{choices.map(([mode,label])=><button type="button" key={mode} aria-pressed={draft.mode===mode} onClick={()=>change({mode})}>{label}</button>)}</div>
      {draft.mode==='start'?<p>{chosen.length>1?'Le premier groupe reçoit l’annonce maintenant. Les suivants sont programmés dans cinq minutes, puis à 90 secondes d’intervalle.':'L’annonce sera envoyée dès votre confirmation.'}</p>:<label className="field-label">Première publication<input type="datetime-local" required value={draft.time} onChange={e=>change({time:e.target.value})}/><small>{draft.zone}</small></label>}
      {draft.mode==='interval'&&<label className="field-label">Répéter tous les (jours)<input data-tour="schedule-interval" type="number" min={1} max={30} required value={draft.days||''} onChange={e=>change({days:Number(e.target.value)})}/></label>}
      <details><summary>Options de la campagne</summary><label className="field-label">Nom de la campagne<input value={draft.name} placeholder={title} maxLength={90} onChange={e=>change({name:e.target.value})}/></label>
      {draft.mode!=='start'&&<label className="field-label">Fuseau horaire<input data-tour="schedule-timezone" value={draft.zone} onChange={e=>change({zone:e.target.value})}/></label>}
      {draft.mode==='interval'&&<label className="field-label">Fin de la répétition<input data-tour="schedule-until" type="date" value={draft.until} onChange={e=>change({until:e.target.value})}/></label>}</details>
      <p className="nc-recap" data-tour="group-stagger"><strong>{title}</strong><span>{chosen.map(d=>d.name).join(' · ')}</span></p></>}
      </fieldset>
      {(hint||error)&&<p className="nc-notice" role="status">{error||hint} {connected===false&&<Link href="/telegram">Reconnecter Telegram</Link>}</p>}
      
      {busy && <div className="nc-submit-progress" role="status" aria-live="polite" aria-atomic="true">
        <div className="nc-progress-heading">
          <span className="nc-progress-spinner" aria-hidden="true" />
          <div>
            <strong>{draft.pending ? 'Confirmation de votre campagne' : 'Traitement de votre demande'}</strong>
            <small>{title} - {chosen.length} destination(s)</small>
          </div>
        </div>

        <div className="nc-progress-track" aria-hidden="true"
    style={showRealProgress?{
      background:'rgba(128,128,128,0.18)'
    }:undefined}>
  <span style={showRealProgress?{
    animation:'none',
    transform:'none',
    width:progressPercent+'%',
    left:0,
    transition:'width 350ms ease'
  }:undefined}/>
        </div>

        {showRealProgress && (
    <strong style={{fontSize:13}}>
      {confirmedCount} / {chosen.length} destinations
      {' - '}{progressPercent}%
      <small style={{display:'block',fontWeight:400}}>
        Au moins une programmation confirmee par destination
      </small>
    </strong>
  )}
  <div className="nc-progress-meta">
          <span>Traitement en cours</span>
          <span>{elapsed} s</span>
        </div>

        <p>{elapsed >= 45
          ? 'La confirmation prend plus de temps que prévu. Ne relancez pas cette demande.'
          : elapsed >= 15
          ? 'Nashra attend la confirmation du serveur. Merci de patienter.'
          : 'Enregistrement de votre demande en cours...'}</p>

        <small>Pour éviter les doublons, ne relancez pas cette opération.</small>
      </div>}

      {draft.pending&&!busy&&<p role="status">Cette demande a déjà été transmise. Consultez son suivi avant de poursuivre.</p>}
      <div className="nc-footer modal-actions"><button type="button" className="btn btn-secondary" disabled={busy} onClick={()=>draft.pending||draft.step===1?onClose():change({step:draft.step-1})}>{draft.pending||draft.step===1?'Fermer':'Retour'}</button>
      <button type="submit" className="btn btn-primary" disabled={busy||(!draft.pending&&(draft.step===1?!sourceOK:draft.step===2?!chosen.length:!!hint))}>{busy?'Traitement en cours...':draft.pending?'Retrouver ma campagne':draft.step<3?'Continuer':draft.original?'Appliquer les modifications':draft.mode==='start'?'Publier maintenant':'Programmer'}</button></div>
    </form></Modal>;
}
