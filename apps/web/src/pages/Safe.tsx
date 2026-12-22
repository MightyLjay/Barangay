import { useMemo, useState, type FormEvent } from 'react';
import { Link, Navigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  House,
  MessageSquareText,
  School,
  Share2,
  ShieldCheck,
  UserRoundPen,
  type LucideIcon,
} from 'lucide-react';
import { LABEL } from '../components/bulletin';
import { combinedDelivery, DeliveryStatus } from '../components/DeliveryStatus';
import {
  BUTTON_INK,
  BUTTON_OUTLINE,
  FieldError,
  LINK_SEA,
  useFieldStyles,
} from '../components/Field';
import { ResidentPage } from '../components/ResidentPage';
import { StorageProblem } from '../components/StorageProblem';
import { useProfile } from '../hooks/useProfile';
import { useNow, useReference } from '../hooks/useReference';
import { useConnectivity } from '../hooks/useConnectivity';
import { db, type LocalCheckIn } from '../lib/db';
import { markSafe, type SafePerson } from '../lib/resident';
import { formatRelativeTime, intlLocale } from '../lib/format';

type Where = 'home' | 'center';
const WHERE_ICONS: Record<Where, LucideIcon> = { home: House, center: School };

/** The latest "I'm Safe" sent from this phone (all people ticked in that one tap). */
function useLatestGroup(): LocalCheckIn[] | undefined {
  return useLiveQuery(async () => {
    const latest = await db.checkIns.orderBy('createdAt').last();
    if (!latest) return [];
    const group = await db.checkIns.where('groupId').equals(latest.groupId).toArray();
    // The person themself first, then household members.
    return group.sort(
      (a, b) =>
        Number(a.memberId !== null) - Number(b.memberId !== null) ||
        a.personName.localeCompare(b.personName),
    );
  });
}

/**
 * "I'm Safe": where you are, who is with you, one tap to send. Saved on the phone first; the
 * label says honestly whether it has reached the barangay yet. Then share it with family.
 */
