import type { CookieOptionsWithName } from '@supabase/ssr';

/**
 * One-year persistent session cookies.
 *
 * `@supabase/ssr` signs sessions into cookies; by default those cookies are
 * session-scoped (no `maxAge`) and mainly rely on the auth storage API to
 * keep them alive. Setting an explicit long-lived `maxAge` (365 days) makes
 * the persisted session survive browser restarts, tab closes and mobile PWA
 * relaunches. The access token inside is still short-lived — it is refreshed
 * automatically (browser client auto-refresh + middleware `getUser()`), and
 * the long-lived refresh token stored alongside it is what keeps the user
 * signed in until they explicitly log out (`supabase.auth.signOut()`).
 *
 * This single object is shared by the browser client, the server client and
 * the middleware client so every code path writes identical cookie options.
 */
export const PERSISTENT_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const PERSISTENT_COOKIE_OPTIONS: CookieOptionsWithName = {
  maxAge: PERSISTENT_COOKIE_MAX_AGE,
  path: '/',
  sameSite: 'lax',
};
