import { useTranslation } from 'react-i18next';
import {
  Baby,
  BedDouble,
  Droplets,
  Package,
  Pill,
  SprayCan,
  Wheat,
  type LucideIcon,
} from 'lucide-react';
import {
  SUPPLY_ITEMS,
  type FacilitySupply,
  type SupplyItem,
  type SupplyLevel,
} from '@barangay/shared';

export const SUPPLY_ICONS: Record<SupplyItem, LucideIcon> = {
  water: Droplets,
  food_packs: Package,
  rice: Wheat,
  hygiene_kits: SprayCan,
  medicine: Pill,
  blankets: BedDouble,
  baby_supplies: Baby,
};

const FILLED: Record<SupplyLevel, number> = { plenty: 3, low: 1, out: 0 };

/** Three short bars, filled by level: "how much" without a count. */
function LevelMeter({ level }: { level: SupplyLevel }) {
  const filled = FILLED[level];
  return (
    <svg aria-hidden="true" viewBox="0 0 20 12" className="h-3 w-5 shrink-0">
      {[0, 1, 2].map((i) => (
        <rect
          key={i}
          x={i * 7}
          y={0}
          width="5"
          height="12"
          rx="1"
          className={i < filled ? 'fill-safe' : 'fill-rule'}
        />
      ))}
    </svg>
  );
}

/** What the bars mean, once above a list (the levels are also read out on each item). */
export function SupplyLegend() {
  const { t } = useTranslation();
  return (
    <p
      aria-hidden="true"
      className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-ink-2"
    >
      <span>{t('supplies.label')}:</span>
      <span className="flex items-center gap-1.5">
        <LevelMeter level="plenty" />
        {t('supplies.level.plenty')}
      </span>
      <span className="flex items-center gap-1.5">
        <LevelMeter level="low" />
        {t('supplies.level.low')}
      </span>
      <span className="flex items-center gap-1.5">
        <span className="rounded-full bg-signal px-2 text-xs leading-5 font-semibold text-ink">
          {t('supplies.level.out')}
        </span>
      </span>
    </p>
  );
}

/**
 * A center's or relief point's supplies, in the order of SUPPLY_ITEMS. "Out" takes the yellow
 * flag (as Full does for a center); the level is also said in words.
 */
export function SupplyList({ supplies }: { supplies: FacilitySupply[] | undefined }) {
  const { t } = useTranslation();
  const list = [...(supplies ?? [])].sort(
    (a, b) => SUPPLY_ITEMS.indexOf(a.item) - SUPPLY_ITEMS.indexOf(b.item),
  );
  if (list.length === 0) return null;
  return (
    <ul aria-label={t('supplies.label')} className="flex flex-wrap gap-1.5">
      {list.map(({ item, level }) => {
        const Icon = SUPPLY_ICONS[item];
        return (
          <li
            key={item}
            className={`flex min-h-8 items-center gap-1.5 rounded-full bg-wash px-3 text-sm ${
              level === 'out' ? 'text-ink-2' : ''
            }`}
          >
            <Icon aria-hidden="true" className="size-4 shrink-0" />
            <span className="font-semibold">{t(`supplies.item.${item}`)}</span>
            {level === 'out' ? (
              <span className="-mr-1.5 rounded-full bg-signal px-2 text-xs leading-5 font-semibold text-ink">
                {t('supplies.level.out')}
              </span>
            ) : (
              <>
                <LevelMeter level={level} />
                <span className="sr-only">{t(`supplies.level.${level}`)}</span>
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
