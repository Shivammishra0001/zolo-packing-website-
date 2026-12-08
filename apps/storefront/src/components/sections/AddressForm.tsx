import { useState, type FormEvent } from 'react';
import { api, ApiError, errorMessage } from '@/lib/api';
import type { Address } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Button } from '@/components/ui/Button';
import { SelectField, TextField } from '@/components/ui/Field';
import { InlineError } from '@/components/ui/Status';

const empty = { name: '', phone: '', line1: '', line2: '', city: '', stateCode: '', pincode: '' };

/** New delivery address with Indian PIN code, state and mobile validation (checked again on the server). */
export function AddressForm({ onSaved }: { onSaved: (address: Address) => void }) {
  const states = useQuery<{ items: { code: string; name: string }[] }>('/meta/states');
  const [form, setForm] = useState(empty);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const local: Record<string, string> = {};
    if (!/^[1-9]\d{5}$/.test(form.pincode)) local.pincode = 'Enter a valid 6-digit PIN code';
    if (!/^(\+91|0)?[6-9]\d{9}$/.test(form.phone.replace(/[\s-]/g, ''))) local.phone = 'Enter a valid 10-digit mobile number';
    if (!form.stateCode) local.stateCode = 'Choose a state';
    setErrors(local);
    if (Object.keys(local).length) return;
    setSaving(true);
    setError(null);
    try {
      onSaved(await api.post<Address>('/addresses', { ...form, line2: form.line2 || undefined }));
      setForm(empty);
    } catch (e) {
      setError(e instanceof ApiError && e.status === 400 ? 'Please check the highlighted fields.' : errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <TextField label="Full name" required autoComplete="name" value={form.name} onChange={set('name')} />
      <TextField label="Mobile number" required type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} error={errors.phone} />
      <TextField label="Address line 1" required autoComplete="address-line1" value={form.line1} onChange={set('line1')} />
      <TextField label="Address line 2 (optional)" autoComplete="address-line2" value={form.line2} onChange={set('line2')} />
      <div className="grid grid-cols-2 gap-3">
        <TextField label="City" required autoComplete="address-level2" value={form.city} onChange={set('city')} />
        <TextField label="PIN code" required inputMode="numeric" maxLength={6} autoComplete="postal-code" value={form.pincode} onChange={set('pincode')} error={errors.pincode} />
      </div>
      <SelectField label="State" required value={form.stateCode} onChange={set('stateCode')} error={errors.stateCode}>
        <option value="">Choose a state</option>
        {states.data?.items.map((s) => (
          <option key={s.code} value={s.code}>
            {s.name}
          </option>
        ))}
      </SelectField>
      <InlineError message={error} />
      <Button type="submit" block loading={saving}>
        Save address
      </Button>
    </form>
  );
}
