/**
 * The browsers' own push services: the only addresses a notification is ever sent to. The phone
 * says where its notifications go, so without this list a caller could make the server send
 * requests anywhere, also inside its own network.
 */
const PUSH_SERVICES = [
  /^fcm\.googleapis\.com$/, // Chrome, Edge on Android, Samsung Internet, Opera, Brave
  /^[\w-]+\.push\.services\.mozilla\.com$/, // Firefox
  /^[\w-]+\.push\.apple\.com$/, // Safari, iPhone and iPad
  /^[\w-]+\.notify\.windows\.com$/, // Edge on Windows
];

export function isPushService(address: string): boolean {
  const url = URL.parse(address);
  return (
    url !== null &&
    url.protocol === 'https:' &&
    url.port === '' &&
    url.username === '' &&
    url.password === '' &&
    PUSH_SERVICES.some((service) => service.test(url.hostname))
  );
}
