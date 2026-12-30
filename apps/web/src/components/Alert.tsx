import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';

// Yellow needs attention; the light green informs or confirms. The icon and the words say which.
const TONES = {
  warning: 'bg-signal text-ink',
  info: 'bg-safe-wash text-ink',
  success: 'bg-safe-wash text-ink',
} as const;

type Props = {
  tone: keyof typeof TONES;
  icon: LucideIcon;
  children: ReactNode;
  /** Buttons shown on the right (or below, on narrow screens). */
  actions?: ReactNode;
};

/** A notice: a flat strip across the screen under the header's strips, a rounded one in a page. */
export function Alert({ tone, icon: Icon, children, actions }: Props) {
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md px-4 py-3 ${TONES[tone]}`}
    >
      <Icon
        aria-hidden="true"
        className={`size-6 shrink-0 ${tone === 'warning' ? '' : 'text-safe'}`}
        strokeWidth={2.25}
      />
      {/* A minimum, so a wide button goes below instead of squeezing the text to a word per line. */}
      <p className="min-w-32 flex-1 text-base leading-snug font-medium break-words">{children}</p>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}
