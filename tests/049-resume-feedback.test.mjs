import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import fs from 'node:fs';
const file = fs.readFileSync('src/app/(dashboard)/campagnes/page.tsx', 'utf8');
test('Les messages d erreur des actions sont affiches sur la carte concernee', () => {
  assert.match(file, /cardFeedback\?\.id===c\.id/);
  assert.match(file, /setCardFeedback\(\{id:c\.id,text:/);
  assert.match(file, /role="status" aria-live="polite">\{cardFeedback\.text\}/);
});
test('La synchro indisponible est signalee pres des boutons', () => {
  assert.match(file, /syncStatus!=='synced'\?<section/);
});
test('Les actions donnent un retour des confirmation et du serveur', () => {
  assert.match(file, /await confirm\(/);
  assert.match(file, /Reprise enregistrée/);
});
test('Les envois futurs incertains sont explicitement signales lors de la reprise', () => {
  assert.match(file, /action==='resume'&&!row\?\.state\.resume/);
  assert.match(file, /help\.state\.action==='verify'&&<ScheduleVerification/);
});
