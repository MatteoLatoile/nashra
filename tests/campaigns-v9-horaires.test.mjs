import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = readFileSync(resolve('src/lib/automation/time-evidence.ts'), 'utf8');
const output = ts.transpileModule(source, { compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022} });
const exports = {};
vm.runInNewContext(output.outputText, { exports }, { filename: 'time-evidence.compiled.cjs' });
const { summarizePublishedTimeOffsets: summarize } = exports;

const scheduled = '2026-11-25T13:35:00.000Z'; // 16:35 Asia/Riyadh
const epoch = Date.parse(scheduled) / 1000;

test('UTC UNIX seconds and Riyadh ISO instant align exactly', () => {
  const r = summarize([epoch], [epoch], scheduled);
  assert.equal(r.validPlannedTime, true);
  assert.equal(r.nearestSameTextDeltaSeconds, 0);
  assert.equal(r.sameTextWithin2Minutes, 1);
});

test('identifies a different old advertisement without calling it a delivery', () => {
  const r = summarize([epoch-7200, epoch-90], [epoch-7200], scheduled);
  assert.equal(r.nearestSameTextDeltaSeconds, -7200);
  assert.equal(r.sameTextWithin2Minutes, 0);
  assert.equal(r.sameTextWithin3Hours, 1);
});

test('detects sign and size of a 90-second stagger', () => {
  const r = summarize([epoch+90], [epoch+90], scheduled);
  assert.equal(r.nearestSameTextDeltaSeconds, 90);
  assert.equal(r.sameTextWithin2Minutes, 1);
});

test('nearest text chooses smallest absolute offset, preserving sign', () => {
  const r = summarize([epoch-160, epoch+30], [epoch-160, epoch+30], scheduled);
  assert.equal(r.nearestSameTextDeltaSeconds, 30);
});

test('empty history and invalid time do not fabricate evidence', () => {
  assert.equal(summarize([], [], scheduled).nearestSameTextDeltaSeconds, null);
  assert.equal(summarize([], [], 'nonsense').validPlannedTime, false);
});

test('published-proof keeps conservative unique-message and +/-60 second checks', () => {
  const code = readFileSync(resolve('src/lib/automation/published-proof.ts'), 'utf8');
  assert.match(code, /const TOLERANCE_SECONDS = 60/);
  assert.match(code, /candidates\.length === 1 && isOwnScheduledMessage/);
  assert.match(code, /summarizePublishedTimeOffsets/);
});
