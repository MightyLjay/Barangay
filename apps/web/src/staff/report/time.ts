import { intlLocale } from '../../lib/format';

/** A printed report is a record of what happened here, so it doesn't follow the computer's zone. */
const timeZone = 'Asia/Manila';

/** "Nov 1, 2026, 8:00 AM" */
export function reportDateTime(iso: string, language: string): string {
  return new Intl.DateTimeFormat(intlLocale(language), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone,
  }).format(new Date(iso));
}

/** "8 AM", with the day when the periods are long. */
export function reportHour(iso: string, language: string, withDay: boolean): string {
  return new Intl.DateTimeFormat(intlLocale(language), {
    hour: 'numeric',
    ...(withDay ? { day: 'numeric', month: 'short' } : {}),
    timeZone,
  }).format(new Date(iso));
}
