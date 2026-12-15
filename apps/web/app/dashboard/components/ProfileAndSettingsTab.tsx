'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeftRight,
  Bell,
  BookOpen,
  Briefcase,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Coins,
  Copy,
  Crown,
  Database,
  Download,
  Droplets,
  Flame,
  Gift,
  Globe,
  GraduationCap,
  Heart,
  HelpCircle,
  Home,
  Info,
  Languages,
  LocateFixed,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  MessageSquare,
  Moon,
  Orbit,
  Plane,
  Plus,
  Settings,
  Share2,
  Shield,
  ShoppingBag,
  Sparkles,
  Star,
  Store,
  Trash2,
  User,
  Users,
  X,
} from 'lucide-react';
import {
  PROFICIENCY_LABELS,
  SUPPORTED_COUNTRIES,
  SUPPORTED_LANGUAGES,
  type Proficiency,
} from '@helloworld/shared';
import { supabase } from '../../../lib/supabase';
import { getCountryInfo, getLanguageInfo } from '../../../lib/helpers';
import { uploadMediaToExternalStorage } from '../../../lib/mediaUpload';
import type {
  InterestRow,
  PartnerProfile,
  ProfileRow,
  ReportRow,
  UserLanguageRow,
  UserSettingsRow,
} from '../../../lib/types';

type MeView =
  | 'me'
  | 'edit-profile'
  | 'preview-profile'
  | 'vip'
  | 'wallet'
  | 'visitors'
  | 'settings-main'
  | 'account'
  | 'notifications'
  | 'privacy'
  | 'chat'
  | 'learning'
  | 'language'
  | 'darkmode'
  | 'rate'
  | 'about'
  | 'help'
  | 'storage';

const MBTI_TYPES = [
  'INTJ',
  'INTP',
  'ENTJ',
  'ENTP',
  'INFJ',
  'INFP',
  'ENFJ',
  'ENFP',
  'ISTJ',
  'ISFJ',
  'ESTJ',
  'ESFJ',
  'ISTP',
  'ISFP',
  'ESTP',
  'ESFP',
];

const BLOOD_TYPES = ['A', 'B', 'AB', 'O', 'Rh'];
const HOBBY_TAGS = ['Hiking', 'Coding', 'AI', 'Reading', 'Travel', 'Music', 'Coffee', 'Photography'];
const APP_LANGUAGES = [
  { code: 'en', label: 'English' },
  { code: 'zh', label: '中文 (简体)' },
  { code: 'ur', label: 'اردو' },
  { code: 'ps', label: 'پښتو' },
  { code: 'ar', label: 'العربية' },
  { code: 'es', label: 'Español' },
];

const PROFICIENCY_DOTS: Record<string, number> = {
  beginner: 1,
  elementary: 2,
  intermediate: 3,
  upper_intermediate: 4,
  advanced: 5,
  native: 5,
};

function getLocalDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getYesterdayDateKey(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return getLocalDateKey(d);
}

function drawQrCanvas(canvas: HTMLCanvasElement, value: string) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const modules = 25;
  const scale = 7;
  const quiet = 2;
  const size = (modules + quiet * 2) * scale;
  canvas.width = size;
  canvas.height = size;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, size, size);

  const isFinder = (r: number, c: number) => {
    const inTopLeft = r < 7 && c < 7;
    const inTopRight = r < 7 && c >= modules - 7;
    const inBottomLeft = r >= modules - 7 && c < 7;
    return inTopLeft || inTopRight || inBottomLeft;
  };

  const drawFinder = (startR: number, startC: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        ctx.fillStyle = isBorder || isInner ? '#111827' : '#ffffff';
        ctx.fillRect((startC + c + quiet) * scale, (startR + r + quiet) * scale, scale, scale);
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, modules - 7);
  drawFinder(modules - 7, 0);

  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  ctx.fillStyle = '#111827';
  for (let r = 0; r < modules; r++) {
    for (let c = 0; c < modules; c++) {
      if (isFinder(r, c)) continue;
      if (r === 6 || c === 6) {
        if ((r + c) % 2 === 0) {
          ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
        }
        continue;
      }
      const bitSeed = Math.imul(hash ^ (r * 31 + c * 17), 2654435761) >>> 0;
      if ((bitSeed & 1) === 1) {
        ctx.fillRect((c + quiet) * scale, (r + quiet) * scale, scale, scale);
      }
    }
  }
}

function getZodiacSign(dateStr?: string | null): string {
  if (!dateStr) return 'Not set';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'Not set';
  const day = d.getUTCDate();
  const month = d.getUTCMonth() + 1;
  if ((month === 3 && day >= 21) || (month === 4 && day <= 19)) return 'Aries ♈';
  if ((month === 4 && day >= 20) || (month === 5 && day <= 20)) return 'Taurus ♉';
  if ((month === 5 && day >= 21) || (month === 6 && day <= 20)) return 'Gemini ♊';
  if ((month === 6 && day >= 21) || (month === 7 && day <= 22)) return 'Cancer ♋';
  if ((month === 7 && day >= 23) || (month === 8 && day <= 22)) return 'Leo ♌';
  if ((month === 8 && day >= 23) || (month === 9 && day <= 22)) return 'Virgo ♍';
  if ((month === 9 && day >= 23) || (month === 10 && day <= 22)) return 'Libra ♎';
  if ((month === 10 && day >= 23) || (month === 11 && day <= 21)) return 'Scorpio ♏';
  if ((month === 11 && day >= 22) || (month === 12 && day <= 21)) return 'Sagittarius ♐';
  if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return 'Capricorn ♑';
  if ((month === 1 && day >= 20) || (month === 2 && day <= 18)) return 'Aquarius ♒';
  return 'Pisces ♓';
}

function compressAvatarToJpeg(file: File): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const maxSize = 400;
        const scale = Math.max(img.width, img.height) > maxSize ? maxSize / Math.max(img.width, img.height) : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
        canvas.toBlob(
          (blob) => (blob ? resolve({ blob, dataUrl }) : reject(new Error('Compression failed'))),
          'image/jpeg',
          0.8
        );
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Invalid image file'));
    };
    img.src = objectUrl;
  });
}

interface ExtendedProfileState {
  avatarUrl: string;
  hobbies: string;
  placesToGo: string;
  mbti: string;
  bloodType: string;
  hometown: string;
  occupation: string;
  school: string;
  locationLabel: string;
  gender: string;
  coins: number;
  streak: number;
  lastVisitDate: string;
  claimedStreakMilestones: number[];
  checkedInToday: boolean;
  // Privacy switches
  showCountry: boolean;
  showCity: boolean;
  updateLocation: boolean;
  showAge: boolean;
  showZodiac: boolean;
  showLikeCount: boolean;
  showGiftingLevel: boolean;
  birthdayNotification: boolean;
  personalizedAds: boolean;
  // Chat settings
  textSize: 'small' | 'standard' | 'large';
  autoSaveMedia: boolean;
  blockUnknownChat: boolean;
  // Notifications
  notifMessages: boolean;
  notifCorrections: boolean;
  notifVoiceRooms: boolean;
  notifMoments: boolean;
  // Learning
  autoTranslate: boolean;
  showRomanization: boolean;
  studyGoalMins: 10 | 20 | 30;
  // App language & Theme
  appLanguage: string;
  themeMode: 'dark' | 'light' | 'system';
  passkeyEnabled: boolean;
}

const DEFAULT_EXT: ExtendedProfileState = {
  avatarUrl: '',
  hobbies: '',
  placesToGo: '',
  mbti: '',
  bloodType: '',
  hometown: '',
  occupation: '',
  school: '',
  locationLabel: '',
  gender: '',
  coins: 0,
  streak: 1,
  lastVisitDate: '',
  claimedStreakMilestones: [],
  checkedInToday: false,
  showCountry: true,
  showCity: true,
  updateLocation: false,
  showAge: true,
  showZodiac: true,
  showLikeCount: true,
  showGiftingLevel: true,
  birthdayNotification: true,
  personalizedAds: false,
  textSize: 'standard',
  autoSaveMedia: true,
  blockUnknownChat: false,
  notifMessages: true,
  notifCorrections: true,
  notifVoiceRooms: true,
  notifMoments: true,
  autoTranslate: false,
  showRomanization: true,
  studyGoalMins: 20,
  appLanguage: 'en',
  themeMode: 'dark',
  passkeyEnabled: false,
};

function ToggleSwitch({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={`ht-switch ${checked ? 'on' : ''}`}
      onClick={onChange}
    >
      <span className="ht-switch-knob" />
    </button>
  );
}

function SubViewHeader({
  title,
  onBack,
  rightSlot,
}: {
  title: string;
  onBack: () => void;
  rightSlot?: React.ReactNode;
}) {
  return (
    <header className="ht-subview-header">
      <button
        type="button"
        className="ht-header-icon-btn"
        onClick={onBack}
        aria-label="Back"
      >
        <ChevronLeft size={22} />
      </button>
      <h2 className="ht-subview-title">{title}</h2>
      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>{rightSlot}</div>
    </header>
  );
}

