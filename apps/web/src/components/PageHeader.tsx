import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import { HOME_PATH } from '../lib/showcase';

/**
 * Back link + page title for narrow staff screens (sign-in). Resident screens open with
 * ResidentPage's sea band instead.
 */
export function PageHeader({
  title,
  backTo = HOME_PATH,
  children,
}: {
  title: string;
  backTo?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex flex-col gap-2">
      <Link
        to={backTo}
        className="flex min-h-11 items-center gap-2 self-start text-base font-semibold text-safe underline-offset-4 hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="size-5" />
        {t('common.back')}
      </Link>
      <h2 className="border-b-2 border-ink pb-3 font-bold text-[1.75rem] leading-none sm:text-3xl lg:text-[2.5rem]">
        {title}
      </h2>
      {children}
    </div>
  );
}
