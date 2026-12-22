import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronsRight,
  CodeXml,
  CopyCheck,
  Megaphone,
  ScrollText,
  UserCheck,
  type LucideIcon,
} from 'lucide-react';
import { effectiveFacilityStatus, UI_LANGUAGES, type Facility } from '@barangay/shared';
import { setLanguage } from '../i18n';
import { useReference } from '../hooks/useReference';
import { formatCount, formatDateTime, intlLocale } from '../lib/format';
import { StageInset } from './StageInset';
import { TrackChart, type Stop } from './TrackChart';
import './i18n';
import './showcase.css';

/**
 * The public demo's front page, for people judging the project (DESIGN §10): what the app does
 * and how it is built, drawn as a typhoon bulletin. Only the demo build has it (lib/showcase.ts);
 * residents of a real municipality never see or download it.
 */

const REPO_URL = 'https://github.com/MightyLjay/Barangay';

const SIGNALS = [1, 2, 3] as const;
const READINGS = [1, 2, 3, 4, 5, 6] as const;
const BOARD: [LucideIcon, 1 | 2 | 3 | 4 | 5][] = [
  [UserCheck, 1],
  [ChevronsRight, 2],
  [CopyCheck, 3],
  [Megaphone, 4],
  [ScrollText, 5],
];

