import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { useAuth } from '@/context/auth';
import { api, errorMessage } from '@/lib/api';
import { formatDate, ROLE_DESCRIPTION, ROLE_LABEL } from '@/lib/format';
import type { StaffMember, StaffRole } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { Card, PageHeader, Pill, Table } from '@/components/ui/Kit';
import { Sheet } from '@/components/ui/Sheet';
import { ErrorState, InlineError, Spinner } from '@/components/ui/Status';

const ROLES = Object.keys(ROLE_LABEL) as StaffRole[];

function NewStaffForm({ onCreated }: { onCreated: () => void }) {
  const [f, setF] = useState({ name: '', email: '', phone: '', role: 'SUPPORT' as StaffRole, password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (f.password.length < 12) return setError('Use at least 12 characters for a staff password.');
    setBusy(true);
    setError(null);
    try {
      await api.post('/admin/staff', { ...f, phone: f.phone || undefined });
      onCreated();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <TextField label="Full name" value={f.name} onChange={set('name')} />
      <TextField label="Work email" type="email" value={f.email} onChange={set('email')} />
      <TextField label="Mobile (optional)" type="tel" value={f.phone} onChange={set('phone')} />
      <SelectField label="Role" value={f.role} onChange={set('role')}>
        {ROLES.map((r) => (
          <option key={r} value={r}>{ROLE_LABEL[r]}: {ROLE_DESCRIPTION[r]}</option>
        ))}
      </SelectField>
      <TextField label="Temporary password" type="password" autoComplete="new-password" value={f.password} onChange={set('password')} hint="At least 12 characters. Share it in person, not by email." />
      <InlineError message={error} />
      <Button type="submit" size="lg" block loading={busy}>Create staff account</Button>
    </form>
  );
}

/** Admins only: create staff, change roles, turn access off. The API refuses changes to your own account. */
export default function StaffPage() {
  const { me } = useAuth();
  const staff = useQuery<{ items: StaffMember[] }>('/admin/staff');
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const update = async (id: string, body: { role?: StaffRole; isActive?: boolean }) => {
    setBusyId(id);
    setError(null);
    try {
      await api.patch(`/admin/staff/${id}`, body);
      staff.reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusyId(null);
    }
  };

  if (staff.status === 'loading' && !staff.data) return <Spinner label="Loading staff" />;
  if (staff.status === 'error') return <ErrorState message={staff.error} onRetry={staff.reload} />;

  return (
    <>
      <PageHeader title="Staff & roles" subtitle="Who can use this portal and what they can do." actions={<Button onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden /> Add staff</Button>} />
      <InlineError message={error} />
      <Table head={['Name', 'Role', 'Access', 'Added', '']}>
        {(staff.data?.items ?? []).map((s) => {
          const self = s.id === me?.user.id;
          return (
            <tr key={s.id}>
              <td className="px-4 py-3">
                <span className="font-semibold">{s.name}</span> {self && <Pill>You</Pill>}
                <span className="block text-xs text-muted">{s.email ?? s.phone}</span>
              </td>
              <td className="px-4 py-3">
                <label className="sr-only" htmlFor={`role-${s.id}`}>Role for {s.name}</label>
                <select
                  id={`role-${s.id}`}
                  value={s.role}
                  disabled={self || busyId === s.id}
                  onChange={(e) => update(s.id, { role: e.target.value as StaffRole })}
                  className="h-9 rounded-full border border-line bg-surface px-3 text-sm disabled:opacity-60"
                >
                  {ROLES.map((r) => (
                    <option key={r} value={r}>{ROLE_LABEL[r]}</option>
                  ))}
                </select>
              </td>
              <td className="px-4 py-3">{s.isActive ? <Pill tone="accent">Active</Pill> : <Pill>Off</Pill>}</td>
              <td className="px-4 py-3 text-muted">{formatDate(s.createdAt)}</td>
              <td className="px-4 py-3 text-right">
                {!self && (
                  <Button variant={s.isActive ? 'ghost' : 'secondary'} size="sm" loading={busyId === s.id} onClick={() => update(s.id, { isActive: !s.isActive })}>
                    {s.isActive ? 'Turn off access' : 'Restore access'}
                  </Button>
                )}
              </td>
            </tr>
          );
        })}
      </Table>
      <Card title="What each role can do" className="mt-4">
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          {ROLES.map((r) => (
            <div key={r}>
              <dt className="font-semibold">{ROLE_LABEL[r]}</dt>
              <dd className="text-muted">{ROLE_DESCRIPTION[r]}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <Sheet open={adding} onClose={() => setAdding(false)} title="Add staff">
        {adding && (
          <NewStaffForm
            onCreated={() => {
              setAdding(false);
              staff.reload();
            }}
          />
        )}
      </Sheet>
    </>
  );
}
