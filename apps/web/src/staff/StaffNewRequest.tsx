import { useId, useState, type FormEvent } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { MessageSquareText, Save, TriangleAlert } from 'lucide-react';
import { normalizePhMobile, type HelpRequestType } from '@barangay/shared';
import { Alert } from '../components/Alert';
import { HelpTypePicker, PeopleStepper } from '../components/HelpFields';
import { FieldError } from '../components/Field';
import { inputClass, labelClass } from '../components/formStyles';
import { useReference } from '../hooks/useReference';
import { logRequest, logWasRefused } from '../lib/staff';
import { formatPhone } from '../lib/format';
import type { SendAgain } from './request/RefusedLog';
import type { FromText } from './texts/StaffTexts';
import { useStaffSession } from './hooks';
import {
  PageTitle,
  card,
  focusFirstError,
  primaryButton,
  useRefusal,
  useSaveOnPhone,
  useStillHere,
} from './ui';

type Errors = Partial<Record<'type' | 'barangayId' | 'phone', string>>;

const MAX_NOTES = 300;

/**
 * A request taken by radio, phone call or in person. Saved on the phone and queued, so a
 * responder at a checkpoint with no data can still record it.
 */
export function StaffNewRequest() {
  const { t } = useTranslation();
  const ids = useId();
  const navigate = useNavigate();
  const { session } = useStaffSession();
  const { barangays } = useReference();
  const refusal = useRefusal();
  const start = useLocation().state as { fromText?: FromText; again?: SendAgain } | null;
  // Opened from "Texts to read": start from what the person texted.
  const fromText = start?.fromText ?? null;
  // Opened from a request the server refused: start from what was written down.
  const again = start?.again;
  const before = again?.data;

  const [type, setType] = useState<HelpRequestType | null>(before?.type ?? null);
  const [people, setPeople] = useState(before?.peopleCount ?? 1);
  const [barangayId, setBarangayId] = useState<number | ''>(before?.barangayId ?? '');
  const [landmark, setLandmark] = useState(before?.landmark ?? '');
  const [name, setName] = useState(before?.reporterName ?? '');
  // A number abroad can't go in the phone field (we could never text it): it goes in the notes.
  const canCallBack = fromText ? normalizePhMobile(fromText.phone) !== null : false;
  const knownPhone = before ? before.reporterPhone : canCallBack ? fromText?.phone : null;
  const [phone, setPhone] = useState(knownPhone ? formatPhone(knownPhone) : '');
  const [notes, setNotes] = useState(
    fromText
      ? `SMS${canCallBack ? '' : ` ${fromText.phone}`}: ${fromText.body.replace(/\s+/g, ' ').trim()}`.slice(
          0,
          MAX_NOTES,
        )
      : (before?.notes ?? ''),
  );
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const stillHere = useStillHere();
  const { save, notSaved } = useSaveOnPhone();

  if (!session) return null;
  const allowed = barangays.filter(
    (b) =>
      !b.archived && (session.user.role === 'admin' || session.user.barangayIds.includes(b.id)),
  );
  // A responder covering one barangay never has to pick it; one that is gone must be picked again.
  const chosen = allowed.some((b) => b.id === barangayId) ? barangayId : '';
  const brgy = chosen === '' && allowed.length === 1 ? allowed[0]!.id : chosen;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: Errors = {};
    if (!type) next.type = t('help.typeRequired');
    if (brgy === '') next.barangayId = t('help.barangayRequired');
    const normalizedPhone = phone.trim() ? normalizePhMobile(phone) : null;
    if (phone.trim() && !normalizedPhone) next.phone = t('profile.phoneInvalid');
    setErrors(next);
    if (Object.keys(next).length > 0 || !type || brgy === '') {
      return focusFirstError(event.currentTarget, next.type ? 'input[name="type"]' : undefined);
    }

    setBusy(true);
    try {
      const form = {
        type,
        peopleCount: people,
        barangayId: brgy,
        landmark: landmark.trim() || null,
        lat: null,
        lng: null,
        accuracyM: null,
        notes: notes.trim() || null,
        reporterName: name.trim() || null,
        reporterPhone: normalizedPhone,
      };
      let requestId = '';
      const saved = await save(async () => {
        requestId = await logRequest(form, again);
      });
      if (!saved) return;
      // A refused request leaves its text waiting; the list shows what happened.
      if (fromText && !(await logWasRefused(requestId))) {
        // Link the text to the new request so the inbox (and the log) show it was dealt with.
        // Online only; if the signal dropped, the request is still saved and queued.
        let notice = t('texts.requestMade');
        try {
          const { markSmsHandled } = await import('../lib/admin');
          await markSmsHandled(fromText.id, requestId);
        } catch {
          notice = t('texts.requestSavedNotLinked');
        }
        if (stillHere()) navigate('/staff/texts', { replace: true, state: { notice } });
        return;
      }
      if (stillHere()) navigate('/staff', { replace: true, state: { logged: requestId } });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={{ to: '/staff', label: t('staff.backToList') }}
        title={t('staff.newTitle')}
        hint={t('staff.logHint')}
      />

      {fromText && (
        <figure className="flex flex-col gap-2 rounded-md bg-white p-5">
          <figcaption className="flex items-center gap-2 text-base font-semibold text-ink">
            <MessageSquareText aria-hidden="true" className="size-5" />
            {t('texts.fromText', { phone: formatPhone(fromText.phone) })}
          </figcaption>
          <blockquote className="rounded-md bg-wash px-3 py-2 text-lg break-words whitespace-pre-wrap text-ink">
            {fromText.body}
          </blockquote>
        </figure>
      )}

      {again && (
        <Alert tone="warning" icon={TriangleAlert}>
          {t('staff.refusedLog.editing')} {refusal(again.reason)}
        </Alert>
      )}

      <form
        onSubmit={submit}
        noValidate
        className={`${card} grid gap-x-14 gap-y-7 [&>*]:min-w-0 xl:grid-cols-2 xl:p-9`}
      >
        <div className="flex flex-col gap-8">
          <HelpTypePicker
            value={type}
            onChange={(chosen) => {
              setType(chosen);
              setErrors({ ...errors, type: undefined });
            }}
            error={errors.type}
          />
          <PeopleStepper value={people} onChange={setPeople} />
        </div>
        <div className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-brgy`} className={labelClass}>
              {t('profile.barangay')}
            </label>
            <select
              id={`${ids}-brgy`}
              value={brgy}
              onChange={(e) => {
                setBarangayId(e.target.value ? Number(e.target.value) : '');
                setErrors({ ...errors, barangayId: undefined });
              }}
              aria-invalid={Boolean(errors.barangayId)}
              aria-describedby={errors.barangayId ? `${ids}-brgy-error` : undefined}
              className={inputClass}
            >
              <option value="">{t('staff.chooseBarangay')}</option>
              {allowed.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            {errors.barangayId && (
              <FieldError id={`${ids}-brgy-error`}>{errors.barangayId}</FieldError>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-landmark`} className={labelClass}>
              {t('help.landmark')}
            </label>
            <input
              id={`${ids}-landmark`}
              value={landmark}
              onChange={(e) => setLandmark(e.target.value)}
              maxLength={200}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-name`} className={labelClass}>
              {t('staff.reporterName')}
            </label>
            <input
              id={`${ids}-name`}
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={80}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-phone`} className={labelClass}>
              {t('staff.reporterPhone')}
            </label>
            <input
              id={`${ids}-phone`}
              type="tel"
              inputMode="tel"
              value={phone}
              onChange={(e) => {
                setPhone(e.target.value);
                setErrors({ ...errors, phone: undefined });
              }}
              aria-invalid={Boolean(errors.phone)}
              aria-describedby={errors.phone ? `${ids}-phone-error` : undefined}
              className={inputClass}
            />
            {errors.phone && <FieldError id={`${ids}-phone-error`}>{errors.phone}</FieldError>}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-notes`} className={labelClass}>
              {t('help.notes')}
            </label>
            <textarea
              id={`${ids}-notes`}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              maxLength={300}
              rows={3}
              className={`${inputClass} py-2`}
            />
          </div>

          {notSaved}
          <button type="submit" disabled={busy} className={`${primaryButton} min-h-16 text-xl`}>
            <Save aria-hidden="true" className="size-6" />
            {t('staff.save')}
          </button>
        </div>
      </form>
    </div>
  );
}
