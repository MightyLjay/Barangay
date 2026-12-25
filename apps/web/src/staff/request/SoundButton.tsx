import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { Bell, BellOff } from 'lucide-react';
import { canPlaySound, setSound, soundState, subscribeSound } from '../../lib/sound';

export const useSound = () => useSyncExternalStore(subscribeSound, soundState);

/** Turns the sound for new requests on or off. The icon shows how it is now. */
export function SoundButton({ className }: { className: string }) {
  const { t } = useTranslation();
  const isOn = useSound() !== 'off';
  if (!canPlaySound()) return null;
  const Icon = isOn ? Bell : BellOff;
  return (
    <button type="button" onClick={() => setSound(!isOn)} className={className}>
      <Icon aria-hidden="true" className="size-5 shrink-0" />
      {isOn ? t('staff.soundTurnOff') : t('staff.soundTurnOn')}
    </button>
  );
}
