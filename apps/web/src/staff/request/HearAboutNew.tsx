import { useTranslation } from 'react-i18next';
import { Bell, Smartphone, type LucideIcon } from 'lucide-react';
import { turnOffPush, turnOnPush } from '../../lib/push';
import { canPlaySound, setSound } from '../../lib/sound';
import { usePush } from './push';
import { useSound } from './SoundButton';

/** How this person hears about a new request: a sound, and notifications with the app closed. */
export function HearAboutNew() {
  const { t, i18n } = useTranslation();
  const sound = useSound();
  const push = usePush();
  const isOn = push.state === 'on';
  const hints = [
    sound !== 'off' && t(sound === 'on' ? 'staff.soundOnHint' : 'staff.soundBlocked'),
    push.busy && !isOn
      ? t('staff.push.busy')
      : push.note
        ? t(`staff.push.${push.note}`)
        : push.state !== 'hidden' && !isOn && t('staff.push.hint'),
  ].filter(Boolean);
  return (
    <div className="flex flex-col">
      <div className="-ml-2 flex flex-wrap items-center sm:gap-x-3">
        {canPlaySound() && (
          <Switch
            icon={Bell}
            label={t('staff.sound')}
            isOn={sound !== 'off'}
            onPress={() => setSound(sound === 'off')}
          />
        )}
        {push.state !== 'hidden' && (
          <Switch
            icon={Smartphone}
            label={t('staff.push.label')}
            isOn={isOn}
            busy={push.busy}
            onPress={() => void (isOn ? turnOffPush() : turnOnPush(i18n.language))}
          />
        )}
      </div>
      <div role="status" className="flex flex-col gap-1 text-sm text-chart-2">
        {hints.map((hint) => (
          <p key={String(hint)}>{hint}</p>
        ))}
      </div>
    </div>
  );
}

function Switch({
  icon: Icon,
  label,
  isOn,
  busy = false,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  isOn: boolean;
  busy?: boolean;
  onPress: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={isOn}
      disabled={busy}
      onClick={onPress}
      className="flex min-h-11 items-center gap-2 rounded-md px-2 text-base font-semibold text-chart hover:bg-white disabled:opacity-60"
    >
      {/* Left out on a phone, so both switches fit on one line. */}
      <Icon aria-hidden="true" className="size-5 shrink-0 max-sm:hidden" />
      {label}
      <span
        aria-hidden="true"
        className={`flex h-6 w-10 shrink-0 items-center rounded-full border-2 border-chart px-0.5 transition-colors duration-150 ease-out ${
          isOn ? 'justify-end bg-chart' : 'bg-white'
        }`}
      >
        <span className={`size-4 rounded-full ${isOn ? 'bg-white' : 'bg-chart'}`} />
      </span>
    </button>
  );
}
