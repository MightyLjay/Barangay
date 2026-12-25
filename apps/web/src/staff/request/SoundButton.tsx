import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Bell } from 'lucide-react';
import { canPlaySound, setSound, soundState, subscribeSound } from '../../lib/sound';

export const useSound = () => useSyncExternalStore(subscribeSound, soundState);

/** In the band for a new request, while the sound is off. The list has a switch (HearAboutNew). */
export function SoundButton({ className }: { className: string }) {
  const { t } = useTranslation();
  if (useSound() !== 'off' || !canPlaySound()) return null;
  return (
    <button type="button" onClick={() => setSound(true)} className={className}>
      <Bell aria-hidden="true" className="size-5 shrink-0" />
      {t('staff.soundTurnOn')}
    </button>
  );
}
