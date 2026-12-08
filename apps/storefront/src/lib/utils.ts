/** Join class names, skipping falsy values: cn('a', isOn && 'b'). */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return classes.filter(Boolean).join(' ')
}

const inr = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 2,
})

/**
 * Format money stored as integer paise (the API's *Minor fields) as rupees.
 * Never pass rupees here: 12500 paise is ₹125.00.
 */
export function formatPaise(minor: number): string {
  return inr.format(minor / 100)
}
