import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, CloudDownload, Info, TriangleAlert } from 'lucide-react';
import { ALERTS_IN_BOOTSTRAP, ALERT_VISIBLE_HOURS, type Alert } from '@barangay/shared';
import { useDeviceOnline } from '../hooks/useConnectivity';
import { useProfile } from '../hooks/useProfile';
import { useNow, useReference } from '../hooks/useReference';
import { serverNow } from '../lib/clock';
import { formatClock, formatDay, formatRelativeTime, sameDay } from '../lib/format';
import { useFreshness } from './DataFreshness';

/** Where Home's alerts start: the yellow strip and the center circle lead there. */
export const ALERTS_ID = 'alerts';

/**
 * The LGU's alerts for the reader, newest first. They arrive with the reference data, so all of it
 * works offline.
 */
export function useHomeAlerts(): Alert[] {
  const { meta } = useReference();
  const { profile } = useProfile();
  useNow();
  const oldest = serverNow() - ALERT_VISIBLE_HOURS * 3_600_000;
  return (
    (meta?.alerts ?? [])
      .filter(
        (alert) =>
          // A phone that was offline for days may hold alerts the server has already dropped.
          Date.parse(alert.createdAt) >= oldest &&
          // Registered: everyone's alerts and their barangay's. Not registered: any, labelled.
          (alert.targetBarangayIds.length === 0 ||
            !profile ||
            alert.targetBarangayIds.includes(profile.barangayId)),
      )
      // The server sends the newest few for each barangay.
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
      .slice(0, ALERTS_IN_BOOTSTRAP)
  );
}

/** Tagalog readers get the Tagalog version when the LGU wrote one; everyone else English. */
function textOf(alert: Alert, lang: string) {
  const tagalog = lang === 'tl' && alert.bodyTl !== null;
  return { lang: tagalog ? 'tl' : 'en', text: tagalog ? alert.bodyTl! : alert.bodyEn };
}

/**
 * The newest alert on the first screen, in the court's yellow. A long one is cut after a few lines;
 * the whole of it is in the list the strip leads to.
 */
export function AlertStrip() {
  const { t, i18n } = useTranslation();
  const { loaded, meta } = useReference();
  const deviceOnline = useDeviceOnline();
  const [newest] = useHomeAlerts();

  if (newest) {
    const { lang, text } = textOf(newest, i18n.language);
    return (
      <Strip className="bg-signal" icon={TriangleAlert}>
        <span
          lang={lang}
          className="line-clamp-4 font-semibold break-words lg:line-clamp-6 xl:text-lg"
        >
          {text}
        </span>
      </Strip>
    );
  }
  const quiet = !loaded
    ? ' '
    : !meta
      ? t(deviceOnline ? 'data.connecting' : 'data.notDownloaded')
      : meta.incident
        ? t('home.noAlerts')
        : t('bulletin.none');
  return (
    <Strip className="bg-wash" icon={meta ? Info : CloudDownload}>
      <span className="font-semibold lg:text-lg">{quiet}</span>
    </Strip>
  );
}

function Strip({
  className,
  icon: Icon,
  children,
}: {
  className: string;
  icon: typeof Info;
  children: ReactNode;
}) {
  return (
    <a
      href={`#${ALERTS_ID}`}
      className={`flex min-h-16 items-center gap-3 px-5 pt-3 pb-6 text-base leading-snug max-tiny:gap-2 max-tiny:px-3 max-tiny:text-sm -outline-offset-4 focus-visible:shadow-none sm:px-6 lg:items-start lg:gap-3.5 lg:px-8 lg:py-[max(1rem,3dvh)] xl:gap-5 xl:px-14 ${className}`}
    >
      <Icon aria-hidden="true" className="size-7 shrink-0 xl:size-9" strokeWidth={2.25} />
      <span className="min-w-0 flex-1">{children}</span>
      <ChevronDown aria-hidden="true" className="size-6 shrink-0" strokeWidth={2.25} />
    </a>
  );
}

/** Below the first screen: the emergency, how fresh this phone's copy is, and every alert. */
export function AlertList() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const { loaded, meta, barangays } = useReference();
  const deviceOnline = useDeviceOnline();
  const alerts = useHomeAlerts();
  useNow();
  const now = serverNow();
  const { stamp, button } = useFreshness(meta);
  if (!loaded) return null;

  const org = meta?.org.name ?? '';
  const incident = meta?.incident ?? null;
  const when = (time: number) =>
    sameDay(time, now)
      ? formatClock(time, lang)
      : `${formatClock(time, lang)} · ${formatDay(time, lang)}`;

  return (
    <section
      id={ALERTS_ID}
      aria-labelledby="alerts-title"
      className="grid -scroll-mt-12 grid-cols-1 gap-7 px-5 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)] lg:gap-14 lg:px-14 lg:py-16"
    >
      <div className="flex items-start justify-between gap-4 lg:flex-col lg:justify-start lg:gap-6">
        <div className="flex min-w-0 flex-col gap-2.5">
          <h2 id="alerts-title" className="text-3xl leading-tight font-bold tracking-[-0.03em]">
            {incident
              ? `${t(`incident.type.${incident.type}`)}: ${incident.name}`
              : meta
                ? t('bulletin.none')
                : t(deviceOnline ? 'data.connecting' : 'data.notDownloaded')}
          </h2>
          {stamp && <div className="text-base text-ink-2">{stamp}</div>}
          {!meta && (
            <p className="text-base text-ink-2">
              {t(deviceOnline ? 'data.connectingHint' : 'data.notDownloadedHint')}
            </p>
          )}
          {meta && alerts.length === 0 && org && (
            <p className="text-base text-ink-2">{t('bulletin.noneHint', { org })}</p>
          )}
        </div>
        {button}
      </div>
      {alerts.length > 0 && (
        <ol className="flex flex-col">
          {alerts.map((alert, i) => {
            const time = Date.parse(alert.createdAt);
            const places = alert.targetBarangayIds
              .map((id) => barangays.find((b) => b.id === id)?.name)
              .filter(Boolean)
              .join(', ');
            const said = textOf(alert, lang);
            return (
              <li
                key={alert.id}
                data-alert={alert.id}
                className="flex flex-col gap-2 border-t-2 border-ink/10 py-5 first:border-t-0 first:pt-0"
              >
                <p
                  lang={said.lang}
                  className={`max-w-[60ch] leading-snug break-words whitespace-pre-wrap ${
                    i === 0 ? 'text-xl font-semibold max-tiny:text-lg lg:text-2xl' : 'text-lg'
                  }`}
                >
                  {said.text}
                </p>
                <p className="text-base text-ink-2">
                  {when(time)} ·{' '}
                  {now - time < 60_000
                    ? t('bulletin.justNow')
                    : formatRelativeTime(time, lang, now)}{' '}
                  · {places ? t('alerts.for', { who: places }) : t('bulletin.forEveryone', { org })}
                </p>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
