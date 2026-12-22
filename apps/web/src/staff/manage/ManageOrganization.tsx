import { useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleCheck, Save } from 'lucide-react';
import { normalizePhMobile } from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import { useReference } from '../../hooks/useReference';
import { onlyChanges, updateOrganization } from '../../lib/admin';
import { Field, PageTitle, card, focusFirstError, primaryButton, useErrorMessage } from '../ui';

/**
 * The LGU's name (shown to residents), the number residents text when there is no data, and how
 * to reach the Data Protection Officer (shown in the privacy notice, as the Data Privacy Act asks).
 */
export default function ManageOrganization() {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const { meta } = useReference();
  const org = meta?.org;
  const [name, setName] = useState('');
  const [smsNumber, setSmsNumber] = useState('');
  const [privacyContact, setPrivacyContact] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'name' | 'sms', string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  // Fill the form once the saved copy has been read from the phone, and again only if it changes
  // (not on every new object with the same values).
  const savedName = org?.name;
  const savedSms = org?.smsNumber;
  const savedPrivacy = org?.privacyContact;
  useEffect(() => {
    if (savedName === undefined) return;
    // eslint-disable-next-line react/set-state-in-effect -- the copy arrives after the first render
    setName(savedName);
    setSmsNumber(savedSms ?? '');
    setPrivacyContact(savedPrivacy ?? '');
  }, [savedName, savedSms, savedPrivacy]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!org) return;
    const next: typeof errors = {};
    if (!name.trim()) next.name = t('manage.required');
    if (smsNumber.trim() && !normalizePhMobile(smsNumber)) next.sms = t('profile.phoneInvalid');
    setErrors(next);
    if (Object.keys(next).length > 0) return focusFirstError(event.currentTarget);
    setBusy(true);
    setFailure(null);
    setSaved(false);
    try {
      const input = {
        name: name.trim(),
        smsNumber: smsNumber.trim() || null,
        privacyContact: privacyContact.trim() || null,
      };
      const changes = onlyChanges(input, { ...org, privacyContact: org.privacyContact ?? null });
      if (changes) await updateOrganization(changes);
      setSaved(true);
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-5">
      <PageTitle
        back={{ to: '/staff/manage', label: t('manage.title') }}
        title={t('manage.orgTitle')}
      />
      {saved && (
        <Alert tone="success" icon={CircleCheck}>
          {t('manage.saved')}
        </Alert>
      )}
      <form onSubmit={submit} noValidate className={`${card} flex flex-col gap-4`}>
        <Field label={t('manage.orgName')} hint={t('manage.orgNameHint')} error={errors.name}>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={120}
            aria-invalid={Boolean(errors.name)}
            className={inputClass}
          />
        </Field>
        <Field label={t('manage.smsNumber')} hint={t('manage.smsNumberHint')} error={errors.sms}>
          <input
            type="tel"
            inputMode="tel"
            value={smsNumber}
            onChange={(e) => setSmsNumber(e.target.value)}
            aria-invalid={Boolean(errors.sms)}
            className={inputClass}
          />
        </Field>
        <Field label={t('manage.privacyContact')} hint={t('manage.privacyContactHint')}>
          <textarea
            value={privacyContact}
            onChange={(e) => setPrivacyContact(e.target.value)}
            maxLength={200}
            rows={2}
            className={`${inputClass} py-2`}
          />
        </Field>
        {failure && <p className="text-base font-medium text-chart">{failure}</p>}
        <button type="submit" disabled={busy || !org} className={primaryButton}>
          <Save aria-hidden="true" className="size-5" />
          {t('manage.save')}
        </button>
      </form>
    </div>
  );
}
