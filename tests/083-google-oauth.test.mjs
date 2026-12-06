import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { safeAuthNext, authCallbackUrl, authFailurePath, postAuthPath } from '../src/lib/auth-redirect.ts';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const valid = ['/dashboard', ...['pro', 'business'].flatMap(plan => ['month','year'].map(interval => `/abonnement?checkout=${plan}&interval=${interval}`))];

test('allowlist accepts the dashboard and four billing choices', () => {
  for (const path of valid) assert.equal(safeAuthNext(path), path);
});

test('redirect rejects protocol-relative, slash-backslash, encoded and unexpected paths', () => {
  for (const path of [null, undefined, [], '', '/', '//evil.example', '/\\evil.example', 'https://evil.example', '/%2Fevil.example', '/abonnement?checkout=pro&interval=month\n', '/abonnement?checkout=pro&interval=month&x=1', '/admin', '/auth/callback']) {
    assert.equal(safeAuthNext(path), '/dashboard', String(path));
  }
});

test('OAuth and email callbacks preserve the selected plan without trusting arbitrary redirects', () => {
  for (const path of valid) {
    for (const flow of ['email', 'google']) {
      const u = new URL(authCallbackUrl('https://usenashra.com', path, flow));
      assert.equal(u.origin, 'https://usenashra.com');
      assert.equal(u.pathname, '/auth/callback');
      assert.equal(u.searchParams.get('next'), path);
      assert.equal(u.searchParams.get('flow'), flow === 'google' ? 'google' : null);
    }
  }
});

test('error returns safely to login and keeps the billing intent', () => {
  for (const reason of ['google', 'google_cancelled', 'validation']) {
    const u = new URL(authFailurePath(valid[2], reason), 'https://usenashra.com');
    assert.equal(u.pathname, '/connexion');
    assert.equal(u.searchParams.get('erreur'), reason);
    assert.equal(u.searchParams.get('next'), valid[2]);
  }
  assert.equal(authFailurePath('//evil.example', 'google'), '/connexion?erreur=google');
});

test('new user onboarding preserves intended checkout; existing users return directly', () => {
  for (const path of valid.slice(1)) {
    for (const status of [undefined, null, 'started']) {
      const u = new URL(postAuthPath(path, status), 'https://usenashra.com');
      assert.equal(u.pathname, '/bienvenue');
      assert.equal(u.searchParams.get('next'), path);
    }
    for (const status of ['completed', 'skipped']) assert.equal(postAuthPath(path, status), path);
  }
  assert.equal(postAuthPath('//evil.example', 'completed'), '/dashboard');
});

test('OAuth uses Supabase PKCE, safe account selection, and explicit recovery without changing password flow', () => {
  const form = read('src/app/connexion/auth-form.tsx');
  const callback = read('src/app/auth/callback/route.ts');
  assert.match(form, /provider: 'google'/);
  assert.match(form, /skipBrowserRedirect: true/);
  assert.match(form, /prompt: 'select_account'/);
  assert.match(form, /window\.location\.assign\(data\.url\)/);
  assert.match(form, /signInWithPassword/);
  assert.match(form, /auth\.signUp/);
  assert.match(callback, /exchangeCodeForSession\(code\)/);
  assert.match(callback, /!data\.session \|\| !data\.user/);
  assert.match(callback, /'Cache-Control': 'no-store'/);
  assert.doesNotMatch(callback, /createUser\(|updateUser\(|service_role|console\./);
  const onboarding = read('src/app/bienvenue/onboarding-flow.tsx');
  assert.match(onboarding, /router\.replace\(nextAfterOnboarding\)/);
  assert.match(onboarding, /path === '\/dashboard' \? nextAfterOnboarding : path/);
});
