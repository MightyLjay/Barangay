import { CircleAlert, CircleCheck, Clock } from 'lucide-react';
import type { DeliveryState } from '../lib/db';

// Honest labels (DESIGN §7): "saved on phone" is never shown as "sent". The icon
// says it too: a clock while it waits on the phone, a green check once it has arrived.
const STYLES: Record<DeliveryState, { icon: typeof Clock; className: string }> = {
  queued: { icon: Clock, className: 'text-ink' },
  sent: { icon: CircleCheck, className: 'text-safe' },
  rejected: { icon: CircleAlert, className: 'text-ink' },
};

export function DeliveryStatus({ state, label }: { state: DeliveryState; label: string }) {
  const { icon: Icon, className } = STYLES[state];
  return (
    <p role="status" className={`flex items-start gap-2 text-base font-bold ${className}`}>
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" strokeWidth={2.25} />
      {label}
    </p>
  );
}

/** Several items sent together: the group is only "sent" when all of them are. */
export function combinedDelivery(states: DeliveryState[]): DeliveryState {
  if (states.includes('rejected')) return 'rejected';
  if (states.includes('queued')) return 'queued';
  return 'sent';
}
