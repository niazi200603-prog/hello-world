'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import HelloWorldLogo from '../../components/HelloWorldLogo';

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase || password.length < 6) {
      setErrorMsg('Password must be at least 6 characters.');
      return;
    }
    setErrorMsg(null);
    setBusy(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
      router.replace('/dashboard');
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update password.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="hw-onboard-shell" style={{ justifyContent: 'space-between' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <Link href="/login" className="ht-header-icon-btn" aria-label="Back to login">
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
        <h1 style={{ fontSize: 24, fontWeight: 800, margin: '0 0 8px' }}>Set New Password</h1>
        <p style={{ margin: '0 0 18px', fontSize: 13.5, color: '#8e8e98' }}>
          Enter a new password for your Hello World account.
        </p>
        {errorMsg && <div className="notice error">{errorMsg}</div>}
        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 12 }}>
          <input
            type="password"
            minLength={6}
            placeholder="New password (min 6 chars)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <button type="submit" className="hw-primary-pill-btn" disabled={busy}>
            {busy ? 'Saving…' : 'Update Password'}
          </button>
        </form>
      </div>

      <div />
    </main>
  );
}
