import { useTranslation } from 'react-i18next';
import { UI_LANGUAGES } from '@barangay/shared';
import { setLanguage } from '../i18n';

/**
 * EN | TL. It takes its color from the header, which is ink on white and white on paint. The
 * accessible name is the letters on the button, for who says them aloud to press it, and then the
 * full name of the language, in that language.
 */
export function LanguageSwitcher() {
  const { t, i18n } = useTranslation();
  return (
    <div
      role="group"
      aria-label={t('language.label')}
      className="flex shrink-0 rounded-full border-2 border-current"
    >
      {UI_LANGUAGES.map((lang) => {
        const active = i18n.resolvedLanguage === lang;
        return (
          <button
            key={lang}
            type="button"
            aria-pressed={active}
            aria-label={`${t(`language.${lang}Short`)}, ${t(`language.${lang}`)}`}
            lang={lang}
            onClick={() => setLanguage(lang)}
            // The pill is 36 px tall; the touch area around each half is 44.
            className="relative flex h-8 w-11 items-center justify-center rounded-full text-sm font-semibold after:absolute after:inset-x-0 after:-inset-y-1.5"
          >
            <span
              className={`flex size-full items-center justify-center rounded-full ${
                active
                  ? 'bg-ink text-white group-has-data-paint/frame:max-lg:bg-white group-has-data-paint/frame:max-lg:text-ink'
                  : ''
              }`}
            >
              {t(`language.${lang}Short`)}
            </span>
          </button>
        );
      })}
    </div>
  );
}
