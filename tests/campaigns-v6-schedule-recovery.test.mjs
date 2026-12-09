import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url);
function load(file,bindings){
  const src=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const {outputText}=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}});
  const m={exports:{}};new Function('module','exports','require',outputText)(m,m.exports,key=>Object.hasOwn(bindings,key)?bindings[key]:require(key));return m.exports;
}
class Message{constructor(m){Object.assign(this,m)}}
class Channel{}
class MessageReplyHeader{}
class GetScheduledHistory{constructor(input){Object.assign(this,input)}}
const bindings={
  'big-integer':{zero:0},
  '@/lib/telegram-user/core':{Api:{Message,Channel,MessageReplyHeader,messages:{GetScheduledHistory}},resolveDialog:async()=>({isGroup:true,isChannel:false,entity:{id:'g'}})},
  './worker':{DeliveryBlocked:class extends Error{}},
  '@/lib/telegram-user/topics':{resolveTopic:async()=>undefined,topicReply:()=>undefined,TopicError:class extends Error{}},
  './album-confirmation':{verifyAlbumResponse:()=>[]},
};
const {scheduleOnConnectedTelegram}=load('src/lib/automation/telegram-native.ts',bindings);
const body='Une annonce de campagne pour confirmer Telegram';
const date=new Date(Date.now()+10*60_000).toISOString();
const sec=Math.floor(Date.parse(date)/1000);
const work={kind:'text',body,destinationChatId:'-100000001',method:'repost'};
function client(response,scheduled=[]){
  const state={sends:0,checks:0};
  const api={sendMessage:async()=>{state.sends++;if(response instanceof Error)throw response;return response;},
    getInputEntity:async()=>({id:1}),invoke:async req=>{assert(req instanceof GetScheduledHistory);state.checks++;return {messages:scheduled};}};
  return {api,state};
}
test('V6: ID renvoyé par Telegram = aucun contrôle supplémentaire',async()=>{
  const {api,state}=client({id:457});
  assert.deepEqual(await scheduleOnConnectedTelegram(api,work,date),[457]);
  assert.equal(state.sends,1);assert.equal(state.checks,0);
});
test('V6: réponse sans ID, lecture d’une programmation unique sans second envoi',async()=>{
  const {api,state}=client({},[new Message({id:458,date:sec,out:true,message:body})]);
  assert.deepEqual(await scheduleOnConnectedTelegram(api,work,date),[458]);
  assert.equal(state.sends,1);assert.equal(state.checks,1);
});
test('V6: timeout sans réponse, récupération par l’historique programmé',async()=>{
  const {api,state}=client(new Error('ETIMEDOUT'),[new Message({id:459,date:sec,out:true,message:body})]);
  assert.deepEqual(await scheduleOnConnectedTelegram(api,work,date),[459]);
  assert.equal(state.sends,1);assert.equal(state.checks,1);
});
test('V6: aucune preuve ou résultat ambigu = pas de second envoi',async()=>{
  for(const entries of [[],[new Message({id:1,date:sec,out:true,message:body}),new Message({id:2,date:sec,out:true,message:body})]]){
    const {api,state}=client({},entries);
    await assert.rejects(scheduleOnConnectedTelegram(api,work,date),/identifiants/);
    assert.equal(state.sends,1);
  }
});
test('V6: erreurs de permission ne sont pas déguisées en confirmation',async()=>{
  const {api,state}=client(new Error('CHAT_WRITE_FORBIDDEN'),[new Message({id:1,date:sec,out:true,message:body})]);
  await assert.rejects(scheduleOnConnectedTelegram(api,work,date),/CHAT_WRITE_FORBIDDEN/);
  assert.equal(state.checks,0);assert.equal(state.sends,1);
});
