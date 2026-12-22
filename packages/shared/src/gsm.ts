/**
 * GSM-7 is the 7-bit alphabet every phone can show and the cheapest way to send SMS: 160
 * characters fit in one message. A single character outside it (an emoji, a curly quote pasted
 * from a word processor) switches the whole text to UCS-2, where only 70 fit — so a 150-character
 * reply would cost three messages instead of one. Replies and broadcasts are cleaned with
 * `toGsm7` before they are sent.
 */

const BASIC =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?' +
  '¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
/** Extension table: each of these takes two of the 160 places. */
const EXTENDED = '^{}\\[~]|€\f';

const BASIC_SET = new Set(BASIC);
const EXTENDED_SET = new Set(EXTENDED);

/** Look-alikes people paste in from phones and word processors. */
const REPLACEMENTS: Record<string, string> = {
  '‘': "'",
  '’': "'",
  '‚': "'",
  '′': "'",
  '“': '"',
  '”': '"',
  '„': '"',
  '″': '"',
  '–': '-',
  '—': '-',
  '−': '-',
  '…': '...',
  '•': '-',
  '·': '-',
  ' ': ' ',
  '\t': ' ',
  '`': "'",
  '´': "'",
  '₱': 'P',
};

export function isGsm7(text: string): boolean {
  for (const ch of text) if (!BASIC_SET.has(ch) && !EXTENDED_SET.has(ch)) return false;
  return true;
}

/**
 * Returns text that fits the GSM-7 alphabet: look-alike punctuation is replaced, accents that
 * GSM-7 lacks are dropped (á → a; ñ and é stay, GSM-7 has them), anything else becomes "?".
 */
export function toGsm7(text: string): string {
  let out = '';
  for (const ch of text) {
    if (BASIC_SET.has(ch) || EXTENDED_SET.has(ch)) {
      out += ch;
      continue;
    }
    const replacement = REPLACEMENTS[ch];
    if (replacement !== undefined) {
      out += replacement;
      continue;
    }
    // Strip the accent: "á" → "a" + combining mark → "a".
    const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
    if (base && [...base].every((c) => BASIC_SET.has(c))) out += base;
    else out += '?';
  }
  return out;
}

/** How many SMS a text costs, and how long it is in the alphabet it will be sent in. */
export function countSmsSegments(text: string): {
  encoding: 'gsm7' | 'ucs2';
  length: number;
  segments: number;
} {
  if (isGsm7(text)) {
    let length = 0;
    for (const ch of text) length += EXTENDED_SET.has(ch) ? 2 : 1;
    // Long texts are split into parts of 153 (7 places go to the "part 2 of 3" header).
    const segments = length === 0 ? 1 : length <= 160 ? 1 : Math.ceil(length / 153);
    return { encoding: 'gsm7', length, segments };
  }
  // UCS-2 counts UTF-16 code units: an emoji takes two.
  const length = text.length;
  const segments = length <= 70 ? 1 : Math.ceil(length / 67);
  return { encoding: 'ucs2', length, segments };
}
