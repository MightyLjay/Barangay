import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { FieldError } from '../../components/Field';
import { Minus, Pencil, Plus } from 'lucide-react';
import {
  FACILITY_KINDS,
  FACILITY_STATUSES,
  effectiveFacilityStatus,
  type Facility,
  type FacilityKind,
  type FacilityStatus,
} from '@barangay/shared';
import { inputClass } from '../../components/formStyles';
import { useConnectivity } from '../../hooks/useConnectivity';
import { useNow, useReference } from '../../hooks/useReference';
import { changeHeadcount, fetchFacilities, updateFacility } from '../../lib/admin';
import { ApiError, NetworkError } from '../../lib/api';
import { serverNow } from '../../lib/clock';
import { formatCount, formatRelativeTime } from '../../lib/format';
import { useStaffSession } from '../hooks';
import {
  LoadState,
  NotConnected,
  PageTitle,
  card,
  choice,
  choices,
  linkButton,
  primaryButton,
  secondaryButton,
  useErrorMessage,
  useServerData,
} from '../ui';
import { SpaceBar } from '../../components/Facilities';

/**
 * Evacuation centers and relief points. Responders keep headcount and status current for the
 * centers in their barangays (this is what residents see as "Open" / "Full"); admins also add,
 * edit and archive them.
 */
