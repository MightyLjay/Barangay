import {
  cloneElement,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, TriangleAlert } from 'lucide-react';
import { ApiError, NetworkError } from '../lib/api';
import { Alert } from '../components/Alert';
import { FieldError } from '../components/Field';
import { LABEL } from '../components/bulletin';
import { useConnectivity } from '../hooks/useConnectivity';

/**
 * Shared pieces for the staff screens, in the bulletin look (apps/web/DESIGN.md): ink buttons,
 * outlined ink, sea links, flat white panels with a hairline, condensed uppercase titles.
 */

export const primaryButton =
  'flex min-h-12 items-center justify-center gap-2 rounded-md bg-chart px-4 text-base font-semibold text-white transition-colors duration-150 ease-out hover:bg-chart-2 disabled:opacity-60';
export const secondaryButton =
  'flex min-h-12 items-center justify-center gap-2 rounded-md border-2 border-chart bg-white px-4 text-base font-semibold text-chart transition-colors duration-150 ease-out hover:bg-paper disabled:opacity-60';
export const linkButton =
  'flex min-h-11 items-center gap-2 rounded-md px-2 text-base font-semibold text-sea underline-offset-4 hover:underline disabled:opacity-60';
export const card = 'rounded-md border border-rule bg-white p-4';
/** Column heads, data labels and stamps. */
export const label = `${LABEL} text-chart-2`;

export function PageTitle({
  back,
  title,
  hint,
  actions,
}: {
  back?: { to: string; label: string };
  title: string;
  hint?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-2">
      {back && (
        <Link to={back.to} className={`${linkButton} self-start px-0`}>
          <ArrowLeft aria-hidden="true" className="size-5" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-chart pb-3">
        <h2 className="font-display text-[1.75rem] leading-none uppercase sm:text-3xl lg:text-[2.5rem]">
          {title}
        </h2>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {hint && <p className="max-w-3xl text-base text-chart-2">{hint}</p>}
    </div>
  );
}

/**
 * A labelled form control: an explicit <label for>, with the hint and error linked through
 * aria-describedby, so screen readers read the label as the name and the rest as help.
 */
export function Field({
  label,
  hint,
  error,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactElement<{ id?: string; 'aria-describedby'?: string }>;
}) {
  const id = useId();
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-base font-semibold">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="text-sm text-chart-2">
          {hint}
        </p>
      )}
      {cloneElement(children, { id, 'aria-describedby': describedBy })}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}

/** After a failed check: to the first field with a message, once the messages are on screen. */
export function focusFirstError(form: HTMLElement, selector = '[aria-invalid="true"]') {
  requestAnimationFrame(() => form.querySelector<HTMLElement>(selector)?.focus());
}

/**
 * For a form that opens above a long list: starts in its first field, which also brings the form
 * into view when Edit was pressed further down.
 */
export function useFocusOnOpen() {
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    form.current?.querySelector<HTMLElement>('input, select, textarea')?.focus();
  }, []);
  return form;
}

/** Turns an API failure into one sentence the person can act on. `other` is for unknown ones. */
export function useErrorMessage(other?: string) {
  const { t } = useTranslation();
  return (error: unknown): string => {
    if (error instanceof NetworkError) return t('staff.needsInternet');
    if (error instanceof ApiError) {
      switch (error.code) {
        case 'unauthorized':
          return t('staff.expired');
        case 'forbidden':
        case 'out_of_scope':
          return t('manage.forbidden');
        case 'version_conflict':
          return t('manage.conflict');
        case 'name_taken':
          return t('manage.nameTaken');
        case 'email_taken':
          return t('manage.emailTaken');
        case 'incident_active':
          return t('manage.incidentActive');
        case 'self_lockout':
          return t('manage.selfLockout');
        case 'demo_locked':
          return t('manage.demoLocked');
        case 'validation_error':
          return t('manage.invalid');
      }
    }
    return other ?? t('staff.actionFailed');
  };
}

