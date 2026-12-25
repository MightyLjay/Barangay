import { WebPushError, sendNotification } from 'web-push';
import type { PushNotice } from '@barangay/shared';
import type { pushKeys, pushSubscriptions } from '../db/schema';

export type Phone = Pick<
  typeof pushSubscriptions.$inferSelect,
  'endpoint' | 'p256dh' | 'auth' | 'language'
>;
export type PushKeyPair = Pick<typeof pushKeys.$inferSelect, 'publicKey' | 'privateKey'>;

/** `gone`: the browser threw this address away, so it will never work again. */
export type SendResult = 'sent' | 'gone' | 'failed';
export type SendPush = (phone: Phone, notice: PushNotice, keys: PushKeyPair) => Promise<SendResult>;

/** A phone without signal gets it when it is back within the hour. Later it would be old news. */
const KEEP_FOR_S = 60 * 60;
const TIMEOUT_MS = 10_000;

/**
 * Hands one notification to the push service of that phone's browser (Google, Mozilla, Apple or
 * Microsoft). It is encrypted for that phone: the push service only sees that something was sent.
 */
export const sendWebPush =
  (contact: string): SendPush =>
  async (phone, notice, keys) => {
    try {
      await sendNotification(
        { endpoint: phone.endpoint, keys: { p256dh: phone.p256dh, auth: phone.auth } },
        JSON.stringify(notice),
        {
          vapidDetails: { subject: contact, ...keys },
          TTL: KEEP_FOR_S,
          urgency: 'high', // wakes a sleeping phone instead of waiting for it
          topic: notice.tag, // of several that wait for a phone without signal, only the last
          timeout: TIMEOUT_MS,
        },
      );
      return 'sent';
    } catch (error) {
      if (error instanceof WebPushError) {
        if (error.statusCode === 404 || error.statusCode === 410) return 'gone';
        console.error(
          `Notification refused (${error.statusCode}) by ${new URL(phone.endpoint).host}`,
        );
      } else {
        console.error('Notification not sent:', error instanceof Error ? error.message : error);
      }
      return 'failed';
    }
  };
