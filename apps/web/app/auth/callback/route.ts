import { NextResponse, type NextRequest } from 'next/server';
import { createClient } from '../../../lib/supabase-server';
import { asPostAuthClient, getPostAuthDestination } from '../../../lib/authRedirect';

/**
 * OAuth (Google/Facebook) + email-confirmation callback.
 *
 * All `signInWithOAuth` calls redirect here (`redirectTo:
 * ${window.location.origin}/auth/callback`) so the PKCE `code` is exchanged
 * for a session on the server first — the session cookies are set before any
 * page renders, so server components/middleware can read them immediately.
 * The user is then routed to /dashboard or /onboarding based on their
 * `profiles` row (native_language + target_language).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get('code');
  const next = searchParams.get('next');

  // Only allow same-site relative redirects (e.g. /onboarding).
  const isSafeNext = next?.startsWith('/') && !next.startsWith('//');

  if (code) {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error && data.user) {
      const destination = isSafeNext ? next : await getPostAuthDestination(asPostAuthClient(supabase), data.user.id);
      return NextResponse.redirect(`${origin}${destination}`);
    }
  }

  // Missing/invalid code (expired, already used, or OAuth was cancelled):
  // send the user back to login with a visible error.
  const errorUrl = new URL('/login', origin);
  errorUrl.searchParams.set('error', 'auth_callback_failed');
  errorUrl.searchParams.set(
    'message',
    'Could not complete sign-in. Please try again.'
  );
  return NextResponse.redirect(errorUrl);
}
