import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url);
function load(file,bindings={}) {
  const src=readFileSync(new URL('../'+file,import.meta.url),'utf8');
  const {outputText}=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
  const m={exports:{}};
  new Function('module','exports','require',outputText)(m,m.exports,k=>Object.hasOwn(bindings,k)?bindings[k]:require(k));
  return m.exports;
}
const {campaignStatus}=load('src/lib/automation/campaign-status.ts');
const now=Date.now(),at=new Date(now+600000).toISOString();
const id='22345678-1234-4123-8123-123456789abc';
const c={id,name:'Publication',destinationIds:['d','e'],announcementId:'a',announcementIds:['a'],
  scheduledAt:at,scheduledDates:[at],nativeTelegram:true,method:'repost',status:'scheduled',createdAt:new Date(now).toISOString()};
const dests=[{id:'d',name:'Médine',authorized:true,handle:'-100100'},{id:'e',name:'Paris',authorized:true,handle:'-100200'}];
const job=(status,extra={})=>({id:'j',campaign_id:id,destination_id:'d',scheduled_at:at,status,...extra});
const view=(camp,jobs,rule,loaded=true)=>campaignStatus(camp,jobs,rule,dests,loaded,true,now);
test('only confirmed or approved future jobs supply the next publication',()=>{
  assert.equal(view(c,[job('needs_review')]).next,undefined);
  assert.equal(view(c,[job('telegram_scheduled')]).next.scheduled_at,at);
  assert.equal(view(c,[job('telegram_scheduled')],null,false).next,undefined);
});
for(const status of ['needs_review','processing','telegram_scheduled'])test('paused campaign cannot resume with '+status,()=>{
  const rule={status:'paused'};const s=view({...c,status:'paused'},[job(status)],rule);
  assert.equal(s.resume,false);assert.equal(s.edit,false);
});
test('manual reports and stale native schedules never imply automatic successful delivery',()=>{
  assert.equal(view(c,[job('telegram_scheduled',{scheduled_at:new Date(now-3600000).toISOString()})]).action,'verify');
  assert.equal(view(c,[job('needs_review',{destination_id:'e'})]).message.includes('Paris'),true);
  assert.equal(view(c,[job('cancelled')]).label,'Annulée');
});
test('old weekly campaign remains visible and safe paused recurring rule can resume',()=>{
  assert.equal(view({...c,nativeTelegram:false,recurrence:{mode:'weekly',weeks:2,weekdays:[1]}},[job('approved')]).phase,'waiting');
  assert.equal(view({...c,status:'paused',recurrence:{mode:'interval',intervalDays:2,timeZone:'UTC'}},[job('cancelled')],{status:'paused'}).resume,true);
});
test('partially started campaign cannot be called finished',()=>{
  assert.equal(view({...c,startsImmediately:true,createdAt:new Date(now-180000).toISOString()},[job('sent')]).label,'Action nécessaire');
});

