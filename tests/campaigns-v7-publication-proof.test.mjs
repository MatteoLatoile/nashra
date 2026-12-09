import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url);
const src=readFileSync('src/lib/automation/published-proof.ts','utf8');
const {outputText}=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}});
class Message{constructor(m){Object.assign(this,m)}}
class MessageReplyHeader{constructor(m){Object.assign(this,m)}}
class GetHistory{constructor(data){Object.assign(this,data)}}
class GetScheduledHistory{constructor(data){Object.assign(this,data)}}
const api={Message,MessageReplyHeader,messages:{GetHistory,GetScheduledHistory}};
const timeModule={exports:{}};
const timeCode=ts.transpileModule(
 readFileSync('src/lib/automation/time-evidence.ts','utf8'),
 {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}
).outputText;
new Function('module','exports','require',timeCode)(timeModule,timeModule.exports,require);
const mod={exports:{}};
new Function('module','exports','require',outputText)(mod,mod.exports,k=>k==='./time-evidence'?timeModule.exports:k==='big-integer'?{zero:0}:k==='@/lib/telegram-user/core'?{Api:api}:require(k));
const {choosePublishedText,findPublishedText}=mod.exports;
const at=new Date(Date.now()-6*60_000).toISOString();
const when=Math.floor(Date.parse(at)/1000);
const txt='Message de test ✅\nDeuxième ligne';
const post=(p={})=>new Message({id:390,date:when,message:txt,media:null,out:true,...p});
function fakeClient(items,queue=[],selfId='22'){
  const calls=[];
  return {calls,api:{getMe:async()=>({id:{toString:()=>selfId}}),invoke:async r=>{
    calls.push(r.constructor.name);
    return r instanceof GetScheduledHistory?{messages:queue}:{messages:items};
  }}};
}
test('V7: out=true is still accepted as proof',()=>{
  assert.equal(choosePublishedText([post()],txt,at),390);
});
test('V7: scheduled messages posted as channels can have out=false',()=>{
  assert.equal(choosePublishedText([post({out:false,fromScheduled:true})],txt,at),390);
  assert.equal(choosePublishedText([post({out:false,fromScheduled:false})],txt,at),null);
});
test('V7: only the connected account author can replace the missing flags',()=>{
  const own=post({out:false,fromScheduled:false,fromId:{userId:{toString:()=> '22'}}});
  const another=post({out:false,fromScheduled:false,fromId:{userId:{toString:()=> '23'}}});
  assert.equal(choosePublishedText([own],txt,at,undefined,'22'),390);
  assert.equal(choosePublishedText([another],txt,at,undefined,'22'),null);
});
test('V7: keep text, time, topic, media, uniqueness protections',()=>{
  assert.equal(choosePublishedText([post({message:txt.replace('✅','❌')})],txt,at),null);
  assert.equal(choosePublishedText([post({date:when+150})],txt,at),null);
  assert.equal(choosePublishedText([post({media:{className:'MessageMediaPhoto'}})],txt,at),null);
  assert.equal(choosePublishedText([post({replyTo:null})],txt,at,23),null);
  assert.equal(choosePublishedText([post({id:1}),post({id:2})],txt,at),null);
  assert.equal(choosePublishedText([post({id:1}),post({id:2,out:false})],txt,at),null);
  assert.equal(choosePublishedText([post({message:txt.replace('\n','\r\n')})],txt,at),390);
});
test('V7: read-only Telegram check can confirm the from_scheduled flag',async()=>{
  const c=fakeClient([post({out:false,fromScheduled:true})]);
  assert.equal(await findPublishedText(c.api,{peer:1},txt,at),390);
  assert.deepEqual(c.calls,['GetScheduledHistory','GetHistory']);
});
test('V7: can confirm own PeerUser with out flag absent',async()=>{
  const c=fakeClient([post({out:false,fromScheduled:false,fromId:{userId:{toString:()=> '22'}}})]);
  assert.equal(await findPublishedText(c.api,{peer:1},txt,at),390);
});
test('V7: refusal without authorship, even matching text and minute',async()=>{
  const c=fakeClient([post({out:false,fromScheduled:false})]);
  assert.equal(await findPublishedText(c.api,{peer:1},txt,at),null);
});
test('V7: refuse any match while a Telegram schedule still waits',async()=>{
  const c=fakeClient([post({out:false,fromScheduled:true})],[post({out:true})]);
  assert.equal(await findPublishedText(c.api,{peer:1},txt,at),null);
  assert.deepEqual(c.calls,['GetScheduledHistory']);
});
test('V7: refuse truncated pending queue or truncated published window',async()=>{
  const c=fakeClient([post()]);
  c.api.invoke=async r=>r instanceof GetScheduledHistory?{messages:[],count:200}:{messages:[post()]};
  assert.equal(await findPublishedText(c.api,{peer:1},txt,at),null);
});
