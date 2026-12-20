import type { ReactNode } from 'react';
import { useParams } from 'react-router';
import { useLeague, type LeagueData } from '../lib/useLeague';
import { ErrorText, Screen, Spinner } from './ui';

/** Loads the league in the URL and renders children with it, or a loading/error screen. */
export function LeagueLoader({
  title,
  back,
  children,
}: {
  title: string;
  back?: string | true;
  children: (data: LeagueData, reload: () => Promise<void>) => ReactNode;
}) {
  const { id = '' } = useParams();
  const { data, notFound, error, reload } = useLeague(id);

  if (notFound || (error && !data)) {
    return (
      <Screen title={title} back={back ?? '/'}>
        <ErrorText>{error || 'League not found, or you’re not a member.'}</ErrorText>
      </Screen>
    );
  }
  if (!data) {
    return (
      <Screen title={title} back={back ?? '/'}>
        <div className="py-16 grid place-items-center">
          <Spinner />
        </div>
      </Screen>
    );
  }
  return <>{children(data, reload)}</>;
}

/** Small segmented control. */
export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  format = String,
}: {
  label: string;
  value: T;
  options: T[];
  onChange: (v: T) => void;
  format?: (v: T) => string;
}) {
  return (
    <div>
      <span className="block text-sm font-semibold text-ink-300 mb-1.5">{label}</span>
      <div className="flex gap-1 p-1 rounded-xl bg-white/5" role="radiogroup" aria-label={label}>
        {options.map((o) => (
          <button
            type="button"
            role="radio"
            aria-checked={o === value}
            key={String(o)}
            onClick={() => onChange(o)}
            className={`flex-1 h-9 rounded-lg text-sm font-semibold ${o === value ? 'bg-white/10 text-white' : 'text-ink-400'}`}
          >
            {format(o)}
          </button>
        ))}
      </div>
    </div>
  );
}
