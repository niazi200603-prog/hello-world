import Link from 'next/link';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Globe2,
  Languages,
  Lock,
  MessageCircle,
  Mic2,
  ShieldCheck,
  Sparkles,
  Users,
  Video,
} from 'lucide-react';

const features = [
  {
    icon: <Users size={20} />,
    title: 'Global Partner Discovery',
    body: 'Filter language exchange partners by native language, target language, country, and proficiency level.',
  },
  {
    icon: <MessageCircle size={20} />,
    title: 'Real-Time Chat & Corrections',
    body: 'Message partners in real time and send inline grammar and phrasing corrections with explanations.',
  },
  {
    icon: <BookOpen size={20} />,
    title: 'Personal Vocabulary Notebook',
    body: 'Save new words, translations, and example sentences directly from conversations and track mastery.',
  },
  {
    icon: <Languages size={20} />,
    title: 'Community Moments Feed',
    body: 'Share cultural moments, ask language questions, and receive helpful community corrections.',
  },
  {
    icon: <Mic2 size={20} />,
    title: 'Pronunciation & Voice Rooms',
    body: 'Built-in pronunciation practice tools and architecture prepared for LiveKit group voice rooms.',
  },
  {
    icon: <ShieldCheck size={20} />,
    title: 'Age-Aware Safety First',
    body: 'Strict minor/adult separation, instant user blocking, reporting, and private location protection.',
  },
];

export default function Home() {
  return (
    <main className="shell">
      <div className="container">
        <header className="nav">
          <Link className="brand" href="/">
            <span className="logo">
              <Globe2 size={21} />
            </span>
            HELLO WORLD
          </Link>
          <nav className="navlinks">
            <a href="#discover">Discover</a>
            <a href="#features">Features</a>
            <a href="#safety">Safety</a>
          </nav>
          <div className="actions">
            <Link className="btn" href="/login">
              Log in
            </Link>
            <Link className="btn primary" href="/signup">
              Get started
            </Link>
          </div>
        </header>

        <section className="hero" id="discover">
          <div>
            <span className="eyebrow">
              <Sparkles size={14} /> YOUR WORLD. YOUR WORDS.
            </span>
            <h1>
              Make the world
              <br />
              your <span className="gradient">classroom.</span>
            </h1>
            <p className="lead">
              Connect with native speakers across 190+ countries. Practise real conversations,
              exchange sentence corrections, build your vocabulary, and explore cultures safely.
            </p>
            <div className="heroactions">
              <Link className="btn primary" href="/signup">
                Start connecting <ArrowRight size={16} />
              </Link>
              <Link className="btn" href="/login">
                Open workspace
              </Link>
            </div>
            <div className="trust">
              <span>
                <CheckCircle2 size={14} color="#10b981" /> Free to join
              </span>
              <span>
                <Lock size={14} color="#a78bfa" /> Strict age-cohort safety
              </span>
              <span>
                <Globe2 size={14} color="#38bdf8" /> 19+ starter languages
              </span>
            </div>
          </div>

          <aside className="preview">
            <div className="previewtop">
              <b>Suggested language partners</b>
              <span className="tag">✦ Live Matching</span>
            </div>
            <div className="match">
              <div className="person">
                <div className="avatar">M</div>
                <div>
                  <b>Maya · 🇯🇵 Japan</b>
                  <small>Native Japanese · Learning English</small>
                </div>
              </div>
              <span className="tag emerald">98% match</span>
            </div>
            <div className="match">
              <div className="person">
                <div
                  className="avatar"
                  style={{ background: 'linear-gradient(135deg,#38bdf8,#6366f1)' }}
                >
                  Z
                </div>
                <div>
                  <b>Zain · 🇵🇰 Pakistan</b>
                  <small>Native Urdu · Learning Chinese</small>
                </div>
              </div>
              <span className="tag emerald">95% match</span>
            </div>
            <div className="match">
              <div className="person">
                <div
                  className="avatar"
                  style={{ background: 'linear-gradient(135deg,#f59e0b,#ef4444)' }}
                >
                  L
                </div>
                <div>
                  <b>Lucía · 🇪🇸 Spain</b>
                  <small>Native Spanish · Learning Arabic</small>
                </div>
              </div>
              <span className="tag">Great match</span>
            </div>
            <div
              style={{
                marginTop: 16,
                padding: 12,
                borderRadius: 14,
                background: 'rgba(16, 185, 129, 0.1)',
                border: '1px solid rgba(16, 185, 129, 0.25)',
                fontSize: 12.5,
                color: '#a7f3d0',
              }}
            >
              <b>Inline Correction Example:</b> &ldquo;I am agree with you&rdquo; →{' '}
              <b>&ldquo;I agree with you&rdquo;</b>
            </div>
          </aside>
        </section>

        <section className="section" id="features">
          <h2>Everything starts with a conversation.</h2>
          <p>Purpose-built tools for real language exchange, cultural discovery, and steady progress.</p>
          <div className="features">
            {features.map((f) => (
              <article className="feature" key={f.title}>
                <div className="featureicon">{f.icon}</div>
                <h3>{f.title}</h3>
                <p>{f.body}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="section" id="safety" style={{ paddingTop: 0 }}>
          <div className="safety-banner">
            <div>
              <h2 style={{ fontSize: 24 }}>Built-in safety &amp; age-aware protection.</h2>
              <p style={{ marginTop: 8, fontSize: 14.5 }}>
                HELLO WORLD enforces strict database-level security rules: minors (13–17) and adults
                (18+) are separated into safe cohorts, precise locations are never exposed, and
                one-click blocking and reporting are active from day one.
              </p>
            </div>
            <div className="safety-pills">
              <span className="tag emerald">Row-Level Security</span>
              <span className="tag emerald">Minor / Adult Isolation</span>
              <span className="tag">One-Click Block &amp; Report</span>
              <span className="tag">No Exact GPS Sharing</span>
              <span className="tag">Consent-Gated Calls</span>
            </div>
          </div>
        </section>

        <footer className="footer">
          <span>© {new Date().getFullYear()} HELLO WORLD — Global Language Exchange</span>
          <span>Talk · Learn · Connect</span>
        </footer>
      </div>
    </main>
  );
}
