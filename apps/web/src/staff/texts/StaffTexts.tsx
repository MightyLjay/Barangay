import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { FieldError } from '../../components/Field';
import {
  CircleCheck,
  LifeBuoy,
  MessageSquareText,
  Phone,
  RefreshCw,
  ScrollText,
} from 'lucide-react';
import type { SmsMessage } from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { fetchSmsInbox, markSmsHandled } from '../../lib/admin';
import { refreshAfterChange } from '../../lib/staff';
import { formatDateTime, formatPhone, formatRelativeTime, telHref } from '../../lib/format';
import { useStaffSession } from '../hooks';
import {
  LoadState,
  PageTitle,
  card,
  linkButton,
  primaryButton,
  secondaryButton,
  useErrorMessage,
  usePolling,
  useServerData,
} from '../ui';

/** Set by the new-request form when it was opened from a text. */
export type FromText = { id: string; phone: string; body: string };

/**
 * Texts the server couldn't read (no HELP, SAFE… at the start). A person reads each one: most are
 * questions or thanks, but "pls tulong baha na" is an emergency in other words — those come first.
 */
export default function StaffTexts() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { session } = useStaffSession();
  const notice = (useLocation().state as { notice?: string } | null)?.notice ?? null;
  const inbox = useServerData(fetchSmsInbox, []);
  usePolling(() => void inbox.reload(), 30_000, true);
  const [done, setDone] = useState<string | null>(null);

  function removed(id: string) {
    inbox.setData((current) =>
      current ? { ...current, items: current.items.filter((m) => m.id !== id) } : current,
    );
    setDone(t('texts.done'));
    // The banner on the request list counts these.
    void refreshAfterChange().catch(() => {});
  }

  const items = inbox.data?.items ?? [];
  const isAdmin = session?.user.role === 'admin';

  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={{ to: '/staff', label: t('staff.nav.requests') }}
        title={t('texts.title')}
        hint={t('texts.hint')}
        actions={
          <>
            {isAdmin && (
              <Link to="/staff/manage/texts" className={secondaryButton}>
                <ScrollText aria-hidden="true" className="size-5" />
                {t('texts.allTexts')}
              </Link>
            )}
            <button
              type="button"
              onClick={() => void inbox.reload()}
              disabled={inbox.loading}
              aria-label={t('texts.refresh')}
              className={`${secondaryButton} max-sm:w-13 max-sm:px-0`}
            >
              <RefreshCw
                aria-hidden="true"
                className={`size-5 ${inbox.loading ? 'motion-safe:animate-spin' : ''}`}
              />
              <span className="max-sm:hidden">{t('texts.refresh')}</span>
            </button>
          </>
        }
      />
      {inbox.loadedAt && (
        <p className="text-sm text-ink-2" aria-live="polite">
          {t('texts.updated', { time: formatRelativeTime(inbox.loadedAt, lang) })}
        </p>
      )}
      {(notice ?? done) && (
        <Alert tone="success" icon={CircleCheck}>
          {notice ?? done}
        </Alert>
      )}
      <LoadState from={inbox} />

      {inbox.data && items.length === 0 && (
        <p className="flex items-center gap-3 rounded-md bg-white p-5 text-base">
          <MessageSquareText aria-hidden="true" className="size-6 shrink-0 text-ink-2" />
          {t('texts.empty')}
        </p>
      )}

      <ul className="grid items-start gap-4 xl:grid-cols-2">
        {items.map((message) => (
          <TextCard key={message.id} message={message} onDone={() => removed(message.id)} />
        ))}
      </ul>
    </div>
  );
}

function TextCard({ message, onDone }: { message: SmsMessage; onDone: () => void }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const errorMessage = useErrorMessage();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const phone = formatPhone(message.phone);

  async function markDone() {
    setBusy(true);
    setFailure(null);
    try {
      await markSmsHandled(message.id);
      onDone();
    } catch (err) {
      setFailure(errorMessage(err));
      setBusy(false);
    }
  }

  const fromText: FromText = { id: message.id, phone: message.phone, body: message.body };
  return (
    <li
      // Amber, not red: red stays reserved for Request Help and 911 (DESIGN §9).
      className={`${card} flex flex-col gap-3`}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-base font-bold text-ink tabular-nums">{phone}</p>
        <p className="text-sm text-ink-2">
          {t('texts.received', { time: formatDateTime(message.createdAt, i18n.language) })}
        </p>
      </div>
      {message.mentionsHelp && (
        <p className="flex items-center gap-2 self-start rounded-full bg-signal px-4 py-1.5 text-base font-semibold">
          <LifeBuoy aria-hidden="true" className="size-5" />
          {t('texts.mentionsHelp')}
        </p>
      )}
      {/* The text exactly as sent — typed by the public, so shown as plain text only. */}
      <p className="rounded-md bg-wash px-3 py-2 text-lg break-words whitespace-pre-wrap text-ink">
        {message.body}
      </p>
      {failure && <FieldError>{failure}</FieldError>}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => navigate('/staff/new', { state: { fromText } })}
          className={primaryButton}
        >
          {t('texts.makeRequest')}
        </button>
        <a href={telHref(message.phone)} className={secondaryButton}>
          <Phone aria-hidden="true" className="size-5" />
          {t('texts.call', { phone })}
        </a>
        <button
          type="button"
          onClick={() => void markDone()}
          disabled={busy}
          className={linkButton}
        >
          <CircleCheck aria-hidden="true" className="size-5" />
          {t('texts.markDone')}
        </button>
      </div>
    </li>
  );
}
