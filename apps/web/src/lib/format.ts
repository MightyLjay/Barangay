import { serverNow } from './clock';

/**
 * Locale-aware formatting. Browsers know Filipino as "fil"; our UI code is "tl".
 */
export function intlLocale(language: string): string {
  return language === 'tl' ? 'fil-PH' : 'en-PH';
}

/**
 * What happens here happens in Philippine time, also for family abroad or a computer whose zone was
 * never set: "Evacuate before 6:00 PM" and the time beside it must mean the same clock.
 */
export const TIME_ZONE = 'Asia/Manila';

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
];

/**
 * "5 minutes ago" / "5 minuto ang nakalipas". Under a minute reads as "now". For a time that the
 * server stamped, `now` is serverNow().
 */
export function formatRelativeTime(
  timestamp: number | string,
  language: string,
  now = Date.now(),
): string {
  const time = typeof timestamp === 'string' ? Date.parse(timestamp) : timestamp;
  const diff = time - now;
  const rtf = new Intl.RelativeTimeFormat(intlLocale(language), { numeric: 'auto' });
  for (const [unit, ms] of UNITS) {
    if (Math.abs(diff) >= ms) return rtf.format(Math.round(diff / ms), unit);
  }
  return rtf.format(0, 'second');
}

/** How long since the server stamped `timestamp`: "28 min", "2 hr", "3 days". At least 1 minute. */
export function formatElapsed(timestamp: number | string, language: string): string {
  const time = typeof timestamp === 'string' ? Date.parse(timestamp) : timestamp;
  const elapsed = Math.max(0, serverNow() - time);
  const [unit, ms] = UNITS.find(([, size]) => elapsed >= size) ?? ['minute', 60_000];
  const value = Math.max(1, Math.floor(elapsed / ms));
  return new Intl.NumberFormat(intlLocale(language), {
    style: 'unit',
    unit,
    unitDisplay: unit === 'day' ? 'long' : 'short',
  }).format(value);
}

/** "850 m" under 1 km, otherwise "2.4 km". */
export function formatDistance(km: number): string {
  if (km < 1) return `${Math.max(10, Math.round((km * 1000) / 10) * 10)} m`;
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

/** tel: links must not contain spaces or brackets. */
export function telHref(number: string): string {
  return `tel:${number.replace(/[^\d+]/g, '')}`;
}

/** Opens turn-by-turn directions in Google Maps (the app on Android, the website elsewhere). */
export function directionsUrl(place: { lat: number | null; lng: number | null; name: string }) {
  if (place.lat != null && place.lng != null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${place.lat},${place.lng}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.name)}`;
}

/** "7 Dec 2026, 2:05 PM" in the reader's language. */
export function formatDateTime(timestamp: number | string, language: string): string {
  return new Intl.DateTimeFormat(intlLocale(language), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: TIME_ZONE,
  }).format(typeof timestamp === 'string' ? Date.parse(timestamp) : timestamp);
}

/** 1,284 — grouped digits in the reader's locale. */
export function formatCount(value: number, language: string): string {
  return new Intl.NumberFormat(intlLocale(language)).format(value);
}

/** +639171234567 → 0917 123 4567, the way people write their own number. Others unchanged. */
export function formatPhone(phone: string): string {
  const match = /^\+63([89]\d{2})(\d{3})(\d{4})$/.exec(phone);
  return match ? `0${match[1]} ${match[2]} ${match[3]}` : phone;
}

/** ₱12.50 — pesos in the reader's locale. */
export function formatPeso(value: number, language: string): string {
  return new Intl.NumberFormat(intlLocale(language), { style: 'currency', currency: 'PHP' }).format(
    value,
  );
}

/** "1:31 PM" — a clock time in the reader's language. */
export function formatClock(timestamp: number | string, language: string): string {
  return new Intl.DateTimeFormat(intlLocale(language), {
    timeStyle: 'short',
    timeZone: TIME_ZONE,
  }).format(typeof timestamp === 'string' ? Date.parse(timestamp) : timestamp);
}

/** "8 Dec" — the day, for times that are not today. */
export function formatDay(timestamp: number | string, language: string): string {
  return new Intl.DateTimeFormat(intlLocale(language), {
    day: 'numeric',
    month: 'short',
    timeZone: TIME_ZONE,
  }).format(typeof timestamp === 'string' ? Date.parse(timestamp) : timestamp);
}

/** "Thursday, December 31, 2026" — a day as a heading. */
export function formatLongDay(timestamp: number | string, language: string): string {
  return new Intl.DateTimeFormat(intlLocale(language), {
    dateStyle: 'full',
    timeZone: TIME_ZONE,
  }).format(typeof timestamp === 'string' ? Date.parse(timestamp) : timestamp);
}

/** True when both times fall on the same calendar day here. */
export function sameDay(a: number, b: number): boolean {
  const day = (time: number) => new Date(time).toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
  return day(a) === day(b);
}
