'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../../lib/supabase';
import {
  getAge,
  getCountryInfo,
  getCountryLocalTime,
  getJoinedDays,
  getLanguageInfo,
  getZodiacSign,
  timeAgo,
} from '../../../../lib/helpers';
import type { MomentRow, PublicProfileRow } from '../../../../lib/types';

const PROFICIENCY_DOTS: Record<string, number> = {
  beginner: 1,
  elementary: 2,
  intermediate: 3,
  upper_intermediate: 4,
  advanced: 5,
  native: 5,
};

type ProfileTab = 'about' | 'moments' | 'achievements';

interface ProfileStats {
  following: number;
  followers: number;
  joinedDays: number | null;
  streak: number;
  likes: number;
  likedByMe: boolean;
  isFollowing: boolean;
  momentsCount: number;
}

interface Props {
  profile: PublicProfileRow;
  currentUserId: string | null;
  isSelf: boolean;
  stats: ProfileStats;
  moments: MomentRow[];
  onToggleLike: () => Promise<void> | void;
  onToggleFollow: () => Promise<void> | void;
  onOpenChat: () => Promise<void> | void;
  onLogout: () => Promise<void> | void;
  onRefreshMoments: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
  onBack: () => void;
  onEditProfile?: () => void;
}

function genderLabel(raw?: string | null) {
  if (!raw) return null;
  const lower = raw.toLowerCase();
  if (lower.startsWith('f')) return '♀ Female';
  if (lower.startsWith('m')) return '♂ Male';
  return raw;
}

