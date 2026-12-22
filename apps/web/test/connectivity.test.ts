import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch, NetworkError } from '../src/lib/api';
import {
  checkConnectivity,
  isOnline,
  reportReachable,
  setNoSignal,
  subscribeConnectivity,
} from '../src/lib/connectivity';
import { noSignal, stubServer } from './server';

const HEALTHY = { body: { ok: true, serverTime: '2026-12-22T08:00:00.000Z', version: '1' } };

afterEach(() => {
  setNoSignal(false);
  reportReachable(true); // stops any re-check still waiting
});

describe('is the server there?', () => {
  it('believes the server, not the phone’s Wi-Fi icon', async () => {
    stubServer(noSignal);
    expect(navigator.onLine).toBe(true);
    expect(await checkConnectivity()).toBe(false);
    expect(isOnline()).toBe(false);
    // A Wi-Fi login page answers 200 too, but it isn't our server.
    stubServer(() => ({ body: { welcome: 'Please buy a coffee' } }));
    expect(await checkConnectivity()).toBe(false);
    stubServer(() => HEALTHY);
    expect(await checkConnectivity()).toBe(true);
  });

  it('asks again every 10 seconds at first, so it notices a server that has woken up', async () => {
    vi.useFakeTimers();
    const calls = stubServer(noSignal);
    await checkConnectivity();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(calls).toHaveLength(4); // the first, then at 10, 20 and 30 s
    stubServer(() => HEALTHY);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(isOnline()).toBe(true);
  });

  it('slows down when nobody answers for long, to save battery', async () => {
    vi.useFakeTimers();
    const calls = stubServer(noSignal);
    await checkConnectivity();
    await vi.advanceTimersByTimeAsync(20 * 60_000);
    const inTwentyMinutes = calls.length;
    expect(inTwentyMinutes).toBeLessThan(20);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(calls.length - inTwentyMinutes).toBe(5); // every 2 minutes from then on
  });

  it('tells the screens only when the answer changes', async () => {
    stubServer(() => HEALTHY);
    await checkConnectivity();
    const listener = vi.fn<() => void>();
    const stop = subscribeConnectivity(listener);
    reportReachable(true);
    expect(listener).not.toHaveBeenCalled();
    reportReachable(false);
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
  });
});

describe('the demo’s “No signal” switch', () => {
  it('stops every request on the phone, and checks again when the signal is back', async () => {
    const calls = stubServer(() => HEALTHY);
    setNoSignal(true);
    expect(isOnline()).toBe(false);
    await expect(apiFetch('/bootstrap')).rejects.toBeInstanceOf(NetworkError);
    expect(await checkConnectivity()).toBe(false);
    expect(calls).toHaveLength(0);
    setNoSignal(false);
    await vi.waitFor(() => expect(isOnline()).toBe(true));
  });
});

describe('answers and errors', () => {
  it('tells "no answer" (try later) from "the server said no" (don’t)', async () => {
    for (const status of [502, 503, 504]) {
      stubServer(() => ({ status }));
      await expect(apiFetch('/x')).rejects.toBeInstanceOf(NetworkError);
    }
    stubServer(() => ({ status: 422, body: { error: 'invalid', message: 'Check the form' } }));
    const refused = await apiFetch('/x').catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(ApiError);
    expect(refused).toMatchObject({ status: 422, code: 'invalid', message: 'Check the form' });
    expect(isOnline()).toBe(true); // it did answer
  });
});
