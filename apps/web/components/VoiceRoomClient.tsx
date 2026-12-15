'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Check,
  Gift,
  Hand,
  Mic,
  MicOff,
  Plus,
  Send,
  X,
} from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { getCountryInfo } from '../lib/helpers';
import {
  fetchVoiceRoomById,
  hostAvatarUrl,
  hostFlag,
  languageBadge,
  type VoiceRoomRow,
} from '../lib/voiceLive';
import Avatar from './Avatar';
import {
  CaptionsOverlay,
  CcButton,
  FollowHostButton,
  GiftAlert,
  GiftDrawer,
  GiftLeaderboard,
  PresenceCounterPill,
  SafetyNoticeCard,
  ToolsDotsButton,
  ToolsMenu,
  TranslateToggle,
  useLiveCaptions,
  usePresenceLog,
  useRoomGifts,
  type GiftDef,
  type PresentUser,
} from './RoomShared';

interface PresenceUser {
  user_id: string;
  display_name: string;
  country_code?: string | null;
  avatar_url?: string | null;
  is_speaker: boolean;
  seat_index: number | null;
  is_muted: boolean;
  is_host?: boolean;
}

interface RoomChatMessage {
  id: string;
  user_id: string;
  display_name: string;
  body: string;
  created_at: string;
  kind?: 'chat' | 'system' | 'gift';
  giftName?: string;
  coins?: number;
}

const SEAT_COUNT = 8;
const QUICK_REPLIES = ["Hey, everyone!", "What's the topic?", "I'm new here"];

interface VoiceRoomClientProps {
  roomId: string;
  initialTitle?: string;
  initialLang?: string;
  initialTopic?: string;
  initialHostName?: string;
}

