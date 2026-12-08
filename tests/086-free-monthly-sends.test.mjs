import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
test('086: migration changes only the monthly Free quota from 10 to 15', () => {
  const sql = read('supabase/031_free_monthly_sends_086.sql');
  assert.match(sql, /SET max_monthly_sends = 15, updated_at = now\(\)/);
  assert.match(sql, /WHERE slug = 'free' AND max_monthly_sends = 10/);
  assert.equal((sql.match(/UPDATE public\.nashra_plans/g) || []).length, 1);
  assert.doesNotMatch(sql, /(?:DELETE FROM|DROP TABLE|TRUNCATE)/i);
  assert.match(read('supabase/029_free_limits_074.sql'), /max_monthly_sends = 10/);
});
test('086: public pricing, all translations and billing diagnostics agree', () => {
  const cat = JSON.parse(read('src/lib/i18n/catalog.json').replace(/^\uFEFF/, ''));
  assert.ok(!cat["Oui. Le forfait Gratuit permet de connecter un compte Telegram, d’utiliser jusqu’à 2 groupes actifs, d’effectuer 10 envois par mois et d’avoir 3 programmations en attente."]);
  const translated = cat["Oui. Le forfait Gratuit permet de connecter un compte Telegram, d’utiliser jusqu’à 2 groupes actifs, d’effectuer 15 envois par mois et d’avoir 3 programmations en attente."];
  assert.equal(Object.keys(translated).length, 10);
  for (const value of Object.values(translated)) assert.match(value, /\b15\b/);
  assert.match(read('src/lib/billing/quotas-server.ts'), /limit: plan\.max_monthly_sends/);
});
