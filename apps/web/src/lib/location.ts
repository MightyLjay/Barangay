export type Position = { lat: number; lng: number; accuracyM: number };

/** Worse than this is a guess from the internet address: it would send responders the wrong way. */
const MAX_ACCURACY_M = 5000;

/**
 * One-shot location request. GPS works without mobile data, but a cold fix can take a while,
 * so we accept a reading up to 5 minutes old and give up after `timeoutMs`.
 * Only call this from a button press — never ask for location the moment a screen opens.
 */
export function getPosition(timeoutMs = 20_000): Promise<Position> {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('Location is not supported on this phone'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        if (coords.accuracy > MAX_ACCURACY_M) {
          reject(new Error('The location is too rough to use'));
          return;
        }
        resolve({
          lat: coords.latitude,
          lng: coords.longitude,
          accuracyM: Math.round(coords.accuracy),
        });
      },
      (error) => reject(new Error(error.message)),
      { enableHighAccuracy: true, timeout: timeoutMs, maximumAge: 5 * 60 * 1000 },
    );
  });
}
