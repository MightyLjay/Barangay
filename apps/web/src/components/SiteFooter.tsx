import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { useReference } from '../hooks/useReference';
import { formatPhone } from '../lib/format';

const linkClass =
  'flex min-h-11 items-center text-base text-white underline decoration-white/40 underline-offset-4 hover:decoration-white';

/**
 * Below every resident screen: who runs this service, the text-message fallback (the most useful
 * thing to know when mobile data is down), and the secondary pages.
 */
export function SiteFooter() {
  const { t } = useTranslation();
  const { meta } = useReference();
  const org = meta?.org.name ?? t('privacy.yourLgu');
  const smsNumber = meta?.org.smsNumber;

  return (
    <footer
      data-dark
      className="grid gap-8 bg-ink px-5 pt-8 pb-14 text-white sm:px-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,4fr)_minmax(0,3fr)] lg:gap-14 lg:px-8 lg:py-12"
    >
      <section className="flex flex-col gap-3" aria-label={org}>
        <div className="flex items-center gap-3">
          <img src="/logo.svg" alt="" className="size-11 shrink-0" />
          <p className="flex flex-col leading-tight">
            <span className="text-xl font-semibold">{org}</span>
            <span className="text-sm text-ink-soft">{t('app.name')}</span>
          </p>
        </div>
        <p className="max-w-prose text-base text-ink-soft">{t('footer.description')}</p>
      </section>

      <section>
        <h2 className="text-base font-semibold">{t('footer.smsHeading')}</h2>
        <p className="mt-1.5 max-w-prose text-base text-ink-soft">
          {smsNumber ? (
            <>
              {t('footer.sms')}{' '}
              <a
                href={`sms:${smsNumber}`}
                className="mt-1 inline-block text-2xl leading-tight font-semibold whitespace-nowrap text-white underline decoration-white/40 underline-offset-4 hover:decoration-white"
              >
                {formatPhone(smsNumber)}
              </a>
            </>
          ) : (
            t('footer.noSms')
          )}
        </p>
      </section>

      <nav aria-label={t('footer.linksHeading')}>
        <ul className="-mt-2.5 flex flex-col">
          <li>
            <Link to="/about" className={linkClass}>
              {t('nav.about')}
            </Link>
          </li>
          <li>
            <Link to="/privacy" className={linkClass}>
              {t('privacy.title')}
            </Link>
          </li>
          <li>
            <Link to="/staff" className={linkClass}>
              {t('footer.staff')}
            </Link>
          </li>
        </ul>
      </nav>
    </footer>
  );
}