export default function Showcase() {
  const { t } = useTranslation('showcase');
  const [stop, setStop] = useState<Stop>(1);
  const live = useLive();

  // The tab's title while this page is open; the app's own title comes back when leaving it.
  useEffect(() => {
    const previous = document.title;
    document.title = t('pageTitle');
    return () => {
      document.title = previous;
    };
  }, [t]);

  return (
    <div className="sc">
      <Masthead />
      <main>
        <section className="sc-hero" aria-labelledby="sc-headline">
          <div className="sc-frame sc-hero-grid">
            <div className="sc-hero-copy">
              <h1 id="sc-headline" className="sc-headline">
                {t('headline')}
              </h1>
              <p className="sc-lead">{t('lead')}</p>
              <div className="sc-actions">
                <Link to="/home" className="sc-button sc-button-primary">
                  {t('openApp')}
                  <ArrowRight aria-hidden="true" className="sc-icon" />
                </Link>
                <Link to="/staff/login" className="sc-button sc-button-quiet">
                  {t('tryStaff')}
                </Link>
              </div>
              <p className="sc-fine">{t('fictional')}</p>
            </div>

            <figure className="sc-figure">
              <div className="sc-chart-frame">
                {/* The chart's title box, like a bulletin map's, with when its numbers are from. */}
                <div className="sc-chart-head">
                  <p className="sc-chart-title">{t('chartTitle')}</p>
                  <LiveStamp live={live} />
                </div>
                <TrackChart selected={stop} onSelect={setStop} centers={live.centers} />
                <StageInset stop={stop} />
              </div>
              <figcaption className="sc-legend">
                <span className="sc-legend-item">
                  <svg className="sc-legend-track" viewBox="0 0 44 16" aria-hidden="true">
                    <path className="sc-track-casing" d="M3 8H27" />
                    <path className="sc-track" d="M3 8H27" />
                    <use href="#sc-cyclone" x="28" y="0" width="16" height="16" />
                  </svg>
                  {t('legendTrack')}
                </span>
                <span className="sc-legend-item">
                  <span className="sc-legend-center" aria-hidden="true" />
                  {/* Phones show the centers without their counts (the live table has them). */}
                  <span className="sc-legend-counts">{t('legendCenter')}</span>
                  <span className="sc-legend-plain">{t('legendCenterPlain')}</span>
                </span>
                <span className="sc-legend-item sc-legend-hint">{t('stopsHint')}</span>
              </figcaption>
            </figure>
          </div>
        </section>

        <section className="sc-section" aria-labelledby="sc-signals-title">
          <div className="sc-frame">
            <h2 id="sc-signals-title" className="sc-title">
              {t('signalsTitle')}
            </h2>
            <p className="sc-intro">{t('signalsIntro')}</p>
            <table className="sc-table sc-signals" aria-labelledby="sc-signals-title">
              <thead>
                <tr>
                  <th scope="col">
                    <span className="sc-visually-hidden">{t('colSignal')}</span>
                  </th>
                  <th scope="col">{t('colCondition')}</th>
                  <th scope="col">{t('colResident')}</th>
                  <th scope="col">{t('colHow')}</th>
                </tr>
              </thead>
              <tbody>
                {SIGNALS.map((n) => (
                  <tr key={n}>
                    <th scope="row">
                      <span className={`sc-signal sc-signal-${n}`}>{t('signalNo', { n })}</span>
                    </th>
                    <td data-label={t('colCondition')} className="sc-strong">
                      {t(`signal${n}Condition`)}
                    </td>
                    <td data-label={t('colResident')}>{t(`signal${n}Resident`)}</td>
                    <td data-label={t('colHow')} className="sc-quiet">
                      {t(`signal${n}How`)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="sc-section sc-section-board" aria-labelledby="sc-board-title">
          <div className="sc-frame sc-board-grid">
            <div>
              <h2 id="sc-board-title" className="sc-title">
                {t('boardTitle')}
              </h2>
              <p className="sc-intro">{t('boardBody')}</p>
              <ul className="sc-board-list">
                {BOARD.map(([Icon, n]) => (
                  <li key={n}>
                    <Icon aria-hidden="true" className="sc-icon" />
                    {t(`board${n}`)}
                  </li>
                ))}
              </ul>
              <Link to="/staff/login" className="sc-button sc-button-ink">
                {t('tryStaff')}
                <ArrowRight aria-hidden="true" className="sc-icon" />
              </Link>
            </div>
            <LivePanel live={live} />
          </div>
        </section>

        <section className="sc-section" aria-labelledby="sc-readings-title">
          <div className="sc-frame">
            <h2 id="sc-readings-title" className="sc-title">
              {t('readingsTitle')}
            </h2>
            <p className="sc-intro">{t('readingsIntro')}</p>
            <table className="sc-table sc-readings" aria-labelledby="sc-readings-title">
              <thead>
                <tr>
                  <th scope="col">{t('colTest')}</th>
                  <th scope="col">{t('colReading')}</th>
                  <th scope="col">{t('colConditions')}</th>
                </tr>
              </thead>
              <tbody>
                {READINGS.map((n) => (
                  <tr key={n}>
                    <th scope="row">{t(`reading${n}Test`)}</th>
                    <td data-label={t('colReading')} className="sc-reading">
                      {t(`reading${n}Value`)}
                    </td>
                    <td data-label={t('colConditions')} className="sc-quiet">
                      {t(`reading${n}Conditions`)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="sc-stack">
              <span className="sc-label">{t('stackLabel')}</span>
              {t('stack')}
            </p>
          </div>
        </section>

        <section className="sc-close" aria-labelledby="sc-close-title">
          <div className="sc-frame">
            <h2 id="sc-close-title" className="sc-title">
              {t('closeTitle')}
            </h2>
            <p className="sc-intro">{t('closeBody')}</p>
            <div className="sc-actions">
              <Link to="/home" className="sc-button sc-button-primary">
                {t('openApp')}
                <ArrowRight aria-hidden="true" className="sc-icon" />
              </Link>
              <a href={REPO_URL} className="sc-button sc-button-quiet">
                <CodeXml aria-hidden="true" className="sc-icon" />
                {t('readCode')}
              </a>
              <Link to="/about" className="sc-link">
                {t('aboutApp')}
              </Link>
            </div>
          </div>
        </section>
      </main>
      <footer className="sc-footer">
        <div className="sc-frame">{t('footer')}</div>
      </footer>
    </div>
  );
}

function Masthead() {
  const { t } = useTranslation('showcase');
  const { t: tApp, i18n } = useTranslation();
  return (
    <header className="sc-masthead">
      <div className="sc-frame sc-masthead-row">
        <p className="sc-brand">
          <img src="/logo.svg" alt="" className="sc-logo" />
          <span className="sc-brand-name">{tApp('app.name')}</span>
          <span className="sc-brand-demo">{t('mastheadDemo')}</span>
        </p>
        <div className="sc-masthead-tools">
          <div role="group" aria-label={tApp('language.label')} className="sc-lang">
            {UI_LANGUAGES.map((lang) => (
              <button
                key={lang}
                type="button"
                lang={lang}
                aria-pressed={i18n.resolvedLanguage === lang}
                aria-label={tApp(`language.${lang}`)}
                onClick={() => setLanguage(lang)}
              >
                {tApp(`language.${lang}Short`)}
              </button>
            ))}
          </div>
          <a href={REPO_URL} className="sc-masthead-link">
            <CodeXml aria-hidden="true" className="sc-icon" />
            <span>{t('code')}</span>
            <ArrowUpRight aria-hidden="true" className="sc-icon sc-icon-small" />
          </a>
        </div>
      </div>
    </header>
  );
}

// ── Live numbers from the demo ─────────────────────────────────────────────────────────────────

type Live = ReturnType<typeof useLive>;

/**
 * The demo's evacuation centers, incident and latest alert, from the copy the app keeps on this
 * device (refreshed when the page opens). The free server sleeps when nobody uses it: say so while
 * it wakes, and if it still hasn't answered after a minute and a half.
 */
function useLive() {
  const reference = useReference();
  const [slow, setSlow] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    const waking = window.setTimeout(() => setSlow(true), 2500);
    const asleep = window.setTimeout(() => setGaveUp(true), 90_000);
    return () => {
      window.clearTimeout(waking);
      window.clearTimeout(asleep);
    };
  }, []);

  // The copy shown while the server starts is not the demo "right now": wait for the real answer.
  const meta = reference.meta?.copy ? undefined : reference.meta;
  const centers = (meta ? reference.facilities : [])
    .filter((facility) => facility.kind === 'evacuation_center')
    .sort((a, b) => a.name.localeCompare(b.name));
  const state: 'quiet' | 'waking' | 'asleep' | 'live' = meta
    ? 'live'
    : !reference.loaded || !slow
      ? 'quiet'
      : gaveUp
        ? 'asleep'
        : 'waking';
  return { state, meta, centers };
}

/** "2:14 PM" today, "8 Dec 2026, 2:14 PM" on another day. */
function useClock() {
  const { i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? 'en';
  return (timestamp: number | string) => {
    const time = typeof timestamp === 'string' ? Date.parse(timestamp) : timestamp;
    if (new Date(time).toDateString() !== new Date().toDateString()) {
      return formatDateTime(time, language);
    }
    return new Intl.DateTimeFormat(intlLocale(language), {
      hour: 'numeric',
      minute: '2-digit',
    }).format(time);
  };
}

function LiveStamp({ live }: { live: Live }) {
  const { t } = useTranslation('showcase');
  const clock = useClock();
  if (live.state === 'quiet') return null;
  return (
    <p className="sc-stamp" role="status">
      {live.state === 'live' && live.meta
        ? t('liveAsOf', { time: clock(live.meta.fetchedAt) })
        : t(live.state === 'asleep' ? 'liveAsleep' : 'liveWaking')}
    </p>
  );
}

/** The demo's numbers right now, set like the bulletin's other tables, with its own time stamp. */
function LivePanel({ live }: { live: Live }) {
  const { t, i18n } = useTranslation('showcase');
  const clock = useClock();
  const language = i18n.resolvedLanguage ?? 'en';
  const incident = live.meta?.incident;
  const alert = live.meta?.alerts?.[0];
  const counted = live.centers.filter((c) => c.headcount != null);
  const people = counted.reduce((sum, c) => sum + (c.headcount ?? 0), 0);

  return (
    <aside className="sc-live" aria-labelledby="sc-live-title">
      <div className="sc-live-head">
        <h3 id="sc-live-title" className="sc-live-title">
          {t('liveTitle')}
        </h3>
        {live.state === 'live' && live.meta && (
          <p className="sc-live-stamp">{t('liveStamp', { time: clock(live.meta.fetchedAt) })}</p>
        )}
      </div>
      {live.state !== 'live' ? (
        <p className="sc-live-wait">{t(live.state === 'asleep' ? 'liveAsleep' : 'liveWaking')}</p>
      ) : (
        <>
          {incident && (
            <p className="sc-live-incident">
              {t('liveIncident', { name: incident.name, time: clock(incident.startedAt) })}
            </p>
          )}
          {live.centers.length > 0 && (
            <table className="sc-live-centers">
              <thead>
                <tr>
                  <th scope="col">{t('liveCenters')}</th>
                  <th scope="col" colSpan={2}>
                    {t('liveColPeople')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {live.centers.map((center) => (
                  <CenterRow key={center.id} center={center} language={language} />
                ))}
              </tbody>
              {counted.length > 0 && (
                <tfoot>
                  <tr>
                    <td colSpan={3}>
                      {t('liveTotal', {
                        people: formatCount(people, language),
                        count: counted.length,
                      })}
                    </td>
                  </tr>
                </tfoot>
              )}
            </table>
          )}
          {alert && (
            <div className="sc-live-alert">
              <p className="sc-label">{t('liveLatestAlert', { time: clock(alert.createdAt) })}</p>
              <p>{language === 'tl' ? (alert.bodyTl ?? alert.bodyEn) : alert.bodyEn}</p>
            </div>
          )}
        </>
      )}
    </aside>
  );
}

function CenterRow({ center, language }: { center: Facility; language: string }) {
  const { t } = useTranslation('showcase');
  const full = effectiveFacilityStatus(center) === 'full';
  const known = center.headcount != null && center.capacity != null && center.capacity > 0;
  const share = known ? Math.min(100, (center.headcount! / center.capacity!) * 100) : 0;
  return (
    <tr>
      <th scope="row">{center.name}</th>
      <td className="sc-live-bar">
        {known && (
          <svg aria-hidden="true">
            <rect className="sc-bar-track" width="100%" height="6" rx="3" />
            {share > 0 && (
              <rect className="sc-bar-fill" width={`${Math.max(share, 2)}%`} height="6" rx="3" />
            )}
          </svg>
        )}
      </td>
      <td className="sc-live-count">
        {known &&
          t('livePeople', {
            people: formatCount(center.headcount!, language),
            capacity: formatCount(center.capacity!, language),
          })}
        {full && <span className="sc-live-full">{t('liveFull')}</span>}
      </td>
    </tr>
  );
}
