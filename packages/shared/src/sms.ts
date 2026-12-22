import type { HelpRequestType, Language, UiLanguage } from './constants';

/**
 * SMS command vocabulary (DESIGN §6). The app pre-fills texts with these words and the server's
 * parser reads them, so both sides use this one table.
 * Bisaya keywords still need a native speaker — DESIGN §6 / PROGRESS Q4.
 */

export const SMS_COMMAND_KEYWORDS = {
  SAFE: ['SAFE', 'LIGTAS', 'LUWAS'],
  // SOS and SAKLOLO are what people text in a panic; they must never land in the unparsed inbox.
  HELP: ['HELP', 'TULONG', 'TABANG', 'SOS', 'SAKLOLO'],
  STATUS: ['STATUS'],
  CANCEL: ['CANCEL'],
  EVAC: ['EVAC'],
  REG: ['REG'],
  STOP: ['STOP'],
} as const;
export type SmsCommand = keyof typeof SMS_COMMAND_KEYWORDS;

/** The language a keyword is in, so the reply can answer in it. Others are neutral. */
const KEYWORD_LANGUAGE: Record<string, SmsKeywordLanguage> = {
  SAFE: 'en',
  HELP: 'en',
  SOS: 'en',
  LIGTAS: 'tl',
  TULONG: 'tl',
  SAKLOLO: 'tl',
  LUWAS: 'ceb',
  TABANG: 'ceb',
};
export type SmsKeywordLanguage = Language;

/** First word after HELP. food_water has two words each, so "FOOD" and "WATER" both work. */
export const HELP_TYPE_KEYWORDS: Record<Exclude<HelpRequestType, 'other'>, readonly string[]> = {
  rescue: ['RESCUE', 'SAGIP'],
  medical: ['MEDICAL', 'MEDIKAL'],
  food_water: ['FOOD', 'WATER', 'PAGKAIN', 'TUBIG'],
  shelter: ['SHELTER', 'TIRAHAN'],
};

type SmsLanguage = UiLanguage;

const HELP_WORD: Record<SmsLanguage, string> = { en: 'HELP', tl: 'TULONG' };
const SAFE_WORD: Record<SmsLanguage, string> = { en: 'SAFE', tl: 'LIGTAS' };
const TYPE_WORD: Record<SmsLanguage, Record<HelpRequestType, string | null>> = {
  en: { rescue: 'RESCUE', medical: 'MEDICAL', food_water: 'FOOD', shelter: 'SHELTER', other: null },
  tl: {
    rescue: 'SAGIP',
    medical: 'MEDIKAL',
    food_water: 'PAGKAIN',
    shelter: 'TIRAHAN',
    other: null,
  },
};

function smsLanguage(language: string): SmsLanguage {
  return language === 'tl' ? 'tl' : 'en';
}

/** Keeps a text to one plain line — SMS bodies with line breaks confuse some phones' parsers. */
function clean(value: string | null | undefined): string {
  return (value ?? '').replace(/\s+/g, ' ').trim();
}

/** `TULONG SAGIP 5 San Isidro tabi ng kapilya` */
export function buildHelpSms(options: {
  language: string;
  type: HelpRequestType;
  peopleCount: number;
  barangayName: string;
  landmark?: string | null;
}): string {
  const lang = smsLanguage(options.language);
  return [
    HELP_WORD[lang],
    TYPE_WORD[lang][options.type],
    String(options.peopleCount),
    clean(options.barangayName),
    clean(options.landmark),
  ]
    .filter(Boolean)
    .join(' ');
}

/** `LIGTAS 4 Juan Cruz San Isidro` */
export function buildSafeSms(options: {
  language: string;
  count: number;
  name: string;
  barangayName: string;
}): string {
  const lang = smsLanguage(options.language);
  return [SAFE_WORD[lang], String(options.count), clean(options.name), clean(options.barangayName)]
    .filter(Boolean)
    .join(' ');
}

// ── Parsing ───────────────────────────────────────────────────────────────────────────────────

export type SmsBarangay = { id: number; name: string };

