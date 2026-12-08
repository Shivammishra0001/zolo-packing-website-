import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import logo from '@/assets/images/logo.webp';
import { useAuth } from '@/context/auth';
import { errorMessage } from '@/lib/api';
import { safeNext } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { InlineError } from '@/components/ui/Status';

export function AuthLayout({ title, text, children }: { title: string; text: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-[calc(100dvh-4rem)] max-w-sm flex-col justify-center px-4 py-10">
      <img src={logo} alt="" className="mx-auto size-16 rounded-2xl bg-white" />
      <h1 className="mt-5 text-center text-2xl font-bold">{title}</h1>
      <p className="mt-1 text-center text-sm text-muted">{text}</p>
      <div className="mt-8">{children}</div>
    </div>
  );
}

export default function LoginPage() {
  const { user, login } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'));
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={next} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(identifier, password);
      navigate(next, { replace: true });
    } catch (err) {
      setError(errorMessage(err)); // inputs are kept so the user can correct them
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout title="Welcome back" text="Sign in with your email or mobile number.">
      <form onSubmit={submit} className="space-y-4">
        <TextField label="Email or mobile number" autoComplete="username" required value={identifier} onChange={(e) => setIdentifier(e.target.value)} />
        <TextField label="Password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        <InlineError message={error} />
        <Button type="submit" size="lg" block loading={busy}>
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted">
        New to Zolo?{' '}
        <Link to={`/register?next=${encodeURIComponent(next)}`} className="font-semibold text-ink underline-offset-4 hover:underline">
          Create an account
        </Link>
      </p>
      <p className="mt-3 text-center text-xs text-muted">OTP sign-in is coming soon.</p>
    </AuthLayout>
  );
}
