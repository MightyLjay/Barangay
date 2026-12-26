import { useSyncExternalStore } from 'react';

// Tailwind's `sm`: below it the screen is a phone held upright.
const query = () => window.matchMedia('(width < 40rem)');

function subscribe(onChange: () => void) {
  const media = query();
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

/**
 * For what stands in another place on a phone. Moving it with CSS alone would leave the order that
 * a keyboard or a screen reader follows as it was.
 */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, () => query().matches);
}
