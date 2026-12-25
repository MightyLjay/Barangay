import { PushKeyResponseSchema, UI_LANGUAGES, type PushSubscriptionInput } from '@barangay/shared';
import { ApiError } from './api';
// staff.ts also imports from this file; neither uses the other while loading, only in functions.
import { staffFetch } from './staff';

/**
 * Notifications for new requests on this phone, also while the app is closed (Web Push). The
 * browser makes an address for this phone and the server sends to it; public/push-sw.js shows them.
 *
 * - `hidden`: this browser can't, or the app isn't saved on the phone yet (first visit).
 * - `install`: an iPhone or iPad allows it only for an app on the Home Screen.
 */
export type PushState = 'hidden' | 'install' | 'blocked' | 'off' | 'on';
export type PushStatus = {
  state: PushState;
  busy: boolean;
  /** What to say after the person pressed the switch. */
  note: 'first' | 'failed' | 'install' | 'blocked' | null;
};

let status: PushStatus = { state: 'hidden', busy: false, note: null };
const listeners = new Set<() => void>();

function set(next: Partial<PushStatus>) {
  status = { ...status, ...next };
  for (const listener of listeners) listener();
}

export const pushStatus = () => status;
export function subscribePush(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const canPush = () =>
  'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

function needsHomeScreen(): boolean {
  const apple =
    /iPhone|iPad/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1); // an iPad says it's a Mac
  return apple && !window.matchMedia('(display-mode: standalone)').matches;
}

const manager = async () => (await navigator.serviceWorker.ready).pushManager;

/** Saves this phone's address on the server, for the person who is signed in. */
async function save(subscription: PushSubscription, current: string) {
  const { endpoint, keys } = subscription.toJSON();
  await staffFetch('/push/subscription', {
    method: 'PUT',
    json: {
      endpoint,
      keys,
      language: UI_LANGUAGES.find((language) => language === current) ?? 'en',
    } as PushSubscriptionInput,
  });
}

/** One at a time: a press during the check at the start must not undo it half-way. */
let last: Promise<unknown> = Promise.resolve();
function inTurn(job: () => Promise<void>): Promise<void> {
  const run = last.then(job);
  last = run.catch(() => {});
  return run;
}

/**
 * How it is on this phone. Called when the staff screens open and after a change of person or
 * language; the server is told again, because it forgets a phone whose sign-in it no longer knows.
 */
export const checkPush = (language: string) =>
  inTurn(async () => {
    if (!canPush()) return set({ state: needsHomeScreen() ? 'install' : 'hidden' });
    const subscription = await (await manager()).getSubscription();
    if (Notification.permission === 'denied') return set({ state: 'blocked' });
    if (!subscription) return set({ state: 'off' });
    try {
      await save(subscription, language);
    } catch (error) {
      if (error instanceof ApiError && error.status !== 401) {
        await subscription.unsubscribe();
        return set({ state: 'off' });
      }
      // No signal, or signed out by the server: nothing changed for this phone.
    }
    set({ state: 'on' });
  });

function sameKey(subscription: PushSubscription, publicKey: string): boolean {
  const used = new Uint8Array(subscription.options.applicationServerKey ?? new ArrayBuffer(0));
  const text = btoa(String.fromCharCode(...used));
  return text.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '') === publicKey;
}

export async function turnOnPush(language: string): Promise<void> {
  if (status.state === 'install') return set({ note: 'install' });
  set({ busy: true, note: null });
  // First, and before anything else is awaited: browsers only ask right after a press.
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    const blocked = permission === 'denied';
    return set({
      busy: false,
      state: blocked ? 'blocked' : 'off',
      note: blocked ? 'blocked' : null, // closed the question: not a no
    });
  }
  await inTurn(async () => {
    let subscription: PushSubscription | null = null;
    try {
      const { publicKey } = PushKeyResponseSchema.parse(await staffFetch<unknown>('/push/key'));
      const push = await manager();
      subscription = await push.getSubscription();
      if (subscription && !sameKey(subscription, publicKey)) {
        await subscription.unsubscribe();
        subscription = null;
      }
      subscription ??= await push.subscribe({
        userVisibleOnly: true,
        applicationServerKey: publicKey,
      });
      await save(subscription, language);
      set({ busy: false, state: 'on', note: 'first' });
    } catch {
      await subscription?.unsubscribe().catch(() => {});
      set({ busy: false, state: 'off', note: 'failed' });
    }
  });
}

/** Ends it on this phone, also without signal: the browser throws the address away. */
export const forgetPush = () =>
  inTurn(async () => {
    if (!canPush() || !(await navigator.serviceWorker.getRegistration())) return;
    await (await (await manager()).getSubscription())?.unsubscribe();
    set({ state: status.state === 'on' ? 'off' : status.state, note: null });
  }).catch(() => {}); // signing out goes on

export async function turnOffPush(): Promise<void> {
  set({ busy: true, note: null });
  await forgetPush();
  await staffFetch('/push/subscription', { method: 'DELETE' }).catch(() => {}); // it finds out
  set({ busy: false });
}
