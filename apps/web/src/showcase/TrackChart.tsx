import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { effectiveFacilityStatus, type Facility } from '@barangay/shared';

/**
 * The portfolio page's chart: the fictional Demo Municipality on the green court, with one help
 * request's life drawn along the storm's track like a play. The land is a fixed drawing (viewBox
 * 1000 × 700, open court above and to the right); place names, evacuation centers and the five track
 * points are HTML laid over it, placed by the percentages in showcase.css, so their text stays
 * readable at every width. Each point is labelled with its time and the request's stage.
 */

export const STOPS = [1, 2, 3, 4, 5] as const;
export type Stop = (typeof STOPS)[number];

// Drawn once, from hand-placed points smoothed into curves.
const COAST =
  'M134 52C140 49 152 51 159 50C166 49 173 45 180 45C187 44 200 48 206 48C212 48 214 45 219 45C223 46 230 48 235 50C239 51 247 56 251 56C255 55 258 46 262 44C266 42 273 45 277 43C282 42 285 33 289 33C294 32 301 39 306 41C311 42 317 44 321 44C326 45 332 45 337 44C341 43 346 36 350 35C355 34 360 39 364 39C369 39 374 35 378 33C382 32 388 32 393 31C397 30 403 29 407 30C412 31 416 35 421 37C425 39 431 42 436 43C442 44 450 39 455 41C460 43 463 55 467 56C472 56 480 46 485 45C489 44 492 49 495 49C499 50 504 48 508 49C512 50 517 55 522 57C526 59 532 62 537 63C543 64 552 63 557 65C561 67 564 75 569 77C574 79 585 78 592 78C599 79 610 79 615 82C619 85 620 93 621 98C622 104 622 112 621 119C620 125 616 136 615 143C614 149 615 155 615 160C616 164 617 170 619 174C622 178 629 181 630 185C631 189 627 196 626 200C625 204 623 210 623 214C623 218 623 223 624 227C625 230 628 235 629 239C631 243 631 248 634 251C636 255 645 258 646 262C647 266 644 271 642 276C640 280 635 285 633 289C632 293 632 299 631 302C630 306 629 311 629 314C628 318 629 322 630 326C631 329 632 334 634 337C635 340 636 344 640 348C643 352 656 357 658 361C660 364 656 367 655 371C655 374 653 380 653 385C652 389 653 395 650 399C648 402 639 406 637 410C635 414 639 421 638 425C637 429 631 432 631 436C631 441 636 449 636 453C635 458 632 463 630 466C627 470 622 474 621 478C619 482 620 489 617 492C613 496 604 496 600 499C596 502 595 509 592 513C590 516 584 519 580 523C577 526 572 530 569 533C565 536 559 539 556 543C553 546 551 554 547 557C544 560 538 561 533 562C528 562 520 560 515 561C511 562 507 566 502 567C497 568 488 565 484 568C480 570 477 579 473 582C469 585 462 587 458 589C453 591 449 596 444 598C440 599 434 600 429 600C424 600 418 599 413 598C408 597 402 596 398 595C393 594 387 596 382 593C377 590 370 579 366 577C362 575 357 581 353 580C349 579 345 575 341 573C337 572 333 572 329 573C325 574 319 579 314 583C309 588 300 600 295 603C290 606 285 604 280 604C276 604 269 603 265 602C260 601 254 599 249 599C244 598 235 601 231 599C227 597 226 588 222 586C219 583 211 585 207 584C202 584 197 582 193 580C188 579 182 579 178 577C173 575 169 571 165 569C161 567 155 566 152 563C149 559 148 551 145 547C142 543 136 540 132 537C128 534 125 529 121 526C117 524 109 523 105 522C101 520 95 517 93 513C91 510 92 503 90 499C88 495 85 490 82 487C80 483 76 478 74 475C72 471 69 466 67 462C64 458 60 454 57 450C55 446 51 441 50 436C48 432 48 426 47 421C47 417 47 411 46 406C45 402 41 397 40 393C40 388 40 382 42 377C43 373 46 367 48 363C50 359 50 353 53 349C56 345 66 339 67 335C69 331 65 326 63 322C60 318 52 313 48 309C45 305 37 300 36 295C35 291 41 286 40 282C38 277 29 270 27 266C25 261 28 255 27 251C27 247 24 241 23 237C22 233 20 228 20 224C20 221 20 216 21 212C22 209 24 203 26 199C28 195 34 191 35 186C36 182 32 174 34 170C36 166 45 164 49 161C52 157 54 152 57 148C59 144 60 139 63 135C66 131 72 128 75 124C78 121 81 115 85 112C89 109 95 106 99 103C104 99 110 94 113 89C117 84 120 77 123 71C126 65 129 55 134 52Z';
