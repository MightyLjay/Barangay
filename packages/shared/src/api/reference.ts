import { z } from 'zod';
import {
  FACILITY_KINDS,
  FACILITY_STATUSES,
  INCIDENT_STATUSES,
  INCIDENT_TYPES,
  SUPPLY_ITEMS,
  SUPPLY_LEVELS,
  WIND_SIGNALS,
  type FacilityStatus,
} from '../constants';
import { PhoneSchema } from './common';
import { AlertSchema } from './broadcasts';

/**
 * "Reference data": the things residents need even with no signal — barangays, evacuation
 * centers, relief points, hotlines and the active incident. Residents download it all in one
 * small cacheable response (`GET /bootstrap`) and keep it on the phone.
 */

const LatSchema = z.number().min(-90).max(90);
const LngSchema = z.number().min(-180).max(180);
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

// ── Organization ─────────────────────────────────────────────────────────────────────────────
export const OrganizationSchema = z.object({
  slug: z.string(),
  name: z.string(),
  /** The number residents text for the SMS fallback (E.164), when the LGU has set one up. */
  smsNumber: z.string().nullable(),
  /** How to reach the LGU's Data Protection Officer (office, email or phone), shown in the notice. */
  privacyContact: z.string().nullable(),
});
export type Organization = z.infer<typeof OrganizationSchema>;

export const UpdateOrganizationRequestSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  smsNumber: PhoneSchema.nullable().optional(),
  privacyContact: optionalText(200),
});
export type UpdateOrganizationRequest = z.input<typeof UpdateOrganizationRequestSchema>;

// ── Barangays ────────────────────────────────────────────────────────────────────────────────
export const BarangaySchema = z.object({
  id: z.number().int(),
  name: z.string(),
  psgcCode: z.string().nullable(),
  centerLat: z.number().nullable(),
  centerLng: z.number().nullable(),
  archived: z.boolean(),
});
export type Barangay = z.infer<typeof BarangaySchema>;

export const CreateBarangayRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  psgcCode: z
    .string()
    .trim()
    .regex(/^\d{9,10}$/, 'PSGC codes are 9 or 10 digits')
    .nullable()
    .optional(),
  centerLat: LatSchema.nullable().optional(),
  centerLng: LngSchema.nullable().optional(),
});
export type CreateBarangayRequest = z.input<typeof CreateBarangayRequestSchema>;

export const UpdateBarangayRequestSchema = CreateBarangayRequestSchema.partial().extend({
  archived: z.boolean().optional(),
});
export type UpdateBarangayRequest = z.input<typeof UpdateBarangayRequestSchema>;

// ── Facilities (evacuation centers + relief points) ──────────────────────────────────────────

/** One relief supply and how much is left: a level, not a count, so it is quick to keep current. */
export const FacilitySupplySchema = z.object({
  item: z.enum(SUPPLY_ITEMS),
  level: z.enum(SUPPLY_LEVELS),
});
export type FacilitySupply = z.infer<typeof FacilitySupplySchema>;

/** At most one entry per item. */
export const FacilitySuppliesSchema = z
  .array(FacilitySupplySchema)
  .max(SUPPLY_ITEMS.length)
  .refine((list) => new Set(list.map((s) => s.item)).size === list.length, {
    message: 'Each supply may appear once',
  });

export const FacilitySchema = z.object({
  id: z.number().int(),
  barangayId: z.number().int(),
  kind: z.enum(FACILITY_KINDS),
  name: z.string(),
  landmark: z.string().nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  capacity: z.number().int().nullable(),
  headcount: z.number().int().nullable(),
  status: z.enum(FACILITY_STATUSES),
  scheduleText: z.string().nullable(),
  availableItemsText: z.string().nullable(),
  // Older saved copies on phones have no supplies yet: read them as none.
  supplies: z.array(FacilitySupplySchema).default([]),
  contactPhone: z.string().nullable(),
  version: z.number().int(),
  archived: z.boolean(),
  updatedAt: z.iso.datetime(),
});
export type Facility = z.infer<typeof FacilitySchema>;

/** Most people a center's capacity or headcount can say; more is a typing mistake. */
export const FACILITY_MAX_PEOPLE = 100_000;

const facilityFields = {
  barangayId: z.number().int().positive(),
  kind: z.enum(FACILITY_KINDS),
  name: z.string().trim().min(1).max(160),
  landmark: optionalText(200),
  lat: LatSchema.nullable().optional(),
  lng: LngSchema.nullable().optional(),
  capacity: z.number().int().min(0).max(FACILITY_MAX_PEOPLE).nullable().optional(),
  headcount: z.number().int().min(0).max(FACILITY_MAX_PEOPLE).nullable().optional(),
  status: z.enum(FACILITY_STATUSES).optional(),
  scheduleText: optionalText(200),
  availableItemsText: optionalText(300),
  supplies: FacilitySuppliesSchema.optional(),
  contactPhone: PhoneSchema.nullable().optional(),
};

