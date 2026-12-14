'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Edit3,
  Phone,
  Send,
  Sparkles,
  Video,
  Volume2,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { getCountryInfo } from '../../../lib/helpers';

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
import type { ConversationPreview, MessageRow, ProfileRow } from '../../../lib/types';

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
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const activeConversation = conversations.find((c) => c.id === activeConvId) || null;

  // Fetch latest message preview for each conversation in the vertical list
  useEffect(() => {
    if (!supabase || conversations.length === 0) return;
    let cancelled = false;

    async function loadPreviews() {
      if (!supabase) return;
      const ids = conversations.map((c) => c.id);
      const { data } = await supabase
        .from('messages')
        .select('conversation_id, body, created_at, sender_id')
        .in('conversation_id', ids)
        .order('created_at', { ascending: false })
        .limit(100);

      if (cancelled || !data) return;
      const map: Record<string, { body: string; created_at: string; sender_id: string }> = {};
      for (const row of data as {
        conversation_id: string;
        body: string;
        created_at: string;
        sender_id: string;
      }[]) {
        if (!map[row.conversation_id]) {
          map[row.conversation_id] = {
            body: row.body,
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
        'id, conversation_id, sender_id, body, translated_body, created_at, profiles(display_name, username), message_corrections(id, corrected_text, explanation, created_at)'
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

  // Realtime subscription for incoming messages & corrections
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

  function handleSpeak(text: string) {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      window.speechSynthesis.speak(utterance);
    }
  }

  // =========================================================================
  // VIEW 1: VERTICAL 1-BY-1 CHAT LIST (Exact HelloTalk Style)
  // =========================================================================
  if (!activeConversation) {
    return (
      <div className="ht-chat-list">
        {/* Official Assistant Row Passed From Dashboard */}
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
                {/* Circular Avatar + Bottom-Left Country Flag Badge */}
                <div className="ht-avatar-wrap">
                  <div className="ht-avatar-circle">{initial}</div>
                  <span className="ht-flag-badge">{country.flag}</span>
                </div>

                {/* Middle: Name + Last Message Preview */}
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

  // =========================================================================
  // VIEW 2: FULL-SCREEN 1-ON-1 CHAT THREAD (With ← Back Button)
  // =========================================================================
  const partnerName =
    activeConversation.partner?.display_name || activeConversation.title || 'Language Partner';
  const partnerCountry = getCountryInfo(activeConversation.partner?.country_code);
  const partnerInitial = partnerName.slice(0, 1).toUpperCase();

  return (
    <div className="ht-thread-shell">
      {/* Top Partner Header with Back Arrow */}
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

      {/* Scrollable Chat Messages */}
      <div className="ht-thread-body">
        {messages.length === 0 && (
          <p className="muted" style={{ textAlign: 'center', margin: 'auto', fontSize: 13 }}>
            Say hello to <b>{partnerName}</b> in your target language!
          </p>
        )}

        {messages.map((m) => {
          const isMine = m.sender_id === currentUser.id;
          return (
            <div key={m.id} className={`ht-msg-row ${isMine ? 'mine' : 'theirs'}`}>
              <div className={`ht-bubble ${isMine ? 'mine' : 'theirs'}`}>
                <div style={{ fontSize: 15, lineHeight: 1.45, wordBreak: 'break-word' }}>
                  {m.body}
                </div>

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

                  {!isMine && (
                    <button
                      type="button"
                      onClick={() => {
                        setCorrectingId(m.id);
                        setCorrectionText(m.body);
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

              {/* Inline Language Corrections */}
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

              {/* Inline Correction Editor */}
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

      {/* Bottom Message Composer */}
      <form className="ht-composer" onSubmit={handleSendMessage}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Write a message in any language..."
          style={{ borderRadius: 999, flex: 1 }}
        />
        <button
          type="submit"
          className="btn primary"
          disabled={sending || !draft.trim()}
          style={{ borderRadius: 999, padding: '10px 18px', flexShrink: 0 }}
        >
          <Send size={16} />
        </button>
      </form>
    </div>
  );
}
