'use client';

/**
 * Circular avatar used across Profile / Voice Rooms / Live / Calls.
 *
 * - If `avatarUrl` exists, the image is shown.
 * - Otherwise a clean initial-letter fallback renders the first uppercase
 *   letter of the display name (e.g. `A` for Ahmad) on a rich indigo/slate
 *   gradient — never a broken image or raw HTML.
 * - A small circular country flag badge is pinned at `bottom-0 left-0`.
 */
interface AvatarProps {
  name: string;
  avatarUrl?: string | null;
  countryFlag?: string | null;
  /** Diameter in px (80 for the profile header, 72 for live cards, …). */
  size?: number;
  className?: string;
  flagClassName?: string;
}

export default function Avatar({
  name,
  avatarUrl,
  countryFlag,
  size = 40,
  className = '',
  flagClassName = '',
}: AvatarProps) {
  const initial = (name?.trim()?.slice(0, 1) || '?').toUpperCase();
  const flagSize = Math.max(16, Math.round(size * 0.32));

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center rounded-full ${className}`}
      style={{ width: size, height: size }}
      aria-hidden={!avatarUrl}
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt={name}
          className="h-full w-full rounded-full object-cover"
          style={{ width: size, height: size }}
        />
      ) : (
        <span
          className="flex items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 via-slate-700 to-slate-900 font-bold text-white shadow-inner"
          style={{ width: size, height: size, fontSize: Math.max(13, Math.round(size * 0.4)) }}
          aria-label={name}
        >
          {initial}
        </span>
      )}
      {countryFlag ? (
        <span
          className={`absolute bottom-0 left-0 flex items-center justify-center rounded-full border-2 border-[#0F0F13] bg-[#1A1A22] leading-none ${flagClassName}`}
          style={{ width: flagSize, height: flagSize, fontSize: Math.max(9, Math.round(flagSize * 0.58)) }}
          aria-hidden="true"
        >
          {countryFlag}
        </span>
      ) : null}
    </span>
  );
}
