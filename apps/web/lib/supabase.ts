import { createBrowserClient } from '@supabase/ssr';
import { PERSISTENT_COOKIE_OPTIONS } from './supabase-cookie-options';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export const isSupabaseConfigured = Boolean(url && anonKey);

// Cookie-backed browser client (@supabase/ssr): sessions — and the PKCE code
// verifier needed by /auth/callback — live in cookies instead of localStorage,
// so the server (route handlers, middleware, dashboard page) can read the
// session with createServerClient using the same default storage key.
export const supabase = isSupabaseConfigured
  ? createBrowserClient(url!, anonKey!, {
      cookieOptions: PERSISTENT_COOKIE_OPTIONS,
    })
  : null;
