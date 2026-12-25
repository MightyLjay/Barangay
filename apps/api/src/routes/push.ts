import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { PushSubscriptionInputSchema, type PushKeyResponse } from '@barangay/shared';
import type { AppContext } from '../context';
import { requireStaff } from '../auth/middleware';
import { HttpError, parseInput } from '../http';
import { isPushService } from '../push/services';

/** Notifications for new requests on a staff member's phone, also with the app closed. */
export function pushRouter(ctx: AppContext): Router {
  const router = Router();
  router.use('/push', requireStaff());

  const service = () => {
    if (!ctx.push) throw new HttpError(404, 'not_found', 'Notifications are not available');
    return ctx.push;
  };

  router.get('/push/key', (_req, res) => {
    const body: PushKeyResponse = { publicKey: service().publicKey };
    res.json(body);
  });

  // Turning it on makes the server send something, so not without end.
  const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: ctx.env.NODE_ENV === 'test' ? 1000 : 30,
    keyGenerator: (req) => req.staff!.sessionHash,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'too_many_attempts', message: 'Too many tries. Try again later.' },
  });
  router.put('/push/subscription', limiter, async (req, res) => {
    const input = parseInput(PushSubscriptionInputSchema, req.body);
    if (!isPushService(input.endpoint)) {
      throw new HttpError(400, 'unknown_push_service', 'This browser is not supported');
    }
    if (!(await service().turnOn(req.staff!.sessionHash, input))) {
      throw new HttpError(409, 'push_not_delivered', 'The first notification could not be sent');
    }
    res.status(204).end();
  });

  router.delete('/push/subscription', async (req, res) => {
    await service().turnOff(req.staff!.sessionHash);
    res.status(204).end();
  });

  return router;
}
