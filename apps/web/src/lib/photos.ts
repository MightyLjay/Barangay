import { PHOTO_MAX_BYTES, PHOTO_MAX_EDGE, PHOTO_MIME } from '@barangay/shared';
import { apiFetch, ApiError, NetworkError } from './api';
import { deviceOnline } from './connectivity';
import { db, type LocalPhoto } from './db';
import { deviceHeader } from './device';
import { backoffDelay, isDue } from './outbox';

/**
 * A photo with a help request (DESIGN §7). Made small on the phone, kept in IndexedDB, and sent
 * only after the request itself has arrived: the request is what matters, the photo helps.
 */

/** Aim for about this much; the server refuses more than PHOTO_MAX_BYTES. */
const TARGET_BYTES = 120_000;
/** A photo on 2G can take half a minute; the default 20 s timeout would cut it off. */
const UPLOAD_TIMEOUT_MS = 90_000;

export type PreparedPhoto = Pick<LocalPhoto, 'bytes' | 'width' | 'height'>;

/** The picked file isn't an image this browser can open (or the phone ran out of memory). */
export class PhotoError extends Error {}

function loadImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file);
  const img = new Image();
  img.src = url;
  // Browsers turn the photo upright (EXIF orientation) when they decode it, so the canvas below
  // gets it the right way up.
  return img
    .decode()
    .then(() => img)
    .catch(() => {
      throw new PhotoError('This photo cannot be opened');
    })
    .finally(() => URL.revokeObjectURL(url));
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new PhotoError('This photo cannot be used'))),
      PHOTO_MIME,
      quality,
    ),
  );
}

/**
 * Shrinks a photo from the camera (often 3–5 MB) to about 100 KB: longest side PHOTO_MAX_EDGE,
 * JPEG. Drawing it again also leaves out the file's hidden details (EXIF), such as where it was
 * taken: the request already says where help is needed, and only what the person typed.
 */
export async function preparePhoto(file: Blob): Promise<PreparedPhoto> {
  const img = await loadImage(file);
  let edge = Math.min(PHOTO_MAX_EDGE, Math.max(img.naturalWidth, img.naturalHeight));
  if (!edge) throw new PhotoError('This photo cannot be opened');

  for (;;) {
    const scale = edge / Math.max(img.naturalWidth, img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new PhotoError('This photo cannot be used');
    // White under any transparent parts (a screenshot), since JPEG has no transparency.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(img, 0, 0, canvas.width, canvas.height);

    for (const quality of [0.72, 0.6, 0.5, 0.4]) {
      const blob = await toJpeg(canvas, quality);
      if (blob.size <= TARGET_BYTES || (quality === 0.4 && blob.size <= PHOTO_MAX_BYTES)) {
        return { bytes: await blob.arrayBuffer(), width: canvas.width, height: canvas.height };
      }
    }
    // A very busy picture: make it smaller and try again.
    edge = Math.round(edge * 0.75);
    if (edge < 240) throw new PhotoError('This photo cannot be made small enough');
  }
}

let retryTimer: number | undefined;
function scheduleRetry(at: number) {
  window.clearTimeout(retryTimer);
  retryTimer = window.setTimeout(() => void sendPhotos(), Math.max(1000, at - Date.now()));
}

let sending: Promise<void> | null = null;
let askedAgain = false;

/**
 * Sends every photo whose request has arrived. Concurrent calls share the pass in progress, which
 * then looks once more: another request may have arrived during a slow upload.
 */
export function sendPhotos(): Promise<void> {
  askedAgain = true;
  sending ??= (async () => {
    try {
      while (askedAgain) {
        askedAgain = false;
        await doSend();
      }
    } finally {
      sending = null;
    }
  })();
  return sending;
}

async function doSend(): Promise<void> {
  if (!deviceOnline()) return;
  const waiting = await db.photos.where('state').equals('pending').toArray();
  for (const photo of waiting) {
    const request = await db.helpRequests.get(photo.helpRequestId);
    if (!request) {
      await db.photos.delete(photo.helpRequestId); // the request was erased from this phone
      continue;
    }
    if (request.delivery === 'rejected') {
      await db.photos.update(photo.helpRequestId, { state: 'rejected', reason: 'request' });
      continue;
    }
    if (request.delivery !== 'sent') continue; // goes after its request arrives
    if (!isDue(photo.nextAttemptAt)) {
      scheduleRetry(photo.nextAttemptAt);
      continue;
    }

    try {
      await apiFetch(`/residents/me/help-requests/${photo.helpRequestId}/photo`, {
        method: 'PUT',
        headers: { ...(await deviceHeader()), 'content-type': PHOTO_MIME },
        body: photo.bytes,
        timeoutMs: UPLOAD_TIMEOUT_MS,
      });
      await db.photos.update(photo.helpRequestId, { state: 'sent', reason: undefined });
    } catch (error) {
      const retryable =
        error instanceof NetworkError ||
        (error instanceof ApiError && (error.status >= 500 || error.status === 429));
      if (!retryable) {
        // Refused for good (too big, not a photo, not this phone's request): keep it on the
        // phone, shown as not sent, rather than retry forever.
        const reason = error instanceof ApiError ? error.code : 'error';
        await db.photos.update(photo.helpRequestId, { state: 'rejected', reason });
        continue;
      }
      const attempts = photo.attempts + 1;
      const next = Date.now() + backoffDelay(attempts);
      await db.photos.update(photo.helpRequestId, { attempts, nextAttemptAt: next });
      scheduleRetry(next);
      return; // no signal: the other photos would fail the same way
    }
  }
}
