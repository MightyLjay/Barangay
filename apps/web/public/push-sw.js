/*
 * Notifications for responders, also while the app is closed. The service worker loads this file
 * (vite.config.ts, importScripts). The server writes the texts (apps/api/src/push/texts.ts).
 */
/* oxlint-disable unicorn/require-post-message-target-origin -- a client has no such argument */
const appPages = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });

/** Which of the open pages is a staff screen: only those answer (src/staff/request/push.ts). */
async function findStaffPage() {
  const answers = (await appPages()).map(
    (page) =>
      new Promise((resolve) => {
        const { port1, port2 } = new MessageChannel();
        port1.addEventListener('message', () => resolve(page));
        port1.start();
        setTimeout(resolve, 700); // a page the phone has put to sleep doesn't answer
        page.postMessage({ type: 'is-staff-screen' }, [port2]);
      }),
  );
  return (await Promise.all(answers)).find(Boolean);
}

self.addEventListener('push', (event) => {
  const { title, body, tag, path } = event.data.json();
  const show = async () => {
    await self.registration.showNotification(title, {
      body,
      tag,
      renotify: true, // sound and vibrate again when it replaces an earlier one
      icon: '/pwa-192x192.png',
      badge: '/badge-96x96.png',
      data: { path },
    });
    // An open list needn't wait for its next refresh.
    for (const page of await appPages()) page.postMessage({ type: 'refresh-requests' });
  };
  event.waitUntil(show());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { path } = event.notification.data;
  const open = async () => {
    const page = await findStaffPage();
    if (!page) return self.clients.openWindow(path);
    await page.focus().catch(() => {}); // refused by some browsers; the page still opens it
    page.postMessage({ type: 'open', path });
  };
  event.waitUntil(open());
});
