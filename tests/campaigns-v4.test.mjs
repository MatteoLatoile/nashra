import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const ts=require('typescript');
const src=(file)=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
function load(file){
 const {outputText}=ts.transpileModule(src(file),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
 const m={exports:{}};new Function('module','exports','require',outputText)(m,m.exports,require);return m.exports;
}
const {campaignStatus}=load('src/lib/automation/campaign-status.ts');
const now=Date.now();const future=new Date(now+600000).toISOString();
const c={id:'c',name:'C',destinationIds:['d'],scheduledAt:future,scheduledDates:[future],createdAt:new Date().toISOString(),status:'scheduled',nativeTelegram:true};
const destinations=[{id:'d',name:'Le groupe',handle:'-1001',authorized:true}];
const job=status=>[{id:'j',status,destination_id:'d',campaign_id:'c',scheduled_at:future}];
const state=(jobs,cc=c)=>campaignStatus(cc,jobs,undefined,destinations,true,true,now,true);

test('V4: un créneau en attente interne ne devient pas une confirmation Telegram',()=>{
 assert.equal(state(job('approved')).phase,'waiting');
 assert.equal(state(job('telegram_scheduled')).phase,'scheduled');
 assert.equal(state(job('needs_review')).phase,'waiting');
 assert.equal(state(job('needs_review')).resume,false);
 assert.equal(state(job('needs_review')).next,undefined);
 const afterWindow=Date.parse(future)+31*60_000;
 const overdue=campaignStatus(c,job('needs_review'),undefined,destinations,true,true,afterWindow,true);
 assert.equal(overdue.phase,'review');
 assert.equal(overdue.resume,false);
 assert.equal(overdue.action,'verify');
 assert.equal(state(job('needs_review'),{...c,status:'paused'}).resume,false);
});
test('V4: interface = pas de statistiques, une aide accessible et aucun doublon automatique',()=>{
 const page=src('src/app/(dashboard)/campagnes/page.tsx');
 assert.doesNotMatch(page,/n21-metrics|nc-metrics|campagnes au total/);
 assert.match(page,/onClick=\{\(\)=>actionFor\(firstIssue\.c\)\}/);
 assert.match(page,/Résoudre maintenant/);
 assert.match(page,/help\.state\.action==='verify'&&<ScheduleVerification/);
 assert.match(page,/state\.resume&&<button/);
 assert.match(page,/action==='resume'&&!row\?\.state\.resume/);
 assert.match(page,/method:'POST'.*headers:\{'Content-Type':'application\/json'\}/s);
 assert.match(page,/action:'check'/);
 assert.doesNotMatch(page,/action:'mark_not_sent'/);
});
test('V4: vérification automatique lecture seule et décision manuelle explicite',()=>{
 const verify=src('src/components/schedule-verification.tsx');
 const api=src('src/app/api/automation/verify/route.ts');
 assert.match(verify,/claimAutomaticCheck\(campaignId, Date\.now\(\)\)/);
 assert.match(verify,/manualWindowOpen = Number\.isFinite\(time\) && Date\.now\(\) - time >= 30 \* 60_000/);
 assert.match(verify,/const protectedInTelegram = checked\?\.status === 'scheduled' \|\| checked\?\.status === 'partial'/);
 assert.match(verify,/await confirm\(/);
 assert.match(verify,/confirmed: true/);
 assert.match(api,/GetScheduledHistory/);
 assert.doesNotMatch(api,/client\.sendMessage\(|scheduleOnConnectedTelegram\(/);
});
test('V4: les brouillons subsistent et les réponses interrompues sont réconciliées par ID',()=>{
 const editor=src('src/app/(dashboard)/campagnes/editor.tsx');
 assert.match(editor,/draftKey\(owner\)/);
 assert.match(editor,/recommended=eligible\.filter/);
 assert.match(editor,/if\(!draft\.pending\|\|attemptedRecovery\.current/);
 assert.match(editor,/void submit\(\)/);
 assert.match(editor,/if\(draft\.pending\)/);
 assert.match(editor,/await reconcile\(\)/);
});
