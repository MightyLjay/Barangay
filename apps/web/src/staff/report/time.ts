import { TIME_ZONE, intlLocale } from '../../lib/format';

/** "8 AM" */
export function reportHour(iso: string, language: string): string {
  return new Intl.DateTimeFormat(intlLocale(language), {
    hour: 'numeric',
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}

/** "Nov 1" */
export function reportDay(iso: string, language: string): string {
  return new Intl.DateTimeFormat(intlLocale(language), {
    day: 'numeric',
    month: 'short',
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}
