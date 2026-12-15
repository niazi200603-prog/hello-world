'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AudioLines, Eye, Headphones, Mic, Plus, Video, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { notifyFollowersOfLive } from '../lib/notifications';
import { getCountryInfo } from '../lib/helpers';
import {
  LIVE_CARD_TINTS,
  VOICE_LANGUAGES,
  fetchLiveStreams,
  fetchVoiceRooms,
  hostAvatarUrl,
  hostFlag,
  languageBadge,
  languageLabel,
  languageMatchesFilter,
  type LiveStreamRow,
  type VoiceLiveMode,
  type VoiceRoomRow,
} from '../lib/voiceLive';
import Avatar from './Avatar';

interface VoiceLiveTabProps {
  currentUserId: string;
  currentUserName?: string;
  /** Starting mode when mounted (Dashboard sub-nav: Voice Rooms / Live Streams). */
  initialMode?: VoiceLiveMode;
  onNotify: (msg: string, isError?: boolean) => void;
}

const CREATE_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'ur', label: 'Urdu' },
  { code: 'ar', label: 'Arabic' },
  { code: 'zh', label: 'Chinese' },
  { code: 'es', label: 'Spanish' },
  { code: 'fr', label: 'French' },
];

const ROOM_TOPICS = ['# English Learning', '# Chit-chat', '# Music', '# Conversation', '# Culture'];

function EqualizerBars() {
  return (
    <span className="inline-flex h-4 items-end gap-[3px]" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <span
          key={i}
          className="w-[3px] origin-bottom animate-ht-eq rounded-full bg-emerald-400"
          style={{ height: '100%', animationDelay: `${i * 0.15}s`, animationDuration: `${0.7 + i * 0.12}s` }}
        />
      ))}
    </span>
  );
}

function VoiceRoomCard({ room, onOpen }: { room: VoiceRoomRow; onOpen: () => void }) {
  const speakers = (room.participants || []).filter((p) => p.is_speaker);
  const seats = Array.from({ length: 6 });
  const listenerCount = room.listener_count ?? speakers.length + 3;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="w-full rounded-3xl bg-gradient-to-br from-[#2A1E5C] to-[#1A1A22] p-4 text-left shadow-lg shadow-black/30 ring-1 ring-white/5 transition hover:ring-indigo-400/40"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="rounded-md bg-[#6C5CE7] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-white">
            {languageBadge(room.language_code)}
          </span>
          <EqualizerBars />
        </div>
        <span className="rounded-full bg-black/35 px-2.5 py-1 text-[11px] font-semibold tabular-nums text-zinc-200">
          {listenerCount} listening
        </span>
      </div>

      {room.topic ? (
        <span className="mt-3 inline-block rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-indigo-100">
          {room.topic}
        </span>
      ) : null}

      <h3 className="mt-2 line-clamp-2 text-[15px] font-bold leading-snug text-white">{room.title}</h3>

      <div className="mt-3 flex items-end justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2">
          <Avatar
            name={room.host?.display_name || 'Host'}
            avatarUrl={hostAvatarUrl(room.host)}
            countryFlag={hostFlag(room.host)}
            size={36}
          />
          <span className="min-w-0">
            <span className="block truncate text-[13px] font-bold text-white">
              {room.host?.display_name || 'Host'}
            </span>
            <span className="block text-[11px] text-zinc-400">
              {languageLabel(room.language_code)} · Host
            </span>
          </span>
        </span>

        <span className="flex shrink-0 -space-x-1.5" aria-label={`${speakers.length} of 6 seats filled`}>
          {seats.map((_, seatIdx) => {
            const speaker = speakers.find((p) => p.seat_index === seatIdx) || speakers[seatIdx];
            if (speaker) {
              return (
                <Avatar
                  key={seatIdx}
                  name={speaker.profiles?.display_name || 'Speaker'}
                  avatarUrl={speaker.profiles?.avatar_url || null}
                  countryFlag={getCountryInfo(speaker.profiles?.country_code).flag}
                  size={30}
                  className="ring-2 ring-[#1A1A22]"
                />
              );
            }
            return (
              <span
                key={seatIdx}
                className="inline-flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full border border-dashed border-white/25 bg-white/5 text-sm font-bold text-zinc-400 ring-2 ring-[#1A1A22]"
                aria-hidden="true"
              >
                +
              </span>
            );
          })}
        </span>
      </div>
    </button>
  );
}

