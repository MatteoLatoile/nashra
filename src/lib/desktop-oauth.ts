import { randomBytes } from 'node:crypto';

export function desktopOAuthResponse(url: URL): Response {
  const state = url.searchParams.get('desktop_state') ?? '';
  const code = url.searchParams.get('code') ?? '';
  const cancelled = url.searchParams.get('error') === 'access_denied' || url.searchParams.get('error_code') === 'access_denied';
  const hasError = url.searchParams.has('error') || url.searchParams.has('error_code');
  const validState = /^[a-f0-9]{32}$/.test(state);
  const validCode = /^[a-zA-Z0-9._~-]{1,512}$/.test(code);
  const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
  if (!validState) return new Response('Retour invalide. Relancez Nashra.', { status: 400, headers });
  const link = new URL('nashra://oauth/callback');
  link.searchParams.set('state', state);
  if (validCode && !hasError) link.searchParams.set('code', code);
  else link.searchParams.set('error', cancelled ? 'access_denied' : 'google');
  const href = link.toString().replaceAll('&', '&amp;');
  const nonce = randomBytes(18).toString('base64');
  return new Response(`<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Retour vers Nashra</title><style nonce="${nonce}">body{background:#101112;color:#eee;font:17px system-ui;display:grid;place-items:center;min-height:95vh;margin:0}main{max-width:420px;padding:32px;text-align:center}a{display:inline-block;background:#e9e9e9;color:#151515;border-radius:10px;padding:14px 24px;text-decoration:none;font-weight:700}p{line-height:1.5;color:#bbb}</style></head><body><main><h1>Retour vers Nashra</h1><p>Revenez dans votre application Windows pour terminer la connexion. Si votre navigateur demande une confirmation, choisissez Ouvrir Nashra.</p><a id="open" href="${href}">Ouvrir Nashra</a><p>Vous pourrez fermer cette page après le retour dans l'application.</p></main><script nonce="${nonce}">location.href = document.getElementById('open').href;</script></body></html>`, { headers: { ...headers, 'Content-Security-Policy': `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'` } });
}
