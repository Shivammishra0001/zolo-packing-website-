import { Download, ShieldCheck, Smartphone } from 'lucide-react';
import { formatDate } from '@/lib/format';
import type { AndroidRelease } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Page } from '@/components/ui/Page';
import { ErrorState, Spinner } from '@/components/ui/Status';

const steps = [
  'Tap Download on your Android phone.',
  'Open the downloaded file. Android may ask you to allow installs from your browser: allow it only for this install.',
  'Tap Install, then open Zolo Packing and sign in with your existing account.',
];

/** Shows the published signed APK. Nothing is offered until a checked build is published. */
export default function DownloadAppPage() {
  const release = useQuery<{ release: AndroidRelease }>('/releases/android');

  return (
    <Page title="Zolo for Android">
      <div className="mx-auto max-w-xl space-y-5">
        <div className="flex items-center gap-4 rounded-card bg-accent p-5 text-on-accent">
          <Smartphone className="size-10 shrink-0" aria-hidden />
          <p className="text-sm">Same account, same cart, same orders as the website.</p>
        </div>

        {release.status === 'loading' && <Spinner label="Checking for the latest release" />}
        {release.status === 'error' && <ErrorState message={release.error} onRetry={release.reload} />}
        {release.status === 'success' && !release.data.release && (
          <div className="rounded-card bg-surface p-5">
            <h2 className="font-semibold">Not available yet</h2>
            <p className="mt-1 text-sm text-muted">
              The Android app hasn't been published. When a signed, tested build is released, it will appear here with its version,
              size and checksum.
            </p>
          </div>
        )}
        {release.data?.release && (
          <div className="rounded-card bg-surface p-5">
            <h2 className="text-lg font-bold">Version {release.data.release.versionName}</h2>
            <dl className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <dt className="text-muted">Size</dt>
              <dd>{(release.data.release.sizeBytes / 1_048_576).toFixed(1)} MB</dd>
              <dt className="text-muted">Released</dt>
              <dd>{formatDate(release.data.release.publishedAt)}</dd>
              <dt className="text-muted">Requires</dt>
              <dd>Android {release.data.release.minAndroidVersion}+</dd>
            </dl>
            <p className="mt-3 flex items-start gap-2 text-xs break-all text-muted">
              <ShieldCheck className="size-4 shrink-0" aria-hidden /> SHA-256: {release.data.release.sha256}
            </p>
            {release.data.release.releaseNotes && <p className="mt-3 text-sm whitespace-pre-line">{release.data.release.releaseNotes}</p>}
            <a
              href={release.data.release.fileUrl}
              className="mt-4 inline-flex h-13 w-full items-center justify-center gap-2 rounded-full bg-accent font-semibold text-on-accent"
            >
              <Download className="size-5" aria-hidden /> Download APK
            </a>
          </div>
        )}

        <section className="rounded-card bg-surface p-5">
          <h2 className="font-semibold">How to install</h2>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-muted">
            {steps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ol>
        </section>
      </div>
    </Page>
  );
}
