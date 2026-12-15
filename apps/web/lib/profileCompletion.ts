import type { PublicProfileRow, UserLanguageRow } from './types';

export interface ProfileCompletionInput {
  avatarUrl?: string | null;
  bio?: string | null;
  city?: string | null;
  birthDate?: string | null;
  nativeLanguage?: boolean;
  targetLanguage?: boolean;
  interestsCount?: number;
}

/**
 * Profile completion percentage (0–100) shown to the owner as
 * `Profile 70% Complete · Complete now →` when it is below 100%.
 * Calculated from avatar, bio, city, native language, target language,
 * birthday, and interests — each worth an equal share.
 */
export function calculateProfileCompletion(
  profile: PublicProfileRow | null | undefined,
  userLanguages: UserLanguageRow[] = []
): number {
  const langs = userLanguages.length > 0 ? userLanguages : profile?.user_languages || [];
  const interestsCount =
    profile?.user_interests?.length ?? 0;

  const avatarUrl =
    profile?.avatar_url || profile?.photo_url || profile?.profile_photo_url || null;
  const birthDate = profile?.birthday || profile?.birth_date || null;

  const checks: boolean[] = [
    Boolean(avatarUrl),
    Boolean((profile?.bio || '').trim()),
    Boolean((profile?.city || '').trim()),
    langs.some((l) => l.is_native),
    langs.some((l) => !l.is_native),
    Boolean(birthDate),
    interestsCount > 0,
  ];

  const done = checks.filter(Boolean).length;
  return Math.round((done / checks.length) * 100);
}
