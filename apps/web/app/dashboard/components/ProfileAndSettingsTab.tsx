'use client';

import { useState } from 'react';
import { Plus, Save, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import {
  PROFICIENCY_LABELS,
  SUPPORTED_COUNTRIES,
  SUPPORTED_LANGUAGES,
  type Proficiency,
} from '@helloworld/shared';
import { supabase } from '../../../lib/supabase';
import { computeAgeGroup, getLanguageInfo } from '../../../lib/helpers';
import type {
  InterestRow,
  ProfileRow,
  ReportRow,
  UserLanguageRow,
  UserSettingsRow,
} from '../../../lib/types';

interface Props {
  currentUser: ProfileRow;
  userLanguages: UserLanguageRow[];
  allInterests: InterestRow[];
  selectedInterestIds: string[];
  settings: UserSettingsRow;
  reports: ReportRow[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export default function ProfileAndSettingsTab({
  currentUser,
  userLanguages,
  allInterests,
  selectedInterestIds,
  settings,
  reports,
  onRefresh,
  onNotify,
}: Props) {
  const [displayName, setDisplayName] = useState(currentUser.display_name);
  const [bio, setBio] = useState(currentUser.bio || '');
  const [countryCode, setCountryCode] = useState(currentUser.country_code || 'PK');
  const [birthDate, setBirthDate] = useState(currentUser.birth_date || '');
  const [visibility, setVisibility] = useState<'public' | 'private'>(currentUser.visibility);

  const [allowMessagesFrom, setAllowMessagesFrom] = useState(settings.allow_messages_from);
  const [readReceipts, setReadReceipts] = useState(settings.read_receipts);
  const [onlineVisible, setOnlineVisible] = useState(settings.online_status_visible);

  // Add Language form
  const [newLangCode, setNewLangCode] = useState('zh');
  const [newLangProficiency, setNewLangProficiency] = useState<Proficiency>('beginner');
  const [newLangIsNative, setNewLangIsNative] = useState(false);

  const [saving, setSaving] = useState(false);

  const ageGroup = computeAgeGroup(birthDate);

  async function saveProfileAndPrivacy(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setSaving(true);
    try {
      const { error: profErr } = await supabase
        .from('profiles')
        .update({
          display_name: displayName.trim(),
          bio: bio.trim(),
          country_code: countryCode || null,
          birth_date: birthDate || null,
          visibility,
          updated_at: new Date().toISOString(),
        })
        .eq('id', currentUser.id);
      if (profErr) throw profErr;

      const { error: setErr } = await supabase.from('user_settings').upsert({
        user_id: currentUser.id,
        allow_messages_from: allowMessagesFrom,
        read_receipts: readReceipts,
        online_status_visible: onlineVisible,
        updated_at: new Date().toISOString(),
      });
      if (setErr) throw setErr;

      onNotify('Profile and privacy settings saved!');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save settings.', true);
    } finally {
      setSaving(false);
    }
  }

  async function addLanguage(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    try {
      const { error } = await supabase.from('user_languages').upsert(
        {
          user_id: currentUser.id,
          language_code: newLangCode,
          proficiency: newLangIsNative ? 'native' : newLangProficiency,
          is_native: newLangIsNative,
        },
        { onConflict: 'user_id,language_code' }
      );
      if (error) throw error;
      onNotify('Language added to your profile!');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add language.', true);
    }
  }

  async function removeLanguage(languageCode: string) {
    if (!supabase) return;
    await supabase
      .from('user_languages')
      .delete()
      .eq('user_id', currentUser.id)
      .eq('language_code', languageCode);
    await onRefresh();
  }

  async function toggleInterest(interestId: string) {
    if (!supabase) return;
    const exists = selectedInterestIds.includes(interestId);
    if (exists) {
      await supabase
        .from('user_interests')
        .delete()
        .eq('user_id', currentUser.id)
        .eq('interest_id', interestId);
    } else {
      await supabase
        .from('user_interests')
        .insert({ user_id: currentUser.id, interest_id: interestId });
    }
    await onRefresh();
  }

  async function resolveReport(reportId: string, status: 'resolved' | 'dismissed') {
    if (!supabase) return;
    await supabase
      .from('user_reports')
      .update({ status, resolved_at: new Date().toISOString() })
      .eq('id', reportId);
    onNotify(`Report marked as ${status}.`);
    await onRefresh();
  }

  return (
    <div style={{ display: 'grid', gap: 22 }}>
      {/* Languages Manager */}
      <section className="card">
        <div className="card-header">
          <div>
            <h2>Your Languages</h2>
            <p className="muted" style={{ marginTop: 4 }}>
              Add both your native language(s) and the languages you are learning.
            </p>
          </div>
        </div>

        <div className="chip-list" style={{ marginBottom: 18 }}>
          {userLanguages.length === 0 ? (
            <span className="muted" style={{ fontSize: 13 }}>
              No languages added yet. Add at least one native and one target language below.
            </span>
          ) : (
            userLanguages.map((ul) => {
              const info = getLanguageInfo(ul.language_code);
              return (
                <span
                  key={ul.language_code}
                  className={`tag ${ul.is_native ? 'emerald' : ''}`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 8, padding: '7px 12px' }}
                >
                  <span>
                    {info.flag} <b>{info.name}</b> —{' '}
                    {ul.is_native ? 'Native' : `Learning (${ul.proficiency})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeLanguage(ul.language_code)}
                    style={{ background: 'transparent', border: 0, color: 'inherit', padding: 0 }}
                    title="Remove language"
                  >
                    <Trash2 size={13} />
                  </button>
                </span>
              );
            })
          )}
        </div>

        <form
          onSubmit={addLanguage}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: 10,
            alignItems: 'center',
          }}
        >
          <select
            className="input-control"
            value={newLangCode}
            onChange={(e) => setNewLangCode(e.target.value)}
          >
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                {l.flag} {l.name}
              </option>
            ))}
          </select>

          <select
            className="input-control"
            disabled={newLangIsNative}
            value={newLangIsNative ? 'native' : newLangProficiency}
            onChange={(e) => setNewLangProficiency(e.target.value as Proficiency)}
          >
            {Object.entries(PROFICIENCY_LABELS)
              .filter(([k]) => k !== 'native')
              .map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
          </select>

          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 13.5,
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              checked={newLangIsNative}
              onChange={(e) => setNewLangIsNative(e.target.checked)}
            />
            This is my native language
          </label>

          <button type="submit" className="btn primary sm">
            <Plus size={14} /> Add Language
          </button>
        </form>
      </section>

      {/* Interests Picker */}
      {allInterests.length > 0 && (
        <section className="card">
          <div className="card-header">
            <div>
              <h2>Conversation Interests</h2>
              <p className="muted" style={{ marginTop: 4 }}>
                Select topics you enjoy talking about to improve partner matching.
              </p>
            </div>
          </div>
          <div className="chip-list">
            {allInterests.map((interest) => {
              const selected = selectedInterestIds.includes(interest.id);
              return (
                <button
                  key={interest.id}
                  type="button"
                  className={`chip selectable ${selected ? 'selected' : ''}`}
                  onClick={() => toggleInterest(interest.id)}
                >
                  {selected ? '✓ ' : '+ '}
                  {interest.name}
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Profile Details & Safety/Privacy Settings */}
      <form onSubmit={saveProfileAndPrivacy} className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2>
              <UserCheck size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Identity &amp; Bio
            </h2>
          </div>
          <div className="auth-form" style={{ marginTop: 0 }}>
            <label>
              Display name
              <input
                required
                maxLength={60}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
              />
            </label>
            <label>
              Username (permanent)
              <input disabled value={`@${currentUser.username}`} />
            </label>
            <div className="form-row">
              <label>
                Country / Region
                <select value={countryCode} onChange={(e) => setCountryCode(e.target.value)}>
                  {SUPPORTED_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Date of Birth ({ageGroup === 'adult' ? 'Adult 18+' : ageGroup === 'minor' ? 'Teen 13–17' : 'Required'})
                <input
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                />
              </label>
            </div>
            <label>
              About you
              <textarea
                rows={4}
                maxLength={500}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell language partners about your goals, hobbies, and culture…"
              />
            </label>
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2>
              <ShieldCheck size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} />
              Privacy &amp; Safety Controls
            </h2>
          </div>
          <div className="auth-form" style={{ marginTop: 0 }}>
            <label>
              Profile discovery visibility
              <select
                value={visibility}
                onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
              >
                <option value="public">Public (Visible in Partner Discovery)</option>
                <option value="private">Private (Hidden from Discovery)</option>
              </select>
            </label>

            <label>
              Who can start a chat with you
              <select
                value={allowMessagesFrom}
                onChange={(e) =>
                  setAllowMessagesFrom(e.target.value as 'everyone' | 'followers' | 'nobody')
                }
              >
                <option value="everyone">Verified learners in my age group</option>
                <option value="followers">Connected partners only</option>
                <option value="nobody">Nobody (pause new messages)</option>
              </select>
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                cursor: 'pointer',
                marginTop: 6,
              }}
            >
              <input
                type="checkbox"
                style={{ width: 'auto' }}
                checked={readReceipts}
                onChange={(e) => setReadReceipts(e.target.checked)}
              />
              Show read receipts in chats
            </label>

            <label style={{ display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer' }}>
              <input
                type="checkbox"
                style={{ width: 'auto' }}
                checked={onlineVisible}
                onChange={(e) => setOnlineVisible(e.target.checked)}
              />
              Show when I am online
            </label>

            <div
              className="notice success"
              style={{ marginTop: 8, fontSize: 12.5 }}
            >
              <b>Active Protections:</b> Exact GPS location is never stored or shared. Minor
              (13–17) and adult (18+) accounts are isolated at the database level.
            </div>

            <button className="btn primary full" disabled={saving}>
              <Save size={15} /> {saving ? 'Saving changes…' : 'Save Profile & Settings'}
            </button>
          </div>
        </section>
      </form>

      {/* Admin Moderation Queue (visible if user.is_admin = true) */}
      {currentUser.is_admin && (
        <section className="card" style={{ borderColor: 'rgba(139, 92, 246, 0.45)' }}>
          <div className="card-header">
            <h2>Admin Moderation Queue ({reports.length})</h2>
            <span className="tag">Administrator Access</span>
          </div>
          {reports.length === 0 ? (
            <p className="muted">No safety reports in the queue.</p>
          ) : (
            <div style={{ display: 'grid', gap: 10 }}>
              {reports.map((rep) => (
                <div
                  key={rep.id}
                  style={{
                    padding: 14,
                    borderRadius: 12,
                    border: '1px solid var(--line)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 12,
                  }}
                >
                  <div>
                    <b>{rep.reason}</b> · <span className="tag">{rep.status}</span>
                    {rep.details && <p className="muted" style={{ margin: '4px 0 0' }}>{rep.details}</p>}
                  </div>
                  {rep.status === 'open' && (
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="btn sm emerald"
                        onClick={() => resolveReport(rep.id, 'resolved')}
                      >
                        Resolve
                      </button>
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => resolveReport(rep.id, 'dismissed')}
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
