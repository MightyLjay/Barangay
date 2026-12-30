import { useTranslation } from 'react-i18next';
import { HELP_REQUEST_TYPES, type HelpRequestType } from '@barangay/shared';
import { paintProps } from '../../components/Court';
import { HELP_TYPE_ICONS } from '../../components/HelpFields';

/** "What do you need?": five rows that fill the screen. One tap answers and goes on. */
export function NeedList({
  chosen,
  onChoose,
}: {
  chosen: HelpRequestType | null;
  onChoose: (type: HelpRequestType) => void;
}) {
  const { t } = useTranslation();
  return (
    <ul
      {...paintProps(
        'help',
        'grid flex-1 auto-rows-fr grid-cols-1 lg:border-l-[6px] lg:border-white low:border-l-[5px] low:border-white',
      )}
    >
      {HELP_REQUEST_TYPES.map((type) => {
        const Icon = HELP_TYPE_ICONS[type];
        const other = type === 'other';
        const on = type === chosen;
        return (
          <li key={type} className="border-t-[3px] border-white/35 lg:first:border-t-0">
            <button
              type="button"
              aria-pressed={on}
              onClick={() => onChoose(type)}
              className={`flex size-full min-h-20 items-center gap-4.5 px-5 py-2.5 text-left max-tiny:gap-3 max-tiny:px-4 -outline-offset-4 transition-colors duration-150 focus-visible:shadow-none active:bg-white active:text-help sm:px-6 lg:gap-7 lg:px-12 ${
                on ? 'bg-white text-help' : 'hover:bg-help-dark'
              }`}
            >
              <Icon
                aria-hidden="true"
                className="size-10 shrink-0 max-tiny:size-8 lg:size-14"
                strokeWidth={1.9}
              />
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-2xl leading-tight font-semibold tracking-[-0.02em] max-tiny:text-xl lg:text-4xl">
                  {other ? t('help.typeElse') : t(`help.type.${type}`)}
                </span>{' '}
                <span className="text-sm leading-snug lg:text-lg">
                  {other ? t('help.typeElseHint') : t(`help.typeHint.${type}`)}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
