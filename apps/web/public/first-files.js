/*
 * In the seconds after a release the page can reach a phone before the files it asks for: the host
 * then answers "not found" (hosting.ts). A browser asks only once, so the app would stay bare text
 * without its stylesheet, and blank without its script, until the person reloads.
 *
 * index.html loads this before those files. It is not one of them: its name never changes, so the
 * copy from the release before is there already.
 */
(() => {
  const WAITS = [1000, 2000, 4000, 8000, 15_000];
  const RELOADS = 'first-files-reloads';

  /** Next to what is on the screen: nothing the person typed is lost. */
  function askAgainForStyles(link) {
    const tries = Number(link.dataset.tries ?? 0);
    if (tries >= WAITS.length) return;
    setTimeout(() => {
      const next = link.cloneNode();
      next.dataset.tries = String(tries + 1);
      link.replaceWith(next);
    }, WAITS[tries]);
  }

  /** Without its script the app has not started: there is nothing to lose. */
  function openAgain() {
    try {
      const reloads = Number(sessionStorage.getItem(RELOADS) ?? 0);
      if (reloads >= WAITS.length) return;
      sessionStorage.setItem(RELOADS, String(reloads + 1));
      setTimeout(() => location.reload(), WAITS[reloads]);
    } catch {
      // Storage is blocked: without a count it could reload forever.
    }
  }

  const isAppScript = (element) =>
    element instanceof HTMLScriptElement && element.type === 'module';

  // These events don't bubble, but they do pass the window on their way down.
  addEventListener(
    'error',
    ({ target }) => {
      if (target instanceof HTMLLinkElement && target.rel === 'stylesheet')
        askAgainForStyles(target);
      else if (isAppScript(target)) openAgain();
    },
    true,
  );
  addEventListener(
    'load',
    ({ target }) => {
      if (!isAppScript(target)) return;
      try {
        sessionStorage.removeItem(RELOADS);
      } catch {
        // Blocked: nothing was counted.
      }
    },
    true,
  );
})();