interface Props {
  currentUser: ProfileRow;
  userEmail?: string;
  userLanguages: UserLanguageRow[];
  allInterests: InterestRow[];
  selectedInterestIds: string[];
  settings: UserSettingsRow;
  reports: ReportRow[];
  momentsCount?: number;
  partners?: PartnerProfile[];
  theme?: 'dark' | 'light';
  onChangeTheme?: (next: 'dark' | 'light') => void;
  onSubViewChange?: (isSubView: boolean) => void;
  onOpenMoments?: () => void;
  onOpenLearn?: () => void;
  onOpenConnect?: () => void;
  onOpenVoiceLive?: () => void;
  onOpenTalks?: () => void;
  onLogout?: () => Promise<void>;
  onRefresh: () => Promise<void>;
  onNotify: (msg: string, isError?: boolean) => void;
  /** Deep-link target, e.g. /dashboard?tab=me&view=edit-profile from /profile. */
  initialView?: MeView;
}

export default function ProfileAndSettingsTab({
  currentUser,
  userEmail = '',
  userLanguages,
  allInterests,
  selectedInterestIds,
  settings,
  reports,
  momentsCount = 0,
  partners = [],
  theme = 'dark',
  onChangeTheme,
  onSubViewChange,
  onOpenMoments,
  onOpenLearn,
  onOpenConnect,
  onOpenVoiceLive,
  onOpenTalks,
  onLogout,
  onRefresh,
  onNotify,
  initialView,
}: Props) {
  const [view, setView] = useState<MeView>(initialView ?? 'me');
  const [displayName, setDisplayName] = useState(currentUser.display_name);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio || '');
  const [countryCode, setCountryCode] = useState(currentUser.country_code || 'PK');
  const [birthDate, setBirthDate] = useState(currentUser.birth_date || '');
  const [visibility, setVisibility] = useState<'public' | 'private'>(currentUser.visibility);
  const [onlineVisible, setOnlineVisible] = useState(settings.online_status_visible);

  const [ext, setExt] = useState<ExtendedProfileState>(() => ({
    ...DEFAULT_EXT,
    avatarUrl:
      currentUser.avatar_url || currentUser.photo_url || currentUser.profile_photo_url || '',
    gender: currentUser.gender || '',
    hometown: currentUser.city || '',
    showAge: currentUser.show_age !== false,
  }));
  const [editingField, setEditingField] = useState<string | null>(null);
  const [showLangModal, setShowLangModal] = useState<'native' | 'learning' | null>(null);
  const [newLangCode, setNewLangCode] = useState('zh');
  const [newLangProficiency, setNewLangProficiency] = useState<Proficiency>('beginner');
  const [saving, setSaving] = useState(false);

  // Sub-page interactive states
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingFeedback, setRatingFeedback] = useState('');
  const [helpSearch, setHelpSearch] = useState('');
  const [openFaqIdx, setOpenFaqIdx] = useState<number | null>(0);
  const [supportMsg, setSupportMsg] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [storageKb, setStorageKb] = useState(0);
  const [showShareModal, setShowShareModal] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [showStreakModal, setShowStreakModal] = useState(false);
  const [streakGiftCelebration, setStreakGiftCelebration] = useState(false);

  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const qrCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const storageKey = `hw_profile_ext_${currentUser.id}`;

  useEffect(() => {
    onSubViewChange?.(view !== 'me');
  }, [view, onSubViewChange]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem(storageKey);
      const parsed = saved ? (JSON.parse(saved) as Partial<ExtendedProfileState>) : {};
      const merged: ExtendedProfileState = { ...DEFAULT_EXT, ...parsed };

      const today = getLocalDateKey();
      const yesterday = getYesterdayDateKey();
      if (!merged.lastVisitDate) {
        merged.streak = Math.max(1, merged.streak || 1);
        merged.lastVisitDate = today;
      } else if (merged.lastVisitDate === yesterday) {
        merged.streak = (merged.streak || 1) + 1;
        merged.lastVisitDate = today;
        merged.checkedInToday = false;
      } else if (merged.lastVisitDate !== today) {
        merged.streak = 1;
        merged.lastVisitDate = today;
        merged.checkedInToday = false;
      }

      // Database values win for the syncable fields (localStorage keeps
      // working as the legacy fallback for anything not yet in Supabase).
      if (currentUser.avatar_url || currentUser.photo_url || currentUser.profile_photo_url) {
        merged.avatarUrl =
          currentUser.avatar_url || currentUser.photo_url || currentUser.profile_photo_url || '';
      }
      if (currentUser.gender) merged.gender = currentUser.gender;
      if (currentUser.city) merged.hometown = currentUser.city;
      if (currentUser.show_age !== undefined && currentUser.show_age !== null) {
        merged.showAge = currentUser.show_age !== false;
      }

      window.localStorage.setItem(storageKey, JSON.stringify(merged));
      setExt(merged);
    } catch {
      // Ignore parse errors
    }
  }, [storageKey]);

  const shareProfileUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?partner=${encodeURIComponent(username || currentUser.id)}`
      : '';

  useEffect(() => {
    if (!showShareModal || !qrCanvasRef.current || !shareProfileUrl) return;
    drawQrCanvas(qrCanvasRef.current, shareProfileUrl);
  }, [showShareModal, shareProfileUrl]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      const sizePx =
        ext.textSize === 'small' ? '13px' : ext.textSize === 'large' ? '17px' : '15px';
      document.documentElement.style.setProperty('--chat-font-size', sizePx);
    }
  }, [ext.textSize]);

  useEffect(() => {
    if (view !== 'storage' || typeof window === 'undefined') return;
    let totalBytes = 0;
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i) || '';
      const v = window.localStorage.getItem(k) || '';
      totalBytes += (k.length + v.length) * 2;
    }
    setStorageKb(Math.max(1, Math.round(totalBytes / 1024)));
  }, [view]);

  function updateExt(patch: Partial<ExtendedProfileState>) {
    setExt((prev) => {
      const next = { ...prev, ...patch };
      if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(storageKey, JSON.stringify(next));
        } catch {
          // Ignore quota errors
        }
      }
      return next;
    });
  }

  /**
   * Persist HelloTalk-style profile fields to Supabase with schema fallbacks:
   * newest columns first (birthday/show_age, migration 0003), then the 0002
   * extended columns, then the 0001 core columns. Returns true when a write
   * succeeded so callers can refresh; failures are silent because every field
   * also lives in localStorage (see updateExt).
   */
  async function persistProfileFields(fields: Record<string, unknown>): Promise<boolean> {
    if (!supabase || Object.keys(fields).length === 0) return false;
    const NEWEST_ONLY = ['birthday', 'show_age', 'show_city', 'show_country'];
    const CORE_ONLY = ['display_name', 'username', 'bio', 'country_code', 'birth_date', 'visibility'];
    const entries = Object.entries(fields);
    const withoutNewest = Object.fromEntries(entries.filter(([k]) => !NEWEST_ONLY.includes(k)));
    const coreOnly = Object.fromEntries(entries.filter(([k]) => CORE_ONLY.includes(k)));
    const columnSets: Record<string, unknown>[] = [
      { ...fields, updated_at: new Date().toISOString() },
      { ...withoutNewest, updated_at: new Date().toISOString() },
      { ...coreOnly, updated_at: new Date().toISOString() },
    ];
    for (const payload of columnSets) {
      const hasDataColumn = Object.keys(payload).some((k) => k !== 'updated_at');
      if (!hasDataColumn) continue;
      try {
        const { error } = await supabase.from('profiles').update(payload).eq('id', currentUser.id);
        if (!error) return true;
      } catch {
        // Try the next older column set.
      }
    }
    return false;
  }

  async function handleTogglePrivacy(
    key: 'showAge' | 'showCity' | 'showCountry',
    value: boolean
  ) {
    updateExt({ [key]: value } as Partial<ExtendedProfileState>);
    if (!supabase) return;
    const columnMap: Record<string, Record<string, unknown>> = {
      showAge: { show_age: value },
      showCity: { show_city: value },
      showCountry: { show_country: value },
    };
    await persistProfileFields(columnMap[key]);
    await onRefresh();
  }

  async function saveCoreProfile(overrides?: Partial<{
    display_name: string;
    username: string;
    bio: string;
    country_code: string | null;
    birth_date: string | null;
    visibility: 'public' | 'private';
  }>) {
    if (!supabase) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          display_name: (overrides?.display_name ?? displayName).trim() || currentUser.display_name,
          username: (overrides?.username ?? username).trim() || currentUser.username,
          bio: (overrides?.bio ?? bio).trim(),
          country_code: (overrides?.country_code ?? countryCode) || null,
          birth_date: (overrides?.birth_date ?? birthDate) || null,
          visibility: overrides?.visibility ?? visibility,
          updated_at: new Date().toISOString(),
        })
        .eq('id', currentUser.id);
      if (error) throw error;
      onNotify('Profile saved!');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save profile.', true);
    } finally {
      setSaving(false);
    }
  }

  async function handleAvatarUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const finalUrl = await uploadMediaToExternalStorage(file, 'helloworld/avatars');
      updateExt({ avatarUrl: finalUrl });
      await persistProfileFields({ avatar_url: finalUrl, photo_url: finalUrl });
      await onRefresh();
      onNotify('Avatar photo updated!');
    } catch {
      onNotify('Could not process avatar image.', true);
    }
  }

  function handleRefreshGps() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onNotify('Geolocation is not supported in this browser.', true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const label = `${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)}`;
        updateExt({ locationLabel: label });
        await persistProfileFields({ city: label });
        await onRefresh();
        onNotify('Location updated via GPS!');
      },
      () => onNotify('Location permission denied.', true),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function handleOpenShareModal() {
    setLinkCopied(false);
    setShowShareModal(true);
  }

  async function handleCopyShareLink() {
    try {
      await navigator.clipboard.writeText(shareProfileUrl);
      setLinkCopied(true);
      onNotify('Link Copied!');
      setTimeout(() => setLinkCopied(false), 2500);
    } catch {
      onNotify(`Share link: ${shareProfileUrl}`);
    }
  }

  function handleDownloadQr() {
    const canvas = qrCanvasRef.current;
    if (!canvas) return;
    const dataUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = dataUrl;
    a.download = 'hello-world-qr.png';
    a.click();
    onNotify('QR code downloaded as hello-world-qr.png!');
  }

  async function handleCopyHandle() {
    try {
      await navigator.clipboard.writeText(`@${username}`);
      onNotify(`Copied @${username} to clipboard!`);
    } catch {
      onNotify(`@${username}`);
    }
  }

  async function handleAddLanguage(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !showLangModal) return;
    const isNative = showLangModal === 'native';
    try {
      const { error } = await supabase.from('user_languages').upsert(
        {
          user_id: currentUser.id,
          language_code: newLangCode,
          proficiency: isNative ? 'native' : newLangProficiency,
          is_native: isNative,
        },
        { onConflict: 'user_id,language_code' }
      );
      if (error) throw error;
      setShowLangModal(null);
      onNotify('Language updated!');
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

  async function handleChatBackup() {
    if (!supabase) return;
    try {
      const { data } = await supabase
        .from('messages')
        .select('id, conversation_id, body, created_at')
        .eq('sender_id', currentUser.id)
        .order('created_at', { ascending: false })
        .limit(200);
      const blob = new Blob([JSON.stringify(data || [], null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `helloworld-chat-backup-${username}.json`;
      a.click();
      URL.revokeObjectURL(url);
      onNotify('Chat backup downloaded!');
    } catch {
      onNotify('Failed to export chat backup.', true);
    }
  }

  async function handlePasswordReset() {
    if (!supabase || !userEmail) {
      onNotify('No email associated with this account.', true);
      return;
    }
    if (newPassword.trim().length >= 6) {
      const { error } = await supabase.auth.updateUser({ password: newPassword.trim() });
      if (error) {
        onNotify(error.message, true);
      } else {
        setNewPassword('');
        onNotify('Password updated successfully!');
      }
      return;
    }
    const { error } = await supabase.auth.resetPasswordForEmail(userEmail);
    if (error) onNotify(error.message, true);
    else onNotify(`Password reset link sent to ${userEmail}.`);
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

  const country = getCountryInfo(countryCode);
  const nativeLangs = userLanguages.filter((l) => l.is_native);
  const learningLangs = userLanguages.filter((l) => !l.is_native);
  const zodiacSign = getZodiacSign(birthDate);

  // ===== SUB-VIEW: VIP =====
  if (view === 'vip') {
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Hello World VIP" onBack={() => setView('me')} />
        <div className="ht-subview-body">
          <div className="ht-vip-benefits-card" style={{ margin: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Crown size={20} color="#6d28d9" />
              <b style={{ fontSize: 16 }}>Unlock All VIP Privileges</b>
            </div>
            <div className="ht-vip-table-row">
              <span>Unlimited Translations</span>
              <span style={{ textAlign: 'center', color: '#6b7280' }}>5/day</span>
              <span style={{ textAlign: 'center', color: '#6d28d9', fontWeight: 800 }}>Unlimited</span>
            </div>
            <div className="ht-vip-table-row">
              <span>Unlock Visitors Page</span>
              <span style={{ textAlign: 'center', color: '#9ca3af' }}>✕</span>
              <span style={{ textAlign: 'center', color: '#6d28d9', fontWeight: 800 }}>✓</span>
            </div>
            <div className="ht-vip-table-row">
              <span>Search Nearby Users</span>
              <span style={{ textAlign: 'center', color: '#9ca3af' }}>✕</span>
              <span style={{ textAlign: 'center', color: '#6d28d9', fontWeight: 800 }}>✓</span>
            </div>
            <div className="ht-vip-table-row">
              <span>Learn / Teach More Languages</span>
              <span style={{ textAlign: 'center', color: '#9ca3af' }}>1</span>
              <span style={{ textAlign: 'center', color: '#6d28d9', fontWeight: 800 }}>Unlimited</span>
            </div>
            <button
              type="button"
              className="ht-vip-cta-btn"
              onClick={() => onNotify('VIP 48% OFF plan selected — billing integration coming soon!')}
            >
              Upgrade to VIP (48% OFF)
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: WALLET =====
  if (view === 'wallet') {
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="HW Wallet & Store" onBack={() => setView('me')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card" style={{ padding: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <div style={{ fontSize: 12, color: '#8e8e98' }}>Current Balance</div>
                <div style={{ fontSize: 26, fontWeight: 900, color: '#fde047' }}>
                  HW {ext.coins}
                </div>
              </div>
              <Coins size={32} color="#fde047" />
            </div>
            <button
              type="button"
              className="ht-vip-cta-btn"
              disabled={ext.checkedInToday}
              onClick={() => {
                updateExt({
                  coins: ext.coins + 20,
                  streak: ext.streak + 1,
                  checkedInToday: true,
                });
                onNotify('Daily check-in claimed! +20 HW Coins');
              }}
            >
              {ext.checkedInToday ? 'Checked In Today ✓' : 'Claim Daily Check-In (+20 HW)'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: VISITORS =====
  if (view === 'visitors') {
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Interested & Visitors" onBack={() => setView('me')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card">
            {partners.length === 0 ? (
              <div style={{ padding: 20, textAlign: 'center', color: '#8e8e98', fontSize: 13 }}>
                No recent visitors yet.
              </div>
            ) : (
              partners.slice(0, 12).map((p) => (
                <div key={p.id} className="ht-edit-row">
                  <div className="ht-edit-row-left">
                    <Link href={`/profile/${p.id}`} aria-label={`View ${p.display_name}'s profile`}>
                      <div className="ht-mini-avatar" style={{ width: 36, height: 36, marginLeft: 0 }}>
                        {p.display_name.slice(0, 1).toUpperCase()}
                      </div>
                    </Link>
                    <div>
                      <div style={{ fontSize: 14, fontWeight: 700 }}>
                        <Link href={`/profile/${p.id}`} style={{ color: 'inherit', textDecoration: 'none' }}>
                          {p.display_name}
                        </Link>
                      </div>
                      <div style={{ fontSize: 12, color: '#8e8e98' }}>
                        @{p.username} · {getCountryInfo(p.country_code).flag}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn sm primary"
                    onClick={() => {
                      setView('me');
                      onOpenConnect?.();
                    }}
                  >
                    View
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: PREVIEW PROFILE =====
  if (view === 'preview-profile') {
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Profile Preview" onBack={() => setView('edit-profile')} />
        <div className="ht-subview-body">
          <div className="ht-partner-row" style={{ borderRadius: 16, border: '1px solid rgba(255,255,255,0.08)' }}>
            <div className="ht-partner-left">
              <div className="ht-partner-avatar-wrap">
                <div className="ht-partner-avatar">
                  {ext.avatarUrl ? (
                    <img
                      src={ext.avatarUrl}
                      alt={displayName}
                      style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }}
                    />
                  ) : (
                    displayName.slice(0, 1).toUpperCase()
                  )}
                </div>
                <span className="ht-partner-flag">{country.flag}</span>
              </div>
              <span className="ht-active-now">
                <span className="ht-active-dot" />
                Active now
              </span>
            </div>
            <div className="ht-partner-center">
              <div className="ht-partner-name-row">
                <span className="ht-partner-name">{displayName}</span>
                {currentUser.membership === 'vip' && <span className="ht-vip-mini">VIP</span>}
              </div>
              {(nativeLangs[0] || learningLangs[0]) && (
                <div className="ht-lang-exchange">
                  {nativeLangs[0] && (
                    <div className="ht-lang-code-col">
                      <span className="ht-lang-code-text">{nativeLangs[0].language_code.toUpperCase()}</span>
                      <span className="ht-lang-native-bar" />
                    </div>
                  )}
                  {nativeLangs[0] && learningLangs[0] && <ArrowLeftRight size={12} color="#8e8e98" />}
                  {learningLangs[0] && (
                    <div className="ht-lang-code-col">
                      <span className="ht-lang-code-text">{learningLangs[0].language_code.toUpperCase()}</span>
                      <span className="ht-lang-dots">
                        {[1, 2, 3, 4, 5].map((i) => (
                          <span
                            key={i}
                            className={`ht-lang-dot ${i <= (PROFICIENCY_DOTS[learningLangs[0].proficiency] || 2) ? 'filled' : ''}`}
                          />
                        ))}
                      </span>
                    </div>
                  )}
                </div>
              )}
              <p className="ht-partner-bio">{bio || 'Excited to practise languages!'}</p>
              <div className="ht-status-pills">
                <span className="ht-status-pill">Free to Chat</span>
                {ext.mbti && <span className="ht-status-pill">{ext.mbti}</span>}
                {zodiacSign !== 'Not set' && <span className="ht-status-pill">{zodiacSign}</span>}
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: EDIT PROFILE =====
  if (view === 'edit-profile') {
    return (
      <div className="ht-edit-shell">
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleAvatarUpload}
        />

        <div className="ht-edit-map-banner">
          <div className="ht-edit-map-grid" />
          <button
            type="button"
            className="ht-edit-back-btn"
            onClick={() => setView('me')}
            aria-label="Back to Me"
          >
            <ChevronLeft size={22} />
          </button>

          <div className="ht-edit-pin-center">
            <MapPin size={26} color="#ef4444" fill="#ef4444" />
            <span className="ht-edit-pin-label">
              {ext.locationLabel || `${country.flag} ${country.name}`}
            </span>
          </div>

          <button
            type="button"
            className="ht-edit-banner-plus"
            onClick={handleRefreshGps}
            title="Update GPS location"
          >
            <Plus size={18} />
          </button>
        </div>

        <div className="ht-edit-avatar-row">
          <div className="ht-edit-avatar-wrap">
            <div className="ht-edit-avatar">
              {ext.avatarUrl ? (
                <img src={ext.avatarUrl} alt={displayName} />
              ) : (
                displayName.slice(0, 1).toUpperCase()
              )}
            </div>
            <button
              type="button"
              className="ht-edit-cam-btn"
              onClick={() => avatarInputRef.current?.click()}
              aria-label="Change avatar photo"
            >
              <Camera size={14} />
            </button>
          </div>
        </div>

        <div className="ht-edit-body">
          {/* About Me */}
          <div>
            <h3 className="ht-edit-section-title">About Me</h3>
            <div className="ht-edit-card">
              <div className="ht-edit-row">
                <div className="ht-edit-row-left" style={{ flex: 1 }}>
                  <span style={{ fontSize: 13.5, color: '#8e8e98', width: 92 }}>Name</span>
                  {editingField === 'name' ? (
                    <input
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      style={{ padding: '6px 10px', fontSize: 14 }}
                    />
                  ) : (
                    <span style={{ fontSize: 14.5, fontWeight: 700 }}>{displayName}</span>
                  )}
                </div>
                {editingField === 'name' ? (
                  <button
                    type="button"
                    className="btn sm primary"
                    disabled={saving}
                    onClick={async () => {
                      await saveCoreProfile();
                      setEditingField(null);
                    }}
                  >
                    Save
                  </button>
                ) : (
                  <button type="button" className="btn sm" onClick={() => setEditingField('name')}>
                    Edit
                  </button>
                )}
              </div>

              <div
                className="ht-edit-row"
                style={{ cursor: 'pointer' }}
                onClick={() => setEditingField(editingField === 'bio' ? null : 'bio')}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13.5, color: '#8e8e98', marginBottom: 4 }}>
                    Self-introduction
                  </div>
                  {editingField === 'bio' ? (
                    <div onClick={(e) => e.stopPropagation()}>
                      <textarea
                        rows={3}
                        maxLength={500}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        placeholder="Introduce yourself..."
                      />
                      <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                        <button
                          type="button"
                          className="btn sm primary"
                          disabled={saving}
                          onClick={async () => {
                            await saveCoreProfile();
                            setEditingField(null);
                          }}
                        >
                          Save Bio
                        </button>
                        <button type="button" className="btn sm" onClick={() => setEditingField(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div style={{ fontSize: 13.5, color: bio ? '#e4e4e7' : '#71717a' }}>
                      {bio || 'Tap to add a short self-introduction...'}
                    </div>
                  )}
                </div>
                <ChevronRight size={17} color="#8e8e98" />
              </div>
            </div>
          </div>

          {/* Language */}
          <div>
            <h3 className="ht-edit-section-title">Language</h3>
            <div className="ht-edit-card">
              <div className="ht-edit-row">
                <span style={{ fontSize: 13.5, color: '#8e8e98' }}>Native</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  {nativeLangs.map((ul) => {
                    const info = getLanguageInfo(ul.language_code);
                    return (
                      <span
                        key={ul.language_code}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 13.5,
                          fontWeight: 700,
                          borderBottom: '2.5px solid #22c55e',
                          paddingBottom: 2,
                        }}
                      >
                        {info.flag} {info.name}
                        <button
                          type="button"
                          onClick={() => removeLanguage(ul.language_code)}
                          style={{ border: 'none', background: 'transparent', color: '#8e8e98', padding: 0 }}
                        >
                          <Trash2 size={12} />
                        </button>
                      </span>
                    );
                  })}
                </div>
              </div>

              <div
                className="ht-edit-row"
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  setNewLangCode('en');
                  setShowLangModal('native');
                }}
              >
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>Add More Teaching Languages</span>
                <ChevronRight size={17} color="#8e8e98" />
              </div>

              {learningLangs.map((ul, idx) => {
                const info = getLanguageInfo(ul.language_code);
                const dots = PROFICIENCY_DOTS[ul.proficiency] || 2;
                return (
                  <div key={ul.language_code} className="ht-edit-row">
                    <span style={{ fontSize: 13.5, color: '#8e8e98' }}>Learn {idx + 1}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <div style={{ textAlign: 'right' }}>
                        <div style={{ fontSize: 13.5, fontWeight: 700 }}>
                          {info.flag} {info.name}
                        </div>
                        <div className="ht-lang-dots" style={{ justifyContent: 'flex-end' }}>
                          {[1, 2, 3, 4, 5].map((d) => (
                            <span key={d} className={`ht-lang-dot ${d <= dots ? 'filled' : ''}`} />
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeLanguage(ul.language_code)}
                        style={{ border: 'none', background: 'transparent', color: '#8e8e98', padding: 0 }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                );
              })}

              <div
                className="ht-edit-row"
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  setNewLangCode('zh');
                  setNewLangProficiency('beginner');
                  setShowLangModal('learning');
                }}
              >
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>Add More Learning Languages</span>
                <ChevronRight size={17} color="#8e8e98" />
              </div>
            </div>

            <button
              type="button"
              className="btn"
              style={{
                width: '100%',
                marginTop: 8,
                background: '#1c1c21',
                borderColor: 'rgba(250, 204, 21, 0.25)',
                color: '#fde047',
              }}
              onClick={() => setView('vip')}
            >
              <Crown size={14} /> VIP Learn/Teach more languages
            </button>
          </div>

          {/* Interests */}
          <div>
            <h3 className="ht-edit-section-title">Interests</h3>
            <div className="ht-edit-card">
              <div
                className="ht-edit-row"
                style={{ cursor: 'pointer' }}
                onClick={() => setEditingField(editingField === 'hobbies' ? null : 'hobbies')}
              >
                <div className="ht-edit-row-left">
                  <span className="ht-edit-icon-badge" style={{ background: '#ec4899' }}>
                    <Heart size={14} />
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>Add Hobbies</span>
                </div>
                <span style={{ fontSize: 12.5, color: '#a1a1aa' }}>
                  {ext.hobbies || `${selectedInterestIds.length} selected`}
                </span>
              </div>

              {editingField === 'hobbies' && (
                <div style={{ padding: '0 14px 12px', display: 'grid', gap: 8 }}>
                  <input
                    value={ext.hobbies}
                    onChange={(e) => updateExt({ hobbies: e.target.value })}
                    placeholder="Type hobbies..."
                  />
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {HOBBY_TAGS.map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        className="ht-lang-pill"
                        onClick={() =>
                          updateExt({
                            hobbies: ext.hobbies ? `${ext.hobbies}, ${tag}` : tag,
                          })
                        }
                      >
                        + {tag}
                      </button>
                    ))}
                    {allInterests.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        className={`ht-lang-pill ${selectedInterestIds.includes(item.id) ? 'active' : ''}`}
                        onClick={() => toggleInterest(item.id)}
                      >
                        {item.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div
                className="ht-edit-row"
                style={{ cursor: 'pointer' }}
                onClick={() => setEditingField(editingField === 'places' ? null : 'places')}
              >
                <div className="ht-edit-row-left">
                  <span className="ht-edit-icon-badge" style={{ background: '#0ea5e9' }}>
                    <Plane size={14} />
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>Places I want to go</span>
                </div>
                <span style={{ fontSize: 12.5, color: '#a1a1aa' }}>{ext.placesToGo || 'Add'}</span>
              </div>

              {editingField === 'places' && (
                <div style={{ padding: '0 14px 12px' }}>
                  <input
                    value={ext.placesToGo}
                    onChange={(e) => updateExt({ placesToGo: e.target.value })}
                    placeholder="e.g. Tokyo, Seoul, Istanbul"
                  />
                </div>
              )}
            </div>
          </div>

          {/* Personal Info */}
          <div>
            <h3 className="ht-edit-section-title">Personal Info</h3>
            <div className="ht-edit-card">
              <div className="ht-edit-row">
                <div className="ht-edit-row-left">
                  <span className="ht-edit-icon-badge" style={{ background: '#8b5cf6' }}>
                    <Sparkles size={14} />
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>My MBTI</span>
                </div>
                <select
                  value={ext.mbti}
                  onChange={(e) => updateExt({ mbti: e.target.value })}
                  style={{ width: 120, padding: '6px 8px', fontSize: 12.5 }}
                >
                  <option value="">Select</option>
                  {MBTI_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div className="ht-edit-row">
                <div className="ht-edit-row-left">
                  <span className="ht-edit-icon-badge" style={{ background: '#ef4444' }}>
                    <Droplets size={14} />
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>My Blood Type</span>
                </div>
                <select
                  value={ext.bloodType}
                  onChange={(e) => updateExt({ bloodType: e.target.value })}
                  style={{ width: 120, padding: '6px 8px', fontSize: 12.5 }}
                >
                  <option value="">Select</option>
                  {BLOOD_TYPES.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div className="ht-edit-row">
                <div className="ht-edit-row-left">
                  <span className="ht-edit-icon-badge" style={{ background: '#10b981' }}>
                    <Home size={14} />
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>My Hometown</span>
                </div>
                <input
                  value={ext.hometown}
                  onChange={(e) => updateExt({ hometown: e.target.value })}
                  onBlur={async (e) => {
                    await persistProfileFields({ city: e.target.value.trim() || null });
                    await onRefresh();
                  }}
                  placeholder="City / Town"
                  style={{ width: 150, padding: '6px 10px', fontSize: 12.5 }}
                />
              </div>

              <div className="ht-edit-row">
                <div className="ht-edit-row-left">
                  <span className="ht-edit-icon-badge" style={{ background: '#f59e0b' }}>
                    <Briefcase size={14} />
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>My Occupation</span>
                </div>
                <input
                  value={ext.occupation}
                  onChange={(e) => updateExt({ occupation: e.target.value })}
                  placeholder="Occupation"
                  style={{ width: 150, padding: '6px 10px', fontSize: 12.5 }}
                />
              </div>

              <div className="ht-edit-row">
                <div className="ht-edit-row-left">
                  <span className="ht-edit-icon-badge" style={{ background: '#3b82f6' }}>
                    <GraduationCap size={14} />
                  </span>
                  <span style={{ fontSize: 13.5, fontWeight: 600 }}>My School</span>
                </div>
                <input
                  value={ext.school}
                  onChange={(e) => updateExt({ school: e.target.value })}
                  placeholder="University / School"
                  style={{ width: 150, padding: '6px 10px', fontSize: 12.5 }}
                />
              </div>
            </div>
          </div>

          {/* Other */}
          <div>
            <h3 className="ht-edit-section-title">Other</h3>
            <div className="ht-edit-card">
              <div className="ht-edit-row">
                <span style={{ fontSize: 13.5, color: '#8e8e98' }}>Hello World ID</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  {editingField === 'handle' ? (
                    <>
                      <input
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        style={{ width: 130, padding: '6px 8px', fontSize: 12.5 }}
                      />
                      <button
                        type="button"
                        className="btn sm primary"
                        onClick={async () => {
                          await saveCoreProfile();
                          setEditingField(null);
                        }}
                      >
                        Save
                      </button>
                    </>
                  ) : (
                    <>
                      <span style={{ fontSize: 13.5, fontWeight: 600 }}>@{username}</span>
                      <button type="button" className="btn sm" onClick={() => setEditingField('handle')}>
                        Edit
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="ht-edit-row">
                <span style={{ fontSize: 13.5, color: '#8e8e98' }}>Location</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 13 }}>{ext.locationLabel || country.name}</span>
                  <button
                    type="button"
                    className="btn icon-only"
                    style={{ width: 28, height: 28, background: '#7c5cff', borderColor: '#7c5cff', color: '#ffffff' }}
                    onClick={handleRefreshGps}
                    title="Refresh GPS location"
                  >
                    <LocateFixed size={14} />
                  </button>
                </div>
              </div>

              <div className="ht-edit-row">
                <span style={{ fontSize: 13.5, color: '#8e8e98' }}>Region</span>
                <select
                  value={countryCode}
                  onChange={async (e) => {
                    const nextCode = e.target.value;
                    setCountryCode(nextCode);
                    await saveCoreProfile({ country_code: nextCode });
                  }}
                  style={{ width: 165, padding: '6px 8px', fontSize: 12.5 }}
                >
                  {SUPPORTED_COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.flag} {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="ht-edit-row">
                <span style={{ fontSize: 13.5, color: '#8e8e98' }}>Gender</span>
                <select
                  value={ext.gender}
                  onChange={async (e) => {
                    const nextGender = e.target.value;
                    updateExt({ gender: nextGender });
                    await persistProfileFields({ gender: nextGender || null });
                    await onRefresh();
                  }}
                  style={{ width: 150, padding: '6px 8px', fontSize: 12.5 }}
                >
                  <option value="">Not set</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Non-binary">Non-binary</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </div>

              <div className="ht-edit-row">
                <span style={{ fontSize: 13.5, color: '#8e8e98' }}>Birthday</span>
                <input
                  type="date"
                  value={birthDate}
                  onChange={async (e) => {
                    const nextDob = e.target.value;
                    setBirthDate(nextDob);
                    await saveCoreProfile({ birth_date: nextDob });
                    await persistProfileFields({ birthday: nextDob || null });
                  }}
                  style={{ width: 145, padding: '6px 8px', fontSize: 12.5 }}
                />
              </div>

              <div className="ht-edit-row">
                <span style={{ fontSize: 13.5, color: '#8e8e98' }}>My Zodiac</span>
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>{zodiacSign}</span>
              </div>
            </div>
          </div>
        </div>

        <div className="ht-edit-sticky-bar">
          <button
            type="button"
            className="ht-edit-preview-btn"
            onClick={() => setView('preview-profile')}
          >
            Preview
          </button>
          <button type="button" className="ht-edit-vip-btn" onClick={() => setView('vip')}>
            Get VIP
          </button>
        </div>

        {showLangModal && (
          <div className="ht-modal-backdrop" onClick={() => setShowLangModal(null)}>
            <div className="ht-modal-box" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>
                {showLangModal === 'native' ? 'Add Native Language' : 'Add Learning Language'}
              </h3>
              <form onSubmit={handleAddLanguage} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <label style={{ display: 'grid', gap: 6, fontSize: 13 }}>
                  Language
                  <select value={newLangCode} onChange={(e) => setNewLangCode(e.target.value)}>
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l.code} value={l.code}>
                        {l.flag} {l.name}
                      </option>
                    ))}
                  </select>
                </label>

                {showLangModal === 'learning' && (
                  <label style={{ display: 'grid', gap: 6, fontSize: 13 }}>
                    Proficiency
                    <select
                      value={newLangProficiency}
                      onChange={(e) => setNewLangProficiency(e.target.value as Proficiency)}
                    >
                      {Object.entries(PROFICIENCY_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn" onClick={() => setShowLangModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn primary">
                    Add Language
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===== SUB-VIEW: SETTINGS MAIN =====
  if (view === 'settings-main') {
    const items: { key: MeView; label: string; color: string; icon: React.ReactNode }[] = [
      { key: 'account', label: 'Account', color: '#3b82f6', icon: <User size={15} /> },
      { key: 'notifications', label: 'Notifications', color: '#ef4444', icon: <Bell size={15} /> },
      { key: 'privacy', label: 'Privacy', color: '#10b981', icon: <Shield size={15} /> },
      { key: 'chat', label: 'Chat Settings', color: '#7c5cff', icon: <MessageSquare size={15} /> },
      { key: 'learning', label: 'Learning Settings', color: '#f59e0b', icon: <BookOpen size={15} /> },
      { key: 'language', label: 'App Language', color: '#0ea5e9', icon: <Languages size={15} /> },
      { key: 'darkmode', label: 'Dark Mode', color: '#6366f1', icon: <Moon size={15} /> },
      { key: 'rate', label: 'Rate Hello World', color: '#eab308', icon: <Star size={15} /> },
      { key: 'about', label: 'About', color: '#64748b', icon: <Info size={15} /> },
      { key: 'help', label: 'Help', color: '#14b8a6', icon: <HelpCircle size={15} /> },
      { key: 'storage', label: 'Manage Storage', color: '#ec4899', icon: <Database size={15} /> },
    ];

    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Settings" onBack={() => setView('me')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card">
            {items.map((item) => (
              <div
                key={item.key}
                className="ht-edit-row"
                style={{ cursor: 'pointer' }}
                onClick={() => setView(item.key)}
              >
                <div className="ht-edit-row-left">
                  <span className="ht-edit-icon-badge" style={{ background: item.color, borderRadius: '50%' }}>
                    {item.icon}
                  </span>
                  <span style={{ fontSize: 14.5, fontWeight: 600 }}>{item.label}</span>
                </div>
                <ChevronRight size={17} color="#8e8e98" />
              </div>
            ))}
          </div>

          {currentUser.is_admin && reports.length > 0 && (
            <div className="ht-edit-card" style={{ padding: 12 }}>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                Admin Moderation ({reports.length})
              </div>
              {reports.slice(0, 5).map((rep) => (
                <div key={rep.id} style={{ padding: '6px 0', borderBottom: '1px solid rgba(255,255,255,0.06)', fontSize: 12 }}>
                  <div>
                    {rep.reason} ({rep.status})
                  </div>
                  {rep.status === 'open' && (
                    <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                      <button type="button" className="btn sm primary" onClick={() => resolveReport(rep.id, 'resolved')}>
                        Resolve
                      </button>
                      <button type="button" className="btn sm" onClick={() => resolveReport(rep.id, 'dismissed')}>
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: ACCOUNT =====
  if (view === 'account') {
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Account" onBack={() => setView('settings-main')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card">
            <div className="ht-edit-row" style={{ cursor: 'pointer' }} onClick={() => setView('edit-profile')}>
              <span>Hello World ID</span>
              <span style={{ color: '#a1a1aa', fontSize: 13 }}>@{username} &gt;</span>
            </div>
            <div className="ht-edit-row">
              <span>Email</span>
              <span style={{ color: '#a1a1aa', fontSize: 13 }}>{userEmail || 'Not set'}</span>
            </div>
            <div className="ht-edit-row">
              <span>Password</span>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password"
                  style={{ width: 125, padding: '5px 8px', fontSize: 12 }}
                />
                <button type="button" className="btn sm primary" onClick={handlePasswordReset}>
                  Update
                </button>
              </div>
            </div>
          </div>

          <div className="ht-edit-card">
            <div className="ht-edit-row">
              <span>Facebook</span>
              <span style={{ color: '#8e8e98', fontSize: 13 }}>Not bound</span>
            </div>
            <div className="ht-edit-row">
              <span>Google</span>
              <span style={{ color: '#34d399', fontSize: 13 }}>Connected</span>
            </div>
            <div className="ht-edit-row">
              <span>Apple ID</span>
              <span style={{ color: '#8e8e98', fontSize: 13 }}>Not bound &gt;</span>
            </div>
            <div className="ht-edit-row">
              <span>Passkey Login</span>
              <ToggleSwitch
                checked={ext.passkeyEnabled}
                onChange={() => {
                  updateExt({ passkeyEnabled: !ext.passkeyEnabled });
                  onNotify(`Passkey login ${!ext.passkeyEnabled ? 'enabled' : 'disabled'}.`);
                }}
                label="Passkey Login"
              />
            </div>
          </div>

          {onLogout && (
            <button
              type="button"
              className="ht-logout-dark-btn"
              onClick={() => void onLogout()}
            >
              <LogOut size={16} /> Log Out
            </button>
          )}

          <button type="button" className="ht-danger-btn" onClick={() => setShowDeleteConfirm(true)}>
            Delete Account
          </button>

          {showDeleteConfirm && (
            <div className="ht-modal-backdrop" onClick={() => setShowDeleteConfirm(false)}>
              <div className="ht-modal-box" onClick={(e) => e.stopPropagation()}>
                <h3 style={{ marginTop: 0, color: '#f87171' }}>Delete Account?</h3>
                <p style={{ fontSize: 13, color: '#a1a1aa' }}>
                  This will permanently deactivate your profile and remove your data.
                </p>
                <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                  <button type="button" className="btn" onClick={() => setShowDeleteConfirm(false)}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn"
                    style={{ background: '#ef4444', borderColor: '#ef4444', color: '#fff' }}
                    onClick={() => {
                      setShowDeleteConfirm(false);
                      onNotify('Account deletion request submitted. Logging out...');
                      void onLogout?.();
                    }}
                  >
                    Confirm Delete
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: PRIVACY =====
  if (view === 'privacy') {
    const privacyRows: { key: keyof ExtendedProfileState; label: string }[] = [
      { key: 'showCountry', label: 'Show Country/Region' },
      { key: 'showCity', label: 'Show City' },
      { key: 'updateLocation', label: 'Update Location' },
      { key: 'showAge', label: 'Show Age' },
      { key: 'showZodiac', label: 'Show Zodiac' },
      { key: 'showLikeCount', label: 'Show My Like Count' },
      { key: 'showGiftingLevel', label: 'Show My Gifting Level' },
      { key: 'birthdayNotification', label: 'Birthday Notification' },
      { key: 'personalizedAds', label: 'Personalized Ads' },
    ];

    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Privacy" onBack={() => setView('settings-main')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card">
            <div className="ht-edit-row">
              <span>Show Online Status</span>
              <ToggleSwitch
                checked={onlineVisible}
                onChange={async () => {
                  const next = !onlineVisible;
                  setOnlineVisible(next);
                  if (supabase) {
                    await supabase
                      .from('user_settings')
                      .upsert({ user_id: currentUser.id, online_status_visible: next });
                  }
                }}
                label="Show Online Status"
              />
            </div>
            {privacyRows.map((row) => {
              const val = Boolean(ext[row.key]);
              return (
                <div key={row.key} className="ht-edit-row">
                  <span>{row.label}</span>
                  <ToggleSwitch
                    checked={val}
                    onChange={() => {
                      const nextVal = !val;
                      if (
                        row.key === 'showAge' ||
                        row.key === 'showCity' ||
                        row.key === 'showCountry'
                      ) {
                        void handleTogglePrivacy(row.key, nextVal);
                      } else {
                        updateExt({ [row.key]: nextVal });
                      }
                      if (row.key === 'updateLocation' && nextVal) {
                        handleRefreshGps();
                      }
                    }}
                    label={row.label}
                  />
                </div>
              );
            })}
          </div>
          <p className="ht-settings-note">
            Control which profile details are visible to language partners in Find Partners and Moments.
          </p>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: CHAT SETTINGS =====
  if (view === 'chat') {
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Chat Settings" onBack={() => setView('settings-main')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card">
            <div className="ht-edit-row">
              <span>Text Size</span>
              <select
                value={ext.textSize}
                onChange={(e) => updateExt({ textSize: e.target.value as 'small' | 'standard' | 'large' })}
                style={{ width: 130, padding: '6px 8px', fontSize: 13 }}
              >
                <option value="small">Small</option>
                <option value="standard">Standard</option>
                <option value="large">Large</option>
              </select>
            </div>
            <div className="ht-edit-row">
              <span>Auto Save Photos/videos Taken</span>
              <ToggleSwitch
                checked={ext.autoSaveMedia}
                onChange={() => updateExt({ autoSaveMedia: !ext.autoSaveMedia })}
                label="Auto Save Photos/videos Taken"
              />
            </div>
            <div className="ht-edit-row" style={{ cursor: 'pointer' }} onClick={handleChatBackup}>
              <span>Chat Backup</span>
              <span style={{ color: '#a78bfa', fontSize: 13, fontWeight: 700 }}>Export JSON &gt;</span>
            </div>
            <div className="ht-edit-row">
              <span>Block Unknown Chat</span>
              <ToggleSwitch
                checked={ext.blockUnknownChat}
                onChange={() => updateExt({ blockUnknownChat: !ext.blockUnknownChat })}
                label="Block Unknown Chat"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: NOTIFICATIONS =====
  if (view === 'notifications') {
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Notifications" onBack={() => setView('settings-main')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card">
            <div className="ht-edit-row">
              <span>New Messages</span>
              <ToggleSwitch
                checked={ext.notifMessages}
                onChange={() => updateExt({ notifMessages: !ext.notifMessages })}
                label="New Messages"
              />
            </div>
            <div className="ht-edit-row">
              <span>Grammar Corrections</span>
              <ToggleSwitch
                checked={ext.notifCorrections}
                onChange={() => updateExt({ notifCorrections: !ext.notifCorrections })}
                label="Grammar Corrections"
              />
            </div>
            <div className="ht-edit-row">
              <span>Voice Room Invites</span>
              <ToggleSwitch
                checked={ext.notifVoiceRooms}
                onChange={() => updateExt({ notifVoiceRooms: !ext.notifVoiceRooms })}
                label="Voice Room Invites"
              />
            </div>
            <div className="ht-edit-row">
              <span>Moments Likes &amp; Comments</span>
              <ToggleSwitch
                checked={ext.notifMoments}
                onChange={() => updateExt({ notifMoments: !ext.notifMoments })}
                label="Moments Likes and Comments"
              />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: LEARNING SETTINGS =====
  if (view === 'learning') {
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Learning Settings" onBack={() => setView('settings-main')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card">
            <div className="ht-edit-row">
              <span>Auto-Translate Incoming Messages</span>
              <ToggleSwitch
                checked={ext.autoTranslate}
                onChange={() => updateExt({ autoTranslate: !ext.autoTranslate })}
                label="Auto-Translate Incoming Messages"
              />
            </div>
            <div className="ht-edit-row">
              <span>Show Pinyin / Romanization</span>
              <ToggleSwitch
                checked={ext.showRomanization}
                onChange={() => updateExt({ showRomanization: !ext.showRomanization })}
                label="Show Pinyin / Romanization"
              />
            </div>
            <div className="ht-edit-row">
              <span>Daily Study Goal</span>
              <select
                value={ext.studyGoalMins}
                onChange={(e) => updateExt({ studyGoalMins: Number(e.target.value) as 10 | 20 | 30 })}
                style={{ width: 120, padding: '6px 8px', fontSize: 13 }}
              >
                <option value={10}>10 mins</option>
                <option value={20}>20 mins</option>
                <option value={30}>30 mins</option>
              </select>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: APP LANGUAGE =====
  if (view === 'language') {
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="App Language" onBack={() => setView('settings-main')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card">
            {APP_LANGUAGES.map((lang) => (
              <div
                key={lang.code}
                className="ht-edit-row"
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  updateExt({ appLanguage: lang.code });
                  onNotify(`App language set to ${lang.label}`);
                }}
              >
                <span>{lang.label}</span>
                {ext.appLanguage === lang.code && <Check size={17} color="#7c5cff" />}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: DARK MODE =====
  if (view === 'darkmode') {
    const modes: { key: 'dark' | 'light' | 'system'; label: string }[] = [
      { key: 'dark', label: 'Dark Mode' },
      { key: 'light', label: 'Light Mode' },
      { key: 'system', label: 'Follow System' },
    ];
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Dark Mode" onBack={() => setView('settings-main')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card">
            {modes.map((m) => (
              <div
                key={m.key}
                className="ht-edit-row"
                style={{ cursor: 'pointer' }}
                onClick={() => {
                  updateExt({ themeMode: m.key });
                  const resolved = m.key === 'light' ? 'light' : 'dark';
                  onChangeTheme?.(resolved);
                  onNotify(`Theme set to ${m.label}`);
                }}
              >
                <span>{m.label}</span>
                {(ext.themeMode === m.key || (m.key === theme && ext.themeMode === m.key)) && (
                  <Check size={17} color="#7c5cff" />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: RATE =====
  if (view === 'rate') {
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Rate Hello World" onBack={() => setView('settings-main')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card" style={{ padding: 16, display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRatingStars(star)}
                  style={{ border: 'none', background: 'transparent', padding: 4 }}
                >
                  <Star
                    size={28}
                    color="#facc15"
                    fill={star <= ratingStars ? '#facc15' : 'transparent'}
                  />
                </button>
              ))}
            </div>
            <textarea
              rows={3}
              value={ratingFeedback}
              onChange={(e) => setRatingFeedback(e.target.value)}
              placeholder="Tell us what you love or what we can improve..."
            />
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                setRatingFeedback('');
                onNotify(`Thank you for rating Hello World ${ratingStars}/5 stars!`);
                setView('settings-main');
              }}
            >
              Submit Rating
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: ABOUT =====
  if (view === 'about') {
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="About Hello World" onBack={() => setView('settings-main')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card">
            <div className="ht-edit-row">
              <span>Version</span>
              <span style={{ color: '#a1a1aa' }}>v2.4.0</span>
            </div>
            <div className="ht-edit-row" style={{ cursor: 'pointer' }} onClick={() => onNotify('Terms of Service: Respectful language exchange.')}>
              <span>Terms of Service</span>
              <ChevronRight size={17} color="#8e8e98" />
            </div>
            <div className="ht-edit-row" style={{ cursor: 'pointer' }} onClick={() => onNotify('Privacy Policy: Your data is protected with Supabase RLS.')}>
              <span>Privacy Policy</span>
              <ChevronRight size={17} color="#8e8e98" />
            </div>
            <div className="ht-edit-row" style={{ cursor: 'pointer' }} onClick={() => onNotify('Community Guidelines: Be kind, keep cohorts safe.')}>
              <span>Community Guidelines</span>
              <ChevronRight size={17} color="#8e8e98" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: HELP =====
  if (view === 'help') {
    const faqs = [
      { q: 'How does language matching work?', a: 'Find Partners matches your learning languages with native speakers in your age cohort.' },
      { q: 'How do I send a grammar correction?', a: 'Tap any partner text message in chat or use the Correction icon in the bottom bar.' },
      { q: 'How do I record a voice message?', a: 'Tap the microphone icon inside the chat input pill and tap Send when finished.' },
    ].filter((f) => !helpSearch.trim() || f.q.toLowerCase().includes(helpSearch.toLowerCase()));

    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Help & Support" onBack={() => setView('settings-main')} />
        <div className="ht-subview-body">
          <input
            value={helpSearch}
            onChange={(e) => setHelpSearch(e.target.value)}
            placeholder="Search FAQs..."
          />
          <div className="ht-edit-card">
            {faqs.map((faq, idx) => (
              <div
                key={faq.q}
                className="ht-edit-row"
                style={{ flexDirection: 'column', alignItems: 'flex-start', cursor: 'pointer' }}
                onClick={() => setOpenFaqIdx(openFaqIdx === idx ? null : idx)}
              >
                <div style={{ fontWeight: 700, fontSize: 13.5 }}>{faq.q}</div>
                {openFaqIdx === idx && (
                  <div style={{ fontSize: 12.5, color: '#a1a1aa', marginTop: 4 }}>{faq.a}</div>
                )}
              </div>
            ))}
          </div>
          <div className="ht-edit-card" style={{ padding: 12, display: 'grid', gap: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 700 }}>Contact Support</div>
            <textarea
              rows={2}
              value={supportMsg}
              onChange={(e) => setSupportMsg(e.target.value)}
              placeholder="Describe your issue..."
            />
            <button
              type="button"
              className="btn primary sm"
              onClick={() => {
                if (!supportMsg.trim()) return;
                setSupportMsg('');
                onNotify('Support ticket submitted! We will reply shortly.');
              }}
            >
              Send Message
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ===== SUB-VIEW: MANAGE STORAGE =====
  if (view === 'storage') {
    return (
      <div className="ht-subview-shell">
        <SubViewHeader title="Manage Storage" onBack={() => setView('settings-main')} />
        <div className="ht-subview-body">
          <div className="ht-edit-card" style={{ padding: 16, display: 'grid', gap: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Local Cache &amp; Profile Media</span>
              <b>{storageKb >= 1024 ? `${(storageKb / 1024).toFixed(2)} MB` : `${storageKb} KB`}</b>
            </div>
            <button
              type="button"
              className="ht-danger-btn"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.localStorage.removeItem(storageKey);
                }
                setExt(DEFAULT_EXT);
                setStorageKb(0);
                onNotify('Local cache cleared!');
              }}
            >
              Clear Cache
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ===== MAIN VIEW: ME DASHBOARD =====
  return (
    <div className="ht-me-shell">
      <header className="ht-me-topbar">
        <div className="ht-me-topbar-left">
          <button
            type="button"
            className="ht-coin-pill"
            onClick={() => setView('wallet')}
            style={{ cursor: 'pointer' }}
          >
            <Sparkles size={12} /> HW {ext.coins}
          </button>
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => setView('vip')}
            aria-label="Store"
          >
            <Store size={19} />
          </button>
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => setView('wallet')}
            aria-label="Bag"
          >
            <ShoppingBag size={19} />
          </button>
        </div>

        <div className="ht-me-topbar-right">
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={handleOpenShareModal}
            aria-label="Share profile"
          >
            <Share2 size={18} />
          </button>
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => setView('settings-main')}
            aria-label="Settings"
          >
            <Settings size={19} />
          </button>
        </div>
      </header>

      <div className="ht-vip-banner" onClick={() => setView('vip')} style={{ cursor: 'pointer' }}>
        <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>
          Learn more about exclusive VIP privileges
        </div>
        <button
          type="button"
          className="ht-vip-banner-btn"
          onClick={(e) => {
            e.stopPropagation();
            setView('vip');
          }}
        >
          View Now
        </button>
      </div>

      <Link
        href={`/profile/${currentUser.id}`}
        className="ht-me-profile-row"
        style={{ textDecoration: 'none', color: 'inherit' }}
        aria-label="View my profile"
      >
        <div className="ht-me-avatar-lg">
          {ext.avatarUrl ? (
            <img src={ext.avatarUrl} alt={displayName} />
          ) : (
            displayName.slice(0, 1).toUpperCase()
          )}
        </div>

        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 18, fontWeight: 800, color: '#f5f7ff' }}>{displayName}</span>
            <button
              type="button"
              className="ht-vip-discount-pill"
              onClick={(e) => {
                e.stopPropagation();
                setView('vip');
              }}
            >
              <Crown size={11} /> VIP | 48% OFF <ChevronRight size={12} />
            </button>
          </div>

          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              marginTop: 4,
              fontSize: 12.5,
              color: '#8e8e98',
            }}
          >
            <span>@{username}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                void handleCopyHandle();
              }}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#a1a1aa',
                padding: 2,
                display: 'inline-flex',
              }}
              aria-label="Copy handle"
            >
              <Copy size={12} />
            </button>
          </div>

          <div
            style={{ display: 'flex', gap: 14, marginTop: 6, fontSize: 12.5, color: '#a1a1aa' }}
            onClick={(e) => {
              e.stopPropagation();
              setView('visitors');
            }}
          >
            <span>
              <b style={{ color: '#f5f7ff' }}>0</b> Following
            </span>
            <span>
              <b style={{ color: '#f5f7ff' }}>0</b> Followers
            </span>
          </div>
        </div>

        <ChevronRight size={20} color="#8e8e98" />
      </Link>

      <div className="ht-me-stats-grid">
        <div
          className="ht-me-stat-card"
          onClick={() => {
            setStreakGiftCelebration(false);
            setShowStreakModal(true);
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 18, fontWeight: 800 }}>
              <Flame size={18} color="#f97316" fill="#f97316" /> {ext.streak}
            </div>
            <div style={{ fontSize: 12, color: '#a1a1aa', marginTop: 2 }}>Day Streak</div>
          </div>
          <Gift size={20} color="#a78bfa" />
        </div>

        <div className="ht-me-stat-card" onClick={() => setView('visitors')}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 800 }}>{partners.length}</div>
            <div style={{ fontSize: 12, color: '#a1a1aa', marginTop: 2 }}>Interested</div>
          </div>
          <div className="ht-mini-avatars">
            {partners.slice(0, 3).map((p) => (
              <span key={p.id} className="ht-mini-avatar">
                {p.display_name.slice(0, 1).toUpperCase()}
              </span>
            ))}
            <span className="ht-mini-avatar" style={{ background: '#2d1f63', fontSize: 9 }}>
              +5
            </span>
          </div>
        </div>
      </div>

      <div className="ht-me-moments-row" onClick={() => onOpenMoments?.()}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Orbit size={20} color="#a78bfa" />
          <span style={{ fontSize: 14.5, fontWeight: 700 }}>Moments</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#a1a1aa' }}>
          <span style={{ fontSize: 14, fontWeight: 700, color: '#f5f7ff' }}>{momentsCount}</span>
          <ChevronRight size={17} />
        </div>
      </div>

      <div className="ht-vip-benefits-card">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 56px 56px',
            alignItems: 'center',
            gap: 8,
            fontSize: 12,
            fontWeight: 800,
            marginBottom: 4,
          }}
        >
          <span style={{ fontSize: 14 }}>VIP benefits</span>
          <span style={{ textAlign: 'center', color: '#6b7280' }}>Free</span>
          <span style={{ textAlign: 'center', color: '#6d28d9' }}>VIP</span>
        </div>

        <div className="ht-vip-table-row">
          <span>Unlimited Translations</span>
          <span style={{ textAlign: 'center', color: '#6b7280' }}>5/day</span>
          <span style={{ textAlign: 'center', color: '#6d28d9', fontWeight: 800 }}>Unlimited</span>
        </div>
        <div className="ht-vip-table-row">
          <span>Unlock Visitors page</span>
          <span style={{ textAlign: 'center', color: '#9ca3af' }}>✕</span>
          <span style={{ textAlign: 'center', color: '#6d28d9', fontWeight: 800 }}>✓</span>
        </div>
        <div className="ht-vip-table-row">
          <span>Search nearby Users</span>
          <span style={{ textAlign: 'center', color: '#9ca3af' }}>✕</span>
          <span style={{ textAlign: 'center', color: '#6d28d9', fontWeight: 800 }}>✓</span>
        </div>

        <button type="button" className="ht-vip-cta-btn" onClick={() => setView('vip')}>
          See all VIP Features
        </button>
      </div>

      <div style={{ padding: '0 14px 8px', fontSize: 14, fontWeight: 800 }}>Course Center</div>
      <div className="ht-course-grid">
        <button type="button" className="ht-course-item" onClick={() => onOpenLearn?.()}>
          <span className="ht-course-icon-box" style={{ background: '#7c5cff' }}>
            <BookOpen size={22} />
          </span>
          <span>HelloWords</span>
        </button>
        <button type="button" className="ht-course-item" onClick={() => onOpenConnect?.()}>
          <span className="ht-course-icon-box" style={{ background: '#ec4899' }}>
            <Users size={22} />
          </span>
          <span>1v1 Teacher</span>
        </button>
        <button type="button" className="ht-course-item" onClick={() => onOpenVoiceLive?.()}>
          <span className="ht-course-icon-box" style={{ background: '#10b981' }}>
            <MessageCircle size={22} />
          </span>
          <span>1v1 Freetalk</span>
        </button>
        <button type="button" className="ht-course-item" onClick={() => onOpenTalks?.()}>
          <span className="ht-course-icon-box" style={{ background: '#0ea5e9' }}>
            <Sparkles size={22} />
          </span>
          <span>Language Ai</span>
        </button>
      </div>

      {/* Share Profile & QR Modal */}
      {showShareModal && (
        <div className="ht-modal-backdrop" onClick={() => setShowShareModal(false)}>
          <div className="ht-modal-box" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <h3 style={{ margin: 0 }}>Share Profile</h3>
              <button
                type="button"
                className="ht-tray-close"
                onClick={() => setShowShareModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="ht-qr-card">
              <div style={{ textAlign: 'center' }}>
                <div style={{ fontWeight: 800, fontSize: 16 }}>{displayName}</div>
                <div style={{ fontSize: 12, color: '#6b7280' }}>@{username}</div>
              </div>

              <div className="ht-qr-canvas-wrap">
                <canvas ref={qrCanvasRef} />
                <div className="ht-qr-center-badge">
                  {ext.avatarUrl ? (
                    <img
                      src={ext.avatarUrl}
                      alt={displayName}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    displayName.slice(0, 1).toUpperCase()
                  )}
                </div>
              </div>

              <div style={{ fontSize: 11, color: '#6b7280' }}>
                Scan to connect on Hello World
              </div>
            </div>

            <div className="ht-share-url-box" style={{ marginTop: 12 }}>
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {shareProfileUrl}
              </span>
              <button type="button" className="btn sm primary" onClick={handleCopyShareLink}>
                <Copy size={12} /> {linkCopied ? 'Link Copied!' : 'Copy Link'}
              </button>
            </div>

            <button
              type="button"
              className="ht-vip-cta-btn"
              onClick={handleDownloadQr}
              style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
            >
              <Download size={15} /> Download QR
            </button>
          </div>
        </div>
      )}

      {/* Day Streak & 10-Day Surprise Gift Modal */}
      {showStreakModal && (
        <div className="ht-modal-backdrop" onClick={() => setShowStreakModal(false)}>
          <div className="ht-modal-box" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <h3 style={{ margin: 0 }}>Day Streak</h3>
              <button
                type="button"
                className="ht-tray-close"
                onClick={() => setShowStreakModal(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <div className="ht-streak-flame-badge">
              <Flame size={38} color="#f97316" fill="#f97316" />
            </div>

            <div style={{ textAlign: 'center', marginTop: 10 }}>
              <div style={{ fontSize: 22, fontWeight: 900 }}>{ext.streak} Day Streak</div>
              <div style={{ fontSize: 12.5, color: '#a1a1aa', marginTop: 4 }}>
                {ext.streak >= 10 && ext.streak % 10 === 0
                  ? '10 / 10 days — Surprise Gift Ready!'
                  : `${ext.streak % 10} / 10 days to next Surprise Gift`}
              </div>
            </div>

            <div className="ht-streak-progress-track" style={{ marginTop: 12 }}>
              <div
                className="ht-streak-progress-fill"
                style={{
                  width: `${
                    ext.streak >= 10 && ext.streak % 10 === 0
                      ? 100
                      : Math.max(10, (ext.streak % 10) * 10)
                  }%`,
                }}
              />
            </div>

            <p style={{ fontSize: 12, color: '#8e8e98', lineHeight: 1.45, margin: '12px 0' }}>
              Visit daily to keep your streak alive. Miss a day and your streak resets to 1. Reach
              every 10th day (Day 10, 20, 30...) to unlock a Surprise Gift!
            </p>

            {(() => {
              const isMilestoneDay = ext.streak >= 10 && ext.streak % 10 === 0;
              const isClaimed = ext.claimedStreakMilestones.includes(ext.streak);
              const daysLeft = 10 - (ext.streak % 10);

              if (streakGiftCelebration) {
                return (
                  <div
                    style={{
                      padding: 12,
                      borderRadius: 14,
                      background: 'rgba(124, 92, 255, 0.2)',
                      border: '1px solid rgba(250, 204, 21, 0.5)',
                      textAlign: 'center',
                      fontWeight: 700,
                      color: '#fde047',
                    }}
                  >
                    🎉 Surprise Gift Claimed! +50 HW Coins added to your wallet!
                  </div>
                );
              }

              return (
                <button
                  type="button"
                  className={`ht-gift-box-btn ${isMilestoneDay && !isClaimed ? 'unlocked' : ''}`}
                  disabled={!isMilestoneDay || isClaimed}
                  onClick={() => {
                    if (!isMilestoneDay || isClaimed) return;
                    updateExt({
                      coins: ext.coins + 50,
                      claimedStreakMilestones: [...ext.claimedStreakMilestones, ext.streak],
                    });
                    setStreakGiftCelebration(true);
                    onNotify('🎉 Surprise Gift unlocked! +50 HW Coins!');
                  }}
                >
                  <Gift size={16} />
                  {isClaimed
                    ? `Day ${ext.streak} Surprise Gift Claimed ✓`
                    : isMilestoneDay
                      ? 'Open 10-Day Surprise Gift (+50 HW Coins)'
                      : `Keep visiting! ${daysLeft} more day${daysLeft === 1 ? '' : 's'} until your 10-day gift`}
                </button>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
}
