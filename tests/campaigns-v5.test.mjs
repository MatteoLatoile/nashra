import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const page=readFileSync(new URL('../src/app/(dashboard)/campagnes/page.tsx',import.meta.url),'utf8');
const editor=readFileSync(new URL('../src/app/(dashboard)/campagnes/editor.tsx',import.meta.url),'utf8');
test('V5: les fonctions de base ne disparaissent plus du menu',()=>{
  for(const label of ['Modifier la campagne','Dupliquer la campagne','Mettre en pause','Reprendre les publications','Voir le suivi','Supprimer la campagne']) assert.ok(page.includes(label),label);
  assert.match(page,/className="nc-danger-action" disabled=\{blocked\}/);
});
test('V5: suppression guidée lorsque le serveur signale un envoi incertain',()=>{
  assert.match(page,/state\.remove\?void mutate\(c,'delete'\):actionFor\(c,'delete'\)/);
  assert.match(page,/if\(action==='delete'&&!row\?\.state\.remove\)\{actionFor\(c,'delete'\);return;\}/);
  assert.match(page,/resolutionIntent==='delete'&&help\.state\.remove/);
});
test('V5: duplication ne remplace ni ne supprime la campagne d origine',()=>{
  assert.match(editor,/const template=initial\|\|duplicate;/);
  assert.match(editor,/original:initial\?\.id/);
  assert.match(editor,/const storageKey=draftKey\(owner\)\+/);
  assert.match(page,/setEditor\(\{duplicate:c\}\)/);
});
