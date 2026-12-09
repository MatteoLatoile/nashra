import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = name => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');

test('La page principale montre une seule action et garde le diagnostic hors de la vue', () => {
  const page = source('src/app/(dashboard)/campagnes/page.tsx');
  assert.match(page, /campaignStatus\(/);
  assert.match(page, /nc-service nc-service-warn/);
  assert.match(page, /nc-campaign-bottom/);
  assert.match(page, /help\.state\.action==='verify'&&<ScheduleVerification/);
  assert.match(page, /<details className="nc-menu">/);
  assert.match(page, /Détails pour le support/);
  assert.doesNotMatch(page, /<Badge tone=/);
});

test('Pause et suppression ciblent la destination Telegram mémorisée, pas la destination modifiée', () => {
  const recurring = source('src/lib/automation/recurring-service.ts');
  const native = source('src/app/api/automation/native-schedule/route.ts');
  assert.match(recurring, /campaign\?\.destinationHandles\?\.\[row\.destination_id\]/);
  assert.match(recurring, /cancelTelegramSchedule\(session,originalChatId/);
  assert.match(native, /campaign\.destinationHandles\?\.\[job\.destination_id\]/);
  assert.match(native, /cancelTelegramSchedule\(account\.session_ciphertext, originalChatId/);
});

test('Les envois futurs incertains empêchent une suppression faussement réussie', () => {
  const service = source('src/lib/automation/recurring-service.ts');
  const api = source('src/app/api/automation/recurring/route.ts');
  assert.match(service, /'telegram_scheduled','needs_review','processing'/);
  assert.match(service, /unverified = rows\.filter/);
  assert.match(api, /canceled\.failures \|\| canceled\.unverified/);
  assert.ok(api.indexOf('canceled.failures || canceled.unverified') < api.indexOf("if (body.action === 'delete')"));
  assert.match(api, /annulation Telegram n’a pas pu être vérifiée/);
});

test('La reprise après incertitude reste bloquée jusqu’à la résolution du suivi', () => {
  const page = source('src/app/(dashboard)/campagnes/page.tsx');
  assert.match(page, /action==='resume'&&!row\?\.state.resume/);
  assert.match(page, /state.resume&&<button/);
});

test('Le correctif de quotas 045 est strictement typé sans any', () => {
  const qs = source('src/lib/billing/quotas-server.ts');
  assert.match(qs, /typeof d === 'object' && !Array\.isArray\(d\)/);
  assert.doesNotMatch(qs, /\(d:\s*any\)/);
});
