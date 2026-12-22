import { useTranslation } from 'react-i18next';
import { Phone } from 'lucide-react';
import type { Hotline } from '@barangay/shared';
import { TABLE_HEAD } from '../components/bulletin';
import { ResidentPage } from '../components/ResidentPage';
import { NotDownloaded, useFreshness } from '../components/DataFreshness';
import { useReference } from '../hooks/useReference';
import { telHref } from '../lib/format';

type Row = { id: number | string; label: string; number: string };

/** One group of numbers as a ruled table: who, then the number to tap, set large. */
function HotlineTable({
  id,
  title,
  rows,
  emergency,
}: {
  id: string;
  title: string;
  rows: Row[];
  emergency?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <h3 id={id} className="font-display text-2xl leading-none uppercase lg:text-3xl">
        {title}
      </h3>
      <table className="w-full border-collapse">
        <thead>
          <tr className={TABLE_HEAD}>
            <th scope="col" className="pr-4 pb-2 font-normal">
              {t('bulletin.colHotline')}
            </th>
            <th scope="col" className="pb-2 font-normal">
              {t('bulletin.colNumber')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((h) => (
            <tr key={h.id} className="border-b border-rule">
              <th scope="row" className="py-2 pr-4 text-left font-semibold">
                {h.label}
              </th>
              <td className="py-2 text-right sm:text-left">
                <a
                  href={telHref(h.number)}
                  aria-label={t('hotlines.callAria', { label: h.label, number: h.number })}
                  className={`inline-flex min-h-12 items-center gap-2.5 font-display text-2xl leading-none whitespace-nowrap tabular-nums underline-offset-4 hover:underline sm:text-[1.75rem] ${
                    emergency ? 'text-help' : 'text-chart'
                  }`}
                >
                  <span
                    className={`flex size-9 shrink-0 items-center justify-center rounded-full text-white ${
                      emergency ? 'bg-help' : 'bg-chart'
                    }`}
                  >
                    <Phone aria-hidden="true" className="size-[1.125rem]" strokeWidth={2.25} />
                  </span>
                  {h.number}
                </a>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/**
 * Emergency numbers. 911 is built in, so it shows even before the first download.
 * Then the LGU's own hotlines, then barangay-specific ones.
 */
export function Hotlines() {
  const { t } = useTranslation();
  const { loaded, meta, barangays, hotlines } = useReference();
  const { stamp, button } = useFreshness(meta);

  const sorted = [...hotlines]
    .filter((h) => h.number.replace(/\D/g, '') !== '911')
    .sort((a, b) => a.sortOrder - b.sortOrder || a.label.localeCompare(b.label));
  const local = sorted.filter((h) => h.barangayId === null);
  const byBarangay = new Map<number, Hotline[]>();
  for (const h of sorted) {
    if (h.barangayId === null) continue;
    byBarangay.set(h.barangayId, [...(byBarangay.get(h.barangayId) ?? []), h]);
  }

  return (
    <ResidentPage
      title={t('home.hotlines')}
      stamp={stamp}
      aside={button}
      intro={t('hotlines.intro')}
    >
      <div className="flex flex-col gap-8 lg:grid lg:grid-cols-2 lg:items-start lg:gap-x-12 lg:gap-y-10">
        <HotlineTable
          id="hotlines-national"
          title={t('hotlines.national')}
          rows={[{ id: 911, label: t('emergency.hotlineLabel'), number: '911' }]}
          emergency
        />

        {local.length > 0 ? (
          <HotlineTable id="hotlines-local" title={t('hotlines.local')} rows={local} />
        ) : (
          meta !== undefined && (
            <section aria-labelledby="hotlines-local" className="flex flex-col gap-3">
              <h3
                id="hotlines-local"
                className="font-display text-2xl leading-none uppercase lg:text-3xl"
              >
                {t('hotlines.local')}
              </h3>
              <p className="border-t-2 border-chart pt-3 text-base text-chart-2">
                {t('hotlines.noLocal', { org: meta.org.name })}
              </p>
            </section>
          )
        )}

        {barangays
          .filter((b) => byBarangay.has(b.id))
          .map((b) => (
            <HotlineTable
              key={b.id}
              id={`hotlines-${b.id}`}
              title={t('hotlines.barangay', { name: b.name })}
              rows={byBarangay.get(b.id)!}
            />
          ))}

        {loaded && meta === undefined && <NotDownloaded />}
      </div>
    </ResidentPage>
  );
}
