/** Read scheduled Telegram messages; never initiate a publish. */
import { NextRequest, NextResponse } from 'next/server';
import bigInt from 'big-integer';
import { Api, context, getAccount, listDialogsRaw } from '@/lib/telegram-user/core';
import { withSchedulingClient } from '@/lib/automation/telegram-native';
import { findPublishedText } from '@/lib/automation/published-proof';
import { getServiceClient } from '@/lib/automation/worker';
import type { AppData } from '@/lib/store';
export const runtime='nodejs';
export const dynamic='force-dynamic';
export const maxDuration=60;
const headers={'Cache-Control':'no-store'};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const LIMIT=35, MAX_CHATS=8;
type Job={ id:string; campaign_id:string; destination_id:string; announcement_id:string; status:string; scheduled_at:string; telegram_scheduled_ids:unknown; telegram_message_id:number|null };
type Result={jobId:string;status:'scheduled'|'published'|'partial'|'missing'|'possible'|'unknown'|'error';detail:string;possibleMatches?:number};
type Body={action?:'check'|'mark_sent'|'mark_not_sent';campaignId?:string;jobId?:string;confirmed?:boolean};
const fail=(error:string,status=400)=>NextResponse.json({ok:false,error},{status,headers});
// Developer-only, metadata-only verification trace. No message content,
// user identifiers, chat IDs, Telegram sessions or exception messages.
function verificationTrace(stage:string, fields:Record<string,string|number|boolean>={}) {
  if (process.env.NODE_ENV === 'development') {
    console.info('[NASHRA_VERIFY]',JSON.stringify({stage,...fields}));
  }
}

