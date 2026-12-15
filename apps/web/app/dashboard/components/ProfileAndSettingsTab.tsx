'use client';

import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Briefcase,
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  Crown,
  Droplets,
  Flame,
  Gift,
  GraduationCap,
  Heart,
  Home,
  LocateFixed,
  LogOut,
  MapPin,
  MessageCircle,
  Orbit,
  Plane,
  Plus,
  Settings,
  Share2,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  Store,
  Trash2,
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
import { computeAgeGroup, getCountryInfo, getLanguageInfo } from '../../../lib/helpers';
import type {
  InterestRow,
  PartnerProfile,
  ProfileRow,
  ReportRow,
  UserLanguageRow,
  UserSettingsRow,
} from '../../../lib/types';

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

const PROFICIENCY_DOTS: Record<string, number> = {
  beginner: 1,
  elementary: 2,
  intermediate: 3,
  upper_intermediate: 4,
  advanced: 5,
  native: 5,
};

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

interface ExtendedProfileFields {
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
}

const DEFAULT_EXTENDED: ExtendedProfileFields = {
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
};

interface Props {
  currentUser: ProfileRow;
  userLanguages: UserLanguageRow[];
  allInterests: InterestRow[];
  selectedInterestIds: string[];
  settings: UserSettingsRow;
  reports: ReportRow[];
  momentsCount?: number;
  partners?: PartnerProfile[];
  isEditingProfile?: boolean;
  onSetEditingProfile?: (editing: boolean) => void;
  onOpenMoments?: () => void;
  onOpenLearn?: () => void;
  onLogout?: () => Promise<void>;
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
  momentsCount = 0,
  partners = [],
  isEditingProfile,
  onSetEditingProfile,
  onOpenMoments,
  onOpenLearn,
  onLogout,
  onRefresh,
  onNotify,
}: Props) {
  const [localEditing, setLocalEditing] = useState(false);
  const editing = isEditingProfile !== undefined ? isEditingProfile : localEditing;
  const setEditing = (val: boolean) => {
    if (onSetEditingProfile) onSetEditingProfile(val);
    else setLocalEditing(val);
  };

  const [displayName, setDisplayName] = useState(currentUser.display_name);
  const [username, setUsername] = useState(currentUser.username);
  const [bio, setBio] = useState(currentUser.bio || '');
  const [countryCode, setCountryCode] = useState(currentUser.country_code || 'PK');
  const [birthDate, setBirthDate] = useState(currentUser.birth_date || '');
  const [visibility, setVisibility] = useState<'public' | 'private'>(currentUser.visibility);

  const [allowMessagesFrom, setAllowMessagesFrom] = useState(settings.allow_messages_from);
  const [readReceipts, setReadReceipts] = useState(settings.read_receipts);
  const [onlineVisible, setOnlineVisible] = useState(settings.online_status_visible);

  const [ext, setExt] = useState<ExtendedProfileFields>(DEFAULT_EXTENDED);
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showLangModal, setShowLangModal] = useState<'native' | 'learning' | null>(null);
  const [editingField, setEditingField] = useState<string | null>(null);

  const [newLangCode, setNewLangCode] = useState('zh');
  const [newLangProficiency, setNewLangProficiency] = useState<Proficiency>('beginner');
  const [saving, setSaving] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const storageKey = `hw_profile_ext_${currentUser.id}`;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        setExt({ ...DEFAULT_EXTENDED, ...(JSON.parse(saved) as Partial<ExtendedProfileFields>) });
      }
    } catch {
      // Ignore storage parse errors
    }
  }, [storageKey]);

  function updateExtended(patch: Partial<ExtendedProfileFields>) {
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
      onNotify('Profile updated!');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update profile.', true);
    } finally {
      setSaving(false);
    }
  }

  async function savePrivacySettings(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setSaving(true);
    try {
      await saveCoreProfile();
      const { error } = await supabase.from('user_settings').upsert({
        user_id: currentUser.id,
        allow_messages_from: allowMessagesFrom,
        read_receipts: readReceipts,
        online_status_visible: onlineVisible,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      setShowSettingsModal(false);
      onNotify('Privacy & safety settings saved!');
      await onRefresh();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save settings.', true);
    } finally {
      setSaving(false);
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

  function handleAvatarFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        updateExtended({ avatarUrl: reader.result });
        onNotify('Profile photo updated!');
      }
    };
    reader.readAsDataURL(file);
  }

  function handleRefreshGpsLocation() {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      onNotify('Geolocation is not supported in this browser.', true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coordsLabel = `${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)}`;
        updateExtended({ locationLabel: coordsLabel });
        onNotify('Location refreshed!');
      },
      () => onNotify('Unable to access GPS location.', true),
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  async function handleCopyHandle() {
    try {
      await navigator.clipboard.writeText(`@${username}`);
      onNotify(`Copied @${username} to clipboard!`);
    } catch {
      onNotify(`Handle: @${username}`);
    }
  }

  const country = getCountryInfo(countryCode);
  const nativeLangs = userLanguages.filter((l) => l.is_native);
  const learningLangs = userLanguages.filter((l) => !l.is_native);
  const zodiacSign = getZodiacSign(birthDate);
  const ageGroup = computeAgeGroup(birthDate);

  if (editing) {
    return (
      <div className="ht-edit-shell">
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={handleAvatarFileChange}
        />

        <div className="ht-edit-map-banner">
          <div className="ht-edit-map-grid" />
          <button
            type="button"
            className="ht-edit-back-btn"
            onClick={() => setEditing(false)}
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
            onClick={handleRefreshGpsLocation}
            title="Update GPS location"
            aria-label="Update location"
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
              title="Change photo"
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
                  <span style={{ fontSize: 13.5, color: '#8e8e98', width: 92, flexShrink: 0 }}>
                    Name
                  </span>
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
                  <button
                    type="button"
                    className="btn sm"
                    onClick={() => setEditingField('name')}
                  >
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
                        placeholder="Introduce yourself to language partners..."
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
                        <button
                          type="button"
                          className="btn sm"
                          onClick={() => setEditingField(null)}
                        >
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
                  {nativeLangs.length === 0 ? (
                    <span style={{ fontSize: 13, color: '#71717a' }}>None set</span>
                  ) : (
                    nativeLangs.map((ul) => {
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
                            style={{
                              border: 'none',
                              background: 'transparent',
                              color: '#8e8e98',
                              padding: 0,
                              display: 'inline-flex',
                            }}
                            title="Remove"
                          >
                            <Trash2 size={12} />
                          </button>
                        </span>
                      );
                    })
                  )}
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
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                  Add More Teaching Languages
                </span>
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
                            <span
                              key={d}
                              className={`ht-lang-dot ${d <= dots ? 'filled' : ''}`}
                            />
                          ))}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => removeLanguage(ul.language_code)}
                        style={{
                          border: 'none',
                          background: 'transparent',
                          color: '#8e8e98',
                          padding: 0,
                          display: 'inline-flex',
                        }}
                        title="Remove"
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
                <span style={{ fontSize: 13.5, fontWeight: 600 }}>
                  Add More Learning Languages
                </span>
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
              onClick={() => onNotify('VIP unlocks unlimited teaching & learning languages!')}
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
                    onChange={(e) => updateExtended({ hobbies: e.target.value })}
                    placeholder="Type hobbies (e.g. Reading, Gaming, Travel)..."
                  />
                  {allInterests.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {allInterests.map((item) => {
                        const active = selectedInterestIds.includes(item.id);
                        return (
                          <button
                            key={item.id}
                            type="button"
                            className={`ht-lang-pill ${active ? 'active' : ''}`}
                            onClick={() => toggleInterest(item.id)}
                          >
                            {item.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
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
                <span style={{ fontSize: 12.5, color: '#a1a1aa' }}>
                  {ext.placesToGo || 'Add'}
                </span>
              </div>

              {editingField === 'places' && (
                <div style={{ padding: '0 14px 12px' }}>
                  <input
                    value={ext.placesToGo}
                    onChange={(e) => updateExtended({ placesToGo: e.target.value })}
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
                  onChange={(e) => updateExtended({ mbti: e.target.value })}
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
                  onChange={(e) => updateExtended({ bloodType: e.target.value })}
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
                  onChange={(e) => updateExtended({ hometown: e.target.value })}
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
                  onChange={(e) => updateExtended({ occupation: e.target.value })}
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
                  onChange={(e) => updateExtended({ school: e.target.value })}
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
                <span style={{ fontSize: 13.5, color: '#8e8e98' }}>HelloTalk ID</span>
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
                      <button
                        type="button"
                        className="btn sm"
                        onClick={() => setEditingField('handle')}
                      >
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
                    style={{
                      width: 28,
                      height: 28,
                      background: '#7c5cff',
                      borderColor: '#7c5cff',
                      color: '#ffffff',
                    }}
                    onClick={handleRefreshGpsLocation}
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
                  onChange={(e) => updateExtended({ gender: e.target.value })}
                  style={{ width: 130, padding: '6px 8px', fontSize: 12.5 }}
                >
                  <option value="">Not set</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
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
            onClick={() => setShowPreviewModal(true)}
          >
            Preview
          </button>
          <button
            type="button"
            className="ht-edit-vip-btn"
            onClick={() => onNotify('VIP membership unlocks unlimited translations & boosts!')}
          >
            Get VIP
          </button>
        </div>

        {/* Add Language Modal */}
        {showLangModal && (
          <div className="ht-modal-backdrop" onClick={() => setShowLangModal(null)}>
            <div className="ht-modal-box" onClick={(e) => e.stopPropagation()}>
              <h3 style={{ marginTop: 0 }}>
                {showLangModal === 'native' ? 'Add Native Language' : 'Add Learning Language'}
              </h3>
              <form
                onSubmit={handleAddLanguage}
                style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
              >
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

        {/* Live Partner Preview Modal */}
        {showPreviewModal && (
          <div className="ht-modal-backdrop" onClick={() => setShowPreviewModal(false)}>
            <div className="ht-modal-box" onClick={(e) => e.stopPropagation()}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: 12,
                }}
              >
                <h3 style={{ margin: 0 }}>Partner Card Preview</h3>
                <button
                  type="button"
                  className="ht-tray-close"
                  onClick={() => setShowPreviewModal(false)}
                >
                  <X size={18} />
                </button>
              </div>
              <div className="ht-partner-row" style={{ borderRadius: 14, border: '1px solid rgba(255,255,255,0.08)' }}>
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
                  <p className="ht-partner-bio">{bio || 'Excited to practise languages!'}</p>
                  <div className="ht-status-pills">
                    <span className="ht-status-pill">Free to Chat</span>
                    {ext.mbti && <span className="ht-status-pill">{ext.mbti}</span>}
                    {zodiacSign !== 'Not set' && (
                      <span className="ht-status-pill">{zodiacSign}</span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="ht-me-shell">
      <header className="ht-me-topbar">
        <div className="ht-me-topbar-left">
          <span className="ht-coin-pill">
            <Sparkles size={12} /> HW 0
          </span>
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => onNotify('HelloWorld Store coming soon!')}
            aria-label="Store"
          >
            <Store size={19} />
          </button>
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => onNotify('My Bag is empty.')}
            aria-label="Bag"
          >
            <ShoppingBag size={19} />
          </button>
        </div>

        <div className="ht-me-topbar-right">
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={handleCopyHandle}
            aria-label="Share profile"
          >
            <Share2 size={18} />
          </button>
          <button
            type="button"
            className="ht-header-icon-btn"
            onClick={() => setShowSettingsModal(true)}
            aria-label="Settings"
          >
            <Settings size={19} />
          </button>
        </div>
      </header>

      <div className="ht-vip-banner">
        <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3 }}>
          Learn more about exclusive VIP privileges
        </div>
        <button
          type="button"
          className="ht-vip-banner-btn"
          onClick={() => onNotify('VIP privileges: unlimited translations, boosts & more!')}
        >
          View Now
        </button>
      </div>

      <div className="ht-me-profile-row" onClick={() => setEditing(true)}>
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
            <span className="ht-vip-discount-pill">
              <Crown size={11} /> VIP | 48% OFF <ChevronRight size={12} />
            </span>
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

          <div style={{ display: 'flex', gap: 14, marginTop: 6, fontSize: 12.5, color: '#a1a1aa' }}>
            <span>
              <b style={{ color: '#f5f7ff' }}>0</b> Following
            </span>
            <span>
              <b style={{ color: '#f5f7ff' }}>0</b> Followers
            </span>
          </div>
        </div>

        <ChevronRight size={20} color="#8e8e98" />
      </div>

      <div className="ht-me-stats-grid">
        <div className="ht-me-stat-card" onClick={() => onNotify('Keep practicing daily!')}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 18, fontWeight: 800 }}>
              <Flame size={18} color="#f97316" fill="#f97316" /> 1
            </div>
            <div style={{ fontSize: 12, color: '#a1a1aa', marginTop: 2 }}>Day Streak</div>
          </div>
          <Gift size={20} color="#a78bfa" />
        </div>

        <div
          className="ht-me-stat-card"
          onClick={() => onNotify('Upgrade to VIP to see who visited your profile!')}
        >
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
          <span style={{ textAlign: 'center', color: '#9ca3af' }}>✕</span>
          <span style={{ textAlign: 'center', color: '#6d28d9', fontWeight: 800 }}>✓</span>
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

        <button
          type="button"
          className="ht-vip-cta-btn"
          onClick={() => onNotify('VIP plan unlocks all features!')}
        >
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
        <button type="button" className="ht-course-item" onClick={() => onOpenLearn?.()}>
          <span className="ht-course-icon-box" style={{ background: '#ec4899' }}>
            <Users size={22} />
          </span>
          <span>1v1 Teacher</span>
        </button>
        <button type="button" className="ht-course-item" onClick={() => onOpenLearn?.()}>
          <span className="ht-course-icon-box" style={{ background: '#10b981' }}>
            <MessageCircle size={22} />
          </span>
          <span>1v1 Freetalk</span>
        </button>
        <button type="button" className="ht-course-item" onClick={() => onOpenLearn?.()}>
          <span className="ht-course-icon-box" style={{ background: '#0ea5e9' }}>
            <Sparkles size={22} />
          </span>
          <span>Language Ai</span>
        </button>
      </div>

      {/* Settings & Safety Modal */}
      {showSettingsModal && (
        <div className="ht-modal-backdrop" onClick={() => setShowSettingsModal(false)}>
          <div className="ht-modal-box" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <h3 style={{ margin: 0 }}>Settings &amp; Safety</h3>
              <button
                type="button"
                className="ht-tray-close"
                onClick={() => setShowSettingsModal(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={savePrivacySettings}
              style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
            >
              <div style={{ fontSize: 12.5, color: '#34d399', display: 'flex', gap: 6, alignItems: 'center' }}>
                <ShieldCheck size={15} />
                Age Cohort: {ageGroup === 'adult' ? '18+ Adult' : ageGroup === 'minor' ? '13–17 Minor' : 'Unverified'}
              </div>

              <label style={{ display: 'grid', gap: 6, fontSize: 13 }}>
                Profile Visibility
                <select
                  value={visibility}
                  onChange={(e) => setVisibility(e.target.value as 'public' | 'private')}
                >
                  <option value="public">Public (Visible in Find Partners)</option>
                  <option value="private">Private (Hidden from Discovery)</option>
                </select>
              </label>

              <label style={{ display: 'grid', gap: 6, fontSize: 13 }}>
                Who can message me
                <select
                  value={allowMessagesFrom}
                  onChange={(e) =>
                    setAllowMessagesFrom(e.target.value as 'everyone' | 'followers' | 'nobody')
                  }
                >
                  <option value="everyone">Verified cohort members</option>
                  <option value="followers">Connected partners only</option>
                  <option value="nobody">Nobody</option>
                </select>
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={readReceipts}
                  onChange={(e) => setReadReceipts(e.target.checked)}
                  style={{ width: 'auto' }}
                />
                Show read receipts
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                <input
                  type="checkbox"
                  checked={onlineVisible}
                  onChange={(e) => setOnlineVisible(e.target.checked)}
                  style={{ width: 'auto' }}
                />
                Show online status
              </label>

              <button type="submit" className="btn primary" disabled={saving}>
                {saving ? 'Saving…' : 'Save Settings'}
              </button>

              {onLogout && (
                <button
                  type="button"
                  className="btn"
                  onClick={() => void onLogout()}
                  style={{ color: '#f87171' }}
                >
                  <LogOut size={14} /> Log out
                </button>
              )}
            </form>

            {currentUser.is_admin && reports.length > 0 && (
              <div style={{ marginTop: 16, borderTop: '1px solid rgba(255,255,255,0.08)', paddingTop: 12 }}>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>
                  Admin Moderation ({reports.length})
                </div>
                <div style={{ display: 'grid', gap: 8, maxHeight: 160, overflowY: 'auto' }}>
                  {reports.map((rep) => (
                    <div
                      key={rep.id}
                      style={{
                        padding: 8,
                        borderRadius: 10,
                        background: '#26262c',
                        fontSize: 12,
                      }}
                    >
                      <div style={{ fontWeight: 700 }}>
                        {rep.reason} ({rep.status})
                      </div>
                      {rep.status === 'open' && (
                        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                          <button
                            type="button"
                            className="btn sm primary"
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
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
