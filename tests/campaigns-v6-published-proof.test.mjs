import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import ts from 'typescript';
const require = createRequire(import.meta.url);
const load = (file, bindings = {}) => {
  const code = readFileSync(new URL('../' + file, import.meta.url),'utf8');
  const { outputText } = ts.transpileModule(code, {compilerOptions:{module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, esModuleInterop:true}});
  const module={exports:{}};
  new Function('module','exports','require', outputText)(module,module.exports,key=>Object.hasOwn(bindings,key)?bindings[key]:require(key));
  return module.exports;
};
class Message { constructor(m){Object.assign(this,m)} }
class GetHistory { constructor(input){Object.assign(this,input)} }
class GetScheduledHistory { constructor(input){Object.assign(this,input)} }
const mocks = { './time-evidence': load('src/lib/automation/time-evidence.ts'), 'big-integer': {zero:0}, '@/lib/telegram-user/core':{Api:{Message,messages:{GetHistory,GetScheduledHistory}}} };
const {choosePublishedText,findPublishedText}=load('src/lib/automation/published-proof.ts',mocks);
const planned=new Date(Date.now()-5*60_000).toISOString();
const date=Math.floor(Date.parse(planned)/1000);
const txt='ET SI VOTRE BUSINESS TRAVAILLAIT MÊME QUAND VOUS NE TRAVAILLEZ PAS ?';
const own=(extra={})=>({id:123,date,out:true,message:txt,...extra});

test('V6: une seule publication sortante identique à la bonne heure est une preuve',()=>{
  assert.equal(choosePublishedText([own()],txt,planned),123);
  assert.equal(choosePublishedText([own({media:{className:'MessageMediaWebPage'}})],txt,planned),123);
});
test('V6: aucune preuve par absence de programmation ou par simple similarité',()=>{
  assert.equal(choosePublishedText([],txt,planned),null);
  assert.equal(choosePublishedText([own({out:false})],txt,planned),null);
  assert.equal(choosePublishedText([own({message:'Annonce différente'})],txt,planned),null);
  assert.equal(choosePublishedText([own({date:date+120})],txt,planned),null);
  assert.equal(choosePublishedText([own({media:{className:'MessageMediaPhoto'}})],txt,planned),null);
  assert.equal(choosePublishedText([own(),own({id:124})],txt,planned),null);
});
test('V6: vérification en lecture seule, identifiant historique vérifié',async()=>{
  const calls=[];
  const client={invoke:async request=>{calls.push(request);return request instanceof GetScheduledHistory?{messages:[]}:{messages:[new Message(own())]}}};
  assert.equal(await findPublishedText(client,{id:1},txt,planned),123);
  assert.equal(calls.length,2);
  assert(calls[0] instanceof GetScheduledHistory);
  assert(calls[1] instanceof GetHistory);
  assert.equal(calls[1].peer.id,1);
  assert.equal(calls[1].limit,100);
});
test('V6: un message encore programmé bloque toute déclaration de publication',async()=>{
  const client={invoke:async req=>req instanceof GetScheduledHistory?{messages:[new Message(own())]}:{messages:[new Message(own())]}};
  assert.equal(await findPublishedText(client,{id:1},txt,planned),null);
});
test('V6: une file programmée tronquée ne permet pas de certifier la livraison',async()=>{
  const client={invoke:async req=>req instanceof GetScheduledHistory?{messages:[],count:4}:{messages:[new Message(own())]}};
  assert.equal(await findPublishedText(client,{id:1},txt,planned),null);
});
test('V6: historique manquant, ancien ou incomplet ne provoque aucune confirmation',async()=>{
  const client={invoke:async()=>({messages:[]})};
  assert.equal(await findPublishedText(client,{id:1},txt,planned),null);
  assert.equal(await findPublishedText(client,{id:1},txt,new Date(Date.now()-8*86_400_000).toISOString()),null);
});
test('V6: les programmations récurrentes expirées ne deviennent pas immédiatement des alertes',()=>{
  const service=readFileSync('src/lib/automation/recurring-service.ts','utf8');
  assert.match(service,/await reconcilePublishedRecurringJobs\(\)/);
  assert.match(service,/Date\.now\(\)-24\*60\*60_000/);
  assert.doesNotMatch(service,/Date\.now\(\)-15\*60_000/);
});
test('V6: une récurrence passée et acceptée ne demande pas une relance dangereuse',()=>{
  const {campaignStatus}=load('src/lib/automation/campaign-status.ts');
  const at=new Date(Date.now()-60*60_000).toISOString();
  const campaign={status:'scheduled',recurrence:{mode:'interval',intervalDays:2,timeZone:'UTC'},scheduledAt:at,destinationIds:['one'],createdAt:at};
  const jobs=[{id:'j',status:'telegram_scheduled',destination_id:'one',scheduled_at:at}];
  const out=campaignStatus(campaign,jobs,{status:'active'},[],true,true,Date.now(),true);
  assert.notEqual(out.action,'verify');
  const uncertain=campaignStatus(campaign,[{...jobs[0],status:'needs_review'}],{status:'paused'},[],true,true,Date.now(),true);
  assert.equal(uncertain.action,'verify');
});
