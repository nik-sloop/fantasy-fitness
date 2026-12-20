import { addDays, localDate, nextMonday } from '../core';

/** 'YYYY-MM-DD' → "Mon, Jan 4" */
export function formatDay(date: string, opts: Intl.DateTimeFormatOptions = { weekday: 'short', month: 'short', day: 'numeric' }): string {
  return new Date(`${date}T12:00:00Z`).toLocaleDateString(undefined, { ...opts, timeZone: 'UTC' });
}

/** ISO timestamp → "Sun, Jan 3, 8:00 PM" in the device's timezone. */
export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

/** ISO timestamp → value for <input type="datetime-local"> (device timezone). */
export function toLocalInput(iso: string): string {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** <input type="datetime-local"> value → ISO timestamp. */
export function fromLocalInput(value: string): string {
  return new Date(value).toISOString();
}

/** First Monday at least 5 days away, so there's time for the goal draft. */
export function defaultSeasonStart(): string {
  const today = localDate(Intl.DateTimeFormat().resolvedOptions().timeZone);
  return nextMonday(addDays(today, 5));
}

/** Draft closes the evening before the season starts (8 PM local). */
export function defaultDeadline(start: string): string {
  return toLocalInput(new Date(`${addDays(start, -1)}T20:00:00`).toISOString());
}

/** "in 3 days", "in 5 hours", "closed" */
export function timeUntil(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'closed';
  const h = Math.round(ms / 3_600_000);
  if (h < 1) return 'in under an hour';
  if (h < 48) return `in ${h} hour${h === 1 ? '' : 's'}`;
  return `in ${Math.round(h / 24)} days`;
}
