interface BrandLogoProps {
  size?: number;
  showText?: boolean;
  stacked?: boolean;
  subtitle?: string;
}

export default function BrandLogo({
  size = 44,
  showText = true,
  stacked = false,
  subtitle,
}: BrandLogoProps) {
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: stacked ? 14 : 10,
        userSelect: 'none',
      }}
    >
      {/* Exact Globe Speech-Bubble Icon with Green Continents & 3 Yellow Rays */}
      <svg
        width={size}
        height={size}
        viewBox="0 0 120 120"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        style={{ flexShrink: 0, overflow: 'visible' }}
      >
        <defs>
          <radialGradient id="hwGlobeWater" cx="38%" cy="32%" r="68%">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="55%" stopColor="#0EA5E9" />
            <stop offset="100%" stopColor="#0369A1" />
          </radialGradient>
          <linearGradient id="hwLandGrad" x1="20" y1="22" x2="88" y2="96" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#A3E635" />
            <stop offset="100%" stopColor="#4ADE80" />
          </linearGradient>
          <clipPath id="hwBubbleClip">
            <path d="M56 16C31.7 16 12 34.4 12 57c0 10.3 4.1 19.7 10.9 26.9L18.2 103.5l21.3-6.6c5.2 1.4 10.8 2.1 16.5 2.1 24.3 0 44-18.4 44-41S80.3 16 56 16Z" />
          </clipPath>
        </defs>

        {/* Speech Bubble Base */}
        <path
          d="M56 16C31.7 16 12 34.4 12 57c0 10.3 4.1 19.7 10.9 26.9L18.2 103.5l21.3-6.6c5.2 1.4 10.8 2.1 16.5 2.1 24.3 0 44-18.4 44-41S80.3 16 56 16Z"
          fill="url(#hwGlobeWater)"
        />

        {/* Continents Clipped Inside the Globe Bubble */}
        <g clipPath="url(#hwBubbleClip)">
          {/* North & Central America */}
          <path
            d="M21 26c6-4 17-5 24-2 5 2 8 6 5 10-3 4-9 4-10 8-1 4 4 6 3 10-1 4-7 5-7 9 0 3 4 5 5 8 2 5-3 11-7 13-4 2-9-2-11-7-2-6 1-12-2-17-3-5-8-7-8-14 0-7 3-14 8-18Z"
            fill="url(#hwLandGrad)"
          />
          {/* South America */}
          <path
            d="M44 65c5-1 11 2 13 7 2 5-1 12-4 17-3 4-8 7-11 5-3-2-2-8-3-13-1-5-3-10 0-13 1-2 3-3 5-3Z"
            fill="url(#hwLandGrad)"
          />
          {/* Europe & Africa */}
          <path
            d="M67 24c7-2 16 0 21 5 4 4 6 10 4 15-2 4-7 5-9 9-2 4 3 9 2 14-1 6-6 12-11 13-5 1-9-4-10-9-1-5 2-10 0-15-2-4-7-6-7-11 0-5 5-9 6-14 1-3 1-6 4-7Z"
            fill="url(#hwLandGrad)"
          />
        </g>

        {/* Thick White Speech-Bubble Outline */}
        <path
          d="M56 16C31.7 16 12 34.4 12 57c0 10.3 4.1 19.7 10.9 26.9L18.2 103.5l21.3-6.6c5.2 1.4 10.8 2.1 16.5 2.1 24.3 0 44-18.4 44-41S80.3 16 56 16Z"
          stroke="#FFFFFF"
          strokeWidth="6.5"
          strokeLinejoin="round"
        />

        {/* Three Yellow Sparkle Rays (Top Right) */}
        <path
          d="M99 17L109 8M105 31L117 27M105 45L116 49"
          stroke="#FACC15"
          strokeWidth="6.5"
          strokeLinecap="round"
        />
      </svg>

      {/* Stacked or Inline Typography Matching the Image */}
      {showText &&
        (stacked ? (
          <span
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              lineHeight: 0.96,
              textAlign: 'left',
            }}
          >
            <span
              style={{
                fontWeight: 900,
                fontSize: Math.round(size * 0.56),
                color: '#FFFFFF',
                letterSpacing: '-0.03em',
                textShadow: '0 3px 10px rgba(0, 0, 0, 0.35)',
              }}
            >
              Hello
            </span>
            <span
              style={{
                fontWeight: 900,
                fontSize: Math.round(size * 0.56),
                color: '#FACC15',
                letterSpacing: '-0.03em',
                textShadow: '0 3px 10px rgba(0, 0, 0, 0.35)',
              }}
            >
              World
            </span>
            {subtitle && (
              <span
                style={{
                  marginTop: 5,
                  fontSize: Math.max(11, Math.round(size * 0.19)),
                  fontWeight: 700,
                  color: '#FFFFFF',
                  letterSpacing: '0.01em',
                }}
              >
                {subtitle}
              </span>
            )}
          </span>
        ) : (
          <span style={{ display: 'flex', flexDirection: 'column', lineHeight: 1.08 }}>
            <span style={{ fontWeight: 900, fontSize: 18, letterSpacing: '-0.02em', color: '#FFFFFF' }}>
              Hello <span style={{ color: '#FACC15' }}>World</span>
            </span>
            {subtitle && (
              <span style={{ fontSize: 10, fontWeight: 700, opacity: 0.8 }}>{subtitle}</span>
            )}
          </span>
        ))}
    </span>
  );
}
