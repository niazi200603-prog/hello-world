'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  Gift,
  Image as ImageIcon,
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
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { getCountryInfo } from '../../../lib/helpers';
import type { ConversationPreview, MessageRow, ProfileRow } from '../../../lib/types';

const MAX_VOICE_SECONDS = 60;
const VOICE_BUCKET = 'voice-messages';
const QUICK_EMOJIS = ['👋', '😊', '🙏', '👍', '❤️', '😂', '🎉', '✨'];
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
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const recordingSecondsRef = useRef(0);
  const discardRecordingRef = useRef(false);

  const activeConversation = conversations.find((c) => c.id === activeConvId) || null;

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
      discardRecordingRef.current = true;
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      cleanupRecorderResources();
      setIsRecording(false);
      setRecordingSeconds(0);
      setActiveAudioId(null);
      setShowHeaderMenu(false);
      setShowEmojiPicker(false);
    };
  }, [activeConvId, cleanupRecorderResources]);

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
            body: row.body || (row.message_type === 'audio' ? 'Voice message' : ''),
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
      .order('created_at', { ascending: true })
      .limit(150);

    if (error) {
      onNotify(error.message, true);
      return;
    }

    setMessages((data || []) as unknown as MessageRow[]);
    setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 80);
  }, [activeConvId, onNotify]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    if (!supabase || !activeConvId) return;

    const channel = supabase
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

    return () => {
      supabase?.removeChannel(channel);
    };
  }, [activeConvId, loadMessages]);

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !activeConvId || !draft.trim() || sending) return;

    setSending(true);
    try {
      const cleanBody = draft.trim();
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
          body: cleanBody,
          created_at: new Date().toISOString(),
          sender_id: currentUser.id,
        },
      }));
      setDraft('');
      await loadMessages();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to send message', true);
    } finally {
      setSending(false);
    }
  }

  async function sendVoiceMessage(audioBlob: Blob, durationSec: number) {
    if (!supabase || !activeConvId || audioBlob.size === 0) return;

    setSending(true);
    try {
      const mimeType = audioBlob.type || 'audio/webm';
      const ext = extensionForMime(mimeType);
      const storagePath = `${activeConvId}/${currentUser.id}-${Date.now()}.${ext}`;

      let resolvedMediaPath: string;
      const { error: uploadError } = await supabase.storage
        .from(VOICE_BUCKET)
        .upload(storagePath, audioBlob, {
          contentType: mimeType,
          upsert: false,
        });

      if (!uploadError) {
        resolvedMediaPath = storagePath;
      } else {
        // Fallback to inline base64 data URI when storage bucket is not configured
        resolvedMediaPath = await blobToDataUrl(audioBlob);
      }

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
      const recorder = new MediaRecorder(
        stream,
        preferredMime ? { mimeType: preferredMime } : undefined
      );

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
    try {
      const { error } = await supabase.from('message_corrections').insert({
        message_id: messageId,
        corrector_id: currentUser.id,
        corrected_text: correctionText.trim(),
        explanation: correctionNote.trim() || null,
      });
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
                <div className="ht-avatar-wrap">
                  <div className="ht-avatar-circle">{initial}</div>
                  <span className="ht-flag-badge">{country.flag}</span>
                </div>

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
                        ? `${preview.sender_id === currentUser.id ? 'You: ' : ''}${preview.body}`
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
    if (
      !latestPartnerTextMessage &&
      msg.sender_id !== currentUser.id &&
      msg.message_type !== 'audio' &&
      Boolean(msg.body)
    ) {
      latestPartnerTextMessage = msg;
    }
    if (latestSentMessageId && latestPartnerTextMessage) break;
  }

  function handleOpenCorrectionForLatest() {
    if (!latestPartnerTextMessage) {
      onNotify('Wait for a text message from your partner to suggest a correction.');
      return;
    }
    setCorrectingId(latestPartnerTextMessage.id);
    setCorrectionText(latestPartnerTextMessage.body || '');
    setCorrectionNote('');
  }

  return (
    <div className="ht-thread-shell">
      <div className="ht-thread-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0 }}>
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => onSelectConv(null)}
            aria-label="Back to all chats"
            title="Back to chats"
          >
            <ChevronLeft size={24} />
          </button>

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
              {partnerName}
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
            onClick={() => onNotify('Voice call ready — connect LiveKit next!')}
            aria-label="Voice Call"
            title="Voice Call"
          >
            <Phone size={19} />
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
                onNotify('Video call ready — connect LiveKit next!');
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
          const showDivider = shouldShowTimeDivider(
            index > 0 ? messages[index - 1].created_at : undefined,
            m.created_at
          );
          const isLatestSent = isMine && m.id === latestSentMessageId;

          return (
            <div key={m.id} style={{ display: 'flex', flexDirection: 'column' }}>
              {showDivider && (
                <div className="ht-time-divider">{formatMessageDividerTime(m.created_at)}</div>
              )}

              <div className={`ht-msg-row ${isMine ? 'mine' : 'theirs'}`}>
                {isMine ? (
                  <div className={`ht-bubble ${isAudioMessage ? 'ht-voice-bubble' : 'mine'}`}>
                    {isAudioMessage && m.media_path ? (
                      <VoiceMessagePlayer
                        messageId={m.id}
                        mediaPath={m.media_path}
                        fallbackDurationSec={parseBodyDurationSeconds(m.body)}
                        isActive={activeAudioId === m.id}
                        onActivate={setActiveAudioId}
                        onError={(msg) => onNotify(msg, true)}
                      />
                    ) : (
                      <span>{m.body || ''}</span>
                    )}
                  </div>
                ) : (
                  <div className="ht-partner-msg-wrap">
                    <div className="ht-msg-avatar-wrap">
                      <div className="ht-msg-avatar-circle">{partnerInitial}</div>
                      <span className="ht-msg-flag-badge">{partnerCountry.flag}</span>
                    </div>

                    <div className="ht-partner-bubble-row">
                      <div className={`ht-bubble ${isAudioMessage ? 'ht-voice-bubble' : 'theirs'}`}>
                        {isAudioMessage && m.media_path ? (
                          <VoiceMessagePlayer
                            messageId={m.id}
                            mediaPath={m.media_path}
                            fallbackDurationSec={parseBodyDurationSeconds(m.body)}
                            isActive={activeAudioId === m.id}
                            onActivate={setActiveAudioId}
                            onError={(msg) => onNotify(msg, true)}
                          />
                        ) : (
                          <span>{m.body || ''}</span>
                        )}
                      </div>

                      {!isAudioMessage && (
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

                {correctingId === m.id && (
                  <div className="ht-correction-editor">
                    <input
                      value={correctionText}
                      onChange={(e) => setCorrectionText(e.target.value)}
                      placeholder="Write corrected sentence..."
                    />
                    <input
                      value={correctionNote}
                      onChange={(e) => setCorrectionNote(e.target.value)}
                      placeholder="Quick grammar tip (optional)..."
                      style={{ marginTop: 6 }}
                    />
                    <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn sm primary"
                        onClick={() => handleSaveCorrection(m.id)}
                      >
                        <Check size={13} /> Send Correction
                      </button>
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => setCorrectingId(null)}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <form className="ht-composer-wrap" onSubmit={handleSendMessage}>
        {showEmojiPicker && (
          <div className="ht-emoji-strip">
            {QUICK_EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="ht-emoji-btn"
                onClick={() => {
                  setDraft((prev) => `${prev}${emoji}`);
                  setShowEmojiPicker(false);
                }}
              >
                {emoji}
              </button>
            ))}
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
            onClick={() => onNotify('More attachments coming soon!')}
            aria-label="More options"
            title="More"
          >
            <Plus size={20} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="ht-toolbar-icon-btn"
            onClick={() => onNotify('Image sharing coming soon!')}
            aria-label="Send image"
            title="Image"
          >
            <ImageIcon size={19} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="ht-toolbar-icon-btn"
            onClick={() => setShowEmojiPicker((prev) => !prev)}
            aria-label="Insert emoji"
            title="Emoji"
          >
            <Smile size={19} strokeWidth={1.75} />
          </button>
          <button
            type="button"
            className="ht-toolbar-icon-btn"
            onClick={() => onNotify('Language gifts coming soon!')}
            aria-label="Send gift"
            title="Gift"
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
            title="Correction"
          >
            <MessageSquarePlus size={19} strokeWidth={1.75} />
          </button>
        </div>
      </form>
    </div>
  );
}
