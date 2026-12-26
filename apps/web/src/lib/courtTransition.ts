import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router';

/** Home's court. While it is on the page, the next screen has not been drawn yet. */
export const COURT_ID = 'court';

const STEP_MS = 8;
const LONGEST_WAIT_MS = 400;

/**
 * For a link on half of Home's court: that half grows into the whole next screen (index.css). A
 * browser that can't do it, or a person who asked for less motion, gets an ordinary link.
 */
export function useCourtTransition(to: string) {
  const navigate = useNavigate();
  return (event: MouseEvent<HTMLAnchorElement>) => {
    const newTab = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
    if (event.defaultPrevented || event.button !== 0 || newTab) return;
    if (!('startViewTransition' in document)) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    event.preventDefault();
    document.startViewTransition(async () => {
      await navigate(to);
      // The router draws the next screen a moment later; the browser takes its picture after this.
      for (let waited = 0; waited < LONGEST_WAIT_MS; waited += STEP_MS) {
        if (!document.getElementById(COURT_ID)) return;
        await new Promise((resolve) => setTimeout(resolve, STEP_MS));
      }
    });
  };
}
