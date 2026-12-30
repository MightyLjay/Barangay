import type { TFunction } from 'i18next';
import type { AuditLogEntry } from '@barangay/shared';
import { formatCount, formatPhone } from '../../lib/format';

/** Names for the numbers in the records, from the copy of the lists on this device. */
export type AuditNames = { barangays: Map<number, string>; centers: Map<number, string> };
/** `before` is null when only the change itself is kept, as for a password. */
export type AuditChange = { field: string; before: string | null; after: string };

type Values = Record<string, unknown>;
const values = (record: unknown): Values =>
  record !== null && typeof record === 'object' ? (record as Values) : {};
const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);

/** Words picked by what the record holds, so their keys are only known while running. */
type Words = (key: string, options?: Record<string, unknown>) => string;

/** Where each field has its label. A field that is not here is left to the full record. */
const LABELS: Record<string, string> = {
  name: 'manage.orgName',
  label: 'manage.hotlineLabel',
  number: 'manage.hotlineNumber',
  sortOrder: 'manage.sortOrder',
  kind: 'centersAdmin.kind',
  type: 'manage.incidentType',
  windSignal: 'manage.windSignal',
  barangayId: 'centers.barangayLabel',
  barangayIds: 'manage.userBarangays',
  landmark: 'help.landmark',
  lat: 'centersAdmin.lat',
  lng: 'centersAdmin.lng',
  centerLat: 'centersAdmin.lat',
  centerLng: 'centersAdmin.lng',
  capacity: 'centersAdmin.capacity',
  headcount: 'centersAdmin.headcount',
  status: 'centersAdmin.statusLabel',
  scheduleText: 'centers.schedule',
  availableItemsText: 'centers.items',
  supplies: 'supplies.label',
  contactPhone: 'centersAdmin.contactPhone',
  smsNumber: 'manage.smsNumber',
  privacyContact: 'manage.privacyContact',
  psgcCode: 'manage.auditField.psgc',
  role: 'manage.roleLabel',
  isActive: 'manage.auditField.active',
  archived: 'manage.archived',
};

/** Changes that the action itself already says: a closed emergency's status. */
const SAID_BY_ACTION: Record<string, string[]> = { 'incident.close': ['status'] };

/** What was done, in words. An action this version does not know shows its own name. */
export function auditAction(entry: AuditLogEntry, t: TFunction): string {
  return (t as unknown as Words)(`manage.auditDid.${entry.action}`, { defaultValue: entry.action });
}

/** What it was done to: the name of a center or an account, the text of an alert. */
export function auditSubject(entry: AuditLogEntry, names: AuditNames): string | null {
  const after = values(entry.after);
  const before = values(entry.before);
  if (entry.action === 'auth.login_failed') return text(after.email);
  if (entry.entityType === 'facility') {
    return text(after.name) ?? names.centers.get(Number(entry.entityId)) ?? null;
  }
  return (
    text(after.name) ??
    text(before.name) ??
    text(after.label) ??
    text(before.label) ??
    text(after.bodyEn)
  );
}

/** Each field that is not what it was. Only for changes: what was added is named, not listed. */
export function auditChanges(
  entry: AuditLogEntry,
  names: AuditNames,
  translate: TFunction,
  language: string,
): AuditChange[] {
  const t = translate as unknown as Words;
  const before = values(entry.before);
  const after = values(entry.after);
  const said = SAID_BY_ACTION[entry.action] ?? [];

  function show(field: string, value: unknown): string {
    if (field === 'barangayId') {
      return value === null ? t('manage.wholeLgu') : (names.barangays.get(Number(value)) ?? '?');
    }
    if (value === null || value === undefined || value === '') return t('manage.auditEmpty');
    if (field === 'barangayIds' && Array.isArray(value)) {
      return (
        value.map((id) => names.barangays.get(Number(id)) ?? '?').join(', ') ||
        t('manage.noBarangaysAssigned')
      );
    }
    if (field === 'supplies' && Array.isArray(value)) {
      const levels = value
        .map(values)
        .map(({ item, level }) => `${t(`supplies.item.${item}`)}: ${t(`supplies.level.${level}`)}`);
      return levels.join(', ') || t('manage.auditEmpty');
    }
    if (field === 'kind') return t(`dashboard.kind.${value}`);
    if (field === 'type') return t(`incident.type.${value}`);
    if (field === 'status') return t(`centers.status.${value}`);
    if (field === 'role') return t(`manage.role.${value}`);
    if (field === 'windSignal') return t('windSignal.tag', { n: value });
    if (field === 'capacity' || field === 'headcount') return formatCount(Number(value), language);
    if (field === 'contactPhone' || field === 'smsNumber') return formatPhone(String(value));
    if (typeof value === 'boolean') return t(value ? 'manage.auditYes' : 'manage.auditNo');
    return String(value);
  }

  const changes: AuditChange[] = Object.keys(LABELS)
    .filter((field) => field in before && field in after && !said.includes(field))
    .filter((field) => JSON.stringify(before[field]) !== JSON.stringify(after[field]))
    .map((field) => ({
      field: t(LABELS[field]!),
      before: show(field, before[field]),
      after: show(field, after[field]),
    }));
  if (after.passwordChanged === true) {
    changes.push({
      field: t('manage.auditField.password'),
      before: null,
      after: t('manage.auditField.passwordChanged'),
    });
  }
  return changes;
}
