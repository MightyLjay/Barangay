import type { HelpRequestType, PushNotice, UiLanguage } from '@barangay/shared';

/**
 * What a notification says. It shows on a locked screen that anyone may see, so never a name, a
 * phone number, an address or a note: only the need, how many people, and the barangay. The words
 * for the needs are the app's own (apps/web/src/i18n).
 */
const TEXT = {
  en: {
    need: {
      rescue: 'Rescue',
      medical: 'Medical',
      food_water: 'Food or water',
      shelter: 'Shelter',
      other: 'Other',
    },
    one: (need: string) => `New request: ${need}`,
    many: (total: number, need: string) => `${total} new requests. Most urgent: ${need}`,
    people: (n: number) => (n === 1 ? '1 person' : `${n} people`),
    noBarangay: 'Barangay unknown',
    on: {
      title: 'Notifications are on',
      body: 'New help requests show up like this, also when the app is closed.',
    },
    signedOut: {
      title: 'You are signed out',
      body: 'Sign in again to be told about new requests.',
    },
  },
  tl: {
    need: {
      rescue: 'Rescue',
      medical: 'Medikal',
      food_water: 'Pagkain o tubig',
      shelter: 'Matutuluyan',
      other: 'Iba pa',
    },
    one: (need: string) => `Bagong request: ${need}`,
    many: (total: number, need: string) => `${total} bagong request. Pinaka-agaran: ${need}`,
    people: (n: number) => `${n} tao`,
    noBarangay: 'Hindi alam ang barangay',
    on: {
      title: 'Nakabukas na ang notifications',
      body: 'Ganito lalabas ang mga bagong request, kahit nakasara ang app.',
    },
    signedOut: {
      title: 'Naka-sign out ka',
      body: 'Mag-sign in ulit para masabihan ka tungkol sa mga bagong request.',
    },
  },
} satisfies Record<UiLanguage, { need: Record<HelpRequestType, string> } & Record<string, unknown>>;

export type NewRequest = {
  id: string;
  refCode: number;
  type: HelpRequestType;
  peopleCount: number;
  barangayName: string | null;
};

/** `requests`: the most urgent first. */
export function newRequestNotice(language: UiLanguage, requests: NewRequest[]): PushNotice {
  const text = TEXT[language];
  const [first] = requests as [NewRequest, ...NewRequest[]];
  const need = text.need[first.type];
  const alone = requests.length === 1;
  return {
    title: alone ? text.one(need) : text.many(requests.length, need),
    body: [
      first.barangayName ?? text.noBarangay,
      text.people(first.peopleCount),
      `#${first.refCode}`,
    ].join(' · '),
    tag: 'new-request',
    path: alone ? `/staff/requests/${first.id}` : '/staff',
  };
}

export function signedOutNotice(language: UiLanguage): PushNotice {
  return { ...TEXT[language].signedOut, tag: 'signed-out', path: '/staff' };
}

export function turnedOnNotice(language: UiLanguage): PushNotice {
  return { ...TEXT[language].on, tag: 'turned-on', path: '/staff' };
}
