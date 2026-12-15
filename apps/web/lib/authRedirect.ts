export type PostAuthDestination = '/dashboard' | '/onboarding';

type ProfileRow = Record<string, unknown>;

/**
 * A profile counts as "onboarding completed" when both language fields are set.
 * `target_language` is the field name used by the onboarding flow; older rows
 * may use `learning_language` instead, so both are accepted.
 */
export function isOnboardingComplete(profile: ProfileRow | null | undefined): boolean {
  if (!profile) return false;
  const nativeLanguage = profile.native_language;
  const targetLanguage = profile.target_language ?? profile.learning_language;
  return (
    typeof nativeLanguage === 'string' &&
    nativeLanguage.trim().length > 0 &&
    typeof targetLanguage === 'string' &&
    targetLanguage.trim().length > 0
  );
}

/**
 * Looks up the signed-in user's `profiles` row and decides where to send them
 * after authentication: `/dashboard` when onboarding is already completed,
 * `/onboarding` for new or incomplete profiles.
 *
 * The first query selects the canonical `native_language` / `target_language`
 * columns. If the deployed schema predates those columns (PostgREST errors),
 * fall back to `select('*')` and read whatever language columns exist.
 */
// Structural type for the query calls this helper makes. Real Supabase
// clients are passed via a single cast at the call site (see
// `asPostAuthClient` below): the untyped client's PostgREST generics produce
// `GenericStringError` result rows that are incompatible with a structural
// `data` type, and unioning browser/server client types fails on their
// `from` signatures — so we accept a narrow shape and cast once, centrally.
interface ProfilesQueryBuilder {
  select(columns: string): {
    eq(column: string, value: string): {
      maybeSingle(): PromiseLike<{ data: ProfileRow | null; error: unknown }> & {
        catch: (...args: never[]) => unknown;
        finally: (...args: never[]) => unknown;
      };
    };
  };
}

interface UserLanguagesQueryBuilder {
  select(columns: string): {
    eq(column: string, value: string): PromiseLike<{ data: Array<{ is_native?: unknown }> | null }> & {
      catch: (...args: never[]) => unknown;
      finally: (...args: never[]) => unknown;
    };
  };
}

export interface PostAuthSupabaseClient {
  from(table: 'profiles'): ProfilesQueryBuilder;
  from(table: 'user_languages'): UserLanguagesQueryBuilder;
}

/** Cast any Supabase client (browser or server) to the shape used above. */
export function asPostAuthClient(client: unknown): PostAuthSupabaseClient {
  return client as PostAuthSupabaseClient;
}

export async function getPostAuthDestination(
  client: PostAuthSupabaseClient,
  userId: string
): Promise<PostAuthDestination> {
  const { data, error } = await client
    .from('profiles')
    .select('native_language, target_language')
    .eq('id', userId)
    .maybeSingle();

  if (!error && data) {
    return isOnboardingComplete(data as ProfileRow) ? '/dashboard' : '/onboarding';
  }

  if (!error && !data) {
    // No profile row yet — brand-new user.
    return '/onboarding';
  }

  // Fallback for schemas without native_language/target_language columns.
  const { data: fallback } = await client
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (isOnboardingComplete(fallback as ProfileRow | null)) return '/dashboard';

  // The signup wizard stores languages only in `user_languages`
  // ({ is_native: true } + a learning row). Treat a native + a
  // non-native entry as a completed profile.
  const { data: languages } = await client
    .from('user_languages')
    .select('is_native')
    .eq('user_id', userId);

  if (languages && languages.length >= 2) {
    const hasNative = languages.some((row) => row.is_native === true);
    const hasTarget = languages.some((row) => row.is_native === false);
    if (hasNative && hasTarget) return '/dashboard';
  }

  return '/onboarding';
}
