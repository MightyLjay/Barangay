import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldError } from '../../components/Field';
import {
  CircleCheck,
  MessageSquareText,
  PencilLine,
  Send,
  Smartphone,
  TriangleAlert,
  Undo2,
} from 'lucide-react';
import {
  BROADCAST_MAX_LENGTH,
  type Broadcast,
  type BroadcastInput,
  type BroadcastPreview,
  type SendBroadcastInput,
  type SmsTextPreview,
} from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import { useReference } from '../../hooks/useReference';
import {
  fetchBroadcasts,
  previewBroadcast,
  sendBroadcast,
  withdrawBroadcast,
} from '../../lib/admin';
import { NetworkError } from '../../lib/api';
import { formatCount, formatDateTime, formatPeso } from '../../lib/format';
import { useStaffSession } from '../hooks';
import {
  Field,
  LoadProblem,
  PageTitle,
  card,
  focusFirstError,
  linkButton,
  primaryButton,
  secondaryButton,
  useErrorMessage,
  usePolling,
  useServerData,
} from '../ui';

/**
 * Alerts from the LGU to residents (DESIGN §5). Admins write one, check exactly who gets it, what
 * the text will look like and what it costs, then send. Responders see what was sent, so they can
 * repeat it to people on the ground.
 */
export default function StaffAlerts() {
  const { t } = useTranslation();
  const { session } = useStaffSession();
  const isAdmin = session?.user.role === 'admin';
  const list = useServerData(fetchBroadcasts, []);
  const items = list.data?.items ?? [];
  // While texts are still going out, keep the counts moving.
  usePolling(
    () => void list.reload(),
    10_000,
    items.some((b) => b.delivery.queued > 0),
  );
  const [notice, setNotice] = useState<string | null>(null);

  function replace(next: Broadcast) {
    list.setData((current) =>
      current
        ? {
            items: current.items.some((b) => b.id === next.id)
              ? current.items.map((b) => (b.id === next.id ? next : b))
              : [next, ...current.items],
          }
        : current,
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        title={t('alertsAdmin.title')}
        hint={isAdmin ? t('alertsAdmin.hintAdmin') : t('alertsAdmin.hint')}
      />
      {notice && (
        <Alert tone="success" icon={CircleCheck}>
          {notice}
        </Alert>
      )}
      <div
        className={`grid items-start gap-6 [&>*]:min-w-0 ${isAdmin ? 'xl:grid-cols-[minmax(0,6fr)_minmax(0,5fr)]' : ''}`}
      >
        {isAdmin && (
          <Compose
            onNoAnswer={() => void list.reload()}
            onSent={(sent) => {
              replace(sent);
              setNotice(
                sent.recipientCount > 0
                  ? t('alertsAdmin.sentNoticeSms', { count: sent.recipientCount })
                  : t('alertsAdmin.sentNotice'),
              );
            }}
          />
        )}

        <section aria-labelledby="sent-heading" className="flex flex-col gap-3">
          <h3 id="sent-heading" className="text-heading">
            {t('alertsAdmin.sentTitle')}
          </h3>
          {list.error != null && (
            <LoadProblem error={list.error} onRetry={() => void list.reload()} />
          )}
          {list.data && items.length === 0 && (
            <p className="text-base text-ink-2">{t('alertsAdmin.none')}</p>
          )}
          <ul className="flex flex-col gap-3">
            {items.map((alert) => (
              <SentAlert
                key={alert.id}
                alert={alert}
                canWithdraw={isAdmin}
                onWithdrawn={(next) => {
                  replace(next);
                  setNotice(t('alertsAdmin.withdrawDone'));
                }}
              />
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

/** "Everyone in Demo Municipality" or "Poblacion, San Isidro". */
function useTargetLabel() {
  const { t } = useTranslation();
  const { meta, barangays } = useReference();
  return (ids: number[]) =>
    ids.length === 0
      ? t('alertsAdmin.everyone', { org: meta?.org.name ?? '' })
      : ids.map((id) => barangays.find((b) => b.id === id)?.name ?? `#${id}`).join(', ');
}

type Draft = {
  bodyEn: string;
  bodyTl: string;
  scope: 'all' | 'some';
  barangayIds: number[];
  sendSms: boolean;
};
const EMPTY: Draft = { bodyEn: '', bodyTl: '', scope: 'all', barangayIds: [], sendSms: true };

function Compose({
  onSent,
  onNoAnswer,
}: {
  onSent: (sent: Broadcast) => void;
  /** The alert may or may not have gone out: look at the sent list again. */
  onNoAnswer: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const errorMessage = useErrorMessage();
  const { meta, barangays } = useReference();
  const targetLabel = useTargetLabel();
  const choices = barangays.filter((b) => !b.archived);
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<'bodyEn' | 'barangays', string>>>({});
  // The preview belongs to one exact draft: any change means checking again.
  const [review, setReview] = useState<Checked | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  /**
   * The same words, places and SMS choice keep one id until an alert is sent, also after "Change
   * the message": the server sends an id only once, so nobody is texted (and paid for) twice.
   */
  const sendIds = useRef(new Map<string, string>());
  /** The last alert that got no answer: it may be out already. */
  const [unanswered, setUnanswered] = useState<string | null>(null);

  // Counts edits, so a preview that comes back after the draft changed is thrown away.
  const edits = useRef(0);

  function change(patch: Partial<Draft>) {
    edits.current += 1;
    setDraft((current) => ({ ...current, ...patch }));
    setReview(null);
  }

  async function check(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: typeof errors = {};
    if (!draft.bodyEn.trim()) next.bodyEn = t('manage.required');
    if (draft.scope === 'some' && draft.barangayIds.length === 0) {
      next.barangays = t('alertsAdmin.pickBarangay');
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return focusFirstError(event.currentTarget);
    const input: BroadcastInput = {
      bodyEn: draft.bodyEn.trim(),
      bodyTl: draft.bodyTl.trim() || null,
      targetBarangayIds: draft.scope === 'all' ? [] : draft.barangayIds,
      sendSms: draft.sendSms,
    };
    setBusy(true);
    setFailure(null);
    const checkedEdit = edits.current;
    try {
      const preview = await previewBroadcast(input);
      if (edits.current === checkedEdit) {
        const same = sameAlert(input);
        const sendId = sendIds.current.get(same) ?? crypto.randomUUID();
        sendIds.current.set(same, sendId);
        setReview({ input: { ...input, sendId }, preview });
      }
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function confirm() {
    if (!review) return;
    setBusy(true);
    setFailure(null);
    try {
      const sent = await sendBroadcast(review.input);
      sendIds.current.clear();
      setUnanswered(null);
      setDraft(EMPTY);
      setReview(null);
      onSent(sent);
    } catch (err) {
      if (err instanceof NetworkError) {
        setUnanswered(sameAlert(review.input));
        onNoAnswer();
      } else {
        setFailure(errorMessage(err));
      }
    } finally {
      setBusy(false);
    }
  }

  const again = review !== null && sameAlert(review.input) === unanswered;
  const mayBeOut =
    unanswered === null ? null : again ? t('alertsAdmin.noAnswer') : t('alertsAdmin.noAnswerEdit');

  const counter = (value: string) =>
    t('alertsAdmin.characters', { count: value.length, max: BROADCAST_MAX_LENGTH });

  return (
    <section className={`${card} flex flex-col gap-5`} aria-labelledby="write-heading">
      <h3 id="write-heading" className="text-heading">
        {t('alertsAdmin.writeTitle')}
      </h3>
      <form onSubmit={check} noValidate className="flex flex-col gap-5">
        <Field
          label={t('alertsAdmin.bodyEn')}
          hint={t('alertsAdmin.bodyEnHint')}
          error={errors.bodyEn}
        >
          <textarea
            value={draft.bodyEn}
            onChange={(e) => change({ bodyEn: e.target.value })}
            rows={3}
            maxLength={BROADCAST_MAX_LENGTH}
            aria-invalid={Boolean(errors.bodyEn)}
            className={`${inputClass} py-2`}
          />
        </Field>
        <p className="-mt-4 text-sm text-ink-2 tabular-nums">{counter(draft.bodyEn)}</p>
        <Field label={t('alertsAdmin.bodyTl')} hint={t('alertsAdmin.bodyTlHint')}>
          <textarea
            lang="tl"
            value={draft.bodyTl}
            onChange={(e) => change({ bodyTl: e.target.value })}
            rows={3}
            maxLength={BROADCAST_MAX_LENGTH}
            className={`${inputClass} py-2`}
          />
        </Field>
        <p className="-mt-4 text-sm text-ink-2 tabular-nums">{counter(draft.bodyTl)}</p>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-base font-semibold text-ink">{t('alertsAdmin.who')}</legend>
          {(['all', 'some'] as const).map((scope) => (
            <label key={scope} className="flex min-h-11 items-center gap-3 text-base">
              <input
                type="radio"
                name="scope"
                checked={draft.scope === scope}
                onChange={() => change({ scope })}
                className="size-6 accent-safe"
              />
              {scope === 'all'
                ? t('alertsAdmin.everyone', { org: meta?.org.name ?? '' })
                : t('alertsAdmin.chosen')}
            </label>
          ))}
          {draft.scope === 'some' && (
            <div className="ml-9 grid gap-1 sm:grid-cols-2">
              {choices.map((barangay) => (
                <label key={barangay.id} className="flex min-h-11 items-center gap-3 text-base">
                  <input
                    type="checkbox"
                    checked={draft.barangayIds.includes(barangay.id)}
                    aria-invalid={Boolean(errors.barangays)}
                    onChange={(e) =>
                      change({
                        barangayIds: e.target.checked
                          ? [...draft.barangayIds, barangay.id]
                          : draft.barangayIds.filter((id) => id !== barangay.id),
                      })
                    }
                    className="size-6 accent-safe"
                  />
                  {barangay.name}
                </label>
              ))}
            </div>
          )}
          {errors.barangays && <FieldError>{errors.barangays}</FieldError>}
        </fieldset>

        <div className="flex flex-col gap-1">
          <label className="flex min-h-11 items-center gap-3 text-base font-semibold text-ink">
            <input
              type="checkbox"
              checked={draft.sendSms}
              onChange={(e) => change({ sendSms: e.target.checked })}
              className="size-6 accent-safe"
            />
            {t('alertsAdmin.alsoSms')}
          </label>
          <p className="ml-9 text-sm text-ink-2">{t('alertsAdmin.alsoSmsHint')}</p>
        </div>

        {(failure ?? mayBeOut) && !review && <FieldError>{failure ?? mayBeOut}</FieldError>}
        {!review && (
          <button type="submit" disabled={busy} className={`${primaryButton} self-start`}>
            {t('alertsAdmin.review')}
          </button>
        )}
      </form>

      {review && (
        <Review
          review={review}
          busy={busy}
          failure={failure ?? mayBeOut}
          targetLabel={targetLabel(review.input.targetBarangayIds)}
          language={lang}
          onSend={() => void confirm()}
          onEdit={() => {
            setReview(null);
            setFailure(null);
          }}
        />
      )}
    </section>
  );
}

/** A checked draft. Its `sendId` is the same for every press of Send. */
type Checked = { input: SendBroadcastInput; preview: BroadcastPreview };

/** Equal for two alerts that say the same to the same people in the same way. */
function sameAlert({ bodyEn, bodyTl, targetBarangayIds, sendSms }: BroadcastInput): string {
  return JSON.stringify([bodyEn, bodyTl, [...targetBarangayIds].sort((a, b) => a - b), sendSms]);
}

function Review({
  review: { input, preview },
  busy,
  failure,
  targetLabel,
  language,
  onSend,
  onEdit,
}: {
  review: Checked;
  busy: boolean;
  failure: string | null;
  targetLabel: string;
  language: string;
  onSend: () => void;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const texting = input.sendSms && preview.recipients > 0;
  return (
    <div
      className="flex flex-col gap-4 rounded-md bg-safe-wash p-5"
      aria-live="polite"
      aria-labelledby="review-heading"
      role="region"
    >
      <h4 id="review-heading" className="text-heading">
        {t('alertsAdmin.reviewTitle')}
      </h4>
      <p className="flex items-start gap-3 text-base text-ink">
        <Smartphone aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink" />
        {t('alertsAdmin.inApp', { who: targetLabel })}
      </p>

      <div className="flex items-start gap-3 text-base text-ink">
        <MessageSquareText aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-ink" />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          {!input.sendSms ? (
            <p>{t('alertsAdmin.noSms')}</p>
          ) : preview.recipients === 0 ? (
            <p>{t('alertsAdmin.smsNone')}</p>
          ) : (
            <>
              <p className="font-semibold">
                {t('alertsAdmin.smsTo', {
                  count: preview.recipients,
                  formatted: formatCount(preview.recipients, language),
                })}
                {preview.byLanguage.tl > 0 &&
                  ` (${t('alertsAdmin.byLanguage', {
                    en: formatCount(preview.byLanguage.en, language),
                    tl: formatCount(preview.byLanguage.tl, language),
                  })})`}
              </p>
              {preview.byLanguage.en > 0 && (
                <SmsBox label={t('alertsAdmin.textEn')} sms={preview.sms.en} />
              )}
              {preview.sms.tl && preview.byLanguage.tl > 0 && (
                <SmsBox label={t('alertsAdmin.textTl')} sms={preview.sms.tl} />
              )}
              <p>
                {t('alertsAdmin.total', {
                  count: preview.totalSegments,
                  formatted: formatCount(preview.totalSegments, language),
                })}
                {' · '}
                {preview.estimatedCost === null
                  ? t('alertsAdmin.costUnknown')
                  : t('alertsAdmin.cost', { cost: formatPeso(preview.estimatedCost, language) })}
              </p>
            </>
          )}
        </div>
      </div>

      {texting && (
        <Alert tone="warning" icon={TriangleAlert}>
          {t('alertsAdmin.cannotRecall')}
        </Alert>
      )}
      {failure && <FieldError>{failure}</FieldError>}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onSend} disabled={busy} className={primaryButton}>
          <Send aria-hidden="true" className="size-5" />
          {t('alertsAdmin.send')}
        </button>
        <button type="button" onClick={onEdit} disabled={busy} className={secondaryButton}>
          <PencilLine aria-hidden="true" className="size-5" />
          {t('alertsAdmin.edit')}
        </button>
      </div>
    </div>
  );
}

/** One language's text exactly as phones will show it. */
function SmsBox({ label, sms }: { label: string; sms: SmsTextPreview }) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-1">
      <p className="text-sm font-semibold text-ink-2">{label}</p>
      <p className="rounded-md bg-wash px-3 py-2 text-base break-words whitespace-pre-wrap text-ink">
        {sms.text}
      </p>
      <p className={`text-sm ${sms.segments > 1 ? 'font-semibold text-ink' : 'text-ink-2'}`}>
        {t('alertsAdmin.textSize', { count: sms.segments, length: sms.length })}
      </p>
      {sms.changed && <p className="text-sm text-ink-2">{t('alertsAdmin.changed')}</p>}
    </div>
  );
}

function SentAlert({
  alert,
  canWithdraw,
  onWithdrawn,
}: {
  alert: Broadcast;
  canWithdraw: boolean;
  onWithdrawn: (next: Broadcast) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const errorMessage = useErrorMessage();
  const targetLabel = useTargetLabel();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const withdrawn = alert.withdrawnAt !== null;
  const { queued, sent, failed } = alert.delivery;

  async function withdraw() {
    setBusy(true);
    setFailure(null);
    try {
      onWithdrawn(await withdrawBroadcast(alert.id));
      setConfirming(false);
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className={`${card} flex flex-col gap-2 ${withdrawn ? 'opacity-80' : ''}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="text-sm text-ink-2">
          {formatDateTime(alert.createdAt, lang)}
          {alert.createdByName && ` · ${t('alertsAdmin.by', { name: alert.createdByName })}`}
        </p>
        {withdrawn && (
          <p className="rounded-full bg-wash px-3 py-1 text-sm font-semibold text-ink-2">
            {t('alertsAdmin.withdrawnAt', { time: formatDateTime(alert.withdrawnAt!, lang) })}
          </p>
        )}
      </div>
      <p
        className={`text-lg break-words whitespace-pre-wrap ${withdrawn ? 'text-ink-2' : 'text-ink'}`}
      >
        {alert.bodyEn}
      </p>
      {alert.bodyTl && (
        <p lang="tl" className="text-base break-words whitespace-pre-wrap text-ink-2">
          {alert.bodyTl}
        </p>
      )}
      <p className="text-sm text-ink-2">
        {t('alertsAdmin.for', { who: targetLabel(alert.targetBarangayIds) })}
      </p>
      <p
        className={`flex items-center gap-2 text-sm ${failed > 0 ? 'font-semibold text-ink' : 'text-ink-2'}`}
      >
        <MessageSquareText aria-hidden="true" className="size-4 shrink-0" />
        {!alert.sendSms
          ? t('alertsAdmin.appOnly')
          : alert.recipientCount === 0
            ? t('alertsAdmin.noNumbers')
            : t('alertsAdmin.delivery', {
                sent: formatCount(sent, lang),
                queued: formatCount(queued, lang),
                failed: formatCount(failed, lang),
                total: formatCount(alert.recipientCount, lang),
              })}
      </p>
      {failure && <FieldError>{failure}</FieldError>}
      {canWithdraw && !withdrawn && !confirming && (
        <button
          type="button"
          onClick={() => setConfirming(true)}
          className={`${linkButton} -ml-2 self-start`}
        >
          <Undo2 aria-hidden="true" className="size-5" />
          {t('alertsAdmin.withdraw')}
        </button>
      )}
      {confirming && (
        <div className="flex flex-col gap-3 border-t border-rule pt-3">
          <p className="text-base text-ink">{t('alertsAdmin.withdrawConfirm')}</p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void withdraw()}
              disabled={busy}
              className={secondaryButton}
            >
              <Undo2 aria-hidden="true" className="size-5" />
              {t('alertsAdmin.withdrawYes')}
            </button>
            <button
              type="button"
              onClick={() => setConfirming(false)}
              disabled={busy}
              className={linkButton}
            >
              {t('alertsAdmin.keep')}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
