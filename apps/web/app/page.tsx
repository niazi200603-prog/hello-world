'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { asPostAuthClient, getPostAuthDestination } from '../lib/authRedirect';
import BrandLogo from './components/BrandLogo';

const UI_LANGS = [
  { code: 'en', flag: '🇺🇸', label: 'English', headline: 'Talk to the World & Make Global Friends', cta: 'Join Hello World', loginPrompt: 'Already have an account?', loginLink: 'Log In' },
  { code: 'zh', flag: '🇨🇳', label: '中文', headline: '与世界对话，结交全球好友', cta: '加入 Hello World', loginPrompt: '已有账号？', loginLink: '登录' },
  { code: 'ur', flag: '🇵🇰', label: 'اردو', headline: 'دنیا سے بات کریں اور عالمی دوست بنائیں', cta: 'Hello World میں شامل ہوں', loginPrompt: 'پہلے سے اکاؤنٹ ہے؟', loginLink: 'لاگ ان کریں' },
  { code: 'ps', flag: '🇦🇫', label: 'پښتو', headline: 'له نړۍ سره خبرې وکړئ او نړیوال ملګري ومومئ', cta: 'Hello World ته ننوځئ', loginPrompt: 'دمخه حساب لرئ؟', loginLink: 'ننوتل' },
  { code: 'ar', flag: '🇸🇦', label: 'العربية', headline: 'تحدث مع العالم واصنع أصدقاء عالميين', cta: 'انضم إلى Hello World', loginPrompt: 'لديك حساب بالفعل؟', loginLink: 'تسجيل الدخول' },
];

const FLOATING_BUBBLES = [
  { text: 'こんにちは', initial: 'Y', flag: '🇯🇵', color: '#ec4899', align: 'flex-start' },
  { text: '你好', initial: 'L', flag: '🇨🇳', color: '#38bdf8', align: 'flex-end' },
  { text: '안녕하세요', initial: 'M', flag: '🇰🇷', color: '#10b981', align: 'flex-start' },
  { text: 'Hello!', initial: 'A', flag: '🇺🇸', color: '#7c5cff', align: 'flex-end' },
] as const;

export default function HomePage() {
  const router = useRouter();
  const [showSplash, setShowSplash] = useState(true);
  const [uiLangCode, setUiLangCode] = useState('en');
  const [langMenuOpen, setLangMenuOpen] = useState(false);

  useEffect(() => {
    let active = true;
    const timer = setTimeout(async () => {
      if (supabase) {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (active && session?.user) {
          const destination = await getPostAuthDestination(asPostAuthClient(supabase), session.user.id);
          if (active) router.replace(destination);
          return;
        }
      }
      if (active) setShowSplash(false);
    }, 1200);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [router]);

  if (showSplash) {
    return (
      <main
        style={{
          minHeight: '100dvh',
          background:
            'radial-gradient(120% 90% at 50% 0%, #4c1d95 0%, #2e1065 45%, #1a0633 78%, #12061f 100%)',
          color: '#f5f7ff',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 14,
        }}
      >
        <BrandLogo size={64} showText={false} />
        <div style={{ fontSize: 28, fontWeight: 900, letterSpacing: '-0.02em' }}>
          Hello <span style={{ color: '#FACC15' }}>World</span>
        </div>
      </main>
    );
  }

  const activeLang = UI_LANGS.find((l) => l.code === uiLangCode) || UI_LANGS[0];

  return (
    <main
      className="hw-welcome-shell"
      style={{
        background:
          'radial-gradient(120% 80% at 50% 0%, #4c1d95 0%, #2e1065 42%, #1a0633 78%, #12061f 100%)',
      }}
    >
      {/* Top-right language selector */}
      <div style={{ display: 'flex', justifyContent: 'flex-end', position: 'relative' }}>
        <button
          type="button"
          aria-label="Select UI language"
          aria-expanded={langMenuOpen}
          onClick={() => setLangMenuOpen((prev) => !prev)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '6px 12px',
            borderRadius: 999,
            border: '1px solid rgba(255,255,255,0.12)',
            background: 'rgba(28, 28, 33, 0.85)',
            color: '#f5f7ff',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          <span>{activeLang.flag}</span>
          <span>{activeLang.label}</span>
          <ChevronDown size={14} />
        </button>

        {langMenuOpen && (
          <div className="ht-header-menu" style={{ top: 'calc(100% + 6px)', right: 0 }}>
            {UI_LANGS.map((l) => (
              <button
                key={l.code}
                type="button"
                className="ht-header-menu-item"
                onClick={() => {
                  setUiLangCode(l.code);
                  setLangMenuOpen(false);
                }}
              >
                <span>{l.flag}</span>
                <span>{l.label}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Center floating multilingual chat bubbles */}
      <div
        style={{
          width: '100%',
          maxWidth: 400,
          margin: 'auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 14,
          padding: '20px 0',
        }}
      >
        {FLOATING_BUBBLES.map((b, i) => (
          <div key={b.text} style={{ display: 'flex', justifyContent: b.align }}>
            <div className="hw-floating-bubble" style={{ animationDelay: `${i * 0.45}s` }}>
              <div style={{ position: 'relative', width: 32, height: 32 }}>
                <div
                  style={{
                    width: 32,
                    height: 32,
                    borderRadius: '50%',
                    background: b.color,
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 13,
                    fontWeight: 800,
                  }}
                >
                  {b.initial}
                </div>
                <span
                  style={{
                    position: 'absolute',
                    left: -3,
                    bottom: -3,
                    fontSize: 12,
                    lineHeight: 1,
                  }}
                >
                  {b.flag}
                </span>
              </div>
              <span>{b.text}</span>
            </div>
          </div>
        ))}
      </div>

      {/* Bottom Hero */}
      <div style={{ width: '100%', maxWidth: 420, margin: '0 auto', textAlign: 'center' }}>
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
          <BrandLogo size={36} showText={false} />
          <span style={{ fontSize: 22, fontWeight: 900 }}>
            Hello <span style={{ color: '#FACC15' }}>World</span>
          </span>
        </div>

        <h1
          style={{
            margin: '0 0 20px',
            fontSize: 24,
            fontWeight: 800,
            lineHeight: 1.25,
            letterSpacing: '-0.02em',
          }}
        >
          {activeLang.headline}
        </h1>

        <Link href="/signup" className="hw-primary-pill-btn" style={{ textDecoration: 'none' }}>
          {activeLang.cta}
        </Link>

        <p style={{ margin: '16px 0 0', fontSize: 14, color: '#a1a1aa' }}>
          {activeLang.loginPrompt}{' '}
          <Link href="/login" style={{ color: '#ffffff', fontWeight: 800 }}>
            {activeLang.loginLink}
          </Link>
        </p>
      </div>
    </main>
  );
}
