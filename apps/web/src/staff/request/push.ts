import { useEffect, useSyncExternalStore } from 'react';
import { useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { checkPush, pushStatus, subscribePush } from '../../lib/push';
import { refreshAfterChange } from '../../lib/staff';
import { forgetListView } from '../listView';

export const usePush = () => useSyncExternalStore(subscribePush, pushStatus);

/** Keeps the server's copy of this phone up to date, and does what a notification asks for. */
export function usePushMessages(token: string | undefined) {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  useEffect(() => {
    if (token) void checkPush(i18n.language).catch(() => {});
  }, [token, i18n.language]);

  useEffect(() => {
    const worker = navigator.serviceWorker as ServiceWorkerContainer | undefined;
    if (!token || !worker) return;
    const onMessage = ({ data, ports }: MessageEvent) => {
      if (data?.type === 'is-staff-screen') ports[0]?.postMessage(true);
      if (data?.type === 'refresh-requests') void refreshAfterChange().catch(() => {});
      if (data?.type === 'open') {
        forgetListView(); // several new requests open the list: a filter would hide some of them
        navigate(data.path);
      }
    };
    worker.addEventListener('message', onMessage);
    return () => worker.removeEventListener('message', onMessage);
  }, [token, navigate]);
}
