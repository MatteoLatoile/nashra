import {NextRequest, NextResponse} from 'next/server';
import {context,withClient,listDialogsRaw,Api} from '@/lib/telegram-user/core';
import type {AppData, Announcement} from '@/lib/store';

export const dynamic = 'force-dynamic';
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json = (body: unknown, status = 200) => NextResponse.json(body,{status,headers:{'Cache-Control':'no-store'}});
export async function GET(req: NextRequest) {
  try {
    const {supabase,userId} = await context(req);
    if (req.nextUrl.searchParams.get('workspace') === '1') {
      const {data,error} = await supabase.from('workspaces').select('data').eq('user_id',userId).single();
      return error ? json({error:'Espace inaccessible.'},503) : json({workspace:data.data,owner:userId});
    }
    const progressId = req.nextUrl.searchParams.get('progress');

    if (progressId !== null) {
      if (!uuid.test(progressId)) {
        return json({error:'Identifiant invalide.'},400);
      }

      const {data,error} = await supabase
        .from('delivery_queue')
        .select('destination_id,status,scheduled_at')
        .eq('user_id',userId)
        .eq('campaign_id',progressId)
        .order('scheduled_at',{ascending:true})
        .limit(100);

      if (error || !data) {
        return json({error:'Suivi indisponible.'},503);
      }

      const confirmed = [...new Set(
        data.filter(j =>
          ['telegram_scheduled','sent'].includes(j.status)
        ).map(j => j.destination_id)
      )];

      return json({
        owner:userId,
        campaignId:progressId,
        confirmed,
        processing:data.filter(j=>j.status==='processing').length,
        uncertain:data.filter(j=>j.status==='needs_review').length,
        blocked:data.filter(j=>j.status==='blocked').length
      });
    }

    const after = req.nextUrl.searchParams.get('after');
    if (after && !uuid.test(after)) return json({error:'Page invalide.'},400);
    let query = supabase.from('delivery_queue')
      .select('id,campaign_id,job_key,destination_id,scheduled_at,status,last_error,attempted_at,telegram_message_id,telegram_scheduled_ids')
      .eq('user_id',userId).order('id').limit(401);
    if (after) query = query.gt('id',after);
    const {data,error} = await query;
    if (error || !data) return json({error:'Le suivi est temporairement indisponible.'},503);
    const jobs = data.slice(0,400).map(({job_key,...job}) => ({
      ...job,campaign_id:job.campaign_id === 'manual' && job_key?.startsWith('manual:') ? job_key.slice(7) : job.campaign_id
    }));
    return json({owner:userId,jobs,next:data.length>400 ? jobs[399].id : null});
  } catch {return json({error:'Reconnectez-vous à Nashra.'},401);}
}

export async function POST(req:NextRequest) {
  try {
    const {supabase,userId} = await context(req,true);
    const body = await req.json();
    if(body.action==='rename'){
      if(typeof body.id!=='string'||typeof body.name!=='string'||!body.name.trim()||body.name.length>90)return json({error:'Nom invalide.'},400);
      const row=await supabase.from('workspaces').select('data,updated_at').eq('user_id',userId).single();
      if(row.error||!row.data)return json({error:'Espace inaccessible.'},503);
      const workspace=row.data.data as AppData;
      const current=workspace.campaigns.find(c=>c.id===body.id);
      if(!current||current.name!==body.previousName)return json({error:'La campagne a changé.'},409);
      const next={...workspace,campaigns:workspace.campaigns.map(c=>c.id===current.id?{...c,name:body.name.trim()}:c)};
      const saved=await supabase.from('workspaces').update({data:next}).eq('user_id',userId).eq('updated_at',row.data.updated_at).select('user_id').maybeSingle();
      return saved.error||!saved.data?json({error:'Votre espace a changé.'},409):json({workspace:next});
    }
    if(body.action==='authorize_destination'){
      if(body.confirmed!==true || typeof body.handle!=='string' || !/^-?\d{3,30}$/.test(body.handle))return json({error:'Choisissez un groupe autorisé.'},400);
      const dialogs=await withClient({supabase,userId},client=>listDialogsRaw(client));
      const target=dialogs.find(d=>d.id===body.handle && (d.group||d.channel));
      if(!target)return json({error:'Cette conversation est inaccessible.'},409);
      if(target.entity instanceof Api.Channel && target.entity.broadcast && !target.entity.creator && !target.entity.adminRights?.postMessages)
        return json({error:'Votre compte ne peut pas publier dans ce canal.'},409);
      const row=await supabase.from('workspaces').select('data,updated_at').eq('user_id',userId).single();
      if(row.error||!row.data)return json({error:'Espace inaccessible.'},503);
      const workspace=row.data.data as AppData;
      const old=workspace.destinations.find(d=>d.handle===target.id && !d.topicId);
      if(old?.authorized)return json({workspace,id:old.id});
      const destination={id:old?.id||crypto.randomUUID(),name:target.title,handle:target.id,category:target.channel?'Canal':'Groupe',authorized:true,createdAt:old?.createdAt||new Date().toISOString()};
      const destinations=old?workspace.destinations.map(d=>d.id===old.id?{...d,authorized:true}:d):[destination,...workspace.destinations];
      const next={...workspace,destinations};
      const saved=await supabase.from('workspaces').update({data:next}).eq('user_id',userId).eq('updated_at',row.data.updated_at).select('user_id').maybeSingle();
      if(saved.error?.message?.includes('QUOTA'))return json({error:'La limite de destinations de votre forfait est atteinte.'},409);
      if(saved.error||!saved.data)return json({error:'Destination non enregistrée. Actualisez puis réessayez.'},409);
      return json({workspace:next,id:destination.id});
    }
    if (!uuid.test(body.id) || typeof body.text !== 'string') return json({error:'Brouillon invalide.'},400);
    const text = body.text.trim();
    if (!text || text.length>4096) return json({error:'Écrivez entre 1 et 4 096 caractères.'},400);
    const {data:row,error} = await supabase.from('workspaces').select('data,updated_at').eq('user_id',userId).single();
    if (error || !row) return json({error:'Espace inaccessible.'},503);
    const workspace = row.data as AppData;
    const existing = workspace.announcements.find(ad=>ad.id===body.id);
    if (existing) return existing.body===text ? json({workspace}) : json({error:'Cette annonce a changé. Ouvrez-la dans vos annonces.'},409);
    const ad:Announcement = {id:body.id,body:text,title:text.split('\n')[0].slice(0,80),category:'Campagnes',sourceUrl:'',createdAt:new Date().toISOString()};
    const next = {...workspace,announcements:[ad,...workspace.announcements]};
    const saved = await supabase.from('workspaces').update({data:next}).eq('user_id',userId).eq('updated_at',row.updated_at).select('user_id').maybeSingle();
    return saved.error || !saved.data ? json({error:'Votre espace a changé. Réessayez pour enregistrer le texte.'},409) : json({workspace:next});
  } catch {return json({error:'Impossible d’enregistrer l’annonce.'},400);}
}
