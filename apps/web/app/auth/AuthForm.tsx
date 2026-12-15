'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import HelloWorldLogo from '../../components/HelloWorldLogo';
import { SUPPORTED_COUNTRIES } from '@helloworld/shared';
import { supabase } from '../../lib/supabase';
import { asPostAuthClient, getPostAuthDestination } from '../../lib/authRedirect';

export default function AuthForm({ mode }: { mode: 'login' | 'signup' | 'reset' }) {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [countryCode, setCountryCode] = useState('PK');
  const [birthDate, setBirthDate] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  const isSignup = mode === 'signup';
  const isReset = mode === 'reset';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setMessage('');
    setIsError(false);

    if (!supabase) {
      setIsError(true);
      setMessage(
        'Supabase is not connected yet. Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY in your environment variables.'
      );
      return;
    }

    if (isSignup && birthDate) {
      const dob = new Date(birthDate);
      const age = Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
      if (age < 13) {
        setIsError(true);
        setMessage('You must be at least 13 years old to create an account on HELLO WORLD.');
        return;
      }
    }

    setBusy(true);
    try {
      if (isReset) {
        const redirectTo =
          typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined;
        const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
        if (error) throw error;
        setMessage('Password reset instructions have been sent to your email address.');
      } else if (isSignup) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: {
            data: {
              display_name: displayName.trim(),
              username: username.trim().toLowerCase(),
              country_code: countryCode,
              birth_date: birthDate || null,
            },
          },
        });
        if (error) throw error;
        if (data.session && data.user) {
          const destination = await getPostAuthDestination(asPostAuthClient(supabase), data.user.id);
          setMessage('Welcome to HELLO WORLD! Opening your workspace…');
          router.refresh();
          router.push(destination);
        } else {
          setMessage(
            'Account created! Please check your email inbox to confirm your address, then log in.'
          );
        }
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        if (!data.user) throw new Error('Unable to log in. Please try again.');
        const destination = await getPostAuthDestination(asPostAuthClient(supabase), data.user.id);
        router.refresh();
        router.push(destination);
      }
    } catch (err) {
      setIsError(true);
      setMessage(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-card">
        <Link
          href="/"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontWeight: 800,
            letterSpacing: '0.04em',
            textDecoration: 'none',
            color: 'inherit',
          }}
        >
          <HelloWorldLogo size={28} />
          HELLO WORLD
        </Link>

        <span className="eyebrow">YOUR WORLD. YOUR WORDS.</span>
        <h1>
          {isReset
            ? 'Reset password'
            : isSignup
              ? 'Create your account'
              : 'Welcome back'}
        </h1>
        <p className="muted">
          {isReset
            ? 'Enter your email and we will send you a secure recovery link.'
            : isSignup
              ? 'Join learners worldwide and start practising languages safely.'
              : 'Sign in to continue your language exchange.'}
        </p>

        <form onSubmit={submit} className="auth-form">
          {isSignup && (
            <>
              <div className="form-row">
                <label>
                  Display name
                  <input
                    required
                    minLength={1}
                    maxLength={60}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Zeeshan"
                  />
                </label>
                <label>
                  Username
                  <input
                    required
                    minLength={3}
                    maxLength={24}
                    pattern="[A-Za-z0-9_]+"
                    title="Letters, numbers, and underscores only (3-24 characters)"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. zeeshan_dev"
                  />
                </label>
              </div>

              <div className="form-row">
                <label>
                  Country / Region
                  <select
                    value={countryCode}
                    onChange={(e) => setCountryCode(e.target.value)}
                  >
                    {SUPPORTED_COUNTRIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.flag} {c.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Date of birth (for safety)
                  <input
                    required
                    type="date"
                    max={new Date().toISOString().split('T')[0]}
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                  />
                </label>
              </div>
            </>
          )}

          <label>
            Email address
            <input
              required
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
            />
          </label>

          {!isReset && (
            <label>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Password</span>
                {!isSignup && (
                  <Link
                    href="/reset-password"
                    style={{ color: '#a78bfa', fontSize: 12, textDecoration: 'none' }}
                  >
                    Forgot password?
                  </Link>
                )}
              </div>
              <input
                required
                type="password"
                minLength={8}
                autoComplete={isSignup ? 'new-password' : 'current-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
            </label>
          )}

          <button className="btn primary full" disabled={busy}>
            {busy
              ? 'Please wait…'
              : isReset
                ? 'Send reset link'
                : isSignup
                  ? 'Create free account'
                  : 'Log in'}
          </button>
        </form>

        {message && (
          <p className={`notice ${isError ? 'error' : 'success'}`} role="status">
            {message}
          </p>
        )}

        <p className="auth-switch">
          {isReset ? (
            <>
              Remembered your password? <Link href="/login">Back to log in</Link>
            </>
          ) : isSignup ? (
            <>
              Already have an account? <Link href="/login">Log in</Link>
            </>
          ) : (
            <>
              New to HELLO WORLD? <Link href="/signup">Create an account</Link>
            </>
          )}
        </p>

        <p className="tiny">
          Your date of birth is never shown publicly—it is used solely to keep minor (13–17) and
          adult (18+) communities separated safely.
        </p>
      </div>
    </main>
  );
}