const ISLETS = [
  'M700 575C703 570 714 563 722 562C730 561 741 566 746 570C751 574 755 583 752 588C749 593 738 599 730 600C722 601 711 599 706 595C701 591 697 580 700 575Z',
  'M780 592C780 589 789 586 793 586C797 586 805 592 805 595C805 598 797 604 793 604C789 604 780 595 780 592Z',
  'M46 604C47 599 59 593 66 592C73 591 85 596 88 600C91 604 88 613 84 617C80 621 68 624 62 622C56 620 45 609 46 604Z',
];
// Barangay boundaries, from the town center out past the coast (clipped to the land).
const BOUNDARIES = [
  'M361 291C363 282 373 253 371 235C370 216 353 199 352 178C352 158 368 131 368 113C368 94 354 86 352 66C350 45 357 3 357 -9',
  'M361 291C373 287 408 277 431 270C454 264 478 259 501 253C524 247 542 240 571 235C600 230 658 225 676 223',
  'M361 291C367 303 383 341 396 366C409 391 430 416 441 441C453 466 459 482 466 516C473 551 482 626 485 648',
  'M361 291C352 303 326 341 309 366C291 391 269 416 256 441C243 466 236 479 230 516C223 554 220 641 218 666',
  'M361 291C349 293 317 307 291 306C265 304 233 282 204 282C174 281 154 304 116 302C78 300 -0 274 -24 268',
];
const RIVER =
  'M462 468C468 466 484 457 495 458C506 459 518 472 530 472C542 472 556 458 568 457C580 456 580 464 600 465C620 466 675 461 690 460';
// Enters from the east (beyond the chart's edge), then the five points, oldest first.
const TRACK = 'M1090 650 L760 590 L596 506 L500 400 L330 275 L150 160';

const BARANGAYS = [
  { name: 'San Isidro', spot: 'sc-at-lbl-san-isidro' },
  { name: 'Bagong Silang', spot: 'sc-at-lbl-bagong-silang' },
  { name: 'Mabini', spot: 'sc-at-lbl-mabini' },
  { name: 'Poblacion', spot: 'sc-at-lbl-poblacion' },
  { name: 'Santa Cruz', spot: 'sc-at-lbl-santa-cruz' },
];

/** Where each of the demo's evacuation centers sits on the drawing (by its name in the demo). */
const CENTER_SPOTS: Record<string, string> = {
  'San Isidro Covered Court': 'sc-at-ctr-san-isidro',
  'Bagong Silang Barangay Hall': 'sc-at-ctr-bagong-silang',
  'Poblacion Elementary School': 'sc-at-ctr-poblacion',
  'Santa Cruz National High School': 'sc-at-ctr-santa-cruz',
};

export const stopTabId = (stop: Stop) => `sc-stop-${stop}`;
export const INSET_ID = 'sc-inset';

