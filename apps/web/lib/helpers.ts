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

export function timeAgo(isoDate: string): string {
  const diff = Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000);
  if (diff < 60) return 'just now';
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  return `${Math.floor(diff / 86400)}d ago`;
}
