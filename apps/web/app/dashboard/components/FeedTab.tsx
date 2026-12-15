'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, Heart, MessageSquarePlus, Send, Sparkles, Volume2 } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '@helloworld/shared';
import { supabase } from '../../../lib/supabase';
import { getCountryInfo, getLanguageInfo, timeAgo } from '../../../lib/helpers';
import type { MomentRow, ProfileRow } from '../../../lib/types';

interface Props {
  currentUser: ProfileRow;
  moments: MomentRow[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export default function FeedTab({ currentUser, moments, onRefresh, onNotify }: Props) {
  const [postBody, setPostBody] = useState('');
  const [postLang, setPostLang] = useState('en');
  const [posting, setPosting] = useState(false);

  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [isCorrectionDraft, setIsCorrectionDraft] = useState<Record<string, boolean>>({});

  async function publishMoment(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !postBody.trim()) return;
    setPosting(true);
    try {
      const { error } = await supabase.from('moments').insert({
        author_id: currentUser.id,
        language_code: postLang,
        body: postBody.trim(),
        visibility: 'public',
      });
      if (error) throw error;
      setPostBody('');
      onNotify('Moment published to the global feed!');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not publish post.', true);
    } finally {
      setPosting(false);
    }
  }

  async function toggleLike(moment: MomentRow) {
    if (!supabase) return;
    const alreadyLiked = moment.moment_likes?.some((l) => l.user_id === currentUser.id);
    try {
      if (alreadyLiked) {
        await supabase
          .from('moment_likes')
          .delete()
          .eq('moment_id', moment.id)
          .eq('user_id', currentUser.id);
      } else {
        await supabase.from('moment_likes').insert({
          moment_id: moment.id,
          user_id: currentUser.id,
        });
      }
      await onRefresh();
    } catch {
      // Ignore duplicate click errors
    }
  }

  async function addComment(momentId: string) {
    if (!supabase) return;
    const text = (commentDrafts[momentId] || '').trim();
    if (!text) return;
    try {
      const { error } = await supabase.from('comments').insert({
        moment_id: momentId,
        author_id: currentUser.id,
        body: text,
        is_correction: Boolean(isCorrectionDraft[momentId]),
      });
      if (error) throw error;
      setCommentDrafts((prev) => ({ ...prev, [momentId]: '' }));
      setIsCorrectionDraft((prev) => ({ ...prev, [momentId]: false }));
      onNotify('Reply posted!');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add reply.', true);
    }
  }

  function speak(text: string) {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(new SpeechSynthesisUtterance(text));
    }
  }

  return (
    <div style={{ display: 'grid', gap: 20 }}>
      {/* Composer */}
      <section className="card">
        <div className="card-header" style={{ marginBottom: 10 }}>
          <h2>
            <Sparkles size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            Share a Language Moment
          </h2>
          <select
            className="input-control"
            style={{ width: 'auto' }}
            value={postLang}
            onChange={(e) => setPostLang(e.target.value)}
          >
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.flag} {l.name}
              </option>
            ))}
          </select>
        </div>

        <form onSubmit={publishMoment} style={{ display: 'grid', gap: 12 }}>
          <textarea
            className="input-control"
            rows={3}
            maxLength={3000}
            placeholder="Write a paragraph in the language you are learning so native speakers can help correct it, or share something about your culture…"
            value={postBody}
            onChange={(e) => setPostBody(e.target.value)}
          />
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="muted" style={{ fontSize: 12 }}>
              Never share phone numbers, home addresses, or private passwords.
            </span>
            <button className="btn primary" disabled={posting || !postBody.trim()}>
              <Send size={14} /> {posting ? 'Publishing…' : 'Post Moment'}
            </button>
          </div>
        </form>
      </section>

      {/* Feed List */}
      {moments.length === 0 ? (
        <div className="card" style={{ textAlign: 'center', padding: 40 }}>
          <p className="muted">No community moments yet. Be the first to share a post above!</p>
        </div>
      ) : (
        moments.map((m) => {
          const authorName = m.profiles?.display_name || 'Learner';
          const country = getCountryInfo(m.profiles?.country_code);
          const lang = getLanguageInfo(m.language_code);
          const liked = m.moment_likes?.some((l) => l.user_id === currentUser.id);
          const likeCount = m.moment_likes?.length || 0;

          return (
            <article key={m.id} className="post-card">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div className="person">
                  {m.author_id ? (
                    <Link href={`/profile/${m.author_id}`} aria-label={`View ${authorName}'s profile`}>
                      <div className="avatar sm">{authorName[0]?.toUpperCase()}</div>
                    </Link>
                  ) : (
                    <div className="avatar sm">{authorName[0]?.toUpperCase()}</div>
                  )}
                  <div>
                    <b>
                      {m.author_id ? (
                        <Link href={`/profile/${m.author_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                          {authorName}
                        </Link>
                      ) : (
                        authorName
                      )}{' '}
                      · {country.flag} {country.name}
                    </b>
                    <small>
                      @{m.profiles?.username} · {timeAgo(m.created_at)}
                    </small>
                  </div>
                </div>
                <span className="tag">
                  {lang.flag} {lang.name}
                </span>
              </div>

              <div className="post-body">{m.body}</div>

              <div className="post-actions">
                <button
                  type="button"
                  className={`icon-btn ${liked ? 'liked' : ''}`}
                  onClick={() => toggleLike(m)}
                >
                  <Heart size={16} fill={liked ? 'currentColor' : 'none'} /> {likeCount}
                </button>
                <button type="button" className="icon-btn" onClick={() => speak(m.body)}>
                  <Volume2 size={16} /> Listen
                </button>
                <span className="muted" style={{ fontSize: 12.5 }}>
                  {m.comments?.length || 0} comments
                </span>
              </div>

              {/* Comments & Corrections */}
              <div style={{ marginTop: 14, display: 'grid', gap: 10 }}>
                {m.comments?.map((c) => (
                  <div
                    key={c.id}
                    style={{
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: c.is_correction
                        ? 'rgba(16, 185, 129, 0.12)'
                        : 'rgba(255, 255, 255, 0.04)',
                      border: c.is_correction
                        ? '1px solid rgba(16, 185, 129, 0.3)'
                        : '1px solid var(--line)',
                      fontSize: 13.5,
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        marginBottom: 4,
                        fontSize: 12,
                      }}
                    >
                      <b>{c.profiles?.display_name || 'Member'}</b>
                      {c.is_correction && (
                        <span style={{ color: '#6ee7b7', fontWeight: 700 }}>
                          <CheckCircle2 size={12} style={{ verticalAlign: 'middle' }} /> Language
                          Correction
                        </span>
                      )}
                    </div>
                    <div>{c.body}</div>
                  </div>
                ))}

                <div style={{ display: 'flex', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
                  <input
                    className="input-control"
                    style={{ flex: 1, minWidth: 200 }}
                    placeholder="Write a comment or suggest a correction…"
                    value={commentDrafts[m.id] || ''}
                    onChange={(e) =>
                      setCommentDrafts((prev) => ({ ...prev, [m.id]: e.target.value }))
                    }
                  />
                  <label
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 12,
                      color: '#a7f3d0',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(isCorrectionDraft[m.id])}
                      onChange={(e) =>
                        setIsCorrectionDraft((prev) => ({ ...prev, [m.id]: e.target.checked }))
                      }
                    />
                    Correction
                  </label>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => addComment(m.id)}
                  >
                    <MessageSquarePlus size={14} /> Reply
                  </button>
                </div>
              </div>
            </article>
          );
        })
      )}
    </div>
  );
}
