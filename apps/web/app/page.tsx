import Link from 'next/link';
import BrandLogo from './components/BrandLogo';

export default function HomePage() {
  return (
    <main
      style={{
        minHeight: '100vh',
        background: 'radial-gradient(circle at top, rgba(56, 189, 248, 0.14), transparent 55%), #0e111a',
        color: '#f5f7ff',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 20,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 420,
          background: 'rgba(22, 27, 40, 0.88)',
          border: '1px solid rgba(255, 255, 255, 0.09)',
          borderRadius: 24,
          padding: '36px 28px',
          textAlign: 'center',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.45)',
        }}
      >
        {/* App Logo */}
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 18 }}>
          <BrandLogo size={54} showText={false} />
        </div>

        {/* Title & Tagline */}
        <h1
          style={{
            fontSize: 30,
            fontWeight: 800,
            margin: '0 0 8px',
            letterSpacing: '-0.02em',
          }}
        >
          Hello <span style={{ color: '#FACC15' }}>World</span>
        </h1>
        <p
          style={{
            fontSize: 16,
            color: 'rgba(245, 247, 255, 0.72)',
            margin: '0 0 28px',
          }}
        >
          Meet foreigners here
        </p>

        {/* Primary Auth Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <Link
            href="/signup"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 8,
              width: '100%',
              padding: '13px 18px',
              borderRadius: 999,
              background: '#FACC15',
              color: '#111827',
              fontWeight: 800,
              fontSize: 15,
              textDecoration: 'none',
            }}
          >
            Sign up with Email
          </Link>

          <Link
            href="/login"
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              padding: '13px 18px',
              borderRadius: 999,
              background: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid rgba(255, 255, 255, 0.14)',
              color: '#f5f7ff',
              fontWeight: 700,
              fontSize: 15,
              textDecoration: 'none',
            }}
          >
            Log in
          </Link>
        </div>

        <p
          style={{
            marginTop: 22,
            marginBottom: 0,
            fontSize: 12,
            color: 'rgba(245, 247, 255, 0.48)',
          }}
        >
          Practice languages · Make global friends
        </p>
      </div>
    </main>
  );
}
