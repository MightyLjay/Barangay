import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldError } from '../../components/Field';
import { CircleCheck, Save } from 'lucide-react';
import { normalizePhMobile } from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import { useConnectivity } from '../../hooks/useConnectivity';
import { useReference } from '../../hooks/useReference';
import { onlyChanges, updateOrganization } from '../../lib/admin';
import { refreshReference } from '../../lib/sync';
import {
  Field,
  Loading,
  PageTitle,
  card,
  focusFirstError,
  primaryButton,
  useErrorMessage,
} from '../ui';
import { useEdits } from './useEdits';

/**
 * The LGU's name (shown to residents), the number residents text when there is no data, and how
 * to reach the Data Protection Officer (shown in the privacy notice, as the Data Privacy Act asks).
 */
export default function ManageOrganization() {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const { meta } = useReference();
  const online = useConnectivity();
  const org = meta?.org;
  const { form, edit, clear } = useEdits({
    name: org?.name ?? '',
    smsNumber: org?.smsNumber ?? '',
    privacyContact: org?.privacyContact ?? '',
  });
  const [errors, setErrors] = useState<Partial<Record<'name' | 'sms', string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!org) return;
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = t('manage.required');
    if (form.smsNumber.trim() && !normalizePhMobile(form.smsNumber))
      next.sms = t('profile.phoneInvalid');
    setErrors(next);
    if (Object.keys(next).length > 0) return focusFirstError(event.currentTarget);
    setBusy(true);
    setFailure(null);
    setSaved(false);
    try {
      const input = {
        name: form.name.trim(),
        smsNumber: form.smsNumber.trim() || null,
        privacyContact: form.privacyContact.trim() || null,
      };
      const changes = onlyChanges(input, { ...org, privacyContact: org.privacyContact ?? null });
      if (changes) await updateOrganization(changes);
      // Nothing to send, but another admin may have changed it since this copy was downloaded.
      else void refreshReference({ force: true });
      clear();
      setSaved(true);
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <PageTitle
        back={{ to: '/staff/manage', label: t('manage.title') }}
        title={t('manage.orgTitle')}
      />
      {saved && (
        <Alert tone="success" icon={CircleCheck}>
          {t('manage.saved')}
        </Alert>
      )}
      {/* Empty fields would read as details nobody has filled in. */}
      {!org &&
        (online ? <Loading /> : <p className="text-base text-ink-2">{t('staff.needsInternet')}</p>)}
      <form
        onSubmit={submit}
        noValidate
        hidden={!org}
        className={`${card} flex max-w-4xl flex-col gap-5`}
      >
        <Field label={t('manage.orgName')} hint={t('manage.orgNameHint')} error={errors.name}>
          <input
            value={form.name}
            onChange={(e) => edit({ name: e.target.value })}
            maxLength={120}
            aria-invalid={Boolean(errors.name)}
            className={inputClass}
          />
        </Field>
        <Field label={t('manage.smsNumber')} hint={t('manage.smsNumberHint')} error={errors.sms}>
          <input
            type="tel"
            inputMode="tel"
            value={form.smsNumber}
            onChange={(e) => edit({ smsNumber: e.target.value })}
            aria-invalid={Boolean(errors.sms)}
            className={inputClass}
          />
        </Field>
        <Field label={t('manage.privacyContact')} hint={t('manage.privacyContactHint')}>
          <textarea
            value={form.privacyContact}
            onChange={(e) => edit({ privacyContact: e.target.value })}
            maxLength={200}
            rows={2}
            className={`${inputClass} py-2`}
          />
        </Field>
        {failure && <FieldError>{failure}</FieldError>}
        <button type="submit" disabled={busy || !org} className={primaryButton}>
          <Save aria-hidden="true" className="size-5" />
          {t('manage.save')}
        </button>
      </form>
    </div>
  );
}
