/**
 * Small circular gender badge shown inline after the display name.
 * Blue `♂` circle for Male, pink `♀` circle for Female — never raw text.
 */
export type GenderValue = 'male' | 'female' | string | null | undefined;

export function normalizeGender(raw: GenderValue): 'male' | 'female' | null {
  if (!raw) return null;
  const lower = String(raw).toLowerCase();
  if (lower.startsWith('f')) return 'female';
  if (lower.startsWith('m')) return 'male';
  return null;
}

interface GenderBadgeProps {
  gender: GenderValue;
  className?: string;
}

export default function GenderBadge({ gender, className = '' }: GenderBadgeProps) {
  const normalized = normalizeGender(gender);
  if (!normalized) return null;

  const isMale = normalized === 'male';
  return (
    <span
      className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold leading-none text-white ${
        isMale ? 'bg-sky-500' : 'bg-pink-500'
      } ${className}`}
      aria-label={isMale ? 'Male' : 'Female'}
      title={isMale ? 'Male' : 'Female'}
    >
      {isMale ? '♂' : '♀'}
    </span>
  );
}
