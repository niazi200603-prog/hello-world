'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  BookOpen,
  CheckCircle2,
  Compass,
  Crown,
  Headphones,
  LogOut,
  Menu,
  MessageCircle,
  Mic,
  Moon,
  Orbit,
  PhoneCall,
  Plus,
  Radio,
  Search,
  ShieldCheck,
  Sun,
  User,
  Users,
  Video,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { computeAgeGroup, getCountryInfo } from '../../lib/helpers';
import type {
  ConversationPreview,
  InterestRow,
  MomentRow,
  NotificationRow,
  PartnerProfile,
  PartnerRequestRow,
  ProfileRow,
  ReportRow,
  UserLanguageRow,
  UserSettingsRow,
  VocabRow,
} from '../../lib/types';
import HelloWorldLogo from '../../components/HelloWorldLogo';
import DiscoverTab from './components/DiscoverTab';
import MessagesTab from './components/MessagesTab';
import FeedTab from './components/FeedTab';
import LearnTab from './components/LearnTab';
import ProfileAndSettingsTab from './components/ProfileAndSettingsTab';
import VoiceLiveTab from '../../components/VoiceLiveTab';
import {
  fetchNotifications,
  markAllNotificationsRead as markAllNotificationsReadDb,
  markNotificationRead,
  normalizeNotification,
  notificationAlertText,
  showBrowserNotification,
} from '../../lib/notifications';

type BottomTabKey = 'talks' | 'connect' | 'moments' | 'voicelive' | 'me';

