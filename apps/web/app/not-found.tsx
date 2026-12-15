import HelloWorldLogo from '../components/HelloWorldLogo';

export const dynamic = 'force-dynamic';

export default function NotFound() {
  return (
    <main
      style={{
        minHeight: '100vh',
        background: '#0e111a',
        color: '#f5f7ff',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
        textAlign: 'center',
      }}
    >
      <HelloWorldLogo size={72} style={{ marginBottom: 16 }} />
      <h1 style={{ fontSize: 42, margin: '0 0 8px' }}>404</h1>
      <p style={{ opacity: 0.75, marginBottom: 20 }}>
        This page could not be found.
      </p>
      <a
        href="/"
        style={{
          padding: '10px 20px',
          borderRadius: 999,
          background: '#7c5cff',
          color: '#fff',
          fontWeight: 700,
          textDecoration: 'none',
        }}
      >
        Back to Hello World
      </a>
    </main>
  );
}
