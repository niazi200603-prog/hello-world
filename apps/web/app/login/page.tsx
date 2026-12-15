'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft, Facebook, Mail, X } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { asPostAuthClient, getPostAuthDestination } from '../../lib/authRedirect';
import HelloWorldLogo from '../../components/HelloWorldLogo';

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Forgot password Gmail OTP modal state
  const [showForgot, setShowForgot] = useState(false);
  const [otpStep, setOtpStep] = useState<'email' | 'code' | 'new-password'>('email');
  const [otpEmail, setOtpEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [otpStatus, setOtpStatus] = useState<string | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [otpBusy, setOtpBusy] = useState(false);

  // Persistent session: if a still-valid session already exists (the user
  // simply reopened the browser / PWA instead of logging out), skip the form
  // entirely and go straight to /dashboard or /onboarding. Middleware does
  // the same server-side; this covers client-side navigation here too.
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

  // Show errors bounced back from /auth/callback (failed OAuth code exchange).
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const message = params.get('message');
    if (message) {
      setErrorMsg(message);
      params.delete('error');
      params.delete('message');
      const query = params.toString();
      window.history.replaceState(null, '', query ? `${window.location.pathname}?${query}` : window.location.pathname);
    }
  }, []);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) return;
    setErrorMsg(null);
    setLoading(true);
    try {
      const cleanEmail = identifier.trim().toLowerCase();
      if (!cleanEmail.includes('@')) {
        throw new Error('Please enter your email address to log in.');
      }
      const { data, error } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });
      if (error) throw error;
      if (!data.user) throw new Error('Unable to log in. Please try again.');
      // Returning users (completed profile) go to /dashboard; new/incomplete
      // profiles go to /onboarding.
      const destination = await getPostAuthDestination(asPostAuthClient(supabase), data.user.id);
      router.refresh();
      router.push(destination);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to log in.');
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogleLogin() {
    if (!supabase) return;
    setErrorMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: `${window.location.origin}/auth/callback`,
      },
    });
    if (error) setErrorMsg(error.message);
  }

  async function handleFacebookLogin() {
    if (!supabase) return;
    setErrorMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'facebook',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setErrorMsg(error.message);
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !otpEmail.trim()) return;
    setOtpError(null);
    setOtpStatus(null);
    setOtpBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(otpEmail.trim(), {
        redirectTo: `${window.location.origin}/login`,
      });
      if (error) throw error;
      setOtpStatus('6-digit verification code sent to your Gmail!');
      setOtpStep('code');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Failed to send verification code.');
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || !otpCode.trim()) return;
    setOtpError(null);
    setOtpStatus(null);
    const code = otpCode.trim();
    if (!/^\d{6}$/.test(code)) {
      setOtpError('Please enter the 6-digit code sent to your email.');
      return;
    }
    setOtpBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp({
        email: otpEmail.trim(),
        token: code,
        type: 'recovery',
      });
      if (error) throw error;
      setOtpStatus('Code verified! Set your new password below.');
      setOtpStep('new-password');
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Invalid or expired 6-digit code.');
    } finally {
      setOtpBusy(false);
    }
  }

  async function handleSetNewPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || newPassword.length < 6) {
      setOtpError('Password must be at least 6 characters.');
      return;
    }
    setOtpError(null);
    setOtpBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      router.replace('/dashboard');
      router.refresh();
    } catch (err) {
      setOtpError(err instanceof Error ? err.message : 'Could not update password.');
    } finally {
      setOtpBusy(false);
    }
  }

  return (
    <main
      className="hw-onboard-shell"
      style={{
        justifyContent: 'space-between',
        background:
          'radial-gradient(120% 80% at 50% 0%, #4c1d95 0%, #2e1065 42%, #1a0633 78%, #12061f 100%)',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Link href="/" className="ht-header-icon-btn" aria-label="Back to welcome">
          <ChevronLeft size={24} />
        </Link>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <HelloWorldLogo size={26} />
          <span style={{ fontWeight: 800, fontSize: 16 }}>
            Hello <span style={{ color: '#FACC15' }}>World</span>
          </span>
        </div>
        <div style={{ width: 38 }} />
      </div>

      <div style={{ width: '100%', maxWidth: 420, margin: 'auto' }}>
        <h1 style={{ fontSize: 26, fontWeight: 800, margin: '0 0 6px' }}>Welcome back</h1>
        <p style={{ margin: '0 0 22px', color: '#8e8e98', fontSize: 14 }}>
          Log in to continue learning on Hello World.
        </p>

        {errorMsg && <div className="notice error">{errorMsg}</div>}

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <input
            type="email"
            autoComplete="email"
            placeholder="Email"
            value={identifier}
            onChange={(e) => setIdentifier(e.target.value)}
            required
          />
          <input
            type="password"
            autoComplete="current-password"
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />

          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <button
              type="button"
              onClick={() => {
                setShowForgot(true);
                setOtpStep('email');
                setOtpError(null);
                setOtpStatus(null);
                if (identifier.trim().includes('@')) setOtpEmail(identifier.trim());
              }}
              style={{
                border: 'none',
                background: 'transparent',
                color: '#a78bfa',
                fontSize: 13,
                fontWeight: 700,
                padding: 0,
              }}
            >
              Forgot Password?
            </button>
          </div>

          <button type="submit" className="hw-primary-pill-btn" disabled={loading}>
            {loading ? 'Logging in…' : 'Log In'}
          </button>
        </form>

        <div style={{ margin: '18px 0', textAlign: 'center', fontSize: 12, color: '#8e8e98' }}>
          OR
        </div>

        <button
          type="button"
          className="btn"
          style={{
            width: '100%',
            height: 46,
            borderRadius: 999,
            background: '#1c1c21',
            borderColor: 'rgba(255,255,255,0.12)',
            color: '#f5f7ff',
          }}
          onClick={handleGoogleLogin}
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
            borderColor: 'rgba(255,255,255,0.12)',
            color: '#ffffff',
            marginTop: 12,
          }}
          onClick={handleFacebookLogin}
        >
          <Facebook size={16} /> Continue with Facebook
        </button>

        <p style={{ textAlign: 'center', marginTop: 20, fontSize: 13.5, color: '#8e8e98' }}>
          New to Hello World?{' '}
          <Link href="/signup" style={{ color: '#ffffff', fontWeight: 800 }}>
            Join Hello World
          </Link>
        </p>
      </div>

      <div />

      {/* Gmail OTP Forgot Password Modal */}
      {showForgot && (
        <div className="ht-modal-backdrop" onClick={() => setShowForgot(false)}>
          <div className="ht-modal-box" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <h3 style={{ margin: 0 }}>
                {otpStep === 'email'
                  ? 'Reset Password'
                  : otpStep === 'code'
                    ? 'Enter 6-Digit Code'
                    : 'Set New Password'}
              </h3>
              <button
                type="button"
                className="ht-tray-close"
                onClick={() => setShowForgot(false)}
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            {otpError && <div className="notice error">{otpError}</div>}
            {otpStatus && <div className="notice success">{otpStatus}</div>}

            {otpStep === 'email' && (
              <form onSubmit={handleSendOtp} style={{ display: 'grid', gap: 12 }}>
                <p style={{ margin: 0, fontSize: 13, color: '#a1a1aa' }}>
                  Enter your Gmail / email address to receive a 6-digit verification code.
                </p>
                <input
                  type="email"
                  autoComplete="email"
                  placeholder="yourname@gmail.com"
                  value={otpEmail}
                  onChange={(e) => setOtpEmail(e.target.value)}
                  required
                />
                <button type="submit" className="hw-primary-pill-btn" disabled={otpBusy}>
                  {otpBusy ? 'Sending…' : 'Send 6-Digit Code'}
                </button>
              </form>
            )}

            {otpStep === 'code' && (
              <form onSubmit={handleVerifyOtp} style={{ display: 'grid', gap: 12 }}>
                <p style={{ margin: 0, fontSize: 13, color: '#a1a1aa' }}>
                  Enter the 6-digit code sent to <b>{otpEmail}</b>.
                </p>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="123456"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  required
                />
                <button type="submit" className="hw-primary-pill-btn" disabled={otpBusy}>
                  {otpBusy ? 'Verifying…' : 'Verify Code'}
                </button>
              </form>
            )}

            {otpStep === 'new-password' && (
              <form onSubmit={handleSetNewPassword} style={{ display: 'grid', gap: 12 }}>
                <input
                  type="password"
                  minLength={6}
                  placeholder="New password (min 6 chars)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                />
                <button type="submit" className="hw-primary-pill-btn" disabled={otpBusy}>
                  {otpBusy ? 'Updating…' : 'Save & Log In'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
