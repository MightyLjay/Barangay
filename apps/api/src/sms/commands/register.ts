import { eq, inArray } from 'drizzle-orm';
import { PRIVACY_NOTICE_VERSION, type ParsedSms } from '@barangay/shared';
import { residents } from '../../db/schema';
import { replies } from '../replies';
import { type Outcome, type Scope, barangayName, exampleBarangay } from './scope';

/** REG: sign up for alerts by text. STOP (below) ends them. */
export async function register(
  s: Scope,
  p: Extract<ParsedSms, { command: 'REG' }>,
): Promise<Outcome> {
  const { tx } = s;
  const appResident = s.known.find((r) => r.deviceTokenHash !== null && r.consentAt !== null);
  const smsResident = s.known.find((r) => r.deviceTokenHash === null) ?? null;
  const barangayId = p.barangayId ?? appResident?.barangayId ?? smsResident?.barangayId ?? null;
  if (barangayId === null) return { reply: replies.regNeedsBarangay(s.lang, exampleBarangay(s)) };

  let id: string;
  if (appResident) {
    // Registered in the app already: the app owns name and barangay; just turn alerts on.
    await tx
      .update(residents)
      .set({ smsAlerts: true, smsOptOut: false, updatedAt: new Date() })
      .where(eq(residents.id, appResident.id));
    id = appResident.id;
  } else {
    // Texting REG is the person asking for alerts: that is their consent, recorded as such.
    const fields = {
      displayName: p.name ?? smsResident?.displayName ?? null,
      barangayId,
      language: s.lang,
      smsAlerts: true,
      smsOptOut: false,
      consentVersion: `sms:${PRIVACY_NOTICE_VERSION}`,
      consentAt: new Date(),
      updatedAt: new Date(),
    };
    if (smsResident) {
      await tx.update(residents).set(fields).where(eq(residents.id, smsResident.id));
      id = smsResident.id;
    } else {
      id = crypto.randomUUID();
      await tx.insert(residents).values({ id, orgId: s.orgId, phone: s.phone, ...fields });
    }
  }
  // STOP blocks the whole number (every profile on it), so REG from that number lifts it for all.
  // Their updated_at is left alone: the profile just used decides the alert language.
  const blocked = s.known.filter((r) => r.smsOptOut && r.id !== id).map((r) => r.id);
  if (blocked.length > 0) {
    await tx.update(residents).set({ smsOptOut: false }).where(inArray(residents.id, blocked));
  }
  // Alerts follow the profile, so confirm the barangay in it, whatever the text said.
  const alertsFor = appResident ? appResident.barangayId : barangayId;
  return {
    reply: replies.regDone(s.lang, { barangayName: barangayName(s, alertsFor) ?? '' }),
    related: { type: 'resident', id },
  };
}

/** STOP belongs to the number: one we have never seen is kept too, with nothing but the number. */
export async function stop(s: Scope): Promise<Outcome> {
  if (s.known.length === 0) {
    await s.tx.insert(residents).values({
      id: crypto.randomUUID(),
      orgId: s.orgId,
      phone: s.phone,
      language: s.lang,
      smsOptOut: true,
    });
  } else {
    await s.tx
      .update(residents)
      .set({ smsOptOut: true, updatedAt: new Date() })
      .where(
        inArray(
          residents.id,
          s.known.map((r) => r.id),
        ),
      );
  }
  return { reply: replies.stopDone(s.lang) };
}
