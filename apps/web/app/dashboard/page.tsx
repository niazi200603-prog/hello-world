'use client';
export const dynamic = 'force-dynamic';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  Compass,
  Globe2,
  LogOut,
  MessageCircle,
  Newspaper,
  Settings,
  ShieldCheck,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { computeAgeGroup, getCountryInfo } from '../../lib/helpers';
import type {
  ConversationPreview,
  InterestRow,
  MomentRow,
  PartnerProfile,
  PartnerRequestRow,
  ProfileRow,
  ReportRow,
  UserLanguageRow,
  UserSettingsRow,
  VocabRow,
} from '../../lib/types';
import DiscoverTab from './components/DiscoverTab';
import MessagesTab from './components/MessagesTab';
import FeedTab from './components/FeedTab';
import LearnTab from './components/LearnTab';
import ProfileAndSettingsTab from './components/ProfileAndSettingsTab';

type TabKey = 'discover' | 'messages' | 'feed' | 'learn' | 'profile';

export default function DashboardPage() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabKey>('discover');
  const [loading, setLoading] = useState(true);
  const [email, setEmail] = useState('');
  const [toast, setToast] = useState<{ text: string; isError: boolean } | null>(null);

  // Core user state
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

  // Social & learning state
  const [partners, setPartners] = useState<PartnerProfile[]>([]);
  const [requests, setRequests] = useState<PartnerRequestRow[]>([]);
  const [conversations, setConversations] = useState<ConversationPreview[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [moments, setMoments] = useState<MomentRow[]>([]);
  const [vocabulary, setVocabulary] = useState<VocabRow[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);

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

    setEmail(user.email || '');

    // 1. Profile
    const { data: profData, error: profErr } = await supabase
      .from('profiles')
      .select(
        'id, username, display_name, bio, country_code, birth_date, visibility, membership, is_admin'
      )
      .eq('id', user.id)
      .single();

    if (profErr || !profData) {
      notify(
        'Profile could not be loaded. Make sure you ran supabase/migrations/0001_initial_schema.sql in your Supabase SQL Editor.',
        true
      );
      setLoading(false);
      return;
    }

    setProfile(profData as ProfileRow);

    // 2. Parallel queries for all dashboard sections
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
          'id, username, display_name, bio, country_code, birth_date, membership, user_languages(language_code, proficiency, is_native), user_interests(interest_id, interests(name))'
        )
        .neq('id', user.id)
        .eq('visibility', 'public')
        .limit(50),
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
          'id, author_id, language_code, body, visibility, created_at, profiles(display_name, username, country_code), moment_likes(user_id), comments(id, body, is_correction, created_at, profiles(display_name, username))'
        )
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(40),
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
      setSettings(settingsRes.data as UserSettingsRow);
    }
    if (partnersRes.data) {
      setPartners(partnersRes.data as unknown as PartnerProfile[]);
    }
    if (requestsRes.data) {
      setRequests(requestsRes.data as unknown as PartnerRequestRow[]);
    }
    if (momentsRes.data) {
      setMoments(momentsRes.data as unknown as MomentRow[]);
    }
    if (vocabRes.data) {
      setVocabulary(vocabRes.data as VocabRow[]);
    }

    // 3. Conversations & partner metadata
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
        if (!activeConvId && previews.length > 0) {
          setActiveConvId(previews[0].id);
        }
      }
    }

    // 4. Admin reports if admin
    if (profData.is_admin) {
      const { data: repData } = await supabase
        .from('user_reports')
        .select('id, reporter_id, target_user_id, reason, details, status, created_at')
        .order('created_at', { ascending: false })
        .limit(50);
      if (repData) setReports(repData as ReportRow[]);
    }

    setLoading(false);
  }, [activeConvId, notify, router]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  async function handleOpenChatWithUser(partnerId: string) {
    if (!supabase) return;
    try {
      const { data, error } = await supabase.rpc('start_direct_conversation', {
        partner_id: partnerId,
      });
      if (error) throw error;
      if (data) {
        setActiveConvId(data as string);
        setActiveTab('messages');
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
    router.push('/');
    router.refresh();
  }

  if (!supabase) {
    return (
      <main className="auth-shell">
        <div className="auth-card">
          <Link className="brand auth-brand" href="/">
            <span className="logo">
              <Globe2 size={20} />
            </span>
            HELLO WORLD
          </Link>
          <h1>Connect Supabase</h1>
          <p className="muted">
            Your web app is running! To activate authentication, partner discovery, chat, and the
            learning feed, add <code>NEXT_PUBLIC_SUPABASE_URL</code> and{' '}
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
          <span className="eyebrow">HELLO WORLD</span>
          <h2 style={{ marginTop: 14 }}>Loading your learning space…</h2>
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

  return (
    <div className="app-shell">
      {/* Top Bar */}
      <header className="topbar">
        <Link className="brand" href="/">
          <span className="logo">
            <Globe2 size={20} />
          </span>
          HELLO WORLD
        </Link>

        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span className="tag emerald" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <ShieldCheck size={13} />
            {ageGroup === 'adult'
              ? 'Adult Cohort (18+)'
              : ageGroup === 'minor'
                ? 'Teen Cohort (13–17)'
                : 'Age Unverified'}
          </span>
          <span className="muted" style={{ fontSize: 13 }}>
            {country.flag} @{profile.username}
          </span>
          <button className="btn sm" onClick={handleLogout}>
            <LogOut size={14} /> Log out
          </button>
        </div>
      </header>

      {/* Toast Notification */}
      {toast && (
        <div style={{ width: 'min(1240px, 95vw)', margin: '14px auto 0' }}>
          <div className={`notice ${toast.isError ? 'error' : 'success'}`} style={{ margin: 0 }}>
            {toast.text}
          </div>
        </div>
      )}

      {/* Workspace Grid */}
      <div className="app-layout">
        <aside className="sidebar">
          <button
            className={`nav-tab ${activeTab === 'discover' ? 'active' : ''}`}
            onClick={() => setActiveTab('discover')}
          >
            <span className="nav-tab-left">
              <Compass size={17} /> Find Partners
            </span>
            {pendingIncomingCount > 0 && (
              <span className="badge-count">{pendingIncomingCount}</span>
            )}
          </button>

          <button
            className={`nav-tab ${activeTab === 'messages' ? 'active' : ''}`}
            onClick={() => setActiveTab('messages')}
          >
            <span className="nav-tab-left">
              <MessageCircle size={17} /> Messages
            </span>
            {conversations.length > 0 && (
              <span className="badge-count">{conversations.length}</span>
            )}
          </button>

          <button
            className={`nav-tab ${activeTab === 'feed' ? 'active' : ''}`}
            onClick={() => setActiveTab('feed')}
          >
            <span className="nav-tab-left">
              <Newspaper size={17} /> Moments Feed
            </span>
          </button>

          <button
            className={`nav-tab ${activeTab === 'learn' ? 'active' : ''}`}
            onClick={() => setActiveTab('learn')}
          >
            <span className="nav-tab-left">
              <BookOpen size={17} /> Vocabulary
            </span>
            {vocabulary.length > 0 && <span className="badge-count">{vocabulary.length}</span>}
          </button>

          <button
            className={`nav-tab ${activeTab === 'profile' ? 'active' : ''}`}
            onClick={() => setActiveTab('profile')}
          >
            <span className="nav-tab-left">
              <Settings size={17} /> Profile &amp; Safety
            </span>
          </button>

          <div
            style={{
              marginTop: 10,
              padding: 12,
              borderRadius: 12,
              background: 'rgba(255,255,255,0.03)',
              fontSize: 12,
              color: 'var(--muted)',
            }}
          >
            <b style={{ color: '#e6e3f3', display: 'block', marginBottom: 4 }}>
              {profile.display_name}
            </b>
            {email}
          </div>
        </aside>

        <main>
          {activeTab === 'discover' && (
            <DiscoverTab
              currentUser={profile}
              partners={partners}
              requests={requests}
              onRefresh={loadWorkspaceData}
              onOpenChatWithUser={handleOpenChatWithUser}
              onNotify={notify}
            />
          )}

          {activeTab === 'messages' && (
            <MessagesTab
              currentUser={profile}
              conversations={conversations}
              activeConvId={activeConvId}
              onSelectConv={setActiveConvId}
              onNotify={notify}
            />
          )}

          {activeTab === 'feed' && (
            <FeedTab
              currentUser={profile}
              moments={moments}
              onRefresh={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {activeTab === 'learn' && (
            <LearnTab
              currentUser={profile}
              vocabulary={vocabulary}
              onRefresh={loadWorkspaceData}
              onNotify={notify}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileAndSettingsTab
              currentUser={profile}
              userLanguages={userLanguages}
              allInterests={allInterests}
              selectedInterestIds={selectedInterestIds}
              settings={settings}
              reports={reports}
              onRefresh={loadWorkspaceData}
              onNotify={notify}
            />
          )}
        </main>
      </div>
    </div>
  );
}
