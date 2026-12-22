import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  CircleHelp,
  Droplets,
  HeartPulse,
  House,
  LifeBuoy,
  Minus,
  Plus,
  type LucideIcon,
} from 'lucide-react';
import { HELP_REQUEST_TYPES, MAX_PEOPLE, type HelpRequestType } from '@barangay/shared';
import { useBulletin } from './bulletin';
import { FieldError, useFieldStyles } from './Field';

/** One icon per kind of help, used everywhere a request is shown. */
export const HELP_TYPE_ICONS: Record<HelpRequestType, LucideIcon> = {
  rescue: LifeBuoy,
  medical: HeartPulse,
  food_water: Droplets,
  shelter: House,
  other: CircleHelp,
};

/** Large tiles for "What do you need?" — used by residents and by responders logging a call. */
export function HelpTypePicker({
  value,
  onChange,
  error,
  children,
}: {
  value: HelpRequestType | null;
  onChange: (type: HelpRequestType) => void;
  error?: string;
  /** Extra notes shown under the tiles. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const bulletin = useBulletin();
  const styles = useFieldStyles();
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={styles.legend}>{t('help.typeHeading')}</legend>
      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2">
        {HELP_REQUEST_TYPES.map((option) => {
          const Icon = HELP_TYPE_ICONS[option];
          const selected = value === option;
          const wide = option === 'other' ? 'min-[360px]:col-span-2' : '';
          if (bulletin) {
            // Bulletin: white tiles with an icon box; the chosen one takes Request Help's red. On
            // phones the icon sits above the words: beside it, "Matutuluyan" doesn't fit.
            return (
              <label
                key={option}
                className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-md border-2 bg-white px-3 py-2.5 transition-colors duration-150 ease-out has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-chart ${
                  selected ? 'border-help' : 'border-rule hover:border-chart-2'
                } ${wide || 'max-sm:flex-col max-sm:items-start max-sm:gap-2'}`}
              >
                <input
                  type="radio"
                  name="type"
                  value={option}
                  checked={selected}
                  onChange={() => onChange(option)}
                  className="sr-only"
                />
                <span
                  className={`flex size-11 shrink-0 items-center justify-center rounded-md transition-colors duration-150 ease-out ${
                    selected ? 'bg-help text-white' : 'bg-paper text-chart'
                  }`}
                >
                  <Icon aria-hidden="true" className="size-6" />
                </span>
                <span className="flex min-w-0 flex-col">
                  <span className="text-base leading-tight font-bold">
                    {t(`help.type.${option}`)}
                  </span>
                  <span className="text-sm text-chart-2">{t(`help.typeHint.${option}`)}</span>
                </span>
              </label>
            );
          }
          return (
            <label
              key={option}
              className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-lg border-2 bg-white px-3 py-2 has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-info ${
                selected ? 'border-help bg-red-50' : 'border-line hover:border-slate-400'
              } ${wide}`}
            >
              <input
                type="radio"
                name="type"
                value={option}
                checked={selected}
                onChange={() => onChange(option)}
                className="sr-only"
              />
              <Icon
                aria-hidden="true"
                className={`size-7 shrink-0 ${selected ? 'text-help' : 'text-ink'}`}
              />
              <span className="flex min-w-0 flex-col">
                <span className="text-base leading-tight font-bold text-ink">
                  {t(`help.type.${option}`)}
                </span>
                <span className="text-sm text-muted">{t(`help.typeHint.${option}`)}</span>
              </span>
            </label>
          );
        })}
      </div>
      {error && <FieldError>{error}</FieldError>}
      {children}
    </fieldset>
  );
}

/** − [ 3 ] + with 56 px buttons: easy with wet or shaking hands. */
export function PeopleStepper({
  value,
  onChange,
}: {
  value: number;
  onChange: (count: number) => void;
}) {
  const { t } = useTranslation();
  const bulletin = useBulletin();
  const styles = useFieldStyles();
  const id = useId();
  const clamp = (n: number) => Math.min(MAX_PEOPLE, Math.max(1, n));
  // What is typed, while typing: the box may be empty for a moment ("1" erased to type "5").
  // Forcing it back to a number on every key would turn that into "15".
  const [typed, setTyped] = useState<string | null>(null);
  const step = bulletin
    ? 'flex size-14 items-center justify-center rounded-md border-2 border-chart bg-white text-chart transition-colors duration-150 ease-out hover:bg-paper disabled:opacity-40'
    : 'flex size-14 items-center justify-center rounded-md border-2 border-ink text-ink hover:bg-slate-50 disabled:opacity-40';
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className={bulletin ? styles.legend : 'text-lg font-bold text-ink'}>
        {t('help.peopleHeading')}
      </span>
      <div className="flex items-center gap-2" role="group" aria-labelledby={id}>
        <button
          type="button"
          onClick={() => onChange(clamp(value - 1))}
          disabled={value <= 1}
          aria-label={t('help.fewer')}
          className={step}
        >
          <Minus aria-hidden="true" className="size-6" />
        </button>
        <input
          type="number"
          inputMode="numeric"
          min={1}
          max={MAX_PEOPLE}
          value={typed ?? value}
          onChange={(e) => {
            const text = e.target.value;
            setTyped(text);
            const n = Math.round(Number(text));
            if (text.trim() !== '' && Number.isFinite(n)) onChange(clamp(n));
          }}
          onBlur={() => setTyped(null)}
          aria-labelledby={id}
          className={
            bulletin
              ? 'h-14 w-24 rounded-md border border-chart-2/60 bg-white text-center font-display text-3xl text-chart tabular-nums'
              : 'h-14 w-24 rounded-md border border-line bg-white text-center text-2xl font-bold text-ink'
          }
        />
        <button
          type="button"
          onClick={() => onChange(clamp(value + 1))}
          aria-label={t('help.more')}
          className={step}
        >
          <Plus aria-hidden="true" className="size-6" />
        </button>
      </div>
    </div>
  );
}
