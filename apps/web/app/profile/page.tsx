'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { supabase } from '../../lib/supabase';

export default function MyProfilePage() {
  const router = useRouter();

  useEffect(() => {
    if (!supabase) return;
    let cancelled = false;
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (cancelled) return;
      if (!user) {
        router.replace('/login');
        return;
      }
      router.replace(`/profile/${user.id}`);
    })();
    return () => {
      cancelled = true;
    };
  }, [router]);

  return (
    <main style={{ minHeight: '100dvh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
      <p style={{ color: '#8a8a8a', fontSize: 14 }}>Opening your profile…</p>
    </main>
  );
}
