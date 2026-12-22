import { Router } from 'express';
import { BroadcastInputSchema, SendBroadcastSchema } from '@barangay/shared';
import type { AppContext } from '../context';
import type { BootstrapCache } from '../cache';
import { auditFrom, writeAudit } from '../audit';
import { requireStaff } from '../auth/middleware';
import { idParam, parseInput } from '../http';
import {
  listBroadcasts,
  previewBroadcast,
  sendBroadcast,
  withdrawBroadcast,
} from '../broadcasts/broadcasts';

/**
 * Alerts from the LGU (DESIGN §5). Admins write and send them; responders can see what was sent
 * so they can repeat it on the ground. Nothing is sent without a preview first (the web app always
 * calls preview, then send) — an SMS to thousands of numbers can't be taken back.
 */
export function broadcastsRouter(ctx: AppContext, cache: BootstrapCache): Router {
  const router = Router();
  router.use('/broadcasts', requireStaff());

  router.get('/broadcasts', async (req, res) => {
    res.json({ items: await listBroadcasts(ctx.db, req.staff!.orgId) });
  });

  router.post('/broadcasts/preview', requireStaff('admin'), async (req, res) => {
    const input = parseInput(BroadcastInputSchema, req.body);
    res.json(await previewBroadcast(ctx, req.staff!.orgId, input));
  });

  router.post('/broadcasts', requireStaff('admin'), async (req, res) => {
    const input = parseInput(SendBroadcastSchema, req.body);
    const staff = req.staff!;
    const id = await sendBroadcast(ctx, staff, input, (tx, { broadcastId, preview }) =>
      writeAudit(tx, {
        ...auditFrom(req),
        action: 'broadcast.send',
        entityType: 'broadcast',
        entityId: broadcastId,
        // The text and who it went to — not the phone numbers (they're in sms_messages).
        after: {
          bodyEn: input.bodyEn,
          bodyTl: input.bodyTl,
          targetBarangayIds: input.targetBarangayIds,
          sendSms: input.sendSms,
          recipients: input.sendSms ? preview.recipients : 0,
          segments: input.sendSms ? preview.totalSegments : 0,
          sendId: input.sendId,
        },
      }),
    );
    cache.invalidate(staff.orgId);
    const [created] = await listBroadcasts(ctx.db, staff.orgId, id);
    res.status(201).json(created);
  });

  router.post('/broadcasts/:id/withdraw', requireStaff('admin'), async (req, res) => {
    const id = idParam(req.params.id);
    const staff = req.staff!;
    await withdrawBroadcast(ctx.db, staff.orgId, id, (tx, cancelled) =>
      writeAudit(tx, {
        ...auditFrom(req),
        action: 'broadcast.withdraw',
        entityType: 'broadcast',
        entityId: id,
        after: { cancelledTexts: cancelled },
      }),
    );
    cache.invalidate(staff.orgId);
    const [withdrawn] = await listBroadcasts(ctx.db, staff.orgId, id);
    res.json(withdrawn);
  });

  return router;
}