class Query {
  constructor(table,db){this.table=table;this.db=db;this.filters=[];this.kind='read';}
  select(fields,opts){this.head=opts?.head;return this;}
  eq(k,v){this.filters.push(r=>r[k]===v);return this;}
  in(k,values){this.filters.push(r=>values.includes(r[k]));return this;}
  gt(k,v){this.filters.push(r=>r[k]>v);return this;}
  limit(){return this;}
  insert(rows){this.kind='insert';this.rows=structuredClone(Array.isArray(rows)?rows:[rows]);return this;}
  update(values){this.kind='update';this.values=structuredClone(values);return this;}
  delete(){this.kind='delete';return this;}
  maybeSingle(){this.singleRow=true;return this;}
  single(){return this.maybeSingle();}
  then(ok,bad){return Promise.resolve().then(()=>{
    const rows=this.db[this.table],selected=rows.filter(r=>this.filters.every(f=>f(r)));
    if(this.head)return {count:selected.length,data:null,error:null};
    if(this.kind==='insert'){
      if(this.rows.some(x=>rows.some(r=>x.job_key&&r.job_key===x.job_key||x.id&&r.id===x.id)))return {error:{message:'23505 duplicate'}};
      this.rows.forEach(r=>rows.push({...r,id:r.id||crypto.randomUUID()}));
      return {data:rows.slice(-this.rows.length),error:null};
    }
    if(this.kind==='update'){
      if(this.db.lostWrite && this.values.status==='telegram_scheduled')return {data:null,error:null};
      selected.forEach(r=>{Object.assign(r,this.values);if(this.table==='workspaces')r.updated_at=crypto.randomUUID();});
    }
    if(this.kind==='delete')this.db[this.table]=rows.filter(r=>!selected.includes(r));
    return {data:structuredClone(this.singleRow?selected[0]||null:selected),error:null};
  }).then(ok,bad);}
}
function engine(){
  class Blocked extends Error{}
  const state={workspaces:[{user_id:'u',data:{campaigns:[],announcements:[{id:'a',body:'Bonjour'}],destinations:dests,activity:[]},updated_at:'v1'}],delivery_queue:[],nashra_send_reservations:[],nashra_recurring_rules:[],calls:[],bookings:new Set(),lostWrite:false,throwAfter:false};
  const db={from:t=>new Query(t,state)};
  const ns={NextRequest:Request,NextResponse:{json:(v,opts)=>Response.json(v,opts)}};
  const bindings={'next/server':ns,'@/lib/telegram-user/core':{context:async()=>({userId:'u',supabase:db}),getAccount:async()=>({session_ciphertext:'fixture'})},
    '@/lib/automation/worker':{DeliveryBlocked:Blocked,getServiceClient:()=>db,buildAnnouncementDelivery:()=>({kind:'text'}) ,safeReason:()=> 'Confirmation indisponible.'},
    '@/lib/automation/telegram-native':{withSchedulingClient:async(session,fn)=>{
      state.connections=(state.connections||0)+1;
      const client={fixture:true};
      try {
        if(state.failConnect)throw Error('connection failed');
        return await fn(client);
      }finally{
        state.disconnects=(state.disconnects||0)+1;
      }
    },
    scheduleOnConnectedTelegram:async(client,work,when)=>{
      assert.equal(client.fixture,true);
      state.calls.push(['schedule',when]);
      const count=state.calls.filter(x=>x[0]==='schedule').length;
      if(state.throwAfter || state.failAt===count)
        throw Error('connection lost');
      return [4];
    },cancelTelegramSchedule:async()=>{state.calls.push(['cancel']);}},
    '@/lib/billing/quotas-server':{reserveSendWithOrigin:async({key})=>{const created=!state.bookings.has(key);state.bookings.add(key);return {created,id:key};},finalizeSend:async(userId,id,status)=>{(state.finalizations??=[]).push({id,status});}},
    '@/app/api/telegram/user/publish-announcement/route':{POST:async(req)=>{const b=await req.json();state.calls.push(['manual',b.requestId]);state.delivery_queue.push({id:'manual',campaign_id:'manual',user_id:'u',job_key:'manual:'+b.requestId,destination_id:'d',status:'sent',scheduled_at:new Date().toISOString()});return Response.json({ok:true});}},
    '@/lib/automation/recurrence':load('src/lib/automation/recurrence.ts'),
    '@/lib/automation/recurring-service':{fillRecurringRule:async()=>{state.calls.push(['fill']);return {scheduled:1};},cancelRecurringFuture:async()=>({cancelled:1,failures:0,unverified:0}),recurringMismatch:()=>[]}};
  const native=load('src/app/api/automation/native-schedule/route.ts',bindings).POST;
  const recurring=load('src/app/api/automation/recurring/route.ts',bindings).POST;
  const call=(route,body)=>route(new Request('https://fixture.invalid/api',{method:'POST',body:JSON.stringify({confirmed:true,...body})}));
  return {state,native,recurring,call};
}
test('native creation, duplicate request, confirmed cancellation',async()=>{
  const {state,native,call}=engine();
  assert.equal((await call(native,{action:'schedule',campaign:c})).status,200);
  assert.equal(state.calls.length,2);assert(state.delivery_queue.every(j=>j.status==='telegram_scheduled'));
  assert.equal((await call(native,{action:'schedule',campaign:c})).status,409);
  assert.equal(state.calls.length,2);
  assert.equal((await call(native,{action:'cancel',campaignId:id})).status,200);
  assert.equal(state.workspaces[0].data.campaigns.length,0);assert(state.delivery_queue.every(j=>j.status==='cancelled'));
});
for(const flag of ['throwAfter','lostWrite'])test('interrupted native request preserves first uncertainty and blocks untouched groups: '+flag,async()=>{
  const {state,native,call}=engine();state[flag]=true;
  const res=await (await call(native,{action:'schedule',campaign:c})).json();
  assert.equal(res.ok,false);assert.deepEqual(state.delivery_queue.map(j=>j.status),['needs_review','blocked']);
  await call(native,{action:'schedule',campaign:c});await call(native,{action:'cancel',campaignId:id});
  assert.equal(state.calls.length,1);assert.equal(state.workspaces[0].data.campaigns.length,1);
});
test('start sends the first group once and schedules the second later',async()=>{
  const {state,native,call}=engine();const before=Date.now();await call(native,{action:'start',campaign:c});
  assert.deepEqual(state.calls.map(a=>a[0]),['manual','schedule']);assert(Date.parse(state.calls[1][1])>=before+300000);
  assert(state.delivery_queue.every(j=>j.campaign_id===id));await call(native,{action:'start',campaign:c});assert.equal(state.calls.length,2);
});
test('unauthorized target is rejected before a manual or scheduled send',async()=>{
  const {state,native,call}=engine();await call(native,{action:'start',campaign:{...c,destinationIds:['unknown']}});assert.equal(state.calls.length,0);
});
test('recurring create, pause, unsafe resume blocked even with reviewed, safe resume, delete',async()=>{
  const prior=process.env.NASHRA_RECURRING_ENABLED;process.env.NASHRA_RECURRING_ENABLED='1';
  try{
    const {state,recurring,call}=engine();const r={...c,recurrence:{mode:'interval',intervalDays:3,timeZone:'UTC'}};
    assert.equal((await call(recurring,{action:'create',campaign:r})).status,200);
    await call(recurring,{action:'pause',campaignId:id});assert.equal(state.nashra_recurring_rules[0].status,'paused');
    state.delivery_queue.push({...job('needs_review'),user_id:'u'});
    assert.equal((await call(recurring,{action:'resume',campaignId:id,reviewed:true})).status,409);
    assert.equal(state.calls.length,1);
    state.delivery_queue[0].status='cancelled';
    assert.equal((await call(recurring,{action:'resume',campaignId:id})).status,200);
    assert.equal(state.nashra_recurring_rules[0].status,'active');
    assert.equal((await call(recurring,{action:'delete',campaignId:id})).status,200);
    assert.equal(state.workspaces[0].data.campaigns.length,0);
  }finally{if(prior===undefined)delete process.env.NASHRA_RECURRING_ENABLED;else process.env.NASHRA_RECURRING_ENABLED=prior;}
});

