'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Camera,
  Check,
  ChevronLeft,
  ExternalLink,
  Gift,
  Image as ImageIcon,
  MapPin,
  MessageSquarePlus,
  Mic,
  MoreHorizontal,
  Pause,
  Phone,
  Play,
  Plus,
  Send,
  Smile,
  Sparkles,
  Trash2,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { getCountryInfo } from '../../../lib/helpers';
import { uploadMediaToExternalStorage } from '../../../lib/mediaUpload';
import type { ConversationPreview, MessageRow, ProfileRow } from '../../../lib/types';
import CallOverlay, {
  type CallPeer,
  type CallStatus,
  type CallType,
} from '../../../components/CallOverlay';

const MAX_VOICE_SECONDS = 30;
const VOICE_BUCKET = 'voice-messages';
const QUICK_EMOJIS = [
  '👋',
  '😂',
  '❤️',
  '🔥',
  '👍',
  '🙏',
  '🎉',
  '😍',
  '🤔',
  '👏',
  '✨',
  '🌍',
  '📚',
  '🗣️',
  '💯',
  '😅',
  '🥰',
  '🤝',
];
const VIRTUAL_GIFTS = [
  { emoji: '🌹', name: 'Rose', coins: 10 },
  { emoji: '☕', name: 'Coffee', coins: 15 },
  { emoji: '🎓', name: 'Dictionary', coins: 25 },
  { emoji: '🚀', name: 'Rocket', coins: 50 },
  { emoji: '👑', name: 'VIP Crown', coins: 100 },
  { emoji: '💎', name: 'Diamond', coins: 200 },
];
const QUICK_PHRASES = [
  'How do you say this naturally?',
  'Could you correct my sentence?',
  'Let’s practice speaking!',
];
const COUNTRY_TIMEZONES: Record<string, string> = {
  PK: 'Asia/Karachi',
  US: 'America/New_York',
  GB: 'Europe/London',
  CA: 'America/Toronto',
  CN: 'Asia/Shanghai',
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  ES: 'Europe/Madrid',
  MX: 'America/Mexico_City',
  FR: 'Europe/Paris',
  DE: 'Europe/Berlin',
  IT: 'Europe/Rome',
  BR: 'America/Sao_Paulo',
  SA: 'Asia/Riyadh',
  AE: 'Asia/Dubai',
  TR: 'Europe/Istanbul',
  IN: 'Asia/Kolkata',
  BD: 'Asia/Dhaka',
  ID: 'Asia/Jakarta',
  RU: 'Europe/Moscow',
  NL: 'Europe/Amsterdam',
  IR: 'Asia/Tehran',
  AF: 'Asia/Kabul',
  AU: 'Australia/Sydney',
};

function getPartnerLocalTime(countryCode?: string | null): string {
  const tz = countryCode ? COUNTRY_TIMEZONES[countryCode.toUpperCase()] : undefined;
  try {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      ...(tz ? { timeZone: tz } : {}),
    })
      .format(new Date())
      .toLowerCase()
      .replace(/\s+/g, '');
  } catch {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    })
      .format(new Date())
      .toLowerCase()
      .replace(/\s+/g, '');
  }
}

function formatMessageDividerTime(dateStr: string): string {
  const date = new Date(dateStr);
  const now = new Date();
  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  const timePart = date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  if (sameDay) return timePart;
  const datePart = date.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return `${datePart} · ${timePart}`;
}

function shouldShowTimeDivider(prevStr: string | undefined, currStr: string): boolean {
  if (!prevStr) return true;
  const prev = new Date(prevStr);
  const curr = new Date(currStr);
  if (curr.getTime() - prev.getTime() >= 5 * 60 * 1000) return true;
  return (
    prev.getFullYear() !== curr.getFullYear() ||
    prev.getMonth() !== curr.getMonth() ||
    prev.getDate() !== curr.getDate()
  );
}

function formatRelativeTime(dateStr?: string | null): string {
  if (!dateStr) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000));
  if (diffSec < 60) return 'Now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(dateStr).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

function formatAudioDuration(totalSec: number): string {
  if (!Number.isFinite(totalSec) || totalSec < 0) return '0:00';
  const rounded = Math.floor(totalSec);
  const mins = Math.floor(rounded / 60);
  const secs = rounded % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function parseBodyDurationSeconds(body?: string | null): number | null {
  if (!body) return null;
  const match = body.match(/\((\d+):(\d{2})\)/);
  if (!match) return null;
  const mins = Number(match[1]);
  const secs = Number(match[2]);
  if (!Number.isFinite(mins) || !Number.isFinite(secs)) return null;
  return mins * 60 + secs;
}

function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

function extensionForMime(mimeType: string): string {
  if (mimeType.includes('mp4')) return 'mp4';
  if (mimeType.includes('ogg')) return 'ogg';
  return 'webm';
}

function formatMessagePreview(body?: string | null, messageType?: string | null): string {
  if (body?.startsWith('[IMG]')) return '📷 Photo';
  if (body?.startsWith('[GIFT]')) return '🎁 Sent a gift';
  if (body?.startsWith('[LOC]')) return '📍 Shared a location';
  if (body?.startsWith('[CALL]')) return '📞 Call';
  if (messageType === 'audio' && !body) return '🎤 Voice message';
  return body || '';
}

type ParsedMessageBody =
  | { kind: 'image'; src: string }
  | { kind: 'gift'; emoji: string; name: string; coins: string }
  | { kind: 'location'; lat: string; lng: string; label: string }
  | { kind: 'call'; label: string; durationLabel: string }
  | { kind: 'text'; text: string };

function parseStructuredMessage(body?: string | null): ParsedMessageBody {
  if (!body) return { kind: 'text', text: '' };
  if (body.startsWith('[IMG]')) {
    return { kind: 'image', src: body.slice(5).trim() };
  }
  if (body.startsWith('[GIFT]')) {
    const parts = body.slice(6).split('|');
    return {
      kind: 'gift',
      emoji: parts[0] || '🎁',
      name: parts[1] || 'Gift',
      coins: parts[2] || '10',
    };
  }
  if (body.startsWith('[LOC]')) {
    const raw = body.slice(5);
    const [coordsPart = '', labelPart = 'My Current Location'] = raw.split('|');
    const [lat = '', lng = ''] = coordsPart.split(',');
    return {
      kind: 'location',
      lat: lat.trim(),
      lng: lng.trim(),
      label: labelPart.trim() || 'My Current Location',
    };
  }
  if (body.startsWith('[CALL]')) {
    const rest = body.slice(6).trim();
    const [labelPart = 'Voice call', durationPart = ''] = rest.split('|');
    return {
      kind: 'call',
      label: labelPart.trim() || 'Voice call',
      durationLabel: durationPart.trim(),
    };
  }
  return { kind: 'text', text: body };
}

function isPlainTextMessage(msg: MessageRow): boolean {
  if (msg.message_type === 'audio' || !msg.body) return false;
  return (
    !msg.body.startsWith('[IMG]') &&
    !msg.body.startsWith('[GIFT]') &&
    !msg.body.startsWith('[LOC]')
  );
}

function compressImageToJpeg(
  file: File,
  maxWidth = 800,
  quality = 0.75
): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const targetW = Math.max(1, Math.round(img.width * scale));
        const targetH = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Could not initialize image canvas.'));
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve({ blob, dataUrl });
            } else {
              reject(new Error('Failed to compress image.'));
            }
          },
          'image/jpeg',
          quality
        );
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Selected file could not be loaded as an image.'));
    };
    img.src = objectUrl;
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode audio recording.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read audio recording.'));
    reader.readAsDataURL(blob);
  });
}

