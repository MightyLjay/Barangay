import { describe, expect, it, vi } from 'vitest';
import {
  directionsUrl,
  formatClock,
  formatDateTime,
  formatDay,
  formatDistance,
  formatElapsed,
  formatPhone,
  formatRelativeTime,
  sameDay,
  telHref,
} from '../src/lib/format';

describe('times', () => {
  const at = (text: string) => Date.parse(text);
  it('says how long ago in the reader’s language', () => {
    vi.useFakeTimers({ now: at('2026-12-22T08:00:00Z') });
    expect(formatRelativeTime('2026-12-22T07:55:00Z', 'en')).toBe('5 minutes ago');
    expect(formatRelativeTime('2026-12-22T07:59:40Z', 'en')).toBe('now');
    expect(formatRelativeTime('2026-12-22T05:00:00Z', 'tl')).toMatch(/3 .*oras/);
  });

  it('shows Philippine time, whatever zone the phone or computer is set to', () => {
    vi.stubEnv('TZ', 'America/New_York');
    const startOfDay = '2026-12-22T16:05:00Z'; // 12:05 AM on the 23rd in the Philippines
    expect(new Date(startOfDay).getDate()).toBe(22);
    expect(formatDateTime(startOfDay, 'en')).toBe('Dec 23, 2026, 12:05 AM');
    expect(formatClock(startOfDay, 'en')).toBe('12:05 AM');
    expect(formatDay(startOfDay, 'en')).toMatch(/23/);
    expect(sameDay(at(startOfDay), at('2026-12-22T15:55:00Z'))).toBe(false);
    expect(sameDay(at(startOfDay), at('2026-12-23T15:55:00Z'))).toBe(true);
    vi.unstubAllEnvs();
  });

  it('says how long a request has waited, never "0 min"', () => {
    vi.useFakeTimers({ now: at('2026-12-22T08:00:00Z') });
    expect(formatElapsed('2026-12-22T07:59:50Z', 'en')).toBe('1 min');
    expect(formatElapsed('2026-12-22T07:32:00Z', 'en')).toBe('28 min');
    expect(formatElapsed('2026-12-22T05:10:00Z', 'en')).toBe('2 hr');
    // A phone whose clock runs behind the server's must not show a negative wait.
    expect(formatElapsed('2026-12-22T08:05:00Z', 'en')).toBe('1 min');
  });
});

describe('phone numbers and places', () => {
  it('writes a Philippine number the way people do, and leaves others alone', () => {
    expect(formatPhone('+639171234567')).toBe('0917 123 4567');
    expect(formatPhone('+638951234567')).toBe('0895 123 4567');
    expect(formatPhone('911')).toBe('911');
    expect(formatPhone('+63281234567')).toBe('+63281234567');
  });

  it('makes links a phone can dial', () => {
    expect(telHref('(02) 8123-4567')).toBe('tel:0281234567');
    expect(telHref('+63 917 123 4567')).toBe('tel:+639171234567');
  });

  it('rounds distances to what someone walking needs', () => {
    expect(formatDistance(0.004)).toBe('10 m');
    expect(formatDistance(0.846)).toBe('850 m');
    expect(formatDistance(2.44)).toBe('2.4 km');
    expect(formatDistance(12.6)).toBe('13 km');
  });

  it('gives directions to the spot, or to the name when there is no spot', () => {
    expect(directionsUrl({ lat: 14.6766, lng: 121.0431, name: 'School' })).toContain(
      'destination=14.6766,121.0431',
    );
    expect(directionsUrl({ lat: null, lng: null, name: 'Covered Court & Hall' })).toContain(
      'query=Covered%20Court%20%26%20Hall',
    );
  });
});
