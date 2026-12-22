import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { RefreshCw } from 'lucide-react';
import { ALERT_VISIBLE_HOURS, type Alert as LguAlert } from '@barangay/shared';
import { useConnectivity, useDeviceOnline } from '../hooks/useConnectivity';
import { useProfile } from '../hooks/useProfile';
import { useNow, useReference } from '../hooks/useReference';
import { formatClock, formatDay, formatRelativeTime, sameDay } from '../lib/format';
import { refreshReference } from '../lib/sync';
import { LABEL } from './bulletin';
import { WindSignalTag } from './WindSignal';

/*
 * The top of Home: today's bulletin for the resident's barangay, drawn the way a typhoon bulletin
 * draws a storm. A sea-blue band holds the emergency's name and how fresh this phone's copy is; a
 * cased ink line plots the emergency's start, each alert from the LGU, and "now" (when this phone
 * last saved the information) as dated points; the chosen point's text is in the white panel, the
 * newest alert by default. The alerts arrive with the reference data, so all of it works offline.
 */

type Point =
  | { key: string; kind: 'start'; time: number }
  | { key: string; kind: 'alert'; time: number; alert: LguAlert }
  | { key: string; kind: 'now'; time: number };

// Full class names so Tailwind can see them at build time. Points sit in equal columns; the line
// runs from the first point's centre to the last's (half a column in from each side), and a
// dashed line carries on from "now" to the band's edge: what hasn't happened yet.
const COLUMNS: Record<number, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-3',
  4: 'grid-cols-4',
  5: 'grid-cols-5',
  6: 'grid-cols-6',
  7: 'grid-cols-7',
};
const LINE: Record<number, string> = {
  2: 'inset-x-[25%]',
  3: 'inset-x-[16.667%]',
  4: 'inset-x-[12.5%]',
  5: 'inset-x-[10%]',
  6: 'inset-x-[8.333%]',
  7: 'inset-x-[7.143%]',
};
const AHEAD: Record<number, string> = {
  2: 'left-[75%]',
  3: 'left-[83.333%]',
  4: 'left-[87.5%]',
  5: 'left-[90%]',
  6: 'left-[91.667%]',
  7: 'left-[92.857%]',
};

const PANEL_ID = 'bulletin-panel';
const pointId = (key: string) => `bulletin-point-${key}`;

