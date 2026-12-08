import { NextResponse, type NextRequest } from 'next/server';
import { desktopOAuthResponse } from '@/lib/desktop-oauth';
import { createClient } from '@/lib/supabase/server';
import { isSupabaseConfigured } from '@/lib/supabase/config';
import { authFailurePath, postAuthPath, safeAuthNext } from '@/lib/auth-redirect';

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get('code');
  const next = safeAuthNext(url.searchParams.get('next'));
  const google = url.searchParams.get('flow') === 'google';
  const providerError = url.searchParams.get('error');
  const errorCode = url.searchParams.get('error_code');
  const failure = google ? 'google' : 'validation';
  // External browser returns only the short-lived PKCE code to the desktop.
  // The actual exchange is performed by the original Electron cookie jar.
  if (google && url.searchParams.has('desktop_state')) return desktopOAuthResponse(url);
  const redirectTo = (path: string) => NextResponse.redirect(new URL(path, url.origin), {
    headers: { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' },
  });

  if (providerError || errorCode) {
    const cancelled = providerError === 'access_denied' || errorCode === 'access_denied';
    return redirectTo(authFailurePath(next, google && cancelled ? 'google_cancelled' : failure));
  }
  if (!isSupabaseConfigured() || !code) return redirectTo(authFailurePath(next, failure));

  try {
    const supabase = await createClient();
    // The existing SSR client writes PKCE session cookies. Never create a second user manually.
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.session || !data.user) return redirectTo(authFailurePath(next, failure));
    return redirectTo(postAuthPath(next, data.user.user_metadata?.nashra_onboarding_status));
  } catch {
    // Do not expose provider errors, authorization codes or tokens in a URL or the UI.
    return redirectTo(authFailurePath(next, failure));
  }
}
