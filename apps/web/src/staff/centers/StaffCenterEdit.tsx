import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router';
import { useTranslation } from 'react-i18next';
import { LocateFixed, Save, TriangleAlert } from 'lucide-react';
import {
  FACILITY_KINDS,
  FACILITY_MAX_PEOPLE,
  FACILITY_STATUSES,
  FacilitySchema,
  normalizePhMobile,
  SUPPLY_ITEMS,
  SUPPLY_LEVELS,
  type Facility,
  type FacilityKind,
  type FacilityStatus,
  type FacilitySupply,
  type SupplyLevel,
} from '@barangay/shared';
import { SUPPLY_ICONS } from '../../components/Supplies';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import { useReference } from '../../hooks/useReference';
import { createFacility, fetchFacilities, updateFacility } from '../../lib/admin';
import { ApiError } from '../../lib/api';
import { formatCount, formatPhone } from '../../lib/format';
import { getPosition } from '../../lib/location';
import { useStaffSession } from '../hooks';
import {
  Field,
  PageTitle,
  card,
  focusFirstError,
  linkButton,
  primaryButton,
  useErrorMessage,
  useStillHere,
} from '../ui';

type Form = {
  name: string;
  kind: FacilityKind;
  barangayId: string;
  landmark: string;
  lat: string;
  lng: string;
  capacity: string;
  headcount: string;
  status: FacilityStatus;
  scheduleText: string;
  availableItemsText: string;
  /** One level (or '') per SUPPLY_ITEMS entry, joined by commas: a string, so the conflict merge
   *  below can compare it like any other field. */
  supplies: string;
  contactPhone: string;
  archived: boolean;
};

function suppliesToForm(supplies: FacilitySupply[] | undefined): string {
  return SUPPLY_ITEMS.map((item) => supplies?.find((s) => s.item === item)?.level ?? '').join(',');
}

function suppliesFromForm(value: string): FacilitySupply[] {
  const levels = value.split(',');
  return SUPPLY_ITEMS.flatMap((item, i) => {
    const level = levels[i] as SupplyLevel | '' | undefined;
    return level ? [{ item, level }] : [];
  });
}

/** Each supply on its own: what this person changed, and the other person's level for the rest. */
function mergeSupplies(mine: string, base: string, theirs: string): string {
  const [was, now] = [base.split(','), theirs.split(',')];
  return mine
    .split(',')
    .map((level, i) => (level === was[i] ? now[i] : level))
    .join(',');
}

const EMPTY: Form = {
  name: '',
  kind: 'evacuation_center',
  barangayId: '',
  landmark: '',
  lat: '',
  lng: '',
  capacity: '',
  headcount: '',
  status: 'open',
  scheduleText: '',
  availableItemsText: '',
  supplies: suppliesToForm([]),
  contactPhone: '',
  archived: false,
};

function toForm(f: Facility): Form {
  return {
    name: f.name,
    kind: f.kind,
    barangayId: String(f.barangayId),
    landmark: f.landmark ?? '',
    lat: f.lat?.toString() ?? '',
    lng: f.lng?.toString() ?? '',
    capacity: f.capacity?.toString() ?? '',
    headcount: f.headcount?.toString() ?? '',
    status: f.status,
    scheduleText: f.scheduleText ?? '',
    availableItemsText: f.availableItemsText ?? '',
    supplies: suppliesToForm(f.supplies),
    contactPhone: formatPhone(f.contactPhone ?? ''),
    archived: f.archived,
  };
}

type Errors = Partial<Record<keyof Form, string>>;

