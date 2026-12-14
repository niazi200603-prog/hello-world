interface BrandLogoProps {
  size?: number;
  showText?: boolean;
  subtitle?: string;
}

export default function BrandLogo({
  size = 34,
  showText = true,
  subtitle,
}: BrandLogoProps) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 10,
        userSelect: 'none',
      }}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0 }}
      >
        <defs>
          <linearGradient id="hwOcean" x1="10" y1="10" x2="50" y2="54" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#1D4ED8" />
          </linearGradient>
        </defs>

        <path
          d="M30 8C16.745 8 6 17.85 6 30c0 5.45 2.16 10.44 5.75 14.3L9.5 54.5l11.2-3.4C23.62 51.68 26.75 52 30 52c13.255 0 24-9.85 24-22S43.255 8 30 8Z"
          fill="url(#hwOcean)"
          stroke="#FFFFFF"
          strokeWidth="3.5"
          strokeLinejoin="round"
        />

        <path
          d="M21 17c3.5-1.2 8.2-.4 9.5 2.2 1.1 2.2-1.8 4.4-1.2 6.8.6 2.3 4.8 2.6 5.2 5.4.4 2.7-3.2 5.4-2.5 8.2.5 2 2.8 3.2 2.2 5.1-3.8 1.2-8.2.8-11.4-1.4-2.4-1.7-1.6-5.2-3.2-7.5-1.8-2.6-5.6-3.1-6.2-6.2-.7-3.8 3.4-11.2 7.6-12.6Z"
          fill="#4ADE80"
        />
        <path
          d="M38 18.5c3.2 1.4 6.4 4.8 7.1 8.4.5 2.5-1.5 4.8-3.5 5.4-2.1.6-4.4-.8-5.3-2.8-1-2.2.2-5.1-.5-7.4-.4-1.5-1.6-2.5.4-3.5.6-.3 1.2-.3 1.8-.1Z"
          fill="#4ADE80"
        />

        <path
          d="M52 10L57 6M55 17L61 15M55 24L60 26"
          stroke="#FACC15"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
      </svg>

      {showText && (
        <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.1 }}>
          <span style={{ fontWeight: 800, fontSize: 17, letterSpacing: '-0.02em' }}>
            Hello <span style={{ color: '#FACC15' }}>World</span>
          </span>
          {subtitle && (
            <span style={{ fontSize: 10, fontWeight: 600, opacity: 0.72 }}>{subtitle}</span>
          )}
        </span>
      )}
    </span>
  );
}
