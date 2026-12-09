/** Telegram-native scheduled messages. Telegram, not Nashra's cron, performs delivery. */
import bigInt from 'big-integer';
import { Api, decrypt, makeClient, resolveDialog } from '@/lib/telegram-user/core';
import type { TelegramClient } from 'teleproto';
import { DeliveryBlocked, type NativeWorkItem } from './worker';
import { resolveTopic, topicReply, TopicError } from '@/lib/telegram-user/topics';
import { verifyAlbumResponse } from './album-confirmation';

function validateSchedule(at: string): number {
  const millis = Date.parse(at);
  if (!Number.isFinite(millis) || millis <= Date.now() + 180_000 || millis > Date.now() + 90 * 86400_000)
    throw new DeliveryBlocked('Choisissez une date entre 3 minutes et 90 jours dans le futur.');
  return Math.floor(millis / 1000);
}
function validIds(input: unknown): number[] {
  const items = Array.isArray(input) ? input : [input];
  const ids = items.map(x => Number((x as { id?: number } | null)?.id));
  if (!ids.length || ids.some(id => !Number.isSafeInteger(id) || id < 1))
    throw new Error('Telegram n’a pas confirmé les identifiants des messages programmés.');
  return ids;
}
async function access(client: TelegramClient, chatId: string) {
  const target = await resolveDialog(client, chatId);
  if (!target.isGroup && !target.isChannel) throw new DeliveryBlocked('Seuls les groupes ou canaux sont acceptés.');
  const entity = target.entity;
  if (entity instanceof Api.Channel && entity.broadcast && !entity.creator && !entity.adminRights?.postMessages)
    throw new DeliveryBlocked('Vous ne pouvez pas publier dans ce canal.');
  // A cached bannedRights flag is not a reliable substitute for Telegram's
  // authoritative permission check when scheduling the message.
  return entity;
}

/** Read-only recovery when Telegram accepted a TEXT schedule but the response
 * was lost or did not contain a usable ID. Never sends a second message.
 */
async function recoverScheduledTextId(client: TelegramClient, entity: Parameters<TelegramClient['getInputEntity']>[0],
  body: string, schedule: number, topicId?: number): Promise<number | null> {
  try {
    const peer=await client.getInputEntity(entity);
    const response=await client.invoke(new Api.messages.GetScheduledHistory({peer,hash:bigInt.zero}));
    if(!('messages' in response) || ('count' in response && response.count>response.messages.length))return null;
    const matches=response.messages.filter((m):m is Api.Message=>m instanceof Api.Message &&
      m.out===true && m.message===body && Math.abs(m.date-schedule)<=5 &&
      (topicId===undefined || (m.replyTo instanceof Api.MessageReplyHeader &&
        (m.replyTo.replyToTopId===topicId||m.replyTo.replyToMsgId===topicId))));
    return matches.length===1?matches[0].id:null;
  }catch{return null;}
}

