import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { asPostAuthClient, getPostAuthDestination } from './lib/authRedirect';
import { PERSISTENT_COOKIE_OPTIONS } from './lib/supabase-cookie-options';

const PROTECTED_DASHBOARD = '/dashboard';
const ONBOARDING = '/onboarding';
const LOGIN = '/login';

/**
 * Refreshes the Supabase auth session cookies on every request and guards the
 * onboarding-gated routes:
 *   - /dashboard requires a signed-in user AND a completed profile
 *     (`native_language` + `target_language` on the `profiles` row).
 *   - /onboarding requires a signed-in user; users who already completed
 *     onboarding are sent straight to /dashboard.
 * Profile-check failures fall through to the page itself, which re-checks
 * server-side, rather than blocking navigation on a transient DB error.
 */
export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: PERSISTENT_COOKIE_OPTIONS,
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet: Array<{ name: string; value: string; options: CookieOptions }>) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  // Refreshes an expired auth token cookie if needed; also validates the
  // session against the Supabase Auth server.
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { pathname } = request.nextUrl;
  const isDashboard = pathname === PROTECTED_DASHBOARD || pathname.startsWith(`${PROTECTED_DASHBOARD}/`);
  const isOnboarding = pathname === ONBOARDING || pathname.startsWith(`${ONBOARDING}/`);
  const isProfile = pathname === '/profile' || pathname.startsWith('/profile/');
  // Landing + auth entry pages: a user with a live (auto-refreshed) session
  // is sent straight into the app so they never have to sign in again.
  const isAuthEntryPage =
    pathname === '/' || pathname === '/login' || pathname === '/signup';

  // Redirects must carry over any refreshed session cookies collected in
  // `setAll` above, otherwise the refreshed token is lost on the next hop.
  const redirectPreservingCookies = (pathname: string) => {
    const url = request.nextUrl.clone();
    url.pathname = pathname;
    url.search = '';
    const redirectResponse = NextResponse.redirect(url);
    response.cookies.getAll().forEach((cookie) => {
      redirectResponse.cookies.set(cookie);
    });
    return redirectResponse;
  };

  if ((isDashboard || isOnboarding || isProfile) && !user) {
    return redirectPreservingCookies(LOGIN);
  }

  if ((isDashboard || isOnboarding || isAuthEntryPage || isProfile) && user) {
    const destination = await getPostAuthDestination(asPostAuthClient(supabase), user.id);
    const onboardingComplete = destination === PROTECTED_DASHBOARD;

    if (!onboardingComplete && (isDashboard || isAuthEntryPage)) {
      return redirectPreservingCookies(ONBOARDING);
    }

    if (onboardingComplete && (isOnboarding || isAuthEntryPage)) {
      return redirectPreservingCookies(PROTECTED_DASHBOARD);
    }
    // /profile itself only requires a signed-in user (middleware already
    // bounced anonymous visitors to /login above); incomplete-onboarding
    // users without a profile row see a graceful placeholder on the page.
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public assets (images, fonts, etc.)
     * Feel free to modify this pattern to include more paths.
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)',
  ],
};
