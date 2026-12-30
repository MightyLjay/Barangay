import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { House } from 'lucide-react';
import { BUTTON_MAIN } from '../components/Field';
import { ResidentPage } from '../components/ResidentPage';
import { WaysOn } from '../components/WaysOn';
import { HOME_PATH } from '../lib/showcase';

/** A mistyped or outdated address: say so plainly and offer the ways on. */
export function NotFound() {
  const { t } = useTranslation();

  return (
    <ResidentPage title={t('notFound.title')} intro={t('notFound.body')} form>
      <div className="flex flex-col gap-6">
        <Link to={HOME_PATH} className={BUTTON_MAIN}>
          <House aria-hidden="true" className="size-6" />
          {t('notFound.home')}
        </Link>
        <WaysOn />
      </div>
    </ResidentPage>
  );
}
