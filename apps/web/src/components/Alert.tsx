import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { useBulletin } from './bulletin';

// Full class names so Tailwind can see them at build time.
const TONES = {
  warning: 'border-l-4 border-amber-500 bg-amber-50 text-amber-950',
  info: 'border-l-4 border-info bg-blue-50 text-slate-900',
  success: 'border-l-4 border-safe bg-green-50 text-slate-900',
} as const;

const ICON_COLORS = {
  warning: 'text-amber-700',
  info: 'text-info',
  success: 'text-safe',
} as const;

// Resident screens: a fully bordered notice. The warning (offline) is white with a 2px ink border;
// information and confirmations take a light sea wash. The icon says which. No amber: in this look
// amber marks the one chosen item.
const BULLETIN_TONES = {
  warning: 'rounded-md border-2 border-chart bg-white text-chart',
  info: 'rounded-md border border-sea/40 bg-sea-wash text-chart',
  success: 'rounded-md border border-sea/40 bg-sea-wash text-chart',
} as const;

const BULLETIN_ICON_COLORS = {
  warning: 'text-chart',
  info: 'text-sea',
  success: 'text-sea',
} as const;

type Props = {
  tone: keyof typeof TONES;
  icon: LucideIcon;
  children: ReactNode;
  /** Buttons shown on the right (or below, on narrow screens). */
  actions?: ReactNode;
};

/** Full-width status message — the formal "notice" pattern. */
export function Alert({ tone, icon: Icon, children, actions }: Props) {
  const bulletin = useBulletin();
  return (
    <div
      role="status"
      className={`flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 ${
        bulletin ? BULLETIN_TONES[tone] : TONES[tone]
      }`}
    >
      <Icon
        aria-hidden="true"
        className={`size-6 shrink-0 ${bulletin ? BULLETIN_ICON_COLORS[tone] : ICON_COLORS[tone]}`}
        strokeWidth={2}
      />
      {/* A minimum, so a wide button goes below instead of squeezing the text to a word per line. */}
      <p className="min-w-32 flex-1 text-base font-medium">{children}</p>
      {actions && <div className="flex gap-2">{actions}</div>}
    </div>
  );
}
