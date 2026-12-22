import type { HelpRequestStatus, HelpRequestType, UiLanguage } from '@barangay/shared';

/**
 * What the server texts back (DESIGN §6). Rules: answer in the language of the keyword, always
 * include the reference number, keep to plain GSM-7 letters (the queue cleans them anyway), and
 * aim for one SMS (160 characters) — two at most.
 *
 * Bisaya replies wait for a native speaker (PROGRESS Q4); until then Bisaya keywords get English.
 * These are server texts, not screen text, so they live here rather than in the web app's i18n.
 */
export type ReplyLanguage = UiLanguage;

const TYPE_LABEL: Record<ReplyLanguage, Record<HelpRequestType, string>> = {
  en: {
    rescue: 'RESCUE',
    medical: 'MEDICAL',
    food_water: 'FOOD/WATER',
    shelter: 'SHELTER',
    other: '',
  },
  tl: {
    rescue: 'SAGIP',
    medical: 'MEDIKAL',
    food_water: 'PAGKAIN/TUBIG',
    shelter: 'TIRAHAN',
    other: '',
  },
};

const STATUS_TEXT: Record<ReplyLanguage, Record<HelpRequestStatus, string>> = {
  en: {
    new: 'waiting for a responder',
    acknowledged: 'seen by responders',
    en_route: 'responders are on the way',
    resolved: 'marked resolved',
    cancelled: 'cancelled',
  },
  tl: {
    new: 'naghihintay ng tutulong',
    acknowledged: 'nakita na ng mga tutulong',
    en_route: 'papunta na ang tutulong',
    resolved: 'natapos na',
    cancelled: 'kinansela na',
  },
};

function people(lang: ReplyLanguage, count: number): string {
  if (lang === 'tl') return `${count} tao`;
  return `${count} ${count === 1 ? 'person' : 'people'}`;
}

/** "(SAGIP, 5 tao, San Isidro)" — leaving out what we don't know. */
function details(
  lang: ReplyLanguage,
  d: { type: HelpRequestType; peopleCount: number | null; barangayName: string | null },
): string {
  const count = d.peopleCount === null ? '' : people(lang, d.peopleCount);
  const parts = [TYPE_LABEL[lang][d.type], count, d.barangayName ?? ''];
  return `(${parts.filter(Boolean).join(', ')})`;
}

/** 3:45 PM in Philippine time, whatever the server's own time zone. */
export function manilaTime(date: Date): string {
  return new Intl.DateTimeFormat('en-PH', {
    timeZone: 'Asia/Manila',
    hour: 'numeric',
    minute: '2-digit',
  }).format(date);
}

