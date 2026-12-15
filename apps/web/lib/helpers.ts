import {
  SUPPORTED_COUNTRIES,
  SUPPORTED_LANGUAGES,
  PROFICIENCY_LABELS,
  type Proficiency,
  type AgeGroup,
} from '@helloworld/shared';

export function getLanguageInfo(code?: string | null) {
  if (!code) return { code: 'en', name: 'Unknown', nativeName: '', flag: '🌐' };
  return (
    SUPPORTED_LANGUAGES.find((l) => l.code === code.toLowerCase()) || {
      code,
      name: code.toUpperCase(),
      nativeName: code,
      flag: '🌐',
    }
  );
}

export function getCountryInfo(code?: string | null) {
  if (!code) return { code: '', name: 'Global', flag: '🌍' };
  return (
    SUPPORTED_COUNTRIES.find((c) => c.code === code.toUpperCase()) || {
      code,
      name: code.toUpperCase(),
      flag: '🌍',
    }
  );
}

export function getProficiencyLabel(level?: string | null) {
  if (!level) return 'Learner';
  return PROFICIENCY_LABELS[level as Proficiency] || level;
}

export function computeAgeGroup(birthDate?: string | null): AgeGroup {
  if (!birthDate) return 'unverified';
  const dob = new Date(birthDate);
  if (Number.isNaN(dob.getTime())) return 'unverified';
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) {
    age--;
  }
  if (age < 13) return 'unverified';
  if (age < 18) return 'minor';
  return 'adult';
}

/** Country code → IANA timezone, used for the live local-time badge on profiles. */
export const COUNTRY_TIMEZONES: Record<string, string> = {
  PK: 'Asia/Karachi',
  US: 'America/New_York',
  GB: 'Europe/London',
  CA: 'America/Toronto',
  CN: 'Asia/Shanghai',
  JP: 'Asia/Tokyo',
  KR: 'Asia/Seoul',
  ES: 'Europe/Madrid',
  MX: 'America/Mexico_City',
  FR: 'Europe/Paris',
  DE: 'Europe/Berlin',
  IT: 'Europe/Rome',
  BR: 'America/Sao_Paulo',
  SA: 'Asia/Riyadh',
  AE: 'Asia/Dubai',
  TR: 'Europe/Istanbul',
  IN: 'Asia/Kolkata',
  BD: 'Asia/Dhaka',
  ID: 'Asia/Jakarta',
  RU: 'Europe/Moscow',
  NL: 'Europe/Amsterdam',
  IR: 'Asia/Tehran',
  AF: 'Asia/Kabul',
  AU: 'Australia/Sydney',
};

/** Live local time in the profile owner's country, e.g. `12:43am`. */
export function getCountryLocalTime(countryCode?: string | null): string {
  const tz = countryCode ? COUNTRY_TIMEZONES[countryCode.toUpperCase()] : undefined;
  const format = (timeZone?: string) =>
    new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
      ...(timeZone ? { timeZone } : {}),
    })
      .format(new Date())
      .toLowerCase()
      .replace(/\s+/g, '');
  try {
    return format(tz);
  } catch {
    return format(undefined);
  }
}

export function getAge(birthDate?: string | null): number | null {
  if (!birthDate) return null;
  const dob = new Date(birthDate);
  if (Number.isNaN(dob.getTime())) return null;
  const now = new Date();
  let age = now.getFullYear() - dob.getFullYear();
  const m = now.getMonth() - dob.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < dob.getDate())) age--;
  return age >= 0 ? age : null;
}

/** Zodiac sign name without the emoji glyph, or null when no birthday. */
export function getZodiacName(dateStr?: string | null): string | null {
  const full = getZodiacSign(dateStr);
  if (full === 'Not set') return null;
  return full.replace(/\s*[♈♉♊♋♌♍♎♏♐♑♒♓]\s*$/, '').trim();
}

export function getZodiacSign(dateStr?: string | null): string {
  if (!dateStr) return 'Not set';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return 'Not set';
  const day = d.getUTCDate();
  const month = d.getUTCMonth() + 1;
  if ((month === 3 && day >= 21) || (month === 4 && day <= 19)) return 'Aries ♈';
  if ((month === 4 && day >= 20) || (month === 5 && day <= 20)) return 'Taurus ♉';
  if ((month === 5 && day >= 21) || (month === 6 && day <= 20)) return 'Gemini ♊';
  if ((month === 6 && day >= 21) || (month === 7 && day <= 22)) return 'Cancer ♋';
  if ((month === 7 && day >= 23) || (month === 8 && day <= 22)) return 'Leo ♌';
  if ((month === 8 && day >= 23) || (month === 9 && day <= 22)) return 'Virgo ♍';
  if ((month === 9 && day >= 23) || (month === 10 && day <= 22)) return 'Libra ♎';
  if ((month === 10 && day >= 23) || (month === 11 && day <= 21)) return 'Scorpio ♏';
  if ((month === 11 && day >= 22) || (month === 12 && day <= 21)) return 'Sagittarius ♐';
  if ((month === 12 && day >= 22) || (month === 1 && day <= 19)) return 'Capricorn ♑';
  if ((month === 1 && day >= 20) || (month === 2 && day <= 18)) return 'Aquarius ♒';
  return 'Pisces ♓';
}

/** Whole days since `isoDate` (>= 0), or null when the date is missing/invalid. */
export function getJoinedDays(isoDate?: string | null): number | null {
  if (!isoDate) return null;
  const diffMs = Date.now() - new Date(isoDate).getTime();
  if (!Number.isFinite(diffMs)) return null;
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

function dateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/**
 * Current consecutive-day streak computed from `YYYY-MM-DD` activity dates.
 * Today (or yesterday) anchors the streak; a gap of 2+ days resets it to 0.
 */
export function computeStreak(activityDates: string[]): number {
  if (activityDates.length === 0) return 0;
  const set = new Set(activityDates);
  const cursor = new Date();
  if (!set.has(dateKey(cursor))) {
    cursor.setDate(cursor.getDate() - 1);
    if (!set.has(dateKey(cursor))) return 0;
  }
  let streak = 0;
  while (set.has(dateKey(cursor))) {
    streak++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

export function todayDateKey(): string {
  return dateKey(new Date());
}

export function timeAgo(isoDate: string): string {
  const diff = Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}
