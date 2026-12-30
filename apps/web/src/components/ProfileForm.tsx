import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus, Trash2 } from 'lucide-react';
import {
  AGE_GROUPS,
  MAX_HOUSEHOLD_MEMBERS,
  normalizePhMobile,
  type Barangay,
  type HouseholdMember,
  type UiLanguage,
} from '@barangay/shared';
import { formatPhone } from '../lib/format';
import type { ProfileForm as ProfileValues } from '../lib/resident';
import { BUTTON_MAIN, FieldError } from './Field';
import { hintClass, inputClass, labelClass, legendClass } from './formStyles';

type Props = {
  barangays: Barangay[];
  initial?: Partial<ProfileValues>;
  submitLabel: string;
  /** Registering asks only about the person; the others in the house can be added later. */
  withHousehold?: boolean;
  onSubmit: (values: ProfileValues) => Promise<void> | void;
};

type Errors = Partial<Record<'displayName' | 'barangayId' | 'phone', string>>;

/** Name, barangay, optional mobile number, SMS alerts, and household members. */
export function ProfileForm({
  barangays,
  initial,
  submitLabel,
  withHousehold = true,
  onSubmit,
}: Props) {
  const { t, i18n } = useTranslation();
  const ids = useId();
  const [displayName, setDisplayName] = useState(initial?.displayName ?? '');
  const [chosen, setChosen] = useState<number | ''>(initial?.barangayId ?? '');
  const [phone, setPhone] = useState(formatPhone(initial?.phone ?? ''));
  const [smsAlerts, setSmsAlerts] = useState(initial?.smsAlerts ?? true);
  const [household, setHousehold] = useState<HouseholdMember[]>(initial?.household ?? []);
  const [errors, setErrors] = useState<Errors>({});
  const [busy, setBusy] = useState(false);
  const [notSaved, setNotSaved] = useState(false);

  // Not in the list any more (archived by the LGU): it has to be chosen again.
  const barangayId = barangays.some((b) => b.id === chosen) ? chosen : '';

  function updateMember(id: string, changes: Partial<HouseholdMember>) {
    setHousehold((rows) => rows.map((m) => (m.id === id ? { ...m, ...changes } : m)));
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    const next: Errors = {};
    const name = displayName.trim();
    if (!name) next.displayName = t('profile.nameRequired');
    if (barangayId === '') next.barangayId = t('profile.barangayRequired');
    const normalizedPhone = phone.trim() ? normalizePhMobile(phone) : null;
    if (phone.trim() && !normalizedPhone) next.phone = t('profile.phoneInvalid');
    setErrors(next);
    if (Object.keys(next).length > 0 || barangayId === '') {
      // Move to the first problem once the messages are on screen.
      requestAnimationFrame(() =>
        document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(),
      );
      return;
    }

    setBusy(true);
    setNotSaved(false);
    try {
      await onSubmit({
        displayName: name,
        barangayId,
        phone: normalizedPhone,
        smsAlerts: normalizedPhone ? smsAlerts : false,
        // Blank rows are simply dropped.
        household: household
          .map((m) => ({ ...m, name: m.name.trim() }))
          .filter((m) => m.name.length > 0),
        language: i18n.language as UiLanguage,
      });
    } catch (error) {
      console.error('Profile not saved', error);
      setNotSaved(true);
    } finally {
      setBusy(false);
    }
  }

  if (barangays.length === 0) {
    return (
      <p className="rounded-md bg-signal p-4 text-base font-medium">{t('profile.noBarangays')}</p>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-10">
      <fieldset className="flex flex-col gap-4">
        <legend className={`${legendClass} float-left w-full`}>{t('profile.aboutYou')}</legend>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-name`} className={labelClass}>
            {t('profile.name')}
          </label>
          <p id={`${ids}-name-hint`} className={hintClass}>
            {t('profile.nameHint')}
          </p>
          <input
            id={`${ids}-name`}
            value={displayName}
            onChange={(e) => {
              setDisplayName(e.target.value);
              setErrors({ ...errors, displayName: undefined });
            }}
            autoComplete="name"
            maxLength={80}
            aria-invalid={Boolean(errors.displayName)}
            aria-describedby={`${ids}-name-hint ${ids}-name-error`}
            className={inputClass}
          />
          {errors.displayName && (
            <FieldError id={`${ids}-name-error`}>{errors.displayName}</FieldError>
          )}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-brgy`} className={labelClass}>
            {t('profile.barangay')}
          </label>
          <select
            id={`${ids}-brgy`}
            value={barangayId}
            onChange={(e) => {
              setChosen(e.target.value ? Number(e.target.value) : '');
              setErrors({ ...errors, barangayId: undefined });
            }}
            aria-invalid={Boolean(errors.barangayId)}
            aria-describedby={`${ids}-brgy-error`}
            className={inputClass}
          >
            <option value="">{t('profile.chooseBarangay')}</option>
            {barangays.map((b) => (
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
          <label htmlFor={`${ids}-phone`} className={labelClass}>
            {t('profile.phone')}
          </label>
          <p id={`${ids}-phone-hint`} className={hintClass}>
            {t('profile.phoneHint')}
          </p>
          <input
            id={`${ids}-phone`}
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            value={phone}
            onChange={(e) => {
              setPhone(e.target.value);
              setErrors({ ...errors, phone: undefined });
            }}
            aria-invalid={Boolean(errors.phone)}
            aria-describedby={`${ids}-phone-hint ${ids}-phone-error`}
            className={inputClass}
          />
          {errors.phone && <FieldError id={`${ids}-phone-error`}>{errors.phone}</FieldError>}
          {phone.trim() && (
            <label className="mt-1 flex min-h-11 items-center gap-3 text-base">
              <input
                type="checkbox"
                checked={smsAlerts}
                onChange={(e) => setSmsAlerts(e.target.checked)}
                className="size-6 shrink-0"
              />
              {t('profile.smsAlerts')}
            </label>
          )}
        </div>
      </fieldset>

      {withHousehold && (
        <fieldset className="flex flex-col gap-3">
          <legend className={`${legendClass} float-left w-full`}>{t('profile.household')}</legend>
          <p className={`${hintClass} -mt-1`}>{t('profile.householdHint')}</p>
          {household.length > 0 && (
            <ul className="border-t border-rule">
              {household.map((member, index) => (
                <li
                  key={member.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 gap-y-2 border-b border-rule py-4 sm:grid-cols-[minmax(0,1fr)_12rem_auto]"
                >
                  <label className="flex flex-col gap-1 text-sm font-semibold">
                    {t('profile.memberName')}
                    <input
                      value={member.name}
                      onChange={(e) => updateMember(member.id, { name: e.target.value })}
                      maxLength={80}
                      // Only right after "Add household member" was pressed: typing goes to the new row.
                      // eslint-disable-next-line jsx-a11y/no-autofocus
                      autoFocus={index === household.length - 1 && !member.name}
                      className={inputClass}
                    />
                  </label>
                  <label className="col-span-1 row-start-2 flex flex-col gap-1 text-sm font-semibold sm:row-start-auto">
                    {t('profile.ageGroup')}
                    <select
                      value={member.ageGroup}
                      onChange={(e) =>
                        updateMember(member.id, {
                          ageGroup: e.target.value as HouseholdMember['ageGroup'],
                        })
                      }
                      className={inputClass}
                    >
                      {AGE_GROUPS.map((group) => (
                        <option key={group} value={group}>
                          {t(`profile.age.${group}`)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={() => setHousehold((rows) => rows.filter((m) => m.id !== member.id))}
                    aria-label={t('profile.removeMember', { name: member.name || '—' })}
                    className="col-start-2 row-start-1 flex size-13 shrink-0 items-center justify-center rounded-full text-ink-2 transition-colors duration-150 hover:bg-wash hover:text-ink sm:col-start-3"
                  >
                    <Trash2 aria-hidden="true" className="size-5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {household.length < MAX_HOUSEHOLD_MEMBERS && (
            <button
              type="button"
              onClick={() =>
                setHousehold((rows) => [
                  ...rows,
                  { id: crypto.randomUUID(), name: '', ageGroup: 'adult' },
                ])
              }
              className="flex min-h-13 items-center justify-center gap-2 rounded-full border-2 border-dashed border-ink/50 bg-white text-base font-semibold transition-colors duration-150 hover:border-ink"
            >
              <Plus aria-hidden="true" className="size-5" />
              {t('profile.addMember')}
            </button>
          )}
        </fieldset>
      )}

      <div className="flex flex-col gap-3">
        {notSaved && (
          <div role="alert">
            <FieldError>{t('common.notSaved')}</FieldError>
          </div>
        )}
        <button type="submit" disabled={busy} className={`${BUTTON_MAIN} min-h-16 w-full text-xl`}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
