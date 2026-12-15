'use client';

import { useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  Bell,
  Check,
  ImagePlus,
  Languages,
  Pencil,
  Plus,
  Search,
  Send,
  Share2,
  ThumbsUp,
  X,
} from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '@helloworld/shared';
import { supabase } from '../../../lib/supabase';
import { getCountryInfo, getLanguageInfo, timeAgo } from '../../../lib/helpers';
import { compressImageForFreeTier } from '../../../lib/mediaUpload';
import type { MomentRow, NotificationRow, ProfileRow } from '../../../lib/types';
import Avatar from '../../../components/Avatar';
import NotificationsPanel from '../../../components/NotificationsPanel';

type FeedFilter = 'recent' | 'foryou' | 'following';
type ComposerKind = 'text' | 'picture' | 'poll';

interface Props {
  currentUser: ProfileRow;
  moments: MomentRow[];
  notifications: NotificationRow[];
  unreadCount: number;
  followingIds: string[];
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
  onMarkAllRead: () => void;
  onOpenNotification: (n: NotificationRow) => void;
  onToggleFollow: (authorId: string, following: boolean) => Promise<void>;
}

/** `poll_options` is a `jsonb` column — always re-validate before rendering. */
function pollOptionsOf(moment: MomentRow): string[] {
  if (!Array.isArray(moment.poll_options)) return [];
  return moment.poll_options.filter((o): o is string => typeof o === 'string' && o.trim().length > 0);
}

function langPairBadge(moment: MomentRow): string {
  const code = (moment.language_code || 'en').toUpperCase();
  if (code === 'EN') return 'EN';
  return `${code} ⇄ EN`;
}

async function uploadMomentImage(file: File, userId: string): Promise<string> {
  // Instant preview / persistence: compress first (base64 fallback available),
  // then try the Supabase `moments` bucket (migration 0004).
  const compressed = await compressImageForFreeTier(file, 1080, 0.75).catch(() => null);
  const blob: Blob = compressed?.blob ?? file;
  const fallbackDataUrl: string | null = compressed?.dataUrl ?? null;

  const client = supabase;
  if (client) {
    const ext = blob.type.includes('webp') ? 'webp' : blob.type.includes('png') ? 'png' : 'jpg';
    const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    try {
      const { error } = await client.storage.from('moments').upload(path, blob, {
        contentType: blob.type || 'image/jpeg',
        upsert: false,
      });
      if (!error) {
        const { data } = client.storage.from('moments').getPublicUrl(path);
        if (data?.publicUrl) return data.publicUrl;
      }
    } catch {
      // Bucket not created yet (0004 not applied) — fall through to base64.
    }
  }
  if (fallbackDataUrl) return fallbackDataUrl;
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error('Could not read that image.'));
    reader.readAsDataURL(blob);
  });
}

interface CardArgs {
  moment: MomentRow;
  currentUser: ProfileRow;
  followingSet: Set<string>;
  openCommentsFor: string | null;
  commentDrafts: Record<string, string>;
  translated: Record<string, string>;
  translating: Record<string, boolean>;
  voting: string | null;
  onToggleFollow: (authorId: string, following: boolean) => Promise<void>;
  onToggleLike: (m: MomentRow) => Promise<void>;
  onToggleComments: (id: string | null) => void;
  onDraftChange: (id: string, value: string) => void;
  onAddComment: (m: MomentRow) => Promise<void>;
  onVote: (m: MomentRow, idx: number) => Promise<void>;
  onTranslate: (m: MomentRow) => Promise<void>;
  onShare: (m: MomentRow) => Promise<void>;
}

