import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/auth';
import { errorMessage } from '@/lib/api';
import { safeNext } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { Segmented } from '@/components/ui/Segmented';
import { InlineError } from '@/components/ui/Status';
import { AuthLayout } from './LoginPage';

type AccountType = 'PERSONAL' | 'BUSINESS';

/** Format only; the API also checks the GSTIN's state code and check character. */
const GSTIN_FORMAT = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export default function RegisterPage() {
  const { user, register } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'));
  const [accountType, setAccountType] = useState<AccountType>(params.get('type') === 'business' ? 'BUSINESS' : 'PERSONAL');
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', companyName: '', gstin: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  const isBusiness = accountType === 'BUSINESS';

  if (user) return <Navigate to={next} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const gstin = form.gstin.trim().toUpperCase();
    if (!form.email && !form.phone) return setError('Enter an email address or a mobile number.');
    if (form.password.length < 8) return setError('Use at least 8 characters for your password.');
    if (isBusiness && form.companyName.trim().length < 2) return setError('Enter your company name.');
    if (isBusiness && gstin && !GSTIN_FORMAT.test(gstin)) return setError('A GSTIN has 15 characters, like 27AAPFU0939F1ZV.');
    setBusy(true);
    setError(null);
    try {
      await register({
        name: form.name,
        password: form.password,
        email: form.email || undefined,
        phone: form.phone || undefined,
        accountType,
        business: isBusiness ? { companyName: form.companyName.trim(), gstin: gstin || undefined } : undefined,
      });
      navigate(next, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Create your account" text="One account for the website and the Android app.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Segmented
          name="accountType"
          label="I'm buying for"
          value={accountType}
          onChange={setAccountType}
          options={[
            { value: 'PERSONAL', label: 'Myself' },
            { value: 'BUSINESS', label: 'A business' },
          ]}
        />
        <TextField label="Full name" autoComplete="name" required value={form.name} onChange={set('name')} />
        {isBusiness && (
          <>
            <TextField label="Company name" autoComplete="organization" required value={form.companyName} onChange={set('companyName')} />
            <TextField
              label="GSTIN (optional)"
              value={form.gstin}
              onChange={set('gstin')}
              autoCapitalize="characters"
              maxLength={15}
              hint="Add it to get GST invoices in your company's name. You can quote without one."
            />
          </>
        )}
        <TextField label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} />
        <TextField label="Mobile number" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} hint="Email, mobile or both." />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          minLength={8}
          value={form.password}
          onChange={set('password')}
          hint="At least 8 characters."
        />
        <InlineError message={error} />
        <Button type="submit" size="lg" block loading={busy}>
          {isBusiness ? 'Create business account' : 'Create account'}
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        Already have an account?{' '}
        <Link to={`/login?next=${encodeURIComponent(next)}`} className="font-semibold text-ink underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  );
}
