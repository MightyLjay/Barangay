import { useSyncExternalStore } from 'react';
import { deviceOnline, isNoSignal, isOnline, subscribeConnectivity } from '../lib/connectivity';

/** Whether we can reach our server right now (see lib/connectivity.ts for how it's decided). */
export function useConnectivity(): boolean {
  return useSyncExternalStore(subscribeConnectivity, isOnline);
}

/**
 * Whether the phone itself has a network. True while `useConnectivity` is false means the server
 * isn't answering (often still starting up), which is not the same as having no internet.
 */
export function useDeviceOnline(): boolean {
  return useSyncExternalStore(subscribeConnectivity, deviceOnline);
}

/** Whether the public demo's "No signal" switch is on. */
export function useNoSignal(): boolean {
  return useSyncExternalStore(subscribeConnectivity, isNoSignal);
}
