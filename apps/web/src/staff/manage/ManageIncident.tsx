import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldError } from '../../components/Field';
import { CircleCheck, Info, Save } from 'lucide-react';
import { INCIDENT_TYPES, WIND_SIGNALS, type Incident, type IncidentType } from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import {
  closeIncident,
  createIncident,
  fetchIncidents,
  onlyChanges,
  updateIncident,
} from '../../lib/admin';
import { ApiError } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import {
  Field,
  LoadProblem,
  PageTitle,
  card,
  focusFirstError,
  primaryButton,
  secondaryButton,
  useErrorMessage,
  usePause,
  useServerData,
} from '../ui';
import { useEdits } from './useEdits';

/**
 * The current emergency. Declaring one shows a banner to every resident and groups new
 * requests and check-ins under it; closing it removes the banner. One at a time.
 */
export default function ManageIncident() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const list = useServerData(fetchIncidents, []);
  const [notice, setNotice] = useState<string | null>(null);
  const [taken, setTaken] = useState(false);
  const active = list.data?.find((i) => i.status === 'active') ?? null;
  const past = (list.data ?? []).filter((i) => i.status === 'closed');

  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={{ to: '/staff/manage', label: t('manage.title') }}
        title={t('manage.incidentTitle')}
        hint={t('manage.incidentLongHint')}
      />
      {notice && (
        <Alert tone="success" icon={CircleCheck}>
          {notice}
        </Alert>
      )}
      {taken && active && (
        <Alert tone="info" icon={Info}>
          {t('manage.incidentTaken')}
        </Alert>
      )}
      {list.error != null && <LoadProblem error={list.error} onRetry={() => void list.reload()} />}
      {list.data &&
        (active ? (
          <ActiveIncident
            key={active.id}
            incident={active}
            onSaved={(message, saved) => {
              setTaken(false);
              setNotice(message);
              if (saved) list.setData((all) => all?.map((i) => (i.id === saved.id ? saved : i)));
              void list.reload();
            }}
          />
        ) : (
          <NewIncident
            onSaved={(message) => {
              setNotice(message);
              void list.reload();
            }}
            onTaken={() => {
              setTaken(true);
              void list.reload();
            }}
          />
        ))}

      {past.length > 0 && (
        <section className={`${card} flex max-w-4xl flex-col gap-2`} aria-labelledby="past-heading">
          <h3 id="past-heading" className="text-heading">
            {t('manage.pastIncidents')}
          </h3>
          <ul className="flex flex-col">
            {past.map((incident) => (
              <li key={incident.id} className="border-b border-rule py-3 last:border-0">
                <p className="text-base font-semibold text-ink">
                  {t(`incident.type.${incident.type}`)} · {incident.name}
                </p>
                <p className="text-base text-ink-2">
                  {formatDateTime(incident.startedAt, lang)} –{' '}
                  {incident.closedAt ? formatDateTime(incident.closedAt, lang) : ''}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function IncidentFields({
  name,
  type,
  error,
  onName,
  onType,
  signal,
  onSignal,
}: {
  name: string;
  type: IncidentType;
  error?: string;
  onName: (value: string) => void;
  onType: (value: IncidentType) => void;
  signal: number | null;
  onSignal: (value: number | null) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      {type === 'typhoon' && (
        <Field label={t('manage.windSignal')} hint={t('manage.windSignalHint')}>
          <select
            value={signal ?? ''}
            onChange={(e) => onSignal(e.target.value ? Number(e.target.value) : null)}
            className={inputClass}
          >
            <option value="">{t('manage.windSignalNone')}</option>
            {WIND_SIGNALS.map((n) => (
              <option key={n} value={n}>
                {t('windSignal.tag', { n })}
              </option>
            ))}
          </select>
        </Field>
      )}
      <Field label={t('manage.incidentType')}>
        <select
          value={type}
          onChange={(e) => onType(e.target.value as IncidentType)}
          className={inputClass}
        >
          {INCIDENT_TYPES.map((value) => (
            <option key={value} value={value}>
              {t(`incident.type.${value}`)}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('manage.incidentName')} hint={t('manage.incidentNameHint')} error={error}>
        <input
          value={name}
          onChange={(e) => onName(e.target.value)}
          maxLength={120}
          aria-invalid={Boolean(error)}
          className={inputClass}
        />
      </Field>
    </>
  );
}

function NewIncident({
  onSaved,
  onTaken,
}: {
  onSaved: (message: string) => void;
  /** Another admin declared one first. */
  onTaken: () => void;
}) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const [name, setName] = useState('');
  const [type, setType] = useState<IncidentType>('typhoon');
  const [signal, setSignal] = useState<number | null>(null);
  const [error, setError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) {
      setError(t('manage.required'));
      return focusFirstError(event.currentTarget);
    }
    setError(undefined);
    setBusy(true);
    setFailure(null);
    try {
      await createIncident({
        name: name.trim(),
        type,
        windSignal: type === 'typhoon' ? signal : null,
      });
      onSaved(t('manage.incidentStarted'));
    } catch (err) {
      setFailure(errorMessage(err));
      if (err instanceof ApiError && err.code === 'incident_active') onTaken();
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate className={`${card} flex max-w-4xl flex-col gap-5`}>
      <h3 className="text-heading">{t('manage.noIncident')}</h3>
      <p className="text-base text-ink">{t('manage.startHint')}</p>
      <IncidentFields
        name={name}
        type={type}
        error={error}
        onName={setName}
        onType={setType}
        signal={signal}
        onSignal={setSignal}
      />
      {failure && <FieldError>{failure}</FieldError>}
      <button type="submit" disabled={busy} className={primaryButton}>
        {t('manage.startIncident')}
      </button>
    </form>
  );
}

function ActiveIncident({
  incident,
  onSaved,
}: {
  incident: Incident;
  onSaved: (message: string, saved?: Incident) => void;
}) {
  const { t, i18n } = useTranslation();
  const errorMessage = useErrorMessage();
  const server = { name: incident.name, type: incident.type, windSignal: incident.windSignal };
  const { form, edit, clear } = useEdits(server);
  /** The emergency as this person has seen it: another admin may have changed it since. */
  const [seen, setSeen] = useState(server);
  const [error, setError] = useState<string | undefined>();
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [paused, pause] = usePause();

  async function run(action: () => Promise<Incident | undefined>, message: string) {
    setBusy(true);
    setFailure(null);
    try {
      onSaved(message, await action());
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form.name.trim()) {
      setError(t('manage.required'));
      return focusFirstError(event.currentTarget);
    }
    setError(undefined);
    const windSignal = form.type === 'typhoon' ? form.windSignal : null;
    const changes = onlyChanges({ name: form.name.trim(), type: form.type, windSignal }, server);
    void run(async () => {
      const saved = changes ? await updateIncident(incident.id, changes) : undefined;
      setSeen({ ...server, ...changes });
      clear();
      return saved;
    }, t('manage.saved'));
  }

  return (
    <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <form onSubmit={submit} noValidate className={`${card} flex max-w-4xl flex-col gap-5`}>
        <div>
          <p className="text-heading">{t('incident.current')}</p>
          <p className="text-base text-ink">
            {t('dashboard.since', { time: formatDateTime(incident.startedAt, i18n.language) })}
          </p>
        </div>
        {onlyChanges(server, seen) && (
          <Alert tone="info" icon={Info}>
            {t('manage.incidentChanged')}
          </Alert>
        )}
        <IncidentFields
          name={form.name}
          type={form.type}
          error={error}
          onName={(name) => edit({ name })}
          onType={(type) => edit({ type })}
          signal={form.windSignal}
          onSignal={(windSignal) => edit({ windSignal })}
        />
        <button type="submit" disabled={busy} className={primaryButton}>
          <Save aria-hidden="true" className="size-5" />
          {t('manage.save')}
        </button>
      </form>

      <section className={`${card} flex flex-col gap-3`}>
        <h3 className="text-heading">{t('manage.closeIncident')}</h3>
        <p className="text-base text-ink">{t('manage.closeHint')}</p>
        {confirmClose ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              aria-disabled={paused}
              onClick={() => {
                if (paused) return;
                void run(() => closeIncident(incident.id), t('manage.incidentClosed'));
              }}
              className={primaryButton}
            >
              {t('manage.closeConfirm')}
            </button>
            <button
              type="button"
              onClick={() => setConfirmClose(false)}
              className={secondaryButton}
            >
              {t('staff.cancel')}
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => {
              pause(); // "Yes" appears right here: a double tap must not press it too
              setConfirmClose(true);
            }}
            className={`${secondaryButton} self-start`}
          >
            {t('manage.closeIncident')}
          </button>
        )}
      </section>
      {failure && (
        <div className="xl:col-span-2">
          <FieldError>{failure}</FieldError>
        </div>
      )}
    </div>
  );
}