function MomentCard(a: CardArgs) {
  const { moment, currentUser } = a;
  const author = moment.profiles;
  const authorName = author?.display_name || 'Hello World user';
  const isMine = moment.author_id === currentUser.id;
  const isFollowingAuthor = a.followingSet.has(moment.author_id);
  const likedByMe = moment.moment_likes?.some((l) => l.user_id === currentUser.id);
  const options = pollOptionsOf(moment);
  const isPoll = Boolean(moment.poll_question && options.length >= 2);
  const votes = moment.moment_poll_votes || [];
  const myVote = votes.find((v) => v.user_id === currentUser.id);
  const commentsOpen = a.openCommentsFor === moment.id;
  const shownBody = a.translated[moment.id] ?? moment.body;
  const profileHref = isMine ? '/dashboard?tab=me' : `/profile/${moment.author_id}`;

  return (
    <article id={`moment-${moment.id}`} className="scroll-mt-24 rounded-3xl bg-[#1A1A22] p-4 ring-1 ring-white/5">
      <header className="flex items-start gap-3">
        <Link href={profileHref} className="shrink-0">
          <Avatar name={authorName} avatarUrl={author?.avatar_url || null} countryFlag={getCountryInfo(author?.country_code).flag} size={44} />
        </Link>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <Link href={profileHref} className="truncate text-sm font-extrabold text-white hover:underline">{authorName}</Link>
            <span className="shrink-0 rounded-md bg-[#6C5CE7] px-1.5 py-0.5 text-[10px] font-extrabold tracking-wide text-white">{langPairBadge(moment)}</span>
          </div>
          <div className="text-[11px] text-zinc-500">@{author?.username || 'user'} · {timeAgo(moment.created_at)} · {getLanguageInfo(moment.language_code).name}</div>
        </div>
        {!isMine ? (
          <button
            type="button"
            onClick={() => void a.onToggleFollow(moment.author_id, isFollowingAuthor)}
            className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-extrabold transition ${isFollowingAuthor ? 'bg-white/10 text-zinc-200 ring-1 ring-white/15 hover:bg-white/15' : 'bg-[#6C5CE7] text-white hover:bg-[#5B46F6]'}`}
          >
            {isFollowingAuthor ? <span className="inline-flex items-center gap-1"><Check size={12} /> Following</span> : 'Follow'}
          </button>
        ) : null}
      </header>

      {isPoll ? (
        <div className="mt-3">
          <p className="whitespace-pre-wrap text-[15px] font-bold leading-snug text-white">{moment.poll_question}</p>
          <div className="mt-3 flex flex-col gap-2">
            {options.map((option, idx) => {
              const count = votes.filter((v) => v.option_index === idx).length;
              const pct = votes.length > 0 ? Math.round((count / votes.length) * 100) : 0;
              const mine = myVote?.option_index === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  disabled={a.voting === moment.id}
                  onClick={() => void a.onVote(moment, idx)}
                  className={`relative overflow-hidden rounded-2xl px-3.5 py-2.5 text-left text-sm font-semibold transition ${mine ? 'bg-[#6C5CE7]/25 text-white ring-1 ring-[#6C5CE7]' : 'bg-white/5 text-zinc-200 ring-1 ring-white/10 hover:bg-white/10'} disabled:opacity-60`}
                >
                  <span className="absolute inset-y-0 left-0 bg-[#6C5CE7]/30" style={{ width: `${pct}%` }} aria-hidden="true" />
                  <span className="relative flex items-center justify-between gap-2">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate">{option}</span>
                      {mine ? <Check size={14} className="shrink-0 text-emerald-300" /> : null}
                    </span>
                    <span className="shrink-0 text-xs font-bold tabular-nums text-zinc-300">{pct}%</span>
                  </span>
                </button>
              );
            })}
          </div>
          <p className="mt-2 text-[11px] text-zinc-500">{votes.length} {votes.length === 1 ? 'vote' : 'votes'} · tap again to change your vote</p>
        </div>
      ) : (
        <div className="mt-3">
          <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-zinc-100">{shownBody}</p>
          {a.translated[moment.id] && a.translated[moment.id] !== moment.body ? (
            <p className="mt-1.5 text-[11px] font-semibold text-indigo-300">
              Translated to {getLanguageInfo(currentUser.target_language || currentUser.learning_language || 'en').name}
            </p>
          ) : null}
        </div>
      )}

      {moment.image_url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={moment.image_url} alt="Moment picture" className="mt-3 max-h-80 w-full rounded-2xl object-cover" loading="lazy" />
      ) : null}

      <div className="mt-3 flex items-center gap-1.5 border-t border-white/5 pt-3">
        <button
          type="button"
          onClick={() => void a.onToggleLike(moment)}
          aria-pressed={likedByMe}
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${likedByMe ? 'bg-rose-500/15 text-rose-300' : 'bg-white/5 text-zinc-300 hover:bg-white/10 hover:text-white'}`}
        >
          <ThumbsUp size={14} className={likedByMe ? 'fill-current' : ''} /> {moment.moment_likes?.length || 0}
        </button>
        <button
          type="button"
          onClick={() => a.onToggleComments(commentsOpen ? null : moment.id)}
          aria-expanded={commentsOpen}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1.5 text-xs font-bold text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          💬 {moment.comments?.length || 0}
        </button>
        <button
          type="button"
          onClick={() => void a.onTranslate(moment)}
          disabled={Boolean(a.translating[moment.id])}
          className="inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1.5 text-xs font-bold text-zinc-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
        >
          <Languages size={14} /> {a.translating[moment.id] ? 'Translating…' : 'Translate'}
        </button>
        <button
          type="button"
          onClick={() => void a.onShare(moment)}
          className="ml-auto inline-flex items-center gap-1.5 rounded-full bg-white/5 px-3 py-1.5 text-xs font-bold text-zinc-300 transition hover:bg-white/10 hover:text-white"
        >
          <Share2 size={14} /> Share
        </button>
      </div>

      {commentsOpen ? (
        <div className="mt-3 border-t border-white/5 pt-3">
          <div className="flex flex-col gap-2">
            {(moment.comments || []).length === 0 ? (
              <p className="text-xs text-zinc-500">No comments yet — say something kind.</p>
            ) : (
              (moment.comments || []).map((c) => (
                <div key={c.id} className="flex gap-2">
                  <Avatar name={c.profiles?.display_name || 'User'} avatarUrl={null} countryFlag={null} size={28} />
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-zinc-200">{c.profiles?.display_name || 'User'}</span>{' '}
                    <span className="whitespace-pre-wrap text-[13px] text-zinc-300">{c.body}</span>
                    <span className="block text-[10px] text-zinc-600">{timeAgo(c.created_at)}</span>
                  </div>
                </div>
              ))
            )}
          </div>
          <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void a.onAddComment(moment); }}>
            <input
              value={a.commentDrafts[moment.id] || ''}
              onChange={(e) => a.onDraftChange(moment.id, e.target.value)}
              placeholder="Add a comment…"
              aria-label="Add a comment"
              className="min-w-0 flex-1 rounded-full border border-white/10 bg-white/5 px-3.5 py-2 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#6C5CE7]"
            />
            <button type="submit" disabled={!(a.commentDrafts[moment.id] || '').trim()} aria-label="Send comment" className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#6C5CE7] text-white transition hover:bg-[#5B46F6] disabled:opacity-40">
              <Send size={15} />
            </button>
          </form>
        </div>
      ) : null}
    </article>
  );
}

