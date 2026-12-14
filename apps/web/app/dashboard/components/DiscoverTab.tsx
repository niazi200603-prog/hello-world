'use client';

import { useState } from 'react';
import {
  Check,
  Flag,
  MessageCircle,
  Search,
  ShieldAlert,
  ShieldBan,
  UserPlus,
  X,
} from 'lucide-react';
import {
  PROFICIENCY_LABELS,
  SUPPORTED_COUNTRIES,
  SUPPORTED_LANGUAGES,
} from '@helloworld/shared';
import { supabase } from '../../../lib/supabase';
import { computeAgeGroup, getCountryInfo, getLanguageInfo } from '../../../lib/helpers';
import type { PartnerProfile, PartnerRequestRow, ProfileRow } from '../../../lib/types';

interface Props {
  currentUser: ProfileRow;
  partners: PartnerProfile[];
  requests: PartnerRequestRow[];
  onRefresh: () => Promise<void>;
  onOpenChatWithUser: (partnerId: string) => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
}

export default function DiscoverTab({
  currentUser,
  partners,
  requests,
  onRefresh,
  onOpenChatWithUser,
  onNotify,
}: Props) {
  const [searchQuery, setSearchQuery] = useState('');
  const [nativeFilter, setNativeFilter] = useState('');
  const [learningFilter, setLearningFilter] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  // Report modal state
  const [reportTarget, setReportTarget] = useState<PartnerProfile | null>(null);
  const [reportReason, setReportReason] = useState('Harassment or inappropriate behavior');
  const [reportDetails, setReportDetails] = useState('');

  const myAgeGroup = computeAgeGroup(currentUser.birth_date);

  const filteredPartners = partners.filter((p) => {
    // Enforce age-group cohort separation in UI as well as database RLS
    const partnerAgeGroup = computeAgeGroup(p.birth_date);
    if (myAgeGroup === 'unverified' || partnerAgeGroup === 'unverified') {
      return false;
    }
    if (myAgeGroup !== partnerAgeGroup) {
      return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = p.display_name.toLowerCase().includes(q);
      const matchUser = p.username.toLowerCase().includes(q);
      const matchBio = (p.bio || '').toLowerCase().includes(q);
      if (!matchName && !matchUser && !matchBio) return false;
    }

    if (countryFilter && p.country_code !== countryFilter) return false;

    if (nativeFilter) {
      const hasNative = p.user_languages?.some(
        (ul) => ul.is_native && ul.language_code === nativeFilter
      );
      if (!hasNative) return false;
    }

    if (learningFilter) {
      const hasLearning = p.user_languages?.some(
        (ul) => !ul.is_native && ul.language_code === learningFilter
      );
      if (!hasLearning) return false;
    }

    if (levelFilter) {
      const hasLevel = p.user_languages?.some(
        (ul) => !ul.is_native && ul.proficiency === levelFilter
      );
      if (!hasLevel) return false;
    }

    return true;
  });

  const incomingRequests = requests.filter(
    (r) => r.recipient_id === currentUser.id && r.status === 'pending'
  );

  async function sendRequest(partnerId: string) {
    if (!supabase) return;
    setBusyId(partnerId);
    try {
      const { error } = await supabase.from('partner_requests').insert({
        sender_id: currentUser.id,
        recipient_id: partnerId,
        intro_message: `Hi! I would love to practise languages together on HELLO WORLD.`,
      });
      if (error) throw error;
      onNotify('Language partner request sent!');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not send request.', true);
    } finally {
      setBusyId(null);
    }
  }

  async function respondRequest(req: PartnerRequestRow, status: 'accepted' | 'declined') {
    if (!supabase) return;
    setBusyId(req.id);
    try {
      const { error } = await supabase
        .from('partner_requests')
        .update({ status, updated_at: new Date().toISOString() })
        .eq('id', req.id);
      if (error) throw error;

      if (status === 'accepted') {
        await supabase.from('follows').upsert([
          { follower_id: currentUser.id, followed_id: req.sender_id },
          { follower_id: req.sender_id, followed_id: currentUser.id },
        ]);
        onNotify('Partner request accepted! You can now chat.');
      } else {
        onNotify('Request declined.');
      }
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update request.', true);
    } finally {
      setBusyId(null);
    }
  }

  async function blockUser(partner: PartnerProfile) {
    if (!supabase) return;
    setBusyId(partner.id);
    try {
      const { error } = await supabase.from('blocked_users').insert({
        blocker_id: currentUser.id,
        blocked_id: partner.id,
        reason: 'Blocked by user from discovery',
      });
      if (error) throw error;
      onNotify(`Blocked @${partner.username}. They can no longer contact or view you.`);
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to block user.', true);
    } finally {
      setBusyId(null);
    }
  }

  async function submitReport(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !reportTarget) return;
    setBusyId(reportTarget.id);
    try {
      const { error } = await supabase.from('user_reports').insert({
        reporter_id: currentUser.id,
        target_user_id: reportTarget.id,
        reason: reportReason,
        details: reportDetails.trim() || null,
      });
      if (error) throw error;
      onNotify('Report submitted. Thank you for helping keep HELLO WORLD safe.');
      setReportTarget(null);
      setReportDetails('');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not submit report.', true);
    } finally {
      setBusyId(null);
    }
  }

  function getRelationshipState(partnerId: string) {
    const existing = requests.find(
      (r) =>
        (r.sender_id === currentUser.id && r.recipient_id === partnerId) ||
        (r.recipient_id === currentUser.id && r.sender_id === partnerId)
    );
    return existing?.status || null;
  }

  return (
    <div style={{ display: 'grid', gap: 22 }}>
      {myAgeGroup === 'unverified' && (
        <div
          className="card"
          style={{
            borderColor: 'rgba(245, 158, 11, 0.45)',
            background: 'rgba(245, 158, 11, 0.08)',
          }}
        >
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <ShieldAlert size={22} color="#fbbf24" style={{ flexShrink: 0, marginTop: 2 }} />
            <div>
              <h3 style={{ margin: '0 0 6px', color: '#fde68a' }}>
                Complete Age Verification to Unlock Partner Discovery
              </h3>
              <p className="muted" style={{ margin: 0 }}>
                To protect minors (13–17) and adults (18+) with strict cohort separation, please set
                your date of birth in the <b>Profile &amp; Languages</b> tab before discovering or
                messaging partners.
              </p>
            </div>
          </div>
        </div>
      )}

      {incomingRequests.length > 0 && (
        <section className="card">
          <div className="card-header">
            <h2>Incoming Partner Requests ({incomingRequests.length})</h2>
          </div>
          <div className="grid-2">
            {incomingRequests.map((req) => {
              const country = getCountryInfo(req.sender?.country_code);
              return (
                <div key={req.id} className="partner-card">
                  <div className="person">
                    <div className="avatar">
                      {(req.sender?.display_name || 'L')[0].toUpperCase()}
                    </div>
                    <div>
                      <b>
                        {req.sender?.display_name || 'Learner'} · {country.flag} {country.name}
                      </b>
                      <small>@{req.sender?.username}</small>
                    </div>
                  </div>
                  <p className="muted" style={{ margin: 0, fontSize: 13 }}>
                    &ldquo;{req.intro_message}&rdquo;
                  </p>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      className="btn sm emerald"
                      disabled={busyId === req.id}
                      onClick={() => respondRequest(req, 'accepted')}
                    >
                      <Check size={14} /> Accept
                    </button>
                    <button
                      className="btn sm danger"
                      disabled={busyId === req.id}
                      onClick={() => respondRequest(req, 'declined')}
                    >
                      <X size={14} /> Decline
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      <section className="card">
        <div className="card-header">
          <div>
            <h2>Find Language Partners</h2>
            <p className="muted" style={{ marginTop: 4 }}>
              Showing verified {myAgeGroup === 'minor' ? 'teen (13–17)' : 'adult (18+)'} learners
              matching your filters.
            </p>
          </div>
          <span className="tag emerald">
            {filteredPartners.length} {filteredPartners.length === 1 ? 'partner' : 'partners'} found
          </span>
        </div>

        {/* Search and Filters */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
            gap: 10,
            marginBottom: 20,
          }}
        >
          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              color="#9896b0"
              style={{ position: 'absolute', left: 12, top: 13 }}
            />
            <input
              className="input-control"
              style={{ paddingLeft: 35 }}
              placeholder="Search name, username, bio…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <select
            className="input-control"
            value={nativeFilter}
            onChange={(e) => setNativeFilter(e.target.value)}
          >
            <option value="">Any native language</option>
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                Speaks {l.flag} {l.name}
              </option>
            ))}
          </select>

          <select
            className="input-control"
            value={learningFilter}
            onChange={(e) => setLearningFilter(e.target.value)}
          >
            <option value="">Any target language</option>
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l.code} value={l.code}>
                Learning {l.flag} {l.name}
              </option>
            ))}
          </select>

          <select
            className="input-control"
            value={countryFilter}
            onChange={(e) => setCountryFilter(e.target.value)}
          >
            <option value="">Any country</option>
            {SUPPORTED_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag} {c.name}
              </option>
            ))}
          </select>

          <select
            className="input-control"
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value)}
          >
            <option value="">Any learning level</option>
            {Object.entries(PROFICIENCY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>

        {filteredPartners.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '42px 16px' }}>
            <p className="muted">
              No matching partners found right now. Try clearing a filter or invite friends to join
              HELLO WORLD!
            </p>
          </div>
        ) : (
          <div className="grid-2">
            {filteredPartners.map((partner) => {
              const country = getCountryInfo(partner.country_code);
              const nativeLangs = partner.user_languages?.filter((l) => l.is_native) || [];
              const learningLangs = partner.user_languages?.filter((l) => !l.is_native) || [];
              const relStatus = getRelationshipState(partner.id);

              return (
                <article key={partner.id} className="partner-card">
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'flex-start',
                        gap: 10,
                      }}
                    >
                      <div className="person">
                        <div className="avatar">{partner.display_name[0]?.toUpperCase()}</div>
                        <div>
                          <b>
                            {partner.display_name} · {country.flag} {country.name}
                          </b>
                          <small>@{partner.username}</small>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          className="icon-btn"
                          title="Report user"
                          onClick={() => setReportTarget(partner)}
                        >
                          <Flag size={14} />
                        </button>
                        <button
                          className="icon-btn"
                          title="Block user"
                          onClick={() => blockUser(partner)}
                        >
                          <ShieldBan size={14} />
                        </button>
                      </div>
                    </div>

                    <p className="muted" style={{ margin: '12px 0', fontSize: 13.5 }}>
                      {partner.bio || 'Excited to practise languages and share culture!'}
                    </p>

                    <div className="chip-list" style={{ marginBottom: 8 }}>
                      {nativeLangs.map((l) => {
                        const info = getLanguageInfo(l.language_code);
                        return (
                          <span key={l.language_code} className="tag emerald">
                            Native: {info.flag} {info.name}
                          </span>
                        );
                      })}
                      {learningLangs.map((l) => {
                        const info = getLanguageInfo(l.language_code);
                        return (
                          <span key={l.language_code} className="tag">
                            Learning: {info.flag} {info.name} ({l.proficiency})
                          </span>
                        );
                      })}
                    </div>

                    {partner.user_interests && partner.user_interests.length > 0 && (
                      <div className="chip-list">
                        {partner.user_interests.slice(0, 4).map((ui) =>
                          ui.interests?.name ? (
                            <span key={ui.interest_id} className="chip">
                              {ui.interests.name}
                            </span>
                          ) : null
                        )}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                    <button
                      className="btn primary sm"
                      style={{ flex: 1 }}
                      disabled={busyId === partner.id}
                      onClick={() => onOpenChatWithUser(partner.id)}
                    >
                      <MessageCircle size={14} /> Message
                    </button>

                    {relStatus === 'accepted' ? (
                      <span className="tag emerald" style={{ alignSelf: 'center' }}>
                        Connected
                      </span>
                    ) : relStatus === 'pending' ? (
                      <span className="tag amber" style={{ alignSelf: 'center' }}>
                        Request Pending
                      </span>
                    ) : (
                      <button
                        className="btn sm"
                        disabled={busyId === partner.id}
                        onClick={() => sendRequest(partner.id)}
                      >
                        <UserPlus size={14} /> Connect
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Report Modal */}
      {reportTarget && (
        <div className="modal-backdrop" onClick={() => setReportTarget(null)}>
          <div className="modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Report @{reportTarget.username}</h3>
            <p className="muted">
              Reports are confidential and reviewed by moderators to keep HELLO WORLD safe.
            </p>
            <form className="auth-form" onSubmit={submitReport}>
              <label>
                Reason
                <select
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                >
                  <option>Harassment or inappropriate behavior</option>
                  <option>Spam or commercial solicitation</option>
                  <option>Suspected fake profile or age misrepresentation</option>
                  <option>Hate speech or offensive content</option>
                </select>
              </label>
              <label>
                Additional details (optional)
                <textarea
                  rows={3}
                  maxLength={500}
                  value={reportDetails}
                  onChange={(e) => setReportDetails(e.target.value)}
                  placeholder="Describe what happened…"
                />
              </label>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
                <button type="button" className="btn" onClick={() => setReportTarget(null)}>
                  Cancel
                </button>
                <button type="submit" className="btn danger">
                  Submit Report
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
