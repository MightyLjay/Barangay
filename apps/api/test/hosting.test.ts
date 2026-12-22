import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseEnv } from '../src/env';
import { startTestApp, type TestApp } from './helpers';

/** Settings pasted into a host's dashboard: forgiving where a typo would silently break the app. */
describe('hosting settings', () => {
  it('trims allowed origins, including a trailing slash a browser never sends', () => {
    expect(
      parseEnv({ CORS_ORIGINS: ' https://demo.pages.dev/ ,https://lgu.example.gov.ph,' })
        .CORS_ORIGINS,
    ).toEqual(['https://demo.pages.dev', 'https://lgu.example.gov.ph']);
  });

  it('trusts one proxy unless told otherwise', () => {
    expect(parseEnv({}).TRUST_PROXY).toBe(1);
    expect(parseEnv({ TRUST_PROXY: '2' }).TRUST_PROXY).toBe(2);
    expect(() => parseEnv({ TRUST_PROXY: 'yes' })).toThrow();
  });

  it('counts sign-in tries per visitor behind three proxies, whatever the visitor claims', async () => {
    const t = await startTestApp({ TRUST_PROXY: '3' });
    /** The limiter's answer names who it counted, as a short hash of the address. */
    const countedAs = async (forwardedFor: string) => {
      const res = await fetch(`${t.base}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': forwardedFor },
        body: JSON.stringify({ email: 'nobody@example.test', password: 'wrong-password' }),
      });
      expect(res.status).toBe(401);
      return /pk=:([^:]+):/.exec(res.headers.get('ratelimit-policy') ?? '')?.[1];
    };
    try {
      // As Render sends it: visitor, Cloudflare, Render's internal proxy (both proxies vary).
      const visitor = await countedAs('198.51.100.7, 172.70.1.1, 10.24.196.205');
      expect(visitor).toBeTruthy();
      expect(await countedAs('198.51.100.7, 172.71.9.9, 10.30.252.94')).toBe(visitor);
      // A made-up address in front doesn't buy a password guesser more tries.
      expect(await countedAs('203.0.113.99, 198.51.100.7, 172.70.1.1, 10.24.196.205')).toBe(
        visitor,
      );
      // Another visitor has their own limit.
      expect(await countedAs('198.51.100.8, 172.70.1.1, 10.24.196.205')).not.toBe(visitor);
    } finally {
      await t.close();
    }
  });

  describe('a web app on another host', () => {
    let t: TestApp;
    beforeAll(async () => {
      t = await startTestApp({ CORS_ORIGINS: 'https://demo.pages.dev/' });
    });
    afterAll(async () => {
      await t.close();
    });

    it('may call the API with the device and staff headers', async () => {
      const res = await fetch(`${t.base}/help-requests`, {
        method: 'OPTIONS',
        headers: {
          origin: 'https://demo.pages.dev',
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type,x-device-token,authorization',
        },
      });
      expect(res.status).toBe(204);
      expect(res.headers.get('access-control-allow-origin')).toBe('https://demo.pages.dev');
      // Asked once, remembered: no extra round trip before every request on 2G.
      expect(res.headers.get('access-control-max-age')).toBe('7200');
    });

    it('and any other site may not', async () => {
      const res = await fetch(`${t.base}/bootstrap`, {
        headers: { origin: 'https://evil.example' },
      });
      expect(res.headers.get('access-control-allow-origin')).toBeNull();
    });
  });
});
