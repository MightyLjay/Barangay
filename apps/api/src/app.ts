import express, { Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import { API_PREFIX, PHOTO_MAX_BYTES, PHOTO_MIME } from '@barangay/shared';
import type { AppContext } from './context';
import { authenticate } from './auth/middleware';
import { healthRouter } from './routes/health';
import { authRouter } from './routes/auth';
import { usersRouter } from './routes/users';
import { bootstrapRouter } from './routes/bootstrap';
import { facilitiesRouter } from './routes/facilities';
import { referenceRouter } from './routes/reference';
import { syncRouter } from './routes/sync';
import { residentsRouter } from './routes/residents';
import { helpRequestsRouter } from './routes/help-requests';
import { dashboardRouter } from './routes/dashboard';
import { smsRouter } from './routes/sms';
import { broadcastsRouter } from './routes/broadcasts';
import { pushRouter } from './routes/push';
import { BootstrapCache } from './cache';
import { errorHandler, notFound } from './middleware/errors';

/**
 * Builds the Express app without starting it. Keeping this separate from server.ts lets
 * tests create an app (with an in-memory database) and send requests to it.
 */
/** `bootstrapCache` is passed in by the server so the public demo can clear it after a reset. */
export function createApp(ctx: AppContext, bootstrapCache = new BootstrapCache()) {
  const app = express();

  // Hosts like Render and Fly put a proxy in front of us; trust that many hops so req.ip is the
  // phone's address, not the proxy's (DEPLOYMENT.md "Proxies").
  app.set('trust proxy', ctx.env.TRUST_PROXY);

  app.use(helmet()); // safe default security headers
  // With the web app on another host, the browser asks permission (an OPTIONS request) before
  // each call that sends our headers. Let it remember the answer for 2 hours (Chrome's maximum),
  // so a phone on 2G pays that extra round trip once, not before every request.
  app.use(cors({ origin: ctx.env.CORS_ORIGINS, maxAge: 7200 }));
  app.use(compression()); // gzip responses — big savings on 2G
  // The SMS gateway may deliver a batch of texts that piled up while its phone was offline. Refusing it would refuse every retry too: those HELP texts would
  // never arrive. Only this path takes more, and the route checks its secret before using it.
  // An invisible NUL character (pasted text) can't be stored by Postgres: leave it out here, so it
  // never costs anyone the message around it.
  const reviver = (_key: string, value: unknown) =>
    typeof value === 'string' ? value.replaceAll('\0', '') : value;
  app.use(
    `${API_PREFIX}/webhooks`,
    express.json({
      limit: '512kb',
      reviver,
      // Webhook signatures are computed over the exact bytes sent, so keep them.
      verify: (req, _res, buffer) => {
        (req as express.Request).rawBody = buffer;
      },
    }),
  );
  // A help request's photo: the JPEG itself, already made small on the phone (DESIGN §7). Only
  // this path takes binary, and the route checks the phone and the bytes before keeping it.
  app.use(
    `${API_PREFIX}/residents/me/help-requests`,
    express.raw({ type: PHOTO_MIME, limit: PHOTO_MAX_BYTES }),
  );
  // Everything else is tiny by design (DESIGN §7). A small limit also blocks abuse. (A body the
  // webhook parser already read is skipped here.)
  app.use(express.json({ limit: '32kb', reviver }));

  const api = Router();
  // Public demo, during the nightly rebuild (a few seconds): "try again shortly". Phones treat a
  // 503 as "server unreachable" and retry by themselves, so nobody sees half-built data.
  api.use((req, res, next) => {
    // Background work (the SMS queue) only polls while the API is in use. Uptime monitors call
    // /health every few minutes; that must not count, or the database would never get to sleep.
    if (req.path !== '/health') ctx.lastRequestAt = Date.now();
    if (!ctx.resetting || req.path === '/health') return next();
    res
      .set('Retry-After', '30')
      .status(503)
      .json({ error: 'resetting', message: 'The demo is being rebuilt. Try again in a minute.' });
  });
  api.use(authenticate(ctx));
  api.use(healthRouter);
  api.use(bootstrapRouter(ctx, bootstrapCache));
  api.use(authRouter(ctx));
  api.use(usersRouter(ctx));
  api.use(facilitiesRouter(ctx, bootstrapCache));
  api.use(referenceRouter(ctx, bootstrapCache));
  api.use(syncRouter(ctx));
  api.use(residentsRouter(ctx));
  api.use(helpRequestsRouter(ctx));
  api.use(dashboardRouter(ctx));
  api.use(smsRouter(ctx));
  api.use(broadcastsRouter(ctx, bootstrapCache));
  api.use(pushRouter(ctx));
  app.use(API_PREFIX, api);

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
