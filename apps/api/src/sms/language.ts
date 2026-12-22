import { and, desc, eq, ne } from 'drizzle-orm';
import { parseSms, type ParsedSms } from '@barangay/shared';
import type { Tx } from '../db/client';
import { smsMessages } from '../db/schema';
import type { ReplyLanguage } from './replies';
import type { Resident } from './commands/scope';

/** Words that only show up in Tagalog texts ("pls po tulong baha na dito"). */
const TAGALOG_WORDS = new Set([
  'po',
  'opo',
  'tulong',
  'saklolo',
  'salamat',
  'mga',
  'ang',
  'ng',
  'namin',
  'natin',
  'kami',
  'kayo',
  'paano',
  'saan',
  'dito',
  'wala',
  'baha',
]);

/**
 * The keyword's language; for neutral words (STATUS, EVAC…) the resident's; for a number we don't
 * know, Tagalog if the text has Tagalog words in it, or the language of their last keyword (TULONG,
 * then STATUS: both answers in Tagalog); else English.
 */
export async function replyLanguage(
  tx: Tx,
  sender: { orgId: number; phone: string; messageId: string },
  parsed: ParsedSms,
  resident: Resident | undefined,
  body: string,
): Promise<ReplyLanguage> {
  const fromKeyword = keywordLanguage(parsed);
  if (fromKeyword) return fromKeyword;
  if (resident) return resident.language === 'tl' ? 'tl' : 'en';
  const words = body.toLowerCase().split(/[^a-z]+/);
  if (words.some((w) => TAGALOG_WORDS.has(w))) return 'tl';
  const earlier = await tx
    .select({ body: smsMessages.body })
    .from(smsMessages)
    .where(
      and(
        eq(smsMessages.orgId, sender.orgId),
        eq(smsMessages.phone, sender.phone),
        eq(smsMessages.direction, 'in'),
        ne(smsMessages.id, sender.messageId),
      ),
    )
    .orderBy(desc(smsMessages.createdAt))
    .limit(5);
  for (const text of earlier) {
    const language = keywordLanguage(parseSms(text.body, []));
    if (language) return language;
  }
  return 'en';
}

/** Bisaya keywords get English until a native speaker writes the replies (Q4). */
function keywordLanguage(parsed: ParsedSms): ReplyLanguage | null {
  if (!parsed.command || !parsed.language) return null;
  return parsed.language === 'tl' ? 'tl' : 'en';
}
