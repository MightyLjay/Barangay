import type { ReactNode } from 'react';
import { TriangleAlert } from 'lucide-react';

/** What is wrong with a field, right under it. The field itself turns yellow. */
export function FieldError({ children, id }: { children: ReactNode; id?: string }) {
  return (
    <p id={id} className="flex items-start gap-1.5 text-base font-semibold text-ink">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={2.25} />
      {children}
    </p>
  );
}

const BUTTON =
  'flex min-h-13 items-center justify-center gap-2.5 rounded-full px-6 text-base leading-tight font-semibold transition-colors duration-150 max-tiny:px-3 max-tiny:text-sm disabled:opacity-50';

/** Buttons: green goes forward, the outlined one is the other choice, red only asks for help. */
export const BUTTON_MAIN = `${BUTTON} bg-safe text-white hover:bg-safe-dark active:bg-safe-dark`;
export const BUTTON_OUTLINE = `${BUTTON} border-2 border-ink bg-white text-ink hover:bg-wash active:bg-wash`;
export const BUTTON_HELP = `${BUTTON} bg-help text-white hover:bg-help-dark active:bg-help-dark`;
export const LINK =
  'flex min-h-11 items-center gap-2 self-start text-base font-semibold text-safe underline decoration-safe/40 underline-offset-4 hover:decoration-safe';
