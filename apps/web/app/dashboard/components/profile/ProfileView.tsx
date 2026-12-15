'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BadgeCheck,
  Check,
  ChevronLeft,
  Copy,
  Flame,
  Heart,
  Languages,
  MessageCircle,
  MoreHorizontal,
  Pin,
  ThumbsUp,
} from 'lucide-react';
import { supabase } from '../../../../lib/supabase';
import {
  getAge,
  getCountryInfo,
  getCountryLocalTime,
  getJoinedDays,
  getLanguageInfo,
  getZodiacName,
  timeAgo,
} from '../../../../lib/helpers';
import { calculateProfileCompletion } from '../../../../lib/profileCompletion';
import type { MomentRow, PublicProfileRow } from '../../../../lib/types';
import Avatar from '../../../../components/Avatar';
import GenderBadge from '../../../../components/GenderBadge';
import LanguageExchange from '../../../../components/LanguageExchange';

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
  partnersCount?: number;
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

/** Subtle world-map dot pattern drawn as inline SVG (no external asset). */
function WorldMapPattern() {
  return (
    <svg
      className="absolute inset-0 h-full w-full opacity-25"
      viewBox="0 0 400 144"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <g fill="#ffffff">
        {Array.from({ length: 260 }).map((_, i) => {
          const col = i % 26;
          const row = Math.floor(i / 26);
          const x = 8 + col * 15 + (row % 2 === 0 ? 0 : 6);
          const y = 10 + row * 14;
          const inLand =
            (x > 18 && x < 95 && y > 22 && y < 82) ||
            (x > 88 && x < 138 && y > 74 && y < 124) ||
            (x > 150 && x < 232 && y > 18 && y < 66) ||
            (x > 196 && x < 252 && y > 62 && y < 112) ||
            (x > 258 && x < 330 && y > 24 && y < 88) ||
            (x > 300 && x < 368 && y > 88 && y < 128);
          return inLand ? <circle key={i} cx={x} cy={y} r={2.2} opacity={0.55} /> : null;
        })}
      </g>
    </svg>
  );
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
  const birthDate = profile.birthday || profile.birth_date || null;
  const age = getAge(birthDate);
  const showAge = profile.show_age !== false;
  const visibleAge = showAge ? age : null;
  const zodiacSign = getZodiacName(birthDate);
  const joinedDays = stats.joinedDays ?? getJoinedDays(profile.created_at);
  const joinedLabel = profile.created_at
    ? new Date(profile.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
    : null;
  const avatarUrl = profile.avatar_url || profile.photo_url || profile.profile_photo_url || null;
  const bioText = (profile.bio || '').trim();
  const completion = useMemo(
    () => (isSelf ? calculateProfileCompletion(profile) : 100),
    [isSelf, profile]
  );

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
    { label: 'Day Streak', value: `${stats.streak} day${stats.streak === 1 ? '' : 's'}` },
    { label: 'Partners Connected', value: String(stats.partnersCount ?? stats.followers) },
    { label: 'Moments Posted', value: String(stats.momentsCount) },
    { label: 'Profile Likes', value: String(stats.likes) },
    { label: 'Days on Hello World', value: joinedDays === null ? '—' : String(joinedDays) },
    { label: 'Membership', value: profile.membership === 'vip' ? 'VIP' : 'Free member' },
  ];

  const aboutRows: { label: string; value: string }[] = [
    { label: 'Name', value: profile.display_name },
    { label: 'Username', value: `@${profile.username}` },
    ...(visibleAge !== null ? [{ label: 'Age', value: String(visibleAge) }] : []),
    ...(zodiacSign ? [{ label: 'Zodiac', value: zodiacSign }] : []),
    { label: 'Country', value: country.name },
    ...((profile.city || '').trim() ? [{ label: 'City', value: (profile.city || '').trim() }] : []),
    ...(joinedLabel ? [{ label: 'Joined', value: joinedLabel }] : []),
  ];


  return (
    <div className="mx-auto min-h-dvh w-full max-w-2xl bg-[#0F0F13] text-white">
      {isSelf && completion < 100 ? (
        <button
          type="button"
          onClick={() => (onEditProfile ? onEditProfile() : router.push('/dashboard?tab=me&view=edit-profile'))}
          className="mx-4 mt-4 flex w-[calc(100%-2rem)] items-center justify-between gap-3 rounded-full border border-indigo-400/30 bg-[#1A1A22] px-4 py-2.5 text-left text-[13px] font-semibold text-indigo-100 shadow-sm transition hover:border-indigo-400/60 hover:bg-[#262630]"
        >
          <span>
            Profile {completion}% Complete ·{' '}
            <span className="text-indigo-300">Complete now →</span>
          </span>
          <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-[#262630]">
            <span
              className="block h-full rounded-full bg-[#6C5CE7] transition-all"
              style={{ width: `${completion}%` }}
            />
          </span>
        </button>
      ) : null}

      {/* Purple world-map banner */}
      <div className="relative h-36 overflow-hidden bg-gradient-to-br from-[#5B46F6] to-[#3A2B9C]">
        <WorldMapPattern />
        <button
          type="button"
          onClick={onBack}
          aria-label="Go back"
          className="absolute left-3 top-[max(0.75rem,env(safe-area-inset-top))] z-10 inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur transition hover:bg-black/60"
        >
          <ChevronLeft size={20} />
        </button>
        <span className="absolute left-1/2 top-[max(0.75rem,env(safe-area-inset-top))] z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-black/45 px-3 py-1 text-xs font-semibold tabular-nums text-white backdrop-blur">
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
          {getCountryLocalTime(profile.country_code)}
        </span>
        <div ref={menuRef} className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20">
          <button
            type="button"
            onClick={() => setShowMenu((prev) => !prev)}
            aria-label="More options"
            aria-haspopup="menu"
            aria-expanded={showMenu}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white backdrop-blur transition hover:bg-black/60"
          >
            <MoreHorizontal size={18} />
          </button>
          {showMenu ? (
            <div
              role="menu"
              className="absolute right-0 top-11 z-30 min-w-44 rounded-2xl border border-white/10 bg-[#1A1A22] p-1.5 shadow-2xl shadow-black/50"
            >
              <button
                type="button"
                role="menuitem"
                className="w-full rounded-xl px-3 py-2 text-left text-sm font-medium text-zinc-100 transition hover:bg-[#262630]"
                onClick={() => {
                  setShowMenu(false);
                  void handleShare();
                }}
              >
                Share profile
              </button>
              {isSelf ? (
                <button
                  type="button"
                  role="menuitem"
                  className="w-full rounded-xl px-3 py-2 text-left text-sm font-medium text-zinc-100 transition hover:bg-[#262630]"
                  onClick={() => {
                    setShowMenu(false);
                    if (onEditProfile) onEditProfile();
                    else router.push('/dashboard?tab=me&view=edit-profile');
                  }}
                >
                  Edit profile
                </button>
              ) : null}
              {!isSelf ? (
                <button
                  type="button"
                  role="menuitem"
                  className="w-full rounded-xl px-3 py-2 text-left text-sm font-medium text-zinc-100 transition hover:bg-[#262630]"
                  onClick={() => {
                    setShowMenu(false);
                    void handleAction(onToggleFollow);
                  }}
                >
                  {stats.isFollowing ? 'Unfollow' : 'Follow'}
                </button>
              ) : null}
              <button
                type="button"
                role="menuitem"
                className="w-full rounded-xl px-3 py-2 text-left text-sm font-medium text-zinc-100 transition hover:bg-[#262630]"
                onClick={() => {
                  setShowMenu(false);
                  router.push('/dashboard');
                }}
              >
                Go to dashboard
              </button>
            </div>
          ) : null}
        </div>
      </div>


      {/* Header card: avatar + likes, name, username, bio, languages, stats */}
      <div className="px-4 pb-4">
        <div className="flex items-start justify-between gap-3">
          <div className="-mt-10">
            <Avatar
              name={profile.display_name}
              avatarUrl={avatarUrl}
              countryFlag={country.flag}
              size={80}
              className="border-4 border-[#0F0F13]"
            />
          </div>
          <button
            type="button"
            onClick={() => void handleAction(onToggleLike)}
            disabled={busy}
            aria-label="Like profile"
            aria-pressed={stats.likedByMe}
            className={`mt-3 inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[13px] font-bold tabular-nums shadow-sm transition disabled:opacity-50 ${
              stats.likedByMe
                ? 'bg-[#6C5CE7] text-white hover:bg-[#5B46F6]'
                : 'bg-[#262630] text-zinc-100 hover:bg-[#32323e]'
            }`}
          >
            <ThumbsUp size={14} className={stats.likedByMe ? 'fill-current' : ''} />
            {stats.likes}
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <h1 className="text-[22px] font-extrabold leading-tight text-white">{profile.display_name}</h1>
          <GenderBadge gender={profile.gender} />
          {visibleAge !== null ? (
            <span className="text-[15px] font-semibold tabular-nums text-zinc-300">{visibleAge}</span>
          ) : null}
          {profile.membership === 'vip' ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 px-2 py-0.5 text-[11px] font-extrabold text-amber-300">
              <BadgeCheck size={12} /> VIP
            </span>
          ) : null}
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="inline-flex items-center gap-1.5 text-sm text-zinc-400">
            <span>@{profile.username}</span>
            <button
              type="button"
              onClick={() => void handleCopyUsername()}
              aria-label="Copy username"
              title="Copy username"
              className="inline-flex h-6 w-6 items-center justify-center rounded-full text-zinc-400 transition hover:bg-[#262630] hover:text-white"
            >
              {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
            </button>
          </span>
          <LanguageExchange native={primaryNative} learning={primaryLearning} showLabels />
        </div>

        {bioText ? (
          <div className="mt-3 flex items-start gap-2">
            <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm leading-relaxed text-white">
              {showTranslation.bio && translatedTexts.bio ? translatedTexts.bio : bioText}
            </p>
            <button
              type="button"
              onClick={() => void handleToggleTranslate('bio', bioText)}
              aria-label="Translate bio"
              title="Translate"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#262630] text-[11px] font-extrabold text-indigo-300 transition hover:bg-[#6C5CE7] hover:text-white"
            >
              文A
            </button>
          </div>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center gap-x-2 text-sm text-zinc-400">
          <button type="button" onClick={() => setTab('about')} className="transition hover:text-white">
            <span className="font-bold text-white">{stats.following}</span> Following
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => setTab('about')} className="transition hover:text-white">
            <span className="font-bold text-white">{stats.followers}</span> Followers
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => setTab('achievements')} className="transition hover:text-white">
            <span className="font-bold tabular-nums text-white">{joinedDays ?? '—'}d</span> Joined
          </button>
          <span aria-hidden="true">·</span>
          <button type="button" onClick={() => setTab('achievements')} className="inline-flex items-center gap-1 transition hover:text-white">
            <Flame size={14} className="text-orange-400" fill="currentColor" />
            <span className="font-bold tabular-nums text-white">{stats.streak}d</span> Streak
          </button>
        </div>
      </div>


      {/* 3-tab switcher */}
      <div className="px-4">
        <div role="tablist" aria-label="Profile tabs" className="flex gap-1 rounded-full bg-[#1A1A22] p-1">
          {(
            [
              { key: 'about', label: 'About Me' },
              { key: 'moments', label: 'Moments' },
              { key: 'achievements', label: 'Achievements' },
            ] as { key: ProfileTab; label: string }[]
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`flex-1 rounded-full px-3 py-2 text-[13px] font-bold transition ${
                tab === t.key ? 'bg-[#262630] text-white shadow-sm' : 'text-zinc-400 hover:text-zinc-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="px-4 pb-28 pt-4">
        {tab === 'about' ? (
          <div role="tabpanel" className="overflow-hidden rounded-2xl bg-[#1A1A22]">
            {aboutRows.map((row, idx) => (
              <div
                key={row.label}
                className={`flex items-center justify-between gap-4 px-4 py-3 ${idx > 0 ? 'border-t border-white/5' : ''}`}
              >
                <span className="text-sm text-zinc-400">{row.label}</span>
                <span className="text-right text-sm font-semibold text-white">{row.value}</span>
              </div>
            ))}
            {nativeLangs.length > 0 ? (
              <div className="flex items-center justify-between gap-4 border-t border-white/5 px-4 py-3">
                <span className="text-sm text-zinc-400">Native</span>
                <span className="text-right text-sm font-semibold text-white">
                  {nativeLangs.map((l) => getLanguageInfo(l.language_code).name).join(', ')}
                </span>
              </div>
            ) : null}
            {learningLangs.length > 0 ? (
              <div className="flex items-center justify-between gap-4 border-t border-white/5 px-4 py-3">
                <span className="text-sm text-zinc-400">Learning</span>
                <span className="text-right text-sm font-semibold text-white">
                  {learningLangs.map((l) => getLanguageInfo(l.language_code).name).join(', ')}
                </span>
              </div>
            ) : null}
            {interestNames.length > 0 ? (
              <div className="flex items-center justify-between gap-4 border-t border-white/5 px-4 py-3">
                <span className="shrink-0 text-sm text-zinc-400">Interests</span>
                <span className="text-right text-sm font-semibold text-white">{interestNames.join(', ')}</span>
              </div>
            ) : null}
          </div>
        ) : null}


        {tab === 'moments' ? (
          <div role="tabpanel" className="flex flex-col gap-3">
            {isSelf ? (
              <form onSubmit={publishMoment} className="rounded-2xl bg-[#1A1A22] p-3">
                <label className="sr-only" htmlFor="profile-moment-body">
                  Post a moment
                </label>
                <textarea
                  id="profile-moment-body"
                  value={postBody}
                  onChange={(e) => setPostBody(e.target.value)}
                  placeholder="Share a moment in the language you're learning…"
                  maxLength={3000}
                  rows={3}
                  className="w-full resize-none rounded-xl border border-white/10 bg-[#262630] px-3 py-2.5 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#6C5CE7]"
                />
                <div className="mt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={posting || !postBody.trim()}
                    className="rounded-full bg-[#6C5CE7] px-4 py-2 text-[13px] font-bold text-white transition hover:bg-[#5B46F6] disabled:opacity-50"
                  >
                    {posting ? 'Posting…' : 'Post Moment'}
                  </button>
                </div>
              </form>
            ) : null}

            {sortedMoments.length === 0 ? (
              <div className="rounded-2xl bg-[#1A1A22] px-4 py-8 text-center text-sm text-zinc-400">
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
                  <article key={moment.id} className="rounded-2xl bg-[#1A1A22] p-4">
                    <div className="flex items-center gap-3">
                      <Avatar name={profile.display_name} avatarUrl={avatarUrl} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[15px] font-bold text-white">{profile.display_name}</div>
                        <div className="text-xs text-zinc-500">
                          @{profile.username} · {timeAgo(moment.created_at)}
                        </div>
                      </div>
                      {moment.is_pinned ? (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#262630] px-2.5 py-1 text-[11px] font-bold text-zinc-200">
                          <Pin size={11} /> Pinned
                        </span>
                      ) : null}
                    </div>
                    <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-zinc-100">{momentText}</p>
                    {momentImage ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={momentImage} alt="Moment" className="mt-3 w-full rounded-xl object-cover" />
                    ) : null}
                    <div className="mt-2 flex items-center gap-2 text-xs capitalize text-zinc-500">
                      <span>{getLanguageInfo(moment.language_code).name}</span>
                      <span aria-hidden="true">·</span>
                      <span>{moment.visibility}</span>
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/5 pt-3">
                      <button
                        type="button"
                        onClick={() => void toggleMomentLike(moment)}
                        aria-label="Like moment"
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[13px] font-semibold transition ${
                          liked ? 'bg-rose-500/15 text-rose-300' : 'bg-[#262630] text-zinc-200 hover:bg-[#32323e]'
                        }`}
                      >
                        <Heart size={14} className={liked ? 'fill-current' : ''} />
                        <span className="tabular-nums">{likeCount}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setOpenComments((prev) => ({ ...prev, [moment.id]: !prev[moment.id] }))}
                        aria-label="Toggle comments"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#262630] px-3 py-1.5 text-[13px] font-semibold text-zinc-200 transition hover:bg-[#32323e]"
                      >
                        <MessageCircle size={14} />
                        <span className="tabular-nums">{moment.comments?.length || 0}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleTranslate(moment.id, moment.body)}
                        aria-label="Translate moment"
                        className="inline-flex items-center gap-1.5 rounded-full bg-[#262630] px-3 py-1.5 text-[13px] font-semibold text-zinc-200 transition hover:bg-[#32323e]"
                      >
                        <Languages size={14} /> Translate
                      </button>
                    </div>

                    {commentsOpen ? (
                      <div className="mt-3 flex flex-col gap-2">
                        <div className="flex flex-col gap-1.5">
                          {(moment.comments || []).map((comment) => (
                            <div key={comment.id} className="rounded-xl bg-[#262630] px-3 py-2 text-sm text-zinc-200">
                              <b className="mr-2 font-bold text-white">
                                {comment.profiles?.display_name || 'Member'}
                              </b>
                              <span>{comment.body}</span>
                              {comment.is_correction ? (
                                <span className="ml-2 text-xs font-semibold text-emerald-300">Correction</span>
                              ) : null}
                            </div>
                          ))}
                        </div>
                        <form
                          className="flex gap-2"
                          onSubmit={(e) => {
                            e.preventDefault();
                            void submitMomentComment(moment.id);
                          }}
                        >
                          <label className="sr-only" htmlFor={`comment-${moment.id}`}>
                            Add a comment
                          </label>
                          <input
                            id={`comment-${moment.id}`}
                            value={commentDrafts[moment.id] || ''}
                            onChange={(e) =>
                              setCommentDrafts((prev) => ({ ...prev, [moment.id]: e.target.value }))
                            }
                            placeholder="Add a comment…"
                            className="min-w-0 flex-1 rounded-full border border-white/10 bg-[#262630] px-3.5 py-2 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#6C5CE7]"
                          />
                          <button
                            type="submit"
                            disabled={!(commentDrafts[moment.id] || '').trim()}
                            className="shrink-0 rounded-full bg-[#6C5CE7] px-4 py-2 text-[13px] font-bold text-white transition hover:bg-[#5B46F6] disabled:opacity-50"
                          >
                            Reply
                          </button>
                        </form>
                      </div>
                    ) : null}
                  </article>
                );
              })
            )}
          </div>
        ) : null}


        {tab === 'achievements' ? (
          <div role="tabpanel" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {achievements.map((item) => (
              <div key={item.label} className="rounded-2xl bg-[#1A1A22] px-4 py-4 text-center">
                <div className="text-lg font-extrabold tabular-nums text-white">{item.value}</div>
                <div className="mt-1 text-xs font-medium text-zinc-400">{item.label}</div>
              </div>
            ))}
          </div>
        ) : null}
      </div>

      {/* Bottom sticky action bar */}
      <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/5 bg-[#0F0F13]/95 px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">
        <div className="mx-auto flex w-full max-w-2xl gap-3">
          {isSelf ? (
            <>
              <button
                type="button"
                onClick={() => (onEditProfile ? onEditProfile() : router.push('/dashboard?tab=me&view=edit-profile'))}
                className="flex-1 rounded-full bg-[#262630] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#32323e]"
              >
                Edit Profile
              </button>
              <button
                type="button"
                onClick={() => void handleAction(onLogout)}
                disabled={busy}
                className="flex-1 rounded-full border border-rose-400/30 bg-transparent px-5 py-3 text-sm font-bold text-rose-300 transition hover:bg-rose-500/10 disabled:opacity-50"
              >
                Log Out
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void handleAction(onToggleFollow)}
                disabled={busy}
                aria-pressed={stats.isFollowing}
                className={`flex-1 rounded-full px-5 py-3 text-sm font-bold transition disabled:opacity-50 ${
                  stats.isFollowing
                    ? 'bg-[#262630] text-zinc-200 hover:bg-[#32323e]'
                    : 'bg-[#262630] text-white hover:bg-[#32323e]'
                }`}
              >
                {stats.isFollowing ? 'Following' : 'Follow'}
              </button>
              <button
                type="button"
                onClick={() => void handleAction(onOpenChat)}
                disabled={busy}
                className="flex flex-1 items-center justify-center gap-2 rounded-full bg-[#6C5CE7] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#5B46F6] disabled:opacity-50"
              >
                <MessageCircle size={16} /> Chat
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
