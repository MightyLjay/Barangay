/** Shared form styles, on every screen: controls 52 px tall, white, with a clear ink border. */
export const inputClass =
  'min-h-13 w-full rounded-md border-2 border-ink/35 bg-white px-3.5 text-base text-ink transition-colors duration-150 hover:border-ink/60 focus:border-ink aria-invalid:border-ink aria-invalid:bg-signal-wash';

export const labelClass = 'text-base font-semibold';
export const hintClass = 'text-sm text-ink-2';
export const legendClass = 'mb-3 text-heading';
export const errorClass = 'text-base font-semibold text-ink';

/** Data labels, and a table's head row. */
export const LABEL = 'text-sm font-semibold';
export const TABLE_HEAD = `border-b-2 border-ink text-left text-ink-2 ${LABEL}`;
