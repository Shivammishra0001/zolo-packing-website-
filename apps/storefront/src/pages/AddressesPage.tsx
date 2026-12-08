import { useState } from 'react';
import { MapPin, Plus, Trash2 } from 'lucide-react';
import { api, errorMessage } from '@/lib/api';
import type { Address } from '@/lib/types';
import { useQuery } from '@/hooks/useQuery';
import { Button, IconButton } from '@/components/ui/Button';
import { Page } from '@/components/ui/Page';
import { Sheet } from '@/components/ui/Sheet';
import { EmptyState, ErrorState, InlineError, Spinner } from '@/components/ui/Status';
import { AddressForm } from '@/components/sections/AddressForm';

export default function AddressesPage() {
  const list = useQuery<{ items: Address[] }>('/addresses');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<Address | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (list.status === 'loading' && !list.data) return <Spinner label="Loading addresses" />;
  if (list.status === 'error') return <Page title="Addresses" back><ErrorState message={list.error} onRetry={list.reload} /></Page>;
  const items = list.data?.items ?? [];

  const remove = async () => {
    if (!removing) return;
    try {
      await api.delete(`/addresses/${removing.id}`);
      setRemoving(null);
      list.reload();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  return (
    <Page title="Addresses" back actions={<Button size="sm" onClick={() => setAdding(true)}><Plus className="size-4" aria-hidden /> Add</Button>}>
      <div className="mx-auto max-w-xl">
        <InlineError message={error} />
        {items.length === 0 ? (
          <EmptyState title="No saved addresses" action={<Button onClick={() => setAdding(true)}>Add an address</Button>} />
        ) : (
          <ul className="space-y-2">
            {items.map((a) => (
              <li key={a.id} className="flex gap-3 rounded-card bg-surface p-4 text-sm">
                <MapPin className="mt-0.5 size-5 shrink-0" aria-hidden />
                <div className="flex-1">
                  <p className="font-semibold">
                    {a.name} {a.isDefault && <span className="ml-1 rounded-full bg-accent px-2 py-0.5 text-xs text-on-accent">Default</span>}
                  </p>
                  <p className="text-muted">
                    {a.line1}
                    {a.line2 && `, ${a.line2}`}, {a.city} {a.pincode}
                  </p>
                  <p className="text-muted">{a.phone}</p>
                </div>
                <IconButton aria-label={`Delete address for ${a.name}`} onClick={() => setRemoving(a)} className="bg-surface-2">
                  <Trash2 className="size-4" />
                </IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Sheet open={adding} onClose={() => setAdding(false)} title="New address">
        <AddressForm onSaved={() => { setAdding(false); list.reload(); }} />
      </Sheet>
      <Sheet
        open={removing !== null}
        onClose={() => setRemoving(null)}
        title="Delete this address?"
        footer={
          <div className="flex gap-3">
            <Button variant="secondary" className="flex-1" onClick={() => setRemoving(null)}>Keep</Button>
            <Button variant="danger" className="flex-1" onClick={remove}>Delete</Button>
          </div>
        }
      >
        <p className="text-sm text-muted">Orders already placed keep their delivery address.</p>
      </Sheet>
    </Page>
  );
}
