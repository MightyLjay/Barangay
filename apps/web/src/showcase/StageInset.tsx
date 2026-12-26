import { useTranslation } from 'react-i18next';
import {
  CircleCheck,
  ClipboardList,
  CloudOff,
  MessageSquareText,
  Smartphone,
  Truck,
  UserCheck,
} from 'lucide-react';
import { INSET_ID, stopTabId, type Stop } from './TrackChart';

/**
 * What the selected moment looks like on the screen where it happens: the resident's phone (the
 * app, or its text messages) or the responders' board. Small copies of the real screens, with the
 * app's own wording; the request itself is an example.
 */
export function StageInset({ stop }: { stop: Stop }) {
  const { t } = useTranslation('showcase');
  const onBoard = stop === 3;
  const Where = onBoard ? ClipboardList : Smartphone;

  return (
    <div
      id={INSET_ID}
      role="tabpanel"
      aria-labelledby={stopTabId(stop)}
      className="sc-inset"
      aria-live="polite"
    >
      <p className="sc-inset-head">
        <span className="sc-inset-number">{stop}</span>
        <span className="sc-inset-time">{t(`stop${stop}Time`)}</span>
        <span className="sc-inset-stage">{t(`stop${stop}`)}</span>
      </p>
      <div className="sc-device">
        <p className="sc-device-bar">
          <Where aria-hidden="true" className="sc-icon" />
          {t(onBoard ? 'insetStaff' : 'insetPhone')}
          <span className="sc-tag">{t('example')}</span>
        </p>
        <Screen stop={stop} />
      </div>
      <p className="sc-inset-note">{t(`inset${stop}Note`)}</p>
    </div>
  );
}

function Screen({ stop }: { stop: Stop }) {
  const { t } = useTranslation('showcase');
  switch (stop) {
    case 1:
      return (
        <div className="sc-screen">
          <p className="sc-screen-title">{t('inset1Title')}</p>
          <p className="sc-screen-status sc-screen-status-waiting">
            <CloudOff aria-hidden="true" className="sc-icon" />
            {t('inset1Status')}
          </p>
          <span className="sc-screen-button">
            <MessageSquareText aria-hidden="true" className="sc-icon" />
            {t('inset1Action')}
          </span>
        </div>
      );
    case 2:
      return (
        <div className="sc-screen sc-screen-sms">
          <p className="sc-bubble sc-bubble-out">{t('inset2Out')}</p>
          <p className="sc-bubble sc-bubble-in">{t('inset2In')}</p>
        </div>
      );
    case 3:
      return (
        <div className="sc-screen">
          <p className="sc-screen-title">{t('inset3Title')}</p>
          <p className="sc-screen-body">{t('inset3Where')}</p>
          <p className="sc-screen-row">
            <span className="sc-badge">{t('inset3Status')}</span>
            <span className="sc-screen-assigned">
              <UserCheck aria-hidden="true" className="sc-icon" />
              {t('inset3Assigned')}
            </span>
          </p>
        </div>
      );
    case 4:
      return (
        <div className="sc-screen">
          <p className="sc-screen-title">{t('inset1Title')}</p>
          <p className="sc-screen-status sc-screen-status-moving">
            <Truck aria-hidden="true" className="sc-icon" />
            {t('inset4Status')}
          </p>
          <p className="sc-screen-body">{t('inset4Body')}</p>
        </div>
      );
    case 5:
      return (
        <div className="sc-screen">
          <p className="sc-screen-title">{t('inset1Title')}</p>
          <p className="sc-screen-status sc-screen-status-done">
            <CircleCheck aria-hidden="true" className="sc-icon" />
            {t('inset5Status')}
          </p>
          <p className="sc-screen-body">{t('inset5Body')}</p>
        </div>
      );
  }
}
