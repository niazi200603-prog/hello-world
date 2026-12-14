'use client';

import { useEffect, useState } from 'react';
import {
  BookmarkPlus,
  CheckCheck,
  Edit3,
  MessageSquare,
  Send,
  Volume2,
} from 'lucide-react';
import { supabase } from '../../../lib/supabase';
import { getCountryInfo, timeAgo } from '../../../lib/helpers';
import type { ConversationPreview, MessageRow, ProfileRow } from '../../../lib/types';

interface Props {
  currentUser: ProfileRow;
  conversations: ConversationPreview[];
  activeConvId: string | null;
  onSelectConv: (id: string) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export default function MessagesTab({
  currentUser,
  conversations,
  activeConvId,
  onSelectConv,
  onNotify,
}: Props) {
  const [messages, setMessages] = useState<MessageRow[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  // Sentence correction modal
  const [correctingMsg, setCorrectingMsg] = useState<MessageRow | null>(null);
  const [correctedText, setCorrectedText] = useState('');
  const [explanation, setExplanation] = useState('');

  // Quick save vocabulary modal
  const [savingVocabMsg, setSavingVocabMsg] = useState<MessageRow | null>(null);
  const [vocabTerm, setVocabTerm] = useState('');
  const [vocabTranslation, setVocabTranslation] = useState('');

  useEffect(() => {
    if (!supabase || !activeConvId) {
      setMessages([]);
      return;
    }

    let isMounted = true;
    async function loadMessages() {
      if (!supabase || !activeConvId) return;
      const { data } = await supabase
        .from('messages')
        .select(
          'id, conversation_id, sender_id, body, created_at, message_corrections(id, original_text, corrected_text, explanation)'
        )
        .eq('conversation_id', activeConvId)
        .order('created_at', { ascending: true })
        .limit(100);
      if (isMounted && data) {
        setMessages(data as MessageRow[]);
      }
    }

    loadMessages();

    const channel = supabase
      .channel(`conv:${activeConvId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'messages',
          filter: `conversation_id=eq.${activeConvId}`,
        },
        () => {
          loadMessages();
        }
      )
      .subscribe();

    return () => {
      isMounted = false;
      supabase?.removeChannel(channel);
    };
  }, [activeConvId]);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !activeConvId || !draft.trim()) return;
    setSending(true);
    try {
      const { error } = await supabase.from('messages').insert({
        conversation_id: activeConvId,
        sender_id: currentUser.id,
        message_type: 'text',
        body: draft.trim(),
      });
      if (error) throw error;
      setDraft('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to send message.', true);
    } finally {
      setSending(false);
    }
  }

  async function submitCorrection(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !correctingMsg || !correctedText.trim()) return;
    try {
      const { error } = await supabase.from('message_corrections').insert({
        message_id: correctingMsg.id,
        author_id: currentUser.id,
        original_text: correctingMsg.body || '',
        corrected_text: correctedText.trim(),
        explanation: explanation.trim() || null,
      });
      if (error) throw error;
      onNotify('Sentence correction sent!');
      setCorrectingMsg(null);
      setCorrectedText('');
      setExplanation('');
      // Reload messages to show correction immediately
      const { data } = await supabase
        .from('messages')
        .select(
          'id, conversation_id, sender_id, body, created_at, message_corrections(id, original_text, corrected_text, explanation)'
        )
        .eq('conversation_id', activeConvId!)
        .order('created_at', { ascending: true });
      if (data) setMessages(data as MessageRow[]);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save correction.', true);
    }
  }

  async function saveWordFromChat(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !vocabTerm.trim()) return;
    try {
      const { error } = await supabase.from('saved_vocabulary').insert({
        user_id: currentUser.id,
        source_message_id: savingVocabMsg?.id || null,
        term: vocabTerm.trim(),
        translation: vocabTranslation.trim(),
        example_sentence: savingVocabMsg?.body || null,
      });
      if (error) throw error;
      onNotify('Saved to your Vocabulary Notebook!');
      setSavingVocabMsg(null);
      setVocabTerm('');
      setVocabTranslation('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save word.', true);
    }
  }

  function speakText(text: string) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onNotify('Speech playback is not supported in this browser.', true);
      return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.92;
    window.speechSynthesis.speak(utterance);
  }

  const activeConv = conversations.find((c) => c.id === activeConvId) || null;

  return (
    <div className="chat-layout">
      {/* Left Conversation List */}
      <aside className="chat-list">
        <div style={{ padding: '16px 16px 12px', borderBottom: '1px solid var(--line)' }}>
          <b style={{ fontSize: 15 }}>Conversations ({conversations.length})</b>
        </div>
        {conversations.length === 0 ? (
          <p className="muted" style={{ padding: 16, fontSize: 13 }}>
            No chats yet. Go to <b>Find Partners</b> and click <b>Message</b> on any verified
            partner!
          </p>
        ) : (
          conversations.map((conv) => {
            const name = conv.is_group
              ? conv.title || 'Group Room'
              : conv.partner?.display_name || 'Language Partner';
            const country = getCountryInfo(conv.partner?.country_code);
            return (
              <button
                key={conv.id}
                className={`chat-item ${conv.id === activeConvId ? 'active' : ''}`}
                onClick={() => onSelectConv(conv.id)}
              >
                <div className="avatar sm">{name[0]?.toUpperCase()}</div>
                <div style={{ overflow: 'hidden' }}>
                  <div style={{ fontWeight: 700, fontSize: 14, whiteSpace: 'nowrap' }}>
                    {name} {conv.partner ? country.flag : ''}
                  </div>
                  <small style={{ color: 'var(--muted)', fontSize: 12 }}>
                    {conv.partner ? `@${conv.partner.username}` : 'Group exchange'}
                  </small>
                </div>
              </button>
            );
          })
        )}
      </aside>

      {/* Right Active Thread */}
      <section className="chat-main">
        {!activeConv ? (
          <div
            style={{
              flex: 1,
              display: 'grid',
              placeItems: 'center',
              padding: 24,
              textAlign: 'center',
            }}
          >
            <div>
              <MessageSquare size={36} color="#8b5cf6" style={{ marginBottom: 10 }} />
              <h3 style={{ margin: '0 0 6px' }}>Select a conversation</h3>
              <p className="muted">
                Practise writing, listen to pronunciation, correct sentences, and save new words.
              </p>
            </div>
          </div>
        ) : (
          <>
            <div
              style={{
                padding: '13px 18px',
                borderBottom: '1px solid var(--line)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div className="person">
                <div className="avatar sm">
                  {(activeConv.partner?.display_name || 'C')[0]?.toUpperCase()}
                </div>
                <div>
                  <b>{activeConv.partner?.display_name || activeConv.title || 'Chat'}</b>
                  <small>Real-time encrypted session · Inline corrections active</small>
                </div>
              </div>
              <span className="tag emerald">Safe Cohort Verified</span>
            </div>

            <div className="chat-messages">
              {messages.length === 0 ? (
                <p className="muted" style={{ textAlign: 'center', marginTop: 40 }}>
                  Say &ldquo;Hello!&rdquo; in your partner&rsquo;s native language to break the ice.
                </p>
              ) : (
                messages.map((m) => {
                  const mine = m.sender_id === currentUser.id;
                  return (
                    <div key={m.id} className={`msg-bubble ${mine ? 'mine' : ''}`}>
                      <div>{m.body}</div>

                      {m.message_corrections && m.message_corrections.length > 0 && (
                        <div className="correction-box">
                          <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                            <CheckCheck size={14} /> <b>Suggested Correction:</b>
                          </div>
                          <div style={{ marginTop: 3 }}>{m.message_corrections[0].corrected_text}</div>
                          {m.message_corrections[0].explanation && (
                            <div style={{ opacity: 0.85, fontSize: 11.5, marginTop: 2 }}>
                              Note: {m.message_corrections[0].explanation}
                            </div>
                          )}
                        </div>
                      )}

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          marginTop: 6,
                          fontSize: 11,
                          opacity: 0.8,
                        }}
                      >
                        <span>{timeAgo(m.created_at)}</span>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {m.body && (
                            <button
                              type="button"
                              onClick={() => speakText(m.body!)}
                              title="Listen to pronunciation"
                              style={{
                                background: 'transparent',
                                border: 0,
                                color: 'inherit',
                                padding: 0,
                                display: 'inline-flex',
                                alignItems: 'center',
                              }}
                            >
                              <Volume2 size={13} />
                            </button>
                          )}
                          {!mine && m.body && (
                            <button
                              type="button"
                              onClick={() => {
                                setCorrectingMsg(m);
                                setCorrectedText(m.body || '');
                              }}
                              title="Correct this sentence"
                              style={{
                                background: 'transparent',
                                border: 0,
                                color: 'inherit',
                                padding: 0,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                              }}
                            >
                              <Edit3 size={13} /> Correct
                            </button>
                          )}
                          {m.body && (
                            <button
                              type="button"
                              onClick={() => {
                                setSavingVocabMsg(m);
                                setVocabTerm(m.body || '');
                              }}
                              title="Save to Vocabulary Notebook"
                              style={{
                                background: 'transparent',
                                border: 0,
                                color: 'inherit',
                                padding: 0,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 3,
                              }}
                            >
                              <BookmarkPlus size={13} /> Save
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            <form className="chat-composer" onSubmit={sendMessage}>
              <input
                className="input-control"
                placeholder="Write a message in any language…"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                maxLength={2000}
              />
              <button className="btn primary" disabled={sending || !draft.trim()}>
                <Send size={15} /> Send
              </button>
            </form>
          </>
        )}
      </section>

      {/* Sentence Correction Modal */}
      {correctingMsg && (
        <div className="modal-backdrop" onClick={() => setCorrectingMsg(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Suggest a Natural Correction</h3>
            <p className="muted" style={{ fontSize: 13 }}>
              Original: &ldquo;{correctingMsg.body}&rdquo;
            </p>
            <form className="auth-form" onSubmit={submitCorrection}>
              <label>
                Corrected sentence
                <textarea
                  required
                  rows={2}
                  value={correctedText}
                  onChange={(e) => setCorrectedText(e.target.value)}
                />
              </label>
              <label>
                Grammar or vocabulary tip (optional)
                <input
                  value={explanation}
                  onChange={(e) => setExplanation(e.target.value)}
                  placeholder="e.g. Native speakers usually use present simple here."
                />
              </label>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button type="button" className="btn" onClick={() => setCorrectingMsg(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn primary">
                  Send Correction
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Save Vocabulary Modal */}
      {savingVocabMsg && (
        <div className="modal-backdrop" onClick={() => setSavingVocabMsg(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Save to Vocabulary Notebook</h3>
            <form className="auth-form" onSubmit={saveWordFromChat}>
              <label>
                Word or phrase
                <input
                  required
                  value={vocabTerm}
                  onChange={(e) => setVocabTerm(e.target.value)}
                />
              </label>
              <label>
                Meaning / Translation
                <input
                  required
                  value={vocabTranslation}
                  onChange={(e) => setVocabTranslation(e.target.value)}
                  placeholder="Enter meaning in your native language"
                />
              </label>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button type="button" className="btn" onClick={() => setSavingVocabMsg(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn primary">
                  Save Word
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
