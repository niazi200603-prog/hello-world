'use client';

import { useEffect, useRef, useState } from 'react';
import { Coins, Gift, Mic, MicOff, RefreshCw, Video, VideoOff, X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { getCountryInfo } from '../lib/helpers';
import Avatar from './Avatar';

export const ROOM_SAFETY_NOTICE =
  'Notice: Hello World is a language learning app. Please communicate respectfully and avoid content related to violence, abuse, politics, discrimination, drugs, guns, pornography, religion, etc. Thank you for maintaining a safe and inclusive learning environment.';

export const ROOM_GIFTS = [
  { name: 'Rose', icon: '🌹', coins: 1 },
  { name: 'Coffee', icon: '☕', coins: 5 },
  { name: 'Mic', icon: '🎤', coins: 10 },
  { name: 'Crown', icon: '👑', coins: 50 },
  { name: 'Rocket', icon: '🚀', coins: 100 },
] as const;
export type GiftDef = (typeof ROOM_GIFTS)[number];
export type RoomType = 'live' | 'voice';

export interface GiftRow {
  id: string;
  room_id: string;
  room_type: RoomType;
  sender_id: string;
  gift_name: string;
  coins: number;
  created_at: string;
  sender_name?: string;
}

export interface PresentUser {
  user_id: string;
  display_name: string;
  country_code?: string | null;
  avatar_url?: string | null;
  is_host?: boolean;
  is_speaker?: boolean;
}

export function giftIconFor(name: string): string {
  return ROOM_GIFTS.find((g) => g.name === name)?.icon || '🎁';
}

/** Pinned safety notice card shown at the top of every room chat feed. */
export function SafetyNoticeCard() {
  return (
    <div className="rounded-2xl border border-amber-400/25 bg-amber-500/10 px-3.5 py-3">
      <p className="flex gap-2 text-xs leading-relaxed text-amber-100">
        <span aria-hidden="true">🛡️</span>
        <span>{ROOM_SAFETY_NOTICE}</span>
      </p>
    </div>
  );
}

/** Inline 文A translate toggle for a chat comment (MyMemory, same as Feed). */
export function TranslateToggle({ text, targetLang = 'en' }: { text: string; targetLang?: string }) {
  const [show, setShow] = useState(false);
  const [translated, setTranslated] = useState('');
  const [busy, setBusy] = useState(false);
  const toggle = async () => {
    const next = !show;
    setShow(next);
    if (!next || translated || busy) return;
    setBusy(true);
    try {
      const res = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text.slice(0, 450))}&langpair=auto|${targetLang}`
      );
      const json = (await res.json()) as { responseData?: { translatedText?: string } };
      setTranslated(json.responseData?.translatedText || '');
    } catch {
      setTranslated('');
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="ml-1.5 inline-flex flex-col items-start">
      <button
        type="button"
        onClick={() => void toggle()}
        aria-label="Translate comment"
        title="Translate"
        className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-extrabold leading-none text-indigo-200 transition hover:bg-white/20"
      >
        文A
      </button>
      {show ? (
        <span className="mt-1 block text-xs italic text-indigo-200">
          {busy ? 'Translating…' : translated || 'Translation unavailable'}
        </span>
      ) : null}
    </span>
  );
}

function summarizeGifts(gifts: GiftRow[]) {
  const total = gifts.reduce((s, g) => s + g.coins, 0);
  const bySender = new Map<string, { name: string; coins: number }>();
  gifts.forEach((g) => {
    const cur = bySender.get(g.sender_id) || { name: g.sender_name || 'Member', coins: 0 };
    cur.coins += g.coins;
    bySender.set(g.sender_id, cur);
  });
  const top = [...bySender.entries()].sort((a, b) => b[1].coins - a[1].coins).slice(0, 3)
    .map(([id, v]) => ({ id, ...v }));
  return { total, top };
}

export function GiftLeaderboard({ gifts }: { gifts: GiftRow[] }) {
  const { total, top } = summarizeGifts(gifts);
  return (
    <div className="flex items-center gap-1.5" aria-label="Top gift senders">
      {top.map((s) => (
        <span key={s.id} className="inline-flex items-center gap-1 rounded-full bg-[#1A1A22]/90 py-0.5 pl-0.5 pr-2 ring-1 ring-amber-400/30" title={`${s.name} sent ${s.coins} coins`}>
          <Avatar name={s.name} size={20} />
          <span className="text-[10px] font-extrabold tabular-nums text-amber-300">{s.coins}</span>
        </span>
      ))}
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-1 text-[10px] font-extrabold tabular-nums text-amber-300 ring-1 ring-amber-400/30">
        <Coins size={11} /> {total}
      </span>
    </div>
  );
}

interface GiftDrawerProps { open: boolean; onClose: () => void; onSend: (gift: GiftDef) => void; }

export function GiftDrawer({ open, onClose, onSend }: GiftDrawerProps) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70] flex items-end justify-center" role="dialog" aria-modal="true" aria-label="Send a gift">
      <button type="button" aria-label="Close gifts" className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-full max-w-md animate-ht-fade-up rounded-t-3xl bg-[#1A1A22] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 text-white shadow-2xl">
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" aria-hidden="true" />
        <div className="flex items-center justify-between">
          <h2 className="inline-flex items-center gap-2 text-base font-extrabold"><Gift size={18} className="text-amber-300" /> Send a Gift</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><X size={16} /></button>
        </div>
        <div className="mt-4 grid grid-cols-5 gap-2">
          {ROOM_GIFTS.map((g) => (
            <button key={g.name} type="button" onClick={() => { onSend(g); onClose(); }} className="flex flex-col items-center gap-1 rounded-2xl bg-white/5 px-1 py-3 transition hover:bg-amber-400/15 active:scale-95">
              <span className="text-2xl leading-none" aria-hidden="true">{g.icon}</span>
              <span className="text-[11px] font-bold">{g.name}</span>
              <span className="inline-flex items-center gap-0.5 text-[10px] font-extrabold tabular-nums text-amber-300"><Coins size={10} /> {g.coins} coin{g.coins === 1 ? '' : 's'}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** Loads room_gifts + subscribes to realtime inserts (soft-fails pre-0005). */
export function useRoomGifts(roomId: string, roomType: RoomType, isDemo: boolean) {
  const [gifts, setGifts] = useState<GiftRow[]>([]);
  useEffect(() => {
    if (!supabase || isDemo || !roomId) return;
    const client = supabase;
    let cancelled = false;
    void (async () => {
      const { data, error } = await client.from('room_gifts')
        .select('id,room_id,room_type,sender_id,gift_name,coins,created_at')
        .eq('room_id', roomId).eq('room_type', roomType)
        .order('created_at', { ascending: true }).limit(200);
      if (cancelled || error || !data) return;
      const rows = data as unknown as GiftRow[];
      const ids = [...new Set(rows.map((r) => r.sender_id))];
      if (ids.length) {
        const { data: profiles } = await client.from('profiles').select('id,display_name').in('id', ids);
        const names = new Map(((profiles || []) as { id: string; display_name: string }[]).map((p) => [p.id, p.display_name]));
        rows.forEach((r) => { r.sender_name = names.get(r.sender_id); });
      }
      if (!cancelled) setGifts(rows);
    })();
    const ch = client.channel(`room-gifts:${roomType}:${roomId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_gifts', filter: `room_id=eq.${roomId}` }, ({ new: row }) => {
        const gift = row as unknown as GiftRow;
        if (gift.room_type !== roomType) return;
        setGifts((prev) => (prev.some((g) => g.id === gift.id) ? prev : [...prev, gift]));
      }).subscribe();
    return () => { cancelled = true; void client.removeChannel(ch); };
  }, [roomId, roomType, isDemo]);

  const sendGift = async (gift: GiftDef, senderId: string | null, senderName: string) => {
    const row: GiftRow = {
      id: `gift-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      room_id: roomId, room_type: roomType, sender_id: senderId || 'me',
      gift_name: gift.name, coins: gift.coins, created_at: new Date().toISOString(), sender_name: senderName,
    };
    setGifts((prev) => [...prev, row]);
    if (supabase && !isDemo && senderId && /^[0-9a-f-]{36}$/i.test(roomId)) {
      const { data, error } = await supabase.from('room_gifts')
        .insert({ room_id: roomId, room_type: roomType, sender_id: senderId, gift_name: gift.name, coins: gift.coins })
        .select('id,room_id,room_type,sender_id,gift_name,coins,created_at').maybeSingle();
      if (!error && data) {
        const saved = data as unknown as GiftRow;
        saved.sender_name = senderName;
        setGifts((prev) => [...prev.filter((g) => g.id !== row.id), saved]);
      }
    }
    return row;
  };
  return { gifts, sendGift, totalCoins: gifts.reduce((s, g) => s + g.coins, 0) };
}

/* Presence: cumulative counter pill + currently-present sheet */
export function PresenceCounterPill({ present, cumulative }: { present: PresentUser[]; cumulative: number }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={`Participants. ${cumulative} total joins. ${present.length} here now`}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1A1A22]/90 px-2.5 py-1 text-[11px] font-extrabold tabular-nums text-white ring-1 ring-white/10 transition hover:bg-[#262630]">
        <span className="flex -space-x-1.5" aria-hidden="true">
          {present.slice(0, 3).map((p) => (
            <span key={p.user_id} className="rounded-full ring-2 ring-[#1A1A22]"><Avatar name={p.display_name} avatarUrl={p.avatar_url} size={18} /></span>
          ))}
        </span>
        {cumulative}
      </button>
      {open ? (
        <div className="fixed inset-0 z-[70] flex items-end justify-center" role="dialog" aria-modal="true" aria-label="Currently in this room">
          <button type="button" aria-label="Close participants" className="absolute inset-0 bg-black/60" onClick={() => setOpen(false)} />
          <div className="relative max-h-[70dvh] w-full max-w-md animate-ht-fade-up overflow-y-auto rounded-t-3xl bg-[#1A1A22] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 text-white shadow-2xl">
            <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" aria-hidden="true" />
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">In this room <span className="text-zinc-400">({present.length})</span></h2>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/10"><X size={16} /></button>
            </div>
            {present.length === 0 ? <p className="py-6 text-center text-sm text-zinc-500">No one else is here yet.</p> : (
              <ul className="mt-3 flex flex-col gap-1">
                {present.map((p) => (
                  <li key={p.user_id} className="flex items-center gap-2.5 rounded-2xl px-2 py-2 hover:bg-white/5">
                    <Avatar name={p.display_name} avatarUrl={p.avatar_url} countryFlag={getCountryInfo(p.country_code).flag} size={38} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p.display_name}</span>
                    {p.is_host ? <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-extrabold">HOST</span> : null}
                    {p.is_speaker ? <span className="rounded-full bg-emerald-600 px-1.5 py-0.5 text-[9px] font-extrabold">ON STAGE</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}

/** Logs join/leave to room_presence_logs (0005, best-effort) + counts events. */
export function usePresenceLog(roomId: string, roomType: RoomType, userId: string | null, isDemo: boolean) {
  const [cumulative, setCumulative] = useState(0);
  const joinedRef = useRef(false);
  useEffect(() => {
    if (!supabase || isDemo || !roomId) return;
    const client = supabase;
    let cancelled = false;
    void (async () => {
      const { count, error } = await client.from('room_presence_logs')
        .select('id', { count: 'exact', head: true })
        .eq('room_id', roomId).eq('room_type', roomType);
      if (!cancelled && !error && typeof count === 'number') setCumulative(count);
    })();
    const ch = client.channel(`presence-log:${roomType}:${roomId}`)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'room_presence_logs', filter: `room_id=eq.${roomId}` }, () => setCumulative((n) => n + 1))
      .subscribe();
    return () => { cancelled = true; void client.removeChannel(ch); };
  }, [roomId, roomType, isDemo]);

  const logEvent = async (event: 'joined' | 'left') => {
    if (!userId || isDemo) return;
    if (event === 'joined') { if (joinedRef.current) return; joinedRef.current = true; setCumulative((n) => n + 1); }
    if (event === 'left') setCumulative((n) => n + 1);
    if (supabase && /^[0-9a-f-]{36}$/i.test(roomId)) {
      void supabase.from('room_presence_logs').insert({ room_id: roomId, room_type: roomType, user_id: userId, event }).then(() => undefined);
    }
  };
  return { cumulative, logJoined: () => void logEvent('joined'), logLeft: () => void logEvent('left') };
}

interface SpeechRecognitionLike {
  continuous: boolean; interimResults: boolean; lang: string;
  start: () => void; stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onerror: (() => void) | null; onend: (() => void) | null;
}

/** CC captions via webkitSpeechRecognition/SpeechRecognition (graceful fallback). */
export function useLiveCaptions(enabled: boolean, lang = 'en-US') {
  const [finalText, setFinalText] = useState('');
  const [interim, setInterim] = useState('');
  const [supported, setSupported] = useState(true);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  useEffect(() => {
    if (!enabled) { setInterim(''); return; }
    const w = window as unknown as Record<string, unknown>;
    const Ctor = (w.SpeechRecognition || w.webkitSpeechRecognition) as (new () => SpeechRecognitionLike) | undefined;
    if (!Ctor) { setSupported(false); return; }
    setSupported(true);
    const rec = new Ctor();
    rec.continuous = true; rec.interimResults = true; rec.lang = lang;
    rec.onresult = (e) => {
      let interimText = '';
      for (let i = 0; i < e.results.length; i++) {
        const r = e.results[i] as ArrayLike<{ transcript: string }> & { isFinal?: boolean };
        const t = r[0]?.transcript || '';
        if (r.isFinal) setFinalText((p) => (`${p} ${t}`).slice(-280).trim());
        else interimText += t;
      }
      setInterim(interimText);
    };
    rec.onerror = () => { if (enabledRef.current) setSupported(false); };
    rec.onend = () => { if (enabledRef.current) { try { rec.start(); } catch { /* already running */ } } };
    try { rec.start(); } catch { /* already started */ }
    return () => { enabledRef.current = false; try { rec.stop(); } catch { /* noop */ } };
  }, [enabled, lang]);
  return { supported, caption: `${finalText} ${interim}`.trim() };
}

export function CaptionsOverlay({ caption, supported }: { caption: string; supported: boolean }) {
  if (!supported) return <p className="mx-4 mt-2 rounded-xl bg-amber-500/15 px-3 py-2 text-center text-[11px] text-amber-200">Captions are not supported in this browser.</p>;
  if (!caption) return null;
  return (
    <div className="pointer-events-none px-4 pt-2" aria-live="polite">
      <p className="mx-auto max-w-xl rounded-2xl bg-black/70 px-4 py-2.5 text-center text-sm font-semibold leading-relaxed text-white backdrop-blur">
        {caption}<span className="ml-1 inline-block h-4 w-2 animate-pulse bg-white/70 align-middle" aria-hidden="true" />
      </p>
    </div>
  );
}

export function CcButton({ active, onToggle }: { active: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-pressed={active} aria-label={active ? 'Turn captions off' : 'Turn captions on'}
      className={`inline-flex h-11 shrink-0 items-center rounded-full px-3 text-[13px] font-extrabold transition active:scale-95 ${active ? 'bg-white text-black' : 'bg-[#262630] text-zinc-100 hover:bg-[#32323e]'}`}>CC</button>
  );
}

export interface ToolsMenuActions {
  micMuted: boolean; onToggleMic: () => void;
  camOff?: boolean; onToggleCamera?: () => void;
  onFlipCamera?: () => void; onManageStage?: () => void;
}

export function ToolsMenu({ open, onClose, actions, isHost }: { open: boolean; onClose: () => void; actions: ToolsMenuActions; isHost?: boolean }) {
  if (!open) return null;
  const row = 'flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm font-semibold text-zinc-100 transition hover:bg-white/10';
  return (
    <div className="absolute bottom-full right-0 z-30 mb-2 w-60 animate-ht-fade-up rounded-3xl border border-white/10 bg-[#1A1A22] p-2 shadow-2xl" role="menu" aria-label="Room tools">
      <button type="button" role="menuitem" className={row} onClick={() => { actions.onToggleMic(); onClose(); }}>
        {actions.micMuted ? <MicOff size={18} className="text-zinc-400" /> : <Mic size={18} className="text-emerald-400" />}
        {actions.micMuted ? 'Unmute microphone' : 'Mute microphone'}
      </button>
      {actions.onToggleCamera ? (
        <button type="button" role="menuitem" className={row} onClick={() => { actions.onToggleCamera?.(); onClose(); }}>
          {actions.camOff ? <VideoOff size={18} className="text-zinc-400" /> : <Video size={18} className="text-emerald-400" />}
          {actions.camOff ? 'Turn camera on' : 'Turn camera off'}
        </button>
      ) : null}
      {actions.onFlipCamera ? (
        <button type="button" role="menuitem" className={row} onClick={() => { actions.onFlipCamera?.(); onClose(); }}>
          <RefreshCw size={18} className="text-indigo-300" /> Flip camera (front / back)
        </button>
      ) : null}
      {isHost && actions.onManageStage ? (
        <button type="button" role="menuitem" className={row} onClick={() => { actions.onManageStage?.(); onClose(); }}>
          <span aria-hidden="true">🎛️</span> Manage stage requests
        </button>
      ) : null}
    </div>
  );
}

export function ToolsDotsButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} aria-haspopup="menu" aria-expanded={open} aria-label="More tools"
      className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition active:scale-95 ${open ? 'bg-white text-black' : 'bg-[#262630] text-zinc-100 hover:bg-[#32323e]'}`}>
      <span className="grid grid-cols-2 gap-[3px]" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => <span key={i} className="h-[5px] w-[5px] rounded-full bg-current" />)}
      </span>
    </button>
  );
}