export default function FeedTab({
  currentUser,
  moments,
  notifications,
  unreadCount,
  followingIds,
  onRefresh,
  onNotify,
  onMarkAllRead,
  onOpenNotification,
  onToggleFollow,
}: Props) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FeedFilter>('recent');
  const [showNotifications, setShowNotifications] = useState(false);
  const [showComposer, setShowComposer] = useState(false);
  const [composerKind, setComposerKind] = useState<ComposerKind>('text');
  const [posting, setPosting] = useState(false);

  const [postBody, setPostBody] = useState('');
  const [postLang, setPostLang] = useState(
    currentUser.target_language || currentUser.learning_language || 'en'
  );
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '', '', '']);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);

  const [openCommentsFor, setOpenCommentsFor] = useState<string | null>(null);
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [translated, setTranslated] = useState<Record<string, string>>({});
  const [translating, setTranslating] = useState<Record<string, boolean>>({});
  const [voting, setVoting] = useState<string | null>(null);

  const followingSet = useMemo(() => new Set(followingIds), [followingIds]);

  const visibleMoments = useMemo(() => {
    const q = search.trim().toLowerCase();
    let list = moments.slice();
    if (filter === 'following') {
      list = list.filter((m) => m.author_id === currentUser.id || followingSet.has(m.author_id));
    } else if (filter === 'foryou') {
      const score = (m: MomentRow) =>
        (m.moment_likes?.length || 0) * 2 + (m.comments?.length || 0) + (m.moment_poll_votes?.length || 0);
      list = list.slice().sort((a, b) => score(b) - score(a));
    }
    if (q) {
      list = list.filter(
        (m) =>
          m.body.toLowerCase().includes(q) ||
          (m.profiles?.display_name || '').toLowerCase().includes(q) ||
          (m.poll_question || '').toLowerCase().includes(q)
      );
    }
    return list;
  }, [moments, filter, search, currentUser.id, followingSet]);

  function resetComposer() {
    setPostBody('');
    setPollQuestion('');
    setPollOptions(['', '', '', '']);
    setImageFile(null);
    setImagePreview(null);
    setComposerKind('text');
  }

  function pickImage(file: File | undefined) {
    if (!file) return;
    setImageFile(file);
    setImagePreview(URL.createObjectURL(file));
  }

  async function publish() {
    if (!supabase || posting) return;
    const trimmedOptions = pollOptions.map((o) => o.trim()).filter(Boolean);
    if (composerKind === 'poll' && (!pollQuestion.trim() || trimmedOptions.length < 2)) {
      onNotify('Add a poll question and at least 2 options.', true);
      return;
    }
    if (composerKind !== 'poll' && !postBody.trim() && !imageFile) {
      onNotify('Write something first.', true);
      return;
    }
    setPosting(true);
    try {
      let imageUrl: string | null = null;
      if (composerKind === 'picture' && imageFile) {
        imageUrl = await uploadMomentImage(imageFile, currentUser.id);
      }
      const base = {
        author_id: currentUser.id,
        language_code: postLang,
        visibility: 'public' as const,
      };
      const payload: {
        author_id: string;
        language_code: string;
        visibility: 'public';
        body: string;
        poll_question: string | null;
        poll_options: string[] | null;
        image_url: string | null;
      } =
        composerKind === 'poll'
          ? {
              ...base,
              body: pollQuestion.trim(),
              poll_question: pollQuestion.trim(),
              poll_options: trimmedOptions.slice(0, 4),
              image_url: null,
            }
          : {
              ...base,
              body: postBody.trim() || '📷',
              poll_question: null,
              poll_options: null,
              image_url: imageUrl,
            };
      const insertRes = await supabase.from('moments').insert(payload);
      if (insertRes.error) {
        // Pre-0004 schema: retry with the core columns only (no poll/image).
        const retry = await supabase.from('moments').insert({
          author_id: currentUser.id,
          language_code: postLang,
          body: composerKind === 'poll' ? pollQuestion.trim() : postBody.trim() || '📷',
          visibility: 'public',
        });
        if (retry.error) throw retry.error;
      }
      resetComposer();
      setShowComposer(false);
      onNotify('Moment published!');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not publish your moment.', true);
    } finally {
      setPosting(false);
    }
  }

  async function toggleLike(moment: MomentRow) {
    if (!supabase) return;
    const alreadyLiked = moment.moment_likes?.some((l) => l.user_id === currentUser.id);
    try {
      if (alreadyLiked) {
        await supabase.from('moment_likes').delete().eq('moment_id', moment.id).eq('user_id', currentUser.id);
      } else {
        // The 0004 DB trigger notifies the author — no client-side insert here
        // (that would double-notify once 0004 is applied).
        await supabase.from('moment_likes').insert({ moment_id: moment.id, user_id: currentUser.id });
      }
    } catch {
      // Duplicate-click races are fine; the refresh shows the real state.
    }
    await onRefresh();
  }

  async function addComment(moment: MomentRow) {
    if (!supabase) return;
    const text = (commentDrafts[moment.id] || '').trim();
    if (!text) return;
    try {
      const { error } = await supabase.from('comments').insert({
        moment_id: moment.id,
        author_id: currentUser.id,
        body: text,
        is_correction: false,
      });
      if (error) throw error;
      setCommentDrafts((prev) => ({ ...prev, [moment.id]: '' }));
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not post your comment.', true);
    }
  }

  async function voteOnPoll(moment: MomentRow, optionIndex: number) {
    if (!supabase || voting) return;
    setVoting(moment.id);
    try {
      const existing = moment.moment_poll_votes?.find((v) => v.user_id === currentUser.id);
      if (existing && existing.option_index === optionIndex) {
        await supabase.from('moment_poll_votes').delete().eq('moment_id', moment.id).eq('user_id', currentUser.id);
      } else if (existing) {
        await supabase
          .from('moment_poll_votes')
          .upsert(
            { moment_id: moment.id, user_id: currentUser.id, option_index: optionIndex },
            { onConflict: 'moment_id,user_id' }
          );
      } else {
        await supabase.from('moment_poll_votes').insert({
          moment_id: moment.id,
          user_id: currentUser.id,
          option_index: optionIndex,
        });
      }
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save your vote. Run migration 0004 first.', true);
    } finally {
      setVoting(null);
    }
  }

  async function translateMoment(moment: MomentRow) {
    if (translated[moment.id]) return;
    setTranslating((prev) => ({ ...prev, [moment.id]: true }));
    try {
      const target = (currentUser.target_language || currentUser.learning_language || 'en').toLowerCase();
      const source = (moment.language_code || 'en').toLowerCase();
      if (target === source) {
        setTranslated((prev) => ({ ...prev, [moment.id]: moment.body }));
        return;
      }
      const res = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(moment.body.slice(0, 450))}&langpair=${source}|${target}`
      );
      const json = (await res.json()) as { responseData?: { translatedText?: string } };
      const text = json?.responseData?.translatedText;
      setTranslated((prev) => ({ ...prev, [moment.id]: text && text !== moment.body ? text : moment.body }));
    } catch {
      setTranslated((prev) => ({ ...prev, [moment.id]: moment.body }));
    } finally {
      setTranslating((prev) => ({ ...prev, [moment.id]: false }));
    }
  }

  async function shareMoment(moment: MomentRow) {
    const url = `${window.location.origin}/dashboard?tab=moments`;
    const text = (moment.poll_question || moment.body || '').slice(0, 120);
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Hello World Moment', text, url });
        return;
      }
      throw new Error('no-share');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      try {
        await navigator.clipboard.writeText(url);
        onNotify('Moment link copied!');
      } catch {
        onNotify('Copy this link to share: ' + url);
      }
    }
  }

  const filterChips: { key: FeedFilter; label: string }[] = [
    { key: 'recent', label: 'Recent' },
    { key: 'foryou', label: 'For You' },
    { key: 'following', label: 'Following' },
  ];

  return (
    <div className="mx-auto w-full max-w-xl">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search size={16} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search moments…"
            aria-label="Search moments"
            className="w-full rounded-full border border-white/10 bg-[#1A1A22] py-2.5 pl-10 pr-3 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#6C5CE7]"
          />
        </div>
        <button
          type="button"
          onClick={() => setShowNotifications(true)}
          aria-label={unreadCount > 0 ? `Notifications, ${unreadCount} unread` : 'Notifications'}
          className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#1A1A22] text-zinc-200 ring-1 ring-white/10 transition hover:text-white"
        >
          <Bell size={18} />
          {unreadCount > 0 ? (
            <span className="absolute -right-1 -top-1 inline-flex min-h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-extrabold tabular-nums text-white">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          onClick={() => setShowComposer(true)}
          aria-label="New moment"
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6C5CE7] text-white shadow-lg shadow-indigo-950/40 transition hover:bg-[#5B46F6] active:scale-95"
        >
          <Plus size={19} />
        </button>
      </div>

      <div className="mt-3 flex gap-2" role="tablist" aria-label="Moments filter">
        {filterChips.map((chip) => (
          <button
            key={chip.key}
            type="button"
            role="tab"
            aria-selected={filter === chip.key}
            onClick={() => setFilter(chip.key)}
            className={`rounded-full px-4 py-1.5 text-[13px] font-bold transition ${
              filter === chip.key ? 'bg-[#6C5CE7] text-white' : 'bg-[#1A1A22] text-zinc-400 ring-1 ring-white/5 hover:text-white'
            }`}
          >
            {chip.label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-col gap-4 pb-28">
        {visibleMoments.length === 0 ? (
          <div className="rounded-3xl bg-[#1A1A22] px-6 py-14 text-center ring-1 ring-white/5">
            <div className="text-3xl" aria-hidden="true">🌍</div>
            <p className="mt-3 text-sm font-bold text-white">
              {search.trim()
                ? 'No moments match your search'
                : filter === 'following'
                  ? 'Moments from people you follow will appear here'
                  : 'No moments yet'}
            </p>
            <p className="mx-auto mt-1.5 max-w-xs text-xs leading-relaxed text-zinc-500">
              {search.trim()
                ? 'Try a different word, a name, or a poll question.'
                : 'Be the first to share what you are learning today — tap + to post.'}
            </p>
            {!search.trim() ? (
              <button type="button" onClick={() => setShowComposer(true)} className="mt-4 inline-flex items-center gap-1.5 rounded-full bg-[#6C5CE7] px-4 py-2 text-[13px] font-bold text-white transition hover:bg-[#5B46F6]">
                <Plus size={15} /> New moment
              </button>
            ) : null}
          </div>
        ) : (
          visibleMoments.map((moment) => (
            <MomentCard
              key={moment.id}
              moment={moment}
              currentUser={currentUser}
              followingSet={followingSet}
              openCommentsFor={openCommentsFor}
              commentDrafts={commentDrafts}
              translated={translated}
              translating={translating}
              voting={voting}
              onToggleFollow={onToggleFollow}
              onToggleLike={toggleLike}
              onToggleComments={setOpenCommentsFor}
              onDraftChange={(id, value) => setCommentDrafts((prev) => ({ ...prev, [id]: value }))}
              onAddComment={addComment}
              onVote={voteOnPoll}
              onTranslate={translateMoment}
              onShare={shareMoment}
            />
          ))
        )}
      </div>
      {showComposer ? (
        <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/70 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="New moment">
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl bg-[#1A1A22] p-5 text-white shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold">New moment</h2>
              <button type="button" onClick={() => setShowComposer(false)} aria-label="Close composer" className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#262630] text-zinc-300 transition hover:text-white">
                <X size={16} />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2" role="tablist" aria-label="Moment type">
              <button type="button" role="tab" aria-selected={composerKind === 'text'} onClick={() => setComposerKind('text')} className={`flex flex-col items-center gap-1 rounded-2xl px-2 py-3 text-[11px] font-extrabold transition ${composerKind === 'text' ? 'bg-[#6C5CE7] text-white' : 'bg-[#262630] text-zinc-300 hover:text-white'}`}>
                <Pencil size={18} /> Write Something
              </button>
              <button type="button" role="tab" aria-selected={composerKind === 'picture'} onClick={() => setComposerKind('picture')} className={`flex flex-col items-center gap-1 rounded-2xl px-2 py-3 text-[11px] font-extrabold transition ${composerKind === 'picture' ? 'bg-[#6C5CE7] text-white' : 'bg-[#262630] text-zinc-300 hover:text-white'}`}>
                <ImagePlus size={18} /> Add Picture
              </button>
              <button type="button" role="tab" aria-selected={composerKind === 'poll'} onClick={() => setComposerKind('poll')} className={`flex flex-col items-center gap-1 rounded-2xl px-2 py-3 text-[11px] font-extrabold transition ${composerKind === 'poll' ? 'bg-[#6C5CE7] text-white' : 'bg-[#262630] text-zinc-300 hover:text-white'}`}>
                <BarChart3 size={18} /> Make a Poll
              </button>
            </div>

            <label className="mt-4 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="moment-lang">Language</label>
            <select id="moment-lang" value={postLang} onChange={(e) => setPostLang(e.target.value)} className="mt-1.5 w-full rounded-2xl border border-white/10 bg-[#262630] px-3.5 py-2.5 text-sm text-white outline-none focus:border-[#6C5CE7]">
              {SUPPORTED_LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>{l.flag} {l.name} · {l.code.toUpperCase()}</option>
              ))}
            </select>

            {composerKind !== 'poll' ? (
              <>
                <label className="mt-4 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="moment-body">
                  {composerKind === 'picture' ? 'Caption (optional)' : 'What are you learning today?'}
                </label>
                <textarea
                  id="moment-body"
                  value={postBody}
                  onChange={(e) => setPostBody(e.target.value)}
                  rows={4}
                  maxLength={1000}
                  placeholder={composerKind === 'picture' ? 'Say something about this picture…' : 'Write a moment in your target language…'}
                  className="mt-1.5 w-full resize-none rounded-2xl border border-white/10 bg-[#262630] px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#6C5CE7]"
                />
              </>
            ) : (
              <>
                <label className="mt-4 block text-xs font-bold uppercase tracking-wide text-zinc-400" htmlFor="moment-poll-q">Poll question</label>
                <input id="moment-poll-q" value={pollQuestion} onChange={(e) => setPollQuestion(e.target.value)} maxLength={160} placeholder="Ask your partners…" className="mt-1.5 w-full rounded-2xl border border-white/10 bg-[#262630] px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#6C5CE7]" />
                <span className="mt-4 block text-xs font-bold uppercase tracking-wide text-zinc-400">Options (2–4)</span>
                <div className="mt-1.5 flex flex-col gap-2">
                  {pollOptions.map((option, idx) => (
                    <input
                      key={idx}
                      value={option}
                      onChange={(e) => setPollOptions((prev) => prev.map((o, i) => (i === idx ? e.target.value : o)))}
                      maxLength={60}
                      placeholder={`Option ${idx + 1}${idx < 2 ? ' (required)' : ' (optional)'}`}
                      aria-label={`Poll option ${idx + 1}`}
                      className="w-full rounded-2xl border border-white/10 bg-[#262630] px-3.5 py-2.5 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#6C5CE7]"
                    />
                  ))}
                </div>
              </>
            )}

            {composerKind === 'picture' ? (
              <div className="mt-4">
                {imagePreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={imagePreview} alt="Picture preview" className="max-h-64 w-full rounded-2xl object-cover" />
                ) : (
                  <button type="button" onClick={() => imageInputRef.current?.click()} className="flex w-full flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-white/15 bg-white/5 px-4 py-8 text-sm font-semibold text-zinc-300 transition hover:border-[#6C5CE7] hover:text-white">
                    <ImagePlus size={26} /> Tap to add a picture
                  </button>
                )}
                {imagePreview ? (
                  <div className="mt-2 flex gap-2">
                    <button type="button" onClick={() => imageInputRef.current?.click()} className="flex-1 rounded-full bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-white/10">Change picture</button>
                    <button type="button" onClick={() => { setImageFile(null); setImagePreview(null); }} className="flex-1 rounded-full bg-white/5 px-3 py-2 text-xs font-bold text-zinc-200 ring-1 ring-white/10 transition hover:bg-white/10">Remove</button>
                  </div>
                ) : null}
              </div>
            ) : null}

            <button type="button" onClick={() => void publish()} disabled={posting} className="mt-5 flex w-full items-center justify-center gap-2 rounded-full bg-[#6C5CE7] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#5B46F6] disabled:opacity-50">
              <Send size={16} /> {posting ? 'Publishing…' : composerKind === 'poll' ? 'Post poll' : 'Publish moment'}
            </button>
          </div>
        </div>
      ) : null}
      <NotificationsPanel
        open={showNotifications}
        notifications={notifications}
        onClose={() => setShowNotifications(false)}
        onMarkAllRead={onMarkAllRead}
        onOpenNotification={onOpenNotification}
      />
      <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => pickImage(e.target.files?.[0])} />
    </div>
  );
}
