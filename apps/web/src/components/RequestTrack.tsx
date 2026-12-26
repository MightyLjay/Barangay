import { useTranslation } from 'react-i18next';
import { Check } from 'lucide-react';
import type { Paint } from './Court';

export type TrackState = 'done' | 'current' | 'todo';
export type TrackStep = {
  key: string;
  label: string;
  /** What it says while this is the step being waited for: "Waiting to be seen", never "Seen". */
  waiting?: string;
  state: TrackState;
  time?: string;
};

const CHECK: Record<Paint, string> = {
  help: 'text-help',
  safe: 'text-safe',
  signal: 'text-signal',
  floor: 'text-white',
};

/**
 * A help request's progress, drawn as a play on the court: a line from spot to spot. Done spots are
 * filled with a check, the one it is waiting for is the yellow ball, the rest are open rings. It
 * takes its color from the zone it lies on (`paint`); on yellow the ball is white.
 *
 * A column on every screen: five labels side by side don't fit a phone in Tagalog.
 */
export function RequestTrack({ steps, paint }: { steps: TrackStep[]; paint: Paint }) {
  const { t } = useTranslation();
  return (
    <ol aria-label={t('help.trackLabel')} className="flex flex-col">
      {steps.map((step, i) => {
        const last = i === steps.length - 1;
        const next = steps[i + 1];
        return (
          <li key={step.key} className="flex gap-3.5">
            <span aria-hidden="true" className="flex w-7 flex-col items-center">
              <span
                className={`flex size-7 shrink-0 items-center justify-center rounded-full border-[3px] border-current ${
                  step.state === 'done'
                    ? 'bg-current'
                    : step.state === 'current'
                      ? paint === 'signal'
                        ? 'bg-white'
                        : 'bg-signal'
                      : 'opacity-60'
                }`}
              >
                {step.state === 'done' && (
                  <Check className={`size-4 ${CHECK[paint]}`} strokeWidth={4} />
                )}
              </span>
              {!last && (
                <span
                  className={`min-h-3 w-[3px] flex-1 bg-current ${
                    next!.state === 'todo' ? 'opacity-35' : ''
                  }`}
                />
              )}
            </span>
            <span
              className={`flex min-h-10 flex-1 items-start justify-between gap-3 pt-0.5 leading-tight lg:min-h-12 lg:text-lg ${
                step.state === 'current'
                  ? 'font-bold'
                  : step.state === 'done'
                    ? 'font-semibold'
                    : ''
              }`}
            >
              <span>
                {step.state === 'current' ? (step.waiting ?? step.label) : step.label}
                {step.state !== 'current' && (
                  <span className="sr-only"> ({t(`help.stepState.${step.state}`)})</span>
                )}
              </span>
              {step.time && <span className="font-normal whitespace-nowrap">{step.time}</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
