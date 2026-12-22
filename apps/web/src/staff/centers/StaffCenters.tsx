import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { Minus, Pencil, Plus, TriangleAlert, WifiOff } from 'lucide-react';
import {
  FACILITY_KINDS,
  FACILITY_STATUSES,
  effectiveFacilityStatus,
  type Facility,
  type FacilityKind,
  type FacilityStatus,
} from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import { useConnectivity } from '../../hooks/useConnectivity';
import { useReference } from '../../hooks/useReference';
import { changeHeadcount, fetchFacilities, updateFacility } from '../../lib/admin';
import { ApiError, NetworkError } from '../../lib/api';
import { formatCount, formatRelativeTime } from '../../lib/format';
import { useStaffSession } from '../hooks';
import { PageTitle, card, linkButton, primaryButton, useErrorMessage, useServerData } from '../ui';

/**
 * Evacuation centers and relief points. Responders keep headcount and status current for the
 * centers in their barangays (this is what residents see as "Open" / "Full"); admins also add,
 * edit and archive them.
 */
export default function StaffCenters() {
  const { t } = useTranslation();
  const online = useConnectivity();
  const errorMessage = useErrorMessage();
  const { session } = useStaffSession();
  const { barangays } = useReference();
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

      {!online && (
        <Alert tone="warning" icon={WifiOff}>
          {t('staff.needsInternet')}
        </Alert>
      )}
      {online && list.error != null && (
        <Alert tone="warning" icon={TriangleAlert}>
          {errorMessage(list.error)}
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="tablist" className="flex rounded-md border border-rule bg-white p-1">
          {FACILITY_KINDS.map((k) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-selected={kind === k}
              onClick={() => setKind(k)}
              className={`min-h-11 rounded-md px-4 text-base font-semibold ${
                kind === k ? 'bg-chart text-white' : 'text-chart hover:bg-paper'
              }`}
            >
              {k === 'evacuation_center' ? t('centers.tabCenters') : t('centers.tabRelief')}
            </button>
          ))}
        </div>
        {isAdmin && (
          <label className="flex min-h-11 items-center gap-2 text-base text-chart">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="size-5 accent-chart"
            />
            {t('manage.showArchived')}
          </label>
        )}
      </div>

      {list.data && shown.length === 0 && (
        <p className="text-base text-chart-2">{t('centers.none')}</p>
      )}
      <ul className="grid gap-4 lg:grid-cols-2">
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
  const amount = Number.parseInt(people, 10);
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
    <article className={`${card} flex h-full flex-col gap-3`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-lg font-bold text-chart">{facility.name}</h3>
          <p className="text-base text-chart-2">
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
        <p className="text-base text-chart">
          <span className="text-2xl font-bold text-chart">
            {formatCount(facility.headcount ?? 0, lang)}
          </span>{' '}
          {facility.capacity != null
            ? t('centersAdmin.ofCapacity', { capacity: formatCount(facility.capacity, lang) })
            : t('centersAdmin.people')}
        </p>
      )}

      {facility.archived && (
        <p className="text-base font-semibold text-chart-2">{t('manage.archived')}</p>
      )}

      {editable && !facility.archived && (
        <>
          {isCenter && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="flex w-28 flex-col gap-1">
                <span className="text-sm font-semibold text-chart">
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
                className="flex min-h-12 items-center gap-2 rounded-md bg-chart px-4 text-base font-bold text-white hover:bg-chart-2 disabled:opacity-60"
              >
                <Plus aria-hidden="true" className="size-5" />
                {t('centersAdmin.arrived')}
              </button>
              <button
                type="button"
                disabled={busy || !validAmount}
                onClick={() => count(-amount)}
                className="flex min-h-12 items-center gap-2 rounded-md border-2 border-chart bg-white px-4 text-base font-bold text-chart hover:bg-paper disabled:opacity-60"
              >
                <Minus aria-hidden="true" className="size-5" />
                {t('centersAdmin.left')}
              </button>
            </div>
          )}

          <fieldset className="flex flex-col gap-1">
            <legend className="mb-1 text-sm font-semibold text-chart">
              {t('centersAdmin.statusLabel')}
            </legend>
            <div className="flex rounded-md border border-rule bg-white p-1">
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
                  className={`min-h-11 flex-1 rounded-md px-3 text-base font-semibold ${
                    facility.status === status ? 'bg-chart text-white' : 'text-chart hover:bg-paper'
                  }`}
                >
                  {t(`centers.status.${status}`)}
                </button>
              ))}
            </div>
          </fieldset>
        </>
      )}

      {!editable && <p className="text-base text-chart">{t(`centers.status.${effective}`)}</p>}
      {editable && effective === 'full' && facility.status === 'open' && (
        <p className="text-sm text-chart-2">{t('centersAdmin.autoFull')}</p>
      )}
      {error && <p className="text-base font-medium text-chart">{error}</p>}
      <p className="mt-auto text-sm text-chart-2">
        {t('centers.updated', { time: formatRelativeTime(facility.updatedAt, lang) })}
      </p>
    </article>
  );
}
