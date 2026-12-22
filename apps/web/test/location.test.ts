import { describe, expect, it, vi } from 'vitest';
import { getPosition } from '../src/lib/location';

/** The phone answers with a position that may be off by `accuracy` meters. */
function phoneSays(accuracy: number) {
  vi.stubGlobal('navigator', {
    geolocation: {
      getCurrentPosition: (found: (position: unknown) => void) =>
        found({ coords: { latitude: 14.6, longitude: 121, accuracy } }),
    },
  });
}

describe('the phone’s location', () => {
  it('is used when it is close enough to help a responder', async () => {
    phoneSays(24.6);
    expect(await getPosition()).toEqual({ lat: 14.6, lng: 121, accuracyM: 25 });
    phoneSays(5000);
    expect(await getPosition()).toMatchObject({ accuracyM: 5000 });
  });

  it('is not used when it is only a guess from the internet address', async () => {
    phoneSays(5001);
    await expect(getPosition()).rejects.toThrow();
    phoneSays(150_000);
    await expect(getPosition()).rejects.toThrow();
  });
});
