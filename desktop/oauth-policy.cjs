'use strict';
const AUTH_ORIGIN = 'https://fifnduekqcsiykbtezio.supabase.co';
const STATE = /^[a-f0-9]{32}$/;
const CODE = /^[a-zA-Z0-9._~-]{1,512}$/;
const NEXT = new Set(['/dashboard', ...['pro','business'].flatMap(p => ['month','year'].map(i => '/abonnement?checkout='+p+'&interval='+i))]);
function getPending(raw, origin, now = Date.now()) {
  try {
    const url = new URL(raw);
    if (url.origin !== AUTH_ORIGIN || url.username || url.password || url.pathname !== '/auth/v1/authorize' || url.searchParams.get('provider') !== 'google' || url.searchParams.get('code_challenge_method')?.toLowerCase() !== 's256' || !url.searchParams.get('code_challenge')) return null;
    const redirect = new URL(url.searchParams.get('redirect_to'));
    const state = redirect.searchParams.get('desktop_state');
    const next = redirect.searchParams.get('next');
    if (redirect.origin !== origin || redirect.username || redirect.password || redirect.pathname !== '/auth/callback' || redirect.searchParams.get('flow') !== 'google' || !STATE.test(state ?? '') || redirect.hash) return null;
    return { state, next: NEXT.has(next) ? next : '/dashboard', expires: now + 300000 };
  } catch { return null; }
}
function finishOAuth(raw, pending, origin, now = Date.now()) {
  if (!pending || pending.expires <= now) return null;
  try {
    const link = new URL(raw);
    if (link.protocol !== 'nashra:' || link.hostname !== 'oauth' || link.port || link.username || link.password || link.pathname !== '/callback' || link.hash || link.searchParams.getAll('state').length !== 1 || link.searchParams.get('state') !== pending.state) return null;
    const code = link.searchParams.get('code');
    const error = link.searchParams.get('error');
    if (Boolean(code) === Boolean(error) || [...link.searchParams.keys()].some(k => !['state','code','error'].includes(k)) || link.searchParams.getAll('code').length > 1 || link.searchParams.getAll('error').length > 1) return null;
    const target = new URL('/auth/callback', origin);
    target.searchParams.set('flow','google');
    target.searchParams.set('next', pending.next);
    if (code && CODE.test(code)) target.searchParams.set('code',code);
    else if (['access_denied','google'].includes(error)) target.searchParams.set('error',error);
    else return null;
    return target.toString();
  } catch { return null; }
}
module.exports = { getPending, finishOAuth };
