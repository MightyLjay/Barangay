import { and, eq, inArray, or } from 'drizzle-orm';
import type { Tx } from '../../db/client';
import { helpRequests, incidents, residents } from '../../db/schema';
import type { ReplyLanguage } from '../replies';

/** What every text command works with, and what they share. */

/** Same number, same command within this window → "already received" instead of a new record. */
export const REPEAT_WINDOW_MS = 15 * 60_000;

export const MAX_NOTE = 500;

export type Resident = typeof residents.$inferSelect;

type Barangay = { id: number; name: string };

/** What handling one command produced. */
export type Outcome = {
  reply: string | null;
  related?: { type: 'help_request' | 'resident' | 'check_in'; id: string };
  /** The text opened a new help request (`related`), so responders are told. */
  isNewRequest?: boolean;
};

export type Scope = {
  tx: Tx;
  orgId: number;
  phone: string;
  body: string;
  at: Date;
  lang: ReplyLanguage;
  barangays: Barangay[];
  /** Every resident row with this number, the registered (consented) ones first. */
  known: Resident[];
};

export const barangayName = (s: Scope, id: number | null) =>
  s.barangays.find((b) => b.id === id)?.name ?? null;

export const exampleBarangay = (s: Scope) => s.barangays[0]?.name ?? 'Poblacion';

/** A number counts as registered once someone agreed to the privacy notice (app or REG). */
export const registered = (s: Scope) => s.known.find((r) => r.consentAt !== null) ?? null;

export async function activeIncidentId(s: Scope): Promise<number | null> {
  const [incident] = await s.tx
    .select({ id: incidents.id })
    .from(incidents)
    .where(and(eq(incidents.orgId, s.orgId), eq(incidents.status, 'active')));
  return incident?.id ?? null;
}

/** Requests that belong to this number: sent from it, or by a resident registered with it. */
export function fromThisNumber(s: Scope) {
  const ids = s.known.map((r) => r.id);
  return and(
    eq(helpRequests.orgId, s.orgId),
    ids.length > 0
      ? or(eq(helpRequests.reporterPhone, s.phone), inArray(helpRequests.residentId, ids))
      : eq(helpRequests.reporterPhone, s.phone),
  );
}

/** The note on the main request: which merged report the text was about. */
export function mainNote(s: Scope, report: { refCode: number }) {
  return `SMS #${report.refCode}: ${s.body}`.slice(0, MAX_NOTE);
}
