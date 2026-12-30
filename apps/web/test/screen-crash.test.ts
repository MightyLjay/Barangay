import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Layout } from '../src/components/Layout';
import { ScreenCrash } from '../src/components/ScreenCrash';
import { all, button, pageText, until } from './screen';

let broken = true;
function Centers() {
  if (broken) throw new Error('a damaged record');
  return createElement('h2', null, 'The centers');
}

let root: Root;
let page: HTMLElement;
let router: ReturnType<typeof createMemoryRouter>;
beforeEach(() => {
  broken = true;
  vi.spyOn(console, 'error').mockImplementation(() => {}); // React reports the crash there
  page = document.body.appendChild(document.createElement('div'));
  router = createMemoryRouter(
    [
      {
        element: createElement(Layout),
        children: [
          { path: '/centers', element: createElement(Centers) },
          { path: '/hotlines', element: createElement('h2', null, 'The hotlines') },
        ],
      },
    ],
    { initialEntries: ['/centers'] },
  );
  root = createRoot(page);
  root.render(createElement(RouterProvider, { router }));
});
afterEach(() => {
  root.unmount();
  page.remove();
  vi.restoreAllMocks();
});

const says = () => pageText().includes('This screen stopped working');

it('a screen that fails says so; the menu and 911 stay, and "Try again" draws it again', async () => {
  await until(() => expect(says()).toBe(true));
  expect(all('nav a', 'Hotlines').length).toBeGreaterThan(0);
  expect(all('a[href="tel:911"]', /911/).length).toBeGreaterThan(0);
  expect(all('main a', 'Request help')).toHaveLength(1);

  button('Try again').click(); // still broken
  await until(() => expect(says()).toBe(true));
  broken = false;
  button('Try again').click();
  await until(() => expect(pageText()).toContain('The centers'));
  expect(says()).toBe(false);
});

it('another screen opens as always after one that failed', async () => {
  await until(() => expect(says()).toBe(true));
  await router.navigate('/hotlines');
  await until(() => expect(pageText()).toContain('The hotlines'));
  expect(says()).toBe(false);
});

it('a staff screen that fails brings 911 with the message', async () => {
  router.dispose();
  root.unmount();
  root = createRoot(page);
  router = createMemoryRouter([
    { path: '/', element: createElement(ScreenCrash, null, createElement(Centers)) },
  ]);
  root.render(createElement(RouterProvider, { router }));
  await until(() => expect(says()).toBe(true));
  expect(all('[role=alert] a[href="tel:911"]', /911/)).toHaveLength(1);
  broken = false;
  button('Try again').click();
  await until(() => expect(pageText()).toContain('The centers'));
});
