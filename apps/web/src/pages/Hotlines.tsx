import { useTranslation } from 'react-i18next';
import { MapPin, MessageCircleWarning, Phone, PhoneCall, Smartphone, Users } from 'lucide-react';
import type { Hotline } from '@barangay/shared';
import { ResidentPage } from '../components/ResidentPage';
import { NotDownloaded, useFreshness } from '../components/DataFreshness';
import { useReference } from '../hooks/useReference';
import { telHref } from '../lib/format';

/** One group of numbers. The whole row calls: name, then the number in large figures. */
function HotlineGroup({ id, title, rows }: { id: string; title: string; rows: Hotline[] }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <h3 id={id} className="text-heading">
        {title}
      </h3>
      <ul className="flex flex-col divide-y divide-rule">
        {rows.map((h) => (
          <li key={h.id}>
            <a
              href={telHref(h.number)}
              aria-label={t('hotlines.callAria', { label: h.label, number: h.number })}
              className="group flex min-h-20 items-center gap-4 rounded-md py-3 transition-colors duration-150 hover:bg-wash active:bg-wash lg:-mx-4 lg:px-4"
            >
              <span className="flex min-w-0 flex-1 flex-col gap-0.5 lg:flex-row lg:items-center lg:justify-between lg:gap-6">
                <span className="text-base leading-snug">{h.label}</span>
                <span className="text-2xl leading-tight font-bold tracking-[-0.02em] whitespace-nowrap">
                  {h.number}
                </span>
              </span>
              <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-safe text-white transition-colors duration-150 group-hover:bg-safe-dark">
                <Phone aria-hidden="true" className="size-6" strokeWidth={2.25} />
              </span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

const SAY = [
  { key: 'sayWhere', icon: MapPin },
  { key: 'sayWhat', icon: MessageCircleWarning },
  { key: 'sayHowMany', icon: Users },
  { key: 'sayNumber', icon: Smartphone },
] as const;

/** What the person who answers will ask, to have ready before calling. */
function WhatToSay() {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="hotlines-say" className="flex flex-col gap-2">
      <h3 id="hotlines-say" className="text-heading">
        {t('hotlines.sayHeading')}
      </h3>
      <ol className="flex flex-col divide-y divide-rule">
        {SAY.map(({ key, icon: Icon }) => (
          <li
            key={key}
            className="flex min-h-18 items-center gap-4 py-3 text-lg leading-snug max-tiny:gap-3 max-tiny:text-base"
          >
            <Icon aria-hidden="true" className="size-8 shrink-0 text-safe" />
            <span className="min-w-0">{t(`hotlines.${key}`)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/**
 * Emergency numbers. 911 is built in and fills the red zone, so it shows even before the first
 * download. Then the LGU's own hotlines, then barangay-specific ones.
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
      paint="help"
      stamp={stamp}
      aside={button}
      intro={t('hotlines.intro')}
      bandFirst
      band={
        <a
          href="tel:911"
          aria-label={t('emergency.callAria')}
          className="group flex items-center justify-between gap-4 rounded-md bg-white px-5 max-tiny:px-3 py-3 text-help xl:px-7 xl:py-6"
        >
          <span className="flex min-w-0 flex-col">
            <span className="text-[5.5rem] leading-[0.9] font-bold tracking-[-0.04em] max-[22.4rem]:text-[4.25rem] max-tiny:text-[3.25rem] xl:text-[7rem] 2xl:text-[8.5rem]">
              911
            </span>
            <span className="text-base leading-tight font-semibold">
              {t('emergency.hotlineLabel')}
            </span>
          </span>
          <span className="flex size-18 shrink-0 items-center justify-center rounded-full bg-help text-white transition-transform duration-300 ease-court group-hover:scale-105 max-[22.4rem]:size-14 max-tiny:size-11 xl:size-20 2xl:size-24">
            <PhoneCall aria-hidden="true" className="size-1/2" strokeWidth={2.25} />
          </span>
        </a>
      }
    >
      <div className="flex flex-col gap-10 2xl:grid 2xl:grid-cols-2 2xl:items-start 2xl:gap-x-16">
        {local.length > 0 ? (
          <HotlineGroup id="hotlines-local" title={t('hotlines.local')} rows={local} />
        ) : (
          meta !== undefined && (
            <section aria-labelledby="hotlines-local" className="flex flex-col gap-2">
              <h3 id="hotlines-local" className="text-heading">
                {t('hotlines.local')}
              </h3>
              <p className="max-w-prose text-base text-ink-2">
                {t('hotlines.noLocal', { org: meta.org.name })}
              </p>
            </section>
          )
        )}

        {barangays
          .filter((b) => byBarangay.has(b.id))
          .map((b) => (
            <HotlineGroup
              key={b.id}
              id={`hotlines-${b.id}`}
              title={t('hotlines.barangay', { name: b.name })}
              rows={byBarangay.get(b.id)!}
            />
          ))}

        {loaded && meta === undefined && <NotDownloaded />}
        <WhatToSay />
      </div>
    </ResidentPage>
  );
}
