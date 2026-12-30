import { useEffect, useRef, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { CourtLines, paintProps } from '../../components/Court';
import { HOME_PATH } from '../../lib/showcase';

/**
 * One question of Request Help: the red zone with the way back, how far along it is and the
 * question itself in large words, then the answers. Nothing else is on the screen.
 */
export function HelpScreen({
  step,
  steps,
  question,
  hint,
  onBack,
  children,
}: {
  step: number;
  steps: number;
  question: string;
  hint?: string;
  /** To the question before; without it, Back leads Home. */
  onBack?: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const heading = useRef<HTMLHeadingElement>(null);

  // A new question starts at the top of the screen, and a screen reader reads it out.
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [step]);

  const back = (
    <>
      <ArrowLeft aria-hidden="true" className="size-7" strokeWidth={2.25} />
      <span className="max-lg:sr-only">{t('common.back')}</span>
    </>
  );
  const backClass =
    '-ml-2 flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full font-semibold lg:px-2';

  return (
    <div className="flex flex-1 flex-col bg-help lg:grid lg:grid-cols-[minmax(24rem,5fr)_minmax(0,7fr)] low:grid low:grid-cols-2">
      <section
        aria-labelledby="question"
        {...paintProps(
          'help',
          'court-help relative flex flex-col gap-4 overflow-hidden px-5 pt-3 pb-6 low:sticky low:top-0 low:self-start sm:px-6 lg:sticky lg:top-18 lg:max-h-[max(100dvh-4.5rem,22rem)] lg:gap-0 lg:px-12 lg:pt-6 lg:pb-12',
        )}
      >
        <CourtLines side="top" className="lg:hidden" />
        <CourtLines side="left" className="max-lg:hidden" />
        <div className="relative flex items-center gap-4">
          {onBack ? (
            <button type="button" onClick={onBack} className={backClass}>
              {back}
            </button>
          ) : (
            <Link to={HOME_PATH} className={backClass}>
              {back}
            </Link>
          )}
          <span aria-hidden="true" className="flex flex-1 gap-1.5">
            {Array.from({ length: steps }, (_, i) => (
              <span
                key={i}
                className={`h-2 flex-1 rounded-full bg-white transition-opacity duration-300 ${i < step ? '' : 'opacity-30'}`}
              />
            ))}
          </span>
          <span className="text-base font-semibold whitespace-nowrap">
            {t('help.stepOf', { n: step, total: steps })}
          </span>
        </div>
        <div className="relative flex flex-col gap-3 lg:my-auto lg:gap-5">
          <h2
            id="question"
            ref={heading}
            tabIndex={-1}
            // "nangangailangan" fits on one line: of a small phone, and of this half on a laptop.
            className="max-w-[9em] text-title outline-none max-sm:text-[clamp(1.25rem,9vw,2.5rem)] low:text-[4.4vw] focus-visible:shadow-none lg:text-[clamp(3rem,5.4vw,5rem)] lg:[&:lang(tl)]:text-[min(4.7vw-0.75rem,5rem)]"
          >
            {question}
          </h2>
          {hint && <p className="max-w-[26rem] text-base leading-snug lg:text-lg">{hint}</p>}
        </div>
      </section>
      {children}
    </div>
  );
}
