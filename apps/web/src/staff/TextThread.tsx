import { useCallback, useEffect, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MessageSquareText, Send } from 'lucide-react';
import {
  STAFF_TEXT_MAX,
  countSmsSegments,
  type HelpRequestTextsResponse,
  type SmsMessage,
} from '@barangay/shared';
import { inputClass } from '../components/formStyles';
import { FieldError } from '../components/Field';
import { ApiError, NetworkError } from '../lib/api';
import { intlLocale } from '../lib/format';
import { fetchTexts, sendText } from '../lib/staff';
import { useErrorMessage } from './ui';

const POLL_MS = 30_000;

/**
 * The text conversation behind a request, as a thread: the person's texts on the left in white,
 * what went back to them (automatic replies and staff replies) on the right in the bulletin's
 * sea, as the portfolio page draws outgoing texts. A responder can text the person back from
 * here; it goes out through the same SMS queue as every reply. Online only.
 */
export function TextThread({ requestId, online }: { requestId: string; online: boolean }) {
  const { t, i18n } = useTranslation();
  const errorMessage = useErrorMessage();
  const ids = useId();
  const [data, setData] = useState<HelpRequestTextsResponse | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    if (document.visibilityState !== 'visible') return;
    fetchTexts(requestId).then(setData, () => {
      // Offline or out of scope: keep what is on screen.
    });
  }, [requestId]);

  useEffect(() => {
    if (!online) return;
    load();
    const timer = window.setInterval(load, POLL_MS);
    return () => window.clearInterval(timer);
  }, [online, load]);

  async function send() {
    const text = body.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      setData(await sendText(requestId, text));
      setBody('');
    } catch (err) {
      if (err instanceof NetworkError) {
        // Only the answer may be lost: show the conversation again before anyone sends it twice.
        setError(t('thread.noAnswer'));
        load();
      } else {
        setError(
          err instanceof ApiError && err.code === 'too_many_texts'
            ? t('thread.tooMany')
            : errorMessage(err),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  const time = (iso: string) =>
    new Intl.DateTimeFormat(intlLocale(i18n.language), {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date(iso));
  const texts = countSmsSegments(body.trim()).segments;

  return (
    <section aria-labelledby={`${ids}-title`} className="flex flex-col gap-3">
      <h3
        id={`${ids}-title`}
        className="flex items-center gap-2 border-b-2 border-chart pb-2 font-display text-2xl leading-none uppercase"
      >
        <MessageSquareText aria-hidden="true" className="size-6" />
        {t('thread.title')}
      </h3>

      {!data ? (
        <p className="text-base text-chart-2">
          {online ? t('dashboard.loading') : t('thread.offline')}
        </p>
      ) : data.items.length === 0 ? (
        <p className="text-base text-chart-2">{t('thread.none')}</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {data.items.map((message) => (
            <Bubble key={message.id} message={message} time={time(message.createdAt)} />
          ))}
        </ol>
      )}

      {data &&
        (data.phone ? (
          <div className="flex flex-col gap-2 border-t border-rule pt-3">
            <label htmlFor={`${ids}-reply`} className="text-base font-semibold">
              {t('thread.replyLabel')}
            </label>
            <p id={`${ids}-hint`} className="text-sm text-chart-2">
              {t('thread.replyHint', { phone: data.phone })}
            </p>
            <textarea
              id={`${ids}-reply`}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              maxLength={STAFF_TEXT_MAX}
              rows={3}
              aria-describedby={`${ids}-hint ${ids}-count`}
              className={`${inputClass} py-2`}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span id={`${ids}-count`} className="text-sm text-chart-2 tabular-nums">
                {t('thread.count', { count: body.trim().length, texts })}
              </span>
              <button
                type="button"
                onClick={() => void send()}
                disabled={!online || busy || !body.trim()}
                className="flex min-h-12 items-center justify-center gap-2 rounded-md bg-chart px-4 text-base font-semibold text-white transition-colors duration-150 ease-out hover:bg-chart-2 disabled:opacity-50"
              >
                <Send aria-hidden="true" className="size-5" />
                {busy ? t('thread.sending') : t('thread.send')}
              </button>
            </div>
            {!online && <p className="text-sm text-chart-2">{t('thread.offline')}</p>}
            {error && <FieldError>{error}</FieldError>}
          </div>
        ) : (
          <p className="text-sm text-chart-2">{t('thread.noPhone')}</p>
        ))}
    </section>
  );
}

function Bubble({ message, time }: { message: SmsMessage; time: string }) {
  const { t } = useTranslation();
  const incoming = message.direction === 'in';
  return (
    <li className={`flex flex-col gap-1 ${incoming ? 'items-start' : 'items-end'}`}>
      <span className="sr-only">
        {incoming
          ? t('thread.from', { phone: message.phone })
          : t('thread.to', { phone: message.phone })}
      </span>
      <p
        className={`max-w-[85%] rounded-md px-3 py-2 text-base break-words whitespace-pre-line ${
          incoming
            ? 'rounded-bl-[3px] border border-rule bg-white text-chart'
            : 'rounded-br-[3px] bg-sea text-white'
        }`}
      >
        {message.body}
      </p>
      <span className="text-sm text-chart-2 tabular-nums">
        {time}
        {!incoming && ` · ${t(`thread.status.${message.status}`)}`}
      </span>
    </li>
  );
}