export default function VoiceRoomClient({
  roomId,
  initialTitle,
  initialLang,
  initialTopic,
  initialHostName,
}: VoiceRoomClientProps) {
  const router = useRouter();
  const isDemo = roomId.startsWith('demo-') || (roomId.startsWith('voice-') && !/^[0-9a-f-]{36}$/i.test(roomId));
  const [room, setRoom] = useState<VoiceRoomRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('You');
  const [countryCode, setCountryCode] = useState<string | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [presenceUsers, setPresenceUsers] = useState<PresenceUser[]>([]);
  const [role, setRole] = useState<'listener' | 'speaker'>('listener');
  const [mySeat, setMySeat] = useState<number | null>(null);
  const [handRaised, setHandRaised] = useState(false);
  const [isMuted, setIsMuted] = useState(true);
  const [mediaReady, setMediaReady] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [chatMessages, setChatMessages] = useState<RoomChatMessage[]>([]);
  const [chatDraft, setChatDraft] = useState('');
  const [speakingIds, setSpeakingIds] = useState<string[]>([]);
  // DB-synced stage state (0004 columns), mirrored to presence below.
  const [stageIds, setStageIds] = useState<string[]>([]);
  const [raisedIds, setRaisedIds] = useState<string[]>([]);
  const [dbMutedIds, setDbMutedIds] = useState<string[]>([]);
  const stageIdsRef = useRef<string[]>([]);
  const raisedIdsRef = useRef<string[]>([]);
  const dbMutedIdsRef = useRef<string[]>([]);
  const [showGiftDrawer, setShowGiftDrawer] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [ccOn, setCcOn] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [ended, setEnded] = useState(false);
  const [endedBanner, setEndedBanner] = useState('');
  const enteredRef = useRef<Set<string>>(new Set());
  const userIdStateRef = useRef<string | null>(null);
  const isHostStateRef = useRef(false);
  const { gifts, sendGift } = useRoomGifts(roomId, 'voice', isDemo);
  const { cumulative, logJoined, logLeft } = usePresenceLog(roomId, 'voice', userId, isDemo);
  const { caption, supported: ccSupported } = useLiveCaptions(ccOn);
  const cumulativeRef = useRef(0);
  cumulativeRef.current = cumulative;

  const channelRef = useRef<RealtimeChannel | null>(null);
  const stageChannelRef = useRef<RealtimeChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const remoteAudioRef = useRef<HTMLDivElement | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);
  const roleRef = useRef(role);
  roleRef.current = role;
  const profileNameRef = useRef('You');
  const presenceRef = useRef<PresenceUser[]>([]);

  const takenSeats = useMemo(() => {
    const seats = new Map<number, PresenceUser>();
    presenceUsers.forEach((u) => {
      if (u.is_speaker && u.seat_index !== null) seats.set(u.seat_index, u);
    });
    // Stage users are also honored (DB row) even when presence lags.
    (room?.stage_user_ids || []).forEach((uid) => {
      if (![...seats.values()].some((u) => u.user_id === uid)) {
        const pu = presenceUsers.find((u) => u.user_id === uid);
        if (pu) seats.set(seats.size, { ...pu, is_speaker: true, seat_index: seats.size });
      }
    });
    return seats;
  }, [presenceUsers, room]);

  const isHost = useMemo(
    () => Boolean(room?.host_id && userId && room.host_id === userId),
    [room, userId]
  );
  useEffect(() => { userIdStateRef.current = userId; }, [userId]);
  useEffect(() => { isHostStateRef.current = isHost; }, [isHost]);

  const hostId = room?.host_id || null;
  const hostName = room?.host?.display_name || initialHostName || 'Host';
  const presentUsers: PresentUser[] = presenceUsers.map((u) => ({
    user_id: u.user_id, display_name: u.display_name, country_code: u.country_code,
    avatar_url: u.avatar_url, is_host: Boolean(u.is_host || (hostId && u.user_id === hostId)),
    is_speaker: Boolean(u.is_speaker || stageIds.includes(u.user_id)),
  }));
  const presentCumulative = Math.max(cumulative, cumulativeRef.current, presentUsers.length);

  const title = room?.title || initialTitle || 'Voice Room';
  const topic = room?.topic || initialTopic || '';
  const langCode = room?.language_code || initialLang || 'en';

  const broadcastPresence = useCallback(
    async (patch: Partial<PresenceUser>) => {
      const channel = channelRef.current;
      if (!channel || !userId) return;
      const me: PresenceUser = {
        user_id: userId,
        display_name: displayName,
        country_code: countryCode,
        avatar_url: avatarUrl,
        is_speaker: roleRef.current === 'speaker',
        seat_index: patch.seat_index ?? mySeat,
        is_muted: patch.is_muted ?? isMuted,
        is_host: isHost,
        ...patch,
      };
      await channel.track(me);
    },
    [userId, displayName, countryCode, avatarUrl, mySeat, isMuted, isHost]
  );

  const ensureAudio = useCallback(async () => {
    if (localStreamRef.current) {
      localStreamRef.current.getAudioTracks().forEach((t) => {
        t.enabled = !isMuted;
      });
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
      localStreamRef.current = stream;
      setMediaReady(true);
      setMediaError('');
    } catch {
      setMediaError('Microphone access was blocked. You can still listen and chat.');
      setMediaReady(false);
    }
  }, [isMuted]);

  const cleanupPeer = useCallback((peerId: string) => {
    const pc = peersRef.current.get(peerId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.close();
      peersRef.current.delete(peerId);
    }
    if (remoteAudioRef.current) {
      remoteAudioRef.current.querySelectorAll(`audio[data-peer="${peerId}"]`).forEach((el) => el.remove());
    }
    setSpeakingIds((prev) => prev.filter((id) => id !== peerId));
  }, []);

  const createPeer = useCallback(
    async (peerId: string, polite: boolean) => {
      if (!channelRef.current || !userId) return;
      if (peersRef.current.has(peerId)) return;

      const pc = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      });
      peersRef.current.set(peerId, pc);

      // Listeners have no local track yet — they only receive. Speakers send.
      localStreamRef.current?.getAudioTracks().forEach((track) => {
        pc.addTrack(track, localStreamRef.current as MediaStream);
      });

      pc.onicecandidate = (event) => {
        if (event.candidate && channelRef.current) {
          void channelRef.current.send({
            type: 'broadcast',
            event: 'ice-candidate',
            payload: { from: userId, to: peerId, candidate: event.candidate.toJSON() },
          });
        }
      };

      pc.ontrack = (event) => {
        if (!remoteAudioRef.current) return;
        const existing = remoteAudioRef.current.querySelector(`audio[data-peer="${peerId}"]`);
        if (existing) {
          (existing as HTMLAudioElement).srcObject = event.streams[0];
          return;
        }
        const audio = document.createElement('audio');
        audio.dataset.peer = peerId;
        audio.srcObject = event.streams[0];
        audio.autoplay = true;
        remoteAudioRef.current.appendChild(audio);
      };

      pc.onnegotiationneeded = async () => {
        if (pc.signalingState !== 'stable' || !channelRef.current) return;
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          await channelRef.current.send({
            type: 'broadcast',
            event: 'offer',
            payload: { from: userId, to: peerId, description: pc.localDescription },
          });
        } catch {
          // Negotiation races are normal in mesh rooms.
        }
      };

      if (polite) {
        return pc;
      }
      return pc;
    },
    [userId]
  );


  const handleSignal = useCallback(
    async (payload: {
      from?: string;
      to?: string;
      description?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    }) => {
      if (!payload.from || payload.from === userId || payload.to !== userId) return;
      let pc = peersRef.current.get(payload.from);
      if (!pc) {
        pc = await createPeer(payload.from, true);
      }
      if (!pc) return;
      try {
        if (payload.description && 'type' in payload.description) {
          const desc = payload.description as RTCSessionDescriptionInit;
          if (desc.type === 'offer') {
            await pc.setRemoteDescription(desc);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await channelRef.current?.send({
              type: 'broadcast',
              event: 'answer',
              payload: { from: userId, to: payload.from, description: pc.localDescription },
            });
          } else if (desc.type === 'answer') {
            await pc.setRemoteDescription(desc);
          }
        } else if (payload.candidate) {
          await pc.addIceCandidate(payload.candidate);
        }
      } catch {
        // Stale signal — ignore.
      }
    },
    [userId, createPeer]
  );

  // Push current stage arrays to the DB row (guard trigger enforces: host
  // may change anything; participants only their own id, pre-0004 fails soft).
  const saveStage = useCallback(
    async (patch: { stage_user_ids?: string[]; raised_hand_ids?: string[]; muted_user_ids?: string[] }) => {
      if (!supabase || isDemo) return;
      const { error } = await supabase.from('voice_rooms').update(patch).eq('id', roomId);
      if (!error) return;
      // Pre-0004 (42703) or guard-trigger rejection: keep the local mirror so
      // the room still behaves; on success the Realtime row event syncs all.
      if (patch.stage_user_ids) { stageIdsRef.current = patch.stage_user_ids; setStageIds(patch.stage_user_ids); }
      if (patch.raised_hand_ids) { raisedIdsRef.current = patch.raised_hand_ids; setRaisedIds(patch.raised_hand_ids); }
      if (patch.muted_user_ids) { dbMutedIdsRef.current = patch.muted_user_ids; setDbMutedIds(patch.muted_user_ids); }
    },
    [roomId, isDemo]
  );

  const applyStageRow = useCallback(
    (row: { stage_user_ids?: unknown; raised_hand_ids?: unknown; muted_user_ids?: unknown }) => {
      const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null);
      const s = arr(row.stage_user_ids);
      const r = arr(row.raised_hand_ids);
      const m = arr(row.muted_user_ids);
      if (s) { stageIdsRef.current = s; setStageIds(s); }
      if (r) { raisedIdsRef.current = r; setRaisedIds(r); }
      if (m) { dbMutedIdsRef.current = m; setDbMutedIds(m); }
    },
    []
  );

  // Load room + set up presence/WebRTC mesh.
  useEffect(() => {
    let cancelled = false;
    if (!supabase) {
      setLoading(false);
      return;
    }
    // Capture narrowed client: `supabase` is a module-level nullable import, so
    // TS loses narrowing inside the async init / cleanup closures.
    const client = supabase;

    const init = async () => {
      const [{ data: authData }, roomRes] = await Promise.all([
        client.auth.getUser(),
        roomId && !isDemo ? fetchVoiceRoomById(roomId).catch(() => null) : Promise.resolve(null),
      ]);
      if (cancelled) return;

      const user = authData.user;
      setUserId(user?.id || null);
      setRoom(roomRes);
      if (roomRes) applyStageRow(roomRes);

      if (user) {
        const { data: profile } = await client
          .from('profiles')
          .select('display_name,country_code,avatar_url')
          .eq('id', user.id)
          .maybeSingle();
        if (cancelled) return;
        if (profile) {
          setDisplayName(profile.display_name || 'You');
          profileNameRef.current = profile.display_name || 'You';
          setCountryCode(profile.country_code || null);
          setAvatarUrl(profile.avatar_url || null);
        }
      }
      setLoading(false);

      if (!user) return;

      const channel = client.channel(`voice-room:${roomId}`, {
        config: { presence: { key: user.id } },
      });
      channelRef.current = channel;

      channel
        .on('presence', { event: 'sync' }, () => {
          const state = channel.presenceState<PresenceUser>();
          const users = Object.values(state).flat() as PresenceUser[];
          presenceRef.current = users;
          setPresenceUsers(users);
        })
        .on('presence', { event: 'join' }, ({ newPresences }) => {
          const joins = newPresences as unknown as PresenceUser[];
          joins.forEach((p) => {
            if (p.user_id !== user.id && !enteredRef.current.has(p.user_id)) {
              enteredRef.current.add(p.user_id);
              setChatMessages((prev) => [...prev, {
                id: `entered-${p.user_id}-${Date.now()}`, user_id: p.user_id,
                display_name: p.display_name || 'Someone', body: `${p.display_name || 'Someone'} entered the room`,
                created_at: new Date().toISOString(), kind: 'system',
              }]);
            }
            if (p.user_id !== user.id && (p.is_speaker || roleRef.current === 'speaker') && localStreamRef.current) {
              void createPeer(p.user_id, user.id > p.user_id);
            }
          });
        })
        .on('presence', { event: 'leave' }, ({ leftPresences }) => {
          const leaves = leftPresences as unknown as PresenceUser[];
          leaves.forEach((p) => cleanupPeer(p.user_id));
        })
        .on('broadcast', { event: 'offer' }, ({ payload }) => void handleSignal(payload))
        .on('broadcast', { event: 'answer' }, ({ payload }) => void handleSignal(payload))
        .on('broadcast', { event: 'ice-candidate' }, ({ payload }) => void handleSignal(payload))
        .on('broadcast', { event: 'chat' }, ({ payload }) => {
          const msg = payload as RoomChatMessage;
          if (msg?.id) {
            setChatMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
          }
        })
        .on('broadcast', { event: 'hand-raised' }, ({ payload }) => {
          const p = payload as { user_id: string; display_name?: string };
          if (p?.user_id && p.user_id !== user.id) {
            setChatMessages((prev) => [
              ...prev,
              {
                id: `hand-${p.user_id}-${Date.now()}`,
                user_id: p.user_id,
                display_name: p.display_name || 'Member',
                body: '✋ raised a hand to speak',
                created_at: new Date().toISOString(),
              },
            ]);
          }
        })
        .on('broadcast', { event: 'speaking-changed' }, ({ payload }) => {
          const p = payload as { user_id: string; speaking: boolean };
          if (!p?.user_id) return;
          setSpeakingIds((prev) =>
            p.speaking ? (prev.includes(p.user_id) ? prev : [...prev, p.user_id]) : prev.filter((id) => id !== p.user_id)
          );
        })
        .on('broadcast', { event: 'gift' }, ({ payload }) => {
          const p = payload as { gift_name?: string; coins?: number; display_name?: string; user_id?: string };
          if (!p?.gift_name) return;
          setChatMessages((prev) => [...prev, {
            id: `gift-b-${Date.now()}`, user_id: p.user_id || 'gift', display_name: p.display_name || 'Member',
            body: '', created_at: new Date().toISOString(), kind: 'gift', giftName: p.gift_name, coins: p.coins || 0,
          }]);
        })
        .on('broadcast', { event: 'room-ended' }, ({ payload }) => {
          const p = payload as { message?: string };
          setEnded(true);
          setEndedBanner(p?.message || 'The host ended this voice room.');
        })
        .subscribe(async (status) => {
          if (status === 'SUBSCRIBED') {
            await channel.track({
              user_id: user.id,
              display_name: (profileNameRef.current || 'You'),
              country_code: null,
              avatar_url: null,
              is_speaker: false,
              seat_index: null,
              is_muted: true,
              is_host: Boolean(roomRes?.host_id && roomRes.host_id === user.id),
            } satisfies PresenceUser);
            logJoined();
          }
        });

      // DB stage sync: host ✓-approvals, mutes and hand-raises land here.
      if (!isDemo) {
        const stageChannel = client
          .channel(`voice-room-stage:${roomId}`)
          .on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'voice_rooms', filter: `id=eq.${roomId}` },
            ({ new: row }) => {
              applyStageRow(row as unknown as { stage_user_ids?: unknown; raised_hand_ids?: unknown; muted_user_ids?: unknown });
              const r = row as unknown as { status?: string; is_live?: boolean };
              if ((r.status === 'ended' || r.is_live === false) && !isHostStateRef.current) {
                setEnded(true); setEndedBanner('The host ended this voice room.');
              }
            }
          )
          .subscribe();
        stageChannelRef.current = stageChannel;
      }
      // Keep a ref to the fetched display name for the initial track.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    };

    void init();

    return () => {
      cancelled = true;
      if (channelRef.current) {
        void client.removeChannel(channelRef.current);
        channelRef.current = null;
      }
      if (stageChannelRef.current) {
        void client.removeChannel(stageChannelRef.current);
        stageChannelRef.current = null;
      }
      peersRef.current.forEach((_pc, peerId) => cleanupPeer(peerId));
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, isDemo, createPeer, cleanupPeer, handleSignal, applyStageRow]);

  // --- Stage actions -------------------------------------------------------

  const syncPeersWithSpeakers = useCallback(async () => {
    if (!userId) return;
    const speakers = presenceRef.current.filter(
      (p) => p.is_speaker && p.user_id !== userId
    );
    for (const speaker of speakers) {
      if (!peersRef.current.has(speaker.user_id)) {
        await createPeer(speaker.user_id, userId > speaker.user_id);
      }
    }
    const speakerIds = new Set(speakers.map((s) => s.user_id));
    peersRef.current.forEach((_pc, peerId) => {
      if (!speakerIds.has(peerId)) cleanupPeer(peerId);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, createPeer, cleanupPeer]);

  const takeSeat = async (seatIndex: number) => {
    if (takenSeats.has(seatIndex)) return;
    await ensureAudio();
    setRole('speaker');
    roleRef.current = 'speaker';
    setMySeat(seatIndex);
    setHandRaised(false);
    await broadcastPresence({ is_speaker: true, seat_index: seatIndex, is_muted: true });
    if (userId) {
      const nextStage = Array.from(new Set([...stageIdsRef.current, userId]));
      const nextRaised = raisedIdsRef.current.filter((id) => id !== userId);
      const nextMuted = Array.from(new Set([...dbMutedIdsRef.current, userId]));
      await saveStage({ stage_user_ids: nextStage, raised_hand_ids: nextRaised, muted_user_ids: nextMuted });
    }
    setTimeout(() => void syncPeersWithSpeakers(), 350);
  };

  // Host moderation: ✓ approve a raised hand onto the stage, ✕ remove from
  // stage, and force-mute/unmute a speaker. Writes go through the guard
  // trigger; presence/WebRTC tiles already react to the synced row.
  const approveSpeaker = async (targetId: string) => {
    if (!isHost || !targetId) return;
    if (stageIdsRef.current.length >= SEAT_COUNT && !stageIdsRef.current.includes(targetId)) return;
    await saveStage({
      stage_user_ids: Array.from(new Set([...stageIdsRef.current, targetId])),
      raised_hand_ids: raisedIdsRef.current.filter((id) => id !== targetId),
      muted_user_ids: dbMutedIdsRef.current.filter((id) => id !== targetId),
    });
    if (channelRef.current) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'chat',
        payload: {
          id: `approve-${targetId}-${Date.now()}`,
          user_id: targetId,
          display_name: 'Host',
          body: 'You are on stage 🎙️',
          created_at: new Date().toISOString(),
        } satisfies RoomChatMessage,
      });
    }
  };

  const removeFromStage = async (targetId: string) => {
    if (!isHost || !targetId) return;
    await saveStage({
      stage_user_ids: stageIdsRef.current.filter((id) => id !== targetId),
      muted_user_ids: Array.from(new Set([...dbMutedIdsRef.current, targetId])),
    });
    cleanupPeer(targetId);
  };

  const toggleDbMute = async (targetId: string) => {
    if (!isHost || !targetId) return;
    const muted = dbMutedIdsRef.current.includes(targetId);
    await saveStage({
      muted_user_ids: muted
        ? dbMutedIdsRef.current.filter((id) => id !== targetId)
        : Array.from(new Set([...dbMutedIdsRef.current, targetId])),
    });
  };

  const leaveSeat = async () => {
    setRole('listener');
    roleRef.current = 'listener';
    setMySeat(null);
    await broadcastPresence({ is_speaker: false, seat_index: null, is_muted: true });
    if (userId) {
      await saveStage({
        stage_user_ids: stageIdsRef.current.filter((id) => id !== userId),
        muted_user_ids: dbMutedIdsRef.current.filter((id) => id !== userId),
      });
    }
  };

  const toggleMute = async () => {
    // Host-muted speakers (and guests muted via the stage row) stay muted until the host unmutes them.
    if (!isHost && userId && dbMutedIdsRef.current.includes(userId)) {
      setIsMuted(true);
      localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = false; });
      return;
    }
    const next = !isMuted;
    setIsMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    await broadcastPresence({ is_muted: next });
    if (channelRef.current && userId) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'speaking-changed',
        payload: { user_id: userId, speaking: !next },
      });
    }
  };

  const raiseHand = async () => {
    const next = !handRaised;
    setHandRaised(next);
    if (userId) {
      const nextRaised = next
        ? Array.from(new Set([...raisedIdsRef.current, userId]))
        : raisedIdsRef.current.filter((id) => id !== userId);
      await saveStage({ raised_hand_ids: nextRaised });
    }
    if (channelRef.current && userId) {
      await channelRef.current.send({
        type: 'broadcast',
        event: 'hand-raised',
        payload: { user_id: userId, display_name: displayName, raised: next },
      });
    }
  };

  const sendChat = async (preset?: string) => {
    const body = (preset ?? chatDraft).trim();
    if (!body || !userId) return;
    const msg: RoomChatMessage = {
      id: `${userId}-${Date.now()}`,
      user_id: userId,
      display_name: displayName,
      body,
      created_at: new Date().toISOString(),
    };
    setChatMessages((prev) => [...prev, msg]);
    setChatDraft('');
    await channelRef.current?.send({ type: 'broadcast', event: 'chat', payload: msg });
  };

  const handleSendGift = async (gift: GiftDef) => {
    const row = await sendGift(gift, userId, displayName);
    setChatMessages((prev) => [...prev, {
      id: `gift-local-${row.id}`, user_id: userId || 'me', display_name: displayName, body: '',
      created_at: new Date().toISOString(), kind: 'gift', giftName: gift.name, coins: gift.coins,
    }]);
    await channelRef.current?.send({
      type: 'broadcast', event: 'gift',
      payload: { user_id: userId, display_name: displayName, gift_name: gift.name, coins: gift.coins },
    });
  };

  const leaveRoom = async () => {
    logLeft();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    if (supabase && !isDemo && userId && /^[0-9a-f-]{36}$/i.test(roomId)) {
      void supabase.from('voice_room_participants').delete()
        .eq('room_id', roomId).eq('user_id', userId).then(() => undefined);
      if (roleRef.current === 'speaker') {
        await saveStage({ stage_user_ids: stageIdsRef.current.filter((id) => id !== userId) });
      }
    }
    router.push('/dashboard?tab=live');
  };

  const endRoomForEveryone = async () => {
    setShowEndConfirm(false);
    setEnded(true);
    setEndedBanner('You ended this voice room for everyone.');
    await channelRef.current?.send({
      type: 'broadcast', event: 'room-ended', payload: { message: 'The host ended this voice room.' },
    });
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    if (supabase && !isDemo && /^[0-9a-f-]{36}$/i.test(roomId)) {
      await supabase.from('voice_rooms').update({ status: 'ended', is_live: false }).eq('id', roomId).then(() => undefined);
    }
    router.push('/dashboard?tab=live');
  };

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  const seededParticipants = useMemo(() => room?.participants || [], [room]);
  const seedSeatUser = (seatIndex: number): PresenceUser | null => {
    if (takenSeats.has(seatIndex)) return takenSeats.get(seatIndex) as PresenceUser;
    const seeded = seededParticipants.find((p) => p.seat_index === seatIndex);
    if (!seeded) return null;
    return {
      user_id: seeded.user_id,
      display_name: seeded.profiles?.display_name || 'Speaker',
      country_code: seeded.profiles?.country_code || null,
      avatar_url: seeded.profiles?.avatar_url || null,
      is_speaker: true,
      seat_index: seatIndex,
      is_muted: false,
    };
  };

  const listeners = presenceUsers.filter((u) => !u.is_speaker);
  const listenerCount = room?.listener_count ?? listeners.length;

  if (ended) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#0F0F13] px-6 text-center text-white">
        <span className="text-4xl" aria-hidden="true">🎙️</span>
        <h1 className="text-lg font-extrabold">{endedBanner || 'This voice room has ended.'}</h1>
        <p className="max-w-sm text-sm text-zinc-400">Thanks for joining. Find another voice room or live stream on Hello World.</p>
        <button type="button" onClick={() => router.push('/dashboard?tab=live')} className="mt-2 rounded-full bg-[#6C5CE7] px-5 py-2.5 text-sm font-extrabold text-white transition hover:bg-[#5B46F6]">Back to Live</button>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-[#0F0F13] text-white">
      <div ref={remoteAudioRef} className="hidden" aria-hidden="true" />
      <div className="mx-auto flex w-full max-w-2xl flex-col px-4 pb-48 pt-4">
        <header className="flex items-start gap-3">
          <Avatar name={hostName} avatarUrl={hostAvatarUrl(room?.host)} countryFlag={hostFlag(room?.host)} size={44} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="rounded-md bg-[#6C5CE7] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-white">{languageBadge(langCode)}</span>
              {topic ? <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-indigo-100">{topic}</span> : null}
              <FollowHostButton hostId={hostId} currentUserId={userId} />
            </div>
            <h1 className="mt-1 truncate text-base font-extrabold leading-snug">{title}</h1>
            <p className="truncate text-xs text-zinc-400">
              Hosted by {hostName}{loading ? ' · Loading…' : ''} · <span className="tabular-nums">{listenerCount} listening</span>
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <div className="flex items-center gap-1.5">
              <GiftLeaderboard gifts={gifts} />
              <PresenceCounterPill present={presentUsers} cumulative={presentCumulative} />
              <button type="button" onClick={() => (isHost ? setShowEndConfirm(true) : void leaveRoom())} aria-label={isHost ? 'End voice room' : 'Leave room'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#1A1A22] text-zinc-200 ring-1 ring-white/10 transition hover:bg-rose-600 hover:text-white active:scale-95">
                <X size={16} />
              </button>
            </div>
          </div>
        </header>
        {ccOn ? <CaptionsOverlay caption={caption} supported={ccSupported} /> : null}

        {mediaError ? (
          <p className="mt-3 rounded-2xl bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-200">
            {mediaError}
          </p>
        ) : null}


        <section aria-label="Speakers" className="mt-5">
          <div className="grid grid-cols-4 gap-x-3 gap-y-5">
            {Array.from({ length: SEAT_COUNT }).map((_, seatIndex) => {
              const occupant = seedSeatUser(seatIndex);
              const isMe = occupant?.user_id === userId;
              const isHostSeat = seatIndex === 0;
              const occupantIsHost = Boolean(occupant && hostId && occupant.user_id === hostId);
              const speaking = occupant ? !((occupant.is_muted || dbMutedIds.includes(occupant.user_id)) && !(isMe && !isMuted)) && (speakingIds.includes(occupant.user_id) || (isMe && !isMuted)) : false;
              const muted = occupant ? (isMe ? isMuted : occupant.is_muted || dbMutedIds.includes(occupant.user_id)) : true;
              return (
                <div key={seatIndex} className="flex flex-col items-center gap-1 text-center">
                  {occupant ? (
                    <div className={`relative rounded-full transition ${speaking && !muted ? 'ring-4 ring-emerald-400 ring-offset-2 ring-offset-[#0F0F13]' : ''}`}>
                      <Avatar name={occupant.display_name} avatarUrl={occupant.avatar_url} countryFlag={getCountryInfo(occupant.country_code).flag} size={64} />
                      {muted ? (
                        <span className="absolute -bottom-1 -right-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#262630] text-zinc-300 ring-2 ring-[#0F0F13]"><MicOff size={12} /></span>
                      ) : (
                        <span className="absolute -bottom-1 -right-1 inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white ring-2 ring-[#0F0F13]"><Mic size={12} /></span>
                      )}
                      {occupantIsHost || isHostSeat ? <span className="absolute -top-1 -left-1 rounded-full bg-amber-400 px-1.5 py-0.5 text-[8px] font-black text-black">HOST</span> : null}
                    </div>
                  ) : (
                    <button type="button" onClick={() => (isMe ? undefined : void (role === 'speaker' ? Promise.resolve() : handRaised ? raiseHand().then(() => takeSeat(seatIndex)) : takeSeat(seatIndex)))}
                      aria-label={`Seat ${seatIndex + 1} empty. Tap to speak.`}
                      className="inline-flex h-16 w-16 items-center justify-center rounded-full border-2 border-dashed border-white/20 bg-[#1A1A22] text-zinc-400 transition hover:border-[#6C5CE7] hover:text-white active:scale-95">
                      <Plus size={22} />
                    </button>
                  )}
                  <span className="w-full truncate text-[11px] font-semibold text-zinc-200">
                    {occupant ? occupant.display_name : `Seat ${seatIndex + 1}`}
                  </span>
                  <span className="text-[10px] font-medium text-zinc-500">
                    {occupant ? (isMe ? (isMuted ? 'You · muted' : 'You · speaking') : occupantIsHost ? 'Host' : 'Speaker') : 'Tap to speak'}
                  </span>
                  {occupant && isHost && !isMe ? (
                    <span className="flex items-center gap-1">
                      <button type="button" onClick={() => void toggleDbMute(occupant.user_id)} aria-label={dbMutedIds.includes(occupant.user_id) ? 'Unmute speaker' : 'Mute speaker'}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[#262630] text-zinc-200 transition hover:bg-[#32323e]">{dbMutedIds.includes(occupant.user_id) ? <Mic size={12} /> : <MicOff size={12} />}</button>
                      <button type="button" onClick={() => void removeFromStage(occupant.user_id)} aria-label={`Remove ${occupant.display_name} from stage`}
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-rose-600/20 text-rose-300 transition hover:bg-rose-600/30"><X size={12} /></button>
                    </span>
                  ) : null}
                  {isMe && role === 'speaker' ? (
                    <button type="button" onClick={() => void leaveSeat()} className="rounded-full bg-white/5 px-2 py-0.5 text-[10px] font-bold text-zinc-400 transition hover:bg-white/10">Leave seat</button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>

        {listeners.length > 0 ? (
          <section aria-label="Listeners" className="mt-8">
            <h2 className="text-xs font-bold uppercase tracking-wide text-zinc-400">
              Listening ({listeners.length})
            </h2>
            <div className="mt-2.5 flex flex-wrap gap-3">
              {listeners.map((u) => (
                <div key={u.user_id} className="flex w-14 flex-col items-center gap-1 text-center">
                  <Avatar
                    name={u.display_name}
                    avatarUrl={u.avatar_url}
                    countryFlag={getCountryInfo(u.country_code).flag}
                    size={44}
                  />
                  <span className="w-full truncate text-[11px] font-medium text-zinc-300">{u.display_name}</span>
                  {raisedIds.includes(u.user_id) ? (
                    <span className="inline-flex items-center gap-1">
                      <span aria-label="Hand raised" title="Hand raised">✋</span>
                      {isHost && u.user_id !== userId ? (
                        <button
                          type="button"
                          onClick={() => void approveSpeaker(u.user_id)}
                          aria-label={`Approve ${u.display_name} to speak`}
                          className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-[11px] font-extrabold text-white transition hover:bg-emerald-400"
                        >
                          ✓
                        </button>
                      ) : null}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        ) : null}


        <section aria-label="Room chat" className="mt-6 flex min-h-[180px] flex-col">
          <h2 className="text-xs font-bold uppercase tracking-wide text-zinc-400">Room chat · {presentUsers.length} here</h2>
          <div className="mt-2.5 flex gap-1.5 overflow-x-auto pb-1" aria-label="Quick replies">
            {QUICK_REPLIES.map((q) => (
              <button key={q} type="button" onClick={() => void sendChat(q)} className="shrink-0 rounded-full bg-white/5 px-3 py-1.5 text-[11px] font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-white/10 active:scale-95">{q}</button>
            ))}
          </div>
          <div className="mt-1.5 flex flex-col gap-1.5">
            <SafetyNoticeCard />
            {chatMessages.map((msg) => {
              if (msg.kind === 'gift') return <GiftAlert key={msg.id} name={msg.display_name} giftName={msg.giftName || 'Gift'} coins={msg.coins || 0} />;
              if (msg.kind === 'system') return (
                <p key={msg.id} className="self-center rounded-full bg-white/5 px-3 py-1 text-center text-[11px] font-semibold text-zinc-400 animate-ht-fade-up">{msg.body}</p>
              );
              return (
                <div key={msg.id} className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${msg.user_id === userId ? 'self-end bg-[#6C5CE7] text-white' : 'self-start bg-[#1A1A22] text-zinc-100'}`}>
                  {msg.user_id !== userId ? <span className="block text-[11px] font-bold text-indigo-300">{msg.display_name}</span> : null}
                  <span className="whitespace-pre-wrap">{msg.body}</span>
                  {msg.user_id !== userId ? <TranslateToggle text={msg.body} /> : null}
                </div>
              );
            })}
            <div ref={chatBottomRef} />
          </div>
        </section>
      </div>

      {/* Bottom controls + chat input */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/5 bg-[#0F0F13]/95 backdrop-blur">
        <div className="mx-auto w-full max-w-2xl px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void sendChat();
            }}
          >
            <label className="sr-only" htmlFor="room-chat-input">
              Message the room
            </label>
            <input
              id="room-chat-input"
              value={chatDraft}
              onChange={(e) => setChatDraft(e.target.value)}
              placeholder="Comment..."
              className="min-w-0 flex-1 rounded-full border border-white/10 bg-[#1A1A22] px-4 py-2.5 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#6C5CE7]"
            />
            <button
              type="submit"
              disabled={!chatDraft.trim()}
              aria-label="Send message"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6C5CE7] text-white transition hover:bg-[#5B46F6] disabled:opacity-50"
            >
              <Send size={17} />
            </button>
          </form>

          <div className="relative mt-3 flex items-center justify-center gap-2">
            {role === 'speaker' ? (
              <button type="button" onClick={() => void toggleMute()} aria-label={isMuted ? 'Unmute' : 'Mute'}
                className={`inline-flex h-11 w-11 items-center justify-center rounded-full transition ${isMuted ? 'bg-zinc-700 text-white' : 'bg-emerald-500 text-white'}`}>
                {isMuted ? <MicOff size={19} /> : <Mic size={19} />}
              </button>
            ) : (
              <button type="button" onClick={() => void raiseHand()} aria-pressed={handRaised || raisedIds.includes(userId || '')}
                aria-label={handRaised ? 'Lower hand' : 'Raise hand to speak'}
                className={`inline-flex h-11 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold transition active:scale-95 ${handRaised || raisedIds.includes(userId || '') ? 'bg-amber-400 text-black' : 'bg-[#262630] text-zinc-100 hover:bg-[#32323e]'}`}>
                <Hand size={17} /> {handRaised ? 'Hand raised' : 'Raise hand'}
              </button>
            )}
            <CcButton active={ccOn} onToggle={() => setCcOn((v) => !v)} />
            <button type="button" onClick={() => setShowGiftDrawer(true)} aria-label="Send a gift"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-amber-500/20 text-amber-300 transition hover:bg-amber-500/30 active:scale-95"><Gift size={20} /></button>
            <span className="relative">
              <ToolsDotsButton open={showTools} onToggle={() => setShowTools((v) => !v)} />
              <ToolsMenu open={showTools} onClose={() => setShowTools(false)} isHost={isHost} actions={{
                micMuted: isMuted, onToggleMic: () => void toggleMute(),
                onManageStage: () => { document.getElementById('voice-stage-requests')?.scrollIntoView({ behavior: 'smooth' }); },
              }} />
            </span>
            {isHost ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-1 text-[10px] font-extrabold text-emerald-300 ring-1 ring-emerald-400/30">HOST ✓ approve below</span>
            ) : null}
          </div>
          <p className="mt-2 text-center text-[11px] text-zinc-500">
            {mediaReady ? 'Microphone ready · tap 🎁 to send a gift' : 'Tap any empty seat to speak · otherwise raise ✋ and wait for the host'}
          </p>
          {isHost && raisedIds.length > 0 ? (
            <div id="voice-stage-requests" className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
              <span className="text-[10px] font-extrabold uppercase tracking-wide text-emerald-300">Stage requests</span>
              {raisedIds.map((rid) => {
                const ru = presenceUsers.find((u) => u.user_id === rid);
                return (
                  <span key={rid} className="inline-flex items-center gap-1 rounded-full bg-white/5 py-0.5 pl-2.5 pr-1 text-[11px] font-bold text-zinc-100 ring-1 ring-white/10">
                    {ru?.display_name || 'Listener'} ✋
                    <button type="button" onClick={() => void approveSpeaker(rid)} aria-label={`Approve on-stage`} className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-[10px] font-black text-white"><Check size={11} /></button>
                  </span>
                );
              })}
            </div>
          ) : null}
        </div>
      </div>
      <GiftDrawer open={showGiftDrawer} onClose={() => setShowGiftDrawer(false)} onSend={(g) => { void handleSendGift(g); setShowGiftDrawer(false); }} />
      {showEndConfirm ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-6 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="End voice room">
          <div className="w-full max-w-sm rounded-3xl bg-[#1A1A22] p-6 text-center ring-1 ring-white/10">
            <span className="text-3xl" aria-hidden="true">🎙️</span>
            <h2 className="mt-2 text-base font-extrabold">End Voice Room for everyone?</h2>
            <p className="mt-1 text-sm text-zinc-400">This will end the room for all listeners and speakers on Hello World.</p>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => setShowEndConfirm(false)} className="flex-1 rounded-full bg-white/10 px-4 py-2.5 text-sm font-extrabold transition hover:bg-white/15">Cancel</button>
              <button type="button" onClick={() => void endRoomForEveryone()} className="flex-1 rounded-full bg-rose-600 px-4 py-2.5 text-sm font-extrabold text-white transition hover:bg-rose-500">End room</button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}


