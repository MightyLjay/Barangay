/*
 * Keeps the responders' screens on a phone that uses them, so the request list opens without a
 * signal. They are not saved with the rest of the app: residents on 2G never download them. The
 * service worker loads this file (vite.config.ts, importScripts), after `staff-files.js`, where the
 * build writes the names of this release's files (staff-files.ts).
 */
const STAFF_CACHE = 'staff-screens'; // where the service worker looks for them (vite.config.ts)

async function keepStaffScreens() {
  const cache = await caches.open(STAFF_CACHE);
  await Promise.all(
    self.STAFF_FILES.map(
      async (file) => (await cache.match(file, { ignoreVary: true })) ?? cache.add(file),
    ),
  );
}

// On the first visit the page has its files before there is a service worker to keep them.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'keep-staff-screens') return;
  event.waitUntil(keepStaffScreens().catch(() => {})); // no signal: the next visit asks again
});

// A new release has new files. A responder's phone gets them together with the rest of it: if one
// can't be had, the release before stays, with all its screens.
self.addEventListener('install', (event) => {
  event.waitUntil(caches.has(STAFF_CACHE).then((used) => used && keepStaffScreens()));
});
