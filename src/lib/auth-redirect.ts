// Shared allowlist: no user-controlled external or arbitrary application redirects.
const DASHBOARD = '/dashboard';
const BILLING_PATHS = new Set(
  ['pro', 'business'].flatMap(plan => ['month', 'year'].map(interval =>
    `/abonnement?checkout=${plan}&interval=${interval}`)),
);

export function safeAuthNext(value: unknown): string {
  return typeof value === 'string' && BILLING_PATHS.has(value) ? value : DASHBOARD;
}

export function authCallbackUrl(origin: string, next: unknown, flow: 'google' | 'email'): string {
  const url = new URL('/auth/callback', origin);
  url.searchParams.set('next', safeAuthNext(next));
  if (flow === 'google') url.searchParams.set('flow', 'google');
  return url.toString();
}

export function authFailurePath(next: unknown, reason: 'google' | 'validation' | 'google_cancelled'): string {
  const params = new URLSearchParams({ erreur: reason });
  const destination = safeAuthNext(next);
  if (destination !== DASHBOARD) params.set('next', destination);
  return `/connexion?${params.toString()}`;
}

export function postAuthPath(next: unknown, onboardingStatus: unknown): string {
  const destination = safeAuthNext(next);
  if (destination !== DASHBOARD && onboardingStatus !== 'completed' && onboardingStatus !== 'skipped') {
    return `/bienvenue?${new URLSearchParams({ next: destination }).toString()}`;
  }
  return destination;
}
