/**
 * Converts a Date/ISO string (or YYYY-MM-DD string) into a local `datetime-local`
 * input value (`YYYY-MM-DDTHH:mm`), avoiding UTC offset shifts.
 */
export function toDateTimeLocalInput(value?: string | Date | null): string {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.trim())) {
    return `${value.trim()}T18:00`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  const yyyy = date.getFullYear();
  const mm = pad(date.getMonth() + 1);
  const dd = pad(date.getDate());
  const hh = pad(date.getHours());
  const min = pad(date.getMinutes());
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/**
 * Converts a `datetime-local` (or `YYYY-MM-DD`) input value into an ISO timestamp.
 */
export function toIsoFromDateTimeInput(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T18:00` : trimmed;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? trimmed : parsed.toISOString();
}

/**
 * Formats a Date/ISO timestamp to include both date and time (e.g., "09 Dec 2026, 06:30 PM").
 */
export function formatDateTime(value?: string | Date | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
