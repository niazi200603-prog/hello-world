import { useId, type CSSProperties } from 'react';

interface HelloWorldLogoProps {
  /** Rendered width/height in px (square). Defaults to 40. */
  size?: number;
  className?: string;
  style?: CSSProperties;
}

/**
 * Hello World app icon as inline SVG — the same artwork as
 * `apps/web/public/logo.svg` / `apps/web/app/icon.svg`:
 * blue→purple squircle, tilted sky-blue globe with a golden orbital
 * ring, a white speech bubble reading “Hello / World”, and small
 * yellow / coral typing bubbles.
 */
export default function HelloWorldLogo({ size = 40, className, style }: HelloWorldLogoProps) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const bg = `hw-${uid}-bg`;
  const glow = `hw-${uid}-glow`;
  const clip = `hw-${uid}-clip`;
  const globeClip = `hw-${uid}-globeclip`;
  const shadow = `hw-${uid}-shadow`;
  const soft = `hw-${uid}-soft`;
  const titleId = `hw-${uid}-title`;

  return (
    <svg
      viewBox="0 0 512 512"
      width={size}
      height={size}
      className={className}
      style={{ flexShrink: 0, display: 'block', ...style }}
      role="img"
      aria-labelledby={titleId}
    >
      <title id={titleId}>Hello World</title>
      <defs>
        <linearGradient id={bg} x1="0" y1="0" x2="512" y2="512" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#0084FF" />
          <stop offset="0.52" stopColor="#1D4ED8" />
          <stop offset="1" stopColor="#7C3AED" />
        </linearGradient>
        <radialGradient id={glow} cx="256" cy="190" r="340" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.22" />
          <stop offset="0.55" stopColor="#FFFFFF" stopOpacity="0.06" />
          <stop offset="1" stopColor="#FFFFFF" stopOpacity="0" />
        </radialGradient>
        <clipPath id={clip}>
          <rect x="0" y="0" width="512" height="512" rx="110" />
        </clipPath>
        <clipPath id={globeClip}>
          <circle cx="256" cy="252" r="148" />
        </clipPath>
        <filter id={shadow} x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="12" stdDeviation="12" floodColor="#0A1D56" floodOpacity="0.32" />
        </filter>
        <filter id={soft} x="-60%" y="-60%" width="220%" height="220%">
          <feDropShadow dx="0" dy="6" stdDeviation="7" floodColor="#0A1D56" floodOpacity="0.28" />
        </filter>
      </defs>
      <rect x="0" y="0" width="512" height="512" rx="110" fill={`url(#${bg})`} />
      <g clipPath={`url(#${clip})`}>
        <rect x="0" y="0" width="512" height="512" fill={`url(#${glow})`} />
        <g fill="#0B2FA0" opacity="0.22">
          <path d="M28 84c22-26 58-30 78-12 14 13 30 10 38 24 7 13-4 24-14 36-12 14-8 26-22 34-16 9-38 4-52-8-6-5-16-4-24-10C16 136 14 104 28 84z" />
          <path d="M404 372c16-18 44-22 60-10 12 9 26 8 30 20 3 11-6 18-12 28-8 12-6 22-18 28-14 7-32 2-42-8-5-5-14-4-20-9-10-9-8-34 2-49z" />
          <path d="M318 44c14-12 38-14 50-4s18 22 10 32c-6 8-18 8-24 16-5 7-2 14-10 19-10 6-24 2-30-6s-10-8-14-16c-5-11 4-32 18-41z" />
          <path d="M56 396c12-10 32-12 42-4 8 6 16 6 20 14 4 9-2 16-8 22-6 7-6 14-14 18-10 5-24 0-28-7-3-5-10-5-13-10-6-9-6-25 1-33z" />
          <ellipse cx="452" cy="92" rx="34" ry="20" />
          <ellipse cx="72" cy="296" rx="26" ry="15" />
          <ellipse cx="470" cy="250" rx="22" ry="13" />
        </g>
        <g fill="none" stroke="#0B2FA0" strokeWidth="3" opacity="0.16">
          <circle cx="96" cy="118" r="46" />
          <circle cx="438" cy="398" r="52" />
          <circle cx="430" cy="84" r="30" />
        </g>
        <path d="M84 300 C96 168 214 84 352 104 C404 112 444 134 466 168" fill="none" stroke="#FACC15" strokeWidth="15" strokeLinecap="round" />
        <path d="M84 300 C96 168 214 84 352 104 C404 112 444 134 466 168" fill="none" stroke="#FDE68A" strokeWidth="5" strokeLinecap="round" opacity="0.55" />
        <g transform="rotate(-12 256 252)">
          <circle cx="256" cy="252" r="148" fill="#38BDF8" />
          <g clipPath={`url(#${globeClip})`} fill="#F0F9FF">
            <path d="M142 176c18-26 52-34 74-20 16 10 14 26 4 38-12 14-12 26-28 32-20 8-38 2-50-12-10-12-8-26 0-38z" />
            <path d="M182 252c14-10 30-6 38 6 6 10 4 24-4 34-10 12-10 24-22 30-12 6-26 0-32-12-8-16 2-48 20-58z" />
            <path d="M296 150c20-12 48-8 62 8 12 14 10 30-2 40-14 12-14 26-30 30-18 4-36-6-42-22-6-18-2-44 12-56z" />
            <path d="M302 246c16-8 36-2 44 12 6 12 2 26-8 36-12 11-12 24-26 30-14 6-30-2-36-16-8-18 4-52 26-62z" />
            <path d="M238 142c10-8 26-8 34 0 7 7 8 16 2 22-7 7-6 14-16 18-11 4-24-2-28-12-4-10 0-22 8-28z" />
          </g>
          <g clipPath={`url(#${globeClip})`} fill="none" stroke="#FFFFFF" strokeWidth="4" opacity="0.4">
            <ellipse cx="256" cy="252" rx="72" ry="148" />
            <ellipse cx="256" cy="252" rx="122" ry="148" />
            <path d="M108 252h296M138 176h236M138 328h236" />
          </g>
        </g>
        <path d="M78 282 C104 372 190 424 292 420" fill="none" stroke="#FACC15" strokeWidth="15" strokeLinecap="round" />
        <path d="M78 282 C104 372 190 424 292 420" fill="none" stroke="#FDE68A" strokeWidth="5" strokeLinecap="round" opacity="0.55" />
        <g stroke="#FACC15" strokeLinecap="round">
          <path d="M402 66 L424 112" strokeWidth="12" />
          <path d="M444 104 L462 140" strokeWidth="9" />
        </g>
        <g filter={`url(#${shadow})`}>
          <path d="M164 168 H348 A48 48 0 0 1 396 216 V296 A48 48 0 0 1 348 344 H232 L176 394 L188 344 H164 A48 48 0 0 1 116 296 V216 A48 48 0 0 1 164 168 Z" fill="#FFFFFF" />
        </g>
        <text x="256" y="240" textAnchor="middle" fontFamily="'Arial Rounded MT Bold','Nunito','Poppins',Arial,Helvetica,sans-serif" fontSize="62" fontWeight="900" letterSpacing="-1" fill="#0A1D56">
          Hello
        </text>
        <text x="256" y="308" textAnchor="middle" fontFamily="'Arial Rounded MT Bold','Nunito','Poppins',Arial,Helvetica,sans-serif" fontSize="62" fontWeight="900" letterSpacing="-1" fill="#0057FF">
          World
        </text>
        <path d="M198 322 Q256 350 314 322" fill="none" stroke="#F59E0B" strokeWidth="10" strokeLinecap="round" />
        <g filter={`url(#${soft})`}>
          <path d="M92 96 H164 A26 26 0 0 1 190 122 V142 A26 26 0 0 1 164 168 H120 L92 198 L100 168 H92 A26 26 0 0 1 66 142 V122 A26 26 0 0 1 92 96 Z" fill="#FBBF24" />
        </g>
        <g fill="#FFFFFF">
          <circle cx="102" cy="132" r="9" />
          <circle cx="128" cy="132" r="9" />
          <circle cx="154" cy="132" r="9" />
        </g>
        <g filter={`url(#${soft})`}>
          <path d="M348 306 H426 A26 26 0 0 1 452 332 V356 A26 26 0 0 1 426 382 H412 L438 412 L398 382 H348 A26 26 0 0 1 322 356 V332 A26 26 0 0 1 348 306 Z" fill="#FB5672" />
        </g>
        <g fill="#FFFFFF">
          <circle cx="362" cy="344" r="9" />
          <circle cx="388" cy="344" r="9" />
          <circle cx="414" cy="344" r="9" />
        </g>
      </g>
    </svg>
  );
}
