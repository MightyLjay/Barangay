import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ChevronRight, FileText } from 'lucide-react';
import { useProfile } from '../hooks/useProfile';
import { needsNewConsent } from '../lib/resident';

/**
 * Home-screen reminder when the privacy notice changed after this person agreed to it. It sits
 * below the first screen: it matters, but it must not compete with asking for help.
 */
export function PrivacyChanged() {
  const { t } = useTranslation();
  const { profile } = useProfile();
  if (!needsNewConsent(profile)) return null;
  return (
    <Link
      to="/privacy"
      className="flex min-h-18 items-center gap-3.5 bg-safe-wash px-5 py-4 -outline-offset-4 focus-visible:shadow-none sm:px-6 lg:px-14"
    >
      <FileText aria-hidden="true" className="size-7 shrink-0 text-safe" />
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-base font-bold">{t('privacy.changedTitle')}</span>
        <span className="text-base text-ink-2">{t('privacy.changedHint')}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-6 shrink-0" />
    </Link>
  );
}
