import { useId, useMemo, useRef, useState, type FormEvent } from 'react';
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
import { combinedDelivery, DeliveryStatus } from '../components/DeliveryStatus';
import { paintProps } from '../components/Court';
import { BUTTON_MAIN, BUTTON_OUTLINE, FieldError, LINK } from '../components/Field';
import { inputClass, labelClass, legendClass } from '../components/formStyles';
import { ResidentPage } from '../components/ResidentPage';
import { StorageProblem } from '../components/StorageProblem';
import { useProfile } from '../hooks/useProfile';
import { useNow, useReference } from '../hooks/useReference';
import { useConnectivity } from '../hooks/useConnectivity';
import { db, type LocalCheckIn } from '../lib/db';
import { markSafe, type SafePerson } from '../lib/resident';
import { formatDateTime, formatRelativeTime } from '../lib/format';

type Where = 'home' | 'center';
type Problem = 'people' | 'center' | 'notSaved';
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
  const { loaded, profile, noStorage } = useProfile();
  const { meta, facilities, barangays } = useReference();
  const online = useConnectivity();
  const latest = useLatestGroup();
  const ids = useId();
  const centerList = useRef<HTMLSelectElement>(null);
  useNow();

  const [where, setWhere] = useState<Where>('home');
  const [facilityId, setFacilityId] = useState<number | ''>('');
  const [unticked, setUnticked] = useState<Set<string>>(new Set());
  const [problem, setProblem] = useState<Problem | null>(null);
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

  // Before the phone's storage is read: the zone only, so Home's green half has a screen to grow into.
  if (!loaded) return <div {...paintProps('safe', 'court-safe flex-1')} />;
  if (noStorage) {
    return (
      <ResidentPage title={t('home.imSafe')} paint="safe">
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
    if (selected.length === 0) return setProblem('people');
    // With no list on this phone there is nothing to choose: that must never block the update.
    if (where === 'center' && facilityId === '' && centers.length > 0) {
      setProblem('center');
      // It is further up than Send, often out of sight.
      centerList.current?.focus();
      return;
    }
    setProblem(null);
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
      setProblem('notSaved');
    } finally {
      setBusy(false);
    }
  }

  const facilityName = (id: number | null) => facilities.find((f) => f.id === id)?.name;
  const latestFirst = latest?.[0];
  const latestCenter = facilityName(latestFirst?.facilityId ?? null);
  const latestPlace =
    latestFirst?.status !== 'evacuated'
      ? t('safe.shareHome')
      : latestCenter
        ? t('safe.shareCenter', { center: latestCenter })
        : t('safe.atCenter');
  const latestDelivery = latest?.length ? combinedDelivery(latest.map((c) => c.delivery)) : null;

  const shareText = latestFirst
    ? t('safe.shareText', {
        names: latest!.map((c) => c.personName).join(', '),
        place: latestPlace,
        time: formatDateTime(latestFirst.createdAt, i18n.language),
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
    <ResidentPage title={t('home.imSafe')} intro={t('home.imSafeHint')} paint="safe" form>
      <div className="flex flex-col gap-8">
        {latestFirst && latestDelivery && (
          <section
            aria-labelledby="safe-last"
            className={`flex flex-col gap-4 rounded-md p-5 lg:p-6 ${justSent ? 'bg-safe-wash' : 'bg-wash'}`}
          >
            <h3 id="safe-last" className="text-heading">
              {justSent ? t('safe.doneTitle') : t('safe.lastHeading')}
            </h3>
            <div>
              <p className="text-lg font-bold break-words">
                {latest!.map((c) => c.personName).join(', ')}
              </p>
              <p className="text-base text-ink-2">
                {latestPlace} · {formatRelativeTime(latestFirst.createdAt, i18n.language)}
              </p>
            </div>
            <DeliveryStatus state={latestDelivery} label={t(`safe.${latestDelivery}`)} />
            <div className="flex flex-col gap-2 sm:flex-row">
              <button type="button" onClick={share} className={`${BUTTON_MAIN} flex-1`}>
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

        <form onSubmit={submit} className="flex flex-col gap-8">
          <fieldset className="flex flex-col gap-2">
            <legend className={legendClass}>{t('safe.whereHeading')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {(['home', 'center'] as const).map((option) => {
                const Icon = WHERE_ICONS[option];
                const chosen = where === option;
                return (
                  <label
                    key={option}
                    className={`flex min-h-20 cursor-pointer items-center gap-3.5 rounded-md border-2 px-4 py-3 text-base leading-snug font-semibold transition-colors duration-150 has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-ink ${
                      chosen
                        ? 'border-safe bg-safe text-white'
                        : 'border-ink/35 bg-white hover:border-ink/60'
                    }`}
                  >
                    <input
                      type="radio"
                      name="where"
                      checked={chosen}
                      onChange={() => {
                        setWhere(option);
                        setProblem(null);
                      }}
                      className="sr-only"
                    />
                    <Icon aria-hidden="true" className="size-9 shrink-0" strokeWidth={1.9} />
                    {t(option === 'home' ? 'safe.atHome' : 'safe.atCenter')}
                  </label>
                );
              })}
            </div>
            {where === 'center' && centers.length > 0 && (
              <div className="mt-2 flex flex-col gap-1.5">
                <label htmlFor={`${ids}-center`} className={labelClass}>
                  {t('safe.chooseCenter')}
                </label>
                <select
                  ref={centerList}
                  id={`${ids}-center`}
                  value={facilityId}
                  onChange={(e) => {
                    setFacilityId(e.target.value ? Number(e.target.value) : '');
                    setProblem(null);
                  }}
                  aria-invalid={problem === 'center'}
                  aria-describedby={problem === 'center' ? `${ids}-center-error` : undefined}
                  className={inputClass}
                >
                  <option value="">—</option>
                  {centers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {problem === 'center' && (
                  <FieldError id={`${ids}-center-error`}>{t('safe.centerRequired')}</FieldError>
                )}
              </div>
            )}
          </fieldset>

          <fieldset className="flex min-w-0 flex-col gap-2">
            <legend className={`${legendClass} float-left w-full`}>{t('safe.whoHeading')}</legend>
            <ul className="border-t border-rule">
              {people.map((person) => (
                <li key={person.key} className="border-b border-rule">
                  <label className="flex min-h-16 items-center gap-4 text-lg font-semibold">
                    <input
                      type="checkbox"
                      checked={!unticked.has(person.key)}
                      onChange={(e) => {
                        const next = new Set(unticked);
                        if (e.target.checked) next.delete(person.key);
                        else next.add(person.key);
                        setUnticked(next);
                        setProblem(null);
                      }}
                      className="size-7 shrink-0"
                    />
                    <span className="min-w-0 break-words">{person.label}</span>
                  </label>
                </li>
              ))}
            </ul>
            <Link to="/me" className={LINK}>
              <UserRoundPen aria-hidden="true" className="size-5" />
              {t('safe.editHousehold')}
            </Link>
          </fieldset>

          <div className="flex flex-col gap-3">
            {(problem === 'people' || problem === 'notSaved') && (
              <div role="alert">
                <FieldError>
                  {t(problem === 'people' ? 'safe.noneSelected' : 'common.notSaved')}
                </FieldError>
              </div>
            )}
            <button type="submit" disabled={busy} className={`${BUTTON_MAIN} min-h-17 text-xl`}>
              <ShieldCheck aria-hidden="true" className="size-7" />
              {justSent ? t('safe.another') : t('safe.send')}
            </button>
          </div>
        </form>
      </div>
    </ResidentPage>
  );
}
