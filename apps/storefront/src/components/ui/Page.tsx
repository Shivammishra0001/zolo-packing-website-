import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { cn } from '@/lib/format';
import { IconButton } from './Button';

/** Standard page frame: optional back button and title, content width, and room for the bottom nav. */
export function Page({ title, back, actions, children, className }: { title?: string; back?: boolean; actions?: ReactNode; children: ReactNode; className?: string }) {
  const navigate = useNavigate();
  return (
    <div className={cn('mx-auto w-full max-w-6xl px-4 pt-4 pb-32 lg:px-8 lg:pb-16', className)}>
      {(title || back) && (
        <div className="mb-5 flex items-center gap-3">
          {back && (
            <IconButton aria-label="Back" onClick={() => (window.history.length > 1 ? navigate(-1) : navigate('/'))}>
              <ChevronLeft className="size-5" />
            </IconButton>
          )}
          {title && <h1 className="flex-1 text-xl font-bold lg:text-2xl">{title}</h1>}
          {actions}
        </div>
      )}
      {children}
    </div>
  );
}
