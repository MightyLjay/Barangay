import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleCheck, Pencil, Plus, Save } from 'lucide-react';
import type { Barangay } from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import { createBarangay, fetchBarangays, onlyChanges, updateBarangay } from '../../lib/admin';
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
  useFocusOnOpen,
  useServerData,
} from '../ui';

/** Barangays covered by this LGU. Archived ones disappear from residents' lists but keep history. */
export default function ManageBarangays() {
  const { t } = useTranslation();
  const list = useServerData(fetchBarangays, []);
  const [editing, setEditing] = useState<Barangay | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageTitle
        back={{ to: '/staff/manage', label: t('manage.title') }}
        title={t('manage.barangaysTitle')}
        hint={t('manage.barangaysLongHint')}
        actions={
          editing === null && (
            <button type="button" onClick={() => setEditing('new')} className={primaryButton}>
              <Plus aria-hidden="true" className="size-5" />
              {t('manage.addBarangay')}
            </button>
          )
        }
      />
      {notice && (
        <Alert tone="success" icon={CircleCheck}>
          {notice}
        </Alert>
      )}
      {list.error != null && <LoadProblem error={list.error} onRetry={() => void list.reload()} />}

      {editing !== null && (
        <BarangayForm
          key={editing === 'new' ? 'new' : editing.id}
          barangay={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setNotice(t('manage.saved'));
            void list.reload();
          }}
        />
      )}

      <ul className="flex flex-col rounded-md border border-rule bg-white">
        {(list.data ?? []).map((b) => (
          <li
            key={b.id}
            className="flex min-h-16 items-center gap-3 border-b border-rule px-4 py-2 last:border-0"
          >
            <div className="min-w-0 flex-1">
              <p
                className={`text-base font-semibold ${b.archived ? 'text-chart-2' : 'text-chart'}`}
              >
                {b.name}
                {b.archived && ` · ${t('manage.archived')}`}
              </p>
              <p className="text-sm text-chart-2">
                {b.psgcCode ? `PSGC ${b.psgcCode}` : t('manage.noPsgc')}
                {b.centerLat == null && ` · ${t('manage.noCenter')}`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setEditing(b);
              }}
              className={linkButton}
              aria-label={t('centersAdmin.editAria', { name: b.name })}
            >
              <Pencil aria-hidden="true" className="size-5" />
              {t('centersAdmin.edit')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BarangayForm({
  barangay,
  onCancel,
  onSaved,
}: {
  barangay: Barangay | null;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const form = useFocusOnOpen();
  const [name, setName] = useState(barangay?.name ?? '');
  const [psgc, setPsgc] = useState(barangay?.psgcCode ?? '');
  const [lat, setLat] = useState(barangay?.centerLat?.toString() ?? '');
  const [lng, setLng] = useState(barangay?.centerLng?.toString() ?? '');
  const [archived, setArchived] = useState(barangay?.archived ?? false);
  const [errors, setErrors] = useState<Partial<Record<'name' | 'psgc' | 'lat', string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: typeof errors = {};
    if (!name.trim()) next.name = t('manage.required');
    if (psgc.trim() && !/^\d{9,10}$/.test(psgc.trim())) next.psgc = t('manage.psgcInvalid');
    const latN = lat.trim() === '' ? null : Number(lat);
    const lngN = lng.trim() === '' ? null : Number(lng);
    if ((latN === null) !== (lngN === null)) next.lat = t('centersAdmin.bothCoordinates');
    else if (
      latN !== null &&
      lngN !== null &&
      (Number.isNaN(latN) || Number.isNaN(lngN) || Math.abs(latN) > 90 || Math.abs(lngN) > 180)
    )
      next.lat = t('centersAdmin.badCoordinates');
    setErrors(next);
    if (Object.keys(next).length > 0) return focusFirstError(event.currentTarget);

    const input = {
      name: name.trim(),
      psgcCode: psgc.trim() || null,
      centerLat: latN,
      centerLng: lngN,
    };
    setBusy(true);
    setFailure(null);
    try {
      if (barangay) {
        const changes = onlyChanges({ ...input, archived }, barangay);
        if (changes) await updateBarangay(barangay.id, changes);
      } else {
        await createBarangay(input);
      }
      onSaved();
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={form} onSubmit={submit} noValidate className={`${card} flex flex-col gap-4`}>
      <h3 className="text-lg font-bold text-chart">
        {barangay ? barangay.name : t('manage.addBarangay')}
      </h3>
      <Field label={t('manage.barangayName')} error={errors.name}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          aria-invalid={Boolean(errors.name)}
          className={inputClass}
        />
      </Field>
      <Field label={t('manage.psgc')} hint={t('manage.psgcHint')} error={errors.psgc}>
        <input
          inputMode="numeric"
          value={psgc}
          onChange={(e) => setPsgc(e.target.value)}
          aria-invalid={Boolean(errors.psgc)}
          className={inputClass}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('centersAdmin.lat')} error={errors.lat}>
          <input
            inputMode="decimal"
            value={lat}
            onChange={(e) => setLat(e.target.value)}
            aria-invalid={Boolean(errors.lat)}
            className={inputClass}
          />
        </Field>
        <Field label={t('centersAdmin.lng')}>
          <input
            inputMode="decimal"
            value={lng}
            onChange={(e) => setLng(e.target.value)}
            className={inputClass}
          />
        </Field>
      </div>
      <p className="-mt-2 text-sm text-chart-2">{t('manage.centerHint')}</p>
      {barangay && (
        <label className="flex min-h-11 items-start gap-3 text-base text-chart">
          <input
            type="checkbox"
            checked={archived}
            onChange={(e) => setArchived(e.target.checked)}
            className="mt-1 size-5 accent-chart"
          />
          <span>
            <span className="font-semibold">{t('manage.archiveLabel')}</span>
            <span className="block text-sm text-chart-2">{t('manage.archiveBarangayHint')}</span>
          </span>
        </label>
      )}
      {failure && <p className="text-base font-medium text-chart">{failure}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryButton}>
          <Save aria-hidden="true" className="size-5" />
          {t('manage.save')}
        </button>
        <button type="button" onClick={onCancel} className={secondaryButton}>
          {t('staff.cancel')}
        </button>
      </div>
    </form>
  );
}
