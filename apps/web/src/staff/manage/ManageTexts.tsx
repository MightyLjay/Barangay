import { useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { FieldError } from '../../components/Field';
import type { TFunction } from 'i18next';
import {
  ArrowDownLeft,
  ArrowUpRight,
  FlaskConical,
  MessageSquareText,
  Search,
  Send,
  TriangleAlert,
} from 'lucide-react';
import {
  SMS_LOG_PAGE_SIZE,
  normalizePhMobile,
  type SmsMessage,
  type SmsSimulateResponse,
} from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import { useReference } from '../../hooks/useReference';
import { fetchSmsLog, simulateSms } from '../../lib/admin';
import { formatDateTime, formatPhone } from '../../lib/format';
import {
  LoadProblem,
  Field,
  PageTitle,
  card,
  linkButton,
  primaryButton,
  secondaryButton,
  useErrorMessage,
  useServerData,
} from '../ui';

/** Every text in and out (admins). Phone numbers are personal data — this is for checking, not browsing. */
export default function ManageTexts() {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const [phone, setPhone] = useState<string | null>(null);
  const log = useServerData(() => fetchSmsLog({ phone: phone ?? undefined }), [phone]);
  const [olderBusy, setOlderBusy] = useState(false);
  const [olderError, setOlderError] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(true);
  const items = log.data?.items ?? [];
  // Counts list changes (a new filter, a reload): an older page asked for before must change nothing.
  const listVersion = useRef(0);

  async function showOlder() {
    const last = items.at(-1);
    if (!last) return;
    const version = listVersion.current;
    setOlderBusy(true);
    setOlderError(null);
    try {
      const older = await fetchSmsLog({ before: last.id, phone: phone ?? undefined });
      if (listVersion.current !== version) return;
      // Only add the page to the list it continues (it may have been reloaded meanwhile).
      log.setData((current) =>
        current?.items.at(-1)?.id === last.id
          ? { ...current, items: [...current.items, ...older.items] }
          : current,
      );
      setHasMore(older.items.length === SMS_LOG_PAGE_SIZE);
    } catch (err) {
      if (listVersion.current === version) setOlderError(errorMessage(err));
    } finally {
      setOlderBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={{ to: '/staff/manage', label: t('manage.title') }}
        title={t('texts.logTitle')}
        hint={t('texts.logHint')}
        actions={
          <Link to="/staff/texts" className={secondaryButton}>
            <MessageSquareText aria-hidden="true" className="size-5" />
            {t('texts.title')}
          </Link>
        }
      />

      <div
        className={`grid items-start gap-5 ${log.data?.canSimulate ? 'xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : ''}`}
      >
        {log.data?.canSimulate && (
          <Simulator
            onSent={(sentFrom) => {
              listVersion.current += 1;
              setHasMore(true);
              if (phone === null || phone === sentFrom) void log.reload();
            }}
          />
        )}

        <div className="flex min-w-0 flex-col gap-5">
          <PhoneFilter
            current={phone}
            onChange={(next) => {
              listVersion.current += 1;
              setHasMore(true);
              setPhone(next);
            }}
          />

          {log.error != null && <LoadProblem error={log.error} onRetry={() => void log.reload()} />}
          {log.data && items.length === 0 && (
            <p className="text-base text-ink-2">{t('texts.noneYet')}</p>
          )}

          <ul className="flex flex-col divide-y divide-rule overflow-hidden rounded-md bg-white">
            {items.map((message) => (
              <LogRow key={message.id} message={message} />
            ))}
          </ul>
          {items.length >= SMS_LOG_PAGE_SIZE && hasMore && (
            <button
              type="button"
              onClick={() => void showOlder()}
              disabled={olderBusy}
              className={`${secondaryButton} self-start`}
            >
              {t('texts.older')}
            </button>
          )}
          {olderError && (
            <Alert tone="warning" icon={TriangleAlert}>
              {olderError}
            </Alert>
          )}
        </div>
      </div>
    </div>
  );
}

function PhoneFilter({
  current,
  onChange,
}: {
  current: string | null;
  onChange: (phone: string | null) => void;
}) {
  const { t } = useTranslation();
  const [value, setValue] = useState(current ? formatPhone(current) : '');
  const [error, setError] = useState<string | undefined>();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!value.trim()) return onChange(null);
    const normalized = normalizePhMobile(value);
    if (!normalized) return setError(t('profile.phoneInvalid'));
    setError(undefined);
    onChange(normalized);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-wrap items-end gap-2">
      <div className="min-w-60 flex-1">
        <Field label={t('texts.filterPhone')} error={error}>
          <input
            type="tel"
            inputMode="tel"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-invalid={Boolean(error)}
            className={inputClass}
          />
        </Field>
      </div>
      <button type="submit" className={secondaryButton}>
        <Search aria-hidden="true" className="size-5" />
        {t('texts.filter')}
      </button>
      {current && (
        <button
          type="button"
          onClick={() => {
            setValue('');
            setError(undefined);
            onChange(null);
          }}
          className={linkButton}
        >
          {t('texts.clearFilter')}
        </button>
      )}
    </form>
  );
}

/** What happened to a text, in words: read as HELP, sent, failed after 5 tries… */
function outcome(message: SmsMessage, t: TFunction<'translation'>): string {
  if (message.direction === 'out') {
    if (message.status === 'failed') {
      return t('texts.failedAfter', { count: message.attempts, error: message.error ?? '—' });
    }
    return t(`texts.status.${message.status}`);
  }
  if (message.parseStatus === 'ignored') return t('texts.ignored');
  if (message.parsedCommand) return t('texts.readAs', { command: message.parsedCommand });
  return t('texts.unreadable');
}

