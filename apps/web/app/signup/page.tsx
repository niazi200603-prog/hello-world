'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Camera, Check, ChevronLeft, Facebook, Mail, Search, X } from 'lucide-react';
import {
  SUPPORTED_COUNTRIES,
  SUPPORTED_LANGUAGES,
  type Proficiency,
} from '@helloworld/shared';
import { supabase } from '../../lib/supabase';
import { asPostAuthClient, getPostAuthDestination } from '../../lib/authRedirect';
import { getCountryInfo, getLanguageInfo } from '../../lib/helpers';
import HelloWorldLogo from '../../components/HelloWorldLogo';

const NATIVE_QUICK_CODES = ['ur', 'en', 'zh', 'ps', 'ar'];
const LEARNING_QUICK_CODES = ['en', 'zh', 'ja', 'ko', 'es', 'fr', 'pt', 'de', 'it'];

const LEVEL_OPTIONS: { label: string; value: Proficiency; dots: number }[] = [
  { label: 'Beginner', value: 'beginner', dots: 1 },
  { label: 'Elementary', value: 'elementary', dots: 2 },
  { label: 'Intermediate', value: 'intermediate', dots: 3 },
  { label: 'Advanced', value: 'upper_intermediate', dots: 4 },
  { label: 'Proficient', value: 'advanced', dots: 5 },
];

function compressPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const max = 400;
        const scale = Math.max(img.width, img.height) > max ? max / Math.max(img.width, img.height) : 1;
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
        resolve(canvas.toDataURL('image/jpeg', 0.8));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Invalid image'));
    };
    img.src = objectUrl;
  });
}

