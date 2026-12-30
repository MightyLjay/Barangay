import { z } from 'zod';

/**
 * GET /api/v1/health — the smallest possible response. The web app pings it to learn whether
 * it can *really* reach the server (navigator.onLine can't be trusted). `serverTime` also
 * tells it how wrong the phone's clock is (DESIGN §7, clock skew).
 */
export const HealthResponseSchema = z.object({
  ok: z.literal(true),
  serverTime: z.iso.datetime(),
  version: z.string(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;
