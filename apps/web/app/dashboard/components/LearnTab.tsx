'use client';

import { useState } from 'react';
import { Award, BookOpen, CheckCircle2, Plus, Sparkles, Trash2, Volume2 } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '@helloworld/shared';
import { supabase } from '../../../lib/supabase';
import { getLanguageInfo } from '../../../lib/helpers';
import type { ProfileRow, VocabRow } from '../../../lib/types';

interface Props {
  currentUser: ProfileRow;
  vocabulary: VocabRow[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export default function LearnTab({ currentUser, vocabulary, onRefresh, onNotify }: Props) {
  const [term, setTerm] = useState('');
  const [translation, setTranslation] = useState('');
  const [example, setExample] = useState('');
  const [langCode, setLangCode] = useState('en');
  const [saving, setSaving] = useState(false);

  // Flashcard quiz state
  const [quizIndex, setQuizIndex] = useState(0);
  const [showAnswer, setShowAnswer] = useState(false);

  async function addWord(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !term.trim()) return;
    setSaving(true);
    try {
      const { error } = await supabase.from('saved_vocabulary').insert({
        user_id: currentUser.id,
        language_code: langCode,
        term: term.trim(),
        translation: translation.trim(),
        example_sentence: example.trim() || null,
        mastery_level: 1,
      });
      if (error) throw error;
      setTerm('');
      setTranslation('');
      setExample('');
      onNotify('Added to your Vocabulary Notebook!');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save word.', true);
    } finally {
      setSaving(false);
    }
  }

  async function bumpMastery(item: VocabRow) {
    if (!supabase) return;
    const nextLevel = item.mastery_level >= 5 ? 1 : item.mastery_level + 1;
    await supabase
      .from('saved_vocabulary')
      .update({ mastery_level: nextLevel })
      .eq('id', item.id);
    await onRefresh();
  }

  async function deleteWord(id: string) {
    if (!supabase) return;
    await supabase.from('saved_vocabulary').delete().eq('id', id);
    await onRefresh();
  }

  function speak(text: string, code?: string | null) {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      onNotify('Speech synthesis is unavailable in this browser.', true);
      return;
    }
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (code) u.lang = code;
    u.rate = 0.9;
    window.speechSynthesis.speak(u);
  }

  const masteredCount = vocabulary.filter((v) => v.mastery_level >= 4).length;
  const activeCard = vocabulary.length > 0 ? vocabulary[quizIndex % vocabulary.length] : null;