function LiveStreamCard({ stream, index, onOpen }: { stream: LiveStreamRow; index: number; onOpen: () => void }) {
  const tint = LIVE_CARD_TINTS[index % LIVE_CARD_TINTS.length];
  const langCode = languageBadge(stream.language_code);
  const isExchange = stream.title.toLowerCase().includes('⇄');

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`w-full rounded-3xl ${tint} p-3.5 text-left shadow-lg shadow-black/25 ring-1 ring-white/5 transition hover:ring-white/20`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="rounded-md bg-[#6C5CE7] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-white">
          {isExchange && langCode !== 'EN' ? `${langCode} ⇄ EN` : langCode}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <AudioLines size={14} className="text-emerald-400" aria-hidden="true" />
          {stream.category ? (
            <span className="rounded-full bg-black/35 px-2 py-0.5 text-[10px] font-bold text-zinc-100">
              {stream.category}
            </span>
          ) : null}
        </span>
      </div>

      <div className="mt-4 flex justify-center">
        <Avatar
          name={stream.host?.display_name || 'Live host'}
          avatarUrl={hostAvatarUrl(stream.host)}
          countryFlag={hostFlag(stream.host)}
          size={72}
        />
      </div>

      <div className="mt-2.5 text-center">
        <div className="truncate text-sm font-bold text-white">{stream.host?.display_name || 'Live host'}</div>
        <div className="mt-0.5 line-clamp-2 min-h-8 text-xs leading-snug text-zinc-300">{stream.title}</div>
        <div className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums text-zinc-400">
          <Eye size={13} /> {stream.viewer_count ?? 0} watching
        </div>
      </div>
    </button>
  );
}

