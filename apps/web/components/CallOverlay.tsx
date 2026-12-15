'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Expand,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  RefreshCw,
  Video,
  VideoOff,
  Volume2,
} from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import { getCountryInfo } from '../lib/helpers';
import Avatar from './Avatar';

export type CallType = 'voice' | 'video';
export type CallStatus = 'idle' | 'ringing-out' | 'ringing-in' | 'connecting' | 'active' | 'ended';

export interface CallPeer {
  id: string;
  display_name: string;
  username?: string | null;
  country_code?: string | null;
  avatar_url?: string | null;
}

export interface CallSignalPayload {
  from: string;
  to?: string;
  type?: CallType;
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  outcome?: 'accepted' | 'declined' | 'ended' | 'missed';
  durationSeconds?: number;
}

interface CallOverlayProps {
  /** My user id. */
  currentUserId: string;
  /** My display name (shown to the peer in signaling payloads is not needed). */
  currentUserName?: string;
  /** Active conversation id — calls are scoped to it. */
  conversationId: string | null;
  /** The other participant in this conversation, if known. */
  peer: CallPeer | null;
  /** Controlled call state lifted from MessagesTab. */
  callType: CallType | null;
  status: CallStatus;
  onStatusChange: (status: CallStatus) => void;
  onCallTypeChange: (type: CallType | null) => void;
  /** Called when this side starts an outgoing call. */
  onOutgoingCall: (type: CallType) => void;
  /** Called after the call ends so the parent can log a [CALL] bubble. */
  onCallEnded: (outcome: 'accepted' | 'declined' | 'missed' | 'ended', durationSeconds: number, type: CallType) => void;
  /** PiP minimized state (WhatsApp-style floating call). */
  minimized?: boolean;
  onMinimizedChange?: (minimized: boolean) => void;
  /** Durable call_sessions row id (global CallManager, migration 0005). */
  sessionId?: string | null;
  /** Suppress incoming UI when the global CallManager owns this call. */
  suppressIncoming?: boolean;
}

const RING_TIMEOUT_MS = 30000;

