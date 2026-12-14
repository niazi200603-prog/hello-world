import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="auth-shell">
      <div className="auth-card" style={{ textAlign: 'center' }}>
        <span className="eyebrow">404</span>
        <h1>Page not found</h1>
        <p className="muted">The page you are looking for does not exist or has been moved.</p>
        <div style={{ marginTop: 24 }}>
          <Link className="btn primary" href="/">
            Return to HELLO WORLD
          </Link>
        </div>
      </div>
    </main>
  );
}