export default function VoiceLiveTab({ currentUserId, currentUserName, initialMode, onNotify }: VoiceLiveTabProps) {
  const router = useRouter();
  const [mode, setMode] = useState<VoiceLiveMode>(initialMode ?? 'voice');
  const [langFilter, setLangFilter] = useState<string>('All');
  const [rooms, setRooms] = useState<VoiceRoomRow[]>([]);
  const [streams, setStreams] = useState<LiveStreamRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createTitle, setCreateTitle] = useState('');
  const [createLang, setCreateLang] = useState('en');
  const [createTopic, setCreateTopic] = useState(ROOM_TOPICS[0]);
  const [createCategory, setCreateCategory] = useState('Learning');

  const load = useCallback(async () => {
    setLoading(true);
    const [roomRes, streamRes] = await Promise.all([fetchVoiceRooms(), fetchLiveStreams()]);
    setRooms(roomRes);
    setStreams(streamRes);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!supabase) return;
    // Capture narrowed client: `supabase` is a module-level nullable import, so
    // TS loses narrowing inside the cleanup closure below.
    const client = supabase;
    const channel = client
      .channel('voice-live-home')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'voice_rooms' }, () => void load())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'live_streams' }, () => void load())
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [load]);

  const filteredRooms = useMemo(
    () => rooms.filter((r) => languageMatchesFilter(languageLabel(r.language_code), langFilter)),
    [rooms, langFilter]
  );
  const filteredStreams = useMemo(
    () => streams.filter((s) => languageMatchesFilter(languageLabel(s.language_code), langFilter)),
    [streams, langFilter]
  );

  async function handleCreate() {
    const title = createTitle.trim();
    if (!title) {
      onNotify(mode === 'voice' ? 'Give your voice room a title.' : 'Give your stream a title.', true);
      return;
    }
    setCreating(true);
    try {
      if (!supabase) throw new Error('unavailable');
      if (mode === 'voice') {
        // Extended insert (0004: `status` mirrors `is_live`, host starts on
        // stage). Falls back to the pre-0004 core columns; the client fan-out
        // runs ONLY when the core insert succeeded, so post-0004 users never
        // get double follower notifications from the DB trigger + client.
        const extended = await supabase
          .from('voice_rooms')
          .insert({
            host_id: currentUserId,
            title,
            language_code: createLang,
            topic: createTopic,
            is_live: true,
            status: 'live',
            stage_user_ids: [currentUserId],
          })
          .select('id')
          .single();
        let newId: string;
        if (!extended.error && extended.data) {
          newId = (extended.data as { id: string }).id;
        } else {
          const core = await supabase
            .from('voice_rooms')
            .insert({ host_id: currentUserId, title, language_code: createLang, topic: createTopic, is_live: true })
            .select('id')
            .single();
          if (core.error || !core.data) throw core.error ?? new Error('create failed');
          newId = (core.data as { id: string }).id;
          void notifyFollowersOfLive(currentUserId, currentUserName || 'Someone you follow', 'voice_room', newId, title);
        }
        setShowCreate(false);
        onNotify('Voice room is live!');
        router.push(`/rooms/${newId}`);
      } else {
        const extended = await supabase
          .from('live_streams')
          .insert({
            host_id: currentUserId,
            title,
            language_code: createLang,
            category: createCategory,
            topic: createCategory,
            is_live: true,
            status: 'live',
            stage_user_ids: [currentUserId],
          })
          .select('id')
          .single();
        let newId: string;
        if (!extended.error && extended.data) {
          newId = (extended.data as { id: string }).id;
        } else {
          const core = await supabase
            .from('live_streams')
            .insert({ host_id: currentUserId, title, language_code: createLang, category: createCategory, is_live: true })
            .select('id')
            .single();
          if (core.error || !core.data) throw core.error ?? new Error('create failed');
          newId = (core.data as { id: string }).id;
          void notifyFollowersOfLive(currentUserId, currentUserName || 'Someone you follow', 'live_stream', newId, title);
        }
        setShowCreate(false);
        onNotify('You are live!');
        router.push(`/live/${newId}`);
      }
    } catch {
      // Tables still migrating (or offline): open a local stage instead of failing.
      const tempId = `${mode === 'voice' ? 'voice' : 'live'}-${Date.now()}`;
      setShowCreate(false);
      if (mode === 'voice') {
        router.push(`/rooms/${tempId}?title=${encodeURIComponent(title)}&lang=${createLang}&topic=${encodeURIComponent(createTopic)}&host=${encodeURIComponent(currentUserName || 'You')}`);
      } else {
        router.push(`/live/${tempId}?title=${encodeURIComponent(title)}&lang=${createLang}&host=${encodeURIComponent(currentUserName || 'You')}`);
      }
    } finally {
      setCreating(false);
    }
  }


  return (
    <div className="relative min-h-[60vh] bg-[#0F0F13] pb-24 text-white">
      <div className="flex items-center justify-between gap-3 px-4 pt-4">
        <div className="flex gap-1 rounded-full bg-[#1A1A22] p-1" role="tablist" aria-label="Voice or Live">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'voice'}
            onClick={() => setMode('voice')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-bold transition ${
              mode === 'voice' ? 'bg-[#6C5CE7] text-white shadow' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Headphones size={15} /> Voice
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'stream'}
            onClick={() => setMode('stream')}
            className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-[13px] font-bold transition ${
              mode === 'stream' ? 'bg-[#6C5CE7] text-white shadow' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <Video size={15} /> Live
          </button>
        </div>
        <span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[11px] font-bold text-emerald-300 sm:inline-flex">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
          {mode === 'voice' ? `${filteredRooms.length} rooms` : `${filteredStreams.length} live`}
        </span>
      </div>

      <div className="mt-3 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {VOICE_LANGUAGES.map((lang) => (
          <button
            key={lang}
            type="button"
            onClick={() => setLangFilter(lang)}
            aria-pressed={langFilter === lang}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-bold transition ${
              langFilter === lang
                ? 'bg-[#6C5CE7] text-white'
                : 'bg-[#1A1A22] text-zinc-400 ring-1 ring-white/5 hover:text-white'
            }`}
          >
            {lang}
          </button>
        ))}
      </div>

      <div className="px-4 pt-3">
        {loading ? (
          <p className="py-10 text-center text-sm text-zinc-500">Loading…</p>
        ) : mode === 'voice' ? (
          filteredRooms.length === 0 ? (
            <div className="rounded-3xl bg-[#1A1A22] px-4 py-10 text-center">
              <p className="text-sm font-semibold text-white">No voice room is live right now</p>
              <p className="mt-1 text-xs text-zinc-400">Tap 🎙️ below to start the first one.</p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {filteredRooms.map((room) => (
                <VoiceRoomCard key={room.id} room={room} onOpen={() => router.push(`/rooms/${room.id}`)} />
              ))}
            </div>
          )
        ) : filteredStreams.length === 0 ? (
          <div className="rounded-3xl bg-[#1A1A22] px-4 py-10 text-center">
            <p className="text-sm font-semibold text-white">No live stream is active right now</p>
            <p className="mt-1 text-xs text-zinc-400">Tap 📹 below to go live.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            {filteredStreams.map((stream, idx) => (
              <LiveStreamCard key={stream.id} stream={stream} index={idx} onOpen={() => router.push(`/live/${stream.id}`)} />
            ))}
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => setShowCreate(true)}
        aria-label={mode === 'voice' ? 'Create voice room' : 'Go live'}
        className="fixed bottom-24 right-4 z-40 inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#6C5CE7] text-white shadow-xl shadow-indigo-950/50 transition hover:bg-[#5B46F6] active:scale-95"
      >
        {mode === 'voice' ? <span className="text-2xl leading-none" aria-hidden="true">🎙️</span> : <span className="text-2xl leading-none" aria-hidden="true">📹</span>}
      </button>


      {showCreate ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label={mode === 'voice' ? 'Create voice room' : 'Go live'}>
          <div className="w-full max-w-md animate-ht-fade-up rounded-3xl bg-[#1A1A22] p-5 text-white shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">{mode === 'voice' ? 'Create Voice Room' : 'Go Live'}</h2>
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                aria-label="Close"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#262630] text-zinc-300 transition hover:text-white"
              >
                <X size={16} />
              </button>
            </div>

            <label className="mt-4 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="vl-title">
              Title
            </label>
            <input
              id="vl-title"
              value={createTitle}
              onChange={(e) => setCreateTitle(e.target.value)}
              placeholder={mode === 'voice' ? 'e.g. English speaking practice' : 'e.g. Live Q&A with native speakers'}
              maxLength={120}
              className="mt-1.5 w-full rounded-2xl border border-white/10 bg-[#262630] px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#6C5CE7]"
            />

            <label className="mt-4 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="vl-lang">
              Language
            </label>
            <select
              id="vl-lang"
              value={createLang}
              onChange={(e) => setCreateLang(e.target.value)}
              className="mt-1.5 w-full rounded-2xl border border-white/10 bg-[#262630] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#6C5CE7]"
            >
              {CREATE_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.label}
                </option>
              ))}
            </select>

            {mode === 'voice' ? (
              <>
                <span className="mt-4 block text-xs font-bold uppercase tracking-wide text-zinc-400">Topic</span>
                <div className="mt-1.5 flex flex-wrap gap-2">
                  {ROOM_TOPICS.map((topic) => (
                    <button
                      key={topic}
                      type="button"
                      onClick={() => setCreateTopic(topic)}
                      aria-pressed={createTopic === topic}
                      className={`rounded-full px-3 py-1.5 text-xs font-bold transition ${
                        createTopic === topic ? 'bg-[#6C5CE7] text-white' : 'bg-[#262630] text-zinc-300 hover:text-white'
                      }`}
                    >
                      {topic}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <label className="mt-4 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="vl-category">
                  Category
                </label>
                <select
                  id="vl-category"
                  value={createCategory}
                  onChange={(e) => setCreateCategory(e.target.value)}
                  className="mt-1.5 w-full rounded-2xl border border-white/10 bg-[#262630] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#6C5CE7]"
                >
                  <option>Learning</option>
                  <option>Conversation</option>
                  <option>Travel</option>
                  <option>Music</option>
                  <option>Culture</option>
                </select>
              </>
            )}

            <button
              type="button"
              onClick={() => void handleCreate()}
              disabled={creating || !createTitle.trim()}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#6C5CE7] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#5B46F6] disabled:opacity-50"
            >
              {mode === 'voice' ? <Mic size={16} /> : <Video size={16} />}
              {creating ? 'Starting…' : mode === 'voice' ? 'Start Voice Room' : 'Go Live'}
            </button>
            <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[11px] text-zinc-500">
              <Plus size={11} aria-hidden="true" />
              Your camera and microphone will turn on in the next step.
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
