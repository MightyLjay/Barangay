import { createElement } from 'react';
import { expect, it } from 'vitest';
import { lazyScreen } from '../src/components/LazyScreen';
import { all, openScreens, pageText, until } from './screen';

it('a screen that is still being downloaded says so', async () => {
  let arrive = () => {};
  const Centers = lazyScreen(
    () =>
      new Promise((resolve) => {
        arrive = () => resolve({ default: () => createElement('h2', null, 'Centers') });
      }),
  );
  openScreens({ '/': createElement(Centers) }, '/');
  await until(() => expect(all('[role=status]', 'Loading…')).toHaveLength(1));
  arrive();
  await until(() => expect(pageText()).toBe('Centers'));
});
