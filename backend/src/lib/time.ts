import { DateTime } from 'luxon';
import { config } from '../config';

export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

const zone = () => config.timezone;

/** Calendar date (YYYY-MM-DD) of an instant in the company timezone. */
export function localDate(d: Date): string {
  return DateTime.fromJSDate(d, { zone: zone() }).toISODate()!;
}

export function localIso(d: Date | null | undefined): string | null {
  if (!d) return null;
  return DateTime.fromJSDate(d, { zone: zone() }).toISO({ suppressMilliseconds: true });
}

export function isValidDate(s: string): boolean {
  return DATE_RE.test(s) && DateTime.fromISO(s, { zone: zone() }).isValid;
}

/** [start, end) of a YYYY-MM month in the company timezone. */
export function monthRange(month: string): { start: Date; end: Date } {
  const start = DateTime.fromISO(`${month}-01`, { zone: zone() });
  return { start: start.toJSDate(), end: start.plus({ months: 1 }).toJSDate() };
}

/** Monday 00:00 (ISO week start) of the week containing d, in the company timezone. */
export function weekStartOf(d: Date): Date {
  return DateTime.fromJSDate(d, { zone: zone() }).startOf('week').toJSDate();
}

/**
 * Turn a template (HH:MM[:SS] strings) plus a calendar date into concrete
 * instants. If the end is not after the start the shift crosses midnight.
 * Luxon adds calendar days, so this stays correct across DST changes.
 */
export function buildShiftTimes(date: string, startTime: string, endTime: string) {
  const [sh, sm] = startTime.split(':').map(Number);
  const [eh, em] = endTime.split(':').map(Number);
  const day = DateTime.fromISO(date, { zone: zone() });
  const start = day.set({ hour: sh, minute: sm, second: 0, millisecond: 0 });
  let end = day.set({ hour: eh, minute: em, second: 0, millisecond: 0 });
  if (end <= start) end = end.plus({ days: 1 });
  return { startsAt: start.toJSDate(), endsAt: end.toJSDate() };
}

/** Parse a `from`/`to` query value: a date (company tz) or a full ISO datetime. */
export function parseBoundary(value: string, kind: 'from' | 'to'): Date {
  if (DATE_RE.test(value)) {
    const day = DateTime.fromISO(value, { zone: zone() });
    // A date-only `to` means "through the end of that day".
    return (kind === 'to' ? day.plus({ days: 1 }) : day).toJSDate();
  }
  return new Date(value);
}
