import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LocateFixed } from 'lucide-react';
import {
  distanceKm,
  effectiveFacilityStatus,
  FACILITY_STATUSES,
  type FacilityKind,
} from '@barangay/shared';
import { ZoneFigure, ResidentPage } from '../components/ResidentPage';
import { NotDownloaded, useFreshness } from '../components/DataFreshness';
import { FacilityRows } from '../components/Facilities';
import { BUTTON_OUTLINE } from '../components/Field';
import { inputClass, labelClass } from '../components/formStyles';
import { SupplyLegend } from '../components/Supplies';
import { useReference } from '../hooks/useReference';
import { formatCount } from '../lib/format';
import { getPosition, type Position } from '../lib/location';

const TABS: { kind: FacilityKind; label: 'centers.tabCenters' | 'centers.tabRelief' }[] = [
  { kind: 'evacuation_center', label: 'centers.tabCenters' },
  { kind: 'relief_point', label: 'centers.tabRelief' },
];

/**
 * Evacuation centers and relief points, read from the copy saved on the phone. The zone gives
 * the totals (centers open, people in them, spaces left).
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

  // The zone's figures: open centers, people in centers, spaces left in the open ones.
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
      paint="safe"
      stamp={stamp}
      aside={button}
      band={
        centers.length > 0 && (
          <div className="grid grid-cols-3 gap-3 max-tiny:grid-cols-1 max-tiny:gap-1.5 sm:max-w-xl">
            <ZoneFigure
              value={t('centers.figOpenValue', {
                open: formatCount(open.length, lang),
                total: formatCount(centers.length, lang),
              })}
              label={t('centers.figOpen')}
            />
            <ZoneFigure value={formatCount(people, lang)} label={t('centers.figPeople')} />
            <ZoneFigure value={formatCount(free, lang)} label={t('centers.figFree')} />
          </div>
        )
      }
    >
      {loaded && meta === undefined && <NotDownloaded />}
      {meta && facilities.length === 0 && (
        <p className="py-4 text-lg text-ink-2">{t('centers.none')}</p>
      )}

      {facilities.length > 0 && (
        <div className="flex flex-col gap-7">
          {/* Side by side on a large screen when the words fit; Tagalog ones often need two rows. */}
          <div className="flex flex-col gap-4 2xl:flex-row 2xl:flex-wrap 2xl:items-end 2xl:justify-between">
            <div
              role="group"
              aria-label={t('centers.listLabel')}
              className="grid grid-cols-2 rounded-full bg-wash p-1 sm:self-start"
            >
              {TABS.map((tab) => {
                const active = kind === tab.kind;
                return (
                  <button
                    key={tab.kind}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setKind(tab.kind)}
                    className={`flex min-h-12 items-center justify-center gap-2 rounded-full px-3 text-base leading-tight sm:px-5 font-semibold sm:whitespace-nowrap transition-colors duration-150 ${
                      active ? 'bg-ink text-white' : 'hover:bg-white'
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
                    <span className="font-normal">{counts[tab.kind]}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-end gap-2.5 max-2xl:flex-wrap lg:max-xl:flex-col lg:max-xl:items-stretch">
              <label
                className={`flex min-w-0 flex-1 flex-col gap-1.5 max-2xl:min-w-fit max-2xl:flex-auto ${labelClass} 2xl:w-56 2xl:flex-none`}
              >
                <span className="max-sm:sr-only">{t('centers.barangayLabel')}</span>
                <select
                  value={barangayId}
                  onChange={(e) =>
                    setBarangayId(e.target.value === 'all' ? 'all' : Number(e.target.value))
                  }
                  className={`${inputClass} font-normal`}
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
                  className={`${BUTTON_OUTLINE} shrink-0 max-sm:grow max-sm:px-3`}
                >
                  {/* On a narrow phone the words need its room; while locating it is all there is. */}
                  <LocateFixed
                    aria-hidden="true"
                    className={`size-5 shrink-0 ${locating === 'busy' ? '' : 'max-[24.9rem]:hidden'}`}
                  />
                  {locating === 'busy' ? (
                    <span className="max-sm:sr-only">{t('centers.locating')}</span>
                  ) : (
                    <>
                      <span className="sm:hidden">{t('centers.sortNearestShort')}</span>
                      <span className="hidden sm:inline">{t('centers.sortNearest')}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
          {locating === 'failed' && (
            <p role="alert" className="rounded-md bg-signal px-4 py-3 text-base font-medium">
              {t('centers.locationFailed')}
            </p>
          )}

          {list.some(({ facility }) => (facility.supplies?.length ?? 0) > 0) && <SupplyLegend />}

          {list.length === 0 ? (
            <p className="py-4 text-lg text-ink-2">{t('centers.none')}</p>
          ) : (
            <FacilityRows rows={list} kind={kind} barangayNames={barangayNames} />
          )}
        </div>
      )}
    </ResidentPage>
  );
}