export default function CallOverlay({
  currentUserId,
  conversationId,
  peer,
  callType,
  status,
  onStatusChange,
  onCallTypeChange,
  onOutgoingCall,
  onCallEnded,
  minimized = false,
  onMinimizedChange,
  sessionId = null,
  suppressIncoming = false,
}: CallOverlayProps) {
  const [isMuted, setIsMuted] = useState(false);
  const [isCamOff, setIsCamOff] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [elapsed, setElapsed] = useState(0);
  const [errorText, setErrorText] = useState('');
  const [speakerOn, setSpeakerOn] = useState(false);

  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const statusRef = useRef<CallStatus>(status);
  statusRef.current = status;
  const callTypeRef = useRef<CallType | null>(callType);
  callTypeRef.current = callType;
  const startedAtRef = useRef<number | null>(null);
  const ringTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endedLogSentRef = useRef(false);
  const sessionIdRef = useRef<string | null>(sessionId);
  sessionIdRef.current = sessionId;

  const sendSignal = useCallback(
    async (event: string, payload: CallSignalPayload) => {
      await channelRef.current?.send({ type: 'broadcast', event, payload });
    },
    []
  );

  const cleanupMedia = useCallback(() => {
    if (ringTimerRef.current) {
      clearTimeout(ringTimerRef.current);
      ringTimerRef.current = null;
    }
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    if (pcRef.current) {
      pcRef.current.onicecandidate = null;
      pcRef.current.ontrack = null;
      pcRef.current.close();
      pcRef.current = null;
    }
    if (localVideoRef.current) localVideoRef.current.srcObject = null;
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
    if (remoteAudioRef.current) remoteAudioRef.current.srcObject = null;
  }, []);

  const persistSession = useCallback(
    async (nextStatus: 'accepted' | 'declined' | 'ended', durationSeconds: number) => {
      const sid = sessionIdRef.current;
      if (!supabase || !sid || sid.startsWith('local-')) return;
      await supabase.from('call_sessions').update({
        status: nextStatus,
        started_at: nextStatus === 'accepted' ? new Date().toISOString() : undefined,
        ended_at: nextStatus === 'accepted' ? undefined : new Date().toISOString(),
        duration_seconds: nextStatus === 'accepted' ? undefined : durationSeconds > 0 ? durationSeconds : undefined,
      }).eq('id', sid).then(() => undefined);
    },
    []
  );

  const finishCall = useCallback(
    (outcome: 'accepted' | 'declined' | 'missed' | 'ended', durationSeconds: number) => {
      const type = callTypeRef.current || 'voice';
      if (outcome !== 'accepted') void persistSession(outcome === 'declined' ? 'declined' : 'ended', durationSeconds);
      onMinimizedChange?.(false);
      cleanupMedia();
      onStatusChange('ended');
      onCallTypeChange(null);
      setElapsed(0);
      startedAtRef.current = null;
      if (!endedLogSentRef.current) {
        endedLogSentRef.current = true;
        onCallEnded(outcome, durationSeconds, type);
      }
      setTimeout(() => {
        if (statusRef.current === 'ended') onStatusChange('idle');
        endedLogSentRef.current = false;
      }, 2500);
    },
    [cleanupMedia, onCallEnded, onCallTypeChange, onMinimizedChange, onStatusChange, persistSession]
  );

  const ensurePeerConnection = useCallback(async () => {
    if (pcRef.current) return pcRef.current;
    const pc = new RTCPeerConnection({
      iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
    });
    pcRef.current = pc;

    streamRef.current?.getTracks().forEach((track) => {
      pc.addTrack(track, streamRef.current as MediaStream);
    });

    pc.ontrack = (event) => {
      const remoteStream = event.streams[0];
      if (!remoteStream) return;
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
      if (remoteAudioRef.current) remoteAudioRef.current.srcObject = remoteStream;
    };

    pc.onicecandidate = (event) => {
      if (event.candidate && peer?.id) {
        void sendSignal('ice-candidate', {
          from: currentUserId,
          to: peer.id,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected' && statusRef.current === 'connecting') {
        onStatusChange('active');
        startedAtRef.current = Date.now();
      }
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
        // Remote hung up (or network died) — settle the UI.
        if (statusRef.current === 'active' || statusRef.current === 'connecting') {
          finishCall('ended', startedAtRef.current ? Math.floor((Date.now() - startedAtRef.current) / 1000) : 0);
        }
      }
    };

    return pc;
  }, [currentUserId, peer?.id, sendSignal, finishCall, onStatusChange]);

  const getLocalStream = useCallback(
    async (type: CallType, facing: 'user' | 'environment') => {
      const constraints: MediaStreamConstraints =
        type === 'video'
          ? { video: { facingMode: facing, width: { ideal: 1280 }, height: { ideal: 720 } }, audio: true }
          : { audio: { echoCancellation: true, noiseSuppression: true }, video: false };
      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      if (type === 'video' && localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      return stream;
    },
    []
  );

  const handleSignal = useCallback(
    async (payload: CallSignalPayload) => {
      if (!payload.from || payload.from === currentUserId) return;
      if (payload.to && payload.to !== currentUserId) return;
      const currentStatus = statusRef.current;

      try {
        // Call-control events (offer/decline/end) arrive on their own
        // broadcast listeners in the subscription effect below; this handler
        // only deals with SDP / ICE payloads.
        if (payload.description?.type === 'offer' && payload.description) {
          if (currentStatus !== 'ringing-in' && currentStatus !== 'connecting' && currentStatus !== 'active') return;
          const pc = await ensurePeerConnection();
          await pc.setRemoteDescription(payload.description);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          await sendSignal('answer', {
            from: currentUserId,
            to: payload.from,
            description: pc.localDescription || undefined,
          });
          if (statusRef.current === 'ringing-in') onStatusChange('connecting');
          return;
        }
        if (payload.description?.type === 'answer' && payload.description) {
          const pc = pcRef.current;
          if (!pc) return;
          await pc.setRemoteDescription(payload.description);
          if (statusRef.current === 'ringing-out' || statusRef.current === 'connecting') {
            onStatusChange('active');
            startedAtRef.current = Date.now();
          }
          return;
        }
        if (payload.candidate) {
          const pc = pcRef.current;
          if (pc) await pc.addIceCandidate(payload.candidate).catch(() => undefined);
        }
      } catch {
        // Stale signal — ignore.
      }
    },
    [currentUserId, ensurePeerConnection, onStatusChange, sendSignal]
  );

  // Signaling channel key: conversation-scoped when known; global calls
  // (conversation_id null, migration 0005) fall back to a deterministic
  // caller/callee-sorted pair key both peers derive independently.
  const signalingKey = conversationId
    || (peer?.id ? `dm:${[currentUserId, peer.id].sort().join(':')}` : null);

  // Subscribe to the per-conversation signaling channel + detect incoming calls.
  useEffect(() => {
    if (!supabase || !signalingKey || !currentUserId) return;
    // Capture narrowed client: `supabase` is a module-level nullable import, so
    // TS loses narrowing inside the cleanup closure below.
    const client = supabase;
    const channel = client.channel(`call:${signalingKey}:${currentUserId}`, {
      config: { broadcast: { self: false } },
    });
    channelRef.current = channel;

    channel
      .on('broadcast', { event: 'call-offer' }, ({ payload }) => {
        const p = payload as CallSignalPayload;
        if (!p.from || p.from === currentUserId || (p.to && p.to !== currentUserId)) return;
        if (statusRef.current !== 'idle' && statusRef.current !== 'ended') return;
        if (suppressIncoming) return; // global CallManager owns ringing
        onCallTypeChange(p.type === 'video' ? 'video' : 'voice');
        callTypeRef.current = p.type === 'video' ? 'video' : 'voice';
        onStatusChange('ringing-in');
        // Ring timeout → missed.
        if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
        ringTimerRef.current = setTimeout(() => {
          if (statusRef.current === 'ringing-in') {
            void sendSignal('call-ended', {
              from: currentUserId,
              to: p.from,
              outcome: 'missed',
            });
            finishCall('missed', 0);
          }
        }, RING_TIMEOUT_MS);
      })
      .on('broadcast', { event: 'offer' }, ({ payload }) => void handleSignal(payload as CallSignalPayload))
      .on('broadcast', { event: 'answer' }, ({ payload }) => void handleSignal(payload as CallSignalPayload))
      .on('broadcast', { event: 'ice-candidate' }, ({ payload }) => void handleSignal(payload as CallSignalPayload))
      .on('broadcast', { event: 'call-accepted' }, ({ payload }) => {
        const p = payload as CallSignalPayload;
        if (p.from === currentUserId) return;
        onStatusChange('connecting');
      })
      .on('broadcast', { event: 'call-declined' }, ({ payload }) => {
        const p = payload as CallSignalPayload;
        if (p.from === currentUserId) return;
        finishCall('declined', 0);
      })
      .on('broadcast', { event: 'call-ended' }, ({ payload }) => {
        const p = payload as CallSignalPayload;
        if (p.from === currentUserId) return;
        const duration = startedAtRef.current
          ? Math.floor((Date.now() - startedAtRef.current) / 1000)
          : 0;
        if (p.outcome === 'missed') {
          finishCall('missed', 0);
        } else if (p.outcome === 'declined') {
          finishCall('declined', 0);
        } else {
          finishCall('ended', duration);
        }
      })
      .subscribe();

    return () => {
      void client.removeChannel(channel);
      if (channelRef.current === channel) channelRef.current = null;
    };
  }, [signalingKey, currentUserId, finishCall, handleSignal, onCallTypeChange, onStatusChange, sendSignal, suppressIncoming]);

  useEffect(() => {
    if (status !== 'active') return;
    const timer = setInterval(() => {
      if (startedAtRef.current) {
        setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
      }
    }, 500);
    return () => clearInterval(timer);
  }, [status]);

  const startOutgoingCall = useCallback(
    async (type: CallType) => {
      if (!peer?.id) {
        setErrorText('No partner in this conversation yet.');
        return;
      }
      setErrorText('');
      endedLogSentRef.current = false;
      onCallTypeChange(type);
      callTypeRef.current = type;
      onStatusChange('ringing-out');
      onOutgoingCall(type);
      try {
        await getLocalStream(type, 'user');
      } catch {
        setErrorText(
          type === 'video'
            ? 'Camera/microphone access was blocked. Your partner will see you as voice-only.'
            : 'Microphone access was blocked.'
        );
        try {
          const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
          streamRef.current = audioOnly;
        } catch {
          // No media at all — still ring so the peer sees the incoming UI.
        }
      }
      await sendSignal('call-offer', {
        from: currentUserId,
        to: peer.id,
        type,
      });
      if (ringTimerRef.current) clearTimeout(ringTimerRef.current);
      ringTimerRef.current = setTimeout(() => {
        if (statusRef.current === 'ringing-out') {
          void sendSignal('call-ended', {
            from: currentUserId,
            to: peer.id,
            outcome: 'missed',
          });
          finishCall('missed', 0);
        }
      }, RING_TIMEOUT_MS);
    },
    [currentUserId, finishCall, getLocalStream, onCallTypeChange, onOutgoingCall, onStatusChange, peer?.id, sendSignal]
  );

  // MessagesTab header buttons dispatch `hw-start-call` with { type } detail.
  // CallManager re-dispatches with source:'call-manager' + peerId/conversationId
  // so only the overlay instance owning that peer answers (the other instance
  // mounted by MessagesTab must ignore it — that is the double-ring guard).
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (e: Event) => {
      const detail = (e as CustomEvent<{ type?: string; peerId?: string; conversationId?: string | null; source?: string }>).detail;
      const type: CallType = detail?.type === 'video' ? 'video' : 'voice';
      if (detail?.source === 'call-manager') {
        // The in-chat instance (MessagesTab, suppressIncoming) never drives
        // global calls — CallManager's own overlay owns those.
        if (suppressIncoming) return;
        if (detail.peerId && detail.peerId !== peer?.id) return;
        if (detail.conversationId && conversationId && detail.conversationId !== conversationId) return;
      }
      if (statusRef.current === 'idle' || statusRef.current === 'ended') {
        void startOutgoingCall(type);
      }
    };
    window.addEventListener('hw-start-call', handler);
    return () => window.removeEventListener('hw-start-call', handler);
  }, [startOutgoingCall, peer?.id, conversationId, suppressIncoming]);

  const acceptCall = useCallback(async () => {
    const type = callTypeRef.current || 'voice';
    setErrorText('');
    try {
      await getLocalStream(type, 'user');
    } catch {
      setErrorText('Camera/microphone access was blocked. Joining voice-only.');
      try {
        const audioOnly = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        streamRef.current = audioOnly;
      } catch {
        // Continue without media; peer will hear silence.
      }
    }
    onStatusChange('connecting');
    void persistSession('accepted', 0);
    await sendSignal('call-accepted', {
      from: currentUserId,
      to: peer?.id,
      type,
    });
    const pc = await ensurePeerConnection();
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await sendSignal('offer', {
        from: currentUserId,
        to: peer?.id,
        type,
        description: pc.localDescription || undefined,
      });
    } catch {
      // Peer may already have an offer in flight — the answer path will settle it.
    }
  }, [currentUserId, ensurePeerConnection, getLocalStream, onStatusChange, peer?.id, persistSession, sendSignal]);

  const declineCall = useCallback(async () => {
    await sendSignal('call-declined', {
      from: currentUserId,
      to: peer?.id,
      type: callTypeRef.current || 'voice',
      outcome: 'declined',
    });
    finishCall('declined', 0);
  }, [currentUserId, finishCall, peer?.id, sendSignal]);

  const endCall = useCallback(async () => {
    const duration = startedAtRef.current ? Math.floor((Date.now() - startedAtRef.current) / 1000) : 0;
    await sendSignal('call-ended', {
      from: currentUserId,
      to: peer?.id,
      type: callTypeRef.current || 'voice',
      outcome: duration > 0 ? 'ended' : 'missed',
      durationSeconds: duration,
    });
    finishCall(duration > 0 ? 'ended' : 'missed', duration);
  }, [currentUserId, finishCall, peer?.id, sendSignal]);

  const toggleMute = () => {
    const next = !isMuted;
    setIsMuted(next);
    streamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const toggleCamera = () => {
    const next = !isCamOff;
    setIsCamOff(next);
    streamRef.current?.getVideoTracks().forEach((t) => {
      t.enabled = !next;
    });
  };

  const switchCamera = async () => {
    const next = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(next);
    if (callTypeRef.current !== 'video') return;
    try {
      const fresh = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: next, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      const freshTrack = fresh.getVideoTracks()[0];
      if (!freshTrack) return;
      const pc = pcRef.current;
      if (pc) {
        pc.getSenders().forEach((sender) => {
          if (sender.track?.kind === 'video') void sender.replaceTrack(freshTrack);
        });
      }
      const oldTrack = streamRef.current?.getVideoTracks()[0];
      if (streamRef.current && oldTrack) {
        streamRef.current.removeTrack(oldTrack);
        oldTrack.stop();
        streamRef.current.addTrack(freshTrack);
      }
      if (localVideoRef.current) localVideoRef.current.srcObject = streamRef.current;
    } catch {
      setErrorText('Could not switch camera.');
    }
  };

  if (status === 'idle') return null;
  if (suppressIncoming && status === 'ringing-in') return null;

  const peerName = peer?.display_name || 'Language Partner';
  const peerFlag = getCountryInfo(peer?.country_code).flag;
  const isVideo = callType === 'video';
  const formattedElapsed = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;
  const statusLabel =
    status === 'ringing-out'
      ? 'Calling…'
      : status === 'ringing-in'
        ? `Incoming Hello World ${isVideo ? 'Video' : 'Voice'} Call...`
        : status === 'connecting'
          ? 'Connecting…'
          : status === 'active'
            ? formattedElapsed
            : 'Call ended';

  // Minimized floating PiP — sleek card so the user can keep navigating.
  if (minimized && (status === 'active' || status === 'connecting')) {
    return (
      <div className="fixed bottom-24 right-3 z-[80] w-44 animate-ht-fade-up overflow-hidden rounded-3xl bg-[#1A1A22] text-white shadow-2xl ring-1 ring-white/15 sm:right-4" role="dialog" aria-label="Ongoing call (minimized)">
        <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
        <button type="button" onClick={() => onMinimizedChange?.(false)} aria-label="Expand call" className="relative block w-full">
          {isVideo ? (
            <video ref={remoteVideoRef} autoPlay playsInline muted className="h-28 w-full object-cover" />
          ) : (
            <span className="flex h-28 w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-[#3A2B9C] via-[#1A1A22] to-black px-2">
              <span className="hw-call-pulse-ring rounded-full"><Avatar name={peerName} avatarUrl={peer?.avatar_url} countryFlag={peerFlag} size={52} /></span>
              <span className="max-w-full truncate text-xs font-extrabold">{peerName}</span>
              <span className="text-[11px] tabular-nums text-zinc-300">{status === 'connecting' ? 'Connecting…' : formattedElapsed}</span>
            </span>
          )}
          {isVideo ? <span className="absolute bottom-1.5 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold tabular-nums">{status === 'connecting' ? 'Connecting…' : formattedElapsed}</span> : null}
        </button>
        <div className="flex items-center justify-between gap-2 px-3 py-2">
          <button type="button" onClick={toggleMute} aria-label={isMuted ? 'Unmute' : 'Mute'} className={`inline-flex h-9 w-9 items-center justify-center rounded-full ${isMuted ? 'bg-zinc-600' : 'bg-white/10'}`}>{isMuted ? <MicOff size={16} /> : <Mic size={16} />}</button>
          <span className="min-w-0 flex-1 truncate text-center text-[11px] font-semibold text-zinc-300">{peerName}</span>
          <button type="button" onClick={() => void endCall()} aria-label="End call" className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-rose-600"><PhoneOff size={16} /></button>
          <button type="button" onClick={() => onMinimizedChange?.(false)} aria-label="Expand call" className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-white/10"><Expand size={16} /></button>
        </div>
      </div>
    );
  }

  return (
    <div
      className={`fixed inset-0 z-[60] flex flex-col text-white ${status === 'ringing-in' ? 'hw-call-incoming' : 'bg-[#0F0F13]'}`}
      role="dialog"
      aria-modal="true"
      aria-label={isVideo ? 'Video call' : 'Voice call'}
    >
      {(status === 'active' || status === 'connecting') && onMinimizedChange ? (
        <button type="button" onClick={() => onMinimizedChange(true)} aria-label="Minimize call" title="Minimize"
          className="absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-30 inline-flex h-10 w-10 items-center justify-center rounded-full bg-black/50 text-white backdrop-blur transition hover:bg-black/70 active:scale-95">
          <Minimize2 size={18} />
        </button>
      ) : null}
      <audio ref={remoteAudioRef} autoPlay playsInline className="hidden" />
      <div className="relative flex-1 overflow-hidden bg-black">
        {isVideo ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-gradient-to-br from-[#3A2B9C] via-[#1A1A22] to-black px-6 text-center">
            <span className={status === 'ringing-in' ? 'hw-call-pulse-ring rounded-full' : undefined}>
              <Avatar
                name={peerName}
                avatarUrl={peer?.avatar_url}
                countryFlag={peerFlag}
                size={112}
              />
            </span>
            <div>
              <div className="text-xl font-extrabold">{peerName}</div>
              {peer?.username ? (
                <div className="mt-0.5 text-sm text-zinc-400">@{peer.username}</div>
              ) : null}
            </div>
          </div>
        )}
        {!isVideo ? (
          <video
            ref={remoteVideoRef}
            autoPlay
            playsInline
            className="pointer-events-none absolute h-px w-px opacity-0"
          />
        ) : null}
        {isVideo ? (
          <div className="absolute bottom-24 right-4 overflow-hidden rounded-2xl shadow-2xl ring-2 ring-white/20 sm:bottom-28">
            {isCamOff ? (
              <div className="flex h-28 w-20 items-center justify-center bg-[#1A1A22] sm:h-32 sm:w-24">
                <VideoOff size={22} className="text-zinc-400" />
              </div>
            ) : (
              <video
                ref={localVideoRef}
                autoPlay
                playsInline
                muted
                className="h-28 w-20 object-cover sm:h-32 sm:w-24"
              />
            )}
          </div>
        ) : null}
        <div className="absolute inset-x-0 top-0 flex flex-col items-center gap-1 bg-gradient-to-b from-black/70 to-transparent px-4 pb-8 pt-[max(1rem,env(safe-area-inset-top))]">
          <div className="text-base font-bold">{peerName}</div>
          <div className="inline-flex items-center gap-2 text-sm tabular-nums text-zinc-300">
            {status === 'ringing-in' || status === 'ringing-out' ? (
              <span className="inline-flex gap-1" aria-hidden="true">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="h-3.5 w-[3px] origin-bottom animate-ht-eq rounded-full bg-emerald-400"
                    style={{ animationDelay: `${i * 0.15}s` }}
                  />
                ))}
              </span>
            ) : null}
            {statusLabel}
          </div>
          {errorText ? (
            <p className="mt-1 max-w-sm rounded-full bg-amber-500/20 px-3 py-1 text-center text-[11px] font-medium text-amber-100">
              {errorText}
            </p>
          ) : null}
        </div>
      </div>
      <div className="border-t border-white/5 bg-[#0F0F13] px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-4">
        {status === 'ringing-in' ? (
          <div className="mx-auto flex w-full max-w-md items-center justify-around">
            <button
              type="button"
              onClick={() => void declineCall()}
              aria-label="Decline call"
              className="inline-flex h-16 w-16 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg transition hover:bg-rose-500 active:scale-95"
            >
              <PhoneOff size={26} />
            </button>
            <button
              type="button"
              onClick={() => void acceptCall()}
              aria-label="Accept call"
              className="inline-flex h-16 w-16 animate-pulse items-center justify-center rounded-full bg-emerald-500 text-white shadow-lg transition hover:bg-emerald-400 active:scale-95"
            >
              <Phone size={26} />
            </button>
          </div>
        ) : (
          <div className="mx-auto flex w-full max-w-md items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => setSpeakerOn((v) => !v)}
              aria-pressed={speakerOn}
              aria-label={speakerOn ? 'Speaker off' : 'Speaker on'}
              title="Speaker"
              className={`inline-flex h-14 w-14 items-center justify-center rounded-full transition ${
                speakerOn ? 'bg-white text-black' : 'bg-[#262630] text-white hover:bg-[#32323e]'
              }`}
            >
              <Volume2 size={22} />
            </button>
            <button
              type="button"
              onClick={toggleMute}
              aria-label={isMuted ? 'Unmute' : 'Mute'}
              className={`inline-flex h-14 w-14 items-center justify-center rounded-full transition ${
                isMuted ? 'bg-zinc-700 text-white' : 'bg-[#262630] text-white hover:bg-[#32323e]'
              }`}
            >
              {isMuted ? <MicOff size={22} /> : <Mic size={22} />}
            </button>
            {isVideo ? (
              <>
                <button
                  type="button"
                  onClick={toggleCamera}
                  aria-label={isCamOff ? 'Turn camera on' : 'Turn camera off'}
                  className={`inline-flex h-14 w-14 items-center justify-center rounded-full transition ${
                    isCamOff ? 'bg-zinc-700 text-white' : 'bg-[#262630] text-white hover:bg-[#32323e]'
                  }`}
                >
                  {isCamOff ? <VideoOff size={22} /> : <Video size={22} />}
                </button>
                <button
                  type="button"
                  onClick={() => void switchCamera()}
                  aria-label="Switch camera"
                  className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-[#262630] text-white transition hover:bg-[#32323e]"
                >
                  <RefreshCw size={20} />
                </button>
              </>
            ) : null}
            <button
              type="button"
              onClick={() => void endCall()}
              aria-label="End call"
              className="inline-flex h-14 w-14 items-center justify-center rounded-full bg-rose-600 text-white shadow-lg transition hover:bg-rose-500 active:scale-95"
            >
              <PhoneOff size={22} />
            </button>
          </div>
        )}
        <p className="mt-3 text-center text-[11px] text-zinc-500">
          {status === 'ringing-in'
            ? 'Tap green to answer'
            : status === 'ringing-out'
              ? 'Waiting for your partner to answer…'
              : status === 'active'
                ? isVideo
                  ? 'Video call · end-to-end over Supabase Realtime'
                  : 'Voice call · end-to-end over Supabase Realtime'
                : ''}
        </p>
      </div>
    </div>
  );
}