export function Safe() {
  const { t, i18n } = useTranslation();
  const styles = useFieldStyles();
  const { loaded, profile, noStorage } = useProfile();
  const { meta, facilities, barangays } = useReference();
  const online = useConnectivity();
  const latest = useLatestGroup();
  useNow();

  const [where, setWhere] = useState<Where>('home');
  const [facilityId, setFacilityId] = useState<number | ''>('');
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [justSent, setJustSent] = useState(false);
  const [busy, setBusy] = useState(false);

  const centers = useMemo(
    () =>
      facilities
        .filter((f) => f.kind === 'evacuation_center')
        .sort(
          (a, b) =>
            Number(b.barangayId === profile?.barangayId) -
              Number(a.barangayId === profile?.barangayId) || a.name.localeCompare(b.name),
        ),
    [facilities, profile?.barangayId],
  );

  if (!loaded) return null;
  if (noStorage) {
    return (
      <ResidentPage title={t('home.imSafe')}>
        <StorageProblem />
      </ResidentPage>
    );
  }
  if (!profile) return <Navigate to="/setup?next=/safe" replace />;

  const people: (SafePerson & { key: string; label: string })[] = [
    {
      key: 'self',
      memberId: null,
      personName: profile.displayName,
      label: t('safe.you', { name: profile.displayName }),
    },
    ...profile.household.map((m) => ({
      key: m.id,
      memberId: m.id,
      personName: m.name,
      label: m.name,
    })),
  ];
  const selected = people.filter((p) => !unticked.has(p.key));

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (selected.length === 0) return setError(t('safe.noneSelected'));
    if (where === 'center' && facilityId === '') return setError(t('safe.centerRequired'));
    setError(null);
    setBusy(true);
    try {
      await markSafe({
        status: where === 'center' ? 'evacuated' : 'safe',
        facilityId: where === 'center' && facilityId !== '' ? facilityId : null,
        people: selected,
      });
      setJustSent(true);
      window.scrollTo({ top: 0 });
    } catch (error) {
      console.error('Check-in not saved', error);
      setError(t('common.notSaved'));
    } finally {
      setBusy(false);
    }
  }

  const facilityName = (id: number | null) => facilities.find((f) => f.id === id)?.name;
  const latestFirst = latest?.[0];
  const latestPlace = latestFirst
    ? latestFirst.status === 'evacuated'
      ? t('safe.shareCenter', { center: facilityName(latestFirst.facilityId) ?? '—' })
      : t('safe.shareHome')
    : '';
  const latestDelivery = latest?.length ? combinedDelivery(latest.map((c) => c.delivery)) : null;

  const shareText = latestFirst
    ? t('safe.shareText', {
        names: latest!.map((c) => c.personName).join(', '),
        place: latestPlace,
        time: new Intl.DateTimeFormat(intlLocale(i18n.language), {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(latestFirst.createdAt),
      })
    : '';

  async function share() {
    if (navigator.share) {
      try {
        await navigator.share({ text: shareText });
        return;
      } catch {
        // Cancelled, or the share sheet failed — fall through to SMS.
      }
    }
    window.location.href = `sms:?body=${encodeURIComponent(shareText)}`;
  }

  // DESIGN §6: SAFE [count] [name] [barangay] — LIGTAS for Tagalog.
  const smsNumber = meta?.org.smsNumber;
  const barangayName = barangays.find((b) => b.id === profile.barangayId)?.name ?? '';
  const smsBody = latest?.length
    ? `${i18n.language === 'tl' ? 'LIGTAS' : 'SAFE'} ${latest.length} ${profile.displayName} ${barangayName}`
    : '';

  return (
    <ResidentPage title={t('home.imSafe')} intro={t('home.imSafeHint')} form>
      <div className="flex flex-col gap-8">
        {latestFirst && latestDelivery && (
          <section
            aria-labelledby="safe-last"
            className={`flex flex-col gap-3 rounded-md border-2 bg-white p-4 lg:p-5 ${
              justSent ? 'border-chart' : 'border-rule'
            }`}
          >
            <h3 id="safe-last" className={`${LABEL} text-chart-2`}>
              {justSent ? t('safe.doneTitle') : t('safe.lastHeading')}
            </h3>
            <div>
              <p className="text-lg font-bold break-words">
                {latest!.map((c) => c.personName).join(', ')}
              </p>
              <p className="text-base text-chart-2">
                {latestPlace} · {formatRelativeTime(latestFirst.createdAt, i18n.language)}
              </p>
            </div>
            <DeliveryStatus state={latestDelivery} label={t(`safe.${latestDelivery}`)} />
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" onClick={share} className={`${BUTTON_INK} flex-1`}>
                <Share2 aria-hidden="true" className="size-5" />
                {t('safe.tellFamily')}
              </button>
              {smsNumber && latestDelivery === 'queued' && !online && (
                <a
                  href={`sms:${smsNumber}?body=${encodeURIComponent(smsBody)}`}
                  className={`${BUTTON_OUTLINE} flex-1`}
                >
                  <MessageSquareText aria-hidden="true" className="size-5" />
                  {t('safe.bySms')}
                </a>
              )}
            </div>
          </section>
        )}

        <form onSubmit={submit} className="flex flex-col gap-6">
          <fieldset className="flex flex-col gap-2">
            <legend className={styles.legend}>{t('safe.whereHeading')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(['home', 'center'] as const).map((option) => {
                const Icon = WHERE_ICONS[option];
                const chosen = where === option;
                return (
                  <label
                    key={option}
                    className={`flex min-h-16 cursor-pointer items-center gap-3 rounded-md border-2 bg-white px-3 py-2 text-base font-semibold transition-colors duration-150 ease-out has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-chart ${
                      chosen ? 'border-chart' : 'border-rule hover:border-chart-2'
                    }`}
                  >
                    <input
                      type="radio"
                      name="where"
                      checked={chosen}
                      onChange={() => setWhere(option)}
                      className="sr-only"
                    />
                    <span
                      className={`flex size-11 shrink-0 items-center justify-center rounded-md transition-colors duration-150 ease-out ${
                        chosen ? 'bg-chart text-white' : 'bg-paper text-chart'
                      }`}
                    >
                      <Icon aria-hidden="true" className="size-6" />
                    </span>
                    {t(option === 'home' ? 'safe.atHome' : 'safe.atCenter')}
                  </label>
                );
              })}
            </div>
            {where === 'center' && (
              <label className={`mt-2 flex flex-col gap-1 ${styles.label}`}>
                {t('safe.chooseCenter')}
                <select
                  value={facilityId}
                  onChange={(e) => setFacilityId(e.target.value ? Number(e.target.value) : '')}
                  className={`${styles.input} font-normal`}
                >
                  <option value="">—</option>
                  {centers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </fieldset>

          <fieldset className="flex min-w-0 flex-col gap-2 border-t border-rule pt-6">
            <legend className={`${styles.legend} float-left w-full`}>{t('safe.whoHeading')}</legend>
            <ul className="border-t-2 border-chart">
              {people.map((person) => (
                <li key={person.key} className="border-b border-rule">
                  <label className="flex min-h-14 items-center gap-3 text-base font-semibold">
                    <input
                      type="checkbox"
                      checked={!unticked.has(person.key)}
                      onChange={(e) =>
                        setUnticked((current) => {
                          const next = new Set(current);
                          if (e.target.checked) next.delete(person.key);
                          else next.add(person.key);
                          return next;
                        })
                      }
                      className="size-6 shrink-0"
                    />
                    <span className="min-w-0 break-words">{person.label}</span>
                  </label>
                </li>
              ))}
            </ul>
            <Link to="/me" className={LINK_SEA}>
              <UserRoundPen aria-hidden="true" className="size-5" />
              {t('safe.editHousehold')}
            </Link>
          </fieldset>

          <div className="flex flex-col gap-3 border-t-2 border-chart pt-6">
            {error && (
              <div role="alert">
                <FieldError>{error}</FieldError>
              </div>
            )}
            <button
              type="submit"
              disabled={busy}
              className={`${BUTTON_INK} min-h-16 gap-3 font-display text-2xl leading-none uppercase lg:min-h-18 lg:text-[1.75rem]`}
            >
              <ShieldCheck aria-hidden="true" className="size-7" />
              {justSent ? t('safe.another') : t('safe.send')}
            </button>
          </div>
        </form>
      </div>
    </ResidentPage>
  );
}
