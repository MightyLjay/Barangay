import { z } from 'zod';
import { UI_LANGUAGES } from '../constants';

const base64url = (bytes: number) =>
  z
    .string()
    .max(200)
    .regex(/^[\w-]+=*$/)
    .refine((value) => Math.floor((value.replace(/=+$/, '').length * 3) / 4) === bytes);

/** Where and how to reach one phone: made by its browser (PushSubscription.toJSON()). */
export const PushSubscriptionInputSchema = z.object({
  endpoint: z.string().max(1000),
  keys: z.object({ p256dh: base64url(65), auth: base64url(16) }),
  language: z.enum(UI_LANGUAGES),
});
export type PushSubscriptionInput = z.infer<typeof PushSubscriptionInputSchema>;

export const PushKeyResponseSchema = z.object({ publicKey: z.string() });
export type PushKeyResponse = z.infer<typeof PushKeyResponseSchema>;

/** What the service worker gets (apps/web/public/push-sw.js) and shows as it is. */
export type PushNotice = {
  title: string;
  body: string;
  /** Notifications with the same tag replace each other. */
  tag: string;
  /** The page a tap opens. */
  path: string;
};
