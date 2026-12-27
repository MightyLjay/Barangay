import { createElement } from 'react';
import { expect, it } from 'vitest';
import { PwaStatus } from '../src/components/PwaStatus';
import { openScreens, pageText, until } from './screen';

const NEW_VERSION = 'A new version is available.';

// A new version has just been downloaded: see pwa-register.ts.
it('offers a new version only once someone is done asking for help', async () => {
  const screen = (name: string) => [createElement(PwaStatus, { key: 'pwa' }), name];
  const { router } = openScreens(
    {
      '/help': createElement('div', null, screen('Questions')),
      '/help/:id': createElement('div', null, screen('Request')),
    },
    '/help',
  );
  await until(() => expect(pageText()).toContain('Questions'));
  expect(pageText()).not.toContain(NEW_VERSION);

  await router.navigate('/help/1');
  await until(() => expect(pageText()).toContain(NEW_VERSION));
});
