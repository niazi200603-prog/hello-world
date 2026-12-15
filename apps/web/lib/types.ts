import type { Proficiency } from '@helloworld/shared';

export interface ProfileRow {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  country_code: string | null;
  birth_date: string | null;
  visibility: 'public' | 'private';
  membership: 'free' | 'vip';
  is_admin: boolean;
  /** HelloTalk profile extensions (migration 20261216 / 0002 fallbacks). */
  gender?: string | null;
  city?: string | null;
  birthday?: string | null;
  show_age?: boolean | null;
  show_city?: boolean | null;
  show_country?: boolean | null;
  avatar_url?: string | null;
  photo_url?: string | null;
  profile_photo_url?: string | null;
  /** Canonical language columns (migration 0002); present on most rows. */
  native_language?: string | null;
  target_language?: string | null;
  learning_language?: string | null;
}

export interface UserLanguageRow {
  id?: string;
  user_id?: string;
  language_code: string;
  proficiency: Proficiency;
  is_native: boolean;
  learning_goal?: string | null;
}

export interface InterestRow {
  id: string;
  name: string;
}

export interface PartnerProfile {
  id: string;
  username: string;
  display_name: string;
  bio: string;
  country_code: string | null;
  birth_date: string | null;
  show_age?: boolean | null;
  gender?: string | null;
  avatar_url?: string | null;
  membership: 'free' | 'vip';
  created_at?: string | null;
  user_languages: UserLanguageRow[];
  user_interests: { interest_id: string; interests?: { name: string } | null }[];
}

export interface PartnerRequestRow {
  id: string;
  sender_id: string;
  recipient_id: string;
  intro_message: string;
  status: 'pending' | 'accepted' | 'declined';
  created_at: string;
  sender?: { display_name: string; username: string; country_code: string | null } | null;
  recipient?: { display_name: string; username: string; country_code: string | null } | null;
}

export interface ConversationPreview {
  id: string;
  is_group: boolean;
  title: string | null;
  updated_at: string;
  partner: {
    id: string;
    display_name: string;
    username: string;
    country_code: string | null;
    avatar_url?: string | null;
    photo_url?: string | null;
    profile_photo_url?: string | null;
  } | null;
}

export interface MessageRow {
  id: string;
  conversation_id: string;
  sender_id: string;
  message_type?: 'text' | 'image' | 'video' | 'audio' | 'file' | 'system';
  body: string | null;
  media_path?: string | null;
  created_at: string;
  message_corrections?: {
    id: string;
    original_text: string;
    corrected_text: string;
    explanation: string | null;
  }[];
}

export interface MomentRow {
  id: string;
  author_id: string;
  language_code: string | null;
  body: string;
  visibility: 'public' | 'followers';
  created_at: string;
  is_pinned?: boolean;
  image_url?: string | null;
  /** Poll moment (migration 0004): question + 2–4 option labels (`jsonb` column). */
  poll_question?: string | null;
  poll_options?: unknown;
  profiles?: {
    id?: string;
    display_name: string;
    username: string;
    country_code: string | null;
    avatar_url?: string | null;
    native_language?: string | null;
    target_language?: string | null;
  } | null;
  moment_likes?: { user_id: string }[];
  /** Live poll votes (migration 0004) — percentages derive from these rows. */
  moment_poll_votes?: { user_id: string; option_index: number }[];
  comments?: {
    id: string;
    author_id?: string;
    body: string;
    is_correction: boolean;
    created_at: string;
    profiles?: { display_name: string; username: string } | null;
  }[];
}

export type NotificationType =
  | 'like'
  | 'comment'
  | 'follow'
  | 'voice_room'
  | 'live_stream'
  | 'message'
  | 'call';

export interface NotificationRow {
  id: string;
  user_id: string;
  actor_id: string | null;
  type: NotificationType | string;
  reference_id: string | null;
  title: string;
  body: string;
  is_read: boolean;
  created_at: string;
  actor?: {
    id?: string;
    display_name: string;
    username?: string | null;
    country_code?: string | null;
    avatar_url?: string | null;
  } | null;
}

export interface VocabRow {
  id: string;
  language_code: string | null;
  term: string;
  translation: string;
  example_sentence: string | null;
  mastery_level: number;
  created_at: string;
}

export interface UserSettingsRow {
  user_id: string;
  online_status_visible: boolean;
  read_receipts: boolean;
  allow_messages_from: 'everyone' | 'followers' | 'nobody';
  theme: 'light' | 'dark' | 'system';
}

/** Row served by the /profile/[id] page (profiles + joined languages/interests). */
export interface PublicProfileRow {
  id: string;
  username: string;
  display_name: string;
  bio: string | null;
  country_code: string | null;
  birth_date: string | null;
  /** Alias of birth_date added by migration 20261216 (falls back gracefully). */
  birthday?: string | null;
  /** `false` hides the calculated age everywhere on this profile. Default true. */
  show_age?: boolean | null;
  membership: 'free' | 'vip';
  is_admin?: boolean;
  created_at: string | null;
  gender?: string | null;
  city?: string | null;
  headline?: string | null;
  avatar_url?: string | null;
  photo_url?: string | null;
  profile_photo_url?: string | null;
  avatar_path?: string | null;
  native_language?: string | null;
  target_language?: string | null;
  learning_language?: string | null;
  proficiency_level?: number | null;
  user_languages?: UserLanguageRow[] | null;
  user_interests?: { interest_id: string; interests?: { name: string } | null }[] | null;
}

export interface ReportRow {
  id: string;
  reporter_id: string;
  target_user_id: string | null;
  reason: string;
  details: string | null;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  created_at: string;
}