export const replies = {
  helpReceived(
    lang: ReplyLanguage,
    d: {
      ref: number;
      type: HelpRequestType;
      peopleCount: number | null;
      barangayName: string | null;
    },
  ): string {
    return lang === 'tl'
      ? `Natanggap ang TULONG #${d.ref} ${details(lang, d)}. I-text ang STATUS ${d.ref} para sa update. Kung lumala, tumawag sa 911.`
      : `Received HELP #${d.ref} ${details(lang, d)}. Reply STATUS ${d.ref} for updates. If it gets worse, call 911.`;
  },

  /** No barangay: ask for it in the same format, so the next text fills the gap. */
  helpNeedsPlace(lang: ReplyLanguage, d: { ref: number; exampleBarangay: string }): string {
    return lang === 'tl'
      ? `Natanggap ang TULONG #${d.ref}. Saan kayo? I-text: TULONG SAGIP 5 ${d.exampleBarangay} tabi ng kapilya. Kung lumala, tumawag sa 911.`
      : `Received HELP #${d.ref}. Where are you? Text: HELP RESCUE 5 ${d.exampleBarangay} near the chapel. If it gets worse, call 911.`;
  },

  helpAlready(lang: ReplyLanguage, d: { ref: number; status: HelpRequestStatus }): string {
    return lang === 'tl'
      ? `Natanggap na ang TULONG #${d.ref} (${STATUS_TEXT.tl[d.status]}). Idinagdag ang bagong text. Kung lumala, tumawag sa 911.`
      : `Already received HELP #${d.ref} (${STATUS_TEXT.en[d.status]}). Your new text was added. If it gets worse, call 911.`;
  },

  status(lang: ReplyLanguage, d: { ref: number; status: HelpRequestStatus; at: Date }): string {
    return lang === 'tl'
      ? `TULONG #${d.ref}: ${STATUS_TEXT.tl[d.status]} (update ${manilaTime(d.at)}). Kung lumala, tumawag sa 911.`
      : `HELP #${d.ref}: ${STATUS_TEXT.en[d.status]} (updated ${manilaTime(d.at)}). If it gets worse, call 911.`;
  },

  statusNone(lang: ReplyLanguage): string {
    return lang === 'tl'
      ? 'Walang hiling ng tulong mula sa numerong ito. Para humingi: TULONG SAGIP 5 <barangay> <palatandaan>. Emergency: 911.'
      : 'No help request from this number. To ask for help: HELP RESCUE 5 <barangay> <landmark>. Emergency: 911.';
  },

  /** A reference that isn't this number's: say nothing about whose it is. */
  statusNotFound(lang: ReplyLanguage, ref: number): string {
    return lang === 'tl'
      ? `Walang hiling na #${ref} mula sa numerong ito. I-text ang STATUS para sa pinakahuli.`
      : `No request #${ref} from this number. Text STATUS to see your latest one.`;
  },

  cancelled(lang: ReplyLanguage, ref: number): string {
    return lang === 'tl'
      ? `Kinansela na ang TULONG #${ref}. Kung kailangan pa ng tulong, mag-text ng TULONG o tumawag sa 911.`
      : `HELP #${ref} is cancelled. If you still need help, text HELP again or call 911.`;
  },

  cancelTooLate(lang: ReplyLanguage, d: { ref: number; status: HelpRequestStatus }): string {
    return lang === 'tl'
      ? `Hindi na makansela ang #${d.ref}: ${STATUS_TEXT.tl[d.status]}. Sinabihan namin sila na gusto mong kanselahin.`
      : `#${d.ref} can no longer be cancelled: ${STATUS_TEXT.en[d.status]}. We told them you asked to cancel.`;
  },

  alreadyClosed(lang: ReplyLanguage, d: { ref: number; status: HelpRequestStatus }): string {
    return lang === 'tl'
      ? `Ang TULONG #${d.ref} ay ${STATUS_TEXT.tl[d.status]}.`
      : `HELP #${d.ref} is already ${STATUS_TEXT.en[d.status]}.`;
  },

  safeReceived(lang: ReplyLanguage, d: { count: number; barangayName: string | null }): string {
    const where = d.barangayName ? `, ${d.barangayName}` : '';
    return lang === 'tl'
      ? `Salamat. Naitalang LIGTAS: ${people(lang, d.count)}${where}. Mag-text ng TULONG kung magbago. Emergency: 911.`
      : `Thank you. Marked SAFE: ${people(lang, d.count)}${where}. Text HELP if that changes. Emergency: 911.`;
  },

  safeAlready(lang: ReplyLanguage): string {
    return lang === 'tl'
      ? 'Naitala na kayong LIGTAS. Salamat. Mag-text ng TULONG kung magbago.'
      : 'You are already marked SAFE. Thank you. Text HELP if that changes.';
  },

  evac(
    lang: ReplyLanguage,
    d: { barangayName: string | null; centers: { name: string; free: number | null }[] },
  ): string {
    if (d.centers.length === 0) {
      return lang === 'tl'
        ? `Walang bukas na evacuation center na nakalista${d.barangayName ? ` sa ${d.barangayName}` : ''}. Sundin ang mga opisyal ng barangay. Emergency: 911.`
        : `No open evacuation center listed${d.barangayName ? ` in ${d.barangayName}` : ''}. Follow your barangay officials. Emergency: 911.`;
    }
    const list = d.centers
      .map((c) =>
        c.free == null ? c.name : `${c.name} (${c.free} ${lang === 'tl' ? 'bakante' : 'spaces'})`,
      )
      .join('; ');
    return lang === 'tl'
      ? `Bukas na evacuation center: ${list}. Ibang lugar: EVAC <barangay>.`
      : `Open evacuation centers: ${list}. Other places: EVAC <barangay>.`;
  },

  regDone(lang: ReplyLanguage, d: { barangayName: string }): string {
    return lang === 'tl'
      ? `Nakarehistro na para sa alerto sa ${d.barangayName}. I-text ang STOP para tumigil.`
      : `Registered for alerts in ${d.barangayName}. Text STOP to stop them.`;
  },

  regNeedsBarangay(lang: ReplyLanguage, exampleBarangay: string): string {
    return lang === 'tl'
      ? `Isama ang barangay. Halimbawa: REG Juan Cruz ${exampleBarangay}`
      : `Please include your barangay. Example: REG Juan Cruz ${exampleBarangay}`;
  },

  stopDone(lang: ReplyLanguage): string {
    return lang === 'tl'
      ? 'Hindi ka na padadalhan ng alerto. Para muling sumali: REG <pangalan> <barangay>. Gumagana pa rin ang TULONG.'
      : 'You will no longer get alerts. To join again: REG <name> <barangay>. HELP still works.';
  },

  /** No command found. A person will read it too — say so, so they don't keep resending. */
  unreadable(lang: ReplyLanguage): string {
    return lang === 'tl'
      ? 'Babasahin ito ng aming staff. Para mas mabilis: TULONG SAGIP 5 <barangay>, LIGTAS, STATUS, o EVAC <barangay>. Emergency: 911.'
      : 'Our staff will read this. For a faster answer: HELP RESCUE 5 <barangay>, SAFE, STATUS, or EVAC <barangay>. Emergency: 911.';
  },
};
