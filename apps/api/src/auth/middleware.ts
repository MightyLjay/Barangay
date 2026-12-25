import type { RequestHandler } from 'express';
import { and, eq, gt } from 'drizzle-orm';
import type { StaffRole } from '@barangay/shared';
import type { AppContext } from '../context';
import { residents, staffSessions, userBarangays, users } from '../db/schema';
import type { Db } from '../db/client';
import { HttpError, isUuid } from '../http';
import { sameHash, sha256 } from './crypto';

export type StaffPrincipal = {
  id: string;
  orgId: number;
  name: string;
  email: string;
  role: StaffRole;
  barangayIds: number[];
  sessionHash: string;
};

export type ResidentPrincipal = {
  id: string;
  orgId: number;
  barangayId: number | null;
  /** When the server first heard from this phone. */
  firstSeenAt: Date;
};

declare module 'express-serve-static-core' {
  interface Request {
    staff?: StaffPrincipal;
    resident?: ResidentPrincipal;
    /** The body exactly as received, kept for checking webhook signatures. */
    rawBody?: Buffer;
  }
}

const SLIDE_AFTER_MS = 60 * 60 * 1000; // refresh a session's expiry at most once an hour

export async function loadBarangayIds(db: Db, userId: string): Promise<number[]> {
  const rows = await db
    .select({ id: userBarangays.barangayId })
    .from(userBarangays)
    .where(eq(userBarangays.userId, userId));
  return rows.map((row) => row.id);
}

/**
 * Identifies the caller, if any. Never rejects by itself — routes decide with requireStaff /
 * requireResident. Two credentials:
 * - Staff:     Authorization: Bearer <session token>
 * - Residents: X-Device-Token: <resident uuid>.<secret generated on the phone>
 */
export function authenticate(ctx: AppContext): RequestHandler {
  return async (req, _res, next) => {
    const authorization = req.get('authorization');
    if (authorization?.startsWith('Bearer ')) {
      const tokenHash = sha256(authorization.slice('Bearer '.length).trim());
      const [row] = await ctx.db
        .select({ session: staffSessions, user: users })
        .from(staffSessions)
        .innerJoin(users, eq(users.id, staffSessions.userId))
        .where(and(eq(staffSessions.tokenHash, tokenHash), gt(staffSessions.expiresAt, new Date())))
        .limit(1);

      if (row && row.user.isActive) {
        req.staff = {
          id: row.user.id,
          orgId: row.user.orgId,
          name: row.user.name,
          email: row.user.email,
          role: row.user.role,
          barangayIds: await loadBarangayIds(ctx.db, row.user.id),
          sessionHash: tokenHash,
        };
        // Sliding expiry: an active responder stays signed in, an abandoned phone doesn't.
        if (Date.now() - row.session.lastUsedAt.getTime() > SLIDE_AFTER_MS) {
          const now = new Date();
          await ctx.db
            .update(staffSessions)
            .set({
              lastUsedAt: now,
              expiresAt: new Date(now.getTime() + ctx.env.SESSION_TTL_DAYS * 86_400_000),
            })
            .where(eq(staffSessions.tokenHash, tokenHash));
        }
      }
    }

    const deviceToken = req.get('x-device-token');
    if (deviceToken) {
      const [residentId, secret] = deviceToken.split('.');
      if (residentId && secret && isUuid(residentId)) {
        const [resident] = await ctx.db
          .select({
            id: residents.id,
            orgId: residents.orgId,
            barangayId: residents.barangayId,
            tokenHash: residents.deviceTokenHash,
            firstSeenAt: residents.createdAt,
          })
          .from(residents)
          .where(eq(residents.id, residentId))
          .limit(1);
        if (resident?.tokenHash && sameHash(resident.tokenHash, sha256(secret))) {
          req.resident = {
            id: resident.id,
            orgId: resident.orgId,
            barangayId: resident.barangayId,
            firstSeenAt: resident.firstSeenAt,
          };
        }
      }
    }

    next();
  };
}

/** 401 unless a staff member is signed in; 403 unless they have one of `roles` (if given). */
export function requireStaff(...roles: StaffRole[]): RequestHandler {
  return (req, _res, next) => {
    if (!req.staff) throw new HttpError(401, 'unauthorized', 'Please sign in');
    if (roles.length > 0 && !roles.includes(req.staff.role)) {
      throw new HttpError(403, 'forbidden', 'You do not have permission to do this');
    }
    next();
  };
}

export const requireResident: RequestHandler = (req, _res, next) => {
  if (!req.resident) throw new HttpError(401, 'unknown_device', 'This phone is not registered yet');
  next();
};

/**
 * Which barangays a staff member may see: null = all of their organization (admins),
 * otherwise the barangays a responder is assigned to.
 */
export function barangayScope(
  staff: Pick<StaffPrincipal, 'role' | 'barangayIds'>,
): number[] | null {
  return staff.role === 'admin' ? null : staff.barangayIds;
}

/**
 * Public demo (DESIGN §10): staff accounts and the organization's details stay as they are, so
 * the next visitor can still sign in and reads the same story. Everything else may be changed.
 */
export function notInDemo(ctx: AppContext): RequestHandler {
  return (_req, _res, next) => {
    if (ctx.env.DEMO_MODE) {
      throw new HttpError(403, 'demo_locked', 'Not available in the public demo');
    }
    next();
  };
}
