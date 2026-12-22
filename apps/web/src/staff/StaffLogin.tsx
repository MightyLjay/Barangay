import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LayoutDashboard, LoaderCircle, LogIn, Truck, type LucideIcon } from 'lucide-react';
import type { StaffRole } from '@barangay/shared';
import { PageHeader } from '../components/PageHeader';
import { errorClass, inputClass } from '../components/formStyles';
import { useDeviceOnline } from '../hooks/useConnectivity';
import { useReference } from '../hooks/useReference';
import { ApiError, NetworkError } from '../lib/api';
import { signIn, signInDemo } from '../lib/staff';
import { useStaffOutbox, useStaffSession } from './hooks';

const DEMO_ROLES: { role: StaffRole; icon: LucideIcon }[] = [
  { role: 'admin', icon: LayoutDashboard },
  { role: 'responder', icon: Truck },
];

/**
 * Public demo only: one click signs in as the fictional municipality's admin or responder. The
 * server may have been asleep (free hosting), so after a few seconds it says why it is waiting.
 */
function DemoSignIn() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [busy, setBusy] = useState<StaffRole | null>(null);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Waking the server can take a minute: if they leave this screen meanwhile, don't pull them back.
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => {
      here.current = false;
    };
  }, []);

  async function start(role: StaffRole) {
    setBusy(role);
    setError(null);
    const timer = window.setTimeout(() => setSlow(true), 4000);
    try {
      const signedIn = await signInDemo(role, () => here.current);
      if (signedIn && here.current)
        navigate(role === 'admin' ? '/staff/dashboard' : '/staff', { replace: true });
    } catch (err) {
      if (err instanceof NetworkError) setError(t('staff.loginOffline'));
      else if (err instanceof ApiError && err.status === 429) setError(t('staff.tooManyAttempts'));
      else setError(t('staff.loginFailed'));
    } finally {
      window.clearTimeout(timer);
      setBusy(null);
      setSlow(false);
    }
  }

  return (
    <section
      aria-labelledby="demo-heading"
      className="flex flex-col gap-4 rounded-md border-2 border-chart/15 bg-white p-4 lg:p-5"
    >
      <div className="flex flex-col gap-1">
        <h3 id="demo-heading" className="text-xl font-bold text-chart">
          {t('staff.demoTitle')}
        </h3>
        <p className="text-base text-chart-2">{t('staff.demoHint')}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {DEMO_ROLES.map(({ role, icon: Icon }) => (
          <button
            key={role}
            type="button"
            disabled={busy !== null}
            onClick={() => void start(role)}
            className="flex min-h-16 items-center gap-3 rounded-md bg-chart px-4 py-3 text-left text-white hover:bg-chart-2 disabled:opacity-60"
          >
            {busy === role ? (
              <LoaderCircle aria-hidden="true" className="size-6 shrink-0 animate-spin" />
            ) : (
              <Icon aria-hidden="true" className="size-6 shrink-0" />
            )}
            <span className="flex flex-col leading-tight">
              <span className="text-lg font-bold">
                {t(role === 'admin' ? 'staff.demoAdmin' : 'staff.demoResponder')}
              </span>
              <span className="text-sm text-white/80">
                {t(role === 'admin' ? 'staff.demoAdminHint' : 'staff.demoResponderHint')}
              </span>
            </span>
          </button>
        ))}
      </div>
      {slow && (
        <p role="status" className="text-base text-chart">
          {t('staff.demoWaking')}
        </p>
      )}
      {error && (
        <p role="alert" className={errorClass}>
          {error}
        </p>
      )}
    </section>
  );
}

/**
 * First visit and the server hasn't answered yet, so this page can't know if it is the demo. Say
 * what we are waiting for (not at once: an awake server answers before anyone could read it).
 */
function ServerStarting() {
  const { t } = useTranslation();
  const [show, setShow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setShow(true), 1500);
    return () => window.clearTimeout(timer);
  }, []);
  if (!show) return null;
  return (
    <p
      role="status"
      className="flex items-start gap-3 rounded-md border-2 border-chart/15 bg-white p-4 text-base text-chart"
    >
      <LoaderCircle
        aria-hidden="true"
        className="mt-0.5 size-6 shrink-0 motion-safe:animate-spin"
      />
      {t('staff.connecting')}
    </p>
  );
}

export function StaffLogin() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { loaded, meta } = useReference();
  const deviceOnline = useDeviceOnline();
  const { session } = useStaffSession();
  const { events, logs } = useStaffOutbox();
  const waiting = [...events, ...logs].filter((op) => op.state === 'pending').length;

  const [email, setEmail] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const emailValue = email ?? session?.user.email ?? '';

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!emailValue.trim() || !password) return setError(t('staff.required'));
    setError(null);
    setBusy(true);
    try {
      await signIn(emailValue.trim(), password);
      navigate('/staff', { replace: true });
    } catch (err) {
      if (err instanceof NetworkError) setError(t('staff.loginOffline'));
      else if (err instanceof ApiError && err.status === 401)
        setError(t('staff.invalidCredentials'));
      else if (err instanceof ApiError && err.status === 429) setError(t('staff.tooManyAttempts'));
      else setError(t('staff.loginFailed'));
    } finally {
      setBusy(false);
      setPassword('');
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader title={t('staff.loginTitle')}>
        <p className="text-base text-chart-2">{t('staff.loginHint')}</p>
      </PageHeader>

      {session?.expired && (
        <p className="border-l-4 border-chart bg-white px-4 py-3 text-base font-medium text-chart">
          {waiting > 0 ? t('staff.expiredPending', { count: waiting }) : t('staff.expired')}
        </p>
      )}

      {loaded && !meta && deviceOnline && <ServerStarting />}

      {meta?.demo && (
        <>
          <DemoSignIn />
          <h3 className="text-lg font-bold text-chart">{t('staff.demoOr')}</h3>
        </>
      )}

      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <label className="flex flex-col gap-1 text-base font-semibold text-chart">
          {t('staff.email')}
          <input
            type="email"
            autoComplete="username"
            inputMode="email"
            value={emailValue}
            onChange={(e) => setEmail(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="flex flex-col gap-1 text-base font-semibold text-chart">
          {t('staff.password')}
          <input
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClass}
          />
        </label>
        {session && (
          <p className="text-sm text-chart-2">
            {t('staff.otherUserWarning', { name: session.user.name })}
          </p>
        )}
        {error && (
          <p role="alert" className={errorClass}>
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={busy}
          className="flex min-h-14 items-center justify-center gap-2 rounded-md bg-chart px-4 text-lg font-bold text-white hover:bg-chart-2 disabled:opacity-60"
        >
          <LogIn aria-hidden="true" className="size-6" />
          {busy ? t('staff.signingIn') : t('staff.signIn')}
        </button>
      </form>
    </div>
  );
}
