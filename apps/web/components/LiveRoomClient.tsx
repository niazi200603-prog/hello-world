'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Gift,
  Hand,
  Heart,
  Mic,
  MicOff,
  RefreshCw,
  Send,
  Video,
  VideoOff,
  X,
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
  kind?: 'chat' | 'system' | 'gift';
  giftName?: string;
  coins?: number;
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
  const [showGiftDrawer, setShowGiftDrawer] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [ccOn, setCcOn] = useState(false);
  const [showEndConfirm, setShowEndConfirm] = useState(false);
  const [ended, setEnded] = useState(false);
  const [endedBanner, setEndedBanner] = useState('');
  const [remoteStreams, setRemoteStreams] = useState<Map<string, MediaStream>>(new Map());
  const [speakingIds, setSpeakingIds] = useState<string[]>([]);
  const peersRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const streamRefHostId = useRef<string[]>([]);
  const enteredRef = useRef<Set<string>>(new Set());
  const { gifts, sendGift } = useRoomGifts(streamId, 'live', isDemo);
  const { cumulative, logJoined, logLeft } = usePresenceLog(streamId, 'live', userId, isDemo);
  const { caption, supported: ccSupported } = useLiveCaptions(ccOn);
  const cumulativeRef = useRef(0);
  cumulativeRef.current = cumulative;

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
  const hostId = stream?.host_id || null;
  const presentUsers: PresentUser[] = viewers.map((v) => ({
    user_id: v.user_id, display_name: v.display_name, country_code: v.country_code,
    avatar_url: v.avatar_url, is_host: v.is_host, is_speaker: stageIds.includes(v.user_id),
  }));
  const stageUserIds = [...new Set([hostId, ...stageIds].filter(Boolean) as string[])].slice(0, 4);
  const stageUsers = stageUserIds.map((id) => {
    const v = viewers.find((x) => x.user_id === id);
    const isHostUser = id === hostId || Boolean(stream?.host_id && id === stream.host_id);
    return {
      id, isHost: isHostUser,
      name: isHostUser ? hostName : v?.display_name || 'Guest',
      avatarUrl: isHostUser ? hostAvatarUrl(stream?.host) : v?.avatar_url || null,
      country: isHostUser ? stream?.host?.country_code : v?.country_code,
      muted: isHostUser ? micMuted && isHost : dbMutedIds.includes(id),
      camOffFlag: isHostUser ? camOff && isHost : false,
    };
  });
  const stageGridClass = stageUsers.length <= 1 ? 'hw-live-stage-1' : stageUsers.length === 2 ? 'hw-live-stage-2' : 'hw-live-stage-grid';
  const presentCumulative = Math.max(cumulative, cumulativeRef.current, presentUsers.length, viewers.length);

  const sendSignal = useCallback(
    async (event: string, payload: Record<string, unknown>) => {
      await channelRef.current?.send({ type: 'broadcast', event, payload });
    },
    []
  );

  const closePeer = useCallback((peerId?: string) => {
    if (peerId) {
      const pc = peersRef.current.get(peerId);
      if (pc) { pc.onicecandidate = null; pc.ontrack = null; pc.onnegotiationneeded = null; pc.close(); peersRef.current.delete(peerId); }
      setRemoteStreams((prev) => { const next = new Map(prev); next.delete(peerId); return next; });
      setSpeakingIds((prev) => prev.filter((id) => id !== peerId));
      return;
    }
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.onnegotiationneeded = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    peersRef.current.forEach((pc) => { pc.onicecandidate = null; pc.ontrack = null; pc.close(); });
    peersRef.current.clear();
    setRemoteStreams(new Map());
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
  }, []);

  const ensurePeer = useCallback(async (peerId: string, withLocalTracks: boolean) => {
    if (!channelRef.current || !userIdRef.current || peerId === userIdRef.current) return null;
    let pc = peersRef.current.get(peerId);
    if (pc) return pc;
    pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    peersRef.current.set(peerId, pc);
    if (withLocalTracks && localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => pc!.addTrack(t, localStreamRef.current as MediaStream));
    } else if (!withLocalTracks) {
      pc.addTransceiver('video', { direction: 'recvonly' });
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }
    pc.ontrack = (event) => {
      if (event.streams[0]) {
        setRemoteStreams((prev) => new Map(prev).set(peerId, event.streams[0]));
        if (remoteVideoRef.current) remoteVideoRef.current.srcObject = event.streams[0];
      }
    };
    pc.onicecandidate = (event) => {
      if (event.candidate) void sendSignal('ice-candidate', { from: userIdRef.current, to: peerId, candidate: event.candidate.toJSON() });
    };
    return pc;
  }, [sendSignal]);

  const negotiateTo = useCallback(async (peerId: string, withLocalTracks: boolean) => {
    const pc = await ensurePeer(peerId, withLocalTracks);
    if (!pc || pc.signalingState !== 'stable') return;
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await sendSignal('offer', { from: userIdRef.current, to: peerId, description: pc.localDescription });
    } catch { /* renegotiation race */ }
  }, [ensurePeer, sendSignal]);

  const syncStagePeers = useCallback(async () => {
    const me = userIdRef.current;
    if (!me) return;
    const wantsSend = isHostRef.current || stageIdsRef.current.includes(me);
    const targets = [...new Set([...streamRefHostId.current, ...stageIdsRef.current])].filter((id) => id && id !== me);
    for (const target of targets.slice(0, 4)) {
      void negotiateTo(target, wantsSend);
    }
    peersRef.current.forEach((_pc, peerId) => {
      if (!targets.includes(peerId)) closePeer(peerId);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ensurePeer, negotiateTo, closePeer]);

  const createViewerPeer = useCallback(async () => {
    const hostPeerId = streamRefHostId.current[0];
    const targets = [...new Set([...streamRefHostId.current, ...stageIdsRef.current])].filter((id) => id !== userIdRef.current);
    const useTargets = targets.length ? targets : hostPeerId ? [hostPeerId] : [];
    for (const t of useTargets.slice(0, 4)) {
      void negotiateTo(t, false);
    }
    if (!useTargets.length && !isHostRef.current) {
      // No stage known yet — host-live broadcast will re-trigger sync.
    }
  }, [negotiateTo]);

  const handleSignal = useCallback(
    async (payload: {
      from?: string;
      to?: string;
      description?: RTCSessionDescriptionInit;
      candidate?: RTCIceCandidateInit;
    }) => {
      const me = userIdRef.current;
      if (!me || !payload.from || payload.from === me) return;
      if (payload.to && payload.to !== me) return;
      try {
        const peerId = payload.from;
        const wantsSend = isHostRef.current || stageIdsRef.current.includes(me);
        const pc = await ensurePeer(peerId, wantsSend);
        if (!pc) return;
        pcRef.current = pc;
        if (payload.description?.type === 'offer' && payload.description) {
          await pc.setRemoteDescription(payload.description);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await sendSignal('answer', { from: me, to: peerId, description: pc.localDescription });
        } else if (payload.description?.type === 'answer' && payload.description) {
          await pc.setRemoteDescription(payload.description);
        } else if (payload.candidate) {
          await pc.addIceCandidate(payload.candidate).catch(() => undefined);
        }
      } catch {
        // Stale signal — ignore.
      }
    },
    [ensurePeer, sendSignal]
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
        // Swap outgoing tracks on every live peer, if any.
        const videoTrack = stream.getVideoTracks()[0];
        const audioTrack = stream.getAudioTracks()[0];
        const swap = (pc: RTCPeerConnection) => pc.getSenders().forEach((sender) => {
          if (sender.track?.kind === 'video' && videoTrack) void sender.replaceTrack(videoTrack);
          if (sender.track?.kind === 'audio' && audioTrack) void sender.replaceTrack(audioTrack);
        });
        if (pcRef.current) swap(pcRef.current);
        peersRef.current.forEach((pc) => swap(pc));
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
      if (streamRes?.host_id) streamRefHostId.current = [streamRes.host_id];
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
          const list = Object.values(state).flat() as ViewerPresence[];
          setViewers(list);
          const hostP = list.find((p) => p.is_host);
          if (hostP?.user_id && !streamRefHostId.current.includes(hostP.user_id)) streamRefHostId.current = [hostP.user_id];
        })
        .on('presence', { event: 'join' }, ({ newPresences }) => {
          const joins = newPresences as unknown as ViewerPresence[];
          joins.forEach((p) => {
            if (p.is_host && p.user_id) streamRefHostId.current = [p.user_id];
            if (p.user_id && p.user_id !== user.id && !enteredRef.current.has(p.user_id)) {
              enteredRef.current.add(p.user_id);
              if (p.user_id !== userIdRef.current) {
                setComments((prev) => [...prev, {
                  id: `entered-${p.user_id}-${Date.now()}`, user_id: p.user_id,
                  display_name: p.display_name || 'Someone', body: `${p.display_name || 'Someone'} entered the room`,
                  created_at: new Date().toISOString(), kind: 'system',
                }]);
              }
            }
          });
          if (joins.some((p) => p.is_host || stageIdsRef.current.includes(p.user_id))) {
            setHostLive(true);
            void createViewerPeer();
            if (isHostRef.current) setTimeout(() => void syncStagePeers(), 300);
          }
          if (!isHostRef.current && joins.some((p) => p.is_host)) void createViewerPeer();
        })
        .on('presence', { event: 'leave' }, ({ leftPresences }) => {
          const leaves = leftPresences as unknown as ViewerPresence[];
          leaves.forEach((p) => { if (p.user_id) closePeer(p.user_id); });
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
        .on('broadcast', { event: 'stage-media' }, ({ payload }) => {
          const p = payload as { user_id: string; speaking?: boolean; camOff?: boolean };
          if (!p?.user_id) return;
          if (p.speaking) setSpeakingIds((prev) => (prev.includes(p.user_id) ? prev : [...prev, p.user_id]));
          else setSpeakingIds((prev) => prev.filter((id) => id !== p.user_id));
        })
        .on('broadcast', { event: 'stream-ended' }, ({ payload }) => {
          const p = payload as { message?: string };
          setEnded(true);
          setEndedBanner(p?.message || 'The host ended the live stream.');
        })
        .on('broadcast', { event: 'gift' }, ({ payload }) => {
          const p = payload as { gift_name?: string; coins?: number; display_name?: string; user_id?: string };
          if (!p?.gift_name) return;
          setComments((prev) => [...prev, {
            id: `gift-b-${Date.now()}`, user_id: p.user_id || 'gift', display_name: p.display_name || 'Member',
            body: '', created_at: new Date().toISOString(), kind: 'gift', giftName: p.gift_name, coins: p.coins || 0,
          }]);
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
          logJoined();
          if (!amHost) {
            // Ask the host (if present) to connect us.
            setTimeout(() => void createViewerPeer(), 400);
          } else {
            await startHostCamera('user');
            setTimeout(() => void syncStagePeers(), 500);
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
          ({ new: row }) => {
            applyStageRow(row as unknown as { stage_user_ids?: unknown; raised_hand_ids?: unknown; muted_user_ids?: unknown });
            const r = row as unknown as { status?: string; is_live?: boolean };
            if ((r.status === 'ended' || r.is_live === false) && !isHostRef.current) {
              setEnded(true); setEndedBanner('The host ended the live stream.');
            }
            setTimeout(() => void syncStagePeers(), 350);
          }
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
    if (userIdRef.current) {
      setSpeakingIds((prev) => (next ? prev.filter((id) => id !== userIdRef.current) : [...new Set([...prev, userIdRef.current as string])]));
      void sendSignal('stage-media', { user_id: userIdRef.current, speaking: !next, camOff });
    }
  };

  const toggleCam = () => {
    const next = !camOff;
    setCamOff(next);
    localStreamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
    if (userIdRef.current) void sendSignal('stage-media', { user_id: userIdRef.current, speaking: !micMuted, camOff: next });
  };

  // Guest on stage: keep local media flowing when approved (acquire on demand).
  useEffect(() => {
    if (!userId || isHost || !stageIds.includes(userId)) return;
    let cancelled = false;
    void (async () => {
      if (!localStreamRef.current) {
        try {
          const s = await navigator.mediaDevices.getUserMedia({
            video: { facingMode, width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: { echoCancellation: true, noiseSuppression: true },
          });
          if (cancelled) { s.getTracks().forEach((t) => t.stop()); return; }
          localStreamRef.current = s;
          if (localVideoRef.current) localVideoRef.current.srcObject = s;
          setMediaReady(true);
        } catch { /* avatar fallback remains */ }
      }
      setTimeout(() => void syncStagePeers(), 300);
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageIds, userId, isHost]);

  const switchCamera = async () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    if (isHost) await startHostCamera(next);
    else if (localStreamRef.current) {
      try {
        const fresh = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
        const freshTrack = fresh.getVideoTracks()[0];
        if (freshTrack) {
          peersRef.current.forEach((pc) => pc.getSenders().forEach((s) => { if (s.track?.kind === 'video') void s.replaceTrack(freshTrack); }));
          const old = localStreamRef.current.getVideoTracks()[0];
          localStreamRef.current.removeTrack(old); old?.stop(); localStreamRef.current.addTrack(freshTrack);
          if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
        }
      } catch { /* keep current camera */ }
    }
  };

  const handleSendGift = async (gift: GiftDef) => {
    const row = await sendGift(gift, userId, displayName);
    const alert: LiveCommentMsg = {
      id: `gift-local-${row.id}`, user_id: userId || 'me', display_name: displayName, body: '',
      created_at: new Date().toISOString(), kind: 'gift', giftName: gift.name, coins: gift.coins,
    };
    setComments((prev) => [...prev, alert]);
    await sendSignal('gift', { user_id: userId, display_name: displayName, gift_name: gift.name, coins: gift.coins });
  };

  const removeFromStage = async (targetId: string) => {
    if (!isHostRef.current || !targetId) return;
    await saveStage({
      stage_user_ids: stageIdsRef.current.filter((id) => id !== targetId),
      muted_user_ids: Array.from(new Set([...dbMutedIdsRef.current, targetId])),
    });
    closePeer(targetId);
    setTimeout(() => void syncStagePeers(), 350);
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
    const currentStage = [...new Set([...streamRefHostId.current, ...stageIdsRef.current].filter(Boolean))];
    if (currentStage.length >= 4 && !currentStage.includes(targetId)) return;
    await saveStage({
      stage_user_ids: Array.from(new Set([...stageIdsRef.current, targetId])),
      raised_hand_ids: raisedIdsRef.current.filter((id) => id !== targetId),
      muted_user_ids: dbMutedIdsRef.current.filter((id) => id !== targetId),
    });
    setTimeout(() => void syncStagePeers(), 400);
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

  const leave = async () => {
    logLeft();
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    if (supabase && !isDemo && userId && /^[0-9a-f-]{36}$/i.test(streamId)) {
      void supabase.from('live_stream_participants').delete()
        .eq('stream_id', streamId).eq('user_id', userId).then(() => undefined);
      if (myOnStage) await saveStage({ stage_user_ids: stageIdsRef.current.filter((id) => id !== userId) });
    }
    router.push('/dashboard?tab=live');
  };

  const endStreamForEveryone = async () => {
    setShowEndConfirm(false);
    setEnded(true);
    setEndedBanner('You ended the live stream for everyone.');
    await sendSignal('stream-ended', { message: 'The host ended the live stream.' });
    localStreamRef.current?.getTracks().forEach((t) => t.stop());
    if (supabase && !isDemo && /^[0-9a-f-]{36}$/i.test(streamId)) {
      await supabase.from('live_streams').update({ status: 'ended', is_live: false }).eq('id', streamId).then(() => undefined);
    }
    router.push('/dashboard?tab=live');
  };

  // Record live_stream_participants presence (0005, best-effort).
  useEffect(() => {
    if (!userId || isDemo || !supabase || !/^[0-9a-f-]{36}$/i.test(streamId)) return;
    void supabase.from('live_stream_participants')
      .upsert({ stream_id: streamId, user_id: userId, is_host: isHost }, { onConflict: 'stream_id,user_id' })
      .then(() => undefined);
  }, [userId, isDemo, streamId, isHost]);


  if (ended) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#0F0F13] px-6 text-center text-white">
        <span className="text-4xl" aria-hidden="true">📺</span>
        <h1 className="text-lg font-extrabold">{endedBanner || 'This live stream has ended.'}</h1>
        <p className="max-w-sm text-sm text-zinc-400">Thanks for joining. Discover more live streams and voice rooms on Hello World.</p>
        <button type="button" onClick={() => router.push('/dashboard?tab=live')} className="mt-2 rounded-full bg-[#6C5CE7] px-5 py-2.5 text-sm font-extrabold text-white transition hover:bg-[#5B46F6]">Back to Live</button>
      </main>
    );
  }

  return (
    <main className="min-h-dvh bg-[#0F0F13] text-white">
      <div className="mx-auto flex w-full max-w-2xl flex-col pb-44 pt-4">
        <header className="flex items-start gap-3 px-4">
          <Avatar name={hostName} avatarUrl={hostAvatarUrl(stream?.host)} countryFlag={hostFlag(stream?.host)} size={44} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-600 px-2.5 py-1 text-[11px] font-extrabold tracking-wide text-white">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" aria-hidden="true" />LIVE
              </span>
              <span className="rounded-md bg-[#6C5CE7] px-2 py-0.5 text-[11px] font-extrabold tracking-wide text-white">{languageBadge(langCode)}</span>
              {stream?.category ? <span className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-bold text-zinc-100">{stream.category}</span> : null}
              <FollowHostButton hostId={hostId} currentUserId={userId} />
            </div>
            <h1 className="mt-1 truncate text-base font-extrabold leading-snug">{title}</h1>
            <p className="truncate text-xs text-zinc-400">with <span className="font-semibold text-zinc-200">{hostName}</span>{loading ? ' · Loading…' : ''} · <span className="tabular-nums">{viewerCount} watching</span></p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1.5">
            <div className="flex items-center gap-1.5">
              <GiftLeaderboard gifts={gifts} />
              <PresenceCounterPill present={presentUsers} cumulative={presentCumulative} />
              <button type="button" onClick={() => (isHost ? setShowEndConfirm(true) : void leave())} aria-label={isHost ? 'End live stream' : 'Leave stream'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#1A1A22] text-zinc-200 ring-1 ring-white/10 transition hover:bg-rose-600 hover:text-white active:scale-95">
                <X size={16} />
              </button>
            </div>
            <span className="inline-flex items-center gap-1 rounded-full bg-[#1A1A22] px-2 py-0.5 text-[10px] font-bold tabular-nums text-rose-300">
              <Heart size={11} className="fill-current" /> {heartCount}
            </span>
          </div>
        </header>
        {ccOn ? <CaptionsOverlay caption={caption} supported={ccSupported} /> : null}

        {/* Dynamic camera stage: 1x1 full-bleed / 2 split / 2x2 grid (max 4) */}
        <section aria-label="Live camera stage" className="relative mt-3">
          <div className={`grid ${stageGridClass} h-[52dvh] min-h-[280px] w-full gap-1 overflow-hidden rounded-3xl bg-black`}>
            {stageUsers.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#182038] via-[#1A1A22] to-black px-6 text-center">
                <Avatar name={hostName} avatarUrl={hostAvatarUrl(stream?.host)} countryFlag={hostFlag(stream?.host)} size={84} />
                <p className="text-sm font-bold">{hostName} is {isHost ? 'getting ready' : 'live'}</p>
                <p className="max-w-xs text-xs text-zinc-400">{isHost ? 'Allow camera & microphone to start broadcasting.' : 'Waiting for the host camera… you can already join the comments below.'}</p>
              </div>
            ) : stageUsers.map((u) => {
              const isMe = u.id === userId;
              const remoteStream = remoteStreams.get(u.id);
              const showVideo = isMe ? (mediaReady && !u.camOffFlag) : Boolean(remoteStream) && !u.camOffFlag;
              const speaking = speakingIds.includes(u.id) || (isMe && !micMuted);
              return (
                <div key={u.id} className="hw-live-tile relative min-h-0 overflow-hidden bg-[#1A1A22]">
                  {isMe ? (
                    <video ref={localVideoRef} autoPlay playsInline muted className={showVideo ? 'absolute inset-0 h-full w-full object-cover' : 'hidden'} />
                  ) : (
                    <video
                      ref={(el) => { if (el && remoteStream) el.srcObject = remoteStream; }}
                      autoPlay playsInline className={showVideo ? 'absolute inset-0 h-full w-full object-cover' : 'hidden'}
                    />
                  )}
                  {!showVideo ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#182038] via-[#1A1A22] to-black px-4 text-center">
                      <Avatar name={u.name} avatarUrl={u.avatarUrl} countryFlag={getCountryInfo(u.country).flag} size={64} />
                      {u.camOffFlag ? <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-400"><VideoOff size={13} /> Camera off</span> : null}
                    </div>
                  ) : null}
                  <span className="absolute bottom-2 right-2 inline-flex max-w-[80%] items-center gap-1 rounded-full bg-black/55 px-2.5 py-1 text-[11px] font-bold text-white backdrop-blur">
                    {speaking && !u.muted ? (
                      <span className="inline-flex items-end gap-[2px]" aria-label="Speaking" title="Speaking">
                        {[0, 1, 2].map((i) => <span key={i} className="h-2.5 w-[3px] origin-bottom animate-ht-eq rounded-full bg-emerald-400" style={{ animationDelay: `${i * 0.15}s` }} />)}
                      </span>
                    ) : u.muted ? <MicOff size={12} className="text-rose-300" aria-label="Muted" /> : <Mic size={12} className="text-emerald-300" />}
                    <span className="truncate">{u.name}</span><span aria-hidden="true">›</span>
                  </span>
                  {isHost && !u.isHost ? (
                    <span className="absolute left-2 top-2 flex gap-1.5">
                      <button type="button" onClick={() => void toggleViewerMute(u.id)} aria-label={dbMutedIds.includes(u.id) ? `Unmute ${u.name}` : `Mute ${u.name}`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-white backdrop-blur transition hover:bg-black/80">
                        {dbMutedIds.includes(u.id) ? <Mic size={13} /> : <MicOff size={13} />}
                      </button>
                      <button type="button" onClick={() => void removeFromStage(u.id)} aria-label={`Remove ${u.name} from camera`}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-rose-600/90 text-white backdrop-blur transition hover:bg-rose-500">
                        <X size={13} />
                      </button>
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
          <div className="pointer-events-none absolute inset-y-0 right-0 w-24 overflow-hidden" aria-hidden="true">
            {hearts.map((heart) => (
              <span key={heart.id} className="absolute bottom-6 animate-ht-heart text-rose-500" style={{ left: `${Math.max(0, Math.min(90, heart.left - 45))}%`, animationDelay: `${heart.delay}s` }}>
                <Heart size={20} className="fill-current" />
              </span>
            ))}
          </div>
        </section>


        {mediaError ? (
          <p className="mx-4 mt-3 rounded-2xl bg-amber-500/10 px-3.5 py-2.5 text-xs font-medium text-amber-200">
            {mediaError}
          </p>
        ) : null}

        {viewers.length > 0 ? (
          <section id="live-stage-requests" aria-label="Watching now" className="mt-4 scroll-mt-4 px-4">
            <h2 className="text-xs font-bold uppercase tracking-wide text-zinc-400">
              Watching ({viewers.length}){isHost ? ' · tap ✓ on a raised hand to bring them on camera' : ''}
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

        <section aria-label="Comments" className="mt-5 flex min-h-[160px] flex-col px-4">
          <h2 className="text-xs font-bold uppercase tracking-wide text-zinc-400">Live chat · {presentUsers.length} here</h2>
          <div className="mt-2.5 flex flex-col gap-1.5">
            <SafetyNoticeCard />
            {comments.map((c) => {
              if (c.kind === 'gift') return <GiftAlert key={c.id} name={c.display_name} giftName={c.giftName || 'Gift'} coins={c.coins || 0} />;
              if (c.kind === 'system') return (
                <p key={c.id} className="self-center rounded-full bg-white/5 px-3 py-1 text-center text-[11px] font-semibold text-zinc-400 animate-ht-fade-up">{c.body}</p>
              );
              return (
                <div key={c.id} className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${c.user_id === userId ? 'self-end bg-[#6C5CE7] text-white' : 'self-start bg-[#1A1A22] text-zinc-100'}`}>
                  {c.user_id !== userId ? <span className="block text-[11px] font-bold text-indigo-300">{c.display_name}</span> : null}
                  <span className="whitespace-pre-wrap">{c.body}</span>
                  {c.user_id !== userId ? <TranslateToggle text={c.body} /> : null}
                </div>
              );
            })}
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
              placeholder="Comment..."
              className="min-w-0 flex-1 rounded-full border border-white/10 bg-[#1A1A22] px-4 py-2.5 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#6C5CE7]"
            />
            <button type="submit" disabled={!draft.trim()} aria-label="Send comment"
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6C5CE7] text-white transition hover:bg-[#5B46F6] disabled:opacity-50">
              <Send size={17} />
            </button>
          </form>

          <div className="relative mt-3 flex items-center justify-center gap-2">
            <button type="button" onClick={() => void sendHeart()} aria-label="Send a heart"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-rose-500/15 text-rose-400 transition hover:bg-rose-500/25 active:scale-95">
              <Heart size={19} className="fill-current" />
            </button>
            {!isHost ? (
              <button type="button" onClick={() => void toggleRaiseHand()} aria-pressed={myRaised}
                aria-label={myRaised ? 'Lower hand' : 'Raise hand to join camera'}
                className={`inline-flex h-11 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-bold transition active:scale-95 ${myRaised ? 'bg-amber-400 text-black' : 'bg-[#262630] text-zinc-100 hover:bg-[#32323e]'}`}>
                <Hand size={17} /> {myOnStage ? 'On stage' : myRaised ? 'Hand raised' : 'Raise hand'}
              </button>
            ) : null}
            <CcButton active={ccOn} onToggle={() => setCcOn((v) => !v)} />
            <button type="button" onClick={() => setShowGiftDrawer(true)} aria-label="Send a gift"
              className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-amber-500/20 text-amber-300 transition hover:bg-amber-500/30 active:scale-95">
              <Gift size={20} />
            </button>
            <span className="relative">
              <ToolsDotsButton open={showTools} onToggle={() => setShowTools((v) => !v)} />
              <ToolsMenu open={showTools} onClose={() => setShowTools(false)} isHost={isHost} actions={{
                micMuted, onToggleMic: toggleMic,
                camOff, onToggleCamera: toggleCam,
                onFlipCamera: () => void switchCamera(),
                onManageStage: () => { document.getElementById('live-stage-requests')?.scrollIntoView({ behavior: 'smooth' }); },
              }} />
            </span>
          </div>
          <p className="mt-2 text-center text-[11px] text-zinc-500">
            {isHost ? (mediaReady ? 'You are live — tap 🎁 to receive gifts.' : 'Your camera will turn on when you allow access.') : 'Tap ✋ to request the camera stage · up to 4 on camera.'}
          </p>
        </div>
      </div>

      <GiftDrawer open={showGiftDrawer} onClose={() => setShowGiftDrawer(false)} onSend={(g) => void handleSendGift(g)} />
      {showEndConfirm ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm" role="alertdialog" aria-modal="true" aria-label="End live stream">
          <div className="w-full max-w-sm animate-ht-fade-up rounded-3xl bg-[#1F1F28] p-5 text-white ring-1 ring-white/10">
            <h2 className="text-base font-extrabold">End Live Stream for everyone?</h2>
            <p className="mt-2 text-sm text-zinc-400">The stream will end for all viewers and guests immediately. This cannot be undone.</p>
            <div className="mt-5 flex gap-2">
              <button type="button" onClick={() => setShowEndConfirm(false)} className="flex-1 rounded-full bg-[#262630] px-4 py-2.5 text-sm font-bold transition hover:bg-[#32323e]">Keep going</button>
              <button type="button" onClick={() => void endStreamForEveryone()} className="flex-1 rounded-full bg-rose-600 px-4 py-2.5 text-sm font-extrabold transition hover:bg-rose-500">End stream</button>
            </div>
          </div>
        </div>
      ) : null}
    </main>
  );
}
