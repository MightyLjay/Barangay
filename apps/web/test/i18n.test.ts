import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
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
    // English uses "_one" for 1 only, so it may leave the number out. Tagalog also uses it for 2,
    // 3, 5, 7 and more, so there it needs everything the English "_other" has.
    const model = (key: string) => source[key.replace(/_one$/, '_other')] ?? source[key]!;
    expect(new Intl.PluralRules('tl').select(3)).toBe('one');
    const different = Object.keys(source).filter(
      (key) => String(blanks(model(key))) !== String(blanks(translated[key] ?? '')),
    );
    expect(different).toEqual([]);
  });
});

it('the front page quotes the same test counts as the README, in both languages', () => {
  const readme = readFileSync(resolve(import.meta.dirname, '../../../README.md'), 'utf8');
  const [, api] = /\*\*(\d+) API tests\*\*/.exec(readme)!;
  const [, browser, runs] = /\*\*(\d+) end-to-end tests, (\d+) runs\*\*/.exec(readme)!;
  for (const copy of [showcaseEn, showcaseTl]) {
    const page = flatten(copy);
    const quoted = (name: string) =>
      Object.entries(page).find(([key]) => key.split('.').at(-1) === name)![1];
    expect(quoted('reading2Value')).toMatch(new RegExp(`^${api} `));
    expect(quoted('reading3Value')).toMatch(new RegExp(`^${browser} `));
    expect(quoted('reading3Conditions')).toContain(`(${runs} `);
  }
});
