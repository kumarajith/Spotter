/** Today's date in UTC as YYYY-MM-DD. All of Spotter's day boundaries are UTC. */
export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAYS_BACK_RE = /^-(\d{1,3})(?:\s*(?:d|days?))?$|^(\d{1,3})\s*(?:d|days?)(?:\s+ago)?$/;

/**
 * True for a YYYY-MM-DD string that names a day that exists. Date columns are
 * real `date`s, so "2025-02-31" has to be turned away before it reaches a query.
 */
export function isRealDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/**
 * Turns what someone typed for a date into YYYY-MM-DD, relative to `today`.
 * Accepts a real YYYY-MM-DD date, `today`, `yesterday`, or a number of days
 * back written as `-2`, `2d` or `2 days ago`. A bare number is not accepted,
 * since "2" could as well mean the 2nd. Does not check for future dates.
 */
export function resolveDate(input: string, today: string): string | undefined {
  const value = input.trim().toLowerCase();
  if (isRealDate(value)) return value;
  if (value === 'today') return today;
  if (value === 'yesterday') return addDays(today, -1);

  const match = DAYS_BACK_RE.exec(value);
  if (match) return addDays(today, -Number(match[1] ?? match[2]));

  return undefined;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-11-30" → "Mon 30 Nov". */
export function shortDay(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}
