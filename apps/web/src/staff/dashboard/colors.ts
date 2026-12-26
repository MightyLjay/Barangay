import type { FacilityStatus, HelpRequestStatus } from '@barangay/shared';

/**
 * Mark colors for help-request status (bars, map pins), the same as the status badges: yellow while
 * nobody has taken it, then green, stronger as help comes closer, then grey for closed ones. Red
 * stays reserved for asking for help and 911. The light ones are below 3:1 on white, so a label and
 * a count always sit beside the mark, and pins carry an ink ring: color is never the only way to
 * read it.
 */
export const STATUS_COLORS: Record<HelpRequestStatus, string> = {
  new: '#ffc731',
  acknowledged: '#8cc5ae',
  en_route: '#0a7552',
  resolved: '#93a59b',
  cancelled: '#d3ded8',
};

/** Evacuation centers, always squares: green while open, ink when full. */
export const FACILITY_COLORS: Record<FacilityStatus, string> = {
  open: '#0a7552',
  full: '#13211c',
  closed: '#d3ded8',
};
