import {
  AuditLogEntrySchema,
  BarangaySchema,
  BroadcastListResponseSchema,
  BroadcastPreviewSchema,
  BroadcastSchema,
  DashboardSummarySchema,
  FacilitySchema,
  HotlineSchema,
  IncidentSchema,
  OrganizationSchema,
  SmsInboxResponseSchema,
  SmsLogResponseSchema,
  SmsMessageSchema,
  SmsSimulateResponseSchema,
  StaffUserSchema,
  type CreateBarangayRequest,
  type CreateFacilityRequest,
  type CreateHotlineRequest,
  type CreateIncidentRequest,
  type CreateUserRequest,
  type UpdateBarangayRequest,
  type UpdateFacilityRequest,
  type UpdateHotlineRequest,
  type UpdateIncidentRequest,
  type UpdateOrganizationRequest,
  type UpdateUserRequest,
  type SmsSimulateInput,
  type BroadcastInput,
  type SendBroadcastInput,
} from '@barangay/shared';
import { db } from './db';
import { staffFetch } from './staff';
import { refreshReference } from './sync';

/**
 * Dashboard and management calls. These are online-only on purpose: setting up centers, accounts
 * and incidents needs the server's current view, and is done from an office, not a dead zone.
 * Every answer is checked against the shared schema, so a mismatch fails loudly.
 */

type Schema<T> = { parse: (data: unknown) => T };

async function get<T>(path: string, schema: Schema<T>): Promise<T> {
  return schema.parse(await staffFetch<unknown>(path, { cache: 'no-store' }));
}

async function send<T>(
  method: 'POST' | 'PATCH',
  path: string,
  json: unknown,
  schema: Schema<T>,
): Promise<T> {
  return schema.parse(await staffFetch<unknown>(path, { method, json }));
}

/**
 * What this person changed since the form was opened, or null for nothing. Sending every field
 * would put back what another admin changed in the meantime.
 */
export function onlyChanges<T extends object>(
  after: T,
  before: { [K in keyof T]: unknown },
): Partial<T> | null {
  const changed = Object.entries(after).filter(
    ([key, value]) => JSON.stringify(value) !== JSON.stringify(before[key as keyof T]),
  );
  return changed.length > 0 ? (Object.fromEntries(changed) as Partial<T>) : null;
}

/** Reference data changed: update this phone's copy now instead of in 5 minutes. */
async function afterReferenceChange<T>(result: T): Promise<T> {
  void refreshReference({ force: true });
  return result;
}

export const fetchSummary = (incidentId?: number) =>
  get(`/dashboard/summary${incidentId ? `?incidentId=${incidentId}` : ''}`, DashboardSummarySchema);

// ── Incidents ───────────────────────────────────────────────────────────────────────────────
export const fetchIncidents = () => get('/incidents', IncidentSchema.array());
export const createIncident = (input: CreateIncidentRequest) =>
  send('POST', '/incidents', input, IncidentSchema).then(afterReferenceChange);
export const updateIncident = (id: number, input: UpdateIncidentRequest) =>
  send('PATCH', `/incidents/${id}`, input, IncidentSchema).then(afterReferenceChange);
export const closeIncident = (id: number) =>
  send('POST', `/incidents/${id}/close`, undefined, IncidentSchema).then(afterReferenceChange);

// ── Facilities ──────────────────────────────────────────────────────────────────────────────
export const fetchFacilities = () => get('/facilities', FacilitySchema.array());
export const createFacility = (input: CreateFacilityRequest) =>
  send('POST', '/facilities', input, FacilitySchema).then(afterReferenceChange);
export const updateFacility = (id: number, input: UpdateFacilityRequest) =>
  send('PATCH', `/facilities/${id}`, input, FacilitySchema).then(afterReferenceChange);
export const changeHeadcount = (id: number, delta: number) =>
  send('POST', `/facilities/${id}/headcount`, { delta }, FacilitySchema).then(afterReferenceChange);

// ── Barangays and hotlines ──────────────────────────────────────────────────────────────────
export const fetchBarangays = () => get('/barangays', BarangaySchema.array());
export const createBarangay = (input: CreateBarangayRequest) =>
  send('POST', '/barangays', input, BarangaySchema).then(afterReferenceChange);
export const updateBarangay = (id: number, input: UpdateBarangayRequest) =>
  send('PATCH', `/barangays/${id}`, input, BarangaySchema).then(afterReferenceChange);

export const fetchHotlines = () => get('/hotlines', HotlineSchema.array());
export const createHotline = (input: CreateHotlineRequest) =>
  send('POST', '/hotlines', input, HotlineSchema).then(afterReferenceChange);
export const updateHotline = (id: number, input: UpdateHotlineRequest) =>
  send('PATCH', `/hotlines/${id}`, input, HotlineSchema).then(afterReferenceChange);

// ── Organization, staff accounts, audit log ─────────────────────────────────────────────────
export const updateOrganization = (input: UpdateOrganizationRequest) =>
  send('PATCH', '/organization', input, OrganizationSchema).then(async (org) => {
    // The screens show the phone's copy: don't wait for the next download to have it right.
    await db.meta.update('reference', { org });
    return afterReferenceChange(org);
  });

export const fetchUsers = () => get('/users', StaffUserSchema.array());
export const createUser = (input: CreateUserRequest) =>
  send('POST', '/users', input, StaffUserSchema);
export const updateUser = (id: string, input: UpdateUserRequest) =>
  send('PATCH', `/users/${id}`, input, StaffUserSchema);

export const AUDIT_PAGE_SIZE = 50;
export const fetchAuditLog = (before?: number) =>
  get(
    `/audit-logs?limit=${AUDIT_PAGE_SIZE}${before ? `&before=${before}` : ''}`,
    AuditLogEntrySchema.array(),
  );

// ── Text messages ───────────────────────────────────────────────────────────────────────────
/** Texts no command could be read from (all staff). */
export const fetchSmsInbox = () => get('/sms/inbox', SmsInboxResponseSchema);
/** Done with a text; `helpRequestId` when someone made a request from it. */
export const markSmsHandled = (id: string, helpRequestId: string | null = null) =>
  send('POST', `/sms/${id}/handled`, { helpRequestId }, SmsMessageSchema);
/** Every text in and out, newest first (admins). */
export const fetchSmsLog = (options: { before?: string; phone?: string } = {}) => {
  const query = new URLSearchParams();
  if (options.before) query.set('before', options.before);
  if (options.phone) query.set('phone', options.phone);
  const qs = query.toString();
  return get(`/sms/messages${qs ? `?${qs}` : ''}`, SmsLogResponseSchema);
};
/** Development only: handle a typed text as if a phone had sent it. */
export const simulateSms = (input: SmsSimulateInput) =>
  send('POST', '/sms/simulate', input, SmsSimulateResponseSchema);

// ── Alerts ──────────────────────────────────────────────────────────────────────────────────
/** Recent alerts with how their texts went (all staff). */
export const fetchBroadcasts = () => get('/broadcasts', BroadcastListResponseSchema);
/** Who would get it, the exact text and the cost — nothing is sent. */
export const previewBroadcast = (input: BroadcastInput) =>
  send('POST', '/broadcasts/preview', input, BroadcastPreviewSchema);
export const sendBroadcast = (input: SendBroadcastInput) =>
  send('POST', '/broadcasts', input, BroadcastSchema).then(afterReferenceChange);
export const withdrawBroadcast = (id: number) =>
  send('POST', `/broadcasts/${id}/withdraw`, undefined, BroadcastSchema).then(afterReferenceChange);