export const CreateFacilityRequestSchema = z.object(facilityFields);
export type CreateFacilityRequest = z.input<typeof CreateFacilityRequestSchema>;

/**
 * Every edit carries the `version` it started from. If someone else saved in between,
 * the server answers 409 `version_conflict` with the current facility, and nothing is lost.
 */
export const UpdateFacilityRequestSchema = z
  .object(facilityFields)
  .partial()
  .extend({ version: z.number().int().positive(), archived: z.boolean().optional() });
export type UpdateFacilityRequest = z.input<typeof UpdateFacilityRequestSchema>;

/** Fields a responder may change on facilities in their barangays (admins may change all). */
export const RESPONDER_FACILITY_FIELDS = [
  'headcount',
  'status',
  'scheduleText',
  'availableItemsText',
  'supplies',
] as const;

/**
 * Registration desks add arrivals as they come: `{ delta: 12 }` or `{ delta: -3 }`.
 * Applied atomically on the server, so two desks counting at once never overwrite each other.
 */
export const HeadcountChangeRequestSchema = z.object({
  delta: z.number().int().min(-10_000).max(10_000),
});
export type HeadcountChangeRequest = z.infer<typeof HeadcountChangeRequestSchema>;

/**
 * What residents should see. A center reported "open" but at or over capacity is shown as full,
 * so nobody walks to a center that can't take them.
 */
export function effectiveFacilityStatus(
  facility: Pick<Facility, 'status' | 'capacity' | 'headcount'>,
): FacilityStatus {
  if (facility.status !== 'open') return facility.status;
  if (
    facility.capacity != null &&
    facility.headcount != null &&
    facility.capacity > 0 &&
    facility.headcount >= facility.capacity
  ) {
    return 'full';
  }
  return 'open';
}

// ── Hotlines ─────────────────────────────────────────────────────────────────────────────────
/** Hotlines include landlines and short codes (911, (02) 8911-1406), so not only mobiles. */
export const HotlineNumberSchema = z
  .string()
  .trim()
  .regex(/^[0-9+()\-\s]{3,24}$/, 'Use digits, spaces, +, - and brackets only')
  .regex(/(\d\D*){3}/, 'Use at least 3 digits');

export const HotlineSchema = z.object({
  id: z.number().int(),
  barangayId: z.number().int().nullable(),
  label: z.string(),
  number: z.string(),
  sortOrder: z.number().int(),
  archived: z.boolean(),
});
export type Hotline = z.infer<typeof HotlineSchema>;

export const CreateHotlineRequestSchema = z.object({
  label: z.string().trim().min(1).max(120),
  number: HotlineNumberSchema,
  barangayId: z.number().int().positive().nullable().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
});
export type CreateHotlineRequest = z.input<typeof CreateHotlineRequestSchema>;

export const UpdateHotlineRequestSchema = CreateHotlineRequestSchema.partial().extend({
  archived: z.boolean().optional(),
});
export type UpdateHotlineRequest = z.input<typeof UpdateHotlineRequestSchema>;

// ── Incidents ────────────────────────────────────────────────────────────────────────────────
/** PAGASA's wind signal for the area (1–5), or none. */
const WindSignalSchema = z
  .number()
  .int()
  .min(WIND_SIGNALS[0])
  .max(WIND_SIGNALS[WIND_SIGNALS.length - 1]!);

export const IncidentSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  type: z.enum(INCIDENT_TYPES),
  status: z.enum(INCIDENT_STATUSES),
  // Older copies saved on phones have no signal: read them as none.
  windSignal: WindSignalSchema.nullable().default(null),
  startedAt: z.iso.datetime(),
  closedAt: z.iso.datetime().nullable(),
});
export type Incident = z.infer<typeof IncidentSchema>;

export const CreateIncidentRequestSchema = z.object({
  name: z.string().trim().min(1).max(120),
  type: z.enum(INCIDENT_TYPES),
  windSignal: WindSignalSchema.nullable().optional(),
});
export type CreateIncidentRequest = z.infer<typeof CreateIncidentRequestSchema>;

export const UpdateIncidentRequestSchema = CreateIncidentRequestSchema.partial();
export type UpdateIncidentRequest = z.infer<typeof UpdateIncidentRequestSchema>;

// ── Bootstrap ────────────────────────────────────────────────────────────────────────────────
/**
 * `GET /bootstrap` — public, identical for every resident of an organization, so a CDN can
 * cache it (60 s) and absorb the spike when a whole city opens the app at once.
 * Archived rows are left out.
 */
export const BootstrapResponseSchema = z.object({
  org: OrganizationSchema,
  barangays: z.array(BarangaySchema),
  facilities: z.array(FacilitySchema),
  hotlines: z.array(HotlineSchema),
  incident: IncidentSchema.nullable(),
  /** Recent alerts from the LGU (last 72 h, newest first). Older servers don't send it. */
  alerts: z.array(AlertSchema).default([]),
  /** A public demo with fictional data that resets every day (DESIGN §10). */
  demo: z.boolean().default(false),
});
export type BootstrapResponse = z.infer<typeof BootstrapResponseSchema>;
