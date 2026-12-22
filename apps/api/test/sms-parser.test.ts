import { describe, expect, it } from 'vitest';
import {
  HELP_REQUEST_TYPES,
  buildHelpSms,
  buildSafeSms,
  countSmsSegments,
  normalizePhMobile,
  parseSms,
  toGsm7,
} from '@barangay/shared';

const BARANGAYS = [
  { id: 1, name: 'Poblacion' },
  { id: 2, name: 'San Isidro' },
  { id: 3, name: 'Santa Cruz' },
  { id: 4, name: 'Bagong Silang' },
  { id: 5, name: 'Mabini' },
  { id: 6, name: 'Sto. Niño' },
];

describe('parseSms', () => {
  it('reads the example from the design', () => {
    expect(parseSms('TULONG SAGIP 5 San Isidro tabi ng kapilya', BARANGAYS)).toEqual({
      command: 'HELP',
      keyword: 'TULONG',
      language: 'tl',
      type: 'rescue',
      typeGiven: true,
      peopleCount: 5,
      barangayId: 2,
      landmark: 'tabi ng kapilya',
    });
  });

  it('reads a help word with punctuation stuck to the next word', () => {
    expect(parseSms('Tulong,baha', BARANGAYS)).toMatchObject({
      command: 'HELP',
      keyword: 'TULONG',
    });
    expect(parseSms('HELP,RESCUE 5 San Isidro', BARANGAYS)).toMatchObject({
      command: 'HELP',
      type: 'rescue',
      peopleCount: 5,
      barangayId: 2,
    });
    expect(parseSms('SOS-sagip', BARANGAYS)).toMatchObject({ command: 'HELP', type: 'rescue' });
    // Not a command word: left alone.
    expect(parseSms('Brgy.Poblacion baha', BARANGAYS)).toMatchObject({ command: null });
  });

  it('takes the barangay after a name that contains a place name', () => {
    expect(parseSms('SAFE 3 Ana Mabini Santa Cruz', BARANGAYS)).toMatchObject({
      command: 'SAFE',
      count: 3,
      name: 'Ana Mabini',
      barangayId: 3,
    });
    expect(parseSms('REG Maria Santa Cruz San Isidro', BARANGAYS)).toMatchObject({
      command: 'REG',
      name: 'Maria Santa Cruz',
      barangayId: 2,
    });
  });

  it('round-trips the texts the app pre-fills', () => {
    for (const language of ['en', 'tl']) {
      for (const type of HELP_REQUEST_TYPES) {
        const text = buildHelpSms({
          language,
          type,
          peopleCount: 3,
          barangayName: 'Bagong Silang',
          landmark: 'near the blue gate',
        });
        expect(parseSms(text, BARANGAYS)).toMatchObject({
          command: 'HELP',
          language,
          type,
          typeGiven: type !== 'other',
          peopleCount: 3,
          barangayId: 4,
          landmark: 'near the blue gate',
        });
      }
      const safe = buildSafeSms({ language, count: 4, name: 'Juan Cruz', barangayName: 'Mabini' });
      expect(parseSms(safe, BARANGAYS)).toMatchObject({
        command: 'SAFE',
        language,
        count: 4,
        name: 'Juan Cruz',
        barangayId: 5,
      });
    }
  });

  it('ignores case, spacing and short forms of barangay names', () => {
    expect(parseSms('  help   rescue  sn isidro ', BARANGAYS)).toMatchObject({
      command: 'HELP',
      type: 'rescue',
      peopleCount: null,
      barangayId: 2,
      landmark: null,
    });
    expect(parseSms('tulong 4 katao brgy. poblacion malapit sa plaza', BARANGAYS)).toMatchObject({
      type: 'other',
      peopleCount: 4,
      barangayId: 1,
      landmark: 'malapit sa plaza',
    });
    // One typo in a longer name, accents and "Sto." for Santo.
    expect(parseSms('HELP MEDICAL 2 Bagong Silag', BARANGAYS)).toMatchObject({ barangayId: 4 });
    expect(parseSms('HELP FOOD santo nino', BARANGAYS)).toMatchObject({
      type: 'food_water',
      barangayId: 6,
    });
    expect(parseSms('HELP 5 RESCUE Mabini', BARANGAYS)).toMatchObject({
      type: 'rescue',
      peopleCount: 5,
      barangayId: 5,
    });
  });

  it('never drops an emergency: a help word first is always HELP', () => {
    expect(parseSms('TULONG!!! baha na po dito', BARANGAYS)).toMatchObject({
      command: 'HELP',
      type: 'other',
      typeGiven: false,
      barangayId: null,
      landmark: 'baha na po dito',
    });
    expect(parseSms('sos', BARANGAYS)).toMatchObject({ command: 'HELP', language: 'en' });
    expect(parseSms('Saklolo', BARANGAYS)).toMatchObject({ command: 'HELP', language: 'tl' });
    expect(parseSms('TABANG', BARANGAYS)).toMatchObject({ command: 'HELP', language: 'ceb' });
  });

  it('flags texts with no command, noting a help word anywhere', () => {
    expect(parseSms('pls po tulong baha', BARANGAYS)).toEqual({
      command: null,
      mentionsHelp: true,
    });
    expect(parseSms('hello po', BARANGAYS)).toEqual({ command: null, mentionsHelp: false });
    // "SAVE" is not SAFE: a typo must never mark someone safe. It is a call for help, though.
    expect(parseSms('SAVE US', BARANGAYS)).toEqual({ command: null, mentionsHelp: true });
  });

  it('never takes a cry for help or a question that starts with SAFE as safe', () => {
    for (const body of [
      'Ligtas na kami pero naiwan si nanay sa bubong, tulong',
      'LIGTAS kami pero wala kaming pagkain San Isidro',
      'Safe kami pero si lolo nawawala',
      'Ligtas nyo po kami',
      'Safe place needed for 5 people',
      'Safe hindi! tulong',
      'Safe po ba kami dito?',
      'safe?',
      'SAFE NO',
      'SAFE but trapped on the roof',
      'SAFE 5 San Isidro pahingi po pagkain at tubig',
      'SAFE kami 5, food and water please',
      'Ligtas na kami, medical po si tatay',
      'Ligtas kami, ambulansya po para kay lola',
      // The end of a long text counts as much as its start.
      `Ligtas na kami dito sa San Isidro ${'at maraming salamat po sa inyo '.repeat(6)} naiwan si lola`,
    ]) {
      expect([body, parseSms(body, BARANGAYS)]).toEqual([
        body,
        { command: null, mentionsHelp: true },
      ]);
    }
    // Names and places that contain such a word are still names and places.
    expect(parseSms('SAFE 2 Noel Dizon Tabang', [{ id: 9, name: 'Tabang' }])).toMatchObject({
      command: 'SAFE',
      name: 'Noel Dizon',
      barangayId: 9,
    });
  });

  it('takes a call for help behind EVAC, STATUS, REG, STOP or CANCEL to staff', () => {
    for (const body of [
      'EVAC tulong po nalulunod na kami San Isidro',
      'EVAC need rescue 5 San Isidro',
      'STATUS tulong po nasa bubong na kami',
      'REG tulong nalulunod kami San Isidro',
      'STOP tulong po',
      'CANCEL tulungan nyo kami',
    ]) {
      expect([body, parseSms(body, BARANGAYS)]).toEqual([
        body,
        { command: null, mentionsHelp: true },
      ]);
    }
    // Asking where to go because of the flood, or about an earlier request, is what these are for.
    for (const [body, command] of [
      ['EVAC baha na po dito San Isidro', 'EVAC'],
      ['STATUS tulong 4821', 'STATUS'],
      ['STATUS ng tulong ko', 'STATUS'],
      ['STATUS po ng rescue request 4821', 'STATUS'],
    ] as const) {
      expect([body, parseSms(body, BARANGAYS)]).toMatchObject([body, { command }]);
    }
  });

  it('counts the people a SAFE text speaks for, not the whole family', () => {
    for (const [body, count] of [
      ['SAFE kami 3 San Isidro', 3],
      ['Safe kaming 3 lang', 3],
      ['SAFE ako', 1],
      ['Ligtas na po ako', 1],
      ['SAFE I am here San Isidro', 1],
      ['SAFE kami', null],
      ['Ligtas na po kaming lahat', null],
      ['SAFE ako at ang pamilya ko', null],
    ] as const) {
      expect([body, parseSms(body, BARANGAYS)]).toMatchObject([
        body,
        { command: 'SAFE', count, name: null },
      ]);
    }
  });

  it('marks calls for help in other words, so staff read them first', () => {
    for (const body of [
      'Tulungan nyo po kami, nasa bubong na kami',
      'patulong po',
      'iligtas nyo kami',
      'Sagipin nyo kami',
      'Binabaha na po kami',
      'nalulunod na kami',
      'trapped kami dito',
      'hindi kami ligtas',
      'not safe here',
      'tabangi mi',
      'may sunog sa amin',
      'FIRE in Mabini',
      '🆘 San Isidro',
    ]) {
      expect([body, parseSms(body, BARANGAYS)]).toEqual([
        body,
        { command: null, mentionsHelp: true },
      ]);
    }
    for (const body of [
      'nasa bahay na po ako',
      'bahala na po kayo',
      'trapik po sa plaza',
      'ok po salamat',
    ]) {
      expect([body, parseSms(body, BARANGAYS)]).toEqual([
        body,
        { command: null, mentionsHelp: false },
      ]);
    }
  });

  it('reads a help word behind an emoji, a dash or stretched letters', () => {
    const rescue = { command: 'HELP', type: 'rescue', peopleCount: 5, barangayId: 2 };
    for (const body of [
      '🆘 TULONG SAGIP 5 San Isidro',
      '- HELP RESCUE 5 San Isidro',
      '‼️ TULONG SAGIP 5 San Isidro',
      'TULONG-SAGIP-5-San Isidro',
      'TULOOONG!!! sagip 5 San Isidro',
    ]) {
      expect([body, parseSms(body, BARANGAYS)]).toMatchObject([body, rescue]);
    }
    expect(parseSms('TULONG5tao San Isidro', BARANGAYS)).toMatchObject({
      command: 'HELP',
      peopleCount: 5,
      barangayId: 2,
    });
    // Only help words may be stretched: "SAAAFE" must not mark anyone safe.
    expect(parseSms('SAAAFE kami', BARANGAYS)).toMatchObject({ command: null });
  });

  it('carries out CANCEL and STOP only when that is all the text says', () => {
    for (const body of [
      'CANCEL',
      'Cancel na po',
      'cancel request 4821',
      'CANCEL 4821 salamat po',
      'CANCEL ref 4821',
      'CANCEL no. 4821',
      'CANCEL 4821 ligtas na po kami',
      'CANCEL 4821 San Isidro',
      'CANCEL 4821 Juan Cruz',
    ]) {
      expect([body, parseSms(body, BARANGAYS, ['Juan Cruz'])]).toMatchObject([
        body,
        { command: 'CANCEL' },
      ]);
    }
    for (const body of [
      'STOP',
      'stop po',
      'STOP ALL',
      'Stop alerts please',
      'STOP ALERTO',
      'STOP sending me messages',
      'Stop na po ang pagpadala ng alerto sa akin',
      'STOP REG',
      // The way they signed up: REG Juan Cruz San Isidro.
      'STOP Juan Cruz San Isidro',
    ]) {
      expect([body, parseSms(body, BARANGAYS, ['Juan Cruz'])]).toMatchObject([
        body,
        { command: 'STOP' },
      ]);
    }
    for (const body of [
      'Cancel na po ba ang klase bukas?',
      'Cancel ba?',
      'Stop na po ang ulan dito',
      'Stop na ba ang alerts?',
      'Stop na po ba ang alerts',
      'CANCEL hindi kami ligtas',
      'CANCEL no',
      'STOP Pedro Reyes San Isidro',
    ]) {
      expect([body, parseSms(body, BARANGAYS)]).toMatchObject([body, { command: null }]);
    }
  });

  it('does not take "po kami" after SAFE as a name', () => {
    expect(parseSms('Ligtas po kami', BARANGAYS)).toMatchObject({ command: 'SAFE', name: null });
    expect(parseSms('SAFE na po kaming lahat San Isidro', BARANGAYS)).toMatchObject({
      command: 'SAFE',
      name: null,
      barangayId: 2,
    });
  });

  it('reads reference numbers with or without #', () => {
    expect(parseSms('STATUS 4821', BARANGAYS)).toMatchObject({ command: 'STATUS', ref: 4821 });
    expect(parseSms('status #4821', BARANGAYS)).toMatchObject({ ref: 4821 });
    expect(parseSms('STATUS4821', BARANGAYS)).toMatchObject({ command: 'STATUS', ref: 4821 });
    expect(parseSms('CANCEL', BARANGAYS)).toMatchObject({ command: 'CANCEL', ref: null });
  });

  it('reads EVAC, REG and STOP', () => {
    expect(parseSms('EVAC santa cruz', BARANGAYS)).toMatchObject({
      command: 'EVAC',
      barangayId: 3,
      place: null,
    });
    expect(parseSms('EVAC', BARANGAYS)).toMatchObject({ barangayId: null, place: null });
    expect(parseSms('REG Maria Santos San Isidro', BARANGAYS)).toMatchObject({
      command: 'REG',
      name: 'Maria Santos',
      barangayId: 2,
    });
    expect(parseSms('stop', BARANGAYS)).toMatchObject({ command: 'STOP' });
  });

  it('takes the barangay over a street or purok with the same name', () => {
    for (const body of [
      'TULONG SAGIP 5 kanto ng Mabini St, Brgy San Isidro',
      'TULONG SAGIP 5 Brgy San Isdro, Mabini St',
      'TULONG SAGIP 5 Mabini Street San Isidro',
      'TULONG SAGIP 5 Brgy.San Isidro,tabi ng kapilya',
    ]) {
      expect([body, parseSms(body, BARANGAYS)]).toMatchObject([body, { barangayId: 2 }]);
    }
    // A landmark that starts with "St." does not hide the only barangay named.
    expect(parseSms('HELP RESCUE 5 Mabini St. Joseph Chapel', BARANGAYS)).toMatchObject({
      barangayId: 5,
      landmark: 'St. Joseph Chapel',
    });
  });

  it('reads numbered barangays only when they are called a barangay', () => {
    const numbered = [
      { id: 21, name: 'Barangay 1 (Pob.)' },
      { id: 22, name: 'Barangay 2' },
      { id: 23, name: 'Barangay 3' },
      { id: 32, name: 'Barangay 12' },
    ];
    for (const [body, id] of [
      ['TULONG SAGIP 5 Purok 3 Brgy 12', 32],
      ['TULONG SAGIP 5 Blk 2 Lot 1 Brgy. 12', 32],
      ['TULONG SAGIP 5 brgy12', 32],
      ['TULONG SAGIP 5 Brgy 1', 21],
      ['TULONG SAGIP 5 Barangay 1 (Pob.)', 21],
      ['TULONG SAGIP 5 tabi ng bahay 3', null],
      ['TULONG SAGIP 5 Brgy 13', null],
    ] as const) {
      expect([body, parseSms(body, numbered)]).toMatchObject([body, { barangayId: id }]);
    }
  });

  it('takes the longer of two names that end the same', () => {
    const upper = [...BARANGAYS, { id: 8, name: 'Upper Poblacion' }];
    expect(parseSms('SAFE 3 Pedro Reyes Upper Poblacion', upper)).toMatchObject({
      barangayId: 8,
      name: 'Pedro Reyes',
    });
    expect(parseSms('REG Ana Cruz Upper Poblacion', upper)).toMatchObject({ barangayId: 8 });
    const norte = [...BARANGAYS, { id: 7, name: 'San Isidro Norte' }];
    expect(parseSms('HELP RESCUE 5 San Isidro Norte St. Joseph Chapel', norte)).toMatchObject({
      barangayId: 7,
      landmark: 'St. Joseph Chapel',
    });
  });

  it('reads the number of people wherever it is, and only that', () => {
    for (const [body, count] of [
      ['TULONG SAGIP San Isidro 5 tao', 5],
      ['TULONG SAGIP San Isidro, 7 na tao sa bubong', 7],
      ['TULONG SAGIP San Isidro 5kami', 5],
      ['HELP RESCUE San Isidro we are 6 people', 6],
      ['TULONG SAGIP 5-6 tao San Isidro', 6],
      ['TULONG 2.5 km from San Isidro', null],
      ['TULONG 3 hours na kami dito San Isidro', null],
      ['TULONG SAGIP San Isidro 09171234567', null],
    ] as const) {
      expect([body, parseSms(body, BARANGAYS)]).toMatchObject([
        body,
        { command: 'HELP', peopleCount: count },
      ]);
    }
    expect(parseSms('Ligtas po kami 5 kami San Isidro', BARANGAYS)).toMatchObject({
      command: 'SAFE',
      count: 5,
    });
  });

  it('does not take a short name from a typo', () => {
    // "Mabin" is one letter off "Mabini" (6 letters → 1 typo allowed), "Pob" expands.
    expect(parseSms('HELP Mabin', BARANGAYS)).toMatchObject({ barangayId: 5 });
    expect(parseSms('EVAC pob', BARANGAYS)).toMatchObject({ barangayId: 1 });
    expect(parseSms('HELP RESCUE near the river', BARANGAYS)).toMatchObject({
      barangayId: null,
      landmark: 'near the river',
    });
  });
});