/** "Could not load this", with the way on: try again, or sign in when the session ended. */
export function LoadProblem({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage(t('staff.loadFailed'));
  const signedOut = error instanceof ApiError && error.status === 401;
  return (
    <Alert
      tone="warning"
      icon={TriangleAlert}
      actions={
        signedOut ? (
          <Link to="/staff/login" className={`${primaryButton} min-h-11 px-3`}>
            {t('staff.signInAgain')}
          </Link>
        ) : (
          <button type="button" onClick={onRetry} className={`${secondaryButton} min-h-11 px-3`}>
            {t('pwa.tryAgain')}
          </button>
        )
      }
    >
      {errorMessage(error)}
    </Alert>
  );
}

const REFUSALS = [
  'unknown_barangay',
  'out_of_scope',
  'not_found',
  'reason_required',
  'conflict',
  'invalid',
  'too_large',
] as const;

/** Why the server did not take something sent from this phone, in words. */
export function useRefusal() {
  const { t } = useTranslation();
  return (reason: string | undefined): string => {
    const known = REFUSALS.find((value) => value === reason);
    return known
      ? t(`staff.refused.${known}`)
      : t('staff.refused.other', { reason: reason ?? '—' });
  };
}

/**
 * For what is saved on this phone before it is sent: `save` gives false, and `notSaved` is the
 * message to show, when the phone's storage is full or blocked. `about`: the request on screen;
 * the message doesn't follow to the next one.
 */
export function useSaveOnPhone(about = '') {
  const { t } = useTranslation();
  const [failedAbout, setFailedAbout] = useState<string | null>(null);
  async function save(action: () => Promise<unknown>): Promise<boolean> {
    try {
      await action();
      setFailedAbout(null);
      return true;
    } catch (error) {
      console.error('Not saved on this phone', error);
      setFailedAbout(about);
      return false;
    }
  }
  return {
    save,
    notSaved: failedAbout === about && (
      <div role="alert">
        <FieldError>{t('common.notSaved')}</FieldError>
      </div>
    ),
  };
}

/** Whether this screen is still open: a slow answer must not take someone away from the next one. */
export function useStillHere(): () => boolean {
  const here = useRef(false);
  // A layout effect ends in the same moment as the screen; an ordinary one a little later.
  useLayoutEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);
  return useCallback(() => here.current, []);
}

const PAUSE_MS = 1000;

/**
 * True for about a second after `pause()`. For a button that takes the place of the one just
 * pressed: the second half of a double tap must not press it. Pair it with `aria-disabled`.
 */
export function usePause(): [paused: boolean, pause: () => void] {
  const [paused, setPaused] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const pause = useCallback(() => {
    window.clearTimeout(timer.current);
    setPaused(true);
    timer.current = window.setTimeout(() => setPaused(false), PAUSE_MS);
  }, []);
  return [paused, pause];
}

/**
 * Loads data from the server for an online-only screen. Keeps the last good copy on screen when
 * a later reload fails (signal drops), and reports the error separately. A load that failed is
 * tried again by itself when the signal is back.
 */
export function useServerData<T>(load: () => Promise<T>, deps: unknown[]) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const online = useConnectivity();
  // Always call the latest `load` without re-running the effect (updated after each render).
  const loadRef = useRef(load);
  const failed = useRef(false);
  useLayoutEffect(() => {
    loadRef.current = load;
    failed.current = error !== null;
  });
  // Ignore answers to an older request (e.g. the incident filter changed meanwhile).
  const generation = useRef(0);

  const reload = useCallback(async () => {
    const mine = ++generation.current;
    setLoading(true);
    try {
      const result = await loadRef.current();
      if (mine !== generation.current) return;
      setData(result);
      setError(null);
      setLoadedAt(Date.now());
    } catch (err) {
      if (mine === generation.current) setError(err);
    } finally {
      if (mine === generation.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Fetching from the server is what this effect is for; `reload` sets loading and data itself.
    // eslint-disable-next-line react/set-state-in-effect
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => {
    if (online && failed.current) void reload();
  }, [online, reload]);

  return { data, setData, error, loading, loadedAt, reload };
}

/** Calls `tick` every `ms` while the page is visible and `enabled`. */
export function usePolling(tick: () => void, ms: number, enabled: boolean) {
  const tickRef = useRef(tick);
  useLayoutEffect(() => {
    tickRef.current = tick;
  });
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') tickRef.current();
    }, ms);
    return () => window.clearInterval(timer);
  }, [ms, enabled]);
}
