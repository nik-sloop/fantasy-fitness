// Calendar helpers. Dates are plain 'YYYY-MM-DD' strings in the league's
// timezone, so there's no UTC-offset ambiguity when grouping logs into weeks.

/** Today's date in a timezone, as 'YYYY-MM-DD'. */
export function localDate(timeZone: string, at: Date = new Date()): string {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
}

const toUTC = (d: string) => {
  const [y, m, day] = d.split('-').map(Number);
  return Date.UTC(y, m - 1, day);
};
const fromUTC = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const DAY = 86_400_000;

export function addDays(date: string, n: number): string {
  return fromUTC(toUTC(date) + n * DAY);
}

export function daysBetween(from: string, to: string): number {
  return Math.round((toUTC(to) - toUTC(from)) / DAY);
}

/** 0 = Monday … 6 = Sunday */
export function weekday(date: string): number {
  return (new Date(toUTC(date)).getUTCDay() + 6) % 7;
}

/** The Monday on or after a date (seasons start on Mondays). */
export function nextMonday(date: string): string {
  const wd = weekday(date);
  return wd === 0 ? date : addDays(date, 7 - wd);
}

export interface SeasonWeek {
  index: number; // 0-based
  start: string; // Monday
  end: string; // Sunday
}

export function seasonWeeks(startMonday: string, nWeeks: number): SeasonWeek[] {
  return Array.from({ length: nWeeks }, (_, i) => ({
    index: i,
    start: addDays(startMonday, i * 7),
    end: addDays(startMonday, i * 7 + 6),
  }));
}

/** Week index for a date, or -1 before the season / ≥ nWeeks after it. */
export function weekIndexFor(startMonday: string, date: string): number {
  const d = daysBetween(startMonday, date);
  return d < 0 ? -1 : Math.floor(d / 7);
}

// ── Time zones & week locks ──────────────────────────────────────────────────

/** Logs for a week can be added or fixed until this hour on the following Monday. */
export const LOCK_HOUR = 12;

/** Milliseconds the timezone is ahead of UTC at a given instant. */
function tzOffsetMs(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUTC = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUTC - Math.floor(at.getTime() / 1000) * 1000;
}

/** The instant a wall-clock time happens in a timezone ('2027-01-11', 12:00, 'America/Los_Angeles'). */
export function zonedTime(date: string, hour: number, minute: number, timeZone: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  const guess = Date.UTC(y, m - 1, d, hour, minute);
  const off1 = tzOffsetMs(timeZone, new Date(guess));
  let t = guess - off1;
  const off2 = tzOffsetMs(timeZone, new Date(t));
  if (off2 !== off1) t = guess - off2; // crossed a DST change
  return new Date(t);
}

/** When week `weekIndex` locks: Monday noon (league time) after the week ends. */
export function weekLockTime(startMonday: string, weekIndex: number, timeZone: string): Date {
  return zonedTime(addDays(startMonday, (weekIndex + 1) * 7), LOCK_HOUR, 0, timeZone);
}