type Base = { keyword: string; language: SmsKeywordLanguage | null };

export type ParsedSms =
  | (Base & {
      command: 'HELP';
      type: HelpRequestType;
      /** False when no type word was found: the request is saved as `other` for a person to sort. */
      typeGiven: boolean;
      peopleCount: number | null;
      barangayId: number | null;
      landmark: string | null;
    })
  | (Base & {
      command: 'SAFE';
      count: number | null;
      name: string | null;
      barangayId: number | null;
    })
  | (Base & { command: 'STATUS' | 'CANCEL'; ref: number | null })
  | (Base & { command: 'EVAC'; barangayId: number | null; place: string | null })
  | (Base & { command: 'REG'; name: string | null; barangayId: number | null })
  | (Base & { command: 'STOP' })
  | {
      command: null;
      /** No command, but a help word appears somewhere: show it first in the staff inbox. */
      mentionsHelp: boolean;
    };

const MAX_PEOPLE = 500;
const MAX_TEXT = 160;

/** 'tao katao pax' → a set of those words. */
const wordSet = (words: string) => new Set(words.split(' '));

/** Words people put after a count: "5 tao", "5 katao", "5 na tao", "5 ka tawo", "5 kami", "5 people". */
const COUNT_WORDS = wordSet('tao katao tawo kami kaming people persons person pax');
/** "3 hours na kami dito", "2 km from…": a number before one of these is not people. */
const UNIT_WORDS = wordSet(
  'hour hours hr hrs oras min mins minutes minuto am pm day days araw ' +
    'm meter meters metro km kilometer kilometers',
);
/** "Brgy. San Isidro" — dropped together with the barangay name. */
const BARANGAY_WORDS = new Set(['brgy', 'bgy', 'barangay', 'bgry', 'brgay']);
/** "Mabini St", "Purok 3": a street or a corner of a barangay, not the barangay of that name. */
const STREET_WORDS = wordSet('st street ave avenue rd road blvd kalye');
const PART_WORDS = wordSet('purok prk zone blk block lot phase kalye');
const ABBREVIATIONS: Record<string, string> = {
  sn: 'san',
  sta: 'santa',
  sto: 'santo',
  pob: 'poblacion',
  pobl: 'poblacion',
};
/**
 * Words that say someone may need help, in any form ("tulungan", "nalulunod", "binabaha"). Only used
 * to put a text first in the staff inbox, never to carry out a command, so it may guess generously —
 * but not "bahay" (house), "bahala na" or "trapik".
 */
const HELP_HINTS = [
  /^help|tul[ou]ng|tolong|^saklolo|^sos$|rescue|sagip|^tabang|^emer(gency|hen)/,
  /baha$|^bumaha$|lunod|lubog|sunog|^fire$|^(na)?trap(ed)?$|^(na)?strand(ed)?$|^bubong$/,
  /^(i|pa|mai)ligtas|^ligtasin/,
];
/** With SAFE or LIGTAS in the same text these mean the opposite, or a question. */
const NOT_WORDS = wordSet('not no hindi hinde di wala walang dili');
/** After SAFE, these say it isn't the whole story: "safe kami pero si lolo nawawala". */
const NOT_SAFE_WORDS = new Set([
  ...NOT_WORDS,
  ...wordSet('but pero except maliban ba nyo niyo ninyo place need needs needed kailangan'),
  ...wordSet('missing nawawala naiwan hinahanap sugatan nasugatan injured hurt'),
  ...wordSet('medical medikal food water pagkain tubig gamot medicine doktor doctor ambulansya'),
  ...wordSet('ambulance pahingi penge gutom uhaw sakit maysakit nilalagnat manganganak'),
]);

/** "Ligtas na po kami lahat": words around SAFE that are not somebody's name. */
const NAME_FILLERS = wordSet(
  'po na ako kami kaming kmi lahat lang dito sa ng at okay ok i am we are all here now and ang ' +
    'mga ko my our namin pamilya family tayo',
);
/** "SAFE ako" speaks for one person, "SAFE kami" or "SAFE ako at ang pamilya ko" for everyone. */
const ME_WORDS = wordSet('ako i');
const EVERYONE_WORDS = wordSet('kami kaming kmi tayo we our namin lahat all pamilya family');

