'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  Check,
  Crown,
  Flag,
  Hand,
  MessageCircle,
  Search,
  ShieldAlert,
  ShieldBan,
  SlidersHorizontal,
  UserPlus,
  X,
  Zap,
} from 'lucide-react';
import {
  PROFICIENCY_LABELS,
  SUPPORTED_COUNTRIES,
} from '@helloworld/shared';
import { supabase } from '../../../lib/supabase';
import { computeAgeGroup, getCountryInfo, getLanguageInfo } from '../../../lib/helpers';
import type {
  PartnerProfile,
  PartnerRequestRow,
  ProfileRow,
  UserLanguageRow,
} from '../../../lib/types';

type CategoryTab = 'all' | 'serious' | 'nearby' | 'city' | 'gender';

const PROFICIENCY_DOTS: Record<string, number> = {
  beginner: 1,
  elementary: 2,
  intermediate: 3,
  upper_intermediate: 4,
  advanced: 5,
  native: 5,
};

function getJoinedDays(createdAt?: string | null): number | null {
  if (!createdAt) return null;
  const diffMs = Date.now() - new Date(createdAt).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 0) return 0;
  return Math.floor(diffMs / (1000 * 60 * 60 * 24));
}

function formatJoinedLabel(createdAt?: string | null): string {
  const days = getJoinedDays(createdAt);
  if (days === null) return 'Excited to practise languages together!';
  if (days === 0) return 'Joined today';
  if (days === 1) return 'Joined 1 day ago';
  return `Joined ${days} days ago`;
}

interface Props {
  currentUser: ProfileRow;
  userLanguages: UserLanguageRow[];
  partners: PartnerProfile[];
  requests: PartnerRequestRow[];
  onRefresh: () => Promise<void>;
  onOpenChatWithUser: (partnerId: string) => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
  onOpenVip?: () => void;
}

