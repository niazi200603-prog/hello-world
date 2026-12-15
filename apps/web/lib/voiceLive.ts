import { supabase } from './supabase';
import { getCountryInfo, getLanguageInfo } from './helpers';

export type VoiceLiveMode = 'voice' | 'stream';

export interface VoiceRoomRow {
  id: string;
  host_id: string;
  title: string;
  language_code: string | null;
  topic: string | null;
  is_live: boolean;
  /** Mirrors `is_live` (migration 0004); either field may be filtered on. */
  status?: string | null;
  /** Stage state (migration 0004): who is on stage / has a hand up / is muted. */
  stage_user_ids?: string[] | null;
  raised_hand_ids?: string[] | null;
  muted_user_ids?: string[] | null;
  listener_count?: number | null;
  created_at?: string | null;
  host?: {
    id?: string;
    display_name: string;
    username: string;
    country_code?: string | null;
    avatar_url?: string | null;
    photo_url?: string | null;
    profile_photo_url?: string | null;
  } | null;
  participants?: VoiceRoomParticipantRow[] | null;
}

export interface VoiceRoomParticipantRow {
  id?: string;
  room_id?: string;
  user_id: string;
  seat_index: number | null;
  is_speaker: boolean;
  is_muted?: boolean | null;
  joined_at?: string | null;
  profiles?: {
    display_name: string;
    username?: string;
    country_code?: string | null;
    avatar_url?: string | null;
  } | null;
}

export interface LiveStreamRow {
  id: string;
  host_id: string;
  title: string;
  language_code: string | null;
  category: string | null;
  /** Create-modal topic (migration 0004); falls back to `category`. */
  topic?: string | null;
  is_live: boolean;
  /** Mirrors `is_live` (migration 0004). */
  status?: string | null;
  /** Stage state (migration 0004). */
  stage_user_ids?: string[] | null;
  raised_hand_ids?: string[] | null;
  muted_user_ids?: string[] | null;
  viewer_count?: number | null;
  created_at?: string | null;
  host?: {
    id?: string;
    display_name: string;
    username: string;
    country_code?: string | null;
    avatar_url?: string | null;
    photo_url?: string | null;
    profile_photo_url?: string | null;
  } | null;
}

export interface LiveCommentRow {
  id: string;
  stream_id: string;
  user_id: string;
  body: string;
  created_at: string;
  profiles?: { display_name: string; country_code?: string | null } | null;
}

export interface CallSessionRow {
  id: string;
  conversation_id: string;
  caller_id: string;
  callee_id: string;
  call_type: 'voice' | 'video';
  status: 'ringing' | 'active' | 'ended' | 'declined' | 'missed';
  started_at?: string | null;
  ended_at?: string | null;
  duration_seconds?: number | null;
}

export const VOICE_LANGUAGES = ['All', 'Urdu', 'English', 'Arabic', 'Chinese', 'Spanish', 'French'] as const;

export function languageMatchesFilter(languageLabel: string | null | undefined, filter: string): boolean {
  if (!filter || filter === 'All') return true;
  return (languageLabel || '').toLowerCase().includes(filter.toLowerCase());
}

export const LIVE_CARD_TINTS = ['bg-[#132A2E]', 'bg-[#2A152C]', 'bg-[#182038]'] as const;


/**
 * Local demo seed for the standalone demo routes (`/rooms/demo-…`, `/live/demo-…`).
 * List fetches NEVER fall back to these — empty DB means a clean real-only
 * empty state ("No voice room is live right now" / "No live stream is active right now").
 */
