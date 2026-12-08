import { Link, useNavigate } from 'react-router-dom';
import { Building2, ChevronRight, Download, FileText, Heart, LogOut, MapPin, Moon, Package, Phone, ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/auth';
import { type ThemePreference, useTheme } from '@/context/theme';
import { site } from '@/data/site';
import { cn } from '@/lib/format';
import { Page } from '@/components/ui/Page';

/** Where staff manage the store. Set VITE_ADMIN_URL at build time; unset hides the link. */
const ADMIN_URL = import.meta.env.VITE_ADMIN_URL?.trim() || '';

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
  const { user, organisation, isStaff, logout } = useAuth();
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
            <span className="mt-1 inline-block rounded-full bg-surface-2 px-2.5 py-0.5 text-xs font-semibold">
              {isStaff ? 'Zolo staff' : user.accountType === 'BUSINESS' ? 'Business account' : 'Personal account'}
            </span>
          </div>
        </div>

        {isStaff && (
          <div className="flex gap-3 rounded-card bg-surface-2 p-4 text-sm">
            <ShieldCheck className="size-5 shrink-0" aria-hidden />
            <p>
              This is a staff account. Orders, products and quotes are managed in the admin portal
              {ADMIN_URL ? (
                <>
                  :{' '}
                  <a href={ADMIN_URL} className="font-semibold underline underline-offset-4">
                    open admin
                  </a>
                </>
              ) : (
                '.'
              )}
            </p>
          </div>
        )}

        {organisation && (
          <section aria-labelledby="company-title" className="rounded-card bg-surface p-4">
            <h2 id="company-title" className="flex items-center gap-2 font-semibold">
              <Building2 className="size-5" aria-hidden /> {organisation.name}
            </h2>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted">GSTIN</dt>
              <dd className="font-mono">{organisation.gstin ?? 'Not added'}</dd>
              <dt className="text-muted">Your role</dt>
              <dd>{organisation.memberRole === 'OWNER' ? 'Owner' : 'Buyer'}</dd>
            </dl>
          </section>
        )}

        <nav aria-label="Account" className="divide-y divide-line overflow-hidden rounded-card bg-surface">
          <Row to="/orders" icon={Package} label="My orders" />
          <Row to="/quotes" icon={FileText} label="Bulk quotes" />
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