  return (
    <div style={{ display: 'grid', gap: 22 }}>
      {/* Progress Summary */}
      <div className="grid-3">
        <div className="card">
          <span className="muted" style={{ fontSize: 13 }}>
            Saved Words &amp; Phrases
          </span>
          <h2 style={{ fontSize: 32, margin: '8px 0 0' }}>{vocabulary.length}</h2>
        </div>
        <div className="card">
          <span className="muted" style={{ fontSize: 13 }}>
            Mastered (Level 4–5)
          </span>
          <h2 style={{ fontSize: 32, margin: '8px 0 0', color: '#6ee7b7' }}>{masteredCount}</h2>
        </div>
        <div className="card">
          <span className="muted" style={{ fontSize: 13 }}>
            Pronunciation Engine
          </span>
          <h2 style={{ fontSize: 20, margin: '12px 0 0', color: '#c4b5fd' }}>
            Audio Playback Ready
          </h2>
        </div>
      </div>

      {/* Interactive Flashcard Practice */}
      {activeCard && (
        <section
          className="card"
          style={{
            background: 'linear-gradient(145deg, rgba(139, 92, 246, 0.16), rgba(20, 20, 36, 0.9))',
          }}
        >
          <div className="card-header">
            <h2>
              <Sparkles size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Quick Flashcard Practice
            </h2>
            <span className="tag">
              Card {(quizIndex % vocabulary.length) + 1} of {vocabulary.length}
            </span>
          </div>

          <div style={{ textAlign: 'center', padding: '18px 10px' }}>
            <div style={{ fontSize: 28, fontWeight: 800, marginBottom: 10 }}>{activeCard.term}</div>
            <button
              type="button"
              className="btn sm"
              onClick={() => speak(activeCard.term, activeCard.language_code)}
            >
              <Volume2 size={15} /> Listen Pronunciation
            </button>

            {showAnswer ? (
              <div style={{ marginTop: 18 }}>
                <div style={{ fontSize: 18, color: '#6ee7b7', fontWeight: 700 }}>
                  {activeCard.translation || 'No translation saved'}
                </div>
                {activeCard.example_sentence && (
                  <p className="muted" style={{ marginTop: 6 }}>
                    Example: &ldquo;{activeCard.example_sentence}&rdquo;
                  </p>
                )}
              </div>
            ) : (
              <div style={{ marginTop: 18 }}>
                <button
                  type="button"
                  className="btn primary sm"
                  onClick={() => setShowAnswer(true)}
                >
                  Reveal Translation
                </button>
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'center', gap: 10, marginTop: 20 }}>
              <button
                type="button"
                className="btn sm"
                onClick={() => {
                  setShowAnswer(false);
                  setQuizIndex((i) => i + 1);
                }}
              >
                Next Card →
              </button>
              <button
                type="button"
                className="btn sm emerald"
                onClick={async () => {
                  await bumpMastery(activeCard);
                  setShowAnswer(false);
                  setQuizIndex((i) => i + 1);
                }}
              >
                <CheckCircle2 size={14} /> Mark Practised
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Add New Vocabulary */}
      <section className="card">
        <div className="card-header">
          <h2>
            <BookOpen size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
            Add New Vocabulary
          </h2>
        </div>
        <form onSubmit={addWord} style={{ display: 'grid', gap: 12 }}>
          <div className="grid-3">
            <select
              className="input-control"
              value={langCode}
              onChange={(e) => setLangCode(e.target.value)}
            >
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.flag} {l.name}
                </option>
              ))}
            </select>
            <input
              required
              className="input-control"
              placeholder="Word or phrase (e.g. Bonjour)"
              value={term}
              onChange={(e) => setTerm(e.target.value)}
            />
            <input
              required
              className="input-control"
              placeholder="Meaning / translation"
              value={translation}
              onChange={(e) => setTranslation(e.target.value)}
            />
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              className="input-control"
              style={{ flex: 1 }}
              placeholder="Example sentence (optional)"
              value={example}
              onChange={(e) => setExample(e.target.value)}
            />
            <button className="btn primary" disabled={saving}>
              <Plus size={15} /> {saving ? 'Saving…' : 'Save Word'}
            </button>
          </div>
        </form>
      </section>

      {/* Vocabulary List */}
      <section className="card">
        <div className="card-header">
          <h2>Your Saved Notebook ({vocabulary.length})</h2>
        </div>
        {vocabulary.length === 0 ? (
          <p className="muted">
            Your notebook is empty. Add words above or save phrases directly from your chat
            conversations!
          </p>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {vocabulary.map((item) => {
              const lang = getLanguageInfo(item.language_code);
              return (
                <div
                  key={item.id}
                  style={{
                    padding: '14px 16px',
                    borderRadius: 14,
                    background: 'rgba(255,255,255,0.035)',
                    border: '1px solid var(--line)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <b style={{ fontSize: 16 }}>{item.term}</b>
                      <span className="tag">
                        {lang.flag} {lang.name}
                      </span>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => speak(item.term, item.language_code)}
                        title="Listen"
                      >
                        <Volume2 size={15} />
                      </button>
                    </div>
                    <div style={{ color: '#a7f3d0', fontSize: 14, marginTop: 4 }}>
                      {item.translation}
                    </div>
                    {item.example_sentence && (
                      <small className="muted">&ldquo;{item.example_sentence}&rdquo;</small>
                    )}
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <button
                      type="button"
                      className="btn sm"
                      onClick={() => bumpMastery(item)}
                      title="Click to increase mastery level"
                    >
                      <Award size={14} color="#fbbf24" /> Level {item.mastery_level}/5
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => deleteWord(item.id)}
                      title="Delete word"
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
