import { useTranslation } from 'react-i18next';
import { CloudDownload, RefreshCw } from 'lucide-react';
import { useConnectivity, useDeviceOnline } from '../hooks/useConnectivity';
import { useNow, useRefresh } from '../hooks/useReference';
import type { MetaRecord } from '../lib/db';
import { formatClock, formatDay, formatRelativeTime, sameDay } from '../lib/format';
import { ZONE_BUTTON } from './ResidentPage';

/**
 * How old the information is — trust matters when a center may have filled up an hour ago — with a
 * refresh button for when there is signal. `stamp` goes under the title, `button` opposite it.
 */
export function useFreshness(meta: MetaRecord | undefined) {
  const fetchedAt = meta?.fetchedAt;
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const online = useConnectivity();
  const { refresh, busy, failed } = useRefresh(meta);
  const now = useNow();

  /** "1:31 PM", with the day when it isn't today. */
  const when = (time: number) =>
    sameDay(time, now)
      ? formatClock(time, lang)
      : `${formatClock(time, lang)} · ${formatDay(time, lang)}`;

  const stamp =
    fetchedAt === undefined ? null : (
      <p role="status">
        {busy
          ? t('data.refreshing')
          : failed
            ? t('data.refreshFailed')
            : meta?.copy
              ? t('data.demoCopy')
              : `${t('bulletin.asOf', { time: when(fetchedAt) })} · ${t('data.savedShort', {
                  time: formatRelativeTime(fetchedAt, lang),
                })}`}
      </p>
    );

  const button =
    online && fetchedAt !== undefined ? (
      <button
        type="button"
        onClick={refresh}
        disabled={busy}
        aria-label={t('common.refresh')}
        title={t('common.refresh')}
        className={ZONE_BUTTON}
      >
        <RefreshCw
          aria-hidden="true"
          className={`size-6 ${busy ? 'motion-safe:animate-spin' : ''}`}
        />
      </button>
    ) : null;

  return { stamp, button };
}

/**
 * Before the first download: nothing saved on this phone yet, and why it matters. With a network,
 * the server is what we are waiting for, so it says that instead of "connect to the internet".
 */
export function NotDownloaded() {
  const { t } = useTranslation();
  const deviceOnline = useDeviceOnline();
  return (
    <div className="flex items-start gap-3 rounded-md bg-safe-wash p-5">
      <CloudDownload aria-hidden="true" className="mt-0.5 size-7 shrink-0 text-safe" />
      <div>
        <p className="text-lg font-semibold">
          {t(deviceOnline ? 'data.connecting' : 'data.notDownloaded')}
        </p>
        <p className="text-base text-ink-2">
          {t(deviceOnline ? 'data.connectingHint' : 'data.notDownloadedHint')}
        </p>
      </div>
    </div>
  );
}
