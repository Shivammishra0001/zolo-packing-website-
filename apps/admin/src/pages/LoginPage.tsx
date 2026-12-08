import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/context/auth';
import { errorMessage } from '@/lib/api';
import { safeNext } from '@/lib/format';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/Field';
import { InlineError } from '@/components/ui/Status';

/** Staff sign-in. The API refuses customer accounts here (STAFF_ONLY). */
export default function LoginPage() {
  const { me, login } = useAuth();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const next = safeNext(params.get('next'));
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (me) return <Navigate to={next} replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(identifier.trim(), password);
      navigate(next, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-dvh items-center justify-center px-4">
      <div className="w-full max-w-sm">
        <img src="/logo.webp" alt="" className="mx-auto size-16 rounded-2xl bg-white" />
        <h1 className="mt-5 text-center text-2xl font-bold">Zolo Admin</h1>
        <p className="mt-1 text-center text-sm text-muted">For Zolo staff. Customers sign in on the shop.</p>
        <form onSubmit={submit} className="mt-8 space-y-4 rounded-card bg-surface p-5" noValidate>
          <TextField label="Email or mobile" autoComplete="username" value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
          <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <InlineError message={error} />
          <Button type="submit" size="lg" block loading={busy}>
            Sign in
          </Button>
        </form>
        <p className="mt-4 text-center text-xs text-muted">Staff accounts are created by an admin. Ask yours if you need one.</p>
      </div>
    </div>
  );
}
