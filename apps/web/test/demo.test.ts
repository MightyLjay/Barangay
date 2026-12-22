import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/lib/db';
import { signInDemo } from '../src/lib/staff';
import { refreshReference } from '../src/lib/sync';
import { showDemoCopy } from '../src/showcase/demoCopy';
import copy from '../src/showcase/demo-copy.json';
import { stubServer } from './server';

const HOUR = 3_600_000;
const saved = () => db.meta.get('reference');

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

describe('the demo’s own copy of its data, while the free server starts', () => {
  it('fills the screens at once, labelled as a copy, with today’s times', async () => {
    const now = Date.parse('2026-12-22T08:00:00.000Z');
    expect(await showDemoCopy(now)).toBe(true);
    expect(await saved()).toMatchObject({ copy: true, demo: true });
    expect(await db.facilities.count()).toBeGreaterThan(4);
    const started = Date.parse((await saved())!.incident!.startedAt);
    expect((now - started) / HOUR).toBeGreaterThan(1);
    expect((now - started) / HOUR).toBeLessThan(24);
  });

  it('gives way to the server’s answer, even one that comes a second later', async () => {
    await showDemoCopy();
    stubServer(() => ({ body: { ...copy, org: { ...copy.org, name: 'From the server' } } }));
    expect(await refreshReference()).toBe('updated');
    expect(await saved()).toMatchObject({ org: { name: 'From the server' } });
    expect((await saved())!.copy).toBeUndefined();
  });

  it('never replaces what the server already sent', async () => {
    stubServer(() => ({ body: copy }));
    await refreshReference();
    expect(await showDemoCopy()).toBe(false);
    expect((await saved())!.copy).toBeUndefined();
  });
});

describe('one-click staff sign-in', () => {
  const SIGNED_IN = {
    token: 'demo-token',
    expiresAt: '2030-01-01T00:00:00.000Z',
    user: {
      id: '5f0c9d53-5a0e-4c39-9d8e-0f8e8f1f2a11',
      name: 'Demo Admin',
      email: 'admin@demo.invalid',
      role: 'admin',
      isActive: true,
      orgId: 1,
      barangayIds: [],
    },
  };

  it('keeps asking while the server wakes, then signs in', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    let answers = 0;
    stubServer(() => (++answers < 4 ? { status: 502 } : { body: SIGNED_IN }));
    const result = signInDemo('admin');
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toBe(true);
    expect(answers).toBeGreaterThanOrEqual(4);
    expect((await db.staffSession.get('me'))!.token).toBe('demo-token');
  });

  it('stops when they leave the page, and gives up after a minute and a half', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const calls = stubServer(() => ({ status: 502 }));
    let here = true;
    const left = signInDemo('admin', () => here);
    await vi.advanceTimersByTimeAsync(4_000);
    here = false;
    await vi.advanceTimersByTimeAsync(4_000);
    expect(await left).toBe(false);

    const gaveUp = signInDemo('admin').catch((error: unknown) => error);
    await vi.advanceTimersByTimeAsync(95_000);
    expect(await gaveUp).toBeInstanceOf(Error);
    const asks = () => calls.filter((call) => call.path === '/auth/demo').length;
    const asked = asks();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(asks()).toBe(asked);
  });
});