/** Follow / Following pill for the room host (follows table, soft-fails offline). */
export function FollowHostButton({ hostId, currentUserId }: { hostId: string | null; currentUserId: string | null }) {
  const [following, setFollowing] = useState(false);
  const isSelf = Boolean(hostId && currentUserId && hostId === currentUserId);
  useEffect(() => {
    if (!supabase || !hostId || !currentUserId || isSelf) return;
    void (async () => {
      const { data } = await supabase.from('follows').select('followed_id')
        .eq('follower_id', currentUserId).eq('followed_id', hostId).maybeSingle();
      if (data) setFollowing(true);
    })();
  }, [hostId, currentUserId, isSelf]);
  if (!hostId || isSelf) return null;
  const toggle = async () => {
    const next = !following;
    setFollowing(next);
    if (!supabase || !currentUserId) return;
    if (next) await supabase.from('follows').insert({ follower_id: currentUserId, followed_id: hostId }).then(() => undefined);
    else await supabase.from('follows').delete().eq('follower_id', currentUserId).eq('followed_id', hostId).then(() => undefined);
  };
  return (
    <button type="button" onClick={() => void toggle()} aria-pressed={following}
      className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-extrabold transition active:scale-95 ${following ? 'bg-white/15 text-white ring-1 ring-white/25' : 'bg-[#6C5CE7] text-white hover:bg-[#5B46F6]'}`}>
      {following ? 'Following' : 'Follow'}
    </button>
  );
}

/** Animated gift banner line rendered inside the chat feed. */
export function GiftAlert({ name, giftName, coins }: { name: string; giftName: string; coins: number }) {
  return (
    <div className="animate-ht-fade-up self-center rounded-full bg-gradient-to-r from-amber-500/25 via-rose-500/25 to-amber-500/25 px-3.5 py-1.5 text-center text-xs font-bold text-amber-100 ring-1 ring-amber-400/40">
      {giftIconFor(giftName)} <span className="font-semibold">{name}</span> sent a {giftName} · {coins} coin{coins === 1 ? '' : 's'} 🪙
    </div>
  );
}





