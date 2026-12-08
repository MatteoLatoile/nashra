import test from 'node:test';
import assert from 'node:assert/strict';
import { desktopOAuthResponse } from '../src/lib/desktop-oauth.ts';
const state = 'ab'.repeat(16);
test('browser relay sends only a PKCE authorization code back to Nashra', async () => {
  const url = new URL('https://usenashra.com/auth/callback?flow=google&desktop_state='+state+'&code=one-time-code&access_token=secret&refresh_token=secret');
  const response = desktopOAuthResponse(url);
  const html = await response.text();
  assert.equal(response.status,200);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');
  assert.match(html,/nashra:\/\/oauth\/callback\?state=[a-f0-9]+&amp;code=one-time-code/);
  assert.doesNotMatch(html,/access_token|refresh_token|secret/);
});
test('relay validates input and never reflects untrusted HTML',async () => {
  const invalid = desktopOAuthResponse(new URL('https://usenashra.com/auth/callback?desktop_state=bad'));
  assert.equal(invalid.status,400);
  const result = await desktopOAuthResponse(new URL('https://usenashra.com/auth/callback?desktop_state='+state+'&code=%3Cscript%3E')).text();
  assert.match(result,/error=google/);
  assert.doesNotMatch(result,/%3Cscript%3E/);
  const cancelled = await desktopOAuthResponse(new URL('https://usenashra.com/auth/callback?desktop_state='+state+'&error=access_denied')).text();
  assert.match(cancelled,/error=access_denied/);
});
