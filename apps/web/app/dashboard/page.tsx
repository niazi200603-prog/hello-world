'use client';

import dynamic from 'next/dynamic';

const DashboardClient = dynamic(() => import('./DashboardClient'), {
  ssr: false,
  loading: () => (
    <main className="auth-shell">
      <div className="auth-card" style={{ textAlign: 'center' }}>
        <h2 style={{ margin: 0 }}>Loading Hello World…</h2>
      </div>
    </main>
  ),
});

export default function DashboardPage() {
  return <DashboardClient />;
}
