import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LocateFixed } from 'lucide-react';
import {
  distanceKm,
  effectiveFacilityStatus,
  FACILITY_STATUSES,
  type FacilityKind,
} from '@barangay/shared';
import { BandFigure, ResidentPage } from '../components/ResidentPage';
import { NotDownloaded, useFreshness } from '../components/DataFreshness';
import { FacilityRows } from '../components/Facilities';
import { SupplyLegend } from '../components/Supplies';
import { useReference } from '../hooks/useReference';
import { formatCount } from '../lib/format';
import { getPosition, type Position } from '../lib/location';

const TABS: { kind: FacilityKind; label: 'centers.tabCenters' | 'centers.tabRelief' }[] = [
  { kind: 'evacuation_center', label: 'centers.tabCenters' },
  { kind: 'relief_point', label: 'centers.tabRelief' },
];

/**
 * Evacuation centers and relief points, read from the copy saved on the phone. The band gives
 * the readings (centers open, people in them, spaces left); the list is the bulletin's ruled rows.
 * Default order: open first, then full, then closed. "Show nearest first" uses GPS, which works
 * without mobile data.
 */
export function Centers() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { loaded, meta, barangays, facilities } = useReference();
  const [kind, setKind] = useState<FacilityKind>('evacuation_center');
  const [barangayId, setBarangayId] = useState<number | 'all'>('all');
  const [position, setPosition] = useState<Position | null>(null);
  const [locating, setLocating] = useState<'idle' | 'busy' | 'failed'>('idle');
  const { stamp, button } = useFreshness(meta);

  const barangayNames = useMemo(
    () => new Map(barangays.map((b) => [b.id, b.name] as const)),
    [barangays],
  );

  const list = useMemo(() => {
    const rows = facilities
      .filter((f) => f.kind === kind && (barangayId === 'all' || f.barangayId === barangayId))
      .map((f) => ({
        facility: f,
        distance:
          position && f.lat != null && f.lng != null
            ? distanceKm(position, { lat: f.lat, lng: f.lng })
            : null,
        statusRank: FACILITY_STATUSES.indexOf(effectiveFacilityStatus(f)),
      }));
    return rows.sort(
      (a, b) =>
        (position ? (a.distance ?? Infinity) - (b.distance ?? Infinity) : 0) ||
        a.statusRank - b.statusRank ||
        a.facility.name.localeCompare(b.facility.name),
    );
  }, [facilities, kind, barangayId, position]);

  async function locate() {
    setLocating('busy');
    try {
      setPosition(await getPosition());
      setLocating('idle');
    } catch {
      setLocating('failed');
    }
  }

  const counts = Object.fromEntries(
    TABS.map(({ kind: k }) => [k, facilities.filter((f) => f.kind === k).length]),
  );

  // The band's readings: open centers, people in centers, spaces left in the open ones.
  const centers = facilities.filter((f) => f.kind === 'evacuation_center');
  const open = centers.filter((f) => effectiveFacilityStatus(f) === 'open');
  const people = centers.reduce((sum, f) => sum + (f.headcount ?? 0), 0);
  const free = open.reduce(
    (sum, f) => sum + Math.max(0, (f.capacity ?? 0) - (f.headcount ?? 0)),
    0,
  );

  return (
    <ResidentPage
      title={t('home.evacuationCenters')}
      stamp={stamp}
      aside={button}
      band={
        centers.length > 0 && (
          <div className="mt-1 grid grid-cols-3 gap-3 border-t border-white/25 pt-4 sm:max-w-xl lg:mt-2">
            <BandFigure
              value={t('centers.figOpenValue', {
                open: formatCount(open.length, lang),
                total: formatCount(centers.length, lang),
              })}
              label={t('centers.figOpen')}
            />
            <BandFigure value={formatCount(people, lang)} label={t('centers.figPeople')} />
            <BandFigure value={formatCount(free, lang)} label={t('centers.figFree')} />
          </div>
        )
      }
    >
      {loaded && meta === undefined && <NotDownloaded />}
      {meta && facilities.length === 0 && (
        <p className="border-y border-rule py-4 text-base text-chart-2">{t('centers.none')}</p>
      )}

      {facilities.length > 0 && (
        <div className="flex flex-col gap-5 lg:gap-6">
          {/* Phones: the two lists, then filters. Laptops: one toolbar row. */}
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between lg:gap-6">
            <div
              role="group"
              aria-label={t('centers.listLabel')}
              className="flex border-b border-rule"
            >
              {TABS.map((tab) => {
                const active = kind === tab.kind;
                return (
                  <button
                    key={tab.kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setKind(tab.kind)}
                    className={`-mb-px flex min-h-12 flex-1 items-center justify-center gap-2 border-b-[3px] px-3 pt-[3px] text-base font-semibold transition-colors duration-150 ease-out lg:flex-none lg:justify-start ${
                      active
                        ? 'border-chart text-chart'
                        : 'border-transparent text-chart-2 hover:border-rule hover:text-chart'
                    }`}
                  >
                    {tab.kind === 'evacuation_center' ? (
                      <>
                        <span className="sm:hidden">{t('centers.tabCentersShort')}</span>
                        <span className="hidden sm:inline">{t(tab.label)}</span>
                      </>
                    ) : (
                      t(tab.label)
                    )}
                    <span className="font-display text-lg leading-none tabular-nums">
                      {counts[tab.kind]}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-end lg:w-auto">
              <label className="flex flex-1 flex-col gap-1 text-base font-semibold lg:w-64 lg:flex-none">
                {t('centers.barangayLabel')}
                <select
                  value={barangayId}
                  onChange={(e) =>
                    setBarangayId(e.target.value === 'all' ? 'all' : Number(e.target.value))
                  }
                  className="min-h-12 rounded-md border border-chart-2/60 bg-white px-3 text-base font-normal text-chart"
                >
                  <option value="all">{t('centers.allBarangays')}</option>
                  {barangays.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              {!position && (
                <button
                  type="button"
                  onClick={locate}
                  disabled={locating === 'busy'}
                  className="flex min-h-12 items-center justify-center gap-2 rounded-md border-2 border-chart bg-white px-4 text-base font-semibold transition-colors duration-150 ease-out hover:bg-paper disabled:opacity-60"
                >
                  <LocateFixed aria-hidden="true" className="size-5" />
                  {locating === 'busy' ? t('centers.locating') : t('centers.sortNearest')}
                </button>
              )}
            </div>
          </div>
          {locating === 'failed' && (
            <p role="alert" className="rounded-md border-2 border-chart bg-white p-3 text-base">
              {t('centers.locationFailed')}
            </p>
          )}

          {list.some(({ facility }) => (facility.supplies?.length ?? 0) > 0) && <SupplyLegend />}

          {list.length === 0 ? (
            <p className="border-y border-rule py-4 text-base text-chart-2">{t('centers.none')}</p>
          ) : (
            <FacilityRows rows={list} kind={kind} barangayNames={barangayNames} />
          )}
        </div>
      )}
    </ResidentPage>
  );
}