test('recurring setup waits out Telegram limits; a pending wait makes no new connection',async()=>{
  const prior=process.env.NASHRA_RECURRING_ENABLED;process.env.NASHRA_RECURRING_ENABLED='1';
  try{
    const campaign={...c,recurrence:{mode:'interval',intervalDays:1,timeZone:'UTC'}};
    const rule={id,user_id:'u',status:'active',last_problem:null,announcement_id:'a',destination_ids:['d','e'],anchor_at:at,interval_days:1,time_zone:'UTC',until_day:null};
    const db={workspaces:[{user_id:'u',data:{campaigns:[campaign],destinations:dests,announcements:[{id:'a'}]}}],
      telegram_accounts:[{user_id:'u',session_ciphertext:'fixture'}],nashra_recurring_rules:[rule]};
    let connects=0;
    const service=load('src/lib/automation/recurring-service.ts',{'server-only':{},
      '@/lib/telegram-user/core': {
        listDialogsRaw: async () => {
          throw new Error('Unexpected Telegram dialog request');
        }
      },
      './published-proof': {
        findPublishedText: async () => {
          throw new Error('Unexpected publication check');
        }
      },
      '@/lib/email/notifications': {
        queueNotification: async () => {
          throw new Error('Unexpected notification');
        },
        sessionFingerprint: () => {
          throw new Error('Unexpected fingerprint request');
        }
      },

      './worker':{getServiceClient:()=>({from:t=>new Query(t,db)}),buildAnnouncementDelivery:()=>({kind:'text'}),safeReason:()=>''},
      './recurrence':load('src/lib/automation/recurrence.ts'),'@/lib/billing/quotas-server':{},
      './telegram-native':{withSchedulingClient:async()=>{connects++;throw Object.assign(new Error('FLOOD_WAIT_1800'),{seconds:1800});}}});
    const start=Date.now();
    await service.fillRecurringRule({...rule});
    assert.equal(rule.status,'active');assert.match(rule.last_problem,/^Reprise automatique après /);
    assert(Date.parse(rule.last_problem.split(' ').at(-1))>=start+1800000);
    await service.fillRecurringRule({...rule});assert.equal(connects,1);
  }finally{if(prior===undefined)delete process.env.NASHRA_RECURRING_ENABLED;else process.env.NASHRA_RECURRING_ENABLED=prior;}
});




