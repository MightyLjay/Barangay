import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { inputClass } from '../../components/formStyles';
import { sendStaffEvent } from '../../lib/staff';
import { Field, primaryButton, secondaryButton, useSaveOnPhone } from '../ui';

/** Closing a request without resolving it (a reason is required), and notes. Both work offline. */
export function CloseAndNotes({ requestId, open }: { requestId: string; open: boolean }) {
  const { t } = useTranslation();
  const [closing, setClosing] = useState(false);
  const [reason, setReason] = useState('');
  const [reasonError, setReasonError] = useState(false);
  const [note, setNote] = useState('');
  const [noteSaved, setNoteSaved] = useState(false);
  const reasonBox = useRef<HTMLTextAreaElement>(null);
  const closingOnPhone = useSaveOnPhone();
  const noteOnPhone = useSaveOnPhone();
  /** A double click must not save the same thing twice. */
  const saving = useRef(false);

  async function once(save: () => Promise<void>) {
    if (saving.current) return;
    saving.current = true;
    try {
      await save();
    } finally {
      saving.current = false;
    }
  }

  function stopClosing() {
    setClosing(false);
    setReason('');
    setReasonError(false);
  }

  async function closeRequest() {
    if (!reason.trim()) {
      setReasonError(true);
      reasonBox.current?.focus();
      return;
    }
    const change = { toStatus: 'cancelled' } as const;
    if (await closingOnPhone.save(() => sendStaffEvent(requestId, change, reason.trim())))
      stopClosing();
  }

  async function saveNote() {
    if (!note.trim()) return;
    if (!(await noteOnPhone.save(() => sendStaffEvent(requestId, { note: note.trim() })))) return;
    setNote('');
    setNoteSaved(true);
  }

  return (
    <section className="flex flex-col gap-3">
      {open ? (
        closing ? (
          <div className="flex flex-col gap-2 rounded-md border border-rule bg-white p-3">
            <Field
              label={t('staff.closeReason')}
              hint={t('staff.closeReasonHint')}
              error={reasonError ? t('staff.closeReasonMissing') : undefined}
            >
              <textarea
                ref={reasonBox}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  setReasonError(false);
                }}
                maxLength={500}
                rows={2}
                aria-invalid={reasonError}
                className={`${inputClass} py-2`}
              />
            </Field>
            {closingOnPhone.notSaved}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void once(closeRequest)}
                className={`${primaryButton} flex-1`}
              >
                {t('staff.closeConfirm')}
              </button>
              <button
                type="button"
                onClick={stopClosing}
                className={`${secondaryButton} flex-1 border-rule`}
              >
                {t('staff.cancel')}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setClosing(true)}
            className={`${secondaryButton} self-start border-rule text-chart-2`}
          >
            {t('staff.closeWithout')}
          </button>
        )
      ) : (
        <p className="text-base text-chart-2">{t('staff.finalHint')}</p>
      )}

      <label className="flex flex-col gap-1 text-base font-semibold">
        {t('staff.noteHeading')}
        <textarea
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            setNoteSaved(false);
          }}
          placeholder={t('staff.notePlaceholder')}
          maxLength={500}
          rows={2}
          className={`${inputClass} py-2 font-normal`}
        />
      </label>
      {noteOnPhone.notSaved}
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={() => void once(saveNote)}
          disabled={!note.trim()}
          className={secondaryButton}
        >
          {t('staff.saveNote')}
        </button>
        {noteSaved && <span className="text-base text-sea">{t('staff.noteSaved')}</span>}
      </div>
    </section>
  );
}
