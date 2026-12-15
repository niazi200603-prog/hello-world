import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './app/**/*.{ts,tsx}',
    './components/**/*.{ts,tsx}',
    './lib/**/*.{ts,tsx}',
  ],
  theme: {
    extend: {
      colors: {
        page: '#0F0F13',
        surface: '#1A1A22',
        raised: '#262630',
        primary: '#6C5CE7',
        'primary-deep': '#5B46F6',
        'primary-dark': '#3A2B9C',
        'tint-teal': '#132A2E',
        'tint-plum': '#2A152C',
        'tint-navy': '#182038',
      },
      keyframes: {
        htEq: {
          '0%, 100%': { transform: 'scaleY(0.35)' },
          '50%': { transform: 'scaleY(1)' },
        },
        htHeart: {
          '0%': { transform: 'translateY(0) scale(1)', opacity: '1' },
          '100%': { transform: 'translateY(-180px) scale(1.4)', opacity: '0' },
        },
        htFadeUp: {
          '0%': { opacity: '0', transform: 'translateY(10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
      },
      animation: {
        'ht-eq': 'htEq 0.9s ease-in-out infinite',
        'ht-heart': 'htHeart 3s ease-in infinite',
        'ht-fade-up': 'htFadeUp 0.35s ease-out both',
      },
    },
  },
  plugins: [],
};

export default config;