export default function DashboardClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<BottomTabKey>('talks');
  const [talkFilter, setTalkFilter] = useState<'all' | 'online' | 'unread' | 'myturn'>('all');
  const [talkSearch, setTalkSearch] = useState('');
  const [voiceLiveSubTab, setVoiceLiveSubTab] = useState<'voice' | 'stream'>('voice');
  const [meSubTab, setMeSubTab] = useState<'profile' | 'vocab'>('profile');
  const [isMeSubView, setIsMeSubView] = useState(false);
  const [userEmail, setUserEmail] = useState('');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<{ text: string; isError: boolean } | null>(null);

  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [userLanguages, setUserLanguages] = useState<UserLanguageRow[]>([]);
  const [allInterests, setAllInterests] = useState<InterestRow[]>([]);
  const [selectedInterestIds, setSelectedInterestIds] = useState<string[]>([]);
  const [settings, setSettings] = useState<UserSettingsRow>({
    user_id: '',
    online_status_visible: false,
    read_receipts: true,
    allow_messages_from: 'everyone',
    theme: 'dark',
  });

  const [partners, setPartners] = useState<PartnerProfile[]>([]);
  const [requests, setRequests] = useState<PartnerRequestRow[]>([]);
  const [conversations, setConversations] = useState<ConversationPreview[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [moments, setMoments] = useState<MomentRow[]>([]);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [followingIds, setFollowingIds] = useState<string[]>([]);
  const [vocabulary, setVocabulary] = useState<VocabRow[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
  }, [theme]);

  const notify = useCallback((text: string, isError = false) => {
    setToast({ text, isError });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 4500);
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!supabase) {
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
    setUserEmail(user.email || '');

    const { data: profData, error: profErr } = await supabase
      .from('profiles')
      .select(
        'id, username, display_name, bio, country_code, birth_date, birthday, show_age, gender, city, headline, avatar_url, photo_url, profile_photo_url, native_language, target_language, learning_language, visibility, membership, is_admin'
      )
      .eq('id', user.id)
      .single();

    // Pre-0002/0003 schema: retry with the core columns only.
    const effectiveProfData = profErr
      ? (
          await supabase
            .from('profiles')
            .select(
              'id, username, display_name, bio, country_code, birth_date, visibility, membership, is_admin'
            )
            .eq('id', user.id)
            .single()
        ).data
      : profData;

    if (!effectiveProfData) {
      notify(
        'Profile could not be loaded. Make sure you ran supabase/migrations/0001_initial_schema.sql in your Supabase SQL Editor.',
        true
      );
      setLoading(false);
      return;
    }

    setProfile(effectiveProfData as ProfileRow);

    const [
      langRes,
      interestsRes,
      myInterestsRes,
      settingsRes,
      partnersRes,
      requestsRes,
      momentsRes,
      vocabRes,
      membershipsRes,
    ] = await Promise.all([
      supabase
        .from('user_languages')
        .select('id, user_id, language_code, proficiency, is_native, learning_goal')
        .eq('user_id', user.id),
      supabase.from('interests').select('id, name').order('name'),
      supabase.from('user_interests').select('interest_id').eq('user_id', user.id),
      supabase.from('user_settings').select('*').eq('user_id', user.id).maybeSingle(),
      supabase
        .from('profiles')
        .select(
          'id, username, display_name, bio, country_code, birth_date, membership, created_at, user_languages(language_code, proficiency, is_native), user_interests(interest_id, interests(name))'
        )
        .neq('id', user.id)
        .eq('visibility', 'public')
        .limit(30),
      supabase
        .from('partner_requests')
        .select(
          'id, sender_id, recipient_id, intro_message, status, created_at, sender:profiles!partner_requests_sender_id_fkey(display_name, username, country_code), recipient:profiles!partner_requests_recipient_id_fkey(display_name, username, country_code)'
        )
        .or(`sender_id.eq.${user.id},recipient_id.eq.${user.id}`)
        .order('created_at', { ascending: false }),
      supabase
        .from('moments')
        .select(
          'id, author_id, language_code, body, visibility, created_at, poll_question, poll_options, image_url, profiles(display_name, username, country_code, avatar_url, native_language, target_language), moment_likes(user_id), moment_poll_votes(user_id, option_index), comments(id, body, is_correction, created_at, profiles(display_name, username))'
        )
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(30),
      supabase
        .from('saved_vocabulary')
        .select('id, language_code, term, translation, example_sentence, mastery_level, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false }),
      supabase.from('conversation_members').select('conversation_id').eq('user_id', user.id),
    ]);

    if (langRes.data) setUserLanguages(langRes.data as UserLanguageRow[]);
    if (interestsRes.data) setAllInterests(interestsRes.data as InterestRow[]);
    if (myInterestsRes.data) {
      setSelectedInterestIds(myInterestsRes.data.map((r: { interest_id: string }) => r.interest_id));
    }
    if (settingsRes.data) {
      const s = settingsRes.data as UserSettingsRow;
      setSettings(s);
      if (s.theme === 'light' || s.theme === 'dark') setTheme(s.theme);
    }
    if (partnersRes.data) {
      const rawPartners = partnersRes.data as unknown as PartnerProfile[];
      const partnerIds = rawPartners.map((p) => p.id);
      if (partnerIds.length > 0) {
        const { data: partnerLangRows } = await supabase
          .from('user_languages')
          .select('id, user_id, language_code, proficiency, is_native, learning_goal')
          .in('user_id', partnerIds);

        if (partnerLangRows && partnerLangRows.length > 0) {
          const langByUser = new Map<string, UserLanguageRow[]>();
          for (const row of partnerLangRows as UserLanguageRow[]) {
            if (!row.user_id) continue;
            const list = langByUser.get(row.user_id) || [];
            list.push(row);
            langByUser.set(row.user_id, list);
          }
          setPartners(
            rawPartners.map((p) => ({
              ...p,
              user_languages: langByUser.get(p.id) || p.user_languages || [],
            }))
          );
        } else {
          setPartners(rawPartners);
        }
      } else {
        setPartners(rawPartners);
      }
    }
    if (requestsRes.data) {
      setRequests(requestsRes.data as unknown as PartnerRequestRow[]);
    }
    if (momentsRes.data) {
      setMoments(momentsRes.data as unknown as MomentRow[]);
    } else {
      // Pre-0004 schema: core moments only (no poll/image/votes columns yet).
      const coreRes = await supabase
        .from('moments')
        .select(
          'id, author_id, language_code, body, visibility, created_at, profiles(display_name, username, country_code), moment_likes(user_id), comments(id, body, is_correction, created_at, profiles(display_name, username))'
        )
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(30);
      if (coreRes.data) setMoments(coreRes.data as unknown as MomentRow[]);
    }
    // Follows + notifications (real data; DB triggers own creation post-0004).
    void supabase
      .from('follows')
      .select('followed_id')
      .eq('follower_id', user.id)
      .then(({ data }) => {
        if (data) setFollowingIds(data.map((r: { followed_id: string }) => r.followed_id));
      });
    void fetchNotifications(user.id).then(setNotifications);
    if (vocabRes.data) {
      setVocabulary(vocabRes.data as VocabRow[]);
    }

    const convIds = (membershipsRes.data || []).map(
      (m: { conversation_id: string }) => m.conversation_id
    );
    if (convIds.length > 0) {
      const [convRowsRes, allMembersRes] = await Promise.all([
        supabase
          .from('conversations')
          .select('id, is_group, title, updated_at')
          .in('id', convIds)
          .order('updated_at', { ascending: false }),
        supabase
          .from('conversation_members')
          .select('conversation_id, user_id, profiles(id, display_name, username, country_code)')
          .in('conversation_id', convIds),
      ]);

      if (convRowsRes.data) {
        const previews: ConversationPreview[] = convRowsRes.data.map(
          (c: { id: string; is_group: boolean; title: string | null; updated_at: string }) => {
            const otherMember = (allMembersRes.data || []).find(
              (m: { conversation_id: string; user_id: string }) =>
                m.conversation_id === c.id && m.user_id !== user.id
            ) as
              | {
                  profiles?: {
                    id: string;
                    display_name: string;
                    username: string;
                    country_code: string | null;
                  } | null;
                }
              | undefined;

            return {
              id: c.id,
              is_group: c.is_group,
              title: c.title,
              updated_at: c.updated_at,
              partner: otherMember?.profiles || null,
            };
          }
        );
        setConversations(previews);
      }
    }

    if (effectiveProfData.is_admin) {
      const { data: repData } = await supabase
        .from('user_reports')
        .select('id, reporter_id, target_user_id, reason, details, status, created_at')
        .order('created_at', { ascending: false })
        .limit(50);
      if (repData) setReports(repData as ReportRow[]);
    }

    setLoading(false);
  }, [notify, router]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  // Open a specific conversation when arriving with ?conv=<id> (e.g. from
  // the Chat button on /profile/[id]).
  useEffect(() => {
    const convId = searchParams?.get('conv');
    if (convId && conversations.some((c) => c.id === convId)) {
      setActiveConvId(convId);
      setActiveTab('talks');
    }
  }, [searchParams, conversations]);

  // Deep links from room/live clients: /dashboard?tab=live lands on Voice & Live.
  useEffect(() => {
    if (searchParams?.get('tab') === 'live') {
      setActiveTab('voicelive');
    }
  }, [searchParams]);

  // Deep links from /profile: ?tab=me&view=edit-profile lands on the editor.
  const initialMeView =
    searchParams?.get('view') === 'edit-profile' ? ('edit-profile' as const) : undefined;
  useEffect(() => {
    if (initialMeView) {
      setActiveTab('me');
      setMeSubTab('profile');
    }
  }, [initialMeView]);

  // Record today's daily check-in (best-effort) so profile streaks stay fresh.
  useEffect(() => {
    if (!supabase || !profile?.id) return;
    const key = `hw_activity_${profile.id}`;
    const today = new Date().toISOString().slice(0, 10);
    try {
      if (window.localStorage.getItem(key) === today) return;
      window.localStorage.setItem(key, today);
    } catch {
      // Ignore storage errors — the insert below is idempotent anyway.
    }
    void supabase
      .from('daily_activity')
      .upsert(
        { user_id: profile.id, activity_date: today },
        { onConflict: 'user_id,activity_date', ignoreDuplicates: true }
      );
  }, [profile?.id]);

  useEffect(() => {
    if (!supabase || !profile?.id || typeof window === 'undefined') return;
    const presenceKey = `hw_last_seen_ping_${profile.id}`;
    const lastPing = Number(window.localStorage.getItem(presenceKey) || '0');
    if (Date.now() - lastPing < 60_000) return;

    window.localStorage.setItem(presenceKey, String(Date.now()));
    void supabase
      .from('profiles')
      .update({ updated_at: new Date().toISOString() })
      .eq('id', profile.id);
  }, [profile?.id]);

  // Live notifications: prepend + toast, browser-notify for message/call.
  useEffect(() => {
    if (!supabase || !profile?.id) return;
    const client = supabase;
    const myId = profile.id;
    const channel = client
      .channel(`notifications:${myId}`)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications', filter: `user_id=eq.${myId}` },
        ({ new: row }) => {
          const n = normalizeNotification(row as unknown as Parameters<typeof normalizeNotification>[0], myId);
          setNotifications((prev) => (prev.some((x) => x.id === n.id) ? prev : [n, ...prev]));
          notify(notificationAlertText(n));
          if (n.type === 'message' || n.type === 'call') showBrowserNotification('Hello World', notificationAlertText(n));
        }
      )
      .subscribe();
    return () => {
      void client.removeChannel(channel);
    };
  }, [profile?.id, notify]);

  const unreadCount = notifications.filter((n) => !n.is_read).length;

  const handleMarkAllRead = useCallback(() => {
    if (!profile?.id) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
    void markAllNotificationsReadDb(profile.id);
  }, [profile?.id]);

  const handleOpenNotification = useCallback(
    (n: NotificationRow) => {
      if (profile?.id) void markNotificationRead(n.id, profile.id);
      setNotifications((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      const ref = n.reference_id;
      switch (String(n.type)) {
        case 'voice_room':
          if (ref) router.push(`/rooms/${ref}`);
          else setActiveTab('voicelive');
          break;
        case 'live_stream':
          if (ref) router.push(`/live/${ref}`);
          else setActiveTab('voicelive');
          break;
        case 'message':
        case 'call':
          setActiveTab('talks');
          break;
        case 'follow':
          if (ref) router.push(`/profile/${ref}`);
          break;
        default:
          setActiveTab('moments');
          if (ref) {
            setTimeout(() => document.getElementById(`moment-${ref}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 350);
          }
      }
    },
    [profile?.id, router]
  );

  const handleToggleFollow = useCallback(
    async (authorId: string, following: boolean) => {
      if (!supabase || !profile?.id || authorId === profile.id) return;
      setFollowingIds((prev) => (following ? prev.filter((id) => id !== authorId) : Array.from(new Set([...prev, authorId]))));
      try {
        if (following) {
          await supabase.from('follows').delete().eq('follower_id', profile.id).eq('followed_id', authorId);
        } else {
          // DB trigger (0004) notifies the followed user — no client insert.
          await supabase.from('follows').insert({ follower_id: profile.id, followed_id: authorId });
        }
      } catch {
        setFollowingIds((prev) => (following ? Array.from(new Set([...prev, authorId])) : prev.filter((id) => id !== authorId)));
      }
    },
    [profile?.id]
  );

  async function handleOpenChatWithUser(partnerId: string) {
    if (!supabase) return;
    try {
      const { data, error } = await supabase.rpc('start_direct_conversation', {
        partner_id: partnerId,
      });
      if (error) throw error;
      if (data) {
        setActiveConvId(data as string);
        setActiveTab('talks');
        await loadWorkspaceData();
      }
    } catch (err) {
      notify(
        err instanceof Error
          ? err.message
          : 'Cannot open chat. Ensure both accounts have verified age cohorts.',
        true
      );
    }
  }

  async function handleLogout() {
    if (supabase) await supabase.auth.signOut();
    // Clear in-client state so no stale profile/session data lingers in this
    // tab, then land on /login. Cookies are removed by signOut above, so the
    // /login page (and middleware) will not bounce the user back in.
    setProfile(null);
    setConversations([]);
    setActiveConvId(null);
    router.replace('/login');
    router.refresh();
  }

  if (!supabase) {
    return (
      <main className="auth-shell">
        <div className="auth-card">
          <Link href="/">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <HelloWorldLogo size={36} />
              <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.08 }}>
                <span style={{ fontWeight: 900, fontSize: 18, letterSpacing: '-0.02em' }}>
                  Hello <span style={{ color: '#FACC15' }}>World</span>
                </span>
              </span>
            </span>
          </Link>
          <h1>Connect Supabase</h1>
          <p className="muted">
            Add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
            <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> to your environment variables.
          </p>
        </div>
      </main>
    );
  }

  if (loading || !profile) {
    return (
      <main className="auth-shell">
        <div className="auth-card" style={{ textAlign: 'center' }}>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <HelloWorldLogo size={44} />
              <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.08, textAlign: 'left' }}>
                <span style={{ fontWeight: 900, fontSize: 18, letterSpacing: '-0.02em' }}>
                  Hello <span style={{ color: '#FACC15' }}>World</span>
                </span>
                <span style={{ fontSize: 10, fontWeight: 700, opacity: 0.8 }}>
                  Learn · Practice · Connect
                </span>
              </span>
            </span>
          </div>
          <h2 style={{ marginTop: 14 }}>Loading Language Talks…</h2>
          {toast && <p className="notice error">{toast.text}</p>}
        </div>
      </main>
    );
  }

  const pendingIncomingCount = requests.filter(
    (r) => r.recipient_id === profile.id && r.status === 'pending'
  ).length;
  const ageGroup = computeAgeGroup(profile.birth_date);
  const country = getCountryInfo(profile.country_code);

  const headerTitleMap: Record<BottomTabKey, string> = {
    talks: 'Language Talks',
    connect: 'Find Partners',
    moments: 'Moments',
    voicelive: 'Voice & Live',
    me: 'Me',
  };

  const isThreadOpen = activeTab === 'talks' && activeConvId !== null;
  const isConnectOpen = activeTab === 'connect';
  const isMeOpen = activeTab === 'me' && meSubTab === 'profile';

  return (
    <div
      className={`app-shell${isThreadOpen ? ' ht-chat-open' : ''}${
        isConnectOpen ? ' ht-connect-open' : ''
      }${isMeOpen ? ' ht-me-open' : ''}${
        isMeOpen && isMeSubView ? ' ht-edit-profile-open' : ''
      }`}
    >
      <header className="ht-topbar">
        <div className="ht-topbar-row">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <button
              className="btn icon-only"
              onClick={() => setActiveTab('me')}
              title="Menu & Settings"
            >
              <Menu size={17} />
            </button>

            <button
              className="ht-vip-pill"
              onClick={() => {
                setActiveTab('me');
                setMeSubTab('profile');
              }}
            >
              <Crown size={12} /> {profile.is_admin ? 'ADMIN' : 'PRO'}
            </button>
            <button
              className="btn icon-only"
              onClick={() => router.push('/learn')}
              title="AI Tutor / Learn"
            >
              <BookOpen size={15} />
            </button>
    </div>

    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <HelloWorldLogo size={28} />
            <h1 className="ht-title">{headerTitleMap[activeTab]}</h1>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              className="btn icon-only"
              onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
              title="Toggle theme"
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
            </button>

            <button
              className="btn icon-only"
              onClick={() => setActiveTab('voicelive')}
              title="Start Voice Room or Live Stream"
            >
              <Plus size={18} />
            </button>
          </div>
        </div>

      </header>

      <div className="app-layout">
        <aside className="desktop-sidebar">
          <div style={{ padding: '4px 8px 10px' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
              <HelloWorldLogo size={32} />
              <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.08 }}>
                <span style={{ fontWeight: 900, fontSize: 16, letterSpacing: '-0.02em' }}>
                  Hello <span style={{ color: '#FACC15' }}>World</span>
                </span>
                <span style={{ fontSize: 10, fontWeight: 700, opacity: 0.8 }}>
                  Learn · Practice · Connect
                </span>
              </span>
            </span>
          </div>

          <button
            className={`nav-tab ${activeTab === 'talks' ? 'active' : ''}`}
            onClick={() => {
              setActiveTab('talks');
              setActiveConvId(null);
            }}
          >
            <span className="nav-tab-left">
              <MessageCircle size={17} /> Hello World
            </span>
            {conversations.length > 0 && (
              <span className="badge-count">{conversations.length}</span>
            )}
          </button>

          <button
            className={`nav-tab ${activeTab === 'connect' ? 'active' : ''}`}
            onClick={() => setActiveTab('connect')}
          >
            <span className="nav-tab-left">
              <Compass size={17} /> Connect
            </span>
            {pendingIncomingCount > 0 && (
              <span className="badge-count">{pendingIncomingCount}</span>
            )}
          </button>

          <button
            className={`nav-tab ${activeTab === 'moments' ? 'active' : ''}`}
            onClick={() => setActiveTab('moments')}
          >
            <span className="nav-tab-left">
              <Orbit size={17} /> Moments
            </span>
          </button>

          <button
            className={`nav-tab ${activeTab === 'voicelive' ? 'active' : ''}`}
            onClick={() => setActiveTab('voicelive')}
          >
            <span className="nav-tab-left">
              <Mic size={17} /> Voice/Live
            </span>
            <span className="badge-live">LIVE</span>
          </button>

          <button
            className={`nav-tab ${activeTab === 'me' ? 'active' : ''}`}
            onClick={() => setActiveTab('me')}
          >
            <span className="nav-tab-left">
              <User size={17} /> Me
            </span>
          </button>

          <div
            style={{
              marginTop: 8,
              padding: 12,
              borderRadius: 12,
              background: 'var(--bg-elevated)',
              fontSize: 12,
              color: 'var(--muted)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <Link
                href={`/profile/${profile.id}`}
                style={{ color: 'var(--text)', textDecoration: 'none', fontWeight: 700 }}
              >
                {profile.display_name}
              </Link>
              <span>{country.flag}</span>
            </div>
            <div style={{ marginBottom: 8 }}>
              {ageGroup === 'adult' ? '18+ Cohort' : '13–17 Cohort'}
            </div>
            <button className="btn sm" style={{ width: '100%' }} onClick={handleLogout}>
              <LogOut size={13} /> Log out
            </button>
          </div>
        </aside>

        <main>
          {toast && (
            <div className={`notice ${toast.isError ? 'error' : 'success'}`}>{toast.text}</div>
          )}

          {activeTab === 'talks' && (
            <div>
              {!activeConvId && (
                <>
                  <div style={{ position: 'relative', marginBottom: 10 }}>
                    <Search
                      size={16}
                      style={{
                        position: 'absolute',
                        left: 14,
                        top: '50%',
                        transform: 'translateY(-50%)',
                        color: 'var(--muted)',
                      }}
                    />
                    <input
                      style={{ paddingLeft: 38, borderRadius: 14 }}
                      placeholder="Search"
                      value={talkSearch}
                      onChange={(e) => setTalkSearch(e.target.value)}
                    />
                  </div>

                  <div className="ht-filter-row">
                    {(['all', 'online', 'unread', 'myturn'] as const).map((f) => (
                      <button
                        key={f}
                        className={`ht-pill ${talkFilter === f ? 'active' : ''}`}
                        onClick={() => setTalkFilter(f)}
                      >
                        {f === 'all'
                          ? 'All'
                          : f === 'online'
                            ? 'Online'
                            : f === 'unread'
                              ? 'Unread'
                              : 'My turn'}
                      </button>
                    ))}
                    <span className="ht-pill">
                      <ShieldCheck size={12} style={{ verticalAlign: 'middle' }} />{' '}
                      {ageGroup === 'adult' ? '18+' : '13–17'}
                    </span>
                  </div>
                </>
              )}

              <MessagesTab
                currentUser={profile}
                conversations={conversations.filter((c) =>
                  !talkSearch.trim()
                    ? true
                    : (c.partner?.display_name || c.title || '')
                        .toLowerCase()
                        .includes(talkSearch.toLowerCase())
                )}
                activeConvId={activeConvId}
                onSelectConv={setActiveConvId}
                onNotify={notify}
                assistantRow={
                  <div className="ht-chat-row" onClick={() => setActiveTab('voicelive')}>
                    <div className="ht-avatar-wrap">
                      <HelloWorldLogo size={38} />
                      <span className="ht-flag-badge">{country.flag}</span>
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 6,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <b style={{ fontSize: 16 }}>Hello World Assistant</b>
                          <span className="tag emerald">
                            <CheckCircle2 size={11} /> Official
                          </span>
                        </div>
                        <span className="muted" style={{ fontSize: 12 }}>
                          Now
                        </span>
                      </div>
                      <div
                        className="muted"
                        style={{
                          fontSize: 14,
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          marginTop: 4,
                        }}
                      >
                        Voice Rooms &amp; Live Streams are ready! Tap to explore
                      </div>
                    </div>
                  </div>
                }
              />
            </div>
          )}

          {activeTab === 'connect' && (
            <DiscoverTab
              currentUser={profile}
              userLanguages={userLanguages}
              partners={partners}
              requests={requests}
              onRefresh={loadWorkspaceData}
              onOpenChatWithUser={handleOpenChatWithUser}
              onNotify={notify}
              onOpenVip={() => {
                setActiveTab('me');
                setMeSubTab('profile');
              }}
            />
          )}

          {activeTab === 'moments' && (
            <FeedTab
              currentUser={profile}
              moments={moments}
              notifications={notifications}
              unreadCount={unreadCount}
              followingIds={followingIds}
              onRefresh={loadWorkspaceData}
              onNotify={notify}
              onMarkAllRead={handleMarkAllRead}
              onOpenNotification={handleOpenNotification}
              onToggleFollow={handleToggleFollow}
            />
          )}

          {activeTab === 'voicelive' && (
            <VoiceLiveTab
              key={voiceLiveSubTab}
              initialMode={voiceLiveSubTab}
              currentUserId={profile.id}
              currentUserName={profile.display_name}
              onNotify={notify}
            />
          )}

          {activeTab === 'me' && (
            <div>
              {meSubTab === 'vocab' && (
                <div style={{ marginBottom: 12 }}>
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => setMeSubTab('profile')}
                  >
                    &lt; Back to Me
                  </button>
                </div>
              )}

              {meSubTab === 'profile' ? (
                <ProfileAndSettingsTab
                  key={initialMeView ?? 'me'}
                  initialView={initialMeView}
                  currentUser={profile}
                  userEmail={userEmail}
                  userLanguages={userLanguages}
                  allInterests={allInterests}
                  selectedInterestIds={selectedInterestIds}
                  settings={settings}
                  reports={reports}
                  momentsCount={moments.filter((m) => m.author_id === profile.id).length}
                  partners={partners}
                  theme={theme}
                  onChangeTheme={setTheme}
                  onSubViewChange={setIsMeSubView}
                  onOpenMoments={() => setActiveTab('moments')}
                  onOpenLearn={() => setMeSubTab('vocab')}
                  onOpenConnect={() => setActiveTab('connect')}
                  onOpenVoiceLive={() => setActiveTab('voicelive')}
                  onOpenTalks={() => setActiveTab('talks')}
                  onLogout={handleLogout}
                  onRefresh={loadWorkspaceData}
                  onNotify={notify}
                />
              ) : (
                <LearnTab
                  currentUser={profile}
                  vocabulary={vocabulary}
                  onRefresh={loadWorkspaceData}
                  onNotify={notify}
                />
              )}
            </div>
          )}
        </main>
      </div>

      <nav className="ht-bottom-bar" aria-label="Main navigation">
        <button
          className={`ht-bottom-btn ${activeTab === 'talks' ? 'active' : ''}`}
          onClick={() => {
            setActiveTab('talks');
            setActiveConvId(null);
          }}
        >
          <MessageCircle size={21} />
          <span>Hello World</span>
          {conversations.length > 0 && <span className="ht-bottom-dot" />}
        </button>

        <button
          className={`ht-bottom-btn ${activeTab === 'connect' ? 'active' : ''}`}
          onClick={() => setActiveTab('connect')}
        >
          <Users size={21} />
          <span>Connect</span>
          {pendingIncomingCount > 0 && <span className="ht-bottom-dot" />}
        </button>

        <button
          className={`ht-bottom-btn ${activeTab === 'moments' ? 'active' : ''}`}
          onClick={() => setActiveTab('moments')}
        >
          <Orbit size={21} />
          <span>Moments</span>
          {unreadCount > 0 && <span className="ht-bottom-dot" />}
        </button>

        <button
          className={`ht-bottom-btn ${activeTab === 'voicelive' ? 'active' : ''}`}
          onClick={() => setActiveTab('voicelive')}
        >
          <Mic size={21} />
          <span>Voice/Live</span>
        </button>

        <button
          className={`ht-bottom-btn ${activeTab === 'me' ? 'active' : ''}`}
          onClick={() => setActiveTab('me')}
        >
          <User size={21} />
          <span>Me</span>
          {profile.is_admin && reports.length > 0 && <span className="ht-bottom-dot" />}
        </button>
      </nav>
    </div>
  );
}