export function AlertTrack() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { loaded, meta, barangays } = useReference();
  const deviceOnline = useDeviceOnline();
  const { profile } = useProfile();
  const online = useConnectivity();
  const now = useNow();
  const [chosen, setChosen] = useState<string | null>(null);
  const [refresh, setRefresh] = useState<'idle' | 'busy' | 'failed'>('idle');

  if (!loaded) return <div className="min-h-48 bg-sea" />;

  const org = meta?.org.name ?? '';
  const incident = meta?.incident ?? null;
  const oldest = now - ALERT_VISIBLE_HOURS * 3_600_000;
  const alerts = (meta?.alerts ?? []).filter(
    (alert) =>
      // A phone that was offline for days may hold alerts the server has already dropped.
      Date.parse(alert.createdAt) >= oldest &&
      // Registered: everyone's alerts and their barangay's. Not registered: show all, labelled.
      (alert.targetBarangayIds.length === 0 ||
        !profile ||
        alert.targetBarangayIds.includes(profile.barangayId)),
  );

  const points: Point[] = [];
  if (incident) points.push({ key: 'start', kind: 'start', time: Date.parse(incident.startedAt) });
  for (const alert of alerts) {
    points.push({
      key: `alert-${alert.id}`,
      kind: 'alert',
      time: Date.parse(alert.createdAt),
      alert,
    });
  }
  points.sort((a, b) => a.time - b.time);
  if (meta) points.push({ key: 'now', kind: 'now', time: meta.fetchedAt });

  // The newest alert is open until the reader picks another point.
  const newestAlert = points.findLast((point) => point.kind === 'alert');
  const selected = points.find((point) => point.key === chosen) ?? newestAlert ?? points[0] ?? null;

  const ago = (time: number) => sinceSaid(time, lang, t('bulletin.justNow'));
  // A phone has no room for six or more dated labels: it labels the two ends (the chosen point's
  // time is in the panel).
  const crowded = points.length >= 6;

  /** "1:31 PM", with the day when it isn't today. */
  const when = (time: number) =>
    sameDay(time, now)
      ? formatClock(time, lang)
      : `${formatClock(time, lang)} · ${formatDay(time, lang)}`;

  async function onRefresh() {
    setRefresh('busy');
    const result = await refreshReference({ force: true });
    setRefresh(result === 'failed' ? 'failed' : 'idle');
  }

  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = points.length - 1;
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? Math.min(index + 1, last)
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? Math.max(index - 1, 0)
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    const point = points[next]!;
    setChosen(point.key);
    document.getElementById(pointId(point.key))?.focus();
  }

  const title = incident
    ? `${t(`incident.type.${incident.type}`)}: ${incident.name}`
    : meta
      ? t('bulletin.none')
      : t(deviceOnline ? 'data.connecting' : 'data.notDownloaded');
  // Phones drop the "From {org}" part: there the time is what matters, and space is short.
  const stamp =
    refresh === 'busy' ? (
      t('data.refreshing')
    ) : refresh === 'failed' ? (
      t('data.refreshFailed')
    ) : meta ? (
      <>
        {org && <span className="hidden sm:inline">{t('bulletin.from', { org })} · </span>}
        {meta.copy ? t('data.demoCopy') : t('bulletin.asOf', { time: when(meta.fetchedAt) })}
      </>
    ) : (
      t(deviceOnline ? 'data.connectingHint' : 'data.notDownloadedHint')
    );
  // With no emergency and no alerts there is nothing to plot: the band just says so.
  const track = points.length >= 2;

  return (
    <section aria-labelledby="bulletin-title" className="bulletin-sea text-white">
      <div
        className={`mx-auto grid w-full max-w-xl gap-3.5 px-4 pt-3.5 pb-4 sm:gap-5 sm:py-5 lg:max-w-6xl lg:gap-10 lg:px-8 lg:py-8 ${
          track ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,25rem)]' : ''
        }`}
      >
        <div className="flex min-w-0 flex-col gap-3.5 sm:gap-5 lg:gap-6">
          <div className="flex items-start justify-between gap-x-3 sm:gap-x-6">
            <div className="min-w-0">
              <h2
                id="bulletin-title"
                className="font-display text-2xl leading-none text-balance uppercase sm:text-3xl lg:text-[2.5rem]"
              >
                {title}
              </h2>
              <p role="status" className="mt-1.5 text-base text-sea-ink tabular-nums lg:mt-2">
                {stamp}
              </p>
              {incident?.windSignal && (
                <p className="mt-2.5 lg:mt-3">
                  <WindSignalTag signal={incident.windSignal} />
                </p>
              )}
              {!incident && meta && alerts.length === 0 && org && (
                <p className="mt-1 text-base text-sea-ink">{t('bulletin.noneHint', { org })}</p>
              )}
            </div>
            {online && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={refresh === 'busy'}
                aria-label={t('common.refresh')}
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-md border-2 border-white/70 text-base sm:px-4 font-semibold text-white transition-colors duration-150 ease-out hover:border-white hover:bg-white/12 disabled:opacity-60"
              >
                <RefreshCw
                  aria-hidden="true"
                  className={`size-5 ${refresh === 'busy' ? 'motion-safe:animate-spin' : ''}`}
                />
                <span className="hidden sm:inline">{t('common.refresh')}</span>
              </button>
            )}
          </div>

          {track && (
            <div className="relative">
              {/* The cased ink track, then the dashed line ahead of "now". */}
              <div
                aria-hidden="true"
                className={`absolute top-[0.6875rem] h-2 -translate-y-1/2 sm:top-[0.8125rem] rounded-full bg-white ${LINE[points.length]}`}
              >
                <div className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 bg-chart" />
              </div>
              <div
                aria-hidden="true"
                className={`absolute top-[0.6875rem] right-0 -translate-y-1/2 sm:top-[0.8125rem] border-t-[3px] border-dashed border-white/70 ${AHEAD[points.length]}`}
              />
              <div
                role="tablist"
                aria-label={t('bulletin.trackLabel')}
                className={`relative grid ${COLUMNS[points.length]}`}
              >
                {points.map((point, index) => {
                  const active = point.key === selected?.key;
                  const kind = t(`bulletin.kind.${point.kind}`);
                  return (
                    <button
                      key={point.key}
                      id={pointId(point.key)}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      aria-controls={PANEL_ID}
                      aria-label={`${kind}, ${when(point.time)}`}
                      tabIndex={active ? 0 : -1}
                      onClick={() => setChosen(point.key)}
                      onKeyDown={(event) => onKeyDown(event, index)}
                      className="group flex min-h-11 min-w-0 flex-col items-center gap-2 rounded-md pb-1 text-center focus-visible:shadow-none focus-visible:outline-none"
                    >
                      <span
                        className={`size-[1.375rem] shrink-0 rounded-full ring-[3px] ring-white outline-offset-[3px] transition-[background-color,scale] duration-200 ease-out group-focus-visible:outline-[3px] group-focus-visible:outline-white sm:size-[1.625rem] ${
                          active
                            ? 'scale-125 bg-signal-amber'
                            : point.kind === 'now'
                              ? 'border-[5px] border-chart bg-white group-hover:scale-110'
                              : 'bg-chart group-hover:scale-110'
                        }`}
                      />
                      <span
                        className={`flex-col leading-tight sm:flex ${
                          crowded && index !== 0 && point.kind !== 'now' ? 'hidden' : 'flex'
                        }`}
                      >
                        <span className="font-display text-sm leading-none whitespace-nowrap tabular-nums sm:text-lg">
                          {formatClock(point.time, lang)}
                        </span>
                        <span
                          className={`mt-1 hidden text-sm sm:block ${active ? 'text-white' : 'text-sea-ink'}`}
                        >
                          {kind}
                        </span>
                        {/* The day, at every size, whenever it isn't today. */}
                        {!sameDay(point.time, now) && (
                          <span
                            className={`mt-0.5 text-xs whitespace-nowrap sm:text-sm ${active ? 'text-white' : 'text-sea-ink'}`}
                          >
                            {formatDay(point.time, lang)}
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {track && selected && (
          <div
            id={PANEL_ID}
            role="tabpanel"
            aria-labelledby={pointId(selected.key)}
            tabIndex={0}
            className="flex flex-col gap-2.5 self-start rounded-md bg-white p-4 text-chart lg:gap-3 lg:p-5"
          >
            <p className={`${LABEL} flex flex-wrap items-center gap-x-2.5 gap-y-1 text-chart-2`}>
              <span className="rounded-[3px] bg-signal-amber px-1.5 pt-0.5 pb-px text-chart">
                {t(`bulletin.kind.${selected.kind}`)}
              </span>
              <span className="tabular-nums">
                {when(selected.time)}
                {selected.kind === 'alert' && ` · ${ago(selected.time)}`}
              </span>
            </p>
            <PointText
              point={selected}
              org={org}
              barangayName={(id) => barangays.find((b) => b.id === id)?.name}
              online={online}
            />
          </div>
        )}
      </div>
    </section>
  );
}

/** "6 minutes ago", or "just now" under a minute (Intl says "now", which reads as the Now point). */
function sinceSaid(time: number, lang: string, justNow: string): string {
  return Date.now() - time < 60_000 ? justNow : formatRelativeTime(time, lang);
}

function PointText({
  point,
  org,
  barangayName,
  online,
}: {
  point: Point;
  org: string;
  barangayName: (id: number) => string | undefined;
  online: boolean;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const ago = sinceSaid(point.time, lang, t('bulletin.justNow'));
  const time = formatClock(point.time, lang);

  if (point.kind === 'start') {
    return <p className="text-lg leading-snug">{t('bulletin.startBody', { org })}</p>;
  }
  if (point.kind === 'now') {
    return (
      <p className="text-lg leading-snug">
        {online ? t('bulletin.nowBody', { time, ago }) : t('bulletin.nowOffline', { time, ago })}
      </p>
    );
  }

  const { alert } = point;
  // Tagalog readers get the Tagalog version when the LGU wrote one; everyone else English.
  const tagalog = lang === 'tl' && alert.bodyTl !== null;
  const places = alert.targetBarangayIds.map(barangayName).filter(Boolean).join(', ');
  return (
    <>
      <p
        lang={tagalog ? 'tl' : 'en'}
        className="text-base leading-snug font-semibold break-words whitespace-pre-wrap sm:text-lg lg:text-xl"
      >
        {tagalog ? alert.bodyTl : alert.bodyEn}
      </p>
      {/* Phones skip "For everyone" (the usual case) to keep Request Help near the top. */}
      <p className={`text-base text-chart-2 ${places ? '' : 'hidden sm:block'}`}>
        {places ? t('alerts.for', { who: places }) : t('bulletin.forEveryone', { org })}
      </p>
    </>
  );
}
