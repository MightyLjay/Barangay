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
  type RefObject,
} from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, CircleCheck, CloudOff, TriangleAlert, WifiOff } from 'lucide-react';
import { ApiError, NetworkError } from '../lib/api';
import { Alert } from '../components/Alert';
import { FieldError } from '../components/Field';
import { LABEL } from '../components/formStyles';
import { useConnectivity, useDeviceOnline } from '../hooks/useConnectivity';
import { useNameScreen } from './screenName';

/** Shared pieces for the staff screens, in the same look as the residents' (apps/web/DESIGN.md). */

const button =
  'flex min-h-12 items-center justify-center gap-2 rounded-full px-5 text-base leading-tight font-semibold transition-colors duration-150 max-tiny:px-3 max-tiny:text-sm disabled:opacity-50 aria-disabled:opacity-50';
export const primaryButton = `${button} bg-safe text-white hover:bg-safe-dark active:bg-safe-dark`;
export const secondaryButton = `${button} border-2 border-ink bg-white text-ink hover:bg-wash active:bg-wash`;
export const linkButton =
  'flex min-h-11 items-center gap-2 rounded-md px-2 text-base font-semibold text-safe underline-offset-4 hover:underline disabled:opacity-60';
/** A white panel on the pale floor. */
export const card = 'rounded-md bg-white p-5 max-[22.4rem]:p-4 max-[18.7rem]:p-3 lg:p-6';
/** Data labels and stamps. */
export const label = `${LABEL} text-ink-2`;

/** Two or three choices side by side in one pill: the chosen one is ink. */
export const choices = 'grid auto-cols-fr grid-flow-col rounded-full p-1';
export const choice = (chosen: boolean) =>
  `flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-base leading-tight font-semibold transition-colors duration-150 disabled:opacity-60 max-[18.7rem]:px-2 max-tiny:px-0.5 max-tiny:text-xs ${
    chosen ? 'bg-ink text-white' : 'hover:bg-wash'
  }`;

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
  useNameScreen(title);
  return (
    <div className="flex flex-col gap-2">
      {back && (
        <Link to={back.to} className={`${linkButton} -ml-2 self-start`}>
          <ArrowLeft aria-hidden="true" className="size-5" />
          {back.label}
        </Link>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <h2 className="text-screen">{title}</h2>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </div>
      {hint && <p className="max-w-3xl text-base text-ink-2">{hint}</p>}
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
  error: found,
  children,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: ReactElement<{
    id?: string;
    value?: unknown;
    'aria-describedby'?: string;
    'aria-invalid'?: boolean;
  }>;
}) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const error = useUntilChanged(found, children.props.value, box);
  const hintId = hint ? `${id}-hint` : undefined;
  const errorId = error ? `${id}-error` : undefined;
  const describedBy = [hintId, errorId].filter(Boolean).join(' ') || undefined;
  return (
    <div ref={box} className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-base font-semibold">
        {label}
      </label>
      {hint && (
        <p id={hintId} className="text-sm text-ink-2">
          {hint}
        </p>
      )}
      {cloneElement(children, {
        id,
        'aria-describedby': describedBy,
        ...(found && { 'aria-invalid': Boolean(error) }),
      })}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  );
}

/** A message is about what was in the field: it goes when that changes, until the form is sent again. */
function useUntilChanged(
  error: string | undefined,
  value: unknown,
  field: RefObject<HTMLElement | null>,
) {
  const [about, setAbout] = useState<{ error?: string; value: unknown } | null>({ error, value });
  if (!about || about.error !== error) setAbout({ error, value });
  useEffect(() => {
    const form = field.current?.closest('form');
    const onSubmit = () => setAbout(null);
    form?.addEventListener('submit', onSubmit);
    return () => form?.removeEventListener('submit', onSubmit);
  }, [field]);
  return !about || about.value === value ? error : undefined;
}

/**
 * "Saved." at the top of a screen. The button that was pressed can be far below it, so the page goes
 * there; `stay` is for a change that shows where it was made.
 */
export function useNotice() {
  const [said, setSaid] = useState<{ text: string; stay: boolean } | null>(null);
  const place = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (said && !said.stay) place.current?.scrollIntoView({ block: 'nearest' });
  }, [said]);
  return {
    say: (text: string, { stay = false } = {}) => setSaid({ text, stay }),
    clear: () => setSaid(null),
    notice: said && (
      <div ref={place}>
        <Alert tone="success" icon={CircleCheck}>
          {said.text}
        </Alert>
      </div>
    ),
  };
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

/**
 * Why the server gave no answer. A phone with internet and a server that is still starting (a free
 * host sleeps) is not "no internet": someone would go looking for a signal they already have.
 */
export function useNoAnswer(): string {
  const { t } = useTranslation();
  return useDeviceOnline() ? t('staff.serverSilent') : t('staff.needsInternet');
}

/** In the place of what only the server knows. It loads by itself when there is an answer. */
export function NotConnected({ stale = false }: { stale?: boolean }) {
  const { t } = useTranslation();
  const phoneOnline = useDeviceOnline();
  return (
    <Alert tone="warning" icon={phoneOnline ? CloudOff : WifiOff}>
      {stale
        ? t('dashboard.offlineStale')
        : phoneOnline
          ? t('staff.serverWaiting')
          : t('staff.needsInternet')}
    </Alert>
  );
}

/** Turns an API failure into one sentence the person can act on. `other` is for unknown ones. */
export function useErrorMessage(other?: string) {
  const { t } = useTranslation();
  const noAnswer = useNoAnswer();
  return (error: unknown): string => {
    if (error instanceof NetworkError) return noAnswer;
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
          <Link to="/staff/login" className={`${primaryButton} min-h-11 px-4`}>
            {t('staff.signInAgain')}
          </Link>
        ) : (
          <button type="button" onClick={onRetry} className={`${secondaryButton} min-h-11 px-4`}>
            {t('pwa.tryAgain')}
          </button>
        )
      }
    >
      {errorMessage(error)}
    </Alert>
  );
}

/**
 * What stands in for a screen's data until there is some: "Loading…", also while trying again, or
 * why it could not load. Without it an empty screen reads as "there are none", for up to a minute
 * when the server was asleep.
 */
export function LoadState({
  from,
  onRetry,
}: {
  from: { data: unknown; error: unknown; loading: boolean; reload: () => Promise<void> };
  onRetry?: () => void;
}) {
  if (from.data === undefined && from.loading) return <Loading />;
  if (from.error == null) return null;
  return <LoadProblem error={from.error} onRetry={onRetry ?? (() => void from.reload())} />;
}

/** The same for one part of a screen that asks again by itself: only why. */
export function LoadFailed({ error }: { error: unknown }) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage(t('staff.loadFailed'));
  return <p className="text-base text-ink-2">{errorMessage(error)}</p>;
}

export function Loading() {
  const { t } = useTranslation();
  return (
    <p role="status" className="text-base text-ink-2">
      {t('dashboard.loading')}
    </p>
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
