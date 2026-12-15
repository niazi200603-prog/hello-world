import { getLanguageInfo } from '../lib/helpers';

export interface ExchangeLanguage {
  language_code: string;
  proficiency?: string | null;
}

const PROFICIENCY_DOTS: Record<string, number> = {
  beginner: 1,
  elementary: 2,
  intermediate: 3,
  upper_intermediate: 4,
  advanced: 5,
  native: 5,
};

interface LanguageExchangeProps {
  native?: ExchangeLanguage | null;
  learning?: ExchangeLanguage | null;
  /** Show full language names (Urdu / English) underneath the codes. */
  showLabels?: boolean;
  className?: string;
}

/**
 * HelloTalk language-exchange badge: `UR ⇄ EN` with a green proficiency bar
 * under the native language and blue bars under the learning language.
 */
export default function LanguageExchange({
  native,
  learning,
  showLabels = false,
  className = '',
}: LanguageExchangeProps) {
  if (!native && !learning) return null;
  const learningDots = learning ? PROFICIENCY_DOTS[String(learning.proficiency || '')] || 2 : 0;

  return (
    <span className={`inline-flex flex-wrap items-start gap-2 ${className}`}>
      {native ? (
        <span className="inline-flex flex-col items-center gap-1">
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-zinc-100">
            {native.language_code.toUpperCase()}
          </span>
          <span className="h-[3px] w-full min-w-[18px] rounded-full bg-emerald-500" aria-hidden="true" />
          {showLabels ? (
            <span className="text-[10px] leading-none text-zinc-400">
              {getLanguageInfo(native.language_code).name}
            </span>
          ) : null}
        </span>
      ) : null}
      {native && learning ? (
        <span className="pt-0.5 text-[11px] font-bold text-zinc-400" aria-hidden="true">
          ⇄
        </span>
      ) : null}
      {learning ? (
        <span className="inline-flex flex-col items-center gap-1">
          <span className="text-[11px] font-extrabold uppercase tracking-wide text-zinc-100">
            {learning.language_code.toUpperCase()}
          </span>
          <span
            className="inline-flex items-center gap-[3px]"
            aria-label={`Learning ${getLanguageInfo(learning.language_code).name}`}
          >
            {[1, 2, 3, 4, 5].map((i) => (
              <span
                key={i}
                className={`h-[3px] w-2 rounded-full ${i <= learningDots ? 'bg-sky-400' : 'bg-zinc-700'}`}
              />
            ))}
          </span>
          {showLabels ? (
            <span className="text-[10px] leading-none text-zinc-400">
              {getLanguageInfo(learning.language_code).name}
            </span>
          ) : null}
        </span>
      ) : null}
    </span>
  );
}
