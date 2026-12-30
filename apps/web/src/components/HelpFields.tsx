import { useId, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  Check,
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
import { FieldError } from './Field';
import { legendClass } from './formStyles';

/** One icon per kind of help, used everywhere a request is shown. */
export const HELP_TYPE_ICONS: Record<HelpRequestType, LucideIcon> = {
  rescue: LifeBuoy,
  medical: HeartPulse,
  food_water: Droplets,
  shelter: House,
  other: CircleHelp,
};

/** What is needed, one row for each kind, for a responder logging a call. */
export function HelpTypePicker({
  value,
  onChange,
  error,
  children,
}: {
  value: HelpRequestType | null;
  onChange: (type: HelpRequestType) => void;
  error?: string;
  /** Extra notes shown under the rows. */
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const ids = useId();
  return (
    <fieldset aria-describedby={error ? `${ids}-error` : undefined} className="flex flex-col gap-2">
      <legend className={legendClass}>{t('staff.needHeading')}</legend>
      {/* Above the rows: that is where the page goes, and on a phone their end is out of sight. */}
      {error && <FieldError id={`${ids}-error`}>{error}</FieldError>}
      <div className="flex flex-col divide-y divide-rule border-y border-rule">
        {HELP_REQUEST_TYPES.map((option) => {
          const Icon = HELP_TYPE_ICONS[option];
          const selected = value === option;
          return (
            <label
              key={option}
              className={`flex min-h-16 cursor-pointer items-center gap-4 px-3 py-2.5 transition-colors duration-150 has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-ink ${
                selected ? 'bg-safe text-white' : 'hover:bg-wash'
              }`}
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
                className={`size-8 shrink-0 ${selected ? '' : 'text-safe'}`}
              />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-lg leading-tight font-bold">{t(`help.type.${option}`)}</span>
                <span className={`text-sm leading-snug ${selected ? '' : 'text-ink-2'}`}>
                  {t(`help.typeHint.${option}`)}
                </span>
              </span>
              {selected && <Check aria-hidden="true" className="size-7 shrink-0" strokeWidth={3} />}
            </label>
          );
        })}
      </div>
      {children}
    </fieldset>
  );
}

/** The count, kept between 1 and the most a request can hold, and what is typed while typing. */
function useCount(value: number, onChange: (count: number) => void) {
  const clamp = (n: number) => Math.min(MAX_PEOPLE, Math.max(1, n));
  // What is typed, while typing: the box may be empty for a moment ("1" erased to type "5").
  // Forcing it back to a number on every key would turn that into "15".
  const [typed, setTyped] = useState<string | null>(null);
  return {
    fewer: () => onChange(clamp(value - 1)),
    more: () => onChange(clamp(value + 1)),
    input: {
      type: 'number',
      inputMode: 'numeric' as const,
      min: 1,
      max: MAX_PEOPLE,
      value: typed ?? value,
      onChange: (e: { target: { value: string } }) => {
        const text = e.target.value;
        setTyped(text);
        const n = Math.round(Number(text));
        if (text.trim() !== '' && Number.isFinite(n)) onChange(clamp(n));
      },
      onBlur: () => setTyped(null),
    },
  };
}

/** − 3 + across the whole zone, for wet or shaking hands: Request Help's second question. */
export function PeopleCounter({
  value,
  onChange,
}: {
  value: number;
  onChange: (count: number) => void;
}) {
  const { t } = useTranslation();
  const count = useCount(value, onChange);
  const round =
    'flex size-18 shrink-0 items-center justify-center rounded-full bg-white text-help transition-colors duration-150 hover:bg-signal hover:text-ink active:bg-signal active:text-ink disabled:opacity-40 lg:size-24';
  return (
    <div
      role="group"
      aria-label={t('help.peopleHeading')}
      className="my-auto flex items-center justify-between gap-3 lg:justify-center lg:gap-10"
    >
      <button
        type="button"
        onClick={count.fewer}
        disabled={value <= 1}
        aria-label={t('help.fewer')}
        className={round}
      >
        <Minus aria-hidden="true" className="size-9 lg:size-12" strokeWidth={2.75} />
      </button>
      <input
        {...count.input}
        aria-label={t('help.peopleHeading')}
        className="w-full min-w-0 rounded-md bg-transparent text-center text-[7rem] leading-none font-bold tracking-[-0.04em] text-white caret-white [appearance:textfield] focus-visible:outline-white lg:w-72 lg:text-[12rem] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
      />
      <button type="button" onClick={count.more} aria-label={t('help.more')} className={round}>
        <Plus aria-hidden="true" className="size-9 lg:size-12" strokeWidth={2.75} />
      </button>
    </div>
  );
}

/** − [ 3 ] + in a form, for a responder logging a call. */
export function PeopleStepper({
  value,
  onChange,
}: {
  value: number;
  onChange: (count: number) => void;
}) {
  const { t } = useTranslation();
  const id = useId();
  const count = useCount(value, onChange);
  const step =
    'flex size-13 items-center justify-center rounded-full border-2 border-ink bg-white transition-colors duration-150 hover:bg-wash disabled:opacity-40';
  return (
    <div className="flex flex-col">
      <span id={id} className={legendClass}>
        {t('help.peopleHeading')}
      </span>
      <div className="flex items-center gap-2.5" role="group" aria-labelledby={id}>
        <button
          type="button"
          onClick={count.fewer}
          disabled={value <= 1}
          aria-label={t('help.fewer')}
          className={step}
        >
          <Minus aria-hidden="true" className="size-6" />
        </button>
        <input
          {...count.input}
          aria-labelledby={id}
          className="h-13 w-24 rounded-md border-2 border-ink/35 bg-white text-center text-2xl font-bold"
        />
        <button type="button" onClick={count.more} aria-label={t('help.more')} className={step}>
          <Plus aria-hidden="true" className="size-6" />
        </button>
      </div>
    </div>
  );
}
