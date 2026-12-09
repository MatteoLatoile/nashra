/** Native Telegram schedule: messages are delivered by Telegram even with PC off. */
import { NextRequest, NextResponse } from 'next/server';
import { POST as publishOne } from '@/app/api/telegram/user/publish-announcement/route';
import { context, getAccount } from '@/lib/telegram-user/core';
import { buildAnnouncementDelivery, getServiceClient, loadAlbum, loadVideo, safeReason, DeliveryBlocked } from '@/lib/automation/worker';
import { withSchedulingClient, scheduleOnConnectedTelegram, cancelTelegramSchedule } from '@/lib/automation/telegram-native';
import type { Campaign, AppData } from '@/lib/store';
import { reserveSendWithOrigin, finalizeSend } from '@/lib/billing/quotas-server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const headers = { 'Cache-Control': 'no-store' };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type Raw = { action?: 'schedule' | 'start' | 'cancel'; confirmed?: boolean; campaign?: Partial<Campaign>; campaignId?: string };
const errorResponse = (error: string, status = 400) => NextResponse.json({ error }, { status, headers });

async function cancel(c: Awaited<ReturnType<typeof context>>, campaignId: string) {
  const service = getServiceClient();
  const { data: workspace, error: wsError } = await c.supabase.from('workspaces').select('data,updated_at').eq('user_id', c.userId).maybeSingle();
  if (wsError || !workspace?.data) throw new DeliveryBlocked('Espace utilisateur introuvable.');
  const previous = workspace.data as AppData;
  const campaign = previous.campaigns?.find(x => x.id === campaignId && x.nativeTelegram === true);
  if (campaign?.recurrence?.mode === 'interval') throw new DeliveryBlocked('Utilisez les actions de la campagne récurrente.');
  if (!campaign) throw new DeliveryBlocked('Programmation Telegram introuvable.');
  if ((campaign as Campaign & {startsImmediately?: boolean}).startsImmediately &&
      Date.now() - Date.parse(campaign.createdAt) < 2 * 60_000)
    throw new DeliveryBlocked('Le démarrage est en cours. Réessayez dans deux minutes.');
  if ((campaign as Campaign & {startsImmediately?:boolean}).startsImmediately) {
    const first = await service.from('delivery_queue').select('status').eq('user_id',c.userId)
      .eq('job_key','manual:'+campaign.id).maybeSingle();
    if(first.error || first.data && ['processing','needs_review'].includes(first.data.status))
      throw new DeliveryBlocked('Le premier envoi reste à vérifier avant la suppression.');
  }
  const { data: jobs, error: listError } = await service.from('delivery_queue')
    .select('id,destination_id,scheduled_at,status,telegram_scheduled_ids')
    .eq('user_id', c.userId).eq('campaign_id', campaignId).limit(20);
  if (listError) throw new DeliveryBlocked('File inaccessible : migration 013 requise.');
  if ((jobs ?? []).some(x => ['processing','needs_review'].includes(x.status)))
    throw new DeliveryBlocked('Certaines programmations ont un résultat incertain. Vérifiez directement dans Telegram avant toute suppression.');
  const active = (jobs ?? []).filter(x => x.status === 'telegram_scheduled');
  if (active.some(x => Date.parse(x.scheduled_at) <= Date.now() + 5_000))
    throw new DeliveryBlocked('Le créneau est déjà passé ou trop proche : vérifiez Telegram avant d’annuler.');
  const account = await getAccount(c);
  if (!account?.session_ciphertext) throw new DeliveryBlocked('Reconnectez votre compte Telegram pour annuler.');
  let errors = 0;
  for (const job of active) {
    const originalChatId = campaign.destinationHandles?.[job.destination_id];
    try {
      if (!originalChatId || !/^-?\d{3,30}$/.test(originalChatId))
        throw new DeliveryBlocked('Groupe d’origine inconnu : annulation manuelle dans Telegram nécessaire.');
      await cancelTelegramSchedule(account.session_ciphertext, originalChatId, job.telegram_scheduled_ids as number[] || []);
      if (Date.parse(job.scheduled_at)<=Date.now()+5_000) throw new Error('Annulation trop proche du départ.');
      // A conditional UPDATE can match zero rows without returning a SQL error.
      // Never confirm cancellation (or release its reservation) unless the job
      // actually transitioned from telegram_scheduled to cancelled.
      const { data: cancelledJob, error } = await service.from('delivery_queue')
        .update({ status: 'cancelled', finished_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('id', job.id).eq('user_id', c.userId).eq('status', 'telegram_scheduled')
        .select('id').maybeSingle();
      if (error || !cancelledJob) throw new DeliveryBlocked('Annulation non confirmée dans Nashra : vérifiez Telegram.');
      const { data: booking } = await service.from('nashra_send_reservations').select('id,status')
        .eq('user_id',c.userId).eq('idempotency_key',`native:${campaignId}:${job.destination_id}`).maybeSingle();
      if (booking && booking.status === 'reserved') await finalizeSend(c.userId, booking.id, 'released');
    } catch { errors++; }
  }
  if (errors) return errorResponse(`${errors} annulation(s) non confirmée(s). Vérifiez les messages programmés directement dans Telegram.`, 409);
  const next: AppData = { ...previous, campaigns: previous.campaigns.filter(x => x.id !== campaignId) };
  const {data:removed,error:saveError} = await c.supabase.from('workspaces').update({data:next})
    .eq('user_id', c.userId).eq('updated_at',workspace.updated_at).select('user_id').maybeSingle();
  if (saveError || !removed) return errorResponse('Telegram a annulé les messages, mais le calendrier Nashra ne s’est pas actualisé. Rechargez la page.', 500);
  return NextResponse.json({ ok: true, workspace: next, cancelled: active.length }, { headers });
}

export async function POST(req: NextRequest) {
  try {
    const c = await measureNashra("Supabase authentification", () => context(req, true));
    const body = await req.json() as Raw;
    if (body.confirmed !== true) return errorResponse('Confirmez explicitement cette action.');
    if (body.action === 'cancel') {
      if (!body.campaignId || !UUID.test(body.campaignId)) return errorResponse('Programmation invalide.');
      return await cancel(c, body.campaignId);
    }
    const immediate = body.action === 'start';
    if ((!immediate && body.action !== 'schedule') || !body.campaign) return errorResponse('Action de programmation invalide.');
    if (process.env.NASHRA_DISABLE_ALL_SENDS === '1') return errorResponse('Publications suspendues par la configuration du serveur.', 503);
    const raw = body.campaign;
    if (!raw.id || !UUID.test(raw.id) || !raw.name || raw.name.trim().length < 1 || raw.name.length > 90)
      return errorResponse('Nom ou identifiant invalide.');
    const ads = [...new Set(raw.announcementIds ?? [])];
    const dests = [...new Set(raw.destinationIds ?? [])];
    const slots = [...new Set(raw.scheduledDates ?? [])];
    if (ads.length !== 1 || !dests.length || dests.length > 5 || slots.length !== 1 || raw.method !== 'repost')
      return errorResponse('Choisissez une annonce, une date et jusqu’à 5 groupes autorisés.');
    const when = immediate ? new Date().toISOString() : slots[0];
    const epoch = Date.parse(when);
    if (!Number.isFinite(epoch) || new Date(epoch).toISOString() !== when || (!immediate && epoch <= Date.now() + 180_000) || epoch > Date.now() + 90 * 86400_000)
      return errorResponse('Choisissez une date entre 3 minutes et 90 jours dans le futur.');
    const [{ data: record, error: readError }, account] = await Promise.all([
      measureNashra('Supabase workspace', () =>
        c.supabase.from('workspaces')
          .select('data,updated_at')
          .eq('user_id', c.userId).maybeSingle()),
      measureNashra('Supabase compte Telegram', () => getAccount(c))
    ]);
    if (readError || !record?.data) throw new DeliveryBlocked('Espace Nashra inaccessible.');
    const previous = record.data as AppData;
    if (previous.campaigns.some(x => x.id === raw.id)) return errorResponse('Programmation déjà enregistrée.', 409);
    const ad = previous.announcements.find(x => x.id === ads[0]);
    const targetDestinations = dests.map(id => previous.destinations.find(x => x.id === id));
    if (!ad || targetDestinations.some(x => !x?.authorized || !x.handle || !/^-?\d{3,30}$/.test(x.handle)))
      return errorResponse('Annonce introuvable ou groupe non autorisé.');
    const targets = targetDestinations.filter((x): x is NonNullable<typeof x> => Boolean(x));
    const allTasks = targets.map(target => ({ target, work: buildAnnouncementDelivery(ad, target.handle, 'repost', c.userId, target.topicId) }));
    if (!account?.session_ciphertext) return errorResponse('Connectez votre compte Telegram personnel.');
    const service = getServiceClient();
    const firstTask = allTasks[0];
    const album = firstTask.work.kind === 'album' ? await loadAlbum(service, firstTask.work.photos) : firstTask.work.kind === 'video' ? [await loadVideo(service, firstTask.work.video)] : undefined;
    const campaign: Campaign & { startsImmediately?: true } = {
      ...(immediate ? { startsImmediately: true as const } : {}),
      id: raw.id, name: raw.name.trim(), announcementId: ads[0], announcementIds: ads,
      destinationIds: dests, destinationTopics: Object.fromEntries(targets.map(t => [t.id, t.topicId ?? null])),
      destinationHandles: Object.fromEntries(targets.map(t => [t.id, t.handle])),
      method: 'repost', scheduledAt: when, scheduledDates: [when],
      status: 'scheduled', nativeTelegram: true, createdAt: new Date().toISOString(),
    };
    const next: AppData = { ...previous, campaigns: [campaign, ...previous.campaigns] };
    const saveCampaign = () => c.supabase.from('workspaces').update({ data: next })
      .eq('user_id', c.userId).eq('updated_at', record.updated_at).select('user_id').maybeSingle();
    if (immediate) {
      // Persist ownership and the stable request ID before the first external side effect.
      const saved = await saveCampaign();
      if (saved.error || !saved.data) return errorResponse('Votre espace a changé. Actualisez les campagnes.',409);
      const first = await publishOne(new NextRequest(req.url, {
        method:'POST', headers:req.headers,
        body:JSON.stringify({announcementId:ad.id,destinationId:firstTask.target.id,requestId:campaign.id,confirmed:true}),
      }));
      const receipt = await first.json();
      // A lost response never causes a second manual claim. The overview also
      // recognises the original manual job key if the association write fails.
      await service.from('delivery_queue').update({campaign_id:campaign.id})
        .eq('user_id',c.userId).eq('campaign_id','manual').eq('job_key', 'manual:' + campaign.id);
      if (!first.ok || !receipt.ok) return NextResponse.json({ok:true,workspace:next,partial:true,
        warning:receipt.error || 'Le premier envoi reste à vérifier. La suite est arrêtée.'},{headers});
      if (allTasks.length === 1) return NextResponse.json({ok:true,workspace:next,sent:1},{headers});
    }
    const tasks = immediate ? allTasks.slice(1) : allTasks;
    const firstFuture = Date.now() + 5 * 60_000;
    const slotsByTarget = new Map(tasks.map((task, index) => [task.target.id,
      immediate ? new Date(firstFuture + index * 90_000).toISOString() : when]));
    const bookings = new Map<string,{id:string;created:boolean}>();
    try {
      for (const task of tasks) {
        const booked = await measureNashra('Supabase quota', () => reserveSendWithOrigin({ userId: c.userId,
          key: `native:${campaign.id}:${task.target.id}`, announcementId: ad.id,
          destinationId: task.target.id, scheduledAt: slotsByTarget.get(task.target.id)! }));
        bookings.set(task.target.id, booked);
      }
    } catch (err) {
      for (const booking of bookings.values()) if (booking.created) await finalizeSend(c.userId, booking.id, 'released');
      throw err;
    }
    if ([...bookings.values()].some(x => !x.created)) {
      for (const b of bookings.values()) if (b.created) await finalizeSend(c.userId,b.id,'released');
      return errorResponse('Programmation déjà réservée. Vérifiez Telegram et l’historique avant de réessayer.',409);
    }
    const jobPayload = tasks.map(({target}) => ({ user_id: c.userId, job_key: `tg-native:${campaign.id}:${target.id}`,
      campaign_id: campaign.id, announcement_id: ad.id, destination_id: target.id,
      scheduled_at: slotsByTarget.get(target.id)!, method: 'repost', status: 'processing', attempted_at: new Date().toISOString() }));
    const { data: reserved, error: reserveError } = await measureNashra(
      'Supabase reservation jobs', () => service.from('delivery_queue')
        .insert(jobPayload).select('id,destination_id'));
    if (reserveError || !reserved || reserved.length !== tasks.length) {
      for (const booking of bookings.values()) if (booking.created) await finalizeSend(c.userId, booking.id, 'released');
      if (reserveError && /23505|duplicate|unique/i.test(reserveError.message))
        return errorResponse('Programmation déjà demandée. Consultez le calendrier et l’historique.', 409);
      return errorResponse('Réservation impossible. Exécutez supabase/013_telegram_native.sql, puis réessayez.', 500);
    }
    const saved = immediate ? {data:true,error:null} : await measureNashra('Supabase sauvegarde campagne', saveCampaign);
    if (saved.error || !saved.data) {
      await service.from('delivery_queue').update({ status: 'cancelled', updated_at: new Date().toISOString() })
        .eq('user_id', c.userId).eq('campaign_id', campaign.id).eq('status','processing');
      for (const booking of bookings.values()) if (booking.created) await finalizeSend(c.userId, booking.id, 'released');
      return errorResponse('Impossible de sauvegarder le calendrier : aucun envoi demandé à Telegram.', 500);
    }
    let scheduled = 0;
    const attempted = new Set<string>();
    const errors: string[] = [];
    try {
      await withSchedulingClient(account.session_ciphertext, async client => {
    for (const task of tasks) {
      const row = reserved.find(j => j.destination_id === task.target.id);
      if (!row) continue;
      try {
        // A request can have reached Telegram even if the API subsequently errors.
        attempted.add(task.target.id);
        const when = slotsByTarget.get(task.target.id)!;
        const ids = await measureNashra("Telegram programmation", () => scheduleOnConnectedTelegram(client, task.work, when, album));
        // Telegram may have accepted the schedule even when the database write
        // loses a race. Require a returned row before confirming success.
        const { data: confirmedJob, error } = await service.from('delivery_queue').update({ status: 'telegram_scheduled',
          telegram_scheduled_ids: ids, telegram_message_id: ids[0], last_error: null,
          updated_at: new Date().toISOString() }).eq('id', row.id).eq('user_id', c.userId).eq('status','processing')
          .select('id').maybeSingle();
        // A zero-row update is an uncertain Telegram outcome, NOT a safe block:
        // it must not release the reservation or cause automatic retry.
        if (error || !confirmedJob) throw new Error('Telegram scheduled: database confirmation missing');
        scheduled++;
      } catch (err) {
        const reason = safeReason(err);
        const status = err instanceof DeliveryBlocked ? 'blocked' : 'needs_review';
        await service.from('delivery_queue').update({ status, last_error: reason,
          finished_at: new Date().toISOString(), updated_at: new Date().toISOString() })
          .eq('id', row.id).eq('user_id', c.userId).eq('status','processing');
        await finalizeSend(c.userId, bookings.get(task.target.id)!.id, status === 'blocked' ? 'released' : 'uncertain');
        errors.push(task.target.name + ': ' + reason);
        // Avoid a burst or accidental partial album when one destination fails.
        break;
      }
    }
      });
    } catch (err) {
      errors.push(safeReason(err));
    }

    if (scheduled !== tasks.length) {
      // Unattempted destinations never touched Telegram: release only these.
      for (const task of tasks) {
        if (!attempted.has(task.target.id) && bookings.get(task.target.id)?.created)
          await finalizeSend(c.userId, bookings.get(task.target.id)!.id, 'released');
      }
      const untouched = tasks.filter(task => !attempted.has(task.target.id)).map(task => task.target.id);
      if (untouched.length) await service.from('delivery_queue').update({ status: 'blocked', last_error: 'Non envoyé : programmation interrompue après une erreur.',
        finished_at: new Date().toISOString(), updated_at: new Date().toISOString() })
        .eq('user_id', c.userId).eq('campaign_id', campaign.id).in('destination_id',untouched).eq('status','processing');
    }
    return NextResponse.json({ ok: scheduled > 0, workspace: next, scheduled, sent: immediate ? 1 : 0,
      automationEnabled: true, partial: scheduled !== tasks.length,
      error: errors.join(' ') || (scheduled ? '' : 'Aucune programmation confirmée par Telegram.') },
      { status: scheduled > 0 ? 200 : 409, headers });
  } catch (err) {
    const message = err instanceof DeliveryBlocked ? err.message : 'Programmation indisponible : vérifiez le diagnostic Nashra.';
    return errorResponse(message, err instanceof DeliveryBlocked ? 400 : 500);
  }
}


async function measureNashra<T>(
  label: string,
  run: () => PromiseLike<T>
): Promise<T> {
  const start = performance.now();
  try {
    return await run();
  } finally {
    if (process.env.NODE_ENV === 'development') {
      console.log(
        '[NASHRA PERF] ' + label + ': ' +
        Math.round(performance.now() - start) + ' ms'
      );
    }
  }
}
