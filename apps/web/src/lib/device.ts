import { db, type DeviceIdentity } from './db';

/** 32 random bytes, base64url — the phone's half of the device token. */
function newSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');
}

/**
 * This phone's identity, created on first use. Call inside a transaction that includes
 * `db.device` when it is part of a larger write.
 */
export async function ensureDevice(): Promise<DeviceIdentity> {
  return (await db.device.get('me')) ?? renewDevice();
}

/** A new identity, replacing any this phone has. Same transaction rule as `ensureDevice`. */
export async function renewDevice(): Promise<DeviceIdentity> {
  const device: DeviceIdentity = { key: 'me', id: crypto.randomUUID(), secret: newSecret() };
  await db.device.put(device);
  return device;
}

/** The `X-Device-Token` header, or nothing if this phone has never needed an identity. */
export async function deviceHeader(): Promise<Record<string, string>> {
  const device = await db.device.get('me');
  return device ? { 'x-device-token': `${device.id}.${device.secret}` } : {};
}

/** The identity (its id) that these headers prove. */
export function sentAs(headers: Record<string, string>): string | undefined {
  return headers['x-device-token']?.split('.')[0];
}
