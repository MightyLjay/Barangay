import { useId, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft, MessageSquareText, Save } from 'lucide-react';
import { normalizePhMobile, type HelpRequestType } from '@barangay/shared';
import { HelpTypePicker, PeopleStepper } from '../components/HelpFields';
import { errorClass, inputClass } from '../components/formStyles';
import { useReference } from '../hooks/useReference';
import { logRequest } from '../lib/staff';
import { formatPhone } from '../lib/format';
import type { FromText } from './texts/StaffTexts';
import { useStaffSession } from './hooks';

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
  // Opened from "Texts to read": start from what the person texted.
  const fromText = (useLocation().state as { fromText?: FromText } | null)?.fromText ?? null;

  const [type, setType] = useState<HelpRequestType | null>(null);
  const [people, setPeople] = useState(1);
  const [barangayId, setBarangayId] = useState<number | ''>('');
  const [landmark, setLandmark] = useState('');
  const [name, setName] = useState('');
  // A number abroad can't go in the phone field (we could never text it): it goes in the notes.
  const canCallBack = fromText ? normalizePhMobile(fromText.phone) !== null : false;
  const [phone, setPhone] = useState(fromText && canCallBack ? formatPhone(fromText.phone) : '');
  const [notes, setNotes] = useState(
    fromText
      ? `SMS${canCallBack ? '' : ` ${fromText.phone}`}: ${fromText.body.replace(/\s+/g, ' ').trim()}`.slice(
          0,
          MAX_NOTES,
        )
      : '',
  );
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);

  if (!session) return null;
  const allowed = barangays.filter(
    (b) =>
      !b.archived && (session.user.role === 'admin' || session.user.barangayIds.includes(b.id)),
  );
  // A responder covering one barangay never has to pick it.
  const brgy = barangayId === '' && allowed.length === 1 ? allowed[0]!.id : barangayId;

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: Errors = {};
    if (!type) next.type = t('help.typeRequired');
    if (brgy === '') next.barangayId = t('help.barangayRequired');
    const normalizedPhone = phone.trim() ? normalizePhMobile(phone) : null;
    if (phone.trim() && !normalizedPhone) next.phone = t('profile.phoneInvalid');
    setErrors(next);
    if (Object.keys(next).length > 0 || !type || brgy === '') return;

    setBusy(true);
    try {
      const requestId = await logRequest({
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
      });
      if (fromText) {
        // Link the text to the new request so the inbox (and the log) show it was dealt with.
        // Online only; if the signal dropped, the request is still saved and queued.
        let notice = t('texts.requestMade');
        try {
          const { markSmsHandled } = await import('../lib/admin');
          await markSmsHandled(fromText.id, requestId);
        } catch {
          notice = t('texts.requestSavedNotLinked');
        }
        navigate('/staff/texts', { replace: true, state: { notice } });
        return;
      }
      navigate('/staff', { replace: true, state: { logged: true } });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-2">
        <Link
          to="/staff"
          className="flex min-h-11 items-center gap-2 self-start text-base font-semibold text-sea underline-offset-4 hover:underline"
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
          {t('staff.backToList')}
        </Link>
        <h2 className="text-2xl font-bold text-chart">{t('staff.newTitle')}</h2>
        <p className="text-base text-chart-2">{t('staff.logHint')}</p>
      </div>

      {fromText && (
        <figure className="flex flex-col gap-2 rounded-md border border-rule bg-white p-4">
          <figcaption className="flex items-center gap-2 text-base font-semibold text-chart">
            <MessageSquareText aria-hidden="true" className="size-5" />
            {t('texts.fromText', { phone: formatPhone(fromText.phone) })}
          </figcaption>
          <blockquote className="rounded-md bg-paper px-3 py-2 text-lg break-words whitespace-pre-wrap text-chart">
            {fromText.body}
          </blockquote>
        </figure>
      )}

      <form onSubmit={submit} noValidate className="flex flex-col gap-6">
        <HelpTypePicker value={type} onChange={setType} error={errors.type} />
        <PeopleStepper value={people} onChange={setPeople} />

        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-brgy`} className="text-base font-semibold text-chart">
            {t('profile.barangay')}
          </label>
          <select
            id={`${ids}-brgy`}
            value={brgy}
            onChange={(e) => setBarangayId(e.target.value ? Number(e.target.value) : '')}
            aria-invalid={Boolean(errors.barangayId)}
            className={inputClass}
          >
            <option value="">{t('staff.chooseBarangay')}</option>
            {allowed.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
          {errors.barangayId && <p className={errorClass}>{errors.barangayId}</p>}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-landmark`} className="text-base font-semibold text-chart">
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

        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-name`} className="text-base font-semibold text-chart">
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

        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-phone`} className="text-base font-semibold text-chart">
            {t('staff.reporterPhone')}
          </label>
          <input
            id={`${ids}-phone`}
            type="tel"
            inputMode="tel"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            aria-invalid={Boolean(errors.phone)}
            className={inputClass}
          />
          {errors.phone && <p className={errorClass}>{errors.phone}</p>}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={`${ids}-notes`} className="text-base font-semibold text-chart">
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

        <button
          type="submit"
          disabled={busy}
          className="flex min-h-14 items-center justify-center gap-2 rounded-md bg-chart px-4 text-lg font-bold text-white hover:bg-chart-2 disabled:opacity-60"
        >
          <Save aria-hidden="true" className="size-6" />
          {t('staff.save')}
        </button>
      </form>
    </div>
  );
}
