/**
 * Formats ISO 8601 timestamps consistently in UTC for event schedules and booking dates.
 */
export function formatUtcDateTime(isoDateTime: string): string {
  const parsed = new Date(isoDateTime);
  if (Number.isNaN(parsed.getTime())) {
    return isoDateTime;
  }
  return new Intl.DateTimeFormat('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  }).format(parsed);
}

/**
 * Formats numeric monetary values to 2 decimal places.
 */
export function formatCurrency(amount: number): string {
  return `$${amount.toFixed(2)}`;
}