export default function SignupPage() {
  const router = useRouter();
  const [step, setStep] = useState<number>(0); // 0 = Sign-up Method, 1..7 = Onboarding
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Onboarding state
  const [countrySearch, setCountrySearch] = useState('');
  const [countryCode, setCountryCode] = useState('PK');
  const [nativeLang, setNativeLang] = useState('ur');
  const [learningLang, setLearningLang] = useState('en');
  const [proficiency, setProficiency] = useState<Proficiency>('intermediate');
  const [fullName, setFullName] = useState('');
  const [birthday, setBirthday] = useState('');
  const [gender, setGender] = useState<'Male' | 'Female' | ''>('');
  const [avatarDataUrl, setAvatarDataUrl] = useState('');
  const [moreLangModal, setMoreLangModal] = useState<'native' | 'learning' | null>(null);
  const [langSearch, setLangSearch] = useState('');
  const [finishing, setFinishing] = useState(false);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Persistent session: an already signed-in user (returning after closing
  // the browser / PWA without logging out) is routed straight to /dashboard
  // or /onboarding instead of seeing the sign-up sheet again. Middleware
  // does the same server-side; this covers client-side navigation here too.
  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    (async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (cancelled || !session?.user) return;
      const destination = await getPostAuthDestination(asPostAuthClient(supabase), session.user.id);
      if (!cancelled) router.replace(destination);
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  async function handleSignupNext(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setErrorMsg(null);
    setAuthBusy(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: email.trim(),
        password,
      });
      if (error && !error.message.toLowerCase().includes('already registered')) {
        throw error;
      }
      // If a session was returned (email confirmation disabled, or an
      // already-registered user signed in via the existing-account path),
      // route by profile: completed users go straight to /dashboard instead
      // of re-walking the onboarding wizard. Otherwise (confirmation email
      // pending / brand-new user) continue into the wizard.
      if (data.session && data.user) {
        const destination = await getPostAuthDestination(asPostAuthClient(supabase), data.user.id);
        if (destination === '/dashboard') {
          router.refresh();
          router.push('/dashboard');
          return;
        }
      }
      setStep(1);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Sign up failed.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleGoogleSignup() {
    if (!supabase) return;
    setErrorMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setErrorMsg(error.message);
  }

  async function handleFacebookSignup() {
    if (!supabase) return;
    setErrorMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'facebook',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setErrorMsg(error.message);
  }

  async function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const compressed = await compressPhoto(file);
      setAvatarDataUrl(compressed);
    } catch {
      setErrorMsg('Could not process selected photo.');
    }
  }

  async function handleStartLearning() {
    if (!supabase) return;
    setErrorMsg(null);
    setFinishing(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (user) {
        const cleanName = fullName.trim() || 'Learner';
        const baseHandle =
          cleanName
            .toLowerCase()
            .replace(/[^a-z0-9]/g, '')
            .slice(0, 14) || 'learner';
        const generatedHandle = `${baseHandle}_${user.id.slice(0, 6)}`;

        await supabase.from('profiles').upsert({
          id: user.id,
          username: generatedHandle,
          display_name: cleanName,
          country_code: countryCode,
          birth_date: birthday || null,
          visibility: 'public',
          updated_at: new Date().toISOString(),
        });

        await supabase.from('user_languages').upsert(
          [
            {
              user_id: user.id,
              language_code: nativeLang,
              proficiency: 'native',
              is_native: true,
            },
            {
              user_id: user.id,
              language_code: learningLang,
              proficiency,
              is_native: false,
            },
          ],
          { onConflict: 'user_id,language_code' }
        );

        if (typeof window !== 'undefined') {
          const extKey = `hw_profile_ext_${user.id}`;
          window.localStorage.setItem(
            extKey,
            JSON.stringify({
              avatarUrl: avatarDataUrl,
              gender,
            })
          );
        }
      }

      router.replace('/dashboard');
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save onboarding profile.');
    } finally {
      setFinishing(false);
    }
  }

  // ===== STEP 0: SIGN-UP METHOD BOTTOM SHEET =====
  if (step === 0) {
    return (
      <main
        className="hw-welcome-shell"
        style={{
          justifyContent: 'flex-end',
          padding: 0,
          background:
            'radial-gradient(120% 80% at 50% 0%, #4c1d95 0%, #2e1065 42%, #1a0633 78%, #12061f 100%)',
        }}
      >
        <div
          style={{
            margin: 'auto 0 0',
            width: '100%',
            background: '#1c1c21',
            borderTopLeftRadius: 24,
            borderTopRightRadius: 24,
            borderTop: '1px solid rgba(255,255,255,0.1)',
            padding: '20px 20px calc(26px + env(safe-area-inset-bottom, 0px))',
          }}
        >
          <div style={{ maxWidth: 420, margin: '0 auto' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 18,
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <HelloWorldLogo size={24} />
                <h1 style={{ margin: 0, fontSize: 19, fontWeight: 800 }}>Sign-up Method</h1>
              </div>
              <Link href="/" className="ht-tray-close" aria-label="Close">
                <X size={20} />
              </Link>
            </div>

            {errorMsg && <div className="notice error">{errorMsg}</div>}

            <form onSubmit={handleSignupNext} style={{ display: 'grid', gap: 12 }}>
              <input
                type="email"
                placeholder="Email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <input
                type="password"
                minLength={6}
                placeholder="Password (min 6 characters)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button type="submit" className="hw-primary-pill-btn" disabled={authBusy}>
                {authBusy ? 'Creating account…' : 'Next'}
              </button>
            </form>

            <div style={{ margin: '14px 0', textAlign: 'center', fontSize: 12, color: '#8e8e98' }}>
              OR
            </div>

            <button
              type="button"
              className="btn"
              style={{
                width: '100%',
                height: 46,
                borderRadius: 999,
                background: '#26262c',
                borderColor: 'rgba(255,255,255,0.1)',
                color: '#f5f7ff',
              }}
              onClick={handleGoogleSignup}
            >
              <Mail size={16} /> Sign in with Google
            </button>

            <button
              type="button"
              className="btn"
              style={{
                width: '100%',
                height: 46,
                borderRadius: 999,
                background: '#1877f2',
                borderColor: 'rgba(255,255,255,0.1)',
                color: '#ffffff',
                marginTop: 12,
              }}
              onClick={handleFacebookSignup}
            >
              <Facebook size={16} /> Continue with Facebook
            </button>

            <p
              style={{
                margin: '16px 0 0',
                fontSize: 11.5,
                color: '#8e8e98',
                textAlign: 'center',
                lineHeight: 1.45,
              }}
            >
              By signing up, you agree to Hello World&apos;s Terms of Service and Privacy Policy.
            </p>
          </div>
        </div>
      </main>
    );
  }

  const countryInfo = getCountryInfo(countryCode);
  const nativeInfo = getLanguageInfo(nativeLang);
  const learningInfo = getLanguageInfo(learningLang);
  const selectedLevelObj = LEVEL_OPTIONS.find((l) => l.value === proficiency) || LEVEL_OPTIONS[2];

  const filteredCountries = SUPPORTED_COUNTRIES.filter(
    (c) =>
      !countrySearch.trim() ||
      c.name.toLowerCase().includes(countrySearch.toLowerCase()) ||
      c.code.toLowerCase().includes(countrySearch.toLowerCase())
  );

  return (
    <main
      className="hw-onboard-shell"
      style={{
        background:
          'radial-gradient(120% 80% at 50% 0%, #4c1d95 0%, #2e1065 42%, #1a0633 78%, #12061f 100%)',
      }}
    >
      {/* Top Back + Progress Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          maxWidth: 460,
          width: '100%',
          margin: '0 auto 18px',
        }}
      >
        <button
          type="button"
          className="ht-header-icon-btn"
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          aria-label="Back"
        >
          <ChevronLeft size={24} />
        </button>
        <div className="hw-onboard-progress-track">
          <div
            className="hw-onboard-progress-fill"
            style={{ width: `${Math.round((step / 7) * 100)}%` }}
          />
        </div>
        <span style={{ fontSize: 12, color: '#8e8e98', fontWeight: 700 }}>{step}/7</span>
      </div>

      <div style={{ maxWidth: 460, width: '100%', margin: '0 auto', flex: 1, display: 'flex', flexDirection: 'column' }}>
        {errorMsg && <div className="notice error">{errorMsg}</div>}

        {/* STEP 1: MY COUNTRY/REGION */}
        {step === 1 && (
          <>
            <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 12px' }}>My Country/Region</h1>
            <div style={{ position: 'relative', marginBottom: 12 }}>
              <Search size={15} color="#8e8e98" style={{ position: 'absolute', left: 12, top: 13 }} />
              <input
                style={{ paddingLeft: 36 }}
                placeholder="Search country..."
                value={countrySearch}
                onChange={(e) => setCountrySearch(e.target.value)}
              />
            </div>

            <div style={{ display: 'grid', gap: 8, flex: 1, overflowY: 'auto', maxHeight: '55dvh', marginBottom: 14 }}>
              {filteredCountries.map((c) => {
                const selected = c.code === countryCode;
                return (
                  <div
                    key={c.code}
                    className={`hw-onboard-card ${selected ? 'selected' : ''}`}
                    onClick={() => setCountryCode(c.code)}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <span style={{ fontSize: 22 }}>{c.flag}</span>
                      <span style={{ fontWeight: 700, fontSize: 15 }}>{c.name}</span>
                    </div>
                    {selected && <Check size={18} color="#7c5cff" />}
                  </div>
                );
              })}
            </div>

            <button type="button" className="hw-primary-pill-btn" onClick={() => setStep(2)}>
              Next
            </button>
          </>
        )}

        {/* STEP 2: MY NATIVE LANGUAGE */}
        {step === 2 && (
          <>
            <div className="hw-onboard-card selected" style={{ marginBottom: 16 }}>
              <span style={{ fontSize: 13, color: '#a1a1aa' }}>My Country/Region</span>
              <span style={{ fontWeight: 700 }}>
                {countryInfo.flag} {countryInfo.name}
              </span>
            </div>

            <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 6px' }}>My Native Language</h1>
            <p style={{ margin: '0 0 16px', fontSize: 13.5, color: '#8e8e98' }}>
              Select your native language or an official language of equal status
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 24 }}>
              {NATIVE_QUICK_CODES.map((code) => {
                const info = getLanguageInfo(code);
                return (
                  <button
                    key={code}
                    type="button"
                    className={`ht-lang-pill ${nativeLang === code ? 'active' : ''}`}
                    onClick={() => setNativeLang(code)}
                  >
                    <span>{info.flag}</span>
                    <span>{info.name}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className="ht-lang-pill"
                onClick={() => {
                  setLangSearch('');
                  setMoreLangModal('native');
                }}
              >
                Show more
              </button>
            </div>

            <div style={{ marginTop: 'auto' }}>
              <button type="button" className="hw-primary-pill-btn" onClick={() => setStep(3)}>
                Next
              </button>
            </div>
          </>
        )}

        {/* STEP 3: I'M LEARNING */}
        {step === 3 && (
          <>
            <div style={{ display: 'grid', gap: 8, marginBottom: 16 }}>
              <div className="hw-onboard-card selected">
                <span style={{ fontSize: 13, color: '#a1a1aa' }}>My Country/Region</span>
                <span style={{ fontWeight: 700 }}>
                  {countryInfo.flag} {countryInfo.name}
                </span>
              </div>
              <div className="hw-onboard-card selected">
                <span style={{ fontSize: 13, color: '#a1a1aa' }}>My Native Language</span>
                <span style={{ fontWeight: 700 }}>
                  {nativeInfo.flag} {nativeInfo.name}
                </span>
              </div>
            </div>

            <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 14px' }}>I&apos;m Learning</h1>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 24 }}>
              {LEARNING_QUICK_CODES.map((code) => {
                const info = getLanguageInfo(code);
                return (
                  <button
                    key={code}
                    type="button"
                    className={`ht-lang-pill ${learningLang === code ? 'active' : ''}`}
                    onClick={() => setLearningLang(code)}
                  >
                    <span>{info.flag}</span>
                    <span>{info.name}</span>
                  </button>
                );
              })}
              <button
                type="button"
                className="ht-lang-pill"
                onClick={() => {
                  setLangSearch('');
                  setMoreLangModal('learning');
                }}
              >
                Show more
              </button>
            </div>

            <div style={{ marginTop: 'auto' }}>
              <button type="button" className="hw-primary-pill-btn" onClick={() => setStep(4)}>
                Next
              </button>
            </div>
          </>
        )}

        {/* STEP 4: MY [LANGUAGE] LEVEL */}
        {step === 4 && (
          <>
            <div style={{ display: 'grid', gap: 8, marginBottom: 16 }}>
              <div className="hw-onboard-card selected">
                <span style={{ fontSize: 13, color: '#a1a1aa' }}>My Country/Region</span>
                <span style={{ fontWeight: 700 }}>
                  {countryInfo.flag} {countryInfo.name}
                </span>
              </div>
              <div className="hw-onboard-card selected">
                <span style={{ fontSize: 13, color: '#a1a1aa' }}>I&apos;m Learning</span>
                <span style={{ fontWeight: 700 }}>
                  {learningInfo.flag} {learningInfo.name}
                </span>
              </div>
            </div>

            <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 14px' }}>
              My {learningInfo.name} Level
            </h1>

            <div style={{ display: 'grid', gap: 8, marginBottom: 20 }}>
              {LEVEL_OPTIONS.map((lvl) => {
                const selected = proficiency === lvl.value;
                return (
                  <div
                    key={lvl.value}
                    className={`hw-onboard-card ${selected ? 'selected' : ''}`}
                    onClick={() => setProficiency(lvl.value)}
                  >
                    <span style={{ fontWeight: 700, fontSize: 15 }}>{lvl.label}</span>
                    <div className="ht-lang-dots" style={{ gap: 4 }}>
                      {[1, 2, 3, 4, 5].map((d) => (
                        <span
                          key={d}
                          className={`ht-lang-dot ${d <= lvl.dots ? 'filled' : ''}`}
                          style={{ width: 7, height: 7 }}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>

            <div style={{ marginTop: 'auto' }}>
              <button type="button" className="hw-primary-pill-btn" onClick={() => setStep(5)}>
                Next
              </button>
            </div>
          </>
        )}

        {/* STEP 5: LANGUAGE SUMMARY REVIEW */}
        {step === 5 && (
          <>
            <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 16px' }}>Language Summary</h1>
            <div style={{ display: 'grid', gap: 10, marginBottom: 24 }}>
              {[
                { label: 'My Country/Region', value: `${countryInfo.flag} ${countryInfo.name}` },
                { label: 'My Native Language', value: `${nativeInfo.flag} ${nativeInfo.name}` },
                { label: "I'm Learning", value: `${learningInfo.flag} ${learningInfo.name}` },
                { label: `My ${learningInfo.name} Level`, value: selectedLevelObj.label },
              ].map((item) => (
                <div key={item.label} className="hw-onboard-card selected">
                  <div>
                    <div style={{ fontSize: 12, color: '#a1a1aa' }}>{item.label}</div>
                    <div style={{ fontSize: 15, fontWeight: 700, marginTop: 2 }}>{item.value}</div>
                  </div>
                  <Check size={18} color="#7c5cff" />
                </div>
              ))}
            </div>

            <div style={{ marginTop: 'auto' }}>
              <button type="button" className="hw-primary-pill-btn" onClick={() => setStep(6)}>
                Next
              </button>
            </div>
          </>
        )}

        {/* STEP 6: PERSONAL INFO */}
        {step === 6 && (
          <>
            <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 6px' }}>Personal Info</h1>
            <p style={{ margin: '0 0 16px', fontSize: 13, color: '#8e8e98' }}>
              Authentic info helps us match you with partners in the right age cohort.
            </p>

            <div className="ht-edit-card" style={{ marginBottom: 16 }}>
              <div className="ht-edit-row">
                <span style={{ fontSize: 13.5, color: '#8e8e98', width: 84 }}>Name</span>
                <input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Your display name"
                  style={{ border: 'none', background: 'transparent', padding: '4px 0', textAlign: 'right' }}
                />
              </div>
              <div className="ht-edit-row">
                <span style={{ fontSize: 13.5, color: '#8e8e98', width: 84 }}>Birthday</span>
                <input
                  type="date"
                  value={birthday}
                  onChange={(e) => setBirthday(e.target.value)}
                  style={{ border: 'none', background: 'transparent', padding: '4px 0', width: 'auto' }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 24 }}>
              {(['Male', 'Female'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  className={`ht-lang-pill ${gender === g ? 'active' : ''}`}
                  style={{
                    justifyContent: 'center',
                    height: 44,
                    background: gender === g ? '#7c5cff' : '#1c1c21',
                    color: '#ffffff',
                  }}
                  onClick={() => setGender(g)}
                >
                  {g}
                </button>
              ))}
            </div>

            <div style={{ marginTop: 'auto' }}>
              <button
                type="button"
                className="hw-primary-pill-btn"
                disabled={!fullName.trim() || !birthday || !gender}
                onClick={() => setStep(7)}
              >
                Next
              </button>
            </div>
          </>
        )}

        {/* STEP 7: ADD A PROFILE PHOTO & FINISH */}
        {step === 7 && (
          <>
            <input
              ref={photoInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handlePhotoUpload}
            />

            <div style={{ textAlign: 'center', margin: '12px 0 24px' }}>
              <div
                style={{
                  position: 'relative',
                  width: 112,
                  height: 112,
                  margin: '0 auto 18px',
                  cursor: 'pointer',
                }}
                onClick={() => photoInputRef.current?.click()}
              >
                <div
                  style={{
                    width: 112,
                    height: 112,
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #10b981, #7c5cff)',
                    color: '#ffffff',
                    fontSize: 42,
                    fontWeight: 800,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}
                >
                  {avatarDataUrl ? (
                    <img
                      src={avatarDataUrl}
                      alt={fullName}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : (
                    (fullName.trim() || 'H')[0].toUpperCase()
                  )}
                </div>
                <span
                  style={{
                    position: 'absolute',
                    right: 2,
                    bottom: 2,
                    width: 34,
                    height: 34,
                    borderRadius: '50%',
                    background: '#7c5cff',
                    border: '3px solid #121216',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Camera size={16} />
                </span>
              </div>

              <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 10px' }}>
                Add a profile photo
              </h1>
              <div style={{ display: 'grid', gap: 4, fontSize: 13.5, color: '#a1a1aa' }}>
                <span>• Showing your face clearly</span>
                <span>• Using a recent photo</span>
              </div>
            </div>

            <div style={{ marginTop: 'auto' }}>
              <button
                type="button"
                className="hw-primary-pill-btn"
                disabled={finishing}
                onClick={handleStartLearning}
              >
                {finishing ? 'Starting…' : 'Start learning'}
              </button>
            </div>
          </>
        )}
      </div>

      {/* Show More Languages Modal */}
      {moreLangModal && (
        <div className="ht-modal-backdrop" onClick={() => setMoreLangModal(null)}>
          <div className="ht-modal-box" onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>Select Language</h3>
              <button type="button" className="ht-tray-close" onClick={() => setMoreLangModal(null)}>
                <X size={18} />
              </button>
            </div>
            <input
              placeholder="Search language..."
              value={langSearch}
              onChange={(e) => setLangSearch(e.target.value)}
              style={{ marginBottom: 10 }}
            />
            <div style={{ maxHeight: 280, overflowY: 'auto', display: 'grid', gap: 6 }}>
              {SUPPORTED_LANGUAGES.filter(
                (l) => !langSearch.trim() || l.name.toLowerCase().includes(langSearch.toLowerCase())
              ).map((l) => (
                <button
                  key={l.code}
                  type="button"
                  className="ht-header-menu-item"
                  onClick={() => {
                    if (moreLangModal === 'native') setNativeLang(l.code);
                    else setLearningLang(l.code);
                    setMoreLangModal(null);
                  }}
                >
                  <span>{l.flag}</span>
                  <span>{l.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