export default function ProfileView({
  profile,
  currentUserId,
  isSelf,
  stats,
  moments,
  onToggleLike,
  onToggleFollow,
  onOpenChat,
  onLogout,
  onRefreshMoments,
  onNotify,
  onBack,
  onEditProfile,
}: Props) {
  const router = useRouter();
  const [tab, setTab] = useState<ProfileTab>('about');
  const [showMenu, setShowMenu] = useState(false);
  const [showBioTranslation, setShowBioTranslation] = useState(false);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [postBody, setPostBody] = useState('');
  const [posting, setPosting] = useState(false);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [openComments, setOpenComments] = useState<Record<string, boolean>>({});
  const [translatedTexts, setTranslatedTexts] = useState<Record<string, string>>({});
  const [showTranslation, setShowTranslation] = useState<Record<string, boolean>>({});
  const menuRef = useRef<HTMLDivElement | null>(null);
  const country = getCountryInfo(profile.country_code);
  const age = getAge(profile.birth_date);
  const zodiacSign = getZodiacSign(profile.birth_date);
  const gender = genderLabel(profile.gender);
  const joinedDays = stats.joinedDays ?? getJoinedDays(profile.created_at);
  const joinedLabel = profile.created_at
    ? new Date(profile.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
    : '—';
  const avatarUrl = profile.avatar_url || profile.photo_url || profile.profile_photo_url || null;
  const initial = (profile.display_name || '?').slice(0, 1).toUpperCase();
  const bioText = (profile.bio || '').trim();

  const nativeLangs = useMemo(
    () => (profile.user_languages || []).filter((l) => l.is_native),
    [profile.user_languages]
  );
  const learningLangs = useMemo(
    () => (profile.user_languages || []).filter((l) => !l.is_native),
    [profile.user_languages]
  );
  const primaryNative = nativeLangs[0] || null;
  const primaryLearning = learningLangs[0] || null;
  const learningDots = primaryLearning ? PROFICIENCY_DOTS[primaryLearning.proficiency] || 2 : 0;

  const interestNames = (profile.user_interests || [])
    .map((ui) => ui.interests?.name)
    .filter((name): name is string => Boolean(name));

  useEffect(() => {
    if (!showMenu) return;
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setShowMenu(false);
    }
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [showMenu]);

  async function handleCopyUsername() {
    const text = `@${profile.username}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      onNotify(`Copied ${text} to clipboard!`);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onNotify(text);
    }
  }

  async function handleAction(fn: () => Promise<void> | void) {
    setBusy(true);
    try {
      await fn();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Something went wrong.', true);
    } finally {
      setBusy(false);
    }
  }

  async function publishMoment(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !postBody.trim() || !currentUserId) return;
    setPosting(true);
    try {
      const { error } = await supabase.from('moments').insert({
        author_id: currentUserId,
        body: postBody.trim(),
        visibility: 'public',
      });
      if (error) throw error;
      setPostBody('');
      onNotify('Moment published!');
      await onRefreshMoments();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not publish moment.', true);
    } finally {
      setPosting(false);
    }
  }


  async function toggleMomentLike(moment: MomentRow) {
    if (!supabase || !currentUserId) return;
    const liked = moment.moment_likes?.some((l) => l.user_id === currentUserId);
    try {
      if (liked) {
        await supabase.from('moment_likes').delete().eq('moment_id', moment.id).eq('user_id', currentUserId);
      } else {
        await supabase.from('moment_likes').insert({ moment_id: moment.id, user_id: currentUserId });
      }
    } catch {
      // Refresh below keeps the UI honest even on duplicate-click races.
    }
    await onRefreshMoments();
  }

  async function submitMomentComment(momentId: string) {
    if (!supabase || !currentUserId) return;
    const text = (commentDrafts[momentId] || '').trim();
    if (!text) return;
    try {
      const { error } = await supabase.from('comments').insert({
        moment_id: momentId,
        author_id: currentUserId,
        body: text,
        is_correction: false,
      });
      if (error) throw error;
      setCommentDrafts((prev) => ({ ...prev, [momentId]: '' }));
      await onRefreshMoments();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not add comment.', true);
    }
  }

  async function translateText(text: string, key: string) {
    if (translatedTexts[key]) return translatedTexts[key];
    const sourceLang = primaryLearning?.language_code || primaryNative?.language_code || 'en';
    const targetLang = primaryNative?.language_code || 'en';
    try {
      const url = `https://translate.googleapis.com/translate_a/single?client=gtx&sl=${encodeURIComponent(
        sourceLang
      )}&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`;
      const res = await fetch(url);
      if (!res.ok) throw new Error('Translation unavailable');
      const data = (await res.json()) as unknown;
      const textParts = Array.isArray(data) && Array.isArray(data[0]) ? (data[0] as unknown[]) : [];
      const translated = textParts
        .map((part) => (Array.isArray(part) ? String(part[0] ?? '') : ''))
        .join('')
        .trim();
      if (translated) {
        setTranslatedTexts((prev) => ({ ...prev, [key]: translated }));
        return translated;
      }
    } catch {
      // Graceful no-op: original text simply stays visible.
    }
    return text;
  }

  async function handleToggleTranslate(key: string, text: string) {
    const next = !showTranslation[key];
    setShowTranslation((prev) => ({ ...prev, [key]: next }));
    if (next) await translateText(text, key);
  }

  async function handleShare() {
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/profile/${profile.id}`
        : `/profile/${profile.id}`;
    try {
      await navigator.clipboard.writeText(url);
      onNotify('Profile link copied!');
    } catch {
      onNotify(url);
    }
  }

  const sortedMoments = useMemo(() => {
    return [...moments].sort((a, b) => {
      const pinnedDiff = Number(b.is_pinned || false) - Number(a.is_pinned || false);
      if (pinnedDiff !== 0) return pinnedDiff;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });
  }, [moments]);

  const achievements = [
    { icon: '🔥', label: 'Current streak', value: `${stats.streak} day${stats.streak === 1 ? '' : 's'}` },
    { icon: '📝', label: 'Moments shared', value: String(stats.momentsCount) },
    { icon: '👍', label: 'Profile likes', value: String(stats.likes) },
    { icon: '👥', label: 'Followers', value: String(stats.followers) },
    { icon: '🗓️', label: 'Days on Hello World', value: joinedDays === null ? '—' : String(joinedDays) },
    profile.membership === 'vip'
      ? { icon: '👑', label: 'Membership', value: 'VIP' }
      : { icon: '🌱', label: 'Membership', value: 'Free member' },
  ];


  return (
    <div className="ht-profile-page">
      {/* Purple world-map banner */}
      <div className="ht-profile-banner">
        <div className="ht-profile-map-grid">
          {Array.from({ length: 40 }).map((_, i) => (
            <span key={i} />
          ))}
        </div>
        <span className="ht-profile-globe" aria-hidden="true">🌍</span>
        <button type="button" className="ht-profile-back" onClick={onBack} aria-label="Go back">
          ‹
        </button>
        <span className="ht-profile-localtime">
          <span className="ht-profile-time-dot" /> {getCountryLocalTime(profile.country_code)}
        </span>
        <div
          ref={menuRef}
          style={{ position: 'absolute', top: 'max(10px, env(safe-area-inset-top))', right: 6, zIndex: 6 }}
        >
          <button
            type="button"
            className="ht-profile-menu-btn"
            onClick={() => setShowMenu((prev) => !prev)}
            aria-label="More options"
            aria-haspopup="menu"
            aria-expanded={showMenu}
            style={{ position: 'static' }}
          >
            …
          </button>
          {showMenu && (
            <div className="ht-header-menu" style={{ top: 46, right: 0 }}>
              <button
                type="button"
                className="ht-header-menu-item"
                onClick={() => {
                  setShowMenu(false);
                  void handleShare();
                }}
              >
                Share profile
              </button>
              {isSelf && (
                <button
                  type="button"
                  className="ht-header-menu-item"
                  onClick={() => {
                    setShowMenu(false);
                    if (onEditProfile) onEditProfile();
                    else router.push('/dashboard');
                  }}
                >
                  Edit profile
                </button>
              )}
              {!isSelf && (
                <button
                  type="button"
                  className="ht-header-menu-item"
                  onClick={() => {
                    setShowMenu(false);
                    void handleAction(onToggleFollow);
                  }}
                >
                  {stats.isFollowing ? 'Unfollow' : 'Follow'}
                </button>
              )}
              <button
                type="button"
                className="ht-header-menu-item"
                onClick={() => {
                  setShowMenu(false);
                  router.push('/dashboard');
                }}
              >
                Go to dashboard
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Avatar + country flag */}
      <div className="ht-profile-avatar-wrap">
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={avatarUrl} alt={profile.display_name} className="ht-profile-avatar" />
        ) : (
          <div className="ht-profile-avatar-fallback">{initial}</div>
        )}
        <span className="ht-profile-flag">{country.flag}</span>
      </div>

      {/* Likes pill */}
      <button
        type="button"
        className={`ht-profile-likes-pill ${stats.likedByMe ? 'liked' : ''}`}
        onClick={() => void handleAction(onToggleLike)}
        disabled={busy}
        aria-label="Like profile"
      >
        👍 {stats.likes}
      </button>

      {/* Name + gender/age, @username + copy */}
      <div className="ht-profile-name-row">
        <h1 className="ht-profile-name">{profile.display_name}</h1>
        <span className="ht-profile-name-icons">
          {gender ? <span>{gender}</span> : null}
          {age !== null ? <span> · {age} years old</span> : null}
          {profile.membership === 'vip' ? <span> 👑</span> : null}
        </span>
      </div>
      <div className="ht-profile-username-row">
        <span>@{profile.username}</span>
        <button
          type="button"
          className="ht-profile-copy-btn"
          onClick={() => void handleCopyUsername()}
          aria-label="Copy username"
          title="Copy username"
        >
          {copied ? '✓' : '⎘'}
        </button>
      </div>


      {/* Bio with translate toggle */}
      <div className="ht-profile-bio-box">
        <p style={{ margin: 0 }}>
          {bioText
            ? showTranslation.bio && translatedTexts.bio
              ? translatedTexts.bio
              : bioText
            : 'No bio yet — say hello in the Moments tab!'}
        </p>
        {bioText && (
          <button
            type="button"
            className="ht-profile-translate-btn"
            aria-label="Translate bio"
            title="Translate"
            onClick={() => void handleToggleTranslate('bio', bioText)}
          >
            文A
          </button>
        )}
      </div>

      {/* Native ⇄ Target language indicator */}
      {(primaryNative || primaryLearning) && (
        <div className="ht-profile-lang-indicator">
          {primaryNative && (
            <span className="ht-profile-lang-item">
              <span>{getLanguageInfo(primaryNative.language_code).flag}</span>
              <span>{primaryNative.language_code.toUpperCase()}</span>
              <span className="ht-profile-lang-native-bar" />
            </span>
          )}
          {primaryNative && primaryLearning && <span className="ht-profile-lang-swap">⇄</span>}
          {primaryLearning && (
            <span className="ht-profile-lang-item">
              <span>{getLanguageInfo(primaryLearning.language_code).flag}</span>
              <span>{primaryLearning.language_code.toUpperCase()}</span>
              <span className="ht-profile-lang-bars" aria-label={`Learning ${primaryLearning.proficiency}`}>
                {[1, 2, 3, 4, 5].map((i) => (
                  <span key={i} className={`ht-profile-lang-bar ${i <= learningDots ? 'filled' : ''}`} />
                ))}
              </span>
            </span>
          )}
        </div>
      )}

      {/* Stats: Following / Followers / Joined / Streak */}
      <div className="ht-profile-stats">
        <button type="button" className="ht-profile-stat" onClick={() => setTab('about')}>
          <span className="ht-profile-stat-num">{stats.following}</span>
          <span className="ht-profile-stat-label">Following</span>
        </button>
        <button type="button" className="ht-profile-stat" onClick={() => setTab('about')}>
          <span className="ht-profile-stat-num">{stats.followers}</span>
          <span className="ht-profile-stat-label">Followers</span>
        </button>
        <button type="button" className="ht-profile-stat" onClick={() => setTab('achievements')}>
          <span className="ht-profile-stat-num">{joinedDays ?? '—'}</span>
          <span className="ht-profile-stat-label">Joined days</span>
        </button>
        <button type="button" className="ht-profile-stat" onClick={() => setTab('achievements')}>
          <span className="ht-profile-stat-num">🔥 {stats.streak}</span>
          <span className="ht-profile-stat-label">Day streak</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="ht-profile-tabs" role="tablist" aria-label="Profile tabs">
        <button type="button" role="tab" aria-selected={tab === 'about'} className={`ht-profile-tab ${tab === 'about' ? 'active' : ''}`} onClick={() => setTab('about')}>
          About Me
        </button>
        <button type="button" role="tab" aria-selected={tab === 'moments'} className={`ht-profile-tab ${tab === 'moments' ? 'active' : ''}`} onClick={() => setTab('moments')}>
          Moments
        </button>
        <button type="button" role="tab" aria-selected={tab === 'achievements'} className={`ht-profile-tab ${tab === 'achievements' ? 'active' : ''}`} onClick={() => setTab('achievements')}>
          Achievements
        </button>
      </div>


      {tab === 'about' && (
        <div className="ht-profile-section-list" role="tabpanel">
          <div className="ht-profile-row">
            <span className="ht-profile-row-icon">👤</span>
            <span className="ht-profile-row-label">Name</span>
            <span className="ht-profile-row-value">{profile.display_name}</span>
          </div>
          <div className="ht-profile-row">
            <span className="ht-profile-row-icon">📛</span>
            <span className="ht-profile-row-label">Username</span>
            <span className="ht-profile-row-value">@{profile.username}</span>
          </div>
          <div className="ht-profile-row">
            <span className="ht-profile-row-icon">🎂</span>
            <span className="ht-profile-row-label">Age</span>
            <span className="ht-profile-row-value">{age !== null ? `${age} years old` : 'Not set'}</span>
          </div>
          <div className="ht-profile-row">
            <span className="ht-profile-row-icon">♈</span>
            <span className="ht-profile-row-label">Zodiac sign</span>
            <span className="ht-profile-row-value">{zodiacSign}</span>
          </div>
          <div className="ht-profile-row">
            <span className="ht-profile-row-icon">🌍</span>
            <span className="ht-profile-row-label">Country</span>
            <span className="ht-profile-row-value">
              {country.flag} {country.name}
            </span>
          </div>
          <div className="ht-profile-row">
            <span className="ht-profile-row-icon">🏙️</span>
            <span className="ht-profile-row-label">City</span>
            <span className="ht-profile-row-value">{profile.city || 'Not set'}</span>
          </div>
          {gender && (
            <div className="ht-profile-row">
              <span className="ht-profile-row-icon">⚧</span>
              <span className="ht-profile-row-label">Gender</span>
              <span className="ht-profile-row-value">{gender}</span>
            </div>
          )}
          <div className="ht-profile-row">
            <span className="ht-profile-row-icon">🗓️</span>
            <span className="ht-profile-row-label">Joined</span>
            <span className="ht-profile-row-value">{joinedLabel}</span>
          </div>
          {nativeLangs.length > 0 && (
            <div className="ht-profile-row">
              <span className="ht-profile-row-icon">🗣️</span>
              <span className="ht-profile-row-label">Native</span>
              <span className="ht-profile-row-value">
                {nativeLangs.map((l) => `${getLanguageInfo(l.language_code).flag} ${getLanguageInfo(l.language_code).name}`).join(', ')}
              </span>
            </div>
          )}
          {learningLangs.length > 0 && (
            <div className="ht-profile-row">
              <span className="ht-profile-row-icon">📚</span>
              <span className="ht-profile-row-label">Learning</span>
              <span className="ht-profile-row-value">
                {learningLangs.map((l) => `${getLanguageInfo(l.language_code).flag} ${getLanguageInfo(l.language_code).name}`).join(', ')}
              </span>
            </div>
          )}
          {interestNames.length > 0 && (
            <div className="ht-profile-row">
              <span className="ht-profile-row-icon">❤️</span>
              <span className="ht-profile-row-label">Interests</span>
              <span className="ht-profile-row-value">{interestNames.join(', ')}</span>
            </div>
          )}
          {profile.headline && (
            <div className="ht-profile-row">
              <span className="ht-profile-row-icon">✨</span>
              <span className="ht-profile-row-label">Headline</span>
              <span className="ht-profile-row-value">{profile.headline}</span>
            </div>
          )}
        </div>
      )}


      {tab === 'moments' && (
        <div className="ht-profile-section-list" role="tabpanel">
          {isSelf && (
            <form className="ht-profile-composer" onSubmit={publishMoment}>
              <textarea
                value={postBody}
                onChange={(e) => setPostBody(e.target.value)}
                placeholder="Share a moment in the language you're learning…"
                maxLength={3000}
                aria-label="Post a moment"
              />
              <div className="ht-profile-composer-row">
                <button type="submit" className="hw-primary-pill-btn" disabled={posting || !postBody.trim()}>
                  {posting ? 'Posting…' : 'Post Moment'}
                </button>
              </div>
            </form>
          )}

          {sortedMoments.length === 0 ? (
            <div className="ht-profile-empty">
              {isSelf ? 'No moments yet. Post your first one above!' : 'No moments yet.'}
            </div>
          ) : (
            sortedMoments.map((moment) => {
              const liked = currentUserId
                ? moment.moment_likes?.some((l) => l.user_id === currentUserId)
                : false;
              const likeCount = moment.moment_likes?.length || 0;
              const commentsOpen = Boolean(openComments[moment.id]);
              const momentText =
                showTranslation[moment.id] && translatedTexts[moment.id]
                  ? translatedTexts[moment.id]
                  : moment.body;
              const momentImage = moment.image_url || null;
              return (
                <article key={moment.id} className="ht-profile-moment">
                  <div className="ht-profile-moment-head">
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={avatarUrl} alt={profile.display_name} className="ht-profile-moment-avatar" />
                    ) : (
                      <div className="ht-profile-moment-avatar-fallback">{initial}</div>
                    )}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: 15 }}>{profile.display_name}</div>
                      <div style={{ fontSize: 12, color: '#8a8a8a' }}>
                        @{profile.username} · {timeAgo(moment.created_at)}
                      </div>
                    </div>
                    {moment.is_pinned && (
                      <span className="ht-profile-pinned-badge">📌 Pinned</span>
                    )}
                  </div>

                  <p className="ht-profile-moment-body">{momentText}</p>
                  {momentImage && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={momentImage} alt="Moment" className="ht-profile-moment-image" />
                  )}
                  <div className="ht-profile-moment-meta">
                    <span>{getLanguageInfo(moment.language_code).flag} {getLanguageInfo(moment.language_code).name}</span>
                    <span>·</span>
                    <span>{moment.visibility}</span>
                  </div>


                  <div className="ht-profile-moment-actions">
                    <button
                      type="button"
                      className={`ht-profile-moment-action ${liked ? 'liked' : ''}`}
                      onClick={() => void toggleMomentLike(moment)}
                      aria-label="Like moment"
                    >
                      {liked ? '❤️' : '🤍'} {likeCount}
                    </button>
                    <button
                      type="button"
                      className="ht-profile-moment-action"
                      onClick={() =>
                        setOpenComments((prev) => ({ ...prev, [moment.id]: !prev[moment.id] }))
                      }
                      aria-label="Toggle comments"
                    >
                      💬 {moment.comments?.length || 0}
                    </button>
                    <button
                      type="button"
                      className="ht-profile-moment-action"
                      onClick={() => void handleToggleTranslate(moment.id, moment.body)}
                      aria-label="Translate moment"
                    >
                      🌐 Translate
                    </button>
                  </div>

                  {commentsOpen && (
                    <>
                      <div className="ht-profile-moment-comments">
                        {(moment.comments || []).map((comment) => (
                          <div key={comment.id} className="ht-profile-moment-comment">
                            <b>{comment.profiles?.display_name || 'Member'}</b>
                            <span>{comment.body}</span>
                            {comment.is_correction && <span> ✏️ Correction</span>}
                          </div>
                        ))}
                      </div>
                      <form
                        className="ht-profile-moment-comment-form"
                        onSubmit={(e) => {
                          e.preventDefault();
                          void submitMomentComment(moment.id);
                        }}
                      >
                        <input
                          value={commentDrafts[moment.id] || ''}
                          onChange={(e) =>
                            setCommentDrafts((prev) => ({ ...prev, [moment.id]: e.target.value }))
                          }
                          placeholder="Add a comment…"
                          aria-label="Add a comment"
                        />
                        <button type="submit" className="hw-primary-pill-btn" disabled={!(commentDrafts[moment.id] || '').trim()}>
                          Reply
                        </button>
                      </form>
                    </>
                  )}
                </article>
              );
            })
          )}
        </div>
      )}

      {tab === 'achievements' && (
        <div className="ht-profile-section-list" role="tabpanel">
          {achievements.map((item) => (
            <div key={item.label} className="ht-profile-row">
              <span className="ht-profile-row-icon">{item.icon}</span>
              <span className="ht-profile-row-label">{item.label}</span>
              <span className="ht-profile-row-value">{item.value}</span>
            </div>
          ))}
        </div>
      )}


      {/* Sticky bottom bar */}
      <div className="ht-profile-stickybar">
        {isSelf ? (
          <>
            <button
              type="button"
              className="ht-profile-edit-btn"
              onClick={() => (onEditProfile ? onEditProfile() : router.push('/dashboard'))}
            >
              Edit Profile
            </button>
            <button
              type="button"
              className="ht-profile-logout-btn"
              onClick={() => void handleAction(onLogout)}
              disabled={busy}
            >
              Log Out
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={`ht-profile-follow-btn ${stats.isFollowing ? 'following' : ''}`}
              onClick={() => void handleAction(onToggleFollow)}
              disabled={busy}
            >
              {stats.isFollowing ? 'Following ✓' : 'Follow'}
            </button>
            <button
              type="button"
              className="ht-profile-chat-btn"
              onClick={() => void handleAction(onOpenChat)}
              disabled={busy}
            >
              💬 Chat
            </button>
          </>
        )}
      </div>
    </div>
  );
}