describe('GSM-7', () => {
  it('keeps Filipino text in the cheap alphabet', () => {
    expect(toGsm7('Niño’s “house” — 5 tao…')).toBe('Niño\'s "house" - 5 tao...');
    expect(toGsm7('Á é ü 🙏')).toBe('A é ü ?');
    expect(toGsm7('₱500')).toBe('P500');
  });

  it('counts segments', () => {
    expect(countSmsSegments('a'.repeat(160))).toEqual({
      encoding: 'gsm7',
      length: 160,
      segments: 1,
    });
    expect(countSmsSegments('a'.repeat(161)).segments).toBe(2);
    expect(countSmsSegments('[]'.repeat(40)).length).toBe(160);
    expect(countSmsSegments('🙏' + 'a'.repeat(69))).toMatchObject({
      encoding: 'ucs2',
      segments: 2,
    });
  });
});

describe('Philippine mobile numbers', () => {
  it('reads every way people and phones write them', () => {
    for (const written of [
      '09171234567',
      '9171234567',
      '639171234567',
      '+63 917 123 4567',
      '0063 917 123 4567',
      '+63 (0)917 123 4567',
    ]) {
      expect([written, normalizePhMobile(written)]).toEqual([written, '+639171234567']);
    }
  });

  it('knows the networks whose numbers start with 08', () => {
    expect(normalizePhMobile('0895 123 4567')).toBe('+638951234567');
    expect(normalizePhMobile('+638171234567')).toBe('+638171234567');
  });

  it('refuses landlines, short codes, names and other countries', () => {
    for (const other of [
      '(02) 8123 4567',
      '+63 82 123 4567',
      '2366',
      'GLOBE',
      '+85291234567',
      '',
    ]) {
      expect([other, normalizePhMobile(other)]).toEqual([other, null]);
    }
  });
});
