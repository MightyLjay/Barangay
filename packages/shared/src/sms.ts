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

/** The keyword for a help type in a language, e.g. ('tl', 'rescue') → SAGIP. Null for `other`. */
export function helpTypeWord(language: string, type: HelpRequestType): string | null {
  return TYPE_WORD[smsLanguage(language)][type];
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
/** Words people put after a count: "5 tao", "5 katao", "5 ka tawo", "5 people". */
const COUNT_WORDS = new Set(['tao', 'katao', 'people', 'persons', 'person', 'pax', 'ka', 'tawo']);
/** "Brgy. San Isidro" — dropped together with the barangay name. */
const BARANGAY_WORDS = new Set(['brgy', 'bgy', 'barangay', 'bgry', 'brgay']);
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
const NOT_WORDS = new Set(['not', 'no', 'hindi', 'hinde', 'di', 'wala', 'walang', 'dili']);
/** After SAFE, these say it isn't the whole story: "safe kami pero si lolo nawawala". */
const NOT_SAFE_WORDS = new Set([
  ...NOT_WORDS,
  ...['but', 'pero', 'except', 'maliban', 'ba', 'nyo', 'niyo', 'ninyo', 'place'],
  ...['need', 'needs', 'needed', 'kailangan', 'missing', 'nawawala', 'naiwan', 'hinahanap'],
  ...['sugatan', 'nasugatan', 'injured', 'hurt'],
]);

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

/** The comparable form of a barangay name: "Sto. Niño (Pob.)" → "santoninopoblacion". */
function nameKey(name: string): { key: string; words: number } {
  const words = name
    .split(/[\s\-–—/(),.]+/)
    .map(fold)
    .filter((w) => w && !BARANGAY_WORDS.has(w))
    .map(expand);
  return { key: words.join(''), words: words.length };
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

/** Typos allowed for a name of this length: none for short names, where one letter is a different place. */
function tolerance(length: number): number {
  return length <= 4 ? 0 : length <= 8 ? 1 : 2;
}

type Token = { text: string; folded: string };

function tokenize(body: string): Token[] {
  return body
    .normalize('NFKC')
    .split(/\s+/)
    .filter(Boolean)
    .map((text) => ({ text, folded: fold(text) }));
}

/**
 * Finds the barangay named somewhere in the words, allowing small typos and common short forms
 * ("sn isidro", "Brgy. Poblacion", "sanisidro"). Returns where it was, so the rest of the words
 * can become the landmark or the name. When two places are named, the first one wins — or the
 * last with `preferLast`, for SAFE and REG, where the barangay comes after a name that may itself
 * contain a place name ("SAFE 3 Ana Mabini Santa Cruz").
 */
function findBarangay(
  tokens: readonly Token[],
  barangays: readonly SmsBarangay[],
  preferLast = false,
): { id: number; start: number; end: number } | null {
  const words = tokens.map((t) => expand(t.folded));
  let best: { id: number; start: number; end: number; distance: number } | null = null;
  for (const barangay of barangays) {
    const { key, words: size } = nameKey(barangay.name);
    if (!key) continue;
    const allowed = tolerance(key.length);
    for (let width = Math.max(1, size - 1); width <= size + 1; width++) {
      for (let start = 0; start + width <= words.length; start++) {
        const window = words.slice(start, start + width);
        if (BARANGAY_WORDS.has(window[0]!)) continue;
        const candidate = window.join('');
        if (Math.abs(candidate.length - key.length) > allowed) continue;
        const distance = levenshtein(candidate, key);
        if (distance > allowed) continue;
        const better =
          !best ||
          distance < best.distance ||
          (distance === best.distance && (preferLast ? start > best.start : start < best.start)) ||
          (distance === best.distance && start === best.start && width > best.end - best.start);
        if (better) best = { id: barangay.id, start, end: start + width, distance };
      }
    }
  }
  if (!best) return null;
  // Take "Brgy." along with the name.
  const start =
    best.start > 0 && BARANGAY_WORDS.has(words[best.start - 1]!) ? best.start - 1 : best.start;
  return { id: best.id, start, end: best.end };
}

function readCount(tokens: Token[]): number | null {
  const match = /^(\d{1,3})(tao|katao|pax)?$/.exec(tokens[0]?.folded ?? '');
  if (!match) return null;
  const count = Number(match[1]);
  if (count < 1 || count > MAX_PEOPLE) return null;
  tokens.shift();
  if (!match[2] && tokens[0] && COUNT_WORDS.has(tokens[0].folded)) {
    tokens.shift();
    // "5 ka tawo"
    if (tokens[0]?.folded === 'tawo') tokens.shift();
  }
  return count;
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

/** Takes the barangay out of the words; what is left is returned as one line of text. */
function splitPlace(tokens: Token[], barangays: readonly SmsBarangay[], preferLast = false) {
  const found = findBarangay(tokens, barangays, preferLast);
  const rest = found ? [...tokens.slice(0, found.start), ...tokens.slice(found.end)] : tokens;
  const text = rest
    .map((t) => t.text)
    .join(' ')
    .replace(/^[\s,.;:-]+|[\s,;:-]+$/g, '')
    .slice(0, MAX_TEXT);
  return { barangayId: found?.id ?? null, rest: text || null };
}

function readRef(tokens: Token[]): number | null {
  for (const token of tokens) {
    const match = /^(\d{3,9})$/.exec(token.folded);
    if (match) return Number(match[1]);
  }
  return null;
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
 */
export function parseSms(body: string, barangays: readonly SmsBarangay[]): ParsedSms {
  const tokens = tokenize(body);
  // An emoji, dash or bullet before the first word.
  while (tokens[0]?.folded === '') tokens.shift();
  splitCommand(tokens);
  const keyword = tokens[0]?.folded.toUpperCase() ?? '';
  const command = commandFor(keyword);
  if (!command) return { command: null, mentionsHelp: mentionsHelp(body, tokens) };
  tokens.shift();
  const base = { keyword, language: KEYWORD_LANGUAGE[keyword] ?? null };

  switch (command) {
    case 'HELP': {
      // Type and count in either order: "HELP RESCUE 5 …" or "HELP 5 RESCUE …".
      let type = readHelpType(tokens);
      const peopleCount = readCount(tokens);
      type ??= readHelpType(tokens);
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
      const count = readCount(tokens);
      const place = splitPlace(tokens, barangays, true);
      // "Safe po ba kami dito?", "Ligtas kami pero naiwan si lola": a person must read this one.
      // Marking someone safe by mistake can stop a search.
      const rest = tokenize(place.rest ?? '');
      if (
        body.includes('?') ||
        rest.some((t) => NOT_SAFE_WORDS.has(t.folded)) ||
        mentionsHelp(body, rest)
      ) {
        return { command: null, mentionsHelp: true };
      }
      return { ...base, command, count, name: place.rest, barangayId: place.barangayId };
    }
    case 'STATUS':
    case 'CANCEL':
      return { ...base, command, ref: readRef(tokens) };
    case 'EVAC': {
      const place = splitPlace(tokens, barangays);
      return { ...base, command, barangayId: place.barangayId, place: place.rest };
    }
    case 'REG': {
      const place = splitPlace(tokens, barangays, true);
      return { ...base, command, name: place.rest, barangayId: place.barangayId };
    }
    case 'STOP':
      return { ...base, command };
  }
}