export function TrackChart({
  selected,
  onSelect,
  centers,
}: {
  selected: Stop;
  onSelect: (stop: Stop) => void;
  /** Evacuation centers live from the demo; empty until the first download. */
  centers: Facility[];
}) {
  const { t } = useTranslation('showcase');
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);

  // Tabs pattern: arrow keys move along the track (and show that moment), Home/End jump to the ends.
  function onKeyDown(event: KeyboardEvent<HTMLButtonElement>, stop: Stop) {
    const last = STOPS.length;
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowDown'
        ? (stop % last) + 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp'
          ? ((stop + last - 2) % last) + 1
          : event.key === 'Home'
            ? 1
            : event.key === 'End'
              ? last
              : null;
    if (next === null) return;
    event.preventDefault();
    onSelect(next as Stop);
    tabs.current[next - 1]?.focus();
  }

  // Pointing at a point with a mouse shows it at once; touch and pen select with a tap.
  function onPointerEnter(event: PointerEvent<HTMLButtonElement>, stop: Stop) {
    if (event.pointerType === 'mouse') onSelect(stop);
  }

  const placed = centers.filter((center) => CENTER_SPOTS[center.name]);

  return (
    <div className="sc-chart">
      <svg
        className="sc-chart-svg"
        viewBox="0 -60 1000 700"
        role="img"
        aria-label={t('chartLabel')}
      >
        <defs>
          <clipPath id="sc-land-clip">
            <path d={COAST} />
          </clipPath>
          <symbol id="sc-cyclone" viewBox="-16 -16 32 32">
            <circle r="4.5" />
            <path d="M0 -4.5C-1 -10 2 -14 10 -14.5M0 4.5C1 10 -2 14 -10 14.5" />
          </symbol>
        </defs>
        <g className="sc-shoal">
          <path d={COAST} />
          {ISLETS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g className="sc-land">
          <path d={COAST} />
          {ISLETS.map((d) => (
            <path key={d} d={d} />
          ))}
        </g>
        <g clipPath="url(#sc-land-clip)">
          <path className="sc-river" d={RIVER} />
          {BOUNDARIES.map((d) => (
            <path key={d} className="sc-boundary" d={d} />
          ))}
        </g>
        {/* The bridge in Mabini the example request is beside. */}
        <path className="sc-bridge" d="M577 452V474M591 452V474" />
        <path className="sc-track-casing" d={TRACK} pathLength={1} />
        <path className="sc-track" d={TRACK} pathLength={1} />
        <use href="#sc-cyclone" className="sc-cyclone" x="955" y="609" width="40" height="40" />
      </svg>

      {BARANGAYS.map((barangay) => (
        <span key={barangay.name} className={`sc-place ${barangay.spot}`} aria-hidden="true">
          {barangay.name}
        </span>
      ))}

      {placed.map((center) => {
        const full = effectiveFacilityStatus(center) === 'full';
        return (
          <span
            key={center.id}
            className={`sc-center ${CENTER_SPOTS[center.name]} ${full ? 'sc-center-full' : ''}`}
            aria-hidden="true"
          >
            <span className="sc-center-mark" />
            {center.headcount != null && center.capacity != null && (
              <span className="sc-center-count">
                {t('chartOccupancy', {
                  people: center.headcount,
                  capacity: center.capacity,
                })}
                {full && <span className="sc-center-full-word"> {t('liveFull')}</span>}
              </span>
            )}
          </span>
        );
      })}

      {/* Phones: the chosen point's label, which has no room beside the point. */}
      <p className="sc-readout" aria-hidden="true">
        <span className="sc-readout-number">{selected}</span>
        <span>
          <span className="sc-stop-time">{t(`stop${selected}Time`)}</span>
          <span className="sc-stop-stage">{t(`stop${selected}`)}</span>
        </span>
      </p>

      <div role="tablist" aria-label={t('stopsLabel')} className="sc-stops">
        {STOPS.map((stop) => {
          const active = stop === selected;
          return (
            <button
              key={stop}
              ref={(element) => {
                tabs.current[stop - 1] = element;
              }}
              id={stopTabId(stop)}
              type="button"
              role="tab"
              aria-selected={active}
              aria-controls={INSET_ID}
              aria-label={`${stop}. ${t(`stop${stop}Time`)}, ${t(`stop${stop}`)}`}
              tabIndex={active ? 0 : -1}
              className={`sc-stop sc-at-p${stop}`}
              onClick={() => onSelect(stop)}
              onFocus={() => onSelect(stop)}
              onPointerEnter={(event) => onPointerEnter(event, stop)}
              onKeyDown={(event) => onKeyDown(event, stop)}
            >
              <span className="sc-stop-dot">{stop}</span>
              <span className="sc-stop-chip">
                <span className="sc-stop-time">{t(`stop${stop}Time`)}</span>
                <span className="sc-stop-stage">{t(`stop${stop}`)}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