interface VoiceMessagePlayerProps {
  messageId: string;
  mediaPath: string;
  fallbackDurationSec: number | null;
  isActive: boolean;
  onActivate: (id: string | null) => void;
  onError: (msg: string) => void;
}

function VoiceMessagePlayer({
  messageId,
  mediaPath,
  fallbackDurationSec,
  isActive,
  onActivate,
  onError,
}: VoiceMessagePlayerProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [audioSrc, setAudioSrc] = useState<string | null>(() => {
    if (
      mediaPath.startsWith('data:') ||
      mediaPath.startsWith('http://') ||
      mediaPath.startsWith('https://') ||
      mediaPath.startsWith('blob:')
    ) {
      return mediaPath;
    }
    return null;
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState<number>(fallbackDurationSec || 0);

  useEffect(() => {
    if (
      mediaPath.startsWith('data:') ||
      mediaPath.startsWith('http://') ||
      mediaPath.startsWith('https://') ||
      mediaPath.startsWith('blob:')
    ) {
      setAudioSrc(mediaPath);
      return;
    }

    if (!supabase) return;
    let cancelled = false;

    async function resolveStorageUrl() {
      if (!supabase) return;
      const { data: signedData, error: signedErr } = await supabase.storage
        .from(VOICE_BUCKET)
        .createSignedUrl(mediaPath, 3600);

      if (!cancelled && !signedErr && signedData?.signedUrl) {
        setAudioSrc(signedData.signedUrl);
        return;
      }

      const { data: pubData } = supabase.storage.from(VOICE_BUCKET).getPublicUrl(mediaPath);
      if (!cancelled && pubData?.publicUrl) {
        setAudioSrc(pubData.publicUrl);
      }
    }

    resolveStorageUrl();
    return () => {
      cancelled = true;
    };
  }, [mediaPath]);

  useEffect(() => {
    if (!isActive && audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
  }, [isActive]);

  async function togglePlayback() {
    const audio = audioRef.current;
    if (!audio || !audioSrc) return;

    if (!audio.paused) {
      audio.pause();
      return;
    }

    onActivate(messageId);
    try {
      await audio.play();
    } catch {
      onActivate(null);
      onError('Unable to play this voice message.');
    }
  }

  function handleSeek(e: React.MouseEvent<HTMLDivElement>) {
    const audio = audioRef.current;
    const effectiveTotal =
      audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : duration;
    if (!audio || !effectiveTotal) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    audio.currentTime = ratio * effectiveTotal;
    setCurrentTime(audio.currentTime);
  }

  const effectiveDuration = duration > 0 ? duration : fallbackDurationSec || 0;
  const progressPct =
    effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0;

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 10,
        width: '100%',
      }}
    >
      <audio
        ref={audioRef}
        src={audioSrc || undefined}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onDurationChange={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setDuration(d);
        }}
        onTimeUpdate={(e) => {
          setCurrentTime(e.currentTarget.currentTime);
        }}
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          setIsPlaying(false);
          setCurrentTime(0);
          onActivate(null);
        }}
        onError={() => {
          setIsPlaying(false);
          onActivate(null);
        }}
      />

      <button
        type="button"
        onClick={togglePlayback}
        disabled={!audioSrc}
        aria-label={isPlaying ? 'Pause voice message' : 'Play voice message'}
        title={isPlaying ? 'Pause' : 'Play'}
        style={{
          width: 26,
          height: 26,
          borderRadius: '50%',
          border: 'none',
          cursor: audioSrc ? 'pointer' : 'not-allowed',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          background: 'rgba(255, 255, 255, 0.16)',
          color: '#ffffff',
          padding: 0,
        }}
      >
        {isPlaying ? (
          <Pause size={13} fill="currentColor" />
        ) : (
          <Play size={13} fill="currentColor" style={{ marginLeft: 1 }} />
        )}
      </button>

      <div
        onClick={handleSeek}
        role="slider"
        aria-label="Voice message progress"
        aria-valuemin={0}
        aria-valuemax={Math.round(effectiveDuration)}
        aria-valuenow={Math.round(currentTime)}
        tabIndex={0}
        style={{
          flex: 1,
          minWidth: 64,
          height: 4,
          borderRadius: 999,
          cursor: effectiveDuration > 0 ? 'pointer' : 'default',
          background: 'rgba(255, 255, 255, 0.25)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            width: `${progressPct}%`,
            height: '100%',
            borderRadius: 999,
            background: '#ffffff',
            transition: 'width 0.1s linear',
          }}
        />
      </div>

      <span
        style={{
          fontSize: 13,
          fontWeight: 600,
          color: '#ffffff',
          fontVariantNumeric: 'tabular-nums',
          flexShrink: 0,
        }}
      >
        {isPlaying || currentTime > 0
          ? formatAudioDuration(currentTime)
          : formatAudioDuration(effectiveDuration)}
      </span>
    </div>
  );
}

