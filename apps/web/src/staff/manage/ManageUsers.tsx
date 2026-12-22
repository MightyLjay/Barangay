import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { CircleCheck, Pencil, Plus, Save } from 'lucide-react';
import { STAFF_ROLES, type StaffRole, type StaffUser } from '@barangay/shared';
import { Alert } from '../../components/Alert';
import { inputClass } from '../../components/formStyles';
import { useReference } from '../../hooks/useReference';
import { createUser, fetchUsers, onlyChanges, updateUser } from '../../lib/admin';
import { useStaffSession } from '../hooks';
import {
  Field,
  LoadProblem,
  PageTitle,
  card,
  focusFirstError,
  linkButton,
  primaryButton,
  secondaryButton,
  useErrorMessage,
  useFocusOnOpen,
  useServerData,
} from '../ui';

const MIN_PASSWORD = 10;

/** Who can sign in. Accounts are never deleted (the audit log points at them) — only deactivated. */
export default function ManageUsers() {
  const { t } = useTranslation();
  const { barangays } = useReference();
  const list = useServerData(fetchUsers, []);
  const [editing, setEditing] = useState<StaffUser | 'new' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const scopeText = (user: StaffUser) =>
    user.role === 'admin'
      ? t('staff.scopeAll')
      : barangays
          .filter((b) => user.barangayIds.includes(b.id))
          .map((b) => b.name)
          .join(', ') || t('manage.noBarangaysAssigned');

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5">
      <PageTitle
        back={{ to: '/staff/manage', label: t('manage.title') }}
        title={t('manage.usersTitle')}
        hint={t('manage.usersLongHint')}
        actions={
          editing === null && (
            <button type="button" onClick={() => setEditing('new')} className={primaryButton}>
              <Plus aria-hidden="true" className="size-5" />
              {t('manage.addUser')}
            </button>
          )
        }
      />
      {notice && (
        <Alert tone="success" icon={CircleCheck}>
          {notice}
        </Alert>
      )}
      {list.error != null && <LoadProblem error={list.error} onRetry={() => void list.reload()} />}

      {editing !== null && (
        <UserForm
          key={editing === 'new' ? 'new' : editing.id}
          user={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={(message) => {
            setEditing(null);
            setNotice(message);
            void list.reload();
          }}
        />
      )}

      <ul className="flex flex-col rounded-md border border-rule bg-white">
        {(list.data ?? []).map((user) => (
          <li
            key={user.id}
            className="flex min-h-16 items-center gap-3 border-b border-rule px-4 py-2 last:border-0"
          >
            <div className="min-w-0 flex-1">
              <p
                className={`text-base font-semibold ${user.isActive ? 'text-chart' : 'text-chart-2'}`}
              >
                {user.name} · {t(`manage.role.${user.role}`)}
                {!user.isActive && ` · ${t('manage.inactive')}`}
              </p>
              <p className="truncate text-sm text-chart-2">
                {user.email} · {scopeText(user)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setNotice(null);
                setEditing(user);
              }}
              className={linkButton}
              aria-label={t('centersAdmin.editAria', { name: user.name })}
            >
              <Pencil aria-hidden="true" className="size-5" />
              {t('centersAdmin.edit')}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function UserForm({
  user,
  onCancel,
  onSaved,
}: {
  user: StaffUser | null;
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const form = useFocusOnOpen();
  const { session } = useStaffSession();
  const { barangays } = useReference();
  const [name, setName] = useState(user?.name ?? '');
  const [email, setEmail] = useState(user?.email ?? '');
  const [role, setRole] = useState<StaffRole>(user?.role ?? 'responder');
  const [barangayIds, setBarangayIds] = useState<number[]>(user?.barangayIds ?? []);
  const [isActive, setIsActive] = useState(user?.isActive ?? true);
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Partial<Record<'name' | 'email' | 'password', string>>>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isSelf = user?.id === session?.user.id;

  function toggleBarangay(id: number, on: boolean) {
    setBarangayIds((current) => (on ? [...current, id] : current.filter((x) => x !== id)));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next: typeof errors = {};
    if (!name.trim()) next.name = t('manage.required');
    if (!user && !/^\S+@\S+\.\S+$/.test(email.trim())) next.email = t('manage.emailInvalid');
    if ((!user || password) && password.length < MIN_PASSWORD)
      next.password = t('manage.passwordShort', { count: MIN_PASSWORD });
    setErrors(next);
    if (Object.keys(next).length > 0) return focusFirstError(event.currentTarget);

    setBusy(true);
    setFailure(null);
    try {
      if (user) {
        const changes = onlyChanges({ name: name.trim(), role, barangayIds, isActive }, user);
        if (changes || password) {
          await updateUser(user.id, { ...changes, ...(password ? { password } : {}) });
        }
        onSaved(password ? t('manage.passwordChanged') : t('manage.saved'));
      } else {
        await createUser({ name: name.trim(), email: email.trim(), password, role, barangayIds });
        onSaved(t('manage.userCreated'));
      }
    } catch (err) {
      setFailure(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form ref={form} onSubmit={submit} noValidate className={`${card} flex flex-col gap-4`}>
      <h3 className="text-lg font-bold text-chart">{user ? user.name : t('manage.addUser')}</h3>
      <Field label={t('manage.userName')} error={errors.name}>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={120}
          autoComplete="off"
          aria-invalid={Boolean(errors.name)}
          className={inputClass}
        />
      </Field>
      <Field label={t('staff.email')} error={errors.email}>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          readOnly={Boolean(user)}
          autoComplete="off"
          aria-invalid={Boolean(errors.email)}
          className={`${inputClass} read-only:bg-paper`}
        />
      </Field>
      <Field label={t('manage.roleLabel')} hint={isSelf ? t('manage.selfHint') : undefined}>
        <select
          value={role}
          onChange={(e) => setRole(e.target.value as StaffRole)}
          disabled={isSelf}
          className={inputClass}
        >
          {STAFF_ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`manage.role.${r}`)} — {t(`manage.roleHint.${r}`)}
            </option>
          ))}
        </select>
      </Field>
      {role === 'responder' && (
        <fieldset className="flex flex-col gap-1">
          <legend className="text-base font-semibold text-chart">
            {t('manage.userBarangays')}
          </legend>
          <p className="text-sm text-chart-2">{t('manage.userBarangaysHint')}</p>
          <div className="grid gap-x-4 sm:grid-cols-2">
            {barangays
              .filter((b) => !b.archived || barangayIds.includes(b.id))
              .map((b) => (
                <label key={b.id} className="flex min-h-11 items-center gap-3 text-base">
                  <input
                    type="checkbox"
                    checked={barangayIds.includes(b.id)}
                    onChange={(e) => toggleBarangay(b.id, e.target.checked)}
                    className="size-5 accent-chart"
                  />
                  {b.name}
                </label>
              ))}
          </div>
        </fieldset>
      )}
      <Field
        label={user ? t('manage.newPassword') : t('staff.password')}
        hint={
          user ? t('manage.newPasswordHint') : t('manage.passwordHint', { count: MIN_PASSWORD })
        }
        error={errors.password}
      >
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="new-password"
          aria-invalid={Boolean(errors.password)}
          className={inputClass}
        />
      </Field>
      {user && !isSelf && (
        <label className="flex min-h-11 items-start gap-3 text-base text-chart">
          <input
            type="checkbox"
            checked={!isActive}
            onChange={(e) => setIsActive(!e.target.checked)}
            className="mt-1 size-5 accent-chart"
          />
          <span>
            <span className="font-semibold">{t('manage.deactivate')}</span>
            <span className="block text-sm text-chart-2">{t('manage.deactivateHint')}</span>
          </span>
        </label>
      )}
      {failure && <p className="text-base font-medium text-chart">{failure}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={busy} className={primaryButton}>
          <Save aria-hidden="true" className="size-5" />
          {t('manage.save')}
        </button>
        <button type="button" onClick={onCancel} className={secondaryButton}>
          {t('staff.cancel')}
        </button>
      </div>
    </form>
  );
}
