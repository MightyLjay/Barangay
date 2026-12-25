import { eq } from 'drizzle-orm';
import { sameHash, sha256 } from '../auth/crypto';
import type { Db, Tx } from '../db/client';
import { residents } from '../db/schema';
import type { ResidentPrincipal } from '../auth/middleware';
import type { OpContext } from './types';

/**
 * Who a device token belongs to, asked again at the moment it matters: an overlapping push from the
 * same phone may have registered it after this request was checked. `other` means the id exists with
 * a different secret: someone else's phone, or a record that was erased.
 */
export async function findDevice(
  db: Db | Tx,
  claim: NonNullable<OpContext['deviceClaim']>,
): Promise<ResidentPrincipal | 'other' | null> {
  const [found] = await db
    .select({
      id: residents.id,
      orgId: residents.orgId,
      barangayId: residents.barangayId,
      tokenHash: residents.deviceTokenHash,
      firstSeenAt: residents.createdAt,
    })
    .from(residents)
    .where(eq(residents.id, claim.id));
  if (!found) return null;
  if (!found.tokenHash || !sameHash(found.tokenHash, sha256(claim.secret))) return 'other';
  const { id, orgId, barangayId, firstSeenAt } = found;
  return { id, orgId, barangayId, firstSeenAt };
}