function peerOf(c:AppData['campaigns'][number],destinationId:string){
  const peer=c.destinationHandles?.[destinationId];
  return typeof peer==='string' && /^-?\d{3,30}$/.test(peer) ? peer : null;
}
function idsOf(j:Job):number[]{
  const raw=Array.isArray(j.telegram_scheduled_ids)?j.telegram_scheduled_ids:[];
  const ids=raw.filter((id):id is number=>typeof id==='number'&&Number.isSafeInteger(id)&&id>0);
  if(ids.length)return ids;
  return typeof j.telegram_message_id==='number'&&Number.isSafeInteger(j.telegram_message_id)&&j.telegram_message_id>0?[j.telegram_message_id]:[];
}
export async function POST(req:NextRequest){
  try{
    const c=await context(req,true);
    const body=await req.json() as Body;
    if(!body.campaignId||!UUID.test(body.campaignId))return fail('Programmation invalide.');
    if(!['check','mark_sent','mark_not_sent'].includes(body.action??''))return fail('Action inconnue.');
    const {data:ws,error:wsError}=await c.supabase.from('workspaces').select('data').eq('user_id',c.userId).maybeSingle();
    if(wsError||!ws?.data)return fail('Espace Nashra inaccessible.',500);
    const workspace=ws.data as AppData;
    const campaign=workspace.campaigns?.find(x=>x.id===body.campaignId);
    if(!campaign)return fail('Programmation introuvable.',404);
    const service=getServiceClient();
    if ((campaign as typeof campaign & {startsImmediately?:boolean}).startsImmediately) {
      const relink=await service.from('delivery_queue').update({campaign_id:campaign.id})
        .eq('user_id',c.userId).eq('job_key','manual:'+campaign.id).eq('campaign_id','manual');
      if(relink.error) return fail('Le suivi reste temporairement indisponible.',503);
    }
    if(body.action!=='check'){
      if(body.confirmed!==true||!body.jobId||!UUID.test(body.jobId))return fail('Confirmez le message concerné.');
      const {data:job,error}=await service.from('delivery_queue').select('id,status,scheduled_at')
        .eq('user_id',c.userId).eq('campaign_id',campaign.id).eq('id',body.jobId).maybeSingle();
      if(error||!job)return fail('Message introuvable.',404);
      const cutoff=new Date(Date.now()-30*60_000).toISOString();
      if(!Number.isFinite(Date.parse(job.scheduled_at))||job.scheduled_at>=cutoff)
        return fail('Attendez 30 minutes après l’heure prévue pour éviter une confusion avec un envoi en cours.',409);
      if(!['needs_review','telegram_scheduled','processing'].includes(job.status))return fail('Statut déjà résolu ou non éligible.',409);
      const sent=body.action==='mark_sent';
      const status=sent?'sent':'cancelled';
      const note=sent?'Déclaré envoyé manuellement par l’utilisateur : non certifié par Telegram.':'Déclaré non envoyé manuellement : aucune nouvelle tentative.';
      const {data:saved,error:saveError}=await service.from('delivery_queue')
        .update({status,last_error:note,finished_at:new Date().toISOString(),updated_at:new Date().toISOString()})
        .eq('user_id',c.userId).eq('campaign_id',campaign.id).eq('id',job.id).eq('status',job.status)
        .lt('scheduled_at',cutoff).select('id').maybeSingle();
      if(saveError||!saved)return fail('Statut modifié entre-temps. Actualisez la page.',409);
      return NextResponse.json({ok:true,message:sent?'Déclaration « envoyé » enregistrée. Aucun envoi effectué.':'Déclaration « non envoyé » enregistrée. Aucun message renvoyé.'},{headers});
    }
    const {data:rows,error:jobsError}=await service.from('delivery_queue')
      .select('id,campaign_id,destination_id,announcement_id,status,scheduled_at,telegram_scheduled_ids,telegram_message_id')
      .eq('user_id',c.userId).eq('campaign_id',campaign.id)
      .in('status',['needs_review','processing','telegram_scheduled'])
      .order('scheduled_at',{ascending:false}).limit(501);
    if(jobsError||!rows)return fail('File inaccessible.',500);
    const priority=(job:Job)=>job.status==='needs_review'?0:job.status==='processing'?1:Date.parse(job.scheduled_at)<Date.now()?2:3;
    const jobs=(rows as Job[]).sort((a,b)=>priority(a)-priority(b)).filter(j=>j.status!=='processing'||Date.now()-Date.parse(j.scheduled_at)>15*60_000).slice(0,LIMIT);
    verificationTrace('JOBS_SELECTED',{
      total:rows.length,selected:jobs.length,
      review:jobs.filter(j=>j.status==='needs_review').length,
      pending:jobs.filter(j=>j.status==='telegram_scheduled').length,
      processing:jobs.filter(j=>j.status==='processing').length,
    });
    if(!jobs.length){
      verificationTrace('NO_ELIGIBLE_JOBS');
      return NextResponse.json({ok:true,results:[],checked:0,partial:false},{headers});
    }
    const account=await getAccount(c);
    if(!account?.session_ciphertext)return fail('Reconnectez votre compte personnel Telegram.',409);
    const peers=new Map<string,Job[]>(), results:Result[]=[];
    for(const job of jobs){
      const peer=peerOf(campaign,job.destination_id);
      if(!peer){verificationTrace('MISSING_CHAT_SNAPSHOT');results.push({jobId:job.id,status:'unknown',detail:'Groupe d’origine non enregistré : vérification manuelle nécessaire.'});continue;}
      const batch=peers.get(peer)??[]; batch.push(job);peers.set(peer,batch);
    }
    await withSchedulingClient(account.session_ciphertext,async client=>{
      // Load dialogs once rather than up to eight independent Telegram dialog scans.
      const dialogs = new Map((await listDialogsRaw(client)).map(d => [d.id, d.entity]));
      let seen=0;
      for(const [chatId,group] of peers){
        if(seen++>=MAX_CHATS){for(const j of group)results.push({jobId:j.id,status:'unknown',detail:'Limite de destinations atteinte. Vérification incomplète.'});continue;}
        try{
          const entity=dialogs.get(chatId);
          if(!entity){verificationTrace('CHAT_NOT_IN_DIALOGS',{jobs:group.length});for(const j of group)results.push({jobId:j.id,status:'unknown',detail:'Groupe d’origine introuvable dans les conversations Telegram.'});continue;}
          const peer=await client.getInputEntity(entity);
          // The scheduled queue can be inaccessible or truncated independently of
          // published history. That must not prevent a positive delivery check.
          let scheduled: Api.Message[] = [];
          let completeScheduled=false;
          try{
            const history=await client.invoke(new Api.messages.GetScheduledHistory({peer,hash:bigInt.zero}));
            if('messages' in history){
              scheduled=history.messages.filter((m):m is Api.Message=>m instanceof Api.Message);
              completeScheduled=!('count' in history&&history.count>history.messages.length);
            }
          }catch{ verificationTrace('SCHEDULED_HISTORY_QUERY_FAILED'); /* Published history may still provide positive evidence. */ }
          const messages=scheduled;
          const present=new Set(messages.map(m=>m.id));
          for(const job of group){
            // An expired Telegram schedule normally disappears after delivery. Check
            // outgoing chat history before asking the user to investigate manually.
            // Only an exact, unique TEXT match in the original chat/time is proof.
            const when=Date.parse(job.scheduled_at);
            if(Number.isFinite(when) && when < Date.now()-75_000 &&
              ['needs_review','telegram_scheduled'].includes(job.status)){
              const ad=workspace.announcements?.find(a=>a.id===job.announcement_id);
              const plainText=ad?.body?.trim() || '';
              if(process.env.NODE_ENV === 'development') console.info('[NASHRA_PROOF_ENTRY]', JSON.stringify({
                stage:'CHECK_CANDIDATE', status:job.status, ageSeconds:Math.round((Date.now()-when)/1000),
                announcementFound:Boolean(ad), hasText:Boolean(plainText),
                hasVideo:Boolean(ad?.videoUrl), hasImages:Boolean(ad?.imageUrls?.length),
              }));
              if(plainText && !ad?.videoUrl && !ad?.imageUrls?.length){
                try{
                  const publishedId=await findPublishedText(client,peer,plainText,job.scheduled_at,campaign.destinationTopics?.[job.destination_id]??undefined);
                  if(publishedId){
                    const {data:saved,error:writeError}=await service.from('delivery_queue').update({
                      status:'sent',telegram_message_id:publishedId,
                      last_error:'Publication confirmée dans l’historique Telegram.',
                      finished_at:new Date().toISOString(),updated_at:new Date().toISOString(),
                    }).eq('user_id',c.userId).eq('campaign_id',campaign.id).eq('id',job.id)
                      .eq('status',job.status).select('id').maybeSingle();
                    if(!writeError&&saved){
                      results.push({jobId:job.id,status:'published',detail:'Publication retrouvée automatiquement dans Telegram.'});
                      continue;
                    }
                    results.push({jobId:job.id,status:'unknown',detail:'Le suivi a changé pendant la vérification.'});
                    continue;
                  }
                }catch{
                  verificationTrace('PUBLISHED_PROOF_QUERY_FAILED');
                  if(process.env.NODE_ENV === 'development') console.info('[NASHRA_PROOF_ENTRY]', JSON.stringify({stage:'LOOKUP_FAILED'}));
                  /* Telegram history unavailable: no assumption of delivery. */
                }
              } else {
                verificationTrace('PROOF_SKIPPED_NOT_PLAIN_TEXT',{
                  announcementFound:Boolean(ad),hasText:Boolean(plainText),
                  hasVideo:Boolean(ad?.videoUrl),hasImages:Boolean(ad?.imageUrls?.length),
                });
              }
            } else {
              verificationTrace('PROOF_SKIPPED_JOB_NOT_ELIGIBLE',{
                status:job.status, plannedTimeValid:Number.isFinite(when),
                olderThan75Seconds:Number.isFinite(when)&&when<Date.now()-75_000,
              });
            }
            if(!completeScheduled){
              results.push({jobId:job.id,status:'unknown',detail:'Liste programmée incomplète ; aucune relance automatique.'});
              continue;
            }
            const ids=idsOf(job);
            if(ids.length){
              const found=ids.filter(id=>present.has(id)).length;
              if(found===ids.length){
                results.push({jobId:job.id,status:'scheduled',detail:'Toujours dans les messages programmés de Telegram.'});
                if(job.status==='needs_review'&&Array.isArray(job.telegram_scheduled_ids)&&job.telegram_scheduled_ids.length>0&&ids.length===job.telegram_scheduled_ids.length&&Date.parse(job.scheduled_at)>Date.now()+3*60_000){
                  // Only positive Telegram evidence can restore a FUTURE scheduling state.
                  const saved = await service.from('delivery_queue').update({status:'telegram_scheduled',last_error:null,updated_at:new Date().toISOString()})
                    .eq('user_id',c.userId).eq('campaign_id',campaign.id).eq('id',job.id).eq('status','needs_review')
                    .gt('scheduled_at',new Date(Date.now()+3*60_000).toISOString()).select('id').maybeSingle();
                  if(saved.error || !saved.data) results[results.length-1]={jobId:job.id,status:'unknown',detail:'Le suivi a changé pendant la vérification.'};
                }
              }else if(found){results.push({jobId:job.id,status:'partial',detail:`Seulement ${found} identifiant(s) sur ${ids.length} présents : ne relancez pas.`});}
              else{results.push({jobId:job.id,status:'missing',detail:'Absent de la file programmée : ceci ne prouve ni un envoi ni une annulation.'});}
            }else{
              const date=Date.parse(job.scheduled_at);
              const matches=messages.filter(m=>Math.abs(m.date*1000-date)<=120_000).length;
              results.push({jobId:job.id,status:matches?'possible':'unknown',possibleMatches:matches,
                detail:matches?`${matches} candidat(s) proche(s) de l’heure prévue, sans preuve qu’il s’agit du bon message.`:'Identifiant Telegram manquant : correspondance automatique impossible.'});
            }
          }
        }catch{verificationTrace('CHAT_QUERY_FAILED',{jobs:group.length});for(const j of group)results.push({jobId:j.id,status:'error',detail:'Impossible de consulter cette destination sur Telegram pour le moment.'});}
      }
    });
    verificationTrace('CHECK_FINISHED',{
      checked:results.length,published:results.filter(r=>r.status==='published').length,
      stillScheduled:results.filter(r=>r.status==='scheduled').length,
      unknown:results.filter(r=>['unknown','missing','possible','partial'].includes(r.status)).length,
      errors:results.filter(r=>r.status==='error').length,
    });
    return NextResponse.json({ok:true,results,checked:results.length,partial:rows.length>jobs.length},{headers});
  }catch{verificationTrace('VERIFICATION_REQUEST_FAILED');return fail('Vérification temporairement indisponible. Contrôlez la connexion Telegram.',503);}
}
