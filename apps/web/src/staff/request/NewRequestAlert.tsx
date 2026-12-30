import { useEffect } from 'react';
import { Link, useMatch } from 'react-router';
import { useTranslation } from 'react-i18next';
import { X } from 'lucide-react';
import { HELP_TYPE_ICONS } from '../../components/HelpFields';
import { useReference } from '../../hooks/useReference';
import { prepareSound } from '../../lib/sound';
import { useBarangayName, useStaffSession } from '../hooks';
import { useScreenName } from '../screenName';
import { SoundButton } from './SoundButton';
import { useNewRequests } from './newRequests';
import { usePushMessages } from './push';

const onBand =
  'flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-base font-semibold transition-colors duration-150';

/**
 * Tells the person on duty that a request arrived, whatever staff screen is open: a band at the
 * top, a count on the browser's tab, and the sound if it is on. Stays mounted between screens.
 */
export function NewRequestAlert() {
  const { t } = useTranslation();
  const { session } = useStaffSession();
  const { meta } = useReference();
  const signedIn = Boolean(session && !session.expired);
  const openId = useMatch('/staff/requests/:id')?.params.id;
  const { waiting, arrived, hide } = useNewRequests(signedIn, meta?.demo ?? false, openId);
  const first = arrived[0];
  const barangayName = useBarangayName(first ? [first.barangayId] : []);

  useEffect(prepareSound, []);
  usePushMessages(signedIn ? session?.token : undefined);

  // Signed out by the server: the list stands still, so a count would be a guess.
  const count = signedIn ? waiting.length : 0;
  const appName = t('app.name');
  const screen = useScreenName() || t('staff.area');
  // The report's title becomes the file name when it is saved as a PDF: no count in it.
  const counted = !useMatch('/staff/report') && count > 0;
  const title = `${counted ? `(${count}) ` : ''}${screen} · ${appName}`;
  useEffect(() => {
    document.title = title;
    return () => {
      document.title = appName;
    };
  }, [title, appName]);

  if (!first) return null;
  const Icon = HELP_TYPE_ICONS[first.type];
  return (
    <div className="sticky top-0 z-10 bg-signal text-ink lg:top-18 print:hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 sm:gap-x-4 sm:py-3 lg:px-8">
        <Icon aria-hidden="true" className="size-7 shrink-0" />
        <p role="alert" className="min-w-0 flex-1 text-base leading-snug font-bold sm:text-lg">
          {/* Not a plural form: Tagalog's "one" also covers 2, 3 and 5. */}
          {t(arrived.length === 1 ? 'staff.arrived' : 'staff.arrivedMany', {
            total: arrived.length,
            need: t(`help.type.${first.type}`),
            barangay: barangayName(first.barangayId),
          })}
        </p>
        <button
          type="button"
          onClick={hide}
          aria-label={t('staff.arrivedHide')}
          className={`${onBand} order-1 min-w-11 px-0 hover:bg-ink/10 sm:order-3`}
        >
          <X aria-hidden="true" className="size-6" />
        </button>
        <div className="order-2 flex w-full flex-wrap gap-2 sm:w-auto">
          <Link
            to={`/staff/requests/${first.id}`}
            className={`${onBand} flex-1 bg-ink whitespace-nowrap text-white hover:bg-ink-2 sm:flex-none`}
          >
            {t('staff.openOther', { ref: first.refCode })}
          </Link>
          {/* On a phone the band must not cover the screen: the list has this button too. */}
          <SoundButton
            className={`${onBand} border-2 border-ink whitespace-nowrap hover:bg-ink/10 max-sm:hidden`}
          />
        </div>
      </div>
    </div>
  );
}