export const FALLBACK_VOICE_ROOMS: VoiceRoomRow[] = [
  {
    id: 'demo-voice-1',
    host_id: 'demo',
    title: 'English Speaking Practice — Let’s Talk!',
    language_code: 'en',
    topic: '# English Learning',
    is_live: true,
    listener_count: 128,
    host: { display_name: 'Sarah', username: 'sarah_en', country_code: 'US' },
    participants: [
      { user_id: 'demo-sp1', seat_index: 0, is_speaker: true, profiles: { display_name: 'Sarah', country_code: 'US' } },
      { user_id: 'demo-sp2', seat_index: 1, is_speaker: true, profiles: { display_name: 'Ali', country_code: 'PK' } },
      { user_id: 'demo-sp3', seat_index: 2, is_speaker: true, profiles: { display_name: 'Yuki', country_code: 'JP' } },
    ],
  },
  {
    id: 'demo-voice-2',
    host_id: 'demo',
    title: 'Urdu Chit-Chat Lounge',
    language_code: 'ur',
    topic: '# Chit-chat',
    is_live: true,
    listener_count: 86,
    host: { display_name: 'Ahmad', username: 'ahmad_pk', country_code: 'PK' },
    participants: [
      { user_id: 'demo-sp4', seat_index: 0, is_speaker: true, profiles: { display_name: 'Ahmad', country_code: 'PK' } },
      { user_id: 'demo-sp5', seat_index: 1, is_speaker: true, profiles: { display_name: 'Fatima', country_code: 'PK' } },
    ],
  },
  {
    id: 'demo-voice-3',
    host_id: 'demo',
    title: 'Sing & Chat — Music Night',
    language_code: 'en',
    topic: '# Music',
    is_live: true,
    listener_count: 54,
    host: { display_name: 'Minji', username: 'minji_kr', country_code: 'KR' },
    participants: [
      { user_id: 'demo-sp6', seat_index: 0, is_speaker: true, profiles: { display_name: 'Minji', country_code: 'KR' } },
    ],
  },
];

export const FALLBACK_LIVE_STREAMS: LiveStreamRow[] = [
  {
    id: 'demo-live-1',
    host_id: 'demo',
    title: 'Learn English through stories',
    language_code: 'en',
    category: 'Learning',
    is_live: true,
    viewer_count: 342,
    host: { display_name: 'Emma', username: 'emma_live', country_code: 'GB' },
  },
  {
    id: 'demo-live-2',
    host_id: 'demo',
    title: 'Korean ⇄ English conversation',
    language_code: 'ko',
    category: 'Conversation',
    is_live: true,
    viewer_count: 218,
    host: { display_name: 'Minji', username: 'minji_kr', country_code: 'KR' },
  },
  {
    id: 'demo-live-3',
    host_id: 'demo',
    title: 'Arabic pronunciation clinic',
    language_code: 'ar',
    category: 'Learning',
    is_live: true,
    viewer_count: 97,
    host: { display_name: 'Omar', username: 'omar_ar', country_code: 'SA' },
  },
  {
    id: 'demo-live-4',
    host_id: 'demo',
    title: 'Spanish travel phrases',
    language_code: 'es',
    category: 'Travel',
    is_live: true,
    viewer_count: 64,
    host: { display_name: 'Lucia', username: 'lucia_es', country_code: 'ES' },
  },
];

export function hostAvatarUrl(host: VoiceRoomRow['host'] | LiveStreamRow['host'] | null | undefined): string | null {
  if (!host) return null;
  return host.avatar_url || host.photo_url || host.profile_photo_url || null;
}

/* ------------------------------------------------------------------ */
/* Supabase fetchers with graceful fallback while migrating            */
/* ------------------------------------------------------------------ */

const ROOM_SELECT =
  'id, host_id, title, language_code, topic, is_live, status, stage_user_ids, raised_hand_ids, muted_user_ids, listener_count, created_at, host:profiles!voice_rooms_host_id_fkey(id, display_name, username, country_code, avatar_url), participants:voice_room_participants(user_id, seat_index, is_speaker, is_muted, profiles(display_name, username, country_code, avatar_url))';
const ROOM_SELECT_STAGE =
  'id, host_id, title, language_code, topic, is_live, status, stage_user_ids, raised_hand_ids, muted_user_ids, listener_count, created_at, host:profiles!voice_rooms_host_id_fkey(id, display_name, username, country_code, avatar_url)';
const ROOM_SELECT_CORE =
  'id, host_id, title, language_code, topic, is_live, created_at, host:profiles!voice_rooms_host_id_fkey(display_name, username, country_code)';

const STREAM_SELECT =
  'id, host_id, title, language_code, category, topic, is_live, status, stage_user_ids, raised_hand_ids, muted_user_ids, viewer_count, created_at, host:profiles!live_streams_host_id_fkey(id, display_name, username, country_code, avatar_url)';
const STREAM_SELECT_STAGE =
  'id, host_id, title, language_code, category, topic, is_live, status, stage_user_ids, raised_hand_ids, muted_user_ids, viewer_count, created_at, host:profiles!live_streams_host_id_fkey(id, display_name, username, country_code, avatar_url)';
