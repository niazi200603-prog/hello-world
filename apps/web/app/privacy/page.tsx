import Link from 'next/link';
import HelloWorldLogo from '../../components/HelloWorldLogo';

export const metadata = {
  title: 'Privacy Policy — Hello World',
  description: 'Hello World privacy policy, including how to request deletion of your user data.',
};

const containerStyle = {
  width: '100%',
  maxWidth: 760,
  margin: '0 auto',
  padding: '48px 20px 64px',
} as const;
const headingStyle = { fontSize: 22, fontWeight: 800, margin: '36px 0 12px' } as const;
const paragraphStyle = { color: '#d4d4d8', fontSize: 15, lineHeight: 1.7, margin: '0 0 14px' } as const;
const listStyle = { color: '#d4d4d8', fontSize: 15, lineHeight: 1.7, paddingLeft: 22, margin: '0 0 14px' } as const;

export default function PrivacyPage() {
  return (
    <main
      style={{
        minHeight: '100dvh',
        background:
          'radial-gradient(120% 80% at 50% 0%, #4c1d95 0%, #2e1065 42%, #1a0633 78%, #12061f 100%)',
        color: '#f5f7ff',
      }}
    >
      <div style={containerStyle}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 28 }}>
          <HelloWorldLogo size={32} />
          <span style={{ fontSize: 20, fontWeight: 900 }}>
            Hello <span style={{ color: '#FACC15' }}>World</span>
          </span>
        </div>

        <h1 style={{ fontSize: 34, fontWeight: 900, lineHeight: 1.2, margin: '0 0 10px' }}>
          Privacy Policy
        </h1>
        <p style={{ ...paragraphStyle, color: '#a1a1aa' }}>Last updated: December 15, 2026</p>
        <p style={paragraphStyle}>
          Hello World (&ldquo;we&rdquo;, &ldquo;us&rdquo;, or &ldquo;our&rdquo;) helps people learn
          languages and connect with people around the world. This policy explains what personal
          information we collect, how we use it, and the choices you have — including how to delete
          your data.
        </p>

        <h2 style={headingStyle}>Information we collect</h2>
        <ul style={listStyle}>
          <li>
            <strong>Account information:</strong> your email address, password (stored securely by
            our authentication provider), display name, country or region, birth date, and gender
            when you provide them.
          </li>
          <li>
            <strong>Profile and preferences:</strong> your native language, the language you are
            learning, your proficiency level, and your profile photo.
          </li>
          <li>
            <strong>Sign-in information:</strong> if you sign in with Google or Facebook, we receive
            the information needed to create and secure your account, such as your name, email
            address, and profile identifier from that provider.
          </li>
          <li>
            <strong>Usage information:</strong> basic technical and usage data needed to operate,
            secure, and improve Hello World.
          </li>
        </ul>

        <h2 style={headingStyle}>How we use information</h2>
        <ul style={listStyle}>
          <li>To create your account and sign you in.</li>
          <li>To build your profile and match you for language practice.</li>
          <li>To provide, maintain, and improve Hello World.</li>
          <li>To communicate with you about your account and respond to support requests.</li>
          <li>To protect accounts and prevent abuse.</li>
        </ul>

        <h2 style={headingStyle}>Sharing</h2>
        <p style={paragraphStyle}>
          We do not sell your personal information. We share information only as needed to provide
          Hello World, for example with service providers that host our application and
          authentication, when required by law, or with your consent.
        </p>

        <h2 style={headingStyle}>Security and retention</h2>
        <p style={paragraphStyle}>
          We use appropriate technical and organizational measures to protect your information. We
          keep personal information only for as long as needed to provide Hello World, comply with
          legal obligations, resolve disputes, and enforce our agreements.
        </p>

        <section
          aria-labelledby="user-data-deletion"
          style={{
            marginTop: 40,
            padding: 24,
            borderRadius: 16,
            border: '1px solid rgba(255,255,255,0.16)',
            background: 'rgba(255,255,255,0.07)',
          }}
        >
          <h2 id="user-data-deletion" style={{ ...headingStyle, marginTop: 0 }}>
            User Data Deletion Instructions
          </h2>
          <p style={paragraphStyle}>
            You may request deletion of your Hello World account and personal data at any time. To
            request deletion:
          </p>
          <ol style={listStyle}>
            <li>
              Email us at{' '}
              <a href="mailto:privacy@helloworld.app" style={{ color: '#ffffff', fontWeight: 700 }}>
                privacy@helloworld.app
              </a>{' '}
              with the subject line <strong>&ldquo;Delete my Hello World data&rdquo;</strong>.
            </li>
            <li>
              Include the email address associated with your Hello World account. If you signed up
              or signed in with Facebook or Google, please include that sign-in email address as
              well.
            </li>
            <li>We may reply to confirm your identity and your deletion request before proceeding.</li>
            <li>
              After confirmation, we will delete your account and personal data, including profile
              information and language preferences, and complete the request within 30 days.
            </li>
          </ol>
          <p style={paragraphStyle}>
            Deletion is permanent and cannot be undone. Some information may be retained where
            required by law or for fraud prevention and security, and residual copies in backups are
            deleted in the normal backup cycle.
          </p>
          <p style={paragraphStyle}>
            If you signed in with Facebook, you can also remove Hello World from your Facebook
            account in Facebook <strong>Settings &rsaquo; Apps and Websites</strong>. Removing the
            app there revokes its access to your Facebook information, but it does not by itself
            delete your Hello World account data — please also submit a deletion request above so we
            can remove that data.
          </p>
        </section>

        <h2 style={headingStyle}>Your choices and rights</h2>
        <p style={paragraphStyle}>
          Depending on where you live, you may have rights to access, correct, export, object to,
          restrict, or delete your personal information. To exercise any of these rights, contact us
          at{' '}
          <a href="mailto:privacy@helloworld.app" style={{ color: '#ffffff', fontWeight: 700 }}>
            privacy@helloworld.app
          </a>
          .
        </p>

        <h2 style={headingStyle}>Children&apos;s privacy</h2>
        <p style={paragraphStyle}>
          Hello World is not directed to children under the applicable minimum age required by law,
          and we do not knowingly collect personal information from them.
        </p>

        <h2 style={headingStyle}>Changes to this policy</h2>
        <p style={paragraphStyle}>
          We may update this Privacy Policy from time to time. Updates will be posted on this page
          with a revised &ldquo;Last updated&rdquo; date.
        </p>

        <h2 style={headingStyle}>Contact us</h2>
        <p style={paragraphStyle}>
          Questions about this policy or your data? Contact us at{' '}
          <a href="mailto:privacy@helloworld.app" style={{ color: '#ffffff', fontWeight: 700 }}>
            privacy@helloworld.app
          </a>
          .
        </p>

        <p style={{ ...paragraphStyle, marginTop: 32 }}>
          <Link href="/" style={{ color: '#ffffff', fontWeight: 700 }}>
            ← Back to Hello World
          </Link>
        </p>
      </div>
    </main>
  );
}