/** Reuse one MTProto connection across multiple groups in a recurring batch. */
export async function scheduleOnConnectedTelegram(client: TelegramClient, work: NativeWorkItem, when: string, album?: Buffer[]): Promise<number[]> {
  const schedule = validateSchedule(when);
  const entity = await access(client, work.destinationChatId);
  let topicId: number | undefined;
  try { topicId = await resolveTopic(client, work.destinationChatId, work.topicId); }
  catch (error) { if (error instanceof TopicError) throw new DeliveryBlocked(error.message); throw error; }
  const replyTo = topicReply(topicId);
  if (work.kind === 'text') {
    try {
      return validIds(await client.sendMessage(entity, { message: work.body, schedule, replyTo, parseMode: false }));
    } catch(error) {
      // Only a missing response/ID is ambiguous. Telegram's permission or rate
      // errors are not silently turned into successful sends.
      const message=error instanceof Error?error.message:String(error);
      if(!/identifiants des messages programmés|TIMEOUT|ETIMEDOUT|ECONNRESET|ECONNABORTED|RPC_CALL_FAIL/i.test(message))throw error;
      const recovered=await recoverScheduledTextId(client,entity,work.body,schedule,topicId);
      if(recovered!==null)return [recovered];
      throw error;
    }
  }
  if (work.kind === 'video') {
    if (!album || album.length !== 1) throw new DeliveryBlocked('Vidéo absente.');
    const sent = await client.sendFile(entity, { file: album[0], caption: work.body, formattingEntities: [], parseMode: false, forceDocument: false, scheduleDate: schedule, replyTo });
    return verifyAlbumResponse(sent, 1, work.body);
  }
  if (work.kind === 'album') {
    if (!album || album.length !== work.photos.length || !album.length) throw new DeliveryBlocked('Album incomplet.');

    const sent = await client.sendFile(entity, { file: album.length === 1 ? album[0] : album,
      caption: work.body, formattingEntities: [], parseMode: false,
      forceDocument: false, scheduleDate: schedule, replyTo });
    return verifyAlbumResponse(sent, album.length, work.body);
  }
  const from = await resolveDialog(client, work.sourceChatId);
  const messages = await client.getMessages(from.entity, { ids: [work.sourceMessageId] });
  const source = messages[0];
  if (!source) throw new DeliveryBlocked('Message d’origine introuvable.');
  if (work.method === 'forward') {
    return validIds(await client.forwardMessages(entity, { messages: [source.id], fromPeer: from.entity, schedule, ...(topicId !== undefined ? { topMsgId: topicId } : {}) }));
  }
  return validIds(await client.sendMessage(entity, { message: source, schedule, replyTo }));
}

export async function withSchedulingClient<T>(sessionEncrypted: string, fn: (client: TelegramClient) => Promise<T>): Promise<T> {
  const client = makeClient(decrypt(sessionEncrypted));
  try {
    await measureNashra("Telegram connexion", () => client.connect());
    if (!(await measureNashra("Telegram authentification", () => client.checkAuthorization()))) throw new DeliveryBlocked('Session Telegram expirée : reconnectez le compte.');
    return await fn(client);
  } finally {
    // This client is created for a single operation and is never reused.
    // destroy() releases all senders/handlers, unlike disconnect() which
    // deliberately keeps some resources for later reconnection.
    await measureNashra("Telegram deconnexion", () => client.destroy());
  }
}

export async function scheduleWithTelegram(sessionEncrypted: string, work: NativeWorkItem, when: string, album?: Buffer[]): Promise<number[]> {
  return withSchedulingClient(sessionEncrypted, client => scheduleOnConnectedTelegram(client, work, when, album));
}

export async function cancelTelegramSchedule(sessionEncrypted: string, chatId: string, ids: number[]) {
  if (!ids.length || ids.some(id => !Number.isSafeInteger(id) || id < 1))
    throw new DeliveryBlocked('Identifiants de programmation Telegram absents.');
  const client = makeClient(decrypt(sessionEncrypted));
  try {
    await measureNashra("Telegram connexion", () => client.connect());
    if (!(await measureNashra("Telegram authentification", () => client.checkAuthorization()))) throw new DeliveryBlocked('Session Telegram expirée.');
    const target = await access(client, chatId);
    await client.deleteScheduledMessages(target, ids);
    const remaining = await client.invoke(new Api.messages.GetScheduledHistory({peer:target,hash:bigInt.zero}));
    if (!('messages' in remaining) || ('count' in remaining && remaining.count>remaining.messages.length) || remaining.messages.some(message => message instanceof Api.Message && ids.includes(message.id)))
      throw new Error('Telegram n’a pas confirmé le retrait du message.');
  } finally {
    // This client is created for a single operation and is never reused.
    // destroy() releases all senders/handlers, unlike disconnect() which
    // deliberately keeps some resources for later reconnection.
    await measureNashra("Telegram deconnexion", () => client.destroy());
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
