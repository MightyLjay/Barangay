import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Phone, TriangleAlert } from 'lucide-react';
import { Alert } from './Alert';
import { BUTTON_MAIN } from './Field';

/**
 * The phone's storage is full or blocked, so nothing can be saved, and nothing that isn't saved is
 * ever sent. Says so and offers what still works: a call, and `more` (a text message).
 */
export function StorageProblem({ children, more }: { children?: ReactNode; more?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div role="alert">
      <Alert
        tone="warning"
        icon={TriangleAlert}
        actions={
          <>
            <a href="tel:911" aria-label={t('emergency.callAria')} className={BUTTON_MAIN}>
              <Phone aria-hidden="true" className="size-5" />
              911
            </a>
            {more}
          </>
        }
      >
        {children ?? t('common.noStorage')}
      </Alert>
    </div>
  );
}