/** Words around a request's number: "STATUS ng tulong ko", "CANCEL request no. 4821". */
const REQUEST_WORDS = wordSet(
  'po na please pls the my our request help tulong rescue lang ang yung ng aking namin ko ' +
    'salamat thanks thank you ok okay ref reference number numero num',
);
/**
 * CANCEL is carried out only when the text says nothing else than these words, a place and the
 * sender's name. "Cancel na po ba ang klase bukas?" is for staff, and must not call off a rescue.
 */
const CANCEL_FILLERS = new Set([
  ...REQUEST_WORDS,
  ...wordSet('ligtas safe kami kaming ako lahat we are i am all now'),
]);
/** STOP too, unless it speaks of the alerts themselves: then it is clear whatever else it says. */
const STOP_FILLERS = wordSet(
  'po na please pls all the ang mga salamat thanks thank you ok okay reg registration me it these',
);
const ALERT_WORDS =
  /^(alert(s|o)?|texts?|texting|sms|messages?|messaging|mensahe|notifications?|send|sending)$/;

/** Lowercase, no accents, letters and digits only: "Sto." → "sto", "Niño" → "nino". */
function fold(word: string): string {
  return word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

/** Panic stretches words: "tuloooong" and "helppp" are still "tulong" and "help". */
function squeeze(word: string): string {
  return word.replace(/(.)\1+/g, '$1');
}

/** True when any word asks for help, or says someone is not safe. */
function mentionsHelp(body: string, tokens: readonly Token[]): boolean {
  const words = tokens.map((t) => squeeze(t.folded));
  const has = (...any: string[]) => any.some((word) => words.includes(word));
  return (
    body.includes('🆘') ||
    words.some((word) => HELP_HINTS.some((hint) => hint.test(word))) ||
    (has('safe', 'ligtas', 'luwas') && words.some((word) => NOT_WORDS.has(word))) ||
    (has('save') && has('us', 'me', 'kami', 'ako'))
  );
}

function expand(word: string): string {
  return ABBREVIATIONS[word] ?? word;
}

/** The comparable form of a barangay name: "Sto. Niño" → "santonino". */
function nameKey(name: string): { key: string; words: number } {
  const words = name
    .split(/[\s\-–—/(),.]+/)
    .map(fold)
    .filter((w) => w && !BARANGAY_WORDS.has(w))
    .map(expand);
  return { key: words.join(''), words: words.length };
}

/** A name with and without its part in brackets: people text "Brgy 1" for "Barangay 1 (Pob.)". */
function nameKeys(name: string) {
  const short = name.replace(/\(.*?\)/g, ' ');
  return (short === name ? [name] : [name, short]).map(nameKey).filter(({ key }) => key);
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const above = prev[j]!;
      prev[j] = Math.min(above + 1, prev[j - 1]! + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return prev[b.length]!;
}

/**
 * Typos allowed in a name: none in short or numbered ones, where one character is another place.
 * Few in the rest too: "Santa Rita" is not a typo of "Santa Rosa", and a place nobody could read is
 * safer than the wrong one, because every responder sees it.
 */
function tolerance(key: string): number {
  if (key.length <= 4 || /\d/.test(key)) return 0;
  return key.length <= 11 ? 1 : 2;
}

type Token = { text: string; folded: string };

function tokenize(body: string): Token[] {
  return (
    body
      .normalize('NFKC')
      // "San Isidro,tabi ng kapilya", "Brgy.Mabini", "brgy12": two words written as one.
      .replace(/([,;:!?])(?=\p{L})/gu, '$1 ')
      .replace(/\b(brgy|bgy|barangay)(?:\.|(?=\d))(?=[\p{L}\d])/giu, '$1 ')
      .split(/\s+/)
      .filter(Boolean)
      .map((text) => ({ text, folded: fold(text) }))
  );
}

type PlaceMatch = {
  id: number;
  start: number;
  end: number;
  distance: number;
  /** Right after "Brgy." */
  named: boolean;
  /** Looks like a street or purok of that name. */
  street: boolean;
};

/**
 * Finds the barangay named somewhere in the words, allowing small typos and common short forms
 * ("sn isidro", "Brgy. Poblacion", "sanisidro"). Returns where it was, so the rest of the words
 * can become the landmark or the name. When two places are named, the one called a barangay wins
 * and a street loses; then the best spelled; then the first one — or the last with `preferLast`,
 * for SAFE and REG, where the barangay comes after a name that may itself contain a place name
 * ("SAFE 3 Ana Mabini Santa Cruz").
 */
function findBarangay(
  tokens: readonly Token[],
  barangays: readonly SmsBarangay[],
  preferLast = false,
): { id: number; start: number; end: number } | null {
  const words = tokens.map((t) => expand(t.folded));
  const matches: PlaceMatch[] = [];
  for (const barangay of barangays) {
    for (const { key, words: size } of nameKeys(barangay.name)) {
      const allowed = tolerance(key);
      for (let width = Math.max(1, size - 1); width <= size + 1; width++) {
        for (let start = 0; start + width <= words.length; start++) {
          const end = start + width;
          if (BARANGAY_WORDS.has(words[start]!)) continue;
          const named = start > 0 && BARANGAY_WORDS.has(words[start - 1]!);
          // A bare number is a barangay only when it is called one ("Brgy 12", not "bahay 12").
          if (/^\d+$/.test(key) && !named) continue;
          const candidate = words.slice(start, end).join('');
          if (Math.abs(candidate.length - key.length) > allowed) continue;
          const distance = levenshtein(candidate, key);
          if (distance > allowed) continue;
          const street =
            STREET_WORDS.has(words[end] ?? '') || PART_WORDS.has(words[start - 1] ?? '');
          matches.push({ id: barangay.id, start, end, distance, named, street });
        }
      }
    }
  }
  // Drop "San Isidro" inside "San Isidro Norte", and "San Isidro Norte St." beside the exact name.
  const whole = matches.filter(
    (m) =>
      !matches.some((other) => {
        if (other.start >= m.end || other.end <= m.start) return false;
        const contains = other.start <= m.start && other.end >= m.end;
        const longer = other.end - other.start > m.end - m.start;
        return other.id === m.id
          ? other.distance < m.distance
          : contains && longer && other.distance <= m.distance;
      }),
  );
  const [best] = whole.sort(
    (a, b) =>
      Number(b.named) - Number(a.named) ||
      Number(a.street) - Number(b.street) ||
      a.distance - b.distance ||
      (preferLast ? b.end - a.end : a.start - b.start) ||
      b.end - b.start - (a.end - a.start),
  );
  // Take "Brgy." along with the name.
  return best
    ? { id: best.id, start: best.named ? best.start - 1 : best.start, end: best.end }
    : null;
}

/** "5", "5-6" (→ 6), "5tao" at this position, with how many words it takes; null if not a count. */
function countAt(tokens: readonly Token[], at: number) {
  const raw = (tokens[at]?.text ?? '').replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  const match = /^(\d{1,3})(?:[-–](\d{1,3}))?(tao|katao|pax|kami|people)?$/i.exec(raw);
  if (!match) return null;
  const count = Math.max(Number(match[1]), Number(match[2] ?? 0));
  const next = tokens[at + 1]?.folded ?? '';
  if (count < 1 || count > MAX_PEOPLE || UNIT_WORDS.has(next)) return null;
  if (match[3]) return { count, words: 1, people: true };
  if (COUNT_WORDS.has(next)) return { count, words: 2, people: true };
  // "7 na tao", "5 ka tawo"
  if (['na', 'ka'].includes(next) && COUNT_WORDS.has(tokens[at + 2]?.folded ?? '')) {
    return { count, words: 3, people: true };
  }
  return { count, words: 1, people: false };
}

/** The number of people, when it comes next: the place for it in HELP and SAFE. */
function readCount(tokens: Token[]): number | null {
  const found = countAt(tokens, 0);
  if (found) tokens.splice(0, found.words);
  return found?.count ?? null;
}

/** "… San Isidro 5 tao": further on, a number counts only when it is said to be people. */
function readCountAnywhere(tokens: Token[]): number | null {
  for (let at = 0; at < tokens.length; at++) {
    const found = countAt(tokens, at);
    if (!found?.people) continue;
    tokens.splice(at, found.words);
    return found.count;
  }
  return null;
}

function readHelpType(tokens: Token[]): HelpRequestType | null {
  const word = tokens[0]?.folded.toUpperCase();
  if (!word) return null;
  for (const [type, words] of Object.entries(HELP_TYPE_KEYWORDS)) {
    if (words.includes(word)) {
      tokens.shift();
      return type as HelpRequestType;
    }
  }
  return null;
}

/** Takes the barangay out; what is left is returned as words, and as one line cut to fit. */
function splitPlace(tokens: Token[], barangays: readonly SmsBarangay[], preferLast = false) {
  const found = findBarangay(tokens, barangays, preferLast);
  const rest = found ? [...tokens.slice(0, found.start), ...tokens.slice(found.end)] : tokens;
  const text = rest
    .map((t) => t.text)
    .join(' ')
    .replace(/^[\s,.;:-]+|[\s,;:-]+$/g, '')
    .slice(0, MAX_TEXT);
  return { barangayId: found?.id ?? null, rest: text || null, words: rest };
}

function readRef(tokens: Token[]): number | null {
  for (const token of tokens) {
    const match = /^(\d{3,9})$/.exec(token.folded);
    if (match) return Number(match[1]);
  }
  return null;
}

/** True when nothing is left but words from this list, numbers and punctuation. */
function onlySays(tokens: readonly Token[], fillers: ReadonlySet<string>): boolean {
  return tokens.every(({ folded }) => /^\d*$/.test(folded) || fillers.has(folded));
}

/** Without the words of the sender's own name, and the "no." of "no. 4821". */
function withoutSender(tokens: readonly Token[], senderNames: readonly string[]): Token[] {
  const own = new Set(senderNames.flatMap((name) => tokenize(name).map((t) => t.folded)));
  return tokens.filter(
    ({ folded }, i) =>
      !own.has(folded) && !(folded === 'no' && /^\d+$/.test(tokens[i + 1]?.folded ?? '')),
  );
}

function commandFor(word: string): SmsCommand | null {
  for (const [command, words] of Object.entries(SMS_COMMAND_KEYWORDS)) {
    if ((words as readonly string[]).includes(word)) return command as SmsCommand;
  }
  return null;
}

/** Splits a command word from what is stuck to it, so the first token is the command alone. */
function splitCommand(tokens: Token[]): void {
  const first = tokens[0];
  if (!first) return;
  // "TULOOONG" is TULONG. Only help words: a typo must never mark someone safe.
  const calm = squeeze(first.folded);
  if (commandFor(calm.toUpperCase()) === 'HELP') first.folded = calm;
  // "Tulong,baha" / "SOS-sagip" / "TULONG-SAGIP-5-San"
  const joined = /^(\p{L}+)[^\p{L}\p{N}\s]+[\p{L}\p{N}]/u.exec(first.text);
  if (joined && commandFor(fold(joined[1]!).toUpperCase())) {
    tokens.splice(0, 1, ...tokenize(first.text.replace(/[^\p{L}\p{N}]+/gu, ' ')));
    return;
  }
  // "STATUS4821" / "TULONG5tao"
  const glued = /^([a-z]+)(\d+)([a-z]*)$/.exec(first.folded);
  if (glued && commandFor(glued[1]!.toUpperCase())) {
    tokens.splice(0, 1, ...tokenize(`${glued[1]} ${glued[2]}${glued[3]}`));
  }
}

/**
 * Reads a text sent to the LGU's number (DESIGN §6). Case and extra spaces don't matter.
 * Anything that starts with a help word is a HELP, however little else could be read.
 * `senderNames`: what this number is known by, so "STOP Juan Cruz San Isidro" is a plain STOP.
 */
export function parseSms(
  body: string,
  barangays: readonly SmsBarangay[],
  senderNames: readonly string[] = [],
): ParsedSms {
  const tokens = tokenize(body);
  // An emoji, dash or bullet before the first word.
  while (tokens[0]?.folded === '') tokens.shift();
  splitCommand(tokens);
  const keyword = tokens[0]?.folded.toUpperCase() ?? '';
  const command = commandFor(keyword);
  if (!command) return { command: null, mentionsHelp: mentionsHelp(body, tokens) };
  tokens.shift();
  const base = { keyword, language: KEYWORD_LANGUAGE[keyword] ?? null };
  const forStaff = { command: null, mentionsHelp: true } as const;

  switch (command) {
    case 'HELP': {
      // Type and count in either order: "HELP RESCUE 5 …" or "HELP 5 RESCUE …".
      let type = readHelpType(tokens);
      let peopleCount = readCount(tokens);
      type ??= readHelpType(tokens);
      peopleCount ??= readCountAnywhere(tokens);
      const place = splitPlace(tokens, barangays);
      return {
        ...base,
        command,
        type: type ?? 'other',
        typeGiven: type !== null,
        peopleCount,
        barangayId: place.barangayId,
        landmark: place.rest,
      };
    }
    case 'SAFE': {
      let count = readCount(tokens) ?? readCountAnywhere(tokens);
      const { barangayId, rest, words } = splitPlace(tokens, barangays, true);
      // "Safe po ba kami dito?", "Ligtas kami pero naiwan si lola": a person must read this one.
      // Marking someone safe by mistake can stop a search.
      if (
        body.includes('?') ||
        words.some((t) => NOT_SAFE_WORDS.has(t.folded)) ||
        mentionsHelp(body, words)
      ) {
        return forStaff;
      }
      if (!onlySays(words, NAME_FILLERS))
        return { ...base, command, count, name: rest, barangayId };
      // "SAFE kami 3": with no name around it, the number can only be people.
      for (let at = 0; count === null && at < words.length; at++) {
        count = countAt(words, at)?.count ?? null;
      }
      const says = (list: ReadonlySet<string>) => words.some((t) => list.has(t.folded));
      if (says(ME_WORDS) && !says(EVERYONE_WORDS)) count ??= 1;
      return { ...base, command, count, name: null, barangayId };
    }
    case 'CANCEL': {
      const words = withoutSender(splitPlace(tokens, barangays).words, senderNames);
      if (body.includes('?') || !onlySays(words, CANCEL_FILLERS)) {
        return { command: null, mentionsHelp: mentionsHelp(body, tokens) };
      }
      return { ...base, command, ref: readRef(tokens) };
    }
    case 'STATUS':
      // "STATUS ng tulong ko" asks about a request; "STATUS tulong nasa bubong kami" is one.
      if (!onlySays(tokens, REQUEST_WORDS) && mentionsHelp(body, tokens)) return forStaff;
      return { ...base, command, ref: readRef(tokens) };
    case 'EVAC': {
      const place = splitPlace(tokens, barangays);
      // A flood is why people ask where to go; anything worse is a call for help.
      const words = place.words.filter((t) => !squeeze(t.folded).endsWith('baha'));
      if (mentionsHelp(body, words)) return forStaff;
      return { ...base, command, barangayId: place.barangayId, place: place.rest };
    }
    case 'REG': {
      const place = splitPlace(tokens, barangays, true);
      if (mentionsHelp(body, place.words)) return forStaff;
      return { ...base, command, name: place.rest, barangayId: place.barangayId };
    }
    case 'STOP': {
      const words = withoutSender(splitPlace(tokens, barangays).words, senderNames);
      const calls = mentionsHelp(body, words);
      const asks = body.includes('?') || words.some((t) => t.folded === 'ba');
      const clear = onlySays(words, STOP_FILLERS) || words.some((t) => ALERT_WORDS.test(t.folded));
      if (calls || asks || !clear) return { command: null, mentionsHelp: calls };
      return { ...base, command };
    }
  }
}