/** Add or edit an evacuation center / relief point. Responders may edit only the daily fields. */
export default function StaffCenterEdit() {
  const { t, i18n } = useTranslation();
  const { id } = useParams();
  const navigate = useNavigate();
  const errorMessage = useErrorMessage();
  const { session } = useStaffSession();
  const { barangays } = useReference();
  const [facility, setFacility] = useState<Facility | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(id));
  const [busy, setBusy] = useState(false);
  const stillHere = useStillHere();
  const [locating, setLocating] = useState(false);

  useEffect(() => {
    if (!id) return;
    fetchFacilities()
      .then((all) => {
        const found = all.find((f) => f.id === Number(id));
        if (found) {
          setFacility(found);
          setForm(toForm(found));
        } else {
          setFailure(t('centersAdmin.notFound'));
        }
      })
      .catch((err) => setFailure(errorMessage(err)))
      .finally(() => setLoading(false));
    // Load once per center; a language change must not throw away what is being typed.
    // eslint-disable-next-line react/exhaustive-effect-dependencies, react-hooks/exhaustive-deps
  }, [id]);

  if (!session) return null;
  const isAdmin = session.user.role === 'admin';
  if (!id && !isAdmin) return <Navigate to="/staff/centers" replace />;
  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const isCenter = form.kind === 'evacuation_center';

  async function fillMyLocation() {
    setLocating(true);
    try {
      const position = await getPosition();
      setForm((current) => ({
        ...current,
        lat: position.lat.toFixed(6),
        lng: position.lng.toFixed(6),
      }));
    } catch {
      setErrors((current) => ({ ...current, lat: t('centers.locationFailed') }));
    } finally {
      setLocating(false);
    }
  }

  function numberOrNull(value: string) {
    const trimmed = value.trim();
    return trimmed === '' ? null : Number(trimmed);
  }

  /** `box`: the number boxes, because a value the browser can't read ("120-") arrives as empty. */
  function peopleError(value: string, box: HTMLInputElement | null): string | undefined {
    const count = numberOrNull(value);
    if (box?.validity.badInput) return t('centersAdmin.wholeNumber');
    if (count === null) return undefined;
    if (!Number.isInteger(count) || count < 0) return t('centersAdmin.wholeNumber');
    return count > FACILITY_MAX_PEOPLE
      ? t('centersAdmin.tooMany', { max: formatCount(FACILITY_MAX_PEOPLE, i18n.language) })
      : undefined;
  }

  function validate(target: HTMLFormElement): Errors {
    const box = (name: string) => target.elements.namedItem(name) as HTMLInputElement | null;
    const next: Errors = {};
    if (isAdmin) {
      if (!form.name.trim()) next.name = t('manage.required');
      if (!form.barangayId) next.barangayId = t('help.barangayRequired');
      const lat = numberOrNull(form.lat);
      const lng = numberOrNull(form.lng);
      if ((lat === null) !== (lng === null)) next.lat = t('centersAdmin.bothCoordinates');
      if (lat !== null && (Number.isNaN(lat) || lat < -90 || lat > 90))
        next.lat = t('centersAdmin.badCoordinates');
      if (lng !== null && (Number.isNaN(lng) || lng < -180 || lng > 180))
        next.lng = t('centersAdmin.badCoordinates');
      if (isCenter) next.capacity = peopleError(form.capacity, box('capacity'));
      if (form.contactPhone.trim() && !normalizePhMobile(form.contactPhone))
        next.contactPhone = t('profile.phoneInvalid');
    }
    if (isCenter) next.headcount = peopleError(form.headcount, box('headcount'));
    return next;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = validate(event.currentTarget);
    setErrors(next);
    if (Object.values(next).some(Boolean)) return focusFirstError(event.currentTarget);
    setBusy(true);
    setFailure(null);

    const daily = {
      status: form.status,
      headcount: isCenter ? numberOrNull(form.headcount) : null,
      scheduleText: form.scheduleText.trim() || null,
      availableItemsText: form.availableItemsText.trim() || null,
      supplies: suppliesFromForm(form.supplies),
    };
    const full = {
      ...daily,
      name: form.name.trim(),
      kind: form.kind,
      barangayId: Number(form.barangayId),
      landmark: form.landmark.trim() || null,
      lat: numberOrNull(form.lat),
      lng: numberOrNull(form.lng),
      capacity: isCenter ? numberOrNull(form.capacity) : null,
      contactPhone: form.contactPhone.trim() || null,
    };
    try {
      if (!facility) {
        await createFacility(full);
      } else if (isAdmin) {
        await updateFacility(facility.id, {
          ...full,
          version: facility.version,
          archived: form.archived,
        });
      } else {
        await updateFacility(facility.id, { ...daily, version: facility.version });
      }
      if (stillHere()) navigate('/staff/centers');
    } catch (err) {
      setFailure(errorMessage(err));
      // Someone saved in between. Keep what this person changed, take the other person's
      // values for everything else, and let them check before saving again.
      if (err instanceof ApiError && err.code === 'version_conflict' && facility) {
        const current = FacilitySchema.safeParse((err.body as { current?: unknown })?.current);
        if (current.success) {
          const base = toForm(facility);
          const theirs = toForm(current.data);
          const merged = { ...theirs };
          for (const key of Object.keys(form) as (keyof Form)[]) {
            if (form[key] !== base[key]) Object.assign(merged, { [key]: form[key] });
          }
          merged.supplies = mergeSupplies(form.supplies, base.supplies, theirs.supplies);
          setFacility(current.data);
          setForm(merged);
          setFailure(t('centersAdmin.conflictMerged'));
        }
      }
    } finally {
      setBusy(false);
    }
  }

  const readOnly = !isAdmin;
  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={{ to: '/staff/centers', label: t('centersAdmin.title') }}
        title={facility?.name ?? t(id ? 'centersAdmin.title' : 'centersAdmin.addTitle')}
        hint={readOnly ? t('centersAdmin.responderFields') : undefined}
      />
      {failure && !facility && id && (
        <Alert tone="warning" icon={TriangleAlert}>
          {failure}
        </Alert>
      )}
      {loading ? (
        <p className="text-base text-ink-2">{t('dashboard.loading')}</p>
      ) : (
        (facility || !id) && (
          <form
            onSubmit={submit}
            noValidate
            className={`${card} grid items-start gap-x-14 gap-y-5 [&>*]:min-w-0 xl:p-9 ${isAdmin ? 'xl:grid-cols-2' : 'max-w-3xl'}`}
          >
            {isAdmin && (
              <div className="flex flex-col gap-5">
                <Field label={t('centersAdmin.name')} error={errors.name}>
                  <input
                    value={form.name}
                    onChange={(e) => set('name', e.target.value)}
                    maxLength={160}
                    aria-invalid={Boolean(errors.name)}
                    className={inputClass}
                  />
                </Field>
                <div className="grid gap-5 sm:max-xl:grid-cols-2 2xl:grid-cols-2">
                  <Field label={t('centersAdmin.kind')}>
                    <select
                      value={form.kind}
                      onChange={(e) => set('kind', e.target.value as FacilityKind)}
                      className={inputClass}
                    >
                      {FACILITY_KINDS.map((k) => (
                        <option key={k} value={k}>
                          {t(`dashboard.kind.${k}`)}
                        </option>
                      ))}
                    </select>
                  </Field>
                  <Field label={t('profile.barangay')} error={errors.barangayId}>
                    <select
                      value={form.barangayId}
                      onChange={(e) => set('barangayId', e.target.value)}
                      aria-invalid={Boolean(errors.barangayId)}
                      className={inputClass}
                    >
                      <option value="">{t('staff.chooseBarangay')}</option>
                      {barangays
                        .filter((b) => !b.archived || String(b.id) === form.barangayId)
                        .map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.name}
                          </option>
                        ))}
                    </select>
                  </Field>
                </div>
                <Field label={t('help.landmark')}>
                  <input
                    value={form.landmark}
                    onChange={(e) => set('landmark', e.target.value)}
                    maxLength={200}
                    className={inputClass}
                  />
                </Field>
                <div className="flex flex-col gap-2">
                  <div className="grid gap-5 sm:grid-cols-2">
                    <Field label={t('centersAdmin.lat')} error={errors.lat}>
                      <input
                        inputMode="decimal"
                        value={form.lat}
                        onChange={(e) => set('lat', e.target.value)}
                        aria-invalid={Boolean(errors.lat)}
                        className={inputClass}
                      />
                    </Field>
                    <Field label={t('centersAdmin.lng')} error={errors.lng}>
                      <input
                        inputMode="decimal"
                        value={form.lng}
                        onChange={(e) => set('lng', e.target.value)}
                        aria-invalid={Boolean(errors.lng)}
                        className={inputClass}
                      />
                    </Field>
                  </div>
                  <button
                    type="button"
                    onClick={() => void fillMyLocation()}
                    disabled={locating}
                    className={`${linkButton} -ml-2 self-start`}
                  >
                    <LocateFixed aria-hidden="true" className="size-5" />
                    {locating ? t('centers.locating') : t('centersAdmin.useLocation')}
                  </button>
                </div>
                {isCenter && (
                  <Field
                    label={t('centersAdmin.capacity')}
                    hint={t('centersAdmin.capacityHint')}
                    error={errors.capacity}
                  >
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      name="capacity"
                      value={form.capacity}
                      onChange={(e) => set('capacity', e.target.value)}
                      aria-invalid={Boolean(errors.capacity)}
                      className={inputClass}
                    />
                  </Field>
                )}
              </div>
            )}

            <div className="flex flex-col gap-5">
              <div className="grid gap-5 sm:grid-cols-2">
                <Field label={t('centersAdmin.statusLabel')}>
                  <select
                    value={form.status}
                    onChange={(e) => set('status', e.target.value as FacilityStatus)}
                    className={inputClass}
                  >
                    {FACILITY_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {t(`centers.status.${s}`)}
                      </option>
                    ))}
                  </select>
                </Field>
                {isCenter && (
                  <Field label={t('centersAdmin.headcount')} error={errors.headcount}>
                    <input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      name="headcount"
                      value={form.headcount}
                      onChange={(e) => set('headcount', e.target.value)}
                      aria-invalid={Boolean(errors.headcount)}
                      className={inputClass}
                    />
                  </Field>
                )}
              </div>
              <Field label={t('centers.schedule')} hint={t('centersAdmin.scheduleHint')}>
                <input
                  value={form.scheduleText}
                  onChange={(e) => set('scheduleText', e.target.value)}
                  maxLength={200}
                  className={inputClass}
                />
              </Field>
              <fieldset className="flex min-w-0 flex-col gap-2">
                <legend className="mb-1 text-base font-semibold">{t('supplies.label')}</legend>
                <p className="-mt-1 text-sm text-ink-2">{t('centersAdmin.suppliesHint')}</p>
                <ul className="divide-y divide-rule">
                  {SUPPLY_ITEMS.map((item, i) => {
                    const Icon = SUPPLY_ICONS[item];
                    const levels = form.supplies.split(',');
                    return (
                      <li
                        key={item}
                        className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:py-2"
                      >
                        <label
                          htmlFor={`supply-${item}`}
                          className="flex items-center gap-2 text-base font-semibold text-ink"
                        >
                          <Icon aria-hidden="true" className="size-5 text-ink-2" />
                          {t(`supplies.item.${item}`)}
                        </label>
                        <div className="sm:w-44 sm:shrink-0">
                          <select
                            id={`supply-${item}`}
                            value={levels[i] ?? ''}
                            onChange={(e) => {
                              const next = [...levels];
                              next[i] = e.target.value;
                              set('supplies', next.join(','));
                            }}
                            className={inputClass}
                          >
                            <option value="">{t('centersAdmin.notStocked')}</option>
                            {SUPPLY_LEVELS.map((level) => (
                              <option key={level} value={level}>
                                {t(`supplies.level.${level}`)}
                              </option>
                            ))}
                          </select>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
              <Field label={t('centers.items')} hint={t('centersAdmin.itemsHint')}>
                <textarea
                  value={form.availableItemsText}
                  onChange={(e) => set('availableItemsText', e.target.value)}
                  maxLength={300}
                  rows={2}
                  className={`${inputClass} py-2`}
                />
              </Field>

              {isAdmin && (
                <>
                  <Field label={t('centersAdmin.contactPhone')} error={errors.contactPhone}>
                    <input
                      type="tel"
                      inputMode="tel"
                      value={form.contactPhone}
                      onChange={(e) => set('contactPhone', e.target.value)}
                      aria-invalid={Boolean(errors.contactPhone)}
                      className={inputClass}
                    />
                  </Field>
                  {facility && (
                    <label className="flex min-h-11 items-start gap-3 text-base text-ink">
                      <input
                        type="checkbox"
                        checked={form.archived}
                        onChange={(e) => set('archived', e.target.checked)}
                        className="mt-1 size-5 accent-safe"
                      />
                      <span>
                        <span className="font-semibold">{t('manage.archiveLabel')}</span>
                        <span className="block text-sm text-ink-2">
                          {t('centersAdmin.archiveHint')}
                        </span>
                      </span>
                    </label>
                  )}
                </>
              )}

              {/* Next to the button, where the person is looking when it fails. */}
              {failure && (
                <Alert tone="warning" icon={TriangleAlert}>
                  {failure}
                </Alert>
              )}
              <button type="submit" disabled={busy} className={primaryButton}>
                <Save aria-hidden="true" className="size-5" />
                {t('manage.save')}
              </button>
            </div>
          </form>
        )
      )}
    </div>
  );
}
