import type { MomentRow, PublicProfileRow } from './types';
import { computeStreak, todayDateKey } from './helpers';

type Client = {
  from(table: string): any;
  rpc(fn: string, args?: Record<string, unknown>): Promise<{ data: unknown; error: unknown }>;
};

const PROFILE_20261216 =
  'id, username, display_name, bio, country_code, birth_date, birthday, show_age, membership, is_admin, created_at, gender, city, headline, avatar_url, photo_url, profile_photo_url, avatar_path, native_language, target_language, learning_language, proficiency_level, user_languages(language_code, proficiency, is_native, learning_goal), user_interests(interest_id, interests(name))';
const PROFILE_EXTENDED =
  'id, username, display_name, bio, country_code, birth_date, membership, is_admin, created_at, gender, city, headline, avatar_url, photo_url, profile_photo_url, avatar_path, native_language, target_language, learning_language, proficiency_level, user_languages(language_code, proficiency, is_native, learning_goal), user_interests(interest_id, interests(name))';
const PROFILE_CORE =
  'id, username, display_name, bio, country_code, birth_date, membership, is_admin, created_at, avatar_path, user_languages(language_code, proficiency, is_native, learning_goal), user_interests(interest_id, interests(name))';

export async function fetchPublicProfile(client: Client, userId: string) {
  // Try the newest schema first (birthday/show_age), then fall back gracefully
  // while the 20261216 migration is still being applied.
  const latest = await client.from('profiles').select(PROFILE_20261216).eq('id', userId).maybeSingle();
  if (!latest.error && latest.data) return latest.data as PublicProfileRow;
  const extended = await client.from('profiles').select(PROFILE_EXTENDED).eq('id', userId).maybeSingle();
  if (!extended.error && extended.data) return extended.data as PublicProfileRow;
  const core = await client.from('profiles').select(PROFILE_CORE).eq('id', userId).maybeSingle();
  if (!core.error && core.data) return core.data as PublicProfileRow;
  return null;
}

const MOMENTS_EXTENDED =
  'id, author_id, language_code, body, visibility, created_at, is_pinned, image_url, profiles(id, display_name, username, country_code), moment_likes(user_id), comments(id, body, is_correction, created_at, profiles(id, display_name, username))';
const MOMENTS_CORE =
  'id, author_id, language_code, body, visibility, created_at, profiles(id, display_name, username, country_code), moment_likes(user_id), comments(id, body, is_correction, created_at, profiles(id, display_name, username))';

export async function fetchUserMoments(client: Client, userId: string) {
  const extended = await client
    .from('moments')
    .select(MOMENTS_EXTENDED)
    .eq('author_id', userId)
    .is('deleted_at', null)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(50);
  if (!extended.error && extended.data) return extended.data as MomentRow[];
  const core = await client
    .from('moments')
    .select(MOMENTS_CORE)
    .eq('author_id', userId)
    .is('deleted_at', null)
    .order('created_at', { ascending: false })
    .limit(50);
  if (!core.error && core.data) return core.data as MomentRow[];
  return [];
}

export async function fetchProfileLikes(client: Client, profileId: string) {
  const { data, error } = await client.from('profile_likes').select('liker_id').eq('profile_id', profileId);
  if (error || !data) return { count: 0, likers: [] as string[] };
  const likers = (data as { liker_id: string }[]).map((r) => r.liker_id);
  return { count: likers.length, likers };
}

export async function fetchFollows(client: Client, profileId: string, viewerId: string | null) {
  const [followingRes, followersRes] = await Promise.all([
    client.from('follows').select('followed_id').eq('follower_id', profileId),
    client.from('follows').select('follower_id').eq('followed_id', profileId),
  ]);
  const following = followingRes.data ? (followingRes.data as { followed_id: string }[]).length : 0;
  const followers = followersRes.data ? (followersRes.data as { follower_id: string }[]).length : 0;
  let isFollowing = false;
  if (viewerId && viewerId !== profileId && followersRes.data) {
    isFollowing = (followersRes.data as { follower_id: string }[]).some((r) => r.follower_id === viewerId);
  }
  return { following, followers, isFollowing };
}

export async function fetchDailyDates(client: Client, userId: string) {
  const { data, error } = await client
    .from('daily_activity')
    .select('activity_date')
    .eq('user_id', userId)
    .order('activity_date', { ascending: false })
    .limit(400);
  if (error || !data) return [] as string[];
  return (data as { activity_date: string }[]).map((r) => String(r.activity_date).slice(0, 10));
}

export function calculateStreak(dates: string[]): number {
  return computeStreak(dates);
}

export async function recordDailyActivity(client: Client, userId: string) {
  const today = todayDateKey();
  await client.from('daily_activity').upsert({ user_id: userId, activity_date: today }, { onConflict: 'user_id,activity_date', ignoreDuplicates: true });
}
