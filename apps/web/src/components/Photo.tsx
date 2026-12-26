import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Camera, LoaderCircle, X } from 'lucide-react';
import { PHOTO_MIME } from '@barangay/shared';
import { preparePhoto, type PreparedPhoto } from '../lib/photos';
import { BUTTON_OUTLINE, FieldError } from './Field';
import { hintClass } from './formStyles';

function toBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = '';
  // In slices: one call with 100,000 arguments would overflow the stack on some phones.
  for (let i = 0; i < view.length; i += 0x8000) {
    binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/**
 * A `data:` address for a photo's bytes (about 100 KB), worked out while rendering: nothing to
 * create or release afterwards. The site's security policy allows `data:` images, so a photo is
 * shown without going anywhere.
 */
export function usePhotoUrl(bytes: ArrayBuffer | null | undefined): string | null {
  return useMemo(() => (bytes ? `data:${PHOTO_MIME};base64,${toBase64(bytes)}` : null), [bytes]);
}

/**
 * Request Help's optional photo. One button opens the phone's own chooser (camera or gallery);
 * the photo is made small right away, so what the person sees is what will be sent.
 */
export function PhotoPicker({
  value,
  onChange,
  onBusyChange,
}: {
  value: PreparedPhoto | null;
  onChange: (photo: PreparedPhoto | null) => void;
  onBusyChange: (busy: boolean) => void;
}) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const url = usePhotoUrl(value?.bytes);

  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    onBusyChange(true);
    setFailed(false);
    try {
      onChange(await preparePhoto(file));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      onBusyChange(false);
      // Picking the same file again should still count as a choice.
      if (input.current) input.current.value = '';
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => void pick(e.target.files?.[0])}
      />
      {value && url && (
        <figure className="flex flex-wrap items-end gap-3">
          <img
            src={url}
            width={value.width}
            height={value.height}
            alt={t('help.photoAlt')}
            className="h-40 w-auto max-w-full rounded-md bg-wash object-contain"
          />
          <figcaption className="flex flex-col gap-2">
            <span className={hintClass}>
              {t('help.photoAdded', {
                size: Math.max(1, Math.round(value.bytes.byteLength / 1000)),
              })}
            </span>
            <button
              type="button"
              onClick={() => onChange(null)}
              className={`${BUTTON_OUTLINE} min-h-11 self-start px-4`}
            >
              <X aria-hidden="true" className="size-5" />
              {t('help.photoRemove')}
            </button>
          </figcaption>
        </figure>
      )}
      <button
        type="button"
        onClick={() => input.current?.click()}
        disabled={busy}
        className={`${BUTTON_OUTLINE} min-h-14 sm:self-start`}
      >
        {busy ? (
          <LoaderCircle aria-hidden="true" className="size-6 motion-safe:animate-spin" />
        ) : (
          <Camera aria-hidden="true" className="size-6" />
        )}
        {busy ? t('help.photoPreparing') : value ? t('help.photoChange') : t('help.photoAdd')}
      </button>
      <div role="status">{failed && <FieldError>{t('help.photoFailed')}</FieldError>}</div>
    </div>
  );
}
