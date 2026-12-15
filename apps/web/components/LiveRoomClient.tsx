'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft,
  Heart,
  Mic,
  MicOff,
  PhoneOff,
  RefreshCw,
  Send,
  Video,
  VideoOff,
} from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { getCountryInfo } from '../lib/helpers';
import {
  fetchLiveStreamById,
  hostAvatarUrl,
  hostFlag,
  languageBadge,
  type LiveStreamRow,
} from '../lib/voiceLive';
import Avatar from './Avatar';

interface ViewerPresence {
  user_id: string;
  display_name: string;
  country_code?: string | null;
  avatar_url?: string | null;
  is_host?: boolean;
}

interface LiveCommentMsg {
  id: string;
  user_id: string;
  display_name: string;
  body: string;
  created_at: string;
}

interface FloatingHeart {
  id: string;
  left: number;
  delay: number;
}

interface LiveRoomClientProps {
  streamId: string;
  initialTitle?: string;
  initialLang?: string;
  initialHostName?: string;
}

export default function LiveRoomClient({
  streamId,
  initialTitle,
  initialLang,
  initialHostName,
}: LiveRoomClientProps) {
  const router = useRouter();
  const isDemo = !/^[0-9a-f-]{36}$/i.test(streamId);
  const [stream, setStream] = useState<LiveStreamRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState('You');
  const [comments, setComments] = useState<LiveCommentMsg[]>([]);
  const [draft, setDraft] = useState('');
  const [viewers, setViewers] = useState<ViewerPresence[]>([]);
  const [isHost, setIsHost] = useState(false);
  // DB-synced stage state (0004): viewer hand-raises + host mute approvals.
  const [raisedIds, setRaisedIds] = useState<string[]>([]);
  const [stageIds, setStageIds] = useState<string[]>([]);
  const [dbMutedIds, setDbMutedIds] = useState<string[]>([]);
  const raisedIdsRef = useRef<string[]>([]);
  const stageIdsRef = useRef<string[]>([]);
  const dbMutedIdsRef = useRef<string[]>([]);
  const stageChannelRef = useRef<RealtimeChannel | null>(null);
  const [mediaReady, setMediaReady] = useState(false);
  const [mediaError, setMediaError] = useState('');
  const [micMuted, setMicMuted] = useState(false);
  const [camOff, setCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [hearts, setHearts] = useState<FloatingHeart[]>([]);
  const [heartCount, setHeartCount] = useState(0);
  const [hostLive, setHostLive] = useState(false);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const commentsEndRef = useRef<HTMLDivElement | null>(null);
  const profileNameRef = useRef('You');
  const userIdRef = useRef<string | null>(null);
  const isHostRef = useRef(false);

  const applyStageRow = useCallback((row: { stage_user_ids?: unknown; raised_hand_ids?: unknown; muted_user_ids?: unknown }) => {
    const arr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : null);
    const s = arr(row.stage_user_ids);
    const r = arr(row.raised_hand_ids);
    const m = arr(row.muted_user_ids);
    if (s) { stageIdsRef.current = s; setStageIds(s); }
    if (r) { raisedIdsRef.current = r; setRaisedIds(r); }
    if (m) { dbMutedIdsRef.current = m; setDbMutedIds(m); }
  }, []);

  const saveStage = useCallback(
    async (patch: { stage_user_ids?: string[]; raised_hand_ids?: string[]; muted_user_ids?: string[] }) => {
      if (!supabase || isDemo) return;
      const { error } = await supabase.from('live_streams').update(patch).eq('id', streamId);
      if (!error) return;
      if (patch.stage_user_ids) { stageIdsRef.current = patch.stage_user_ids; setStageIds(patch.stage_user_ids); }
      if (patch.raised_hand_ids) { raisedIdsRef.current = patch.raised_hand_ids; setRaisedIds(patch.raised_hand_ids); }
      if (patch.muted_user_ids) { dbMutedIdsRef.current = patch.muted_user_ids; setDbMutedIds(patch.muted_user_ids); }
    },
    [streamId, isDemo]
  );

  const title = stream?.title || initialTitle || 'Live Stream';
  const langCode = stream?.language_code || initialLang || 'en';
  const hostName = stream?.host?.display_name || initialHostName || 'Host';
  const viewerCount = Math.max(viewers.length, stream?.viewer_count ?? 0);

  const sendSignal = useCallback(
    async (event: string, payload: Record<string, unknown>) => {
      await channelRef.current?.send({ type: 'broadcast', event, payload });
    },
    []
  );

  const closePeer = useCallback(() => {
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onnegotiationneeded = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
  }, []);

  const createViewerPeer = useCallback(async () => {
    if (!channelRef.current || !userIdRef.current || pcRef.current) return;
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    pcRef.current = pc;

    // Receive-only: add transceivers so we get the host's audio+video.
    pc.addTransceiver('video', { direction: 'recvonly' });
    pc.addTransceiver('audio', { direction: 'recvonly' });

    pc.ontrack = (event) => {
      if (remoteVideoRef.current && event.streams[0]) {
        remoteVideoRef.current.srcObject = event.streams[0];
      }
    };
    pc.onicecandidate = (event) => {
      if (event.candidate) {
        void sendSignal('ice-candidate', {
          from: userIdRef.current,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await sendSignal('offer', { from: userIdRef.current, description: pc.localDescription });
  }, [sendSignal]);

  const handleSignal = useCallback(
    async (payload: {
      from?: string;
      description?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    }) => {
      const me = userIdRef.current;
      if (!me || payload.from === me) return;
      try {
        if (isHostRef.current) {
          // Host side: answer viewer offers over the shared peer connection.
          if (!pcRef.current) {
            const pc = new RTCPeerConnection({
              iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
            });
            pcRef.current = pc;
            localStreamRef.current?.getTracks().forEach((track) => {
              pc.addTrack(track, localStreamRef.current as MediaStream);
            });
            pc.onicecandidate = (event) => {
              if (event.candidate) {
                void sendSignal('ice-candidate', {
                  from: me,
                  candidate: event.candidate.toJSON(),
                });
              }
            };
          }
          const pc = pcRef.current;
          if (payload.description?.type === 'offer' && payload.description) {
            await pc.setRemoteDescription(payload.description);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            await sendSignal('answer', { from: me, description: pc.localDescription });
          } else if (payload.candidate) {
            await pc.addIceCandidate(payload.candidate).catch(() => undefined);
          }
          return;
        }

        // Viewer side.
        if (!pcRef.current) return;
        const pc = pcRef.current;
        if (payload.description?.type === 'answer' && payload.description) {
          await pc.setRemoteDescription(payload.description);
        } else if (payload.candidate) {
          await pc.addIceCandidate(payload.candidate).catch(() => undefined);
        }
      } catch {
        // Stale signal — ignore.
      }
    },
    [sendSignal]
  );

  const startHostCamera = useCallback(
    async (facing: 'user' | 'environment') => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: { echoCancellation: true, noiseSuppression: true },
        });
        localStreamRef.current?.getTracks().forEach((t) => t.stop());
        localStreamRef.current = stream;
        if (localVideoRef.current) localVideoRef.current.srcObject = stream;
        // Swap outgoing tracks on the live peer, if any.
        const pc = pcRef.current;
        if (pc) {
          const videoTrack = stream.getVideoTracks()[0];
          const audioTrack = stream.getAudioTracks()[0];
          pc.getSenders().forEach((sender) => {
            if (sender.track?.kind === 'video' && videoTrack) void sender.replaceTrack(videoTrack);
            if (sender.track?.kind === 'audio' && audioTrack) void sender.replaceTrack(audioTrack);
          });
        }
        setMediaReady(true);
        setMediaError('');
        setHostLive(true);
        await sendSignal('host-live', { user_id: userIdRef.current });
      } catch {
        setMediaError('Camera/microphone access was blocked. Viewers will see your avatar instead.');
        setMediaReady(false);
      }
    },
    [sendSignal]
  );


  // Load stream, join presence, wire WebRTC signaling + comments.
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
      const [{ data: authData }, streamRes] = await Promise.all([
        client.auth.getUser(),
        isDemo ? Promise.resolve(null) : fetchLiveStreamById(streamId).catch(() => null),
      ]);
      if (cancelled) return;

      const user = authData.user;
      setUserId(user?.id || null);
      userIdRef.current = user?.id || null;
      setStream(streamRes);
      if (streamRes) applyStageRow(streamRes);

      const hostFlagValue = streamRes ? Boolean(streamRes.host_id && user && streamRes.host_id === user.id) : false;
      const amHost = hostFlagValue || (isDemo && Boolean(user) && /^live-\d+$/.test(streamId)) || (isDemo && Boolean(user) && streamId.startsWith('live-') && !streamId.startsWith('live-stream-'));
      setIsHost(amHost);
      isHostRef.current = amHost;

      let myName = 'You';
      if (user) {
        const { data: profile } = await client
          .from('profiles')
          .select('display_name,country_code,avatar_url')
          .eq('id', user.id)
          .maybeSingle();
        if (cancelled) return;
        if (profile?.display_name) {
          myName = profile.display_name;
          profileNameRef.current = myName;
          setDisplayName(myName);
        }
      }
      setLoading(false);
      if (!user) return;

      const channel = client.channel(`live-stream:${streamId}`, {
        config: { presence: { key: user.id } },
      });
      channelRef.current = channel;

      channel
        .on('presence', { event: 'sync' }, () => {
          const state = channel.presenceState<ViewerPresence>();
          setViewers(Object.values(state).flat() as ViewerPresence[]);
        })
        .on('presence', { event: 'join' }, ({ newPresences }) => {
          if (isHostRef.current) return;
          const joins = newPresences as unknown as ViewerPresence[];
          if (joins.some((p) => p.is_host)) {
            setHostLive(true);
            void createViewerPeer();
          }
        })
        .on('broadcast', { event: 'offer' }, ({ payload }) => void handleSignal(payload))
        .on('broadcast', { event: 'answer' }, ({ payload }) => void handleSignal(payload))
        .on('broadcast', { event: 'ice-candidate' }, ({ payload }) => void handleSignal(payload))
        .on('broadcast', { event: 'host-live' }, () => {
          if (!isHostRef.current) {
            setHostLive(true);
            void createViewerPeer();
          }
        })
        .on('broadcast', { event: 'comment' }, ({ payload }) => {
          const msg = payload as LiveCommentMsg;
          if (msg?.id) {
            setComments((prev) => (prev.some((c) => c.id === msg.id) ? prev : [...prev, msg]));
          }
        })
        .on('broadcast', { event: 'heart' }, ({ payload }) => {
          const p = payload as { id: string; left?: number };
          if (!p?.id) return;
          setHeartCount((n) => n + 1);
          const heart: FloatingHeart = {
            id: p.id,
            left: typeof p.left === 'number' ? p.left : 45 + Math.random() * 40,
            delay: Math.random() * 0.4,
          };
          setHearts((prev) => [...prev.slice(-14), heart]);
          setTimeout(() => setHearts((prev) => prev.filter((h) => h.id !== heart.id)), 3200);
        })
        .subscribe(async (status) => {
          if (status !== 'SUBSCRIBED') return;
          await channel.track({
            user_id: user.id,
            display_name: myName,
            country_code: null,
            avatar_url: null,
            is_host: amHost,
          } satisfies ViewerPresence);
          if (!amHost) {
            // Ask the host (if present) to connect us.
            setTimeout(() => void createViewerPeer(), 400);
          } else {
            await startHostCamera('user');
          }
        });
    };

    void init();

    if (!isDemo) {
      const stageChannel = client
        .channel(`live-stream-stage:${streamId}`)
        .on(
          'postgres_changes',
          { event: 'UPDATE', schema: 'public', table: 'live_streams', filter: `id=eq.${streamId}` },
          ({ new: row }) => applyStageRow(row as unknown as { stage_user_ids?: unknown; raised_hand_ids?: unknown; muted_user_ids?: unknown })
        )
        .subscribe();
      stageChannelRef.current = stageChannel;
    }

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
      closePeer();
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [streamId]);


  useEffect(() => {
    commentsEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [comments]);

  const toggleMic = () => {
    const next = !micMuted;
    setMicMuted(next);
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCam = () => {
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const switchCamera = async () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    if (isHost) await startHostCamera(next);
  };

  const sendHeart = async () => {
    const id = `${userIdRef.current || 'guest'}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const left = 45 + Math.random() * 40;
    setHeartCount((n) => n + 1);
    const heart: FloatingHeart = { id, left, delay: 0 };
    setHearts((prev) => [...prev.slice(-14), heart]);
    setTimeout(() => setHearts((prev) => prev.filter((h) => h.id !== id)), 3200);
    await sendSignal('heart', { id, left });
  };

  const sendComment = async () => {
    const body = draft.trim();
    if (!body || !userId) return;
    const msg: LiveCommentMsg = {
      id: `${userId}-${Date.now()}`,
      user_id: userId,
      display_name: displayName,
      body,
      created_at: new Date().toISOString(),
    };
    setComments((prev) => [...prev, msg]);
    setDraft('');
    await sendSignal('comment', msg as unknown as Record<string, unknown>);
    // Persist when the real comments table exists (best-effort).
    if (supabase && !isDemo) {
      void supabase
        .from('live_comments')
        .insert({ stream_id: streamId, user_id: userId, body })
        .then(() => undefined);
    }
  };

  const myRaised = Boolean(userId && raisedIds.includes(userId));
  const myOnStage = Boolean(userId && stageIds.includes(userId));
  const myDbMuted = Boolean(userId && dbMutedIds.includes(userId));

  const toggleRaiseHand = async () => {
    if (!userId || isHost) return;
    const next = myRaised
      ? raisedIdsRef.current.filter((id) => id !== userId)
      : Array.from(new Set([...raisedIdsRef.current, userId]));
    await saveStage({ raised_hand_ids: next });
    void sendSignal('hand-raised', { user_id: userId, display_name: displayName, raised: !myRaised });
  };

  const approveViewer = async (targetId: string) => {
    if (!isHostRef.current || !targetId) return;
    await saveStage({
      stage_user_ids: Array.from(new Set([...stageIdsRef.current, targetId])),
      raised_hand_ids: raisedIdsRef.current.filter((id) => id !== targetId),
      muted_user_ids: dbMutedIdsRef.current.filter((id) => id !== targetId),
    });
    void sendSignal('comment', {
      id: `approve-${targetId}-${Date.now()}`,
      user_id: targetId,
      display_name: 'Host',
      body: 'You are on stage 🎙️',
      created_at: new Date().toISOString(),
    });
  };

  const toggleViewerMute = async (targetId: string) => {
    if (!isHostRef.current || !targetId) return;
    const muted = dbMutedIdsRef.current.includes(targetId);
    await saveStage({
      muted_user_ids: muted
        ? dbMutedIdsRef.current.filter((id) => id !== targetId)
        : Array.from(new Set([...dbMutedIdsRef.current, targetId])),
    });
  };

  // Host force-mute: if the host muted me on the row, silence my mic tracks.
  useEffect(() => {
    if (!myDbMuted) return;
    localStreamRef.current?.getAudioTracks().forEach((t) => { t.enabled = false; });
    setMicMuted(true);
  }, [myDbMuted]);

  const leave = () => {
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    router.push('/dashboard?tab=live');
  };


  return (
    <main className="min-h-dvh bg-[#0F0F13] text-white">
      <div className="mx-auto flex w-full max-w-2xl flex-col pb-44 pt-4">
        <header className="flex items-center gap-3 px-4">
          <button
            type="button"
            onClick={leave}
            aria-label="Back"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1A1A22] text-zinc-200 transition hover:text-white"
          >
            <ChevronLeft size={20} />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-white">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" aria-hidden="true" />
                LIVE
              </span>
              <span className="rounded-md bg-[#6C5CE7] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-white">
                {languageBadge(langCode)}
              </span>
              {stream?.category ? (
                <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-zinc-100">
                  {stream.category}
                </span>
              ) : null}
              <span className="text-[11px] font-semibold tabular-nums text-zinc-400">
                {viewerCount} watching
              </span>
            </div>
            <h1 className="mt-1.5 truncate text-lg font-extrabold leading-snug">{title}</h1>
            <p className="text-xs text-zinc-400">
              with <span className="font-semibold text-zinc-200">{hostName}</span>
              {loading ? ' · Loading stream…' : ''}
            </p>
          </div>
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#1A1A22] px-2.5 py-1 text-[11px] font-bold tabular-nums text-rose-300">
            <Heart size={12} className="fill-current" /> {heartCount}
          </span>
        </header>

        {/* Video stage */}
        <section aria-label="Live video" className="relative mt-4 overflow-hidden bg-black">
          <div className="relative aspect-[4/3] w-full sm:aspect-video">
            {!isHost ? (
              <video
                ref={remoteVideoRef}
                autoPlay
                playsInline
                className="absolute inset-0 h-full w-full object-cover"
              />
            ) : null}

            {(!isHost && !hostLive) || (isHost && !mediaReady) ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#182038] via-[#1A1A22] to-black px-6 text-center">
                <Avatar
                  name={hostName}
                  avatarUrl={hostAvatarUrl(stream?.host)}
                  countryFlag={hostFlag(stream?.host)}
                  size={84}
                />
                <p className="text-sm font-bold text-white">{hostName} is {isHost ? 'getting ready' : 'live'}</p>
                <p className="max-w-xs text-xs leading-relaxed text-zinc-400">
                  {isHost
                    ? 'Allow camera & microphone to start broadcasting. If blocked, viewers will still see your avatar.'
                    : 'Waiting for the host camera… you can already join the comments below.'}
                </p>
              </div>
            ) : null}

            {isHost && camOff && mediaReady ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70">
                <VideoOff size={28} className="text-zinc-400" />
                <p className="text-xs font-semibold text-zinc-300">Your camera is off</p>
              </div>
            ) : null}

            {/* Floating hearts */}
            <div className="pointer-events-none absolute inset-y-0 right-0 w-28 overflow-hidden" aria-hidden="true">
              {hearts.map((heart) => (
                <span
                  key={heart.id}
                  className="absolute bottom-6 animate-ht-heart text-rose-500"
                  style={{ left: `${Math.max(0, Math.min(90, heart.left - 45))}%`, animationDelay: `${heart.delay}s` }}
                >
                  <Heart size={20} className="fill-current" />
                </span>
              ))}
            </div>
          </div>

          {/* Self-view PiP for host */}
          {isHost && mediaReady ? (
            <div className="absolute bottom-3 left-3 overflow-hidden rounded-2xl ring-2 ring-white/20">
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="h-24 w-[4.5rem] object-cover sm:h-28 sm:w-20"
              />
            </div>
          ) : null}
        </section>


        {mediaError ? (
          <p className="mx-4 mt-3 rounded-2xl bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-200">
            {mediaError}
          </p>
        ) : null}

        {viewers.length > 0 ? (
          <section aria-label="Watching now" className="mt-4 px-4">
            <h2 className="text-xs font-bold uppercase tracking-wide text-zinc-400">
              Watching ({viewers.length})
            </h2>
            <div className="mt-2 flex flex-wrap gap-2.5">
              {viewers.slice(0, 12).map((v) => (
                <div key={v.user_id} className="flex items-center gap-2 rounded-full bg-[#1A1A22] py-1 pl-1 pr-3 ring-1 ring-white/5">
                  <Avatar
                    name={v.display_name}
                    avatarUrl={v.avatar_url}
                    countryFlag={getCountryInfo(v.country_code).flag}
                    size={28}
                  />
                  <span className="max-w-24 truncate text-xs font-semibold text-zinc-200">{v.display_name}</span>
                  {raisedIds.includes(v.user_id) ? <span aria-label="Hand raised" title="Hand raised">✋</span> : null}
                  {v.is_host ? (
                    <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-extrabold text-white">HOST</span>
                  ) : null}
                  {isHost && !v.is_host ? (
                    <span className="inline-flex items-center gap-1">
                      {raisedIds.includes(v.user_id) ? (
                        <button
                          type="button"
                          onClick={() => void approveViewer(v.user_id)}
                          aria-label={`Approve ${v.display_name} to speak`}
                          className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-500 text-[10px] font-extrabold text-white"
                        >
                          ✓
                        </button>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => void toggleViewerMute(v.user_id)}
                        aria-label={dbMutedIds.includes(v.user_id) ? 'Unmute viewer' : 'Mute viewer'}
                        className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#262630] text-[9px] font-bold text-zinc-200"
                      >
                        {dbMutedIds.includes(v.user_id) ? '🔊' : '🔇'}
                      </button>
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          </section>
        ) : null}

        <section aria-label="Comments" className="mt-6 flex min-h-[160px] flex-col px-4">
          <h2 className="text-xs font-bold uppercase tracking-wide text-zinc-400">
            Comments ({comments.length})
          </h2>
          <div className="mt-2.5 flex flex-col gap-1.5">
            {comments.length === 0 ? (
              <p className="rounded-2xl bg-[#1A1A22] px-3.5 py-3 text-xs text-zinc-500">
                Be the first to say hello in the comments.
              </p>
            ) : (
              comments.map((c) => (
                <div
                  key={c.id}
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${
                    c.user_id === userId ? 'self-end bg-[#6C5CE7] text-white' : 'self-start bg-[#1A1A22] text-zinc-100'
                  }`}
                >
                  {c.user_id !== userId ? (
                    <span className="block text-[11px] font-bold text-indigo-300">{c.display_name}</span>
                  ) : null}
                  <span className="whitespace-pre-wrap">{c.body}</span>
                </div>
              ))
            )}
            <div ref={commentsEndRef} />
          </div>
        </section>
      </div>


      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/5 bg-[#0F0F13]/95 backdrop-blur">
        <div className="mx-auto w-full max-w-2xl px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void sendComment();
            }}
          >
            <label className="sr-only" htmlFor="live-comment-input">
              Add a comment
            </label>
            <input
              id="live-comment-input"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Add a comment…"
              className="min-w-0 flex-1 rounded-full border border-white/10 bg-[#1A1A22] px-4 py-2.5 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#6C5CE7]"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              aria-label="Send comment"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6C5CE7] text-white transition hover:bg-[#5B46F6] disabled:opacity-50"
            >
              <Send size={17} />
            </button>
          </form>

          <div className="mt-3 flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => void sendHeart()}
              aria-label="Send a heart"
              className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 transition hover:bg-rose-500/25 active:scale-95"
            >
              <Heart size={20} className="fill-current" />
            </button>

            {!isHost ? (
              <button
                type="button"
                onClick={() => void toggleRaiseHand()}
                aria-pressed={myRaised}
                aria-label={myRaised ? 'Lower hand' : 'Raise hand to speak'}
                className={`inline-flex h-12 items-center gap-1.5 rounded-full px-4 text-[13px] font-bold transition active:scale-95 ${
                  myRaised ? 'bg-amber-400 text-black' : 'bg-[#262630] text-zinc-100 hover:bg-[#32323e]'
                }`}
              >
                ✋ {myRaised ? (myOnStage ? 'On stage' : 'Hand raised') : 'Raise hand'}
              </button>
            ) : null}

            {isHost ? (
              <>
                <button
                  type="button"
                  onClick={toggleCam}
                  aria-label={camOff ? 'Turn camera on' : 'Turn camera off'}
                  className={`inline-flex h-12 w-12 items-center justify-center rounded-full transition ${
                    camOff ? 'bg-zinc-700 text-white' : 'bg-[#262630] text-white hover:bg-[#32323e]'
                  }`}
                >
                  {camOff ? <VideoOff size={20} /> : <Video size={20} />}
                </button>
                <button
                  type="button"
                  onClick={toggleMic}
                  aria-label={micMuted ? 'Unmute microphone' : 'Mute microphone'}
                  className={`inline-flex h-12 w-12 items-center justify-center rounded-full transition ${
                    micMuted ? 'bg-zinc-700 text-white' : 'bg-emerald-500 text-white'
                  }`}
                >
                  {micMuted ? <MicOff size={20} /> : <Mic size={20} />}
                </button>
                <button
                  type="button"
                  onClick={() => void switchCamera()}
                  aria-label="Switch camera"
                  className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-[#262630] text-white transition hover:bg-[#32323e]"
                >
                  <RefreshCw size={19} />
                </button>
              </>
            ) : null}

            <button
              type="button"
              onClick={leave}
              aria-label={isHost ? 'End stream' : 'Leave stream'}
              className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-rose-600 text-white transition hover:bg-rose-500"
            >
              <PhoneOff size={20} />
            </button>
          </div>
          <p className="mt-2 text-center text-[11px] text-zinc-500">
            {isHost
              ? mediaReady
                ? 'You are live — viewers can tap the heart to cheer you on.'
                : 'Your camera will turn on when you allow access.'
              : 'Tap the heart to send love to the host.'}
          </p>
        </div>
      </div>
    </main>
  );
}
