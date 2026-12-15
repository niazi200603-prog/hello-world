'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Edit3,
  Mic,
  Pause,
  Phone,
  Play,
  Send,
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
  isMine: boolean;
  isActive: boolean;
  onActivate: (id: string | null) => void;
  onError: (msg: string) => void;
}

function VoiceMessagePlayer({
  messageId,
  mediaPath,
  fallbackDurationSec,
  isMine,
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
        minWidth: 200,
        maxWidth: 260,
        padding: '2px 0',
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
          width: 34,
          height: 34,
          borderRadius: '50%',
          border: 'none',
          cursor: audioSrc ? 'pointer' : 'not-allowed',
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
          background: isMine ? 'rgba(255, 255, 255, 0.22)' : 'var(--accent)',
          color: '#ffffff',
        }}
      >
        {isPlaying ? <Pause size={15} /> : <Play size={15} style={{ marginLeft: 1 }} />}
      </button>

      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
        <div
          onClick={handleSeek}
          role="slider"
          aria-label="Voice message progress"
          aria-valuemin={0}
          aria-valuemax={Math.round(effectiveDuration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          style={{
            height: 6,
            borderRadius: 999,
            cursor: effectiveDuration > 0 ? 'pointer' : 'default',
            background: isMine ? 'rgba(255, 255, 255, 0.28)' : 'var(--border)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${progressPct}%`,
              height: '100%',
              borderRadius: 999,
              background: isMine ? '#ffffff' : 'var(--accent)',
              transition: 'width 0.1s linear',
            }}
          />
        </div>

        <div style={{ fontSize: 11, opacity: 0.85, fontVariantNumeric: 'tabular-nums' }}>
          {isPlaying || currentTime > 0
            ? formatAudioDuration(currentTime)
            : formatAudioDuration(effectiveDuration)}
        </div>
      </div>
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

  return (
    <div className="ht-thread-shell">
      <div className="ht-thread-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <button
            type="button"
            className="btn icon-only"
            onClick={() => onSelectConv(null)}
            aria-label="Back to all chats"
            title="Back to chats"
          >
            <ArrowLeft size={19} />
          </button>

          <div className="ht-avatar-wrap" style={{ width: 40, height: 40 }}>
            <div className="ht-avatar-circle" style={{ width: 40, height: 40, fontSize: 16 }}>
              {partnerInitial}
            </div>
            <span className="ht-flag-badge" style={{ width: 17, height: 17, fontSize: 10 }}>
              {partnerCountry.flag}
            </span>
          </div>

          <div style={{ minWidth: 0 }}>
            <div
              style={{
                fontWeight: 800,
                fontSize: 16,
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {partnerName}
            </div>
            <div className="muted" style={{ fontSize: 11 }}>
              {partnerCountry.name} · Tap <Edit3 size={10} style={{ verticalAlign: 'middle' }} /> to
              correct
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <button
            type="button"
            className="btn icon-only"
            onClick={() => onNotify('Voice call ready — connect LiveKit next!')}
            title="Voice Call"
          >
            <Phone size={16} />
          </button>
          <button
            type="button"
            className="btn icon-only"
            onClick={() => onNotify('Video call ready — connect LiveKit next!')}
            title="Video Call"
          >
            <Video size={16} />
          </button>
        </div>
      </div>

      <div className="ht-thread-body">
        {messages.length === 0 && (
          <p className="muted" style={{ textAlign: 'center', margin: 'auto', fontSize: 13 }}>
            Say hello to <b>{partnerName}</b> in your target language!
          </p>
        )}

        {messages.map((m) => {
          const isMine = m.sender_id === currentUser.id;
          const isAudioMessage =
            (m.message_type === 'audio' || m.media_path?.startsWith('data:audio')) &&
            Boolean(m.media_path);
          return (
            <div key={m.id} className={`ht-msg-row ${isMine ? 'mine' : 'theirs'}`}>
              <div className={`ht-bubble ${isMine ? 'mine' : 'theirs'}`}>
                {isAudioMessage && m.media_path ? (
                  <VoiceMessagePlayer
                    messageId={m.id}
                    mediaPath={m.media_path}
                    fallbackDurationSec={parseBodyDurationSeconds(m.body)}
                    isMine={isMine}
                    isActive={activeAudioId === m.id}
                    onActivate={setActiveAudioId}
                    onError={(msg) => onNotify(msg, true)}
                  />
                ) : (
                  <div style={{ fontSize: 15, lineHeight: 1.45, wordBreak: 'break-word' }}>
                    {m.body || ''}
                  </div>
                )}

                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: 8,
                    marginTop: 5,
                    fontSize: 11,
                    opacity: 0.72,
                  }}
                >
                  {!isAudioMessage && (
                    <button
                      type="button"
                      onClick={() => handleSpeak(m.body)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'inherit',
                        padding: 0,
                        cursor: 'pointer',
                        display: 'inline-flex',
                      }}
                      title="Listen to pronunciation"
                    >
                      <Volume2 size={13} />
                    </button>
                  )}

                  {!isMine && !isAudioMessage && (
                    <button
                      type="button"
                      onClick={() => {
                        setCorrectingId(m.id);
                        setCorrectionText(m.body || '');
                        setCorrectionNote('');
                      }}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: 'inherit',
                        padding: 0,
                        cursor: 'pointer',
                        display: 'inline-flex',
                      }}
                      title="Suggest correction"
                    >
                      <Edit3 size={13} />
                    </button>
                  )}

                  <span>{formatRelativeTime(m.created_at)}</span>
                  {isMine && <CheckCheck size={13} />}
                </div>
              </div>

              {(m.message_corrections || []).map((c) => (
                <div key={c.id} className="ht-correction-card">
                  <div style={{ fontSize: 11, fontWeight: 700, color: '#34d399', marginBottom: 2 }}>
                    <Sparkles size={11} style={{ verticalAlign: 'middle' }} /> Native Correction
                  </div>
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{c.corrected_text}</div>
                  {c.explanation && (
                    <div className="muted" style={{ fontSize: 11, marginTop: 2 }}>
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
          );
        })}
        <div ref={bottomRef} />
      </div>

      <form className="ht-composer" onSubmit={handleSendMessage}>
        {isRecording ? (
          <>
            <button
              type="button"
              className="btn icon-only"
              onClick={handleCancelRecording}
              aria-label="Cancel voice recording"
              title="Cancel recording"
              style={{ borderRadius: 999, flexShrink: 0 }}
            >
              <Trash2 size={16} />
            </button>
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '9px 14px',
                borderRadius: 999,
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                fontSize: 14,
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
              className="btn primary"
              onClick={handleStopAndSendRecording}
              disabled={sending}
              aria-label="Send voice message"
              title="Stop and send voice message"
              style={{ borderRadius: 999, padding: '10px 18px', flexShrink: 0 }}
            >
              <Send size={16} />
            </button>
          </>
        ) : (
          <>
            <input
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write a message in any language..."
              style={{ borderRadius: 999, flex: 1 }}
            />
            <button
              type="button"
              className="btn icon-only"
              onClick={handleStartRecording}
              disabled={sending}
              aria-label="Record voice message"
              title="Record voice message"
              style={{ borderRadius: 999, flexShrink: 0 }}
            >
              <Mic size={16} />
            </button>
            <button
              type="submit"
              className="btn primary"
              disabled={sending || !draft.trim()}
              style={{ borderRadius: 999, padding: '10px 18px', flexShrink: 0 }}
            >
              <Send size={16} />
            </button>
          </>
        )}
      </form>
    </div>
  );
}
