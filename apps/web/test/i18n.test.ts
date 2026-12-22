import { describe, expect, it } from 'vitest';
import en from '../src/i18n/en.json';
import tl from '../src/i18n/tl.json';
import staffEn from '../src/i18n/staff.en.json';
import staffTl from '../src/i18n/staff.tl.json';
import showcaseEn from '../src/i18n/showcase.en.json';
import showcaseTl from '../src/i18n/showcase.tl.json';

/** { "help.send": "Send" } from nested JSON. */
function flatten(value: unknown, path = ''): Record<string, string> {
  if (typeof value === 'string') return { [path]: value };
  return Object.assign(
    {},
    ...Object.entries(value as object).map(([key, item]) =>
      flatten(item, path ? `${path}.${key}` : key),
    ),
  ) as Record<string, string>;
}
const blanks = (text: string) => [...text.matchAll(/{{\s*(\w+)/g)].map((m) => m[1]).sort();

describe.each([
  ['resident screens', en, tl],
  ['staff screens', staffEn, staffTl],
  ['portfolio page', showcaseEn, showcaseTl],
])('Tagalog for the %s', (_name, english, tagalog) => {
  const source = flatten(english);
  const translated = flatten(tagalog);

  it('has every text, and nothing extra', () => {
    expect(Object.keys(translated).sort()).toEqual(Object.keys(source).sort());
  });

  it('leaves no text empty', () => {
    const empty = Object.entries(translated).filter(([, text]) => !text.trim());
    expect(empty).toEqual([]);
  });

  it('fills in the same names and numbers as the English', () => {
    const different = Object.keys(source).filter(
      (key) => String(blanks(source[key]!)) !== String(blanks(translated[key] ?? '')),
    );
    expect(different).toEqual([]);
  });
});
