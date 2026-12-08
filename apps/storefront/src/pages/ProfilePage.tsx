import { Link, useNavigate } from 'react-router-dom';
import { ChevronRight, Download, Heart, LogOut, MapPin, Moon, Package, Phone } from 'lucide-react';
import { useAuth } from '@/context/auth';
import { type ThemePreference, useTheme } from '@/context/theme';
import { site } from '@/data/site';
import { cn } from '@/lib/format';
import { Page } from '@/components/ui/Page';

const themeOptions: { value: ThemePreference; label: string }[] = [
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
  { value: 'system', label: 'System' },
];

function Row({ to, href, icon: Icon, label }: { to?: string; href?: string; icon: typeof Package; label: string }) {
  const inner = (
    <>
      <span className="flex size-10 items-center justify-center rounded-full bg-surface-2">
        <Icon className="size-5" aria-hidden />
      </span>
      <span className="flex-1 font-medium">{label}</span>
      <ChevronRight className="size-5 text-muted" aria-hidden />
    </>
  );
  const cls = 'flex min-h-14 items-center gap-3 px-4 py-2 hover:bg-surface-2';
  return to ? <Link to={to} className={cls}>{inner}</Link> : <a href={href} className={cls}>{inner}</a>;
}

export default function ProfilePage() {
  const { user, logout } = useAuth();
  const { preference, setPreference } = useTheme();
  const navigate = useNavigate();
  if (!user) return null;
  const initials = user.name.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();

  return (
    <Page title="Profile">
      <div className="mx-auto max-w-xl space-y-5">
        <div className="flex items-center gap-4 rounded-card bg-surface p-4">
          <span className="flex size-16 items-center justify-center rounded-full bg-accent text-xl font-bold text-on-accent" aria-hidden>
            {initials}
          </span>
          <div className="min-w-0">
            <p className="truncate text-lg font-bold">{user.name}</p>
            <p className="truncate text-sm text-muted">{user.email ?? user.phone}</p>
          </div>
        </div>

        <nav aria-label="Account" className="divide-y divide-line overflow-hidden rounded-card bg-surface">
          <Row to="/orders" icon={Package} label="My orders" />
          <Row to="/wishlist" icon={Heart} label="Wishlist" />
          <Row to="/addresses" icon={MapPin} label="Addresses" />
          <Row to="/download-app" icon={Download} label="Get the Android app" />
          <Row href={site.phoneHref} icon={Phone} label={`Support: ${site.phone}`} />
        </nav>

        <fieldset className="rounded-card bg-surface p-4">
          <legend className="sr-only">Theme</legend>
          <p className="mb-3 flex items-center gap-2 font-medium">
            <Moon className="size-5" aria-hidden /> Theme
          </p>
          <div className="grid grid-cols-3 gap-1 rounded-full bg-surface-2 p-1">
            {themeOptions.map((o) => (
              <label key={o.value} className={cn('flex h-10 cursor-pointer items-center justify-center rounded-full text-sm font-medium', preference === o.value && 'bg-accent text-on-accent')}>
                <input type="radio" name="theme" value={o.value} checked={preference === o.value} onChange={() => setPreference(o.value)} className="sr-only" />
                {o.label}
              </label>
            ))}
          </div>
        </fieldset>

        <button
          type="button"
          onClick={async () => {
            await logout();
            navigate('/');
          }}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-surface font-semibold text-error hover:bg-error-surface"
        >
          <LogOut className="size-5" aria-hidden /> Sign out
        </button>
      </div>
    </Page>
  );
}
