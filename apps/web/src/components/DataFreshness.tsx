import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CloudDownload, RefreshCw } from 'lucide-react';
import { useConnectivity, useDeviceOnline } from '../hooks/useConnectivity';
import { useNow } from '../hooks/useReference';
import type { MetaRecord } from '../lib/db';
import { formatClock, formatRelativeTime } from '../lib/format';
import { refreshReference } from '../lib/sync';
import { SEA_BUTTON } from './ResidentPage';

/**
 * How old the information is — trust matters when a center may have filled up an hour ago —
 * as the bulletin's "as of" stamp in a screen's sea band, with a refresh button for when there is
 * signal. `stamp` goes under the title, `button` opposite it.
 */
export function useFreshness(meta: MetaRecord | undefined) {
  const fetchedAt = meta?.fetchedAt;
  const { t, i18n } = useTranslation();
  const online = useConnectivity();
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  useNow();

  async function refresh() {
    setState('busy');
    const result = await refreshReference({ force: true });
    setState(result === 'failed' ? 'failed' : 'idle');
  }

  const stamp =
    fetchedAt === undefined ? null : (
      <p role="status">
        {state === 'busy'
          ? t('data.refreshing')
          : state === 'failed'
            ? t('data.refreshFailed')
            : meta?.copy
              ? t('data.demoCopy')
              : `${t('bulletin.asOf', { time: formatClock(fetchedAt, i18n.language) })} · ${t(
                  'data.savedShort',
                  { time: formatRelativeTime(fetchedAt, i18n.language) },
                )}`}
      </p>
    );

  const button =
    online && fetchedAt !== undefined ? (
      <button
        type="button"
        onClick={refresh}
        disabled={state === 'busy'}
        aria-label={t('common.refresh')}
        className={SEA_BUTTON}
      >
        <RefreshCw
          aria-hidden="true"
          className={`size-5 ${state === 'busy' ? 'motion-safe:animate-spin' : ''}`}
        />
        <span className="hidden sm:inline">{t('common.refresh')}</span>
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
    <div className="flex items-start gap-3 rounded-md border border-sea/40 bg-sea-wash p-4">
      <CloudDownload aria-hidden="true" className="mt-0.5 size-6 shrink-0 text-sea" />
      <div>
        <p className="text-lg font-bold">
          {t(deviceOnline ? 'data.connecting' : 'data.notDownloaded')}
        </p>
        <p className="text-base text-chart-2">
          {t(deviceOnline ? 'data.connectingHint' : 'data.notDownloadedHint')}
        </p>
      </div>
    </div>
  );
}