interface MessagesTabProps {
  currentUser: ProfileRow;
  conversations: ConversationPreview[];
  activeConvId: string | null;
  onSelectConv: (id: string | null) => void;
  onNotify: (msg: string, isError?: boolean) => void;
  assistantRow?: React.ReactNode;
}

export default function MessagesTab({
  currentUser,
  conversations,
  activeConvId,
  onSelectConv,
  onNotify,
  assistantRow,
}: MessagesTabProps) {
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [lastMsgMap, setLastMsgMap] = useState<
    Record<string, { body: string; created_at: string; sender_id: string }>
  >({});
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [correctingId, setCorrectingId] = useState<string | null>(null);
  const [correctionText, setCorrectionText] = useState('');
  const [correctionNote, setCorrectionNote] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [activeAudioId, setActiveAudioId] = useState<string | null>(null);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const [activeTray, setActiveTray] = useState<'plus' | 'emoji' | 'gift' | null>(null);
  const [lightboxImageSrc, setLightboxImageSrc] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const [callStatus, setCallStatus] = useState<CallStatus>('idle');
  const [callType, setCallType] = useState<CallType | null>(null);
  const [callMinimized, setCallMinimized] = useState(false);
  const [callSessionId, setCallSessionId] = useState<string | null>(null);
  const callSessionIdRef = useRef<string | null>(null);
  const callStatusRef = useRef<CallStatus>('idle');
  useEffect(() => { callStatusRef.current = callStatus; }, [callStatus]);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingSecondsRef = useRef(0);
  const discardRecordingRef = useRef(false);
  const seenMessageIdsRef = useRef<Set<string>>(new Set());

  const activeConversation = conversations.find((c) => c.id === activeConvId) || null;

  const purgeSeenMessages = useCallback(async (convId: string | null) => {
    if (!supabase || !convId || seenMessageIdsRef.current.size === 0) return;
    const ids = Array.from(seenMessageIdsRef.current);
    seenMessageIdsRef.current.clear();
    try {
      await supabase.from('messages').delete().in('id', ids);
    } catch {
      // Ignore cleanup errors
    }
  }, []);

  useEffect(() => {
    if (!supabase || typeof window === 'undefined') return;
    const doneKey = 'hw_7d_cleanup_done';
    if (window.sessionStorage.getItem(doneKey)) return;
    window.sessionStorage.setItem(doneKey, '1');

    const cutoffIso = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
    void supabase
      .from('messages')
      .delete()
      .eq('sender_id', currentUser.id)
      .lt('created_at', cutoffIso);
  }, [currentUser.id]);

  const cleanupRecorderResources = useCallback(() => {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      void purgeSeenMessages(activeConvId);
      discardRecordingRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      cleanupRecorderResources();
      setIsRecording(false);
      setRecordingSeconds(0);
      setActiveAudioId(null);
      setShowHeaderMenu(false);
      setActiveTray(null);
      setLightboxImageSrc(null);
    };
  }, [activeConvId, cleanupRecorderResources, purgeSeenMessages]);

  useEffect(() => {
    if (!supabase || conversations.length === 0) return;
    let cancelled = false;

    async function loadPreviews() {
      if (!supabase) return;
      const ids = conversations.map((c) => c.id);
      const { data } = await supabase
        .from('messages')
        .select('conversation_id, message_type, body, created_at, sender_id')
        .in('conversation_id', ids)
        .order('created_at', { ascending: false })
        .limit(100);

      if (cancelled || !data) return;
      const map: Record<string, { body: string; created_at: string; sender_id: string }> = {};
      for (const row of data as {
        conversation_id: string;
        message_type?: string | null;
        body: string | null;
        created_at: string;
        sender_id: string;
      }[]) {
        if (!map[row.conversation_id]) {
          map[row.conversation_id] = {
            body: formatMessagePreview(row.body, row.message_type),
            created_at: row.created_at,
            sender_id: row.sender_id,
          };
        }
      }
      setLastMsgMap(map);
    }

    loadPreviews();
    return () => {
      cancelled = true;
    };
  }, [conversations]);

  const loadMessages = useCallback(async () => {
    if (!supabase || !activeConvId) {
      setMessages([]);
      return;
    }

    const { data, error } = await supabase
      .from('messages')
      .select(
        'id, conversation_id, sender_id, message_type, body, media_path, translated_body, created_at, profiles(display_name, username), message_corrections(id, corrected_text, explanation, created_at)'
      )
      .eq('conversation_id', activeConvId)
      .order('created_at', { ascending: false })
      .limit(30);

    if (error) {
      onNotify(error.message, true);
      return;
    }

    const ordered = ((data || []) as unknown as MessageRow[]).reverse();
    for (const row of ordered) {
      if (row.sender_id !== currentUser.id) {
        seenMessageIdsRef.current.add(row.id);
      }
    }
    setMessages(ordered);
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
  }, [activeConvId, currentUser.id, onNotify]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    if (!supabase || !activeConvId) return;

    let channel: ReturnType<typeof supabase.channel> | null = null;

    const subscribeChannel = () => {
      if (!supabase || channel || document.visibilityState === 'hidden') return;
      channel = supabase
        .channel(`conv-${activeConvId}`)
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'messages',
            filter: `conversation_id=eq.${activeConvId}`,
          },
          () => loadMessages()
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'message_corrections',
          },
          () => loadMessages()
        )
        .subscribe();
    };

    const unsubscribeChannel = () => {
      if (supabase && channel) {
        supabase.removeChannel(channel);
        channel = null;
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        void purgeSeenMessages(activeConvId);
        unsubscribeChannel();
      } else {
        subscribeChannel();
      }
    };

    const handlePageHide = () => {
      void purgeSeenMessages(activeConvId);
      unsubscribeChannel();
    };

    subscribeChannel();
    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
      unsubscribeChannel();
    };
  }, [activeConvId, loadMessages, purgeSeenMessages]);

  const sendBodyMessage = useCallback(
    async (bodyText: string, options?: { clearDraft?: boolean; errorMsg?: string }) => {
      if (!supabase || !activeConvId || !bodyText.trim()) return;
      setSending(true);
      try {
        const cleanBody = bodyText.trim();
        const { error } = await supabase.from('messages').insert({
          conversation_id: activeConvId,
          sender_id: currentUser.id,
          body: cleanBody,
        });
        if (error) throw error;

        await supabase
          .from('conversations')
          .update({ updated_at: new Date().toISOString() })
          .eq('id', activeConvId);

        setLastMsgMap((prev) => ({
          ...prev,
          [activeConvId]: {
            body: formatMessagePreview(cleanBody),
            created_at: new Date().toISOString(),
            sender_id: currentUser.id,
          },
        }));
        if (options?.clearDraft) setDraft('');
        await loadMessages();
      } catch (err) {
        onNotify(
          err instanceof Error ? err.message : options?.errorMsg || 'Failed to send message',
          true
        );
      } finally {
        setSending(false);
      }
    },
    [activeConvId, currentUser.id, loadMessages, onNotify]
  );

  const handleCallEnded = useCallback(
    async (
      outcome: 'accepted' | 'declined' | 'missed' | 'ended',
      durationSeconds: number,
      type: CallType
    ) => {
      setCallMinimized(false);
      const sid = callSessionIdRef.current;
      if (sid && supabase && outcome !== 'accepted') {
        void supabase.from('call_sessions').update({
          status: outcome === 'declined' ? 'declined' : 'ended',
          ended_at: new Date().toISOString(),
          duration_seconds: durationSeconds > 0 ? durationSeconds : undefined,
        }).eq('id', sid).then(() => undefined);
      }
      callSessionIdRef.current = null;
      setCallSessionId(null);
      if (!supabase || !activeConversation?.id) return;
      const typeLabel = type === 'video' ? 'Video call' : 'Voice call';
      const outcomeLabel =
        outcome === 'declined'
          ? 'Declined'
          : outcome === 'missed'
            ? 'Missed'
            : durationSeconds > 0
              ? `Duration ${Math.floor(durationSeconds / 60)}:${String(durationSeconds % 60).padStart(2, '0')}`
              : 'Ended';
      const body = `[CALL]${typeLabel} | ${outcomeLabel}`;
      try {
        await supabase.from('messages').insert({
          conversation_id: activeConversation.id,
          sender_id: currentUser.id,
          body,
        });
        await supabase
          .from('conversations')
          .update({ updated_at: new Date().toISOString() })
          .eq('id', activeConversation.id);
        await loadMessages();
      } catch {
        // Call logging is best-effort — the call itself already happened.
      }
    },
    [activeConversation?.id, currentUser.id, loadMessages]
  );

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!draft.trim() || sending) return;
    await sendBodyMessage(draft, { clearDraft: true, errorMsg: 'Failed to send message' });
  }

  function handleInsertEmoji(emoji: string) {
    const input = inputRef.current;
    if (!input) {
      setDraft((prev) => `${prev}${emoji}`);
      return;
    }
    const start = input.selectionStart ?? draft.length;
    const end = input.selectionEnd ?? draft.length;
    const nextValue = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`;
    const nextCursor = start + emoji.length;
    setDraft(nextValue);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(nextCursor, nextCursor);
    });
  }

  async function handleShareLocation() {
    if (!activeConvId || sending || locating) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onNotify('Geolocation is not supported in this browser.', true);
      return;
    }

    setLocating(true);
    setActiveTray(null);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        setLocating(false);
        const lat = position.coords.latitude.toFixed(6);
        const lng = position.coords.longitude.toFixed(6);
        await sendBodyMessage(`[LOC]${lat},${lng}|My Current Location`, {
          errorMsg: 'Failed to share location',
        });
      },
      (geoErr) => {
        setLocating(false);
        onNotify(
          geoErr.code === geoErr.PERMISSION_DENIED
            ? 'Location permission denied. Enable location access to share.'
            : 'Unable to fetch your current location.',
          true
        );
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleImageSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !supabase || !activeConvId || sending) return;

    setActiveTray(null);
    setSending(true);
    try {
      const imageRef = await uploadMediaToExternalStorage(file, 'helloworld/chat-media');
      setSending(false);
      await sendBodyMessage(`[IMG]${imageRef}`, { errorMsg: 'Failed to send photo' });
    } catch (err) {
      setSending(false);
      onNotify(err instanceof Error ? err.message : 'Failed to process image', true);
    }
  }

  async function handleSendGift(gift: (typeof VIRTUAL_GIFTS)[number]) {
    if (sending) return;
    setActiveTray(null);
    await sendBodyMessage(`[GIFT]${gift.emoji}|${gift.name}|${gift.coins}`, {
      errorMsg: 'Failed to send gift',
    });
  }

  async function sendVoiceMessage(audioBlob: Blob, durationSec: number) {
    if (!supabase || !activeConvId || audioBlob.size === 0) return;

    setSending(true);
    try {
      const resolvedMediaPath = await uploadMediaToExternalStorage(
        audioBlob,
        'helloworld/voice-messages'
      );

      const previewLabel = `Voice message (${formatAudioDuration(durationSec)})`;
      const { error: insertError } = await supabase.from('messages').insert({
        conversation_id: activeConvId,
        sender_id: currentUser.id,
        message_type: 'audio',
        body: previewLabel,
        media_path: resolvedMediaPath,
      });
      if (insertError) throw insertError;

      await supabase
        .from('conversations')
        .update({ updated_at: new Date().toISOString() })
        .eq('id', activeConvId);

      setLastMsgMap((prev) => ({
        ...prev,
        [activeConvId]: {
          body: previewLabel,
          created_at: new Date().toISOString(),
          sender_id: currentUser.id,
        },
      }));
      await loadMessages();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to send voice message', true);
    } finally {
      setSending(false);
    }
  }

  async function handleStartRecording() {
    if (!supabase || !activeConvId || sending || isRecording) return;
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      onNotify('Voice recording is not supported in this browser.', true);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = pickSupportedAudioMimeType();
      const recorder = new MediaRecorder(stream, {
        ...(preferredMime ? { mimeType: preferredMime } : {}),
        audioBitsPerSecond: 16000,
      });

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      discardRecordingRef.current = false;
      recordingSecondsRef.current = 0;
      setRecordingSeconds(0);
      setIsRecording(true);

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = () => {
        const shouldDiscard = discardRecordingRef.current;
        const durationSec = Math.max(1, recordingSecondsRef.current);
        const chunks = [...audioChunksRef.current];
        const finalMime = recorder.mimeType || preferredMime || 'audio/webm';

        cleanupRecorderResources();
        setIsRecording(false);
        setRecordingSeconds(0);

        if (!shouldDiscard && chunks.length > 0) {
          const blob = new Blob(chunks, { type: finalMime });
          void sendVoiceMessage(blob, durationSec);
        }
      };

      recorder.start(250);
      recordingTimerRef.current = setInterval(() => {
        recordingSecondsRef.current += 1;
        const next = recordingSecondsRef.current;
        setRecordingSeconds(next);
        if (next >= MAX_VOICE_SECONDS) {
          handleStopAndSendRecording();
        }
      }, 1000);
    } catch {
      cleanupRecorderResources();
      setIsRecording(false);
      setRecordingSeconds(0);
      onNotify('Microphone access denied or unavailable.', true);
    }
  }

  function handleStopAndSendRecording() {
    discardRecordingRef.current = false;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
  }

  function handleCancelRecording() {
    discardRecordingRef.current = true;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      cleanupRecorderResources();
      setIsRecording(false);
      setRecordingSeconds(0);
    }
  }

  async function handleSaveCorrection(messageId: string) {
    if (!supabase || !correctionText.trim()) return;
    const targetMsg = messages.find((m) => m.id === messageId);
    const originalText = targetMsg?.body || correctionText.trim();
    const cleanedCorrection = correctionText.trim();
    const cleanedExplanation = correctionNote.trim() || null;

    try {
      let { error } = await supabase.from('message_corrections').insert({
        message_id: messageId,
        author_id: currentUser.id,
        original_text: originalText,
        corrected_text: cleanedCorrection,
        explanation: cleanedExplanation,
      });

      if (error && error.message.includes('author_id')) {
        const fallback = await supabase.from('message_corrections').insert({
          message_id: messageId,
          corrector_id: currentUser.id,
          corrected_text: cleanedCorrection,
          explanation: cleanedExplanation,
        });
        error = fallback.error;
      }

      if (error) throw error;
      setCorrectingId(null);
      setCorrectionText('');
      setCorrectionNote('');
      onNotify('Correction sent to your partner!');
      await loadMessages();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to add correction', true);
    }
  }

  function handleSpeak(text: string | null) {
    if (!text) return;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      window.speechSynthesis.speak(utterance);
    }
  }

  if (!activeConversation) {
    return (
      <div className="ht-chat-list">
        {assistantRow}

        {conversations.length === 0 ? (
          <div style={{ padding: '32px 18px', textAlign: 'center' }}>
            <p className="muted" style={{ margin: 0, fontSize: 14 }}>
              No chats yet. Go to <b>Connect</b> and tap <b>Chat</b> on any language partner!
            </p>
          </div>
        ) : (
          conversations.map((conv) => {
            const partnerName = conv.partner?.display_name || conv.title || 'Language Partner';
            const country = getCountryInfo(conv.partner?.country_code);
            const preview = lastMsgMap[conv.id];
            const initial = partnerName.slice(0, 1).toUpperCase();
            const isPartnerLast = preview && preview.sender_id !== currentUser.id;

            return (
              <div
                key={conv.id}
                className="ht-chat-row"
                onClick={() => onSelectConv(conv.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') onSelectConv(conv.id);
                }}
              >
                {conv.partner?.id ? (
                  <Link
                    href={`/profile/${conv.partner.id}`}
                    className="ht-avatar-wrap"
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`View ${partnerName}'s profile`}
                  >
                    <div className="ht-avatar-circle">{initial}</div>
                    <span className="ht-flag-badge">{country.flag}</span>
                  </Link>
                ) : (
                  <div className="ht-avatar-wrap">
                    <div className="ht-avatar-circle">{initial}</div>
                    <span className="ht-flag-badge">{country.flag}</span>
                  </div>
                )}

                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                    }}
                  >
                    <span
                      style={{
                        fontWeight: 700,
                        fontSize: 16,
                        color: 'var(--text)',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {partnerName}
                    </span>

                    <span className="muted" style={{ fontSize: 12, flexShrink: 0 }}>
                      {formatRelativeTime(preview?.created_at || conv.updated_at)}
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginTop: 4,
                    }}
                  >
                    <span
                      className="muted"
                      style={{
                        fontSize: 14,
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {preview
                        ? `${preview.sender_id === currentUser.id ? 'You: ' : ''}${formatMessagePreview(preview.body)}`
                        : 'Tap to start chatting'}
                    </span>

                    {isPartnerLast && (
                      <span className="ht-unread-pill" title="Partner's turn">
                        1
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    );
  }

  const partnerName =
    activeConversation.partner?.display_name || activeConversation.title || 'Language Partner';
  const partnerCountry = getCountryInfo(activeConversation.partner?.country_code);
  const partnerInitial = partnerName.slice(0, 1).toUpperCase();
  const partnerLocalTime = getPartnerLocalTime(activeConversation.partner?.country_code);

  let latestSentMessageId: string | null = null;
  let latestPartnerTextMessage: MessageRow | null = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    const msg = messages[i];
    if (!latestSentMessageId && msg.sender_id === currentUser.id) {
      latestSentMessageId = msg.id;
    }
    if (!latestPartnerTextMessage && msg.sender_id !== currentUser.id && isPlainTextMessage(msg)) {
      latestPartnerTextMessage = msg;
    }
    if (latestSentMessageId && latestPartnerTextMessage) break;
  }

  const correctingTarget = correctingId
    ? messages.find((m) => m.id === correctingId) || null
    : null;

  function openCorrectionEditor(targetMsg: MessageRow) {
    setActiveTray(null);
    setCorrectingId(targetMsg.id);
    setCorrectionText(targetMsg.body || '');
    setCorrectionNote('');
  }

  function handleOpenCorrectionForLatest() {
    if (!latestPartnerTextMessage) {
      onNotify('Wait for a text message from your partner to suggest a correction.');
      return;
    }
    openCorrectionEditor(latestPartnerTextMessage);
  }

  function renderParsedBubbleContent(parsed: ParsedMessageBody) {
    if (parsed.kind === 'image') {
      return (
        <img
          src={parsed.src}
          alt="Shared chat photo"
          className="ht-chat-image"
          onClick={() => setLightboxImageSrc(parsed.src)}
        />
      );
    }

    if (parsed.kind === 'gift') {
      return (
        <div className="ht-gift-card">
          <span style={{ fontSize: 28, lineHeight: 1 }}>{parsed.emoji}</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>
              Sent a {parsed.name} {parsed.emoji}
            </div>
            <div style={{ fontSize: 11, color: '#fde047', fontWeight: 600 }}>
              {parsed.coins} Coins
            </div>
          </div>
        </div>
      );
    }

    if (parsed.kind === 'location') {
      const mapsUrl = `https://www.google.com/maps?q=${encodeURIComponent(`${parsed.lat},${parsed.lng}`)}`;
      return (
        <div className="ht-loc-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 14 }}>
            <MapPin size={16} color="#a78bfa" />
            <span>{parsed.label}</span>
          </div>
          <div style={{ fontSize: 12, color: '#a1a1aa', fontVariantNumeric: 'tabular-nums' }}>
            {parsed.lat}, {parsed.lng}
          </div>
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="ht-loc-link"
          >
            <ExternalLink size={12} /> Open in Maps
          </a>
        </div>
      );
    }

    if (parsed.kind === 'call') {
      return (
        <div className="ht-call-card">
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: 30,
              height: 30,
              borderRadius: '50%',
              background: 'rgba(255,255,255,0.16)',
              flexShrink: 0,
            }}
          >
            <Phone size={15} />
          </span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>{parsed.label}</div>
            {parsed.durationLabel ? (
              <div style={{ fontSize: 11, opacity: 0.8, fontWeight: 600 }}>{parsed.durationLabel}</div>
            ) : null}
          </div>
        </div>
      );
    }

    return <span>{parsed.text}</span>;
  }

  return (
    <div className="ht-thread-shell">
      <div className="ht-thread-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => {
              void purgeSeenMessages(activeConvId);
              onSelectConv(null);
            }}
            aria-label="Back to all chats"
            title="Back to chats"
          >
            <ChevronLeft size={24} />
          </button>

          {activeConversation.partner?.id ? (
            <Link
              href={`/profile/${activeConversation.partner.id}`}
              className="ht-avatar-wrap"
              aria-label={`View ${partnerName}'s profile`}
            >
              <div className="ht-msg-avatar-circle">{partnerInitial}</div>
              <span className="ht-flag-badge">{partnerCountry.flag}</span>
            </Link>
          ) : (
            <div className="ht-avatar-wrap">
              <div className="ht-msg-avatar-circle">{partnerInitial}</div>
              <span className="ht-flag-badge">{partnerCountry.flag}</span>
            </div>
          )}
          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontWeight: 700,
                fontSize: 16,
                color: '#f5f7ff',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                lineHeight: 1.25,
              }}
            >
              {activeConversation.partner?.id ? (
                <Link
                  href={`/profile/${activeConversation.partner.id}`}
                  style={{ color: 'inherit', textDecoration: 'none' }}
                >
                  {partnerName}
                </Link>
              ) : (
                partnerName
              )}
            </div>
            <div
              style={{
                fontSize: 12,
                color: '#8e8e98',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                lineHeight: 1.25,
              }}
            >
              {partnerLocalTime} · {partnerCountry.name}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => {
              if (callStatus !== 'idle' && callStatus !== 'ended') {
                onNotify('You already have an active call.');
                return;
              }
              window.dispatchEvent(
                new CustomEvent('hw-start-call', { detail: { type: 'voice' } })
              );
            }}
            aria-label="Voice Call"
            title="Voice Call"
          >
            <Phone size={19} />
          </button>
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => {
              if (callStatus !== 'idle' && callStatus !== 'ended') {
                onNotify('You already have an active call.');
                return;
              }
              window.dispatchEvent(
                new CustomEvent('hw-start-call', { detail: { type: 'video' } })
              );
            }}
            aria-label="Video Call"
            title="Video Call"
          >
            <Video size={19} />
          </button>
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => setShowHeaderMenu((prev) => !prev)}
            aria-label="Chat options"
            title="More options"
          >
            <MoreHorizontal size={20} />
          </button>
        </div>

        {showHeaderMenu && (
          <div className="ht-header-menu">
            <button
              type="button"
              className="ht-header-menu-item"
              onClick={() => {
                setShowHeaderMenu(false);
                if (callStatus !== 'idle' && callStatus !== 'ended') {
                  onNotify('You already have an active call.');
                  return;
                }
                window.dispatchEvent(
                  new CustomEvent('hw-start-call', { detail: { type: 'video' } })
                );
              }}
            >
              <Video size={15} /> Video Call
            </button>
            <button
              type="button"
              className="ht-header-menu-item"
              onClick={() => {
                setShowHeaderMenu(false);
                handleOpenCorrectionForLatest();
              }}
            >
              <MessageSquarePlus size={15} /> Suggest Correction
            </button>
          </div>
        )}
      </div>

      <div className="ht-thread-body" onClick={() => showHeaderMenu && setShowHeaderMenu(false)}>
        {messages.length === 0 && (
          <p style={{ textAlign: 'center', margin: 'auto', fontSize: 13, color: '#8e8e98' }}>
            Say hello to <b style={{ color: '#f5f7ff' }}>{partnerName}</b> in your target language!
          </p>
        )}

        {messages.map((m, index) => {
          const isMine = m.sender_id === currentUser.id;
          const isAudioMessage =
            (m.message_type === 'audio' || m.media_path?.startsWith('data:audio')) &&
            Boolean(m.media_path);
          const parsedBody = isAudioMessage ? null : parseStructuredMessage(m.body);
          const isSpecialCard =
            parsedBody?.kind === 'image' ||
            parsedBody?.kind === 'gift' ||
            parsedBody?.kind === 'location' ||
            parsedBody?.kind === 'call';
          const isPartnerPlainText = !isMine && !isAudioMessage && parsedBody?.kind === 'text';
          const showDivider = shouldShowTimeDivider(
            index > 0 ? messages[index - 1].created_at : undefined,
            m.created_at
          );
          const isLatestSent = isMine && m.id === latestSentMessageId;

          const bubbleClass = isAudioMessage
            ? 'ht-bubble ht-voice-bubble'
            : isSpecialCard
              ? 'ht-bubble ht-img-bubble'
              : `ht-bubble ${isMine ? 'mine' : 'theirs'}`;

          return (
            <div key={m.id} style={{ display: 'flex', flexDirection: 'column' }}>
              {showDivider && (
                <div className="ht-time-divider">{formatMessageDividerTime(m.created_at)}</div>
              )}

              <div className={`ht-msg-row ${isMine ? 'mine' : 'theirs'}`}>
                {isMine ? (
                  <div className={bubbleClass}>
                    {isAudioMessage && m.media_path ? (
                      <VoiceMessagePlayer
                        messageId={m.id}
                        mediaPath={m.media_path}
                        fallbackDurationSec={parseBodyDurationSeconds(m.body)}
                        isActive={activeAudioId === m.id}
                        onActivate={setActiveAudioId}
                        onError={(msg) => onNotify(msg, true)}
                      />
                    ) : parsedBody ? (
                      renderParsedBubbleContent(parsedBody)
                    ) : null}
                  </div>
                ) : (
                  <div className="ht-partner-msg-wrap">
                    <div className="ht-msg-avatar-wrap">
                      <div className="ht-msg-avatar-circle">{partnerInitial}</div>
                      <span className="ht-msg-flag-badge">{partnerCountry.flag}</span>
                    </div>

                    <div className="ht-partner-bubble-row">
                      <div
                        className={bubbleClass}
                        onClick={isPartnerPlainText ? () => openCorrectionEditor(m) : undefined}
                        title={isPartnerPlainText ? 'Tap to suggest a correction' : undefined}
                        style={isPartnerPlainText ? { cursor: 'pointer' } : undefined}
                      >
                        {isAudioMessage && m.media_path ? (
                          <VoiceMessagePlayer
                            messageId={m.id}
                            mediaPath={m.media_path}
                            fallbackDurationSec={parseBodyDurationSeconds(m.body)}
                            isActive={activeAudioId === m.id}
                            onActivate={setActiveAudioId}
                            onError={(msg) => onNotify(msg, true)}
                          />
                        ) : parsedBody ? (
                          renderParsedBubbleContent(parsedBody)
                        ) : null}
                      </div>

                      {isPartnerPlainText && (
                        <button
                          type="button"
                          className="ht-side-action-btn"
                          onClick={() => handleSpeak(m.body)}
                          aria-label="Listen or translate"
                          title="Listen to pronunciation"
                        >
                          {m.body && m.body.length > 0 ? (
                            <span style={{ fontSize: 10, letterSpacing: '-0.03em' }}>文A</span>
                          ) : (
                            <Volume2 size={13} />
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {isLatestSent && <div className="ht-sent-status">Sent</div>}

                {(m.message_corrections || []).map((c) => (
                  <div key={c.id} className="ht-correction-card">
                    <div style={{ fontSize: 11, fontWeight: 700, color: '#34d399', marginBottom: 2 }}>
                      <Sparkles size={11} style={{ verticalAlign: 'middle' }} /> Native Correction
                    </div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{c.corrected_text}</div>
                    {c.explanation && (
                      <div style={{ fontSize: 11, marginTop: 2, color: '#a1a1aa' }}>
                        {c.explanation}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/*"
        style={{ display: 'none' }}
        onChange={handleImageSelected}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={handleImageSelected}
      />

      <form className="ht-composer-wrap" onSubmit={handleSendMessage}>
        {correctingTarget && (
          <div className="ht-composer-correction">
            <div className="ht-tray-header">
              <span style={{ color: '#34d399' }}>
                <Sparkles size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                Native Correction for {partnerName}
              </span>
              <button
                type="button"
                className="ht-tray-close"
                onClick={() => setCorrectingId(null)}
                aria-label="Close correction editor"
              >
                <X size={15} />
              </button>
            </div>
            <div style={{ fontSize: 12, color: '#a1a1aa' }}>
              Original: {correctingTarget.body}
            </div>
            <input
              value={correctionText}
              onChange={(e) => setCorrectionText(e.target.value)}
              placeholder="Write corrected sentence..."
            />
            <input
              value={correctionNote}
              onChange={(e) => setCorrectionNote(e.target.value)}
              placeholder="Quick grammar tip (optional)..."
            />
            <div style={{ display: 'flex', gap: 6, marginTop: 2 }}>
              <button
                type="button"
                className="btn sm primary"
                onClick={() => handleSaveCorrection(correctingTarget.id)}
              >
                <Check size={13} /> Send Correction
              </button>
              <button type="button" className="btn sm" onClick={() => setCorrectingId(null)}>
                Cancel
              </button>
            </div>
          </div>
        )}

        {activeTray === 'plus' && (
          <div className="ht-tray-panel">
            <div className="ht-tray-header">
              <span>Share in Chat</span>
              <button
                type="button"
                className="ht-tray-close"
                onClick={() => setActiveTray(null)}
                aria-label="Close actions"
              >
                <X size={15} />
              </button>
            </div>
            <div className="ht-plus-grid">
              <button
                type="button"
                className="ht-plus-item"
                onClick={handleShareLocation}
                disabled={locating || sending}
              >
                <MapPin size={19} color="#a78bfa" />
                <span>{locating ? 'Locating...' : 'Share Current Location'}</span>
              </button>
              <button
                type="button"
                className="ht-plus-item"
                onClick={() => cameraInputRef.current?.click()}
                disabled={sending}
              >
                <Camera size={19} color="#38bdf8" />
                <span>Camera</span>
              </button>
              <button
                type="button"
                className="ht-plus-item"
                onClick={() => {
                  const phrase = QUICK_PHRASES[Math.floor(Math.random() * QUICK_PHRASES.length)];
                  setDraft(phrase);
                  setActiveTray(null);
                  requestAnimationFrame(() => inputRef.current?.focus());
                }}
              >
                <Sparkles size={19} color="#34d399" />
                <span>Quick Phrase</span>
              </button>
            </div>
          </div>
        )}

        {activeTray === 'emoji' && (
          <div className="ht-emoji-strip">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="ht-emoji-btn"
                onClick={() => handleInsertEmoji(emoji)}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {activeTray === 'gift' && (
          <div className="ht-tray-panel">
            <div className="ht-tray-header">
              <span>Send a Virtual Gift</span>
              <button
                type="button"
                className="ht-tray-close"
                onClick={() => setActiveTray(null)}
                aria-label="Close gift tray"
              >
                <X size={15} />
              </button>
            </div>
            <div className="ht-gift-grid">
              {VIRTUAL_GIFTS.map((gift) => (
                <button
                  key={gift.name}
                  type="button"
                  className="ht-gift-item"
                  onClick={() => void handleSendGift(gift)}
                  disabled={sending}
                >
                  <span style={{ fontSize: 22, lineHeight: 1 }}>{gift.emoji}</span>
                  <span style={{ fontSize: 12, fontWeight: 700 }}>{gift.name}</span>
                  <span style={{ fontSize: 10, color: '#fde047' }}>{gift.coins} coins</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="ht-composer-row1">
          {isRecording ? (
            <div className="ht-composer-pill">
              <button
                type="button"
                className="ht-composer-action-btn"
                onClick={handleCancelRecording}
                aria-label="Cancel voice recording"
                title="Cancel recording"
                style={{ marginLeft: -8 }}
              >
                <Trash2 size={17} />
              </button>
              <div
                style={{
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  fontSize: 14,
                  color: '#f5f7ff',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: '#ef4444',
                    flexShrink: 0,
                  }}
                />
                <span>
                  Recording {formatAudioDuration(recordingSeconds)} /{' '}
                  {formatAudioDuration(MAX_VOICE_SECONDS)}
                </span>
              </div>
              <button
                type="button"
                className="ht-composer-action-btn send"
                onClick={handleStopAndSendRecording}
                disabled={sending}
                aria-label="Send voice message"
                title="Stop and send voice message"
              >
                <Send size={16} />
              </button>
            </div>
          ) : (
            <div className="ht-composer-pill">
              <input
                ref={inputRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Type a message..."
              />
              {draft.trim().length > 0 ? (
                <button
                  type="submit"
                  className="ht-composer-action-btn send"
                  disabled={sending}
                  aria-label="Send message"
                  title="Send message"
                >
                  <Send size={16} />
                </button>
              ) : (
                <button
                  type="button"
                  className="ht-composer-action-btn"
                  onClick={handleStartRecording}
                  disabled={sending}
                  aria-label="Record voice message"
                  title="Record voice message"
                >
                  <Mic size={18} />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="ht-composer-toolbar">
          <button
            type="button"
            className="ht-toolbar-icon-btn"
            onClick={() => setActiveTray((prev) => (prev === 'plus' ? null : 'plus'))}
            aria-label="Location and more"
            title="Location & More"
            style={activeTray === 'plus' ? { color: '#a78bfa' } : undefined}
          >
            <Plus size={20} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="ht-toolbar-icon-btn"
            onClick={() => {
              setActiveTray(null);
              imageInputRef.current?.click();
            }}
            disabled={sending}
            aria-label="Send image"
            title="Send Photo"
          >
            <ImageIcon size={19} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="ht-toolbar-icon-btn"
            onClick={() => setActiveTray((prev) => (prev === 'emoji' ? null : 'emoji'))}
            aria-label="Insert emoji"
            title="Emoji"
            style={activeTray === 'emoji' ? { color: '#a78bfa' } : undefined}
          >
            <Smile size={19} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="ht-toolbar-icon-btn"
            onClick={() => setActiveTray((prev) => (prev === 'gift' ? null : 'gift'))}
            aria-label="Send gift"
            title="Send Gift"
            style={activeTray === 'gift' ? { color: '#fde047' } : undefined}
          >
            <Gift size={19} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="ht-toolbar-icon-btn"
            onClick={() =>
              latestPartnerTextMessage
                ? handleSpeak(latestPartnerTextMessage.body)
                : onNotify('Tap 文A next to a partner message to listen!')
            }
            aria-label="Translate or listen"
            title="Translate / Listen"
          >
            <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: '-0.03em' }}>文A</span>
          </button>
          <button
            type="button"
            className="ht-toolbar-icon-btn"
            onClick={handleOpenCorrectionForLatest}
            aria-label="Suggest correction"
            title="Native Correction"
            style={correctingTarget ? { color: '#34d399' } : undefined}
          >
            <MessageSquarePlus size={19} strokeWidth={1.75} />
          </button>
        </div>
      </form>

      {activeConversation?.partner && (
        <CallOverlay
          currentUserId={currentUser.id}
          currentUserName={currentUser.display_name}
          conversationId={activeConversation.id}
          peer={
            activeConversation.partner
              ? ({
                  id: activeConversation.partner.id,
                  display_name: activeConversation.partner.display_name,
                  username: activeConversation.partner.username,
                  country_code: activeConversation.partner.country_code,
                  avatar_url:
                    activeConversation.partner.avatar_url ||
                    activeConversation.partner.photo_url ||
                    activeConversation.partner.profile_photo_url ||
                    null,
                } as CallPeer)
              : null
          }
          callType={callType}
          status={callStatus}
          onStatusChange={setCallStatus}
          onCallTypeChange={setCallType}
          onOutgoingCall={(t) => {
            if (!supabase || !activeConversation.partner?.id) return;
            const partnerId = activeConversation.partner.id;
            const conversationId = activeConversation.id || null;
            void supabase.from('call_sessions').insert({
              conversation_id: conversationId,
              caller_id: currentUser.id,
              callee_id: partnerId,
              call_type: t,
              status: 'ringing',
            }).select('id').maybeSingle().then(({ data, error }) => {
              if (error) {
                alert("Call error: " + error.message);
                return;
              }
              const id = (data as { id?: string } | null)?.id || null;
              callSessionIdRef.current = id;
              setCallSessionId(id);
            });
          }}
          onCallEnded={handleCallEnded}
          minimized={callMinimized}
          onMinimizedChange={setCallMinimized}
          sessionId={callSessionId}
          suppressIncoming
        />
      )}

      {lightboxImageSrc && (
        <div
          className="ht-lightbox"
          onClick={() => setLightboxImageSrc(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Full size photo"
        >
          <button
            type="button"
            className="ht-lightbox-close"
            onClick={() => setLightboxImageSrc(null)}
            aria-label="Close photo preview"
          >
            <X size={20} />
          </button>
          <img
            src={lightboxImageSrc}
            alt="Full size chat photo"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}
    </div>
  );
}
