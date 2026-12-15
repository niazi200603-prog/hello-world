'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../../../lib/supabase';
import {
  calculateStreak,
  fetchDailyDates,
  fetchFollows,
  fetchProfileLikes,
  fetchPublicProfile,
  fetchUserMoments,
  recordDailyActivity,
} from '../../../../lib/profile';
import { getJoinedDays, todayDateKey } from '../../../../lib/helpers';
import type { MomentRow, PublicProfileRow } from '../../../../lib/types';
import ProfileView from './ProfileView';

interface Props {
  userId: string;
}

export default function ProfilePageClient({ userId }: Props) {
  const router = useRouter();
  const [profile, setProfile] = useState<PublicProfileRow | null>(null);
  const [moments, setMoments] = useState<MomentRow[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [following, setFollowing] = useState(0);
  const [followers, setFollowers] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [likes, setLikes] = useState(0);
  const [likedByMe, setLikedByMe] = useState(false);
  const [streak, setStreak] = useState(0);
  const [toast, setToast] = useState<{ text: string; isError: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const notify = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => setToast((prev) => (prev?.text === text ? null : prev)), 4000);
  }, []);

  const loadProfile = useCallback(async () => {
    if (!supabase) {
      setError('Supabase is not configured.');
      setLoading(false);
      return;
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      router.replace('/login');
      return;
    }
    setCurrentUserId(user.id);

    const [profileRow, userMoments, likesData, followsData] = await Promise.all([
      fetchPublicProfile(supabase as never, userId),
      fetchUserMoments(supabase as never, userId),
      fetchProfileLikes(supabase as never, userId),
      fetchFollows(supabase as never, userId, user.id),
    ]);

    if (!profileRow) {
      setError('Profile not found.');
      setLoading(false);
      return;
    }

    setProfile(profileRow);
    setMoments(userMoments);
    setLikes(likesData.count);
    setLikedByMe(likesData.likers.includes(user.id));
    setFollowing(followsData.following);
    setFollowers(followsData.followers);
    setIsFollowing(followsData.isFollowing);

    // Streak: record today's check-in for whoever is viewing (their own
    // activity row), then compute from their daily_activity dates. A local
    // fallback keeps the badge alive before migration 0002 is applied.
    let dates: string[] = [];
    const isViewingSelf = user.id === userId;
    if (isViewingSelf) {
      await recordDailyActivity(supabase as never, user.id);
      dates = await fetchDailyDates(supabase as never, user.id);
    } else {
      dates = await fetchDailyDates(supabase as never, user.id);
    }
    if (dates.length > 0) {
      setStreak(calculateStreak(dates));
    } else {
      const fallbackKey = `hw_streak_fallback_${user.id}`;
      try {
        const raw = window.localStorage.getItem(fallbackKey);
        const stored: string[] = raw ? (JSON.parse(raw) as string[]) : [];
        const today = todayDateKey();
        if (!stored.includes(today)) stored.push(today);
        window.localStorage.setItem(fallbackKey, JSON.stringify(stored.slice(-400)));
        setStreak(calculateStreak(stored));
      } catch {
        setStreak(1);
      }
    }

    setLoading(false);
  }, [router, userId]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const refreshMoments = useCallback(async () => {
    if (!supabase) return;
    const userMoments = await fetchUserMoments(supabase as never, userId);
    setMoments(userMoments);
  }, [userId]);

  async function toggleLike() {
    if (!supabase || !currentUserId) return;
    setBusy(true);
    try {
      if (likedByMe) {
        const { error } = await supabase
          .from('profile_likes')
          .delete()
          .eq('profile_id', userId)
          .eq('liker_id', currentUserId);
        if (error) throw error;
        setLikedByMe(false);
        setLikes((prev) => Math.max(0, prev - 1));
      } else {
        const { error } = await supabase.from('profile_likes').insert({
          profile_id: userId,
          liker_id: currentUserId,
        });
        if (error) throw error;
        setLikedByMe(true);
        setLikes((prev) => prev + 1);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update like.', true);
      const fresh = await fetchProfileLikes(supabase as never, userId);
      setLikes(fresh.count);
      setLikedByMe(fresh.likers.includes(currentUserId));
    } finally {
      setBusy(false);
    }
  }

  async function toggleFollow() {
    if (!supabase || !currentUserId || currentUserId === userId) return;
    setBusy(true);
    try {
      if (isFollowing) {
        const { error } = await supabase
          .from('follows')
          .delete()
          .eq('follower_id', currentUserId)
          .eq('followed_id', userId);
        if (error) throw error;
        setIsFollowing(false);
        setFollowers((prev) => Math.max(0, prev - 1));
      } else {
        const { error } = await supabase.from('follows').insert({
          follower_id: currentUserId,
          followed_id: userId,
        });
        if (error) throw error;
        setIsFollowing(true);
        setFollowers((prev) => prev + 1);
      }
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not update follow.', true);
      const fresh = await fetchFollows(supabase as never, userId, currentUserId);
      setFollowers(fresh.followers);
      setIsFollowing(fresh.isFollowing);
    } finally {
      setBusy(false);
    }
  }

  async function openChat() {
    if (!supabase || !currentUserId || currentUserId === userId) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc('start_direct_conversation', {
        partner_id: userId,
      });
      if (error) throw error;
      if (data) {
        router.push(`/dashboard?conv=${encodeURIComponent(String(data))}`);
      }
    } catch (err) {
      notify(
        err instanceof Error ? err.message : 'Cannot open chat with this user.',
        true
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    if (supabase) await supabase.auth.signOut();
    router.replace('/login');
    router.refresh();
  }

  function handleBack() {
    if (typeof window !== 'undefined' && window.history.length > 1) {
      router.back();
    } else {
      router.push('/dashboard');
    }
  }

  if (loading) {
    return (
      <main style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <p style={{ color: '#8a8a8a', fontSize: 14 }}>Loading profile…</p>
      </main>
    );
  }

  if (error || !profile) {
    return (
      <main
        style={{
          minHeight: '100dvh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 12,
          padding: 24,
          textAlign: 'center',
        }}
      >
        <p style={{ color: '#8a8a8a', fontSize: 15, margin: 0 }}>{error || 'Profile not found.'}</p>
        <button type="button" className="hw-primary-pill-btn" onClick={handleBack}>
          Go back
        </button>
      </main>
    );
  }

  const isSelf = Boolean(currentUserId && currentUserId === userId);

  return (
    <main>
      {toast && (
        <div
          className={`notice ${toast.isError ? 'error' : 'success'}`}
          style={{ position: 'fixed', top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 50 }}
        >
          {toast.text}
        </div>
      )}
      <ProfileView
        profile={profile}
        currentUserId={currentUserId}
        isSelf={isSelf}
        stats={{
          following,
          followers,
          joinedDays: getJoinedDays(profile.created_at),
          streak,
          likes,
          likedByMe,
          isFollowing,
          momentsCount: moments.length,
        }}
        moments={moments}
        onToggleLike={busy ? async () => {} : toggleLike}
        onToggleFollow={busy ? async () => {} : toggleFollow}
        onOpenChat={busy ? async () => {} : openChat}
        onLogout={handleLogout}
        onRefreshMoments={refreshMoments}
        onNotify={notify}
        onBack={handleBack}
        onEditProfile={() => router.push('/dashboard?tab=me&view=edit-profile')}
      />
    </main>
  );
}