const STREAM_SELECT_CORE =
  'id, host_id, title, language_code, category, is_live, viewer_count, created_at, host:profiles!live_streams_host_id_fkey(display_name, username, country_code)';

export async function fetchVoiceRooms(): Promise<VoiceRoomRow[]> {
  if (!supabase) return [];
  try {
    const extended = await supabase
      .from('voice_rooms')
      .select(ROOM_SELECT)
      .eq('is_live', true)
      .order('created_at', { ascending: false })
      .limit(50);
    if (!extended.error && extended.data) {
      return extended.data as unknown as VoiceRoomRow[];
    }
    const stage = await supabase
      .from('voice_rooms')
      .select(ROOM_SELECT_STAGE)
      .eq('is_live', true)
      .order('created_at', { ascending: false })
      .limit(50);
    if (!stage.error && stage.data) {
      return stage.data as unknown as VoiceRoomRow[];
    }
    const core = await supabase
      .from('voice_rooms')
      .select(ROOM_SELECT_CORE)
      .eq('is_live', true)
      .order('created_at', { ascending: false })
      .limit(50);
    if (core.data) return core.data as unknown as VoiceRoomRow[];
  } catch {
    // Real-only: never serve fake demo rooms from the list.
  }
  return [];
}

export async function fetchLiveStreams(): Promise<LiveStreamRow[]> {
  if (!supabase) return [];
  try {
    const extended = await supabase
      .from('live_streams')
      .select(STREAM_SELECT)
      .eq('is_live', true)
      .order('created_at', { ascending: false })
      .limit(50);
    if (!extended.error && extended.data) {
      return extended.data as unknown as LiveStreamRow[];
    }
    const stage = await supabase
      .from('live_streams')
      .select(STREAM_SELECT_STAGE)
      .eq('is_live', true)
      .order('created_at', { ascending: false })
      .limit(50);
    if (!stage.error && stage.data) {
      return stage.data as unknown as LiveStreamRow[];
    }
    const core = await supabase
      .from('live_streams')
      .select(STREAM_SELECT_CORE)
      .eq('is_live', true)
      .order('created_at', { ascending: false })
      .limit(50);
    if (core.data) return core.data as unknown as LiveStreamRow[];
  } catch {
    // Real-only: never serve fake demo streams from the list.
  }
  return [];
}

export async function fetchVoiceRoomById(id: string): Promise<VoiceRoomRow | null> {
  const demo = FALLBACK_VOICE_ROOMS.find((r) => r.id === id);
  if (demo) return demo;
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.from('voice_rooms').select(ROOM_SELECT).eq('id', id).maybeSingle();
    if (error || !data) {
      const stage = await supabase.from('voice_rooms').select(ROOM_SELECT_STAGE).eq('id', id).maybeSingle();
      if (!stage.error && stage.data) return stage.data as unknown as VoiceRoomRow;
      const core = await supabase.from('voice_rooms').select(ROOM_SELECT_CORE).eq('id', id).maybeSingle();
      if (core.error || !core.data) return null;
      return core.data as unknown as VoiceRoomRow;
    }
    return data as unknown as VoiceRoomRow;
  } catch {
    return null;
  }
}

export async function fetchLiveStreamById(id: string): Promise<LiveStreamRow | null> {
  const demo = FALLBACK_LIVE_STREAMS.find((s) => s.id === id);
  if (demo) return demo;
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.from('live_streams').select(STREAM_SELECT).eq('id', id).maybeSingle();
    if (error || !data) {
      const stage = await supabase.from('live_streams').select(STREAM_SELECT_STAGE).eq('id', id).maybeSingle();
      if (!stage.error && stage.data) return stage.data as unknown as LiveStreamRow;
      const core = await supabase.from('live_streams').select(STREAM_SELECT_CORE).eq('id', id).maybeSingle();
      if (core.error || !core.data) return null;
      return core.data as unknown as LiveStreamRow;
    }
    return data as unknown as LiveStreamRow;
  } catch {
    return null;
  }
}

export function hostFlag(host: VoiceRoomRow['host'] | LiveStreamRow['host'] | null | undefined): string {
  return getCountryInfo(host?.country_code).flag;
}

export function languageBadge(code: string | null | undefined): string {
  if (!code) return 'EN';
  return code.toUpperCase();
}

export function languageLabel(code: string | null | undefined): string {
  return getLanguageInfo(code).name;
}