test('shared native client: one connection for two destinations',async()=>{
  const {state,native,call}=engine();
  const res=await call(native,{action:'schedule',campaign:c});
  assert.equal(res.status,200);
  assert.equal(state.connections,1);
  assert.equal(state.disconnects,1);
  assert.equal(state.calls.filter(x=>x[0]==='schedule').length,2);
  assert(state.delivery_queue.every(j=>j.status==='telegram_scheduled'));
});

test('shared native client: connection failure releases untouched quotas',async()=>{
  const {state,native,call}=engine();
  state.failConnect=true;
  const res=await call(native,{action:'schedule',campaign:c});
  assert.equal(res.status,409);
  assert.equal(state.connections,1);
  assert.equal(state.disconnects,1);
  assert.equal(state.calls.length,0);
  assert.equal(state.delivery_queue.length,2);
  assert(state.delivery_queue.every(j=>j.status==='blocked'));
  assert.equal(state.finalizations.length,2);
  assert(state.finalizations.every(x=>x.status==='released'));
});

test('shared native client: second failure preserves first confirmation',async()=>{
  const {state,native,call}=engine();
  state.failAt=2;
  const res=await (await call(native,{action:'schedule',campaign:c})).json();
  assert.equal(res.partial,true);
  assert.equal(res.scheduled,1);
  assert.equal(state.connections,1);
  assert.equal(state.disconnects,1);
  assert.deepEqual(state.delivery_queue.map(j=>j.status),
    ['telegram_scheduled','needs_review']);
  assert.equal(state.finalizations.length,1);
  assert.equal(state.finalizations[0].status,'uncertain');
  await call(native,{action:'schedule',campaign:c});
  assert.equal(state.calls.length,2);
  assert.equal(state.connections,1);
});

test('shared native client: uncertain first attempt never retries',async()=>{
  const {state,native,call}=engine();
  state.throwAfter=true;
  await call(native,{action:'schedule',campaign:c});
  assert.equal(state.connections,1);
  assert.equal(state.disconnects,1);
  assert.equal(state.calls.length,1);
  assert.deepEqual(state.delivery_queue.map(j=>j.status),
    ['needs_review','blocked']);
  assert.deepEqual(state.finalizations.map(x=>x.status).sort(),
    ['released','uncertain']);
  await call(native,{action:'schedule',campaign:c});
  assert.equal(state.calls.length,1);
  assert.equal(state.connections,1);
});
