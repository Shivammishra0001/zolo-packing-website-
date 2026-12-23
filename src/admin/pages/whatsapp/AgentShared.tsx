// Small pieces shared by the AI agent and Support tabs of Admin → WhatsApp:
// human labels for ticket categories, number formatting, phone masking, a
// character counter and a confirmation dialog.
import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { Button, Dialog } from "../../components/ui";
import type { TicketCategory } from "@/lib/api/admin-whatsapp";

export const CATEGORY_LABEL: Record<TicketCategory, string> = {
  ORDER_STATUS: "Order status", DELIVERY: "Delivery", WRONG_ITEM: "Wrong item", DAMAGED: "Damaged",
  BILLING: "Billing", PRODUCT_COMPLAINT: "Product complaint", CANCELLATION: "Cancellation",
  REFUND: "Refund", PAYMENT_DISPUTE: "Payment dispute", OTHER: "Other",
};

/** The server's message for a failed request, for the toast body. */
export const errorText = (e: unknown): string | undefined => (e instanceof Error ? e.message : undefined);

/** 1840 → "1.8 s"; null (no replies yet) → "—". */
export const formatSeconds = (ms: number | null): string => (ms == null ? "—" : `${(ms / 1000).toFixed(1)} s`);

/** Only the last four digits are ever shown. */
export const maskPhone = (digits: string | null | undefined): string | null => (digits ? `•••• ${digits.slice(-4)}` : null);

export function CharCount({ value, max }: { value: string; max: number }) {
  const over = value.length > max;
  return (
    <span className={`text-[11px] tabular-nums ${over ? "font-semibold text-red-600 dark:text-red-400" : "erp-text-faint"}`} aria-live="polite">
      {value.length} / {max}
    </span>
  );
}

export function FieldError({ id, message }: { id: string; message?: string | null }) {
  if (!message) return null;
  return <p id={id} className="mt-1 text-xs text-red-600 dark:text-red-400">{message}</p>;
}

export function ConfirmDialog({
  open, title, description, confirmLabel, icon, danger, busy, onConfirm, onClose, children,
}: {
  open: boolean;
  title: string;
  description?: ReactNode;
  confirmLabel: string;
  icon?: LucideIcon;
  danger?: boolean;
  busy: boolean;
  onConfirm: () => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <Dialog
      open={open}
      onClose={() => !busy && onClose()}
      title={title}
      description={description}
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>Cancel</Button>
          <Button variant={danger ? "danger" : "primary"} icon={icon} loading={busy} onClick={onConfirm}>{confirmLabel}</Button>
        </>
      }
    >
      {children}
    </Dialog>
  );
}
