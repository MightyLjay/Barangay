import { createElement } from 'react';
import { expect, it } from 'vitest';
import { ScreenName } from '../src/components/Layout';
import { openScreens, until } from './screen';

it('says the name of a new screen, also when it comes late, and never the count alone', async () => {
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
  const said = () => document.querySelector('[aria-live]')?.textContent;
  document.title = 'Dashboard';
  const { router } = openScreens({ '/*': createElement(ScreenName) }, '/a');
  await until(() => expect(said()).toBe('')); // the browser says the first one itself
  await router.navigate('/b');
  await until(() => expect(said()).toBe('Dashboard'));
  await wait(400);
  document.title = '(2) Centers';
  await until(() => expect(said()).toBe('Centers'));
  document.title = '(3) Centers';
  await wait(400);
  expect(said()).toBe('Centers');
});
