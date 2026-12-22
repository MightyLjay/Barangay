import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleCheck, Pencil, Plus, Save } from 'lucide-react';
import type { Hotline } from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import { useReference } from '../../hooks/useReference';
import { createHotline, fetchHotlines, onlyChanges, updateHotline } from '../../lib/admin';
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

const NUMBER_PATTERN = /^[0-9+()\-\s]{3,24}$/;

/** Numbers shown on the residents' Hotlines screen (saved on their phones for offline calling). */
export default function ManageHotlines() {
  const { t } = useTranslation();
  const { barangays } = useReference();
  const list = useServerData(fetchHotlines, []);
  const [editing, setEditing] = useState<Hotline | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const barangayName = (id: number | null) =>
    id === null ? t('manage.wholeLgu') : (barangays.find((b) => b.id === id)?.name ?? '—');

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageTitle
        back={{ to: '/staff/manage', label: t('manage.title') }}
        title={t('manage.hotlinesTitle')}
        hint={t('manage.hotlinesLongHint')}
        actions={
          editing === null && (
            <button type="button" onClick={() => setEditing('new')} className={primaryButton}>
              <Plus aria-hidden="true" className="size-5" />
              {t('manage.addHotline')}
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
        <HotlineForm
          key={editing === 'new' ? 'new' : editing.id}
          hotline={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            setNotice(t('manage.saved'));
            void list.reload();
          }}
        />
      )}

      <ul className="flex flex-col rounded-md border border-rule bg-white">
        {(list.data ?? []).map((h) => (
          <li
            key={h.id}
            className="flex min-h-16 items-center gap-3 border-b border-rule px-4 py-2 last:border-0"
          >
            <div className="min-w-0 flex-1">
              <p
                className={`text-base font-semibold ${h.archived ? 'text-chart-2' : 'text-chart'}`}
              >
                {h.label} · <span className="tabular-nums">{h.number}</span>
                {h.archived && ` · ${t('manage.archived')}`}
              </p>
              <p className="text-sm text-chart-2">{barangayName(h.barangayId)}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setEditing(h);
              }}
              className={linkButton}
              aria-label={t('centersAdmin.editAria', { name: h.label })}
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

function HotlineForm({
  hotline,
  onCancel,
  onSaved,
}: {
  hotline: Hotline | null;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const form = useFocusOnOpen();
  const { barangays } = useReference();
  const [label, setLabel] = useState(hotline?.label ?? '');
  const [number, setNumber] = useState(hotline?.number ?? '');
  const [barangayId, setBarangayId] = useState(hotline?.barangayId?.toString() ?? '');
  const [sortOrder, setSortOrder] = useState(hotline?.sortOrder.toString() ?? '0');
  const [archived, setArchived] = useState(hotline?.archived ?? false);
  const [errors, setErrors] = useState<Partial<Record<'label' | 'number' | 'sort', string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: typeof errors = {};
    if (!label.trim()) next.label = t('manage.required');
    if (!NUMBER_PATTERN.test(number.trim())) next.number = t('manage.hotlineNumberInvalid');
    const order = Number(sortOrder);
    if (!Number.isInteger(order) || order < 0) next.sort = t('centersAdmin.wholeNumber');
    setErrors(next);
    if (Object.keys(next).length > 0) return focusFirstError(event.currentTarget);

    const input = {
      label: label.trim(),
      number: number.trim(),
      barangayId: barangayId ? Number(barangayId) : null,
      sortOrder: order,
    };
    setBusy(true);
    setFailure(null);
    try {
      if (hotline) {
        const changes = onlyChanges({ ...input, archived }, hotline);
        if (changes) await updateHotline(hotline.id, changes);
      } else {
        await createHotline(input);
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
        {hotline ? hotline.label : t('manage.addHotline')}
      </h3>
      <Field
        label={t('manage.hotlineLabel')}
        hint={t('manage.hotlineLabelHint')}
        error={errors.label}
      >
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={120}
          aria-invalid={Boolean(errors.label)}
          className={inputClass}
        />
      </Field>
      <Field label={t('manage.hotlineNumber')} error={errors.number}>
        <input
          type="tel"
          inputMode="tel"
          value={number}
          onChange={(e) => setNumber(e.target.value)}
          aria-invalid={Boolean(errors.number)}
          className={inputClass}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={t('profile.barangay')}>
          <select
            value={barangayId}
            onChange={(e) => setBarangayId(e.target.value)}
            className={inputClass}
          >
            <option value="">{t('manage.wholeLgu')}</option>
            {barangays.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('manage.sortOrder')} hint={t('manage.sortOrderHint')} error={errors.sort}>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
            aria-invalid={Boolean(errors.sort)}
            className={inputClass}
          />
        </Field>
      </div>
      {hotline && (
        <label className="flex min-h-11 items-center gap-3 text-base text-chart">
          <input
            type="checkbox"
            checked={archived}
            onChange={(e) => setArchived(e.target.checked)}
            className="size-5 accent-chart"
          />
          <span className="font-semibold">{t('manage.archiveLabel')}</span>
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