export default function DiscoverTab({
  currentUser,
  userLanguages,
  partners,
  requests,
  onRefresh,
  onOpenChatWithUser,
  onNotify,
  onOpenVip,
}: Props) {
  const myAgeGroup = computeAgeGroup(currentUser.birth_date);
  const myNativeCodes = userLanguages
    .filter((l) => l.is_native)
    .map((l) => l.language_code.toLowerCase());
  const myLearningLangs = userLanguages.filter((l) => !l.is_native);
  const myLearningCodes = myLearningLangs.map((l) => l.language_code.toLowerCase());

  const cohortEligiblePartners = partners.filter((p) => {
    const partnerAgeGroup = computeAgeGroup(p.birth_date);
    if (myAgeGroup === 'unverified' || partnerAgeGroup === 'unverified') {
      return false;
    }
    return myAgeGroup === partnerAgeGroup;
  });

  const defaultLangSelection = (() => {
    if (myLearningLangs.length === 0) return 'global';
    const firstWithMatches = myLearningLangs.find((lang) =>
      cohortEligiblePartners.some((p) =>
        p.user_languages?.some(
          (ul) =>
            ul.is_native &&
            ul.language_code.toLowerCase() === lang.language_code.toLowerCase()
        )
      )
    );
    return (firstWithMatches || myLearningLangs[0]).language_code.toLowerCase();
  })();

  const [categoryTab, setCategoryTab] = useState<CategoryTab>('all');
  const [selectedLang, setSelectedLang] = useState<string>(defaultLangSelection);
  const [showFilters, setShowFilters] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [countryFilter, setCountryFilter] = useState('');
  const [levelFilter, setLevelFilter] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [detailPartner, setDetailPartner] = useState<PartnerProfile | null>(null);

  // Report modal state
  const [reportTarget, setReportTarget] = useState<PartnerProfile | null>(null);
  const [reportReason, setReportReason] = useState('Harassment or inappropriate behavior');
  const [reportDetails, setReportDetails] = useState('');

  function isMutualMatch(p: PartnerProfile): boolean {
    const speaksWhatILearn = p.user_languages?.some(
      (ul) => ul.is_native && myLearningCodes.includes(ul.language_code.toLowerCase())
    );
    const learnsWhatISpeak = p.user_languages?.some(
      (ul) => !ul.is_native && myNativeCodes.includes(ul.language_code.toLowerCase())
    );
    return Boolean(speaksWhatILearn && learnsWhatISpeak);
  }

  function matchPriorityScore(p: PartnerProfile): number {
    let score = 0;
    if (isMutualMatch(p)) score += 100;
    const speaksAnyLearning = p.user_languages?.some(
      (ul) => ul.is_native && myLearningCodes.includes(ul.language_code.toLowerCase())
    );
    if (speaksAnyLearning) score += 40;
    if (currentUser.country_code && p.country_code === currentUser.country_code) {
      score += 10;
    }
    if (p.membership === 'vip') score += 5;
    return score;
  }

  const filteredPartners = cohortEligiblePartners
    .filter((p) => {
      if (selectedLang !== 'global') {
        const speaksSelected = p.user_languages?.some(
          (ul) => ul.is_native && ul.language_code.toLowerCase() === selectedLang
        );
        if (!speaksSelected) return false;
      }

      if (categoryTab === 'serious') {
        const hasLearningGoalOrBio =
          Boolean(p.bio?.trim()) || p.user_languages?.some((ul) => !ul.is_native);
        if (!hasLearningGoalOrBio) return false;
      }

      if (categoryTab === 'nearby' && currentUser.country_code) {
        if (p.country_code !== currentUser.country_code) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchName = p.display_name.toLowerCase().includes(q);
        const matchUser = p.username.toLowerCase().includes(q);
        const matchBio = (p.bio || '').toLowerCase().includes(q);
        const matchCountry = getCountryInfo(p.country_code).name.toLowerCase().includes(q);
        if (!matchName && !matchUser && !matchBio && !matchCountry) return false;
      }

      if (countryFilter && p.country_code !== countryFilter) return false;

      if (levelFilter) {
        const hasLevel = p.user_languages?.some(
          (ul) => !ul.is_native && ul.proficiency === levelFilter
        );
        if (!hasLevel) return false;
      }

      return true;
    })
    .sort((a, b) => matchPriorityScore(b) - matchPriorityScore(a));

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
      setDetailPartner(null);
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

  function handleCategoryClick(tab: CategoryTab) {
    setCategoryTab(tab);
    if (tab === 'city' || tab === 'gender') {
      setShowFilters(true);
    }
  }

  return (
    <div className="ht-connect-shell">
      <header className="ht-connect-header">
        <button
          type="button"
          className="ht-connect-vip-pill"
          onClick={() => (onOpenVip ? onOpenVip() : onNotify('VIP benefits active in Me tab!'))}
        >
          <Crown size={11} /> VIP
        </button>

        <h2 className="ht-connect-title">Find Partners</h2>

        <div className="ht-connect-header-actions">
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => onNotify('Profile boost activated — prioritizing mutual matches!')}
            aria-label="Boost profile"
            title="Boost"
          >
            <Zap size={18} />
          </button>
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => setShowFilters((prev) => !prev)}
            aria-label="Toggle filters"
            title="Filters"
            style={showFilters ? { color: '#a78bfa' } : undefined}
          >
            <SlidersHorizontal size={18} />
          </button>
        </div>
      </header>

      <div className="ht-connect-categories" role="tablist" aria-label="Partner categories">
        {(
          [
            { key: 'all', label: 'All' },
            { key: 'serious', label: 'Serious Learners' },
            { key: 'nearby', label: 'Nearby' },
            { key: 'city', label: 'City' },
            { key: 'gender', label: 'Gender' },
          ] as { key: CategoryTab; label: string }[]
        ).map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={categoryTab === item.key}
            className={`ht-connect-cat-btn ${categoryTab === item.key ? 'active' : ''}`}
            onClick={() => handleCategoryClick(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="ht-connect-lang-row">
        {myLearningLangs.map((lang) => {
          const codeLower = lang.language_code.toLowerCase();
          const info = getLanguageInfo(lang.language_code);
          const isActive = selectedLang === codeLower;
          return (
            <button
              key={lang.language_code}
              type="button"
              className={`ht-lang-pill ${isActive ? 'active' : ''}`}
              onClick={() => setSelectedLang(codeLower)}
            >
              <span>{info.flag}</span>
              <span>{info.name}</span>
            </button>
          );
        })}

        <button
          type="button"
          className={`ht-lang-pill global ${selectedLang === 'global' ? 'active' : ''}`}
          onClick={() => setSelectedLang('global')}
        >
          Global
        </button>
      </div>

      {showFilters && (
        <div className="ht-connect-filter-drawer">
          <div style={{ position: 'relative' }}>
            <Search
              size={14}
              color="#8e8e98"
              style={{ position: 'absolute', left: 10, top: 11 }}
            />
            <input
              style={{ paddingLeft: 32 }}
              placeholder="Search name, city, bio…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>

          <select value={countryFilter} onChange={(e) => setCountryFilter(e.target.value)}>
            <option value="">Any country / city</option>
            {SUPPORTED_COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.flag} {c.name}
              </option>
            ))}
          </select>

          <select value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)}>
            <option value="">Any learning level</option>
            {Object.entries(PROFICIENCY_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>
        </div>
      )}

      {myAgeGroup === 'unverified' && (
        <div
          style={{
            margin: 12,
            padding: 14,
            borderRadius: 14,
            border: '1px solid rgba(245, 158, 11, 0.45)',
            background: 'rgba(245, 158, 11, 0.08)',
            display: 'flex',
            gap: 10,
            alignItems: 'flex-start',
          }}
        >
          <ShieldAlert size={20} color="#fbbf24" style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div style={{ fontWeight: 700, fontSize: 14, color: '#fde68a', marginBottom: 4 }}>
              Complete Age Verification to Unlock Partner Discovery
            </div>
            <p style={{ margin: 0, fontSize: 12.5, color: '#a1a1aa' }}>
              Set your date of birth in the <b>Me</b> tab to unlock verified cohort matching.
            </p>
          </div>
        </div>
      )}

      {incomingRequests.length > 0 && (
        <div className="ht-connect-requests-strip">
          <div style={{ fontSize: 12, fontWeight: 700, color: '#c4b5fd' }}>
            Incoming Partner Requests ({incomingRequests.length})
          </div>
          {incomingRequests.map((req) => {
            const country = getCountryInfo(req.sender?.country_code);
            return (
              <div key={req.id} className="ht-connect-request-item">
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#f5f7ff' }}>
                    {req.sender_id ? (
                      <Link href={`/profile/${req.sender_id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                        {req.sender?.display_name || 'Learner'}
                      </Link>
                    ) : (
                      req.sender?.display_name || 'Learner'
                    )}{' '}
                    {country.flag}
                  </div>
                  <div style={{ fontSize: 11.5, color: '#a1a1aa' }}>
                    @{req.sender?.username} · &ldquo;{req.intro_message}&rdquo;
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="btn sm primary"
                    disabled={busyId === req.id}
                    onClick={() => respondRequest(req, 'accepted')}
                  >
                    <Check size={13} /> Accept
                  </button>
                  <button
                    type="button"
                    className="btn sm"
                    disabled={busyId === req.id}
                    onClick={() => respondRequest(req, 'declined')}
                  >
                    <X size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {filteredPartners.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '44px 18px', background: '#121216' }}>
          <p style={{ margin: '0 0 14px', fontSize: 14, color: '#8e8e98' }}>
            No matching partners found for{' '}
            {selectedLang === 'global'
              ? 'these filters'
              : `${getLanguageInfo(selectedLang).name} native speakers`}{' '}
            right now.
          </p>
          {selectedLang !== 'global' ? (
            <button
              type="button"
              className="ht-wave-btn"
              onClick={() => setSelectedLang('global')}
            >
              Show Global Partners
            </button>
          ) : (
            (categoryTab !== 'all' || searchQuery || countryFilter || levelFilter) && (
              <button
                type="button"
                className="ht-wave-btn"
                onClick={() => {
                  setCategoryTab('all');
                  setSearchQuery('');
                  setCountryFilter('');
                  setLevelFilter('');
                }}
              >
                Reset Filters
              </button>
            )
          )}
        </div>
      ) : (
        <div className="ht-connect-list">
          {filteredPartners.map((partner) => {
            const country = getCountryInfo(partner.country_code);
            const nativeLangs = partner.user_languages?.filter((l) => l.is_native) || [];
            const learningLangs = partner.user_languages?.filter((l) => !l.is_native) || [];
            const primaryNative = nativeLangs[0] || null;
            const primaryLearning = learningLangs[0] || null;
            const learningDots = primaryLearning
              ? PROFICIENCY_DOTS[primaryLearning.proficiency] || 2
              : 0;
            const joinedDays = getJoinedDays(partner.created_at);
            const isNew = joinedDays === null || joinedDays <= 14;
            const isMutual = isMutualMatch(partner);
            const bioOrJoined = partner.bio?.trim()
              ? partner.bio.trim()
              : formatJoinedLabel(partner.created_at);

            return (
              <article key={partner.id} className="ht-partner-row">
                <Link
                  href={`/profile/${partner.id}`}
                  className="ht-partner-left"
                  style={{ cursor: 'pointer', textDecoration: 'none' }}
                  aria-label={`View ${partner.display_name}'s profile`}
                >
                  <div className="ht-partner-avatar-wrap">
                    <div className="ht-partner-avatar">
                      {partner.display_name.slice(0, 1).toUpperCase()}
                    </div>
                    <span className="ht-partner-flag">{country.flag}</span>
                  </div>
                  <span className="ht-active-now">
                    <span className="ht-active-dot" />
                    Active now
                  </span>
                </Link>

                <Link
                  href={`/profile/${partner.id}`}
                  className="ht-partner-center"
                  style={{ cursor: 'pointer', textDecoration: 'none' }}
                  aria-label={`View ${partner.display_name}'s profile`}
                >
                  <div className="ht-partner-name-row">
                    <span className="ht-partner-name">{partner.display_name}</span>
                    {partner.membership === 'vip' && <span className="ht-vip-mini">VIP</span>}
                  </div>

                  {(primaryNative || primaryLearning) && (
                    <div className="ht-lang-exchange">
                      {primaryNative && (
                        <div className="ht-lang-code-col">
                          <span className="ht-lang-code-text">
                            {primaryNative.language_code.toUpperCase()}
                          </span>
                          <span className="ht-lang-native-bar" />
                        </div>
                      )}

                      {primaryNative && primaryLearning && (
                        <ArrowLeftRight size={12} color="#8e8e98" />
                      )}

                      {primaryLearning && (
                        <div className="ht-lang-code-col">
                          <span className="ht-lang-code-text">
                            {primaryLearning.language_code.toUpperCase()}
                          </span>
                          <span className="ht-lang-dots" aria-label={primaryLearning.proficiency}>
                            {[1, 2, 3, 4, 5].map((idx) => (
                              <span
                                key={idx}
                                className={`ht-lang-dot ${idx <= learningDots ? 'filled' : ''}`}
                              />
                            ))}
                          </span>
                        </div>
                      )}
                    </div>
                  )}

                  <p className="ht-partner-bio">{bioOrJoined}</p>

                  <div className="ht-status-pills">
                    <span className="ht-status-pill">Free to Chat</span>
                    {isNew && <span className="ht-status-pill">New</span>}
                    <span className="ht-status-pill">Similar age range</span>
                    {isMutual && <span className="ht-status-pill mutual">Mutual Match</span>}
                  </div>
                </Link>

                <div className="ht-partner-right" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="ht-wave-btn"
                    disabled={busyId === partner.id}
                    onClick={() => onOpenChatWithUser(partner.id)}
                    aria-label={`Wave to ${partner.display_name}`}
                    title="Start chat"
                  >
                    <Hand size={14} />
                    <span>Wave</span>
                  </button>
                  <button
                    type="button"
                    className="ht-wave-btn"
                    onClick={() => setDetailPartner(partner)}
                    aria-label={`View ${partner.display_name}'s details and safety options`}
                    title="Details, report & block"
                    style={{ padding: '6px 8px' }}
                  >
                    <ShieldBan size={14} />
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Partner Detail & Safety Modal */}
      {detailPartner && (
        <div className="ht-modal-backdrop" onClick={() => setDetailPartner(null)}>
          <div className="ht-modal-box" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                justifyContent: 'space-between',
                gap: 10,
                marginBottom: 12,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <Link href={`/profile/${detailPartner.id}`} className="ht-partner-avatar-wrap" aria-label={`View ${detailPartner.display_name}'s profile`}>
                  <div className="ht-partner-avatar">
                    {detailPartner.display_name.slice(0, 1).toUpperCase()}
                  </div>
                  <span className="ht-partner-flag">
                    {getCountryInfo(detailPartner.country_code).flag}
                  </span>
                </Link>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <b style={{ fontSize: 16 }}>{detailPartner.display_name}</b>
                    {detailPartner.membership === 'vip' && (
                      <span className="ht-vip-mini">VIP</span>
                    )}
                  </div>
                  <div style={{ fontSize: 12, color: '#a1a1aa' }}>
                    @{detailPartner.username} · {getCountryInfo(detailPartner.country_code).name}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="ht-tray-close"
                onClick={() => setDetailPartner(null)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: 13.5, color: '#d4d4d8', margin: '0 0 12px', lineHeight: 1.45 }}>
              {detailPartner.bio || formatJoinedLabel(detailPartner.created_at)}
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
              {(detailPartner.user_languages || []).map((ul) => {
                const info = getLanguageInfo(ul.language_code);
                return (
                  <span
                    key={`${ul.language_code}-${ul.is_native}`}
                    className={`tag ${ul.is_native ? 'emerald' : ''}`}
                  >
                    {ul.is_native ? 'Native' : 'Learning'}: {info.flag} {info.name}
                  </span>
                );
              })}
            </div>

            {detailPartner.user_interests && detailPartner.user_interests.length > 0 && (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
                {detailPartner.user_interests.map((ui) =>
                  ui.interests?.name ? (
                    <span key={ui.interest_id} className="ht-status-pill">
                      {ui.interests.name}
                    </span>
                  ) : null
                )}
              </div>
            )}

            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn primary sm"
                style={{ flex: 1 }}
                disabled={busyId === detailPartner.id}
                onClick={() => {
                  const id = detailPartner.id;
                  setDetailPartner(null);
                  void onOpenChatWithUser(id);
                }}
              >
                <MessageCircle size={14} /> Message
              </button>

              {getRelationshipState(detailPartner.id) === 'accepted' ? (
                <span className="tag emerald" style={{ alignSelf: 'center' }}>
                  Connected
                </span>
              ) : getRelationshipState(detailPartner.id) === 'pending' ? (
                <span className="tag" style={{ alignSelf: 'center' }}>
                  Request Pending
                </span>
              ) : (
                <button
                  type="button"
                  className="btn sm"
                  disabled={busyId === detailPartner.id}
                  onClick={() => sendRequest(detailPartner.id)}
                >
                  <UserPlus size={14} /> Connect
                </button>
              )}

              <button
                type="button"
                className="btn sm"
                title="Report user"
                onClick={() => {
                  setReportTarget(detailPartner);
                  setDetailPartner(null);
                }}
              >
                <Flag size={13} />
              </button>
              <button
                type="button"
                className="btn sm"
                title="Block user"
                onClick={() => blockUser(detailPartner)}
              >
                <ShieldBan size={13} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Modal */}
      {reportTarget && (
        <div className="ht-modal-backdrop" onClick={() => setReportTarget(null)}>
          <div className="ht-modal-box" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Report @{reportTarget.username}</h3>
            <p style={{ fontSize: 13, color: '#a1a1aa' }}>
              Reports are confidential and reviewed by moderators to keep HELLO WORLD safe.
            </p>
            <form
              onSubmit={submitReport}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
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
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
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
                <button
                  type="submit"
                  className="btn"
                  style={{ background: '#ef4444', borderColor: '#ef4444', color: '#ffffff' }}
                >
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
