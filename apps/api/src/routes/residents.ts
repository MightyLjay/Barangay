import { Router } from 'express';
import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { OPEN_HELP_STATUSES, PHOTO_MIME } from '@barangay/shared';
import type { AppContext } from '../context';
import {
  checkIns,
  helpRequestPhotos,
  helpRequests,
  householdMembers,
  residents,
} from '../db/schema';
import { requireResident } from '../auth/middleware';
import { writeAudit } from '../audit';
import { HttpError, isUuid } from '../http';

/** A JPEG starts with the bytes FF D8 FF; anything else is refused, whatever its label says. */
function isJpeg(body: Buffer): boolean {
  return body.length > 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff;
}

/**
 * A resident's own data. Registration and profile changes go through the outbox
 * (`/sync/push`, op `resident.upsert`) so they work offline; this router holds what must
 * happen online.
 */
export function residentsRouter(ctx: AppContext): Router {
  const router = Router();

  // A phone sends one photo per request; a few retries are normal on a weak signal.
  const photoLimiter = rateLimit({
    windowMs: 60 * 1000,
    limit: ctx.env.NODE_ENV === 'test' ? 1000 : 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) =>
      req.get('x-device-token')?.split('.')[0] ??
      // groups IPv6 addresses by /56, as /sync/push does
      ipKeyGenerator(req.ip ?? 'unknown'),
    message: { error: 'too_many_requests', message: 'Too many photos. Try again shortly.' },
  });

  /**
   * A photo for one of this phone's help requests (DESIGN §7: sent after the request itself).
   * The body is the JPEG itself (`Content-Type: image/jpeg`, at most PHOTO_MAX_BYTES; app.ts
   * reads it raw). Sending again replaces it. The request's `updated_at` moves, so responders'
   * lists pick up the photo with their next refresh.
   */
  router.put(
    '/residents/me/help-requests/:id/photo',
    photoLimiter,
    requireResident,
    async (req, res) => {
      const resident = req.resident!;
      const id = req.params.id;
      if (!isUuid(id)) throw new HttpError(404, 'not_found', 'Request not found');
      const body: unknown = req.body;
      if (!Buffer.isBuffer(body) || !req.is(PHOTO_MIME) || !isJpeg(body)) {
        throw new HttpError(400, 'invalid_photo', 'Send the photo as a JPEG image');
      }
      await ctx.db.transaction(async (tx) => {
        const [request] = await tx
          .select({ id: helpRequests.id })
          .from(helpRequests)
          .where(
            and(
              eq(helpRequests.id, id),
              eq(helpRequests.residentId, resident.id),
              eq(helpRequests.source, 'app'),
            ),
          );
        // Only the phone that made the request may add its photo.
        if (!request) throw new HttpError(404, 'not_found', 'Request not found');
        const now = new Date();
        await tx
          .insert(helpRequestPhotos)
          .values({ helpRequestId: id, mime: PHOTO_MIME, bytes: body, byteSize: body.length })
          .onConflictDoUpdate({
            target: helpRequestPhotos.helpRequestId,
            set: { bytes: body, byteSize: body.length, createdAt: now },
          });
        await tx.update(helpRequests).set({ updatedAt: now }).where(eq(helpRequests.id, id));
      });
      res.status(204).end();
    },
  );

  /**
   * "Remove my information" (Data Privacy Act right to erasure). Names, phone numbers and photos
   * are removed everywhere; the anonymous records stay so incident counts remain correct.
   * The phone can never sign in again with its old token.
   */
  router.delete('/residents/me', requireResident, async (req, res) => {
    const resident = req.resident!;
    await ctx.db.transaction(async (tx) => {
      // Names go; the member ids stay (now nameless), so a household of four still counts as
      // four people in the dashboard's latest-status-per-person totals.
      await tx
        .update(checkIns)
        .set({ personName: null })
        .where(eq(checkIns.residentId, resident.id));
      // Photos may show people or their home: they go entirely.
      await tx
        .delete(helpRequestPhotos)
        .where(
          inArray(
            helpRequestPhotos.helpRequestId,
            tx
              .select({ id: helpRequests.id })
              .from(helpRequests)
              .where(eq(helpRequests.residentId, resident.id)),
          ),
        );
      await tx
        .update(helpRequests)
        .set({
          reporterName: null,
          // A texted request that is still open keeps the number it came from: responders need it
          // to call back, and the number in this phone's profile may not be this person's.
          reporterPhone: sql`case when ${helpRequests.source} = 'sms' and ${inArray(helpRequests.status, [...OPEN_HELP_STATUSES])} then ${helpRequests.reporterPhone} end`,
          updatedAt: new Date(),
        })
        .where(eq(helpRequests.residentId, resident.id));
      await tx
        .update(householdMembers)
        .set({ name: '', updatedAt: new Date() })
        .where(eq(householdMembers.residentId, resident.id));
      await tx
        .update(residents)
        .set({
          displayName: null,
          phone: null,
          deviceTokenHash: null,
          smsAlerts: false,
          smsOptOut: true,
          updatedAt: new Date(),
        })
        .where(eq(residents.id, resident.id));
      await writeAudit(tx, {
        orgId: resident.orgId,
        actorUserId: null,
        action: 'resident.erase',
        entityType: 'resident',
        entityId: resident.id,
        ip: req.ip ?? null,
      });
    });
    res.status(204).end();
  });

  return router;
}
