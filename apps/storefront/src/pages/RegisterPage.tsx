import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/auth';
import { ApiError, errorMessage } from '@/lib/api';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { InlineError } from '@/components/ui/Status';
import { AuthLayout } from './LoginPage';
import { safeNext } from '@/lib/format';

export default function RegisterPage() {
  const { user, register } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'));
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  if (user) return <Navigate to={next} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.email && !form.phone) return setError('Enter an email address or a mobile number.');
    if (form.password.length < 8) return setError('Use at least 8 characters for your password.');
    setBusy(true);
    setError(null);
    try {
      await register({ name: form.name, password: form.password, email: form.email || undefined, phone: form.phone || undefined });
      navigate(next, { replace: true });
    } catch (err) {
      setError(err instanceof ApiError && err.status === 400 ? 'Check your email or mobile number and try again.' : errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Create your account" text="One account for the website and the Android app.">
      <form onSubmit={submit} className="space-y-4" noValidate>
        <TextField label="Full name" autoComplete="name" required value={form.name} onChange={set('name')} />
        <TextField label="Email" type="email" autoComplete="email" value={form.email} onChange={set('email')} />
        <TextField label="Mobile number" type="tel" autoComplete="tel" value={form.phone} onChange={set('phone')} hint="Email, mobile or both." />
        <TextField label="Password" type="password" autoComplete="new-password" required minLength={8} value={form.password} onChange={set('password')} hint="At least 8 characters." />
        <InlineError message={error} />
        <Button type="submit" size="lg" block loading={busy}>
          Create account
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
