import { TIME_ZONE, intlLocale } from '../../lib/format';

/** "8 AM", with the day when the periods are long. */
export function reportHour(iso: string, language: string, withDay: boolean): string {
  return new Intl.DateTimeFormat(intlLocale(language), {
    hour: 'numeric',
    ...(withDay ? { day: 'numeric', month: 'short' } : {}),
    timeZone: TIME_ZONE,
  }).format(new Date(iso));
}
