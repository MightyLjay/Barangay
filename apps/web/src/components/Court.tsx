/*
 * The painted court (apps/web/DESIGN.md): flat zones of paint with white lines. A zone's paint says
 * what the screen is about, never alone: its title always says it too.
 */

export type Paint = 'help' | 'safe' | 'signal' | 'floor';

const PAINT: Record<Paint, string> = {
  help: 'bg-help text-white',
  safe: 'bg-safe text-white',
  signal: 'bg-signal text-ink',
  floor: 'bg-safe-wash text-ink',
};

/** The classes of a zone, and the mark that turns the header and the focus rings on it white. */
export function paintProps(paint: Paint, className = '') {
  const dark = paint === 'help' || paint === 'safe';
  return {
    className: `${PAINT[paint]} ${className}`,
    ...(dark ? { 'data-paint': paint } : {}),
  };
}

type Side = 'top' | 'bottom' | 'left' | 'right';

// The key with its free-throw circle, then the three-point arc, each drawn from one edge.
const LINES: Record<Side, { box: string; fit: string; d: string }> = {
  top: {
    box: '0 0 390 360',
    fit: 'xMidYMin slice',
    d: 'M118 -4v116h154v-116M118 112a77 77 0 0 0 154 0M24 -4v60a171 190 0 0 0 342 0v-60',
  },
  bottom: {
    box: '0 0 390 286',
    fit: 'xMidYMax slice',
    d: 'M118 290v-92h154v92M118 198a77 77 0 0 1 154 0M24 290v-36a171 176 0 0 1 342 0v36',
  },
  left: {
    box: '0 0 720 604',
    fit: 'xMinYMid slice',
    d: 'M-4 202h170v200h-170M166 202a100 100 0 0 1 0 200M-4 46h84a256 256 0 0 1 0 512h-84',
  },
  right: {
    box: '0 0 720 604',
    fit: 'xMaxYMid slice',
    d: 'M724 202h-170v200h170M554 202a100 100 0 0 0 0 200M724 46h-84a256 256 0 0 0 0 512h84',
  },
};

/** The court's faint lines behind a zone's words, drawn from one of its edges. */
export function CourtLines({
  side,
  faint = false,
  className = '',
}: {
  side: Side;
  /** Ink lines under small text need less of it than white ones on paint. */
  faint?: boolean;
  className?: string;
}) {
  const { box, fit, d } = LINES[side];
  return (
    <svg
      aria-hidden="true"
      viewBox={box}
      preserveAspectRatio={fit}
      className={`pointer-events-none absolute inset-0 size-full fill-none stroke-current stroke-4 ${faint ? 'opacity-10' : 'opacity-20'} ${className}`}
    >
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