function LogRow({ message }: { message: SmsMessage }) {
  const { t, i18n } = useTranslation();
  const incoming = message.direction === 'in';
  const Icon = incoming ? ArrowDownLeft : ArrowUpRight;
  const problem =
    message.status === 'failed' ||
    (incoming && message.parseStatus === 'failed' && !message.handledAt);
  return (
    <li className="flex gap-3 px-5 py-4">
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink-2" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="flex flex-wrap items-baseline gap-x-3 text-sm text-ink-2">
          <span className="font-semibold text-ink">
            {incoming ? t('texts.in') : t('texts.out')} ·{' '}
            <span className="tabular-nums">{formatPhone(message.phone)}</span>
          </span>
          <span>{formatDateTime(message.createdAt, i18n.language)}</span>
        </p>
        <p className="text-base break-words whitespace-pre-wrap text-ink">{message.body}</p>
        <p className={`text-sm ${problem ? 'font-semibold text-ink' : 'text-ink-2'}`}>
          {outcome(message, t)}
          {message.helpRequestId && message.helpRequestRef != null && (
            <>
              {' · '}
              <Link
                to={`/staff/requests/${message.helpRequestId}`}
                className="font-semibold text-safe underline-offset-4 hover:underline"
              >
                {t('texts.request', { ref: message.helpRequestRef })}
              </Link>
            </>
          )}
          {message.handledByName && ` · ${t('texts.handledBy', { name: message.handledByName })}`}
        </p>
      </div>
    </li>
  );
}

/** Development only (the server refuses it in production): type a text instead of using a phone. */
function Simulator({ onSent }: { onSent: (phone: string) => void }) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const { barangays } = useReference();
  const [from, setFrom] = useState('0917 000 0001');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'from' | 'message', string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [result, setResult] = useState<SmsSimulateResponse | null>(null);
  const [busy, setBusy] = useState(false);

  const place = barangays.find((b) => !b.archived)?.name ?? 'Poblacion';
  const examples = [
    `TULONG SAGIP 5 ${place} tabi ng kapilya`,
    `LIGTAS 4 Juan Cruz ${place}`,
    'STATUS',
    `EVAC ${place}`,
    'pls po tulong baha na dito',
  ];

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: typeof errors = {};
    const phone = normalizePhMobile(from);
    if (!phone) next.from = t('profile.phoneInvalid');
    if (!message.trim()) next.message = t('manage.required');
    setErrors(next);
    if (!phone || Object.keys(next).length > 0) return;
    setBusy(true);
    setFailure(null);
    try {
      const answer = await simulateSms({ from: phone, message: message.trim() });
      setResult(answer);
      onSent(phone);
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      className={`${card} flex flex-col gap-4 xl:sticky xl:top-26 xl:order-last`}
      aria-labelledby="sim-heading"
    >
      <div className="flex flex-col gap-1">
        <h3 id="sim-heading" className="flex items-center gap-2 text-lg font-bold text-ink">
          <FlaskConical aria-hidden="true" className="size-5" />
          {t('texts.simTitle')}
        </h3>
        <p className="text-base text-ink-2">{t('texts.simHint')}</p>
      </div>
      <form onSubmit={submit} noValidate className="flex flex-col gap-4">
        <Field label={t('texts.simFrom')} error={errors.from}>
          <input
            type="tel"
            inputMode="tel"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            aria-invalid={Boolean(errors.from)}
            className={inputClass}
          />
        </Field>
        <Field label={t('texts.simMessage')} error={errors.message}>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={2}
            maxLength={480}
            aria-invalid={Boolean(errors.message)}
            className={inputClass}
          />
        </Field>
        <div className="flex flex-col gap-2">
          <p className="text-sm text-ink-2">{t('texts.simExamples')}</p>
          <div className="flex flex-wrap gap-2">
            {examples.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => setMessage(example)}
                className="min-h-11 rounded-full bg-wash px-4 font-mono text-sm hover:bg-safe-wash"
              >
                {example}
              </button>
            ))}
          </div>
        </div>
        {failure && <FieldError>{failure}</FieldError>}
        <button type="submit" disabled={busy} className={`${primaryButton} self-start`}>
          <Send aria-hidden="true" className="size-5" />
          {t('texts.simSend')}
        </button>
      </form>
      {result && (
        <div className="flex flex-col gap-2 border-t border-rule pt-4" aria-live="polite">
          <p className="text-base font-semibold text-ink">
            {result.message.parsedCommand
              ? t('texts.simDone', { command: result.message.parsedCommand })
              : result.message.parseStatus === 'failed'
                ? t('texts.simUnreadable')
                : t('texts.ignored')}
          </p>
          {result.replies.length > 0 ? (
            <>
              <p className="text-sm text-ink-2">{t('texts.simReply')}</p>
              {result.replies.map((reply) => (
                <p
                  key={reply.id}
                  className="rounded-md bg-wash px-3 py-2 text-base break-words text-ink"
                >
                  {reply.body}
                </p>
              ))}
            </>
          ) : (
            <p className="text-base text-ink-2">{t('texts.simNoReply')}</p>
          )}
        </div>
      )}
    </section>
  );
}