export default function StaffCenters() {
  const { t } = useTranslation();
  const online = useConnectivity();
  const { session } = useStaffSession();
  const { barangays } = useReference();
  useNow(); // keeps "updated 5 minutes ago" current
  const list = useServerData(fetchFacilities, []);
  const [kind, setKind] = useState<FacilityKind>('evacuation_center');
  const [showArchived, setShowArchived] = useState(false);

  if (!session) return null;
  const isAdmin = session.user.role === 'admin';
  const canEdit = (f: Facility) => isAdmin || session.user.barangayIds.includes(f.barangayId);
  const all = list.data ?? [];
  const shown = all
    .filter((f) => f.kind === kind)
    .filter((f) => (showArchived ? f.archived : !f.archived))
    .filter((f) => isAdmin || canEdit(f))
    .sort((a, b) => a.name.localeCompare(b.name));
  const barangayName = (id: number) => barangays.find((b) => b.id === id)?.name ?? '—';

  function replace(updated: Facility) {
    list.setData((current) => current?.map((f) => (f.id === updated.id ? updated : f)));
  }

  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        title={t('centersAdmin.title')}
        hint={isAdmin ? t('centersAdmin.hintAdmin') : t('centersAdmin.hintResponder')}
        actions={
          isAdmin && (
            <Link to="/staff/centers/new" className={primaryButton}>
              <Plus aria-hidden="true" className="size-5" />
              {t('centersAdmin.add')}
            </Link>
          )
        }
      />

      {!online && <NotConnected stale={list.data !== undefined} />}
      {online && <LoadState from={list} />}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className={`${choices} bg-white max-sm:w-full`}>
          {FACILITY_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => setKind(k)}
              className={choice(kind === k)}
            >
              {k === 'evacuation_center' ? t('centers.tabCenters') : t('centers.tabRelief')}
            </button>
          ))}
        </div>
        {isAdmin && (
          <label className="flex min-h-11 items-center gap-2 text-base text-ink">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="size-5 accent-safe"
            />
            {t('manage.showArchived')}
          </label>
        )}
      </div>

      {list.data && shown.length === 0 && (
        <p className="text-base text-ink-2">{t('centers.none')}</p>
      )}
      <ul className="grid gap-4 md:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 min-[112rem]:grid-cols-3">
        {shown.map((facility) => (
          <li key={facility.id}>
            <CenterCard
              facility={facility}
              barangayName={barangayName(facility.barangayId)}
              editable={canEdit(facility) && online}
              onChange={replace}
              onStale={() => void list.reload()}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function CenterCard({
  facility,
  barangayName,
  editable,
  onChange,
  onStale,
}: {
  facility: Facility;
  barangayName: string;
  editable: boolean;
  onChange: (facility: Facility) => void;
  /** The card may show an old copy: fetch the centers again. */
  onStale: () => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const errorMessage = useErrorMessage();
  const [people, setPeople] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const effective = effectiveFacilityStatus(facility);
  const isCenter = facility.kind === 'evacuation_center';
  const amount = Number(people); // not parseInt, which reads 1.9 and 1e3 as 1
  const validAmount = Number.isInteger(amount) && amount > 0 && amount <= 10_000;

  async function run(action: () => Promise<Facility>, noAnswer?: string) {
    setBusy(true);
    setError(null);
    try {
      onChange(await action());
    } catch (err) {
      const lost = err instanceof NetworkError;
      setError((lost && noAnswer) || errorMessage(err));
      if (lost || (err instanceof ApiError && err.code === 'version_conflict')) onStale();
    } finally {
      setBusy(false);
    }
  }
  /** Adding again would count people twice if only the answer was lost, so say so. */
  const count = (delta: number) =>
    void run(() => changeHeadcount(facility.id, delta), t('centersAdmin.noAnswer'));

  return (
    <article className={`${card} flex h-full flex-col gap-4`}>
      <div className="flex flex-wrap items-start justify-between gap-x-3">
        {/* Room for "Elementary"; without it, Edit goes below. */}
        <div className="min-w-30 flex-1">
          <h3 className="text-heading">{facility.name}</h3>
          <p className="text-base text-ink-2">
            {barangayName}
            {facility.landmark ? ` · ${facility.landmark}` : ''}
          </p>
        </div>
        {editable && (
          <Link
            to={`/staff/centers/${facility.id}`}
            className={`${linkButton} shrink-0`}
            aria-label={t('centersAdmin.editAria', { name: facility.name })}
          >
            <Pencil aria-hidden="true" className="size-5" />
            {t('centersAdmin.edit')}
          </Link>
        )}
      </div>

      {isCenter && (
        <div className="flex flex-col gap-2">
          <p className="flex items-baseline gap-2.5">
            <span className="text-5xl leading-none font-bold tracking-[-0.04em]">
              {formatCount(facility.headcount ?? 0, lang)}
            </span>{' '}
            <span className="text-base">
              {facility.capacity != null
                ? t('centersAdmin.ofCapacity', { capacity: formatCount(facility.capacity, lang) })
                : t('centersAdmin.people')}
            </span>
          </p>
          {facility.capacity != null && (
            <SpaceBar
              headcount={facility.headcount ?? 0}
              capacity={facility.capacity}
              full={effective === 'full'}
            />
          )}
        </div>
      )}

      {facility.archived && (
        <p className="text-base font-semibold text-ink-2">{t('manage.archived')}</p>
      )}

      {editable && !facility.archived && (
        <>
          {isCenter && (
            // Side by side where the card has the room; else the number above its two buttons.
            <div className="@container">
              <div className="grid items-end gap-2 min-[22.5rem]:grid-cols-2 @min-[24.3rem]:flex">
                <label className="flex flex-col gap-1 min-[22.5rem]:col-span-2 @min-[24.3rem]:w-24">
                  <span className="text-sm font-semibold text-ink">
                    {t('centersAdmin.howMany')}
                  </span>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={10000}
                    value={people}
                    onChange={(e) => setPeople(e.target.value)}
                    className={inputClass}
                  />
                </label>
                <button
                  type="button"
                  disabled={busy || !validAmount}
                  onClick={() => count(amount)}
                  className={`${primaryButton} min-h-13 @max-[24.3rem]:px-2`}
                >
                  <Plus aria-hidden="true" className="size-5" />
                  {t('centersAdmin.arrived')}
                </button>
                <button
                  type="button"
                  disabled={busy || !validAmount}
                  onClick={() => count(-amount)}
                  className={`${secondaryButton} min-h-13 @max-[24.3rem]:px-2`}
                >
                  <Minus aria-hidden="true" className="size-5" />
                  {t('centersAdmin.left')}
                </button>
              </div>
            </div>
          )}

          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-sm font-semibold text-ink">
              {t('centersAdmin.statusLabel')}
            </legend>
            <div className={`${choices} bg-wash`}>
              {FACILITY_STATUSES.map((status: FacilityStatus) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={facility.status === status}
                  disabled={busy}
                  onClick={() =>
                    facility.status !== status &&
                    void run(() =>
                      updateFacility(facility.id, { version: facility.version, status }),
                    )
                  }
                  className={choice(facility.status === status)}
                >
                  {t(`centers.status.${status}`)}
                </button>
              ))}
            </div>
          </fieldset>
        </>
      )}

      {!editable && <p className="text-base text-ink">{t(`centers.status.${effective}`)}</p>}
      {editable && effective === 'full' && facility.status === 'open' && (
        <p className="text-sm text-ink-2">{t('centersAdmin.autoFull')}</p>
      )}
      {error && <FieldError>{error}</FieldError>}
      <p className="mt-auto text-sm text-ink-2">
        {t('centers.updated', { time: formatRelativeTime(facility.updatedAt, lang, serverNow()) })}
      </p>
    </article>
  );
}
